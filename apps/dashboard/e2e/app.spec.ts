import { expect, test, type Page } from "@playwright/test";

const PAGES = [
  { path: "/", heading: "Panoramica" },
  { path: "/jobs", heading: "Offerte" },
  { path: "/applications", heading: "Candidature" },
  { path: "/searches", heading: "Ricerche salvate" },
  { path: "/profile", heading: "Profilo" },
  { path: "/settings", heading: "Impostazioni" },
];

async function expectNoHorizontalOverflow(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll, "page scrolls horizontally").toBeLessThanOrEqual(client);
}

test.describe("layout", () => {
  for (const p of PAGES) {
    test(`${p.path} renders without errors or overflow`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(p.path);
      await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect(errors).toEqual([]);
    });
  }

  test("navigation works on every viewport", async ({ page, isMobile }) => {
    await page.goto("/");
    if (isMobile) await page.getByRole("button", { name: /menu|navigazione/i }).first().click();
    await page.getByRole("link", { name: "Offerte" }).first().click();
    await expect(page).toHaveURL(/\/jobs$/);
  });
});

test.describe("supervised flow", () => {
  test("fit report explains requirements with evidence and gaps", async ({ page }) => {
    await page.goto("/jobs?view=all");
    await page.getByRole("link", { name: /Senior Backend Engineer, Payments/ }).first().click();
    await expect(page.getByText("Fit report")).toBeVisible();
    await expect(page.getByText("Requisiti ed evidenze")).toBeVisible();
    await expect(page.getByText(/Kubernetes/).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("a skipped job violating hard constraints shows why", async ({ page }) => {
    await page.goto("/jobs?view=all");
    await page.getByRole("link", { name: /Frontend Lead/ }).first().click();
    await expect(page.getByText("Vincoli bloccanti non rispettati")).toBeVisible();
  });

  test("CV is versioned, reviewable and downloadable", async ({ page }) => {
    await page.goto("/applications");
    await page.getByRole("link", { name: /Senior Backend Engineer, Payments/ }).first().click();
    await page.getByRole("tab", { name: "CV" }).click();
    await expect(page.getByText(/Requisiti obbligatori citati/)).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "DOCX" }).click();
    expect((await download).suggestedFilename()).toMatch(/^CV_.+\.docx$/);
  });
});

test.describe("extension API", () => {
  test.skip(({ isMobile }) => isMobile, "API checks run once");

  test("requires the pairing token, allows extension CORS and captures jobs", async ({ page, request }) => {
    expect((await request.get("/api/extension/status")).status()).toBe(401);

    await page.goto("/settings");
    await page.getByRole("tab", { name: "Estensione" }).click();
    await page.getByRole("button", { name: /Genera token|Rigenera/ }).click();
    const input = page.getByLabel("Token");
    await input.focus();
    await expect(input).toHaveValue(/^jpr_/);
    const token = await input.inputValue();

    const headers = { "x-jopper-token": token, origin: "chrome-extension://abcdefghijklmnop" };
    const status = await request.get("/api/extension/status", { headers });
    expect(status.status()).toBe(200);
    expect(status.headers()["access-control-allow-origin"]).toBe("chrome-extension://abcdefghijklmnop");
    const foreign = await request.get("/api/extension/status", { headers: { ...headers, origin: "https://evil.example" } });
    expect(foreign.headers()["access-control-allow-origin"]).toBeUndefined();

    const title = `E2E Captured Role ${Date.now()}`;
    const res = await request.post("/api/extension/jobs", {
      headers,
      data: {
        url: `https://www.linkedin.com/jobs/view/${Date.now()}/`,
        title,
        company: "E2E Corp",
        location: "Milano",
        description: "We need a backend engineer with Go and Kubernetes experience to build payment systems. ".repeat(2),
      },
    });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { jobId: string };
    await page.goto(`/jobs/${body.jobId}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Apri annuncio originale")).toBeVisible();
  });
});
