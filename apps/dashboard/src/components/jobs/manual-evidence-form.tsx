"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { acceptOmissionAction } from "@/app/actions/fit";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function ManualEvidenceForm({
  jobId,
  requirementId,
  experiences,
  defaultExperienceId,
}: {
  jobId: string;
  requirementId: string;
  experiences: { id: string; label: string }[];
  defaultExperienceId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [text, setText] = useState("");
  const [experienceId, setExperienceId] = useState(defaultExperienceId ?? experiences[0]?.id ?? "");
  const [pending, start] = useTransition();

  if (done || experiences.length === 0) return null;

  if (!open) {
    return (
      <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(true)}>
        <Plus className="size-3.5" />
        Aggiungi un fatto dal mio percorso
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">
        L&apos;AI rielabora il testo in evidenze impersonali, skill trasversali e nota vault (senza inventare). Poi il fit viene ricalcolato.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={`manual-exp-${requirementId}`}>Esperienza</Label>
        <Select value={experienceId} onValueChange={setExperienceId}>
          <SelectTrigger id={`manual-exp-${requirementId}`} className="w-full">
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
      <div className="space-y-1.5">
        <Label htmlFor={`manual-text-${requirementId}`}>Cosa confermi (anche note grezze)</Label>
        <Textarea
          id={`manual-text-${requirementId}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="Gestione della commessa, monitoraggio KPI e coordinamento stakeholder…"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending || !experienceId || !text.trim()}
          onClick={() =>
            start(async () => {
              const result = await acceptOmissionAction({ jobId, requirementId, experienceId, text });
              if (result.ok) {
                toast.success(result.message ?? "Salvato");
                setDone(true);
              } else toast.error(result.error);
            })
          }
        >
          {pending ? "Elaborazione…" : "Elabora e salva nel vault"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
          Annulla
        </Button>
      </div>
    </div>
  );
}
