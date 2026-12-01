const STOPWORDS = new Set(
  (
    "a an and are as at be by for from has have in is it its of on or that the to with will you your we our " +
    "il lo la i gli le un una e o di da in con su per tra fra che del della dei delle al alla nel nella è sono"
  ).split(" "),
);

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+#.\s/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(/[\s/]+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}
