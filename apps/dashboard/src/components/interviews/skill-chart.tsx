import { skillNeedsWork } from "@jopper/core";
import type { SkillGauge } from "@jopper/domain";
import { cn } from "@/lib/utils";

export function SkillChart({ skills }: { skills: SkillGauge[] }) {
  if (!skills.length) return <p className="text-sm text-muted-foreground">Nessuna competenza da confrontare: valuta il fit dell&apos;offerta per popolare il grafico.</p>;
  return (
    <div className="space-y-4">
      {skills.map((skill) => {
        const gap = skillNeedsWork(skill);
        return (
          <div key={skill.name}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium">{skill.name}</p>
              <p className={cn("shrink-0 text-xs tabular-nums", gap ? "text-warning" : "text-muted-foreground")}>
                {gap ? "da affinare" : "in linea"} · {Math.round(skill.you * 100)}/{Math.round(skill.role * 100)}
              </p>
            </div>
            <div className="relative h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="absolute inset-y-0 left-0 rounded-full bg-foreground/15" style={{ width: `${Math.round(skill.role * 100)}%` }} />
              <span className={cn("absolute inset-y-0 left-0 rounded-full", gap ? "bg-warning" : "bg-primary")} style={{ width: `${Math.round(skill.you * 100)}%` }} />
            </div>
          </div>
        );
      })}
      <p className="text-xs leading-relaxed text-muted-foreground">La barra tenue è quanto la posizione chiede. Quella piena è il livello già nel profilo. I numeri arrivano dal fit e dalle competenze salvate.</p>
    </div>
  );
}
