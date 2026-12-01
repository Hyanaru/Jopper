"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { AtsSource, RemotePolicy, SavedSearch } from "@jopper/domain";
import { saveSearchAction } from "@/app/actions/searches";
import { TagInput } from "@/components/tag-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Draft = Omit<SavedSearch, "id" | "lastRunAt"> & { id?: string; lastRunAt?: string | null };

const EMPTY: Draft = {
  name: "",
  enabled: true,
  keywords: [],
  excludeKeywords: [],
  locations: [],
  remotePolicies: [],
  sources: [],
  intervalMinutes: 720,
  maxDaysOld: 30,
};

const REMOTE: { value: RemotePolicy; label: string }[] = [
  { value: "remote", label: "Remoto" },
  { value: "hybrid", label: "Ibrido" },
  { value: "onsite", label: "In sede" },
];

function emptySource(type: AtsSource["type"]): AtsSource {
  switch (type) {
    case "greenhouse":
      return { type, boardToken: "" };
    case "lever":
      return { type, site: "", region: "global" };
    case "smartrecruiters":
      return { type, companyId: "" };
    case "adzuna":
      return { type, country: "it" };
  }
}

export function SearchFormDialog({ initial }: { initial?: SavedSearch }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(initial ?? EMPTY);
  const [pending, startTransition] = useTransition();

  const setSource = (index: number, next: AtsSource) => setDraft((d) => ({ ...d, sources: d.sources.map((s, i) => (i === index ? next : s)) }));

  const save = () =>
    startTransition(async () => {
      const res = await saveSearchAction(draft);
      if (res.ok) {
        toast.success("Ricerca salvata");
        setOpen(false);
        if (!initial) setDraft(EMPTY);
      } else toast.error(res.error);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {initial ? (
          <Button size="sm" variant="outline">
            <Pencil className="size-4" /> Modifica
          </Button>
        ) : (
          <Button>
            <Plus className="size-4" /> Nuova ricerca
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial ? "Modifica ricerca" : "Nuova ricerca"}</DialogTitle>
          <DialogDescription>Le parole chiave vengono cercate in titolo e descrizione; le esclusioni solo nel titolo.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Nome</Label>
            <Input id="s-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Backend Milano / remoto" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Parole chiave</Label>
              <TagInput value={draft.keywords} onChange={(keywords) => setDraft({ ...draft, keywords })} placeholder="backend, golang..." />
            </div>
            <div className="space-y-1.5">
              <Label>Escludi (titolo)</Label>
              <TagInput value={draft.excludeKeywords} onChange={(excludeKeywords) => setDraft({ ...draft, excludeKeywords })} placeholder="intern, stage..." />
            </div>
            <div className="space-y-1.5">
              <Label>Località</Label>
              <TagInput value={draft.locations} onChange={(locations) => setDraft({ ...draft, locations })} placeholder="Milano, Milan..." />
            </div>
            <div className="space-y-1.5">
              <Label>Modalità</Label>
              <div className="flex flex-wrap gap-2 pt-1">
                {REMOTE.map(({ value, label }) => {
                  const active = draft.remotePolicies.includes(value);
                  return (
                    <Badge key={value} asChild variant={active ? "default" : "outline"} className="cursor-pointer">
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setDraft({ ...draft, remotePolicies: active ? draft.remotePolicies.filter((r) => r !== value) : [...draft.remotePolicies, value] })
                        }
                      >
                        {label}
                      </button>
                    </Badge>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-interval">Frequenza (ore)</Label>
              <Input
                id="s-interval"
                type="number"
                min={1}
                value={Math.round(draft.intervalMinutes / 60)}
                onChange={(e) => setDraft({ ...draft, intervalMinutes: Math.max(1, Number(e.target.value)) * 60 })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-age">Età massima offerta (giorni)</Label>
              <Input id="s-age" type="number" min={1} value={draft.maxDaysOld} onChange={(e) => setDraft({ ...draft, maxDaysOld: Math.max(1, Number(e.target.value)) })} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Fonti</Label>
              <Select value="" onValueChange={(type) => setDraft({ ...draft, sources: [...draft.sources, emptySource(type as AtsSource["type"])] })}>
                <SelectTrigger size="sm" className="w-auto" aria-label="Aggiungi fonte">
                  <SelectValue placeholder="Aggiungi fonte" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="greenhouse">Greenhouse (board azienda)</SelectItem>
                  <SelectItem value="lever">Lever (sito azienda)</SelectItem>
                  <SelectItem value="smartrecruiters">SmartRecruiters (azienda)</SelectItem>
                  <SelectItem value="adzuna">Adzuna (aggregatore)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.sources.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Esempio: per <span className="font-mono">boards.greenhouse.io/acme</span> aggiungi Greenhouse con token <span className="font-mono">acme</span>.
              </p>
            ) : null}
            {draft.sources.map((source, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg border p-2">
                <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground capitalize">{source.type}</span>
                {source.type === "greenhouse" ? (
                  <Input value={source.boardToken} placeholder="board token" onChange={(e) => setSource(i, { ...source, boardToken: e.target.value.trim() })} />
                ) : null}
                {source.type === "lever" ? (
                  <>
                    <Input value={source.site} placeholder="nome sito" onChange={(e) => setSource(i, { ...source, site: e.target.value.trim() })} />
                    <Select value={source.region} onValueChange={(region) => setSource(i, { ...source, region: region as "global" | "eu" })}>
                      <SelectTrigger className="w-24" aria-label="Regione">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="global">Global</SelectItem>
                        <SelectItem value="eu">EU</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                ) : null}
                {source.type === "smartrecruiters" ? (
                  <Input value={source.companyId} placeholder="company id" onChange={(e) => setSource(i, { ...source, companyId: e.target.value.trim() })} />
                ) : null}
                {source.type === "adzuna" ? (
                  <Input value={source.country} maxLength={2} placeholder="it" onChange={(e) => setSource(i, { ...source, country: e.target.value.trim().toLowerCase() })} />
                ) : null}
                <Button type="button" size="icon" variant="ghost" aria-label="Rimuovi fonte" onClick={() => setDraft({ ...draft, sources: draft.sources.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button onClick={save} disabled={pending || !draft.name}>
            Salva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
