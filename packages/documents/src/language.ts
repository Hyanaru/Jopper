const MARKERS: Record<string, string[]> = {
  it: ["il", "della", "per", "con", "che", "sono", "esperienza", "competenze", "requisiti", "lavoro", "azienda", "nostro"],
  en: ["the", "and", "with", "you", "will", "our", "experience", "skills", "requirements", "team", "work", "about"],
  de: ["und", "mit", "der", "die", "das", "wir", "erfahrung", "kenntnisse", "sie", "ihre"],
  fr: ["et", "avec", "les", "des", "vous", "nous", "expérience", "compétences", "poste"],
  es: ["y", "con", "los", "las", "para", "experiencia", "nuestro", "equipo", "puesto"],
};

/** CV and cover letter language: Italian only when the posting is predominantly Italian. */
export function cvLanguage(text: string): "it" | "en" {
  return detectLanguage(text) === "it" ? "it" : "en";
}

export function detectLanguage(text: string): string {
  const words = text.toLowerCase().match(/[a-zàèéìòùäöüßç]+/g) ?? [];
  const counts = new Map<string, number>();
  for (const [lang, markers] of Object.entries(MARKERS)) {
    const set = new Set(markers);
    counts.set(lang, words.filter((w) => set.has(w)).length);
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return best && best[1] > 0 ? best[0] : "en";
}
