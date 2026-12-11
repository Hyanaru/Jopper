"use client";

import { useState, useTransition } from "react";
import { Check, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { OmissionHint } from "@jopper/domain";
import { acceptOmissionAction } from "@/app/actions/fit";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type ExperienceOption = { id: string; label: string };

export function OmissionHintCard({
  jobId,
  hint,
  experiences,
}: {
  jobId: string;
  hint: OmissionHint;
  experiences: ExperienceOption[];
}) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [text, setText] = useState(hint.draftFact);
  const [experienceId, setExperienceId] = useState(hint.experienceId ?? experiences[0]?.id ?? "");
  const [pending, start] = useTransition();

  if (dismissed) return null;

  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs font-medium text-foreground">Possibile omissione — conferma solo se è vero</p>
          <p className="text-sm leading-relaxed">{hint.question}</p>
          {hint.reason ? <p className="text-xs text-muted-foreground">{hint.reason}</p> : null}
          {!open ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" onClick={() => setOpen(true)}>
                Sì, integra nel profilo
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDismissed(true)}>
                No / non applicabile
              </Button>
            </div>
          ) : (
            <div className="space-y-3 border-t border-primary/15 pt-3">
              {experiences.length ? (
                <div className="space-y-1.5">
                  <Label htmlFor={`omit-exp-${hint.id}`}>Esperienza</Label>
                  <Select value={experienceId} onValueChange={setExperienceId}>
                    <SelectTrigger id={`omit-exp-${hint.id}`} className="w-full">
                      <SelectValue placeholder="Scegli l'esperienza" />
                    </SelectTrigger>
                    <SelectContent>
                      {experiences.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor={`omit-text-${hint.id}`}>Cosa confermi (anche note grezze)</Label>
                <Textarea
                  id={`omit-text-${hint.id}`}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={3}
                  className={cn("text-sm")}
                  placeholder="Gestione della commessa e monitoraggio KPI…"
                />
                <p className="text-[11px] text-muted-foreground">
                  L&apos;AI rielabora in bullet impersonale, skill trasversali e nota vault — senza inventare.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pending || !experienceId || !text.trim()}
                  onClick={() =>
                    start(async () => {
                      const result = await acceptOmissionAction({
                        jobId,
                        requirementId: hint.requirementId,
                        experienceId,
                        text,
                        skills: hint.skills,
                      });
                      if (result.ok) {
                        toast.success(result.message ?? "Salvato");
                        setDismissed(true);
                      } else toast.error(result.error);
                    })
                  }
                >
                  <Check />
                  {pending ? "Elaborazione…" : "Elabora e salva nel vault"}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
                  Annulla
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
