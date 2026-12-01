/**
 * Demo data for trying the UI (and for e2e tests). Refuses to touch a store that already has a profile
 * unless --force is passed. Never run it against your real data dir.
 */
import { addCapturedJob, createContext, evaluateAndStore, generateCv } from "@jopper/core";
import { getStore } from "@jopper/db";
import { CandidateProfile } from "@jopper/domain";

const force = process.argv.includes("--force");

const profile = CandidateProfile.parse({
  identity: {
    fullName: "Giulia Bianchi",
    email: "giulia.bianchi@example.com",
    phone: "+39 340 000 0000",
    city: "Milano",
    country: "Italia",
    linkedinUrl: "https://www.linkedin.com/in/giulia-bianchi-demo",
  },
  headline: "Senior Backend Engineer · pagamenti e piattaforme cloud",
  summary: "Backend engineer con 8 anni di esperienza su sistemi di pagamento ad alto volume, Go e Kubernetes.",
  currentSeniority: "senior",
  experiences: [
    {
      id: "exp_pay",
      company: "PayFlow",
      title: "Senior Backend Engineer",
      location: "Milano",
      start: "2021-02",
      end: null,
      industry: "fintech",
      description: "Piattaforma di pagamenti per e-commerce europei.",
      achievements: [
        { id: "ach_api", text: "Progettato le API di autorizzazione pagamenti in Go, 3k richieste al secondo con p99 sotto 80ms", metrics: "3k rps, p99 < 80ms", skills: ["Go", "PostgreSQL"] },
        { id: "ach_k8s", text: "Migrato 40 servizi su Kubernetes con Terraform, riducendo i costi infrastrutturali del 28%", metrics: "-28% costi", skills: ["Kubernetes", "Terraform", "AWS"] },
        { id: "ach_oncall", text: "Introdotto SLO e on-call strutturato, dimezzando gli incidenti P1 in un anno", metrics: "-50% P1", skills: ["Observability"] },
      ],
      skills: ["Go", "PostgreSQL", "Kubernetes", "AWS"],
    },
    {
      id: "exp_media",
      company: "Mediacorp Digital",
      title: "Backend Developer",
      location: "Torino",
      start: "2017-09",
      end: "2021-01",
      industry: "media",
      description: "Servizi per newsletter e personalizzazione contenuti.",
      achievements: [
        { id: "ach_queue", text: "Costruito una pipeline di eventi con RabbitMQ per 2 milioni di newsletter al giorno", metrics: "2M/giorno", skills: ["RabbitMQ", "Node.js"] },
        { id: "ach_search", text: "Riscritto la ricerca articoli su Elasticsearch, tempi di risposta da 900ms a 120ms", metrics: "900→120ms", skills: ["Elasticsearch"] },
      ],
      skills: ["Node.js", "TypeScript", "RabbitMQ"],
    },
  ],
  education: [{ id: "edu_polimi", institution: "Politecnico di Milano", degree: "Laurea Magistrale", field: "Ingegneria Informatica", start: "2015", end: "2017" }],
  skills: [
    { name: "Go", level: "expert", years: 5 },
    { name: "Kubernetes", level: "advanced", years: 4 },
    { name: "PostgreSQL", level: "advanced" },
    { name: "TypeScript", level: "advanced" },
    { name: "Node.js", level: "advanced" },
    { name: "RabbitMQ", level: "intermediate" },
    { name: "AWS", level: "intermediate" },
    { name: "Terraform", level: "intermediate" },
  ],
  languages: [
    { name: "Italiano", level: "native" },
    { name: "English", level: "C1" },
  ],
  answers: [{ id: "ans_notice", question: "What is your notice period?", answer: "1 month", tags: ["form"], sensitive: false }],
  preferences: {
    targetRoles: ["backend engineer", "platform engineer"],
    preferredIndustries: ["fintech"],
    noticePeriod: "1 mese",
    constraints: { acceptedRemotePolicies: ["remote", "hybrid"], allowedLocations: ["Milano", "Italia", "Remote"], workAuthorizationCountries: ["EU"] },
  },
});

const JOBS = [
  {
    source: "greenhouse" as const,
    url: "https://job-boards.greenhouse.io/lumenpay/jobs/4410021",
    company: "LumenPay",
    title: "Senior Backend Engineer, Payments",
    location: "Milano, Italy",
    remote: "hybrid" as const,
    description: [
      "LumenPay is building the payment orchestration layer for European merchants.",
      "What you'll do:",
      "- Design and operate high-throughput payment APIs",
      "- Own reliability of services running on Kubernetes",
      "Requirements:",
      "- 5+ years of backend development, ideally in Go",
      "- Production experience with Kubernetes and PostgreSQL",
      "- Experience with Kafka or similar event streaming platforms",
      "- Fluent English",
      "Nice to have:",
      "- PCI-DSS experience",
      "- Rust",
    ].join("\n"),
  },
  {
    source: "lever" as const,
    url: "https://jobs.lever.co/northwind/8c1d2e7a",
    company: "Northwind Logistics",
    title: "Platform Engineer",
    location: "Remote, EU",
    remote: "remote" as const,
    description: [
      "Join the platform team that runs our routing engine.",
      "Requirements:",
      "- 3+ years with Kubernetes and Terraform on AWS",
      "- Strong scripting skills in Python",
      "- Experience building CI/CD pipelines",
      "- Observability: Prometheus, Grafana",
      "Nice to have:",
      "- Go",
    ].join("\n"),
  },
  {
    source: "url" as const,
    url: "https://careers.example.org/jobs/frontend-lead",
    company: "Atelier Studio",
    title: "Frontend Lead (React)",
    location: "Roma",
    remote: "onsite" as const,
    description: [
      "We are looking for a Frontend Lead to join our studio in Rome, on site five days a week.",
      "Requirements:",
      "- 6+ years of React and modern CSS",
      "- Experience leading design systems",
      "- Portfolio of shipped consumer products",
    ].join("\n"),
  },
];

async function main() {
  const store = await getStore();
  if (store.profile.current() && !force) {
    console.error(`Il data dir ${store.dataDir} contiene già un profilo. Usa --force solo su dati di prova.`);
    process.exit(1);
  }
  const ctx = createContext(store, { provider: null });
  store.profile.save(profile, "demo");
  const ids: string[] = [];
  for (const input of JOBS) {
    const { job } = addCapturedJob(ctx, input);
    await evaluateAndStore(ctx, job.id);
    ids.push(job.id);
  }
  const app = store.applications.create(ids[0]!);
  await generateCv(ctx, app.id);
  console.log(`Dati demo creati in ${store.dataDir}: ${ids.length} offerte, candidatura ${app.id}`);
  store.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
