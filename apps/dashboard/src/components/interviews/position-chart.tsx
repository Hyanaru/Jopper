import type { PositionAxis } from "@jopper/domain";

const CX = 160;
const CY = 148;
const RADIUS = 86;

function point(index: number, total: number, radius: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)];
}

function polygon(axes: PositionAxis[], key: "role" | "you"): string {
  return axes.map((axis, index) => point(index, axes.length, RADIUS * axis[key]).join(",")).join(" ");
}

export function PositionChart({ axes }: { axes: PositionAxis[] }) {
  if (axes.length < 3) return null;
  const ring = (scale: number) => axes.map((_, index) => point(index, axes.length, RADIUS * scale).join(",")).join(" ");
  return (
    <div>
      <svg viewBox="0 0 320 300" className="mx-auto w-full max-w-[320px]" role="img" aria-label="Forma della posizione rispetto al tuo fit">
        {[0.25, 0.5, 0.75, 1].map((scale) => (
          <polygon key={scale} points={ring(scale)} fill="none" className="stroke-border" strokeWidth="1" />
        ))}
        {axes.map((axis, index) => {
          const [x, y] = point(index, axes.length, RADIUS);
          return <line key={axis.name} x1={CX} y1={CY} x2={x} y2={y} className="stroke-border" />;
        })}
        <polygon points={polygon(axes, "role")} fill="none" className="stroke-muted-foreground" strokeWidth="1.5" strokeDasharray="4 3" />
        <polygon points={polygon(axes, "you")} className="fill-primary/20 stroke-primary" strokeWidth="2" />
        {axes.map((axis, index) => {
          const [x, y] = point(index, axes.length, RADIUS + 28);
          return (
            <text key={axis.name} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-foreground" fontSize="11">
              {axis.name}
            </text>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-primary" /> Il tuo fit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-px w-4 border-t border-dashed border-muted-foreground" /> Livello da tenere
        </span>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
        {axes.map((axis) => (
          <li key={axis.name} className="flex justify-between gap-2 tabular-nums">
            <span>{axis.name}</span>
            <span>
              {Math.round(axis.you * 100)}
              <span className="text-muted-foreground/70">/{Math.round(axis.role * 100)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
