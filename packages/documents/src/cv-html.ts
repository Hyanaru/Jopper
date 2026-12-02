import type { CvTemplateData } from "./template";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function section(title: string, body: string): string {
  const content = body.trim();
  if (!content) return "";
  return `<section><h2>${esc(title)}</h2>${content}</section>`;
}

function href(value: string): string {
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** Printable CV laid out like the reference: centered identity, blue section rules, three-column roles. */
export function cvToHtml(data: CvTemplateData): string {
  const email = data.email
    ? `<a href="mailto:${esc(data.email)}">${esc(data.email)}</a>`
    : "";
  const linkedin = data.linkedin
    ? `<a href="${esc(href(data.linkedin))}">${esc(data.linkedin.includes("linkedin") ? "linkedin.com" : data.linkedin)}</a>`
    : "";
  const phone = data.phone ? `<div>${data.language === "it" ? "Telefono" : "Phone"}: ${esc(data.phone)}</div>` : "";
  const extra = [data.github, data.website].filter(Boolean).map((v) => `<a href="${esc(href(v))}">${esc(v.replace(/^https?:\/\//, ""))}</a>`).join("");

  const experiences = data.experiences
    .map((exp) => {
      const bullets = exp.bullets.filter((b) => b.text.trim()).map((b) => `<li>${esc(b.text)}</li>`).join("");
      return `<article>
        <div class="job">
          <div class="title">${esc(exp.title)}</div>
          <div class="org">${exp.company ? `<div class="company">${esc(exp.company)}</div>` : ""}${exp.location ? `<div class="loc">${esc(exp.location)}</div>` : ""}</div>
          <div class="when">${esc(exp.period)}</div>
        </div>
        ${bullets ? `<ul>${bullets}</ul>` : ""}
      </article>`;
    })
    .join("");

  const projects = data.projects
    .map((p) => `<article class="project"><p class="title">${esc(p.name)}</p><p>${esc(p.description)}</p></article>`)
    .join("");

  const formation = [
    ...data.education.map((e) => `<li>${esc([e.degree, e.field].filter(Boolean).join(" "))}${e.institution ? `, ${esc(e.institution)}` : ""}${e.period ? ` (${esc(e.period)})` : ""}</li>`),
    ...data.certifications.map((c) => `<li>${esc([c.name, c.issuer, c.year].filter(Boolean).join(", "))}</li>`),
  ].join("");

  const languages = data.languages.map((l) => `<li>${esc(l.name)}${l.level ? `: ${esc(l.level)}` : ""}</li>`).join("");

  return `<!doctype html>
<html lang="${data.language === "it" ? "it" : "en"}">
<head>
<meta charset="utf-8" />
<title>${esc(data.fullName || "CV")}</title>
<style>
  @page { size: A4; margin: 13mm 14mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #1a1a1a; font-family: Calibri, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.35; }
  a { color: #1a5fd0; text-decoration: none; }
  .top { display: grid; grid-template-columns: 1fr auto 1fr; column-gap: 16px; align-items: start; }
  .left, .right { padding-top: 6px; font-size: 10pt; }
  .right { text-align: right; }
  .center { text-align: center; }
  h1 { margin: 0; font-size: 20pt; font-weight: 700; line-height: 1.05; }
  .headline { margin: 4px 0 0; font-size: 11pt; font-weight: 700; }
  .where { margin: 1px 0 0; color: #333; font-size: 10.5pt; }
  h2 { margin: 14px 0 8px; padding-bottom: 3px; border-bottom: 1px solid #e6e6e6; color: #2f6fe0; font-size: 13.5pt; font-weight: 700; line-height: 1.2; }
  p { margin: 0 0 6px; }
  article { margin: 0 0 11px; break-inside: avoid; }
  .job { display: grid; grid-template-columns: 1.35fr 1fr 0.95fr; column-gap: 10px; align-items: start; }
  .title, .company, .when { font-weight: 700; }
  .org { text-align: center; }
  .when { text-align: right; }
  .loc { color: #666; font-size: 9pt; font-weight: 400; }
  ul { margin: 4px 0 0; padding-left: 18px; }
  li { margin: 0 0 2px; }
  .project .title { margin-bottom: 2px; }
</style>
</head>
<body>
  <header class="top">
    <div class="left">${email}${extra ? `<div>${extra}</div>` : ""}</div>
    <div class="center">
      <h1>${esc(data.fullName)}</h1>
      ${data.headline ? `<p class="headline">${esc(data.headline)}</p>` : ""}
      ${data.location ? `<p class="where">${esc(data.location)}</p>` : ""}
    </div>
    <div class="right">${linkedin}${phone}</div>
  </header>
  ${section(data.profileHeading, data.summary ? `<p>${esc(data.summary)}</p>` : "")}
  ${section(data.skillsHeading, data.skills ? `<p>${esc(data.skills)}</p>` : "")}
  ${section(data.experienceHeading, experiences)}
  ${section(data.projectsIntro, projects)}
  ${section(data.formationIntro, formation ? `<ul>${formation}</ul>` : "")}
  ${section(data.languagesIntro, languages ? `<ul>${languages}</ul>` : "")}
</body>
</html>`;
}

/** Plain document, used for the cover letter when there is no DOCX converter. */
export function proseToHtml(title: string, text: string): string {
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => `<p>${esc(block).replace(/\n/g, "<br />")}</p>`)
    .join("");
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 22mm; }
  body { margin: 0; color: #1a1a1a; font-family: Calibri, "Segoe UI", sans-serif; font-size: 11.5pt; line-height: 1.5; }
  h1 { margin: 0 0 14px; font-size: 16pt; }
  p { margin: 0 0 12px; }
</style>
</head>
<body>
  <h1>${esc(title)}</h1>
  ${blocks}
</body>
</html>`;
}
