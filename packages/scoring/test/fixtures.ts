import { CandidateProfile, type Job } from "@jopper/domain";

export const profile = CandidateProfile.parse({
  identity: { fullName: "Mario Rossi", email: "mario@example.com", city: "Milano" },
  headline: "Backend Engineer",
  currentSeniority: "senior",
  experiences: [
    {
      id: "exp_fin",
      company: "PayCo",
      title: "Senior Backend Engineer",
      start: "2020-01",
      end: null,
      industry: "fintech",
      achievements: [
        { id: "ach_go", text: "Built payment APIs in Go handling 2k rps", metrics: "2k rps", skills: ["Go", "PostgreSQL"] },
        { id: "ach_k8s", text: "Migrated services to Kubernetes, cutting infra costs by 30%", metrics: "-30% costs", skills: ["Kubernetes", "Terraform"] },
      ],
      skills: ["Go", "PostgreSQL", "Kubernetes"],
    },
    {
      id: "exp_old",
      company: "WebAgency",
      title: "Developer",
      start: "2016-03",
      end: "2019-12",
      industry: "media",
      achievements: [{ id: "ach_queue", text: "Designed RabbitMQ event pipeline for newsletters", metrics: "", skills: ["RabbitMQ", "Node.js"] }],
      skills: ["Node.js", "RabbitMQ"],
    },
  ],
  skills: [
    { name: "Go", level: "expert", years: 5 },
    { name: "Kubernetes", level: "advanced" },
  ],
  languages: [
    { name: "Italian", level: "native" },
    { name: "English", level: "C1" },
  ],
  preferences: {
    targetRoles: ["backend"],
    constraints: { acceptedRemotePolicies: ["remote", "hybrid"], allowedLocations: ["Milano"], excludedCompanies: ["EvilCorp"] },
  },
});

export function job(overrides: Partial<Job> = {}): Job {
  return {
    id: "job_1",
    source: "manual",
    sourceId: "",
    url: "https://x.test/1",
    applyUrl: "",
    canonicalUrl: "https://x.test/1",
    fingerprint: "f",
    company: "FinBank",
    title: "Senior Backend Engineer",
    location: "Milano",
    remote: "hybrid",
    description: [
      "We are a fintech scaling payments.",
      "Requirements:",
      "- 5+ years of backend development with Go",
      "- Experience with Kubernetes in production",
      "- Kafka or similar event streaming",
      "- Fluent English",
      "Nice to have:",
      "- Experience with Rust",
      "Benefits:",
      "- Meal vouchers",
    ].join("\n"),
    descriptionIsPartial: false,
    language: "en",
    tags: [],
    status: "new",
    fetchedAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    searchId: null,
    ...overrides,
  };
}
