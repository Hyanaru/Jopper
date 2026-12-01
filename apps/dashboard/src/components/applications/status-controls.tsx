"use client";

import { useTransition } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { allowedTransitions, type ApplicationStatus } from "@jopper/domain";
import { transitionApplicationAction } from "@/app/actions/applications";
import { statusLabel } from "@/components/badges";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const PRIMARY: Partial<Record<ApplicationStatus, { to: ApplicationStatus; label: string }>> = {
  documents_ready: { to: "approved_for_fill", label: "Approva per la compilazione" },
  filling: { to: "awaiting_submit", label: "Compilazione terminata" },
  awaiting_submit: { to: "submitted", label: "Ho inviato la candidatura" },
  submitted: { to: "interview", label: "Colloquio ottenuto" },
  interview: { to: "offer", label: "Offerta ricevuta" },
  withdrawn: { to: "draft", label: "Riapri" },
};

export function StatusControls({ applicationId, status, cvApproved, hasCv }: { applicationId: string; status: ApplicationStatus; cvApproved: boolean; hasCv: boolean }) {
  const [pending, startTransition] = useTransition();
  const primary = PRIMARY[status];
  const others = allowedTransitions(status).filter((s) => s !== primary?.to);
  const go = (to: ApplicationStatus) =>
    startTransition(async () => {
      const res = await transitionApplicationAction(applicationId, to);
      if (res.ok) toast.success(`Stato: ${statusLabel(to)}`);
      else toast.error(res.error);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "draft" ? (
        <p className="text-sm text-muted-foreground">{cvApproved ? "CV approvato" : hasCv ? "Approva il CV per procedere" : "Genera e approva il CV per procedere"}</p>
      ) : null}
      {primary ? (
        <Button disabled={pending} onClick={() => go(primary.to)}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {primary.label}
        </Button>
      ) : null}
      {others.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" disabled={pending}>
              Stato <ChevronDown className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Sposta in</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {others.map((s) => (
              <DropdownMenuItem key={s} onSelect={() => go(s)} className={s === "withdrawn" || s === "rejected" ? "text-destructive" : undefined}>
                {statusLabel(s)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
