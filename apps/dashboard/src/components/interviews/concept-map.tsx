import type { InterviewTopic } from "@jopper/domain";
import { cn } from "@/lib/utils";

const PRIORITY = {
  alta: { label: "Alta", dot: "bg-warning", ring: "border-warning/40" },
  media: { label: "Media", dot: "bg-primary", ring: "border-primary/30" },
  bassa: { label: "Bassa", dot: "bg-muted-foreground/50", ring: "border-border" },
} as const;

export function ConceptMap({ role, topics }: { role: string; topics: InterviewTopic[] }) {
  return (
    <div className="space-y-6">
      <MapDiagram role={role} topics={topics} />
      <ol className="relative space-y-4 border-l border-primary/25 pl-5">
        {topics.map((topic) => {
          const tone = PRIORITY[topic.priority];
          return (
            <li key={topic.id} className="relative">
              <span className={cn("absolute -left-[23px] top-3 size-2.5 rounded-full ring-4 ring-background", tone.dot)} />
              <article className={cn("rounded-xl border bg-card p-4", tone.ring)}>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-sm font-semibold leading-snug">{topic.title}</h3>
                  <span className="shrink-0 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Priorità {tone.label}</span>
                </div>
                {topic.why ? <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{topic.why}</p> : null}
                {topic.review.length ? (
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {topic.review.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span className="mt-2 size-1 shrink-0 rounded-full bg-foreground/40" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {topic.links.length ? (
                  <ul className="mt-4 space-y-2 border-t pt-3">
                    {topic.links.map((link) => (
                      <li key={`${link.label}-${link.bridge}`} className="rounded-lg bg-muted/50 px-3 py-2">
                        <p className="text-sm font-medium">{link.label}</p>
                        <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{link.bridge}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">Nessun episodio del profilo si aggancia ancora a questo punto.</p>
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function MapDiagram({ role, topics }: { role: string; topics: InterviewTopic[] }) {
  const width = 680;
  const blocks = topics.map((topic) => {
    const rows = Math.max(topic.links.length, 1);
    const height = Math.max(40, rows * 20 + 12);
    return { topic, height };
  });
  let cursor = 16;
  const placed = blocks.map((block) => {
    const y = cursor;
    cursor += block.height + 14;
    return { ...block, y };
  });
  const height = Math.max(cursor, 88);
  const roleY = height / 2 - 18;
  return (
    <div className="hidden md:block">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`Mappa degli argomenti per ${role}`}>
        <rect x="8" y={roleY} width="156" height="36" rx="18" className="fill-primary" />
        <text x="86" y={roleY + 23} textAnchor="middle" className="fill-primary-foreground" fontSize="11" fontWeight="600">
          {clip(role, 22)}
        </text>
        {placed.map(({ topic, y, height: blockHeight }) => {
          const mid = y + blockHeight / 2;
          const links = topic.links.slice(0, 3);
          const first = y + (blockHeight - Math.max(links.length, 1) * 16) / 2 + 12;
          return (
            <g key={topic.id}>
              <path d={`M164 ${roleY + 18} C 186 ${roleY + 18}, 186 ${mid}, 208 ${mid}`} fill="none" className="stroke-primary/40" strokeWidth="1.25" />
              <rect x="208" y={y} width="188" height={blockHeight} rx="10" className="fill-card stroke-border" />
              <text x="222" y={mid + 4} className="fill-foreground" fontSize="12" fontWeight="600">
                {clip(topic.title, 24)}
              </text>
              {links.length ? (
                links.map((link, linkIndex) => (
                  <g key={link.label}>
                    <line x1="396" y1={first + linkIndex * 16} x2="418" y2={first + linkIndex * 16} className="stroke-border" />
                    <text x="424" y={first + linkIndex * 16 + 4} className="fill-muted-foreground" fontSize="11">
                      {clip(link.label, 34)}
                    </text>
                  </g>
                ))
              ) : (
                <text x="424" y={mid + 4} className="fill-muted-foreground" fontSize="11">
                  Nessun episodio diretto
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function clip(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trim()}…`;
}
