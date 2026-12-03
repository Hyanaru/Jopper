"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import type { AtsSource, RemotePolicy, SavedSearch } from "@jopper/domain";
import { saveSearchAction } from "@/app/actions/searches";
import { TagInput } from "@/components/tag-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

const MODES: { value: RemotePolicy; label: string }[] = [
  { value: "remote", label: "Remoto" },
  { value: "hybrid", label: "Ibrido" },
  { value: "onsite", label: "In presenza" },
];

const DEFAULT_SOURCE: AtsSource = { type: "adzuna", country: "it" };

function searchName(locations: string[], policies: RemotePolicy[]) {
  const where = locations.join(", ");
  const how = MODES.filter((mode) => policies.includes(mode.value))
    .map((mode) => mode.label)
    .join(", ");
  if (where && how) return `${where} · ${how}`;
  return where || how || "Ricerca";
}

export function SearchFormDialog({
  initial,
  sources = [DEFAULT_SOURCE],
  keywords = [],
}: {
  initial?: SavedSearch;
  /** Sources copied from searches already saved. New searches do not ask for them again. */
  sources?: AtsSource[];
  /** Keywords taken from the roles and skills of searches already run. */
  keywords?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [locations, setLocations] = useState<string[]>(initial?.locations ?? []);
  const [remotePolicies, setRemotePolicies] = useState<RemotePolicy[]>(initial?.remotePolicies.filter((policy) => policy !== "unknown") ?? []);
  const [pending, startTransition] = useTransition();
  const shownKeywords = initial?.keywords.length ? initial.keywords : keywords;

  const openDialog = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setLocations(initial?.locations ?? []);
    setRemotePolicies(initial?.remotePolicies.filter((policy) => policy !== "unknown") ?? []);
  };

  const toggle = (value: RemotePolicy) => {
    setRemotePolicies((current) => (current.includes(value) ? current.filter((policy) => policy !== value) : [...current, value]));
  };

  const save = () =>
    startTransition(async () => {
      const name = searchName(locations, remotePolicies);
      const draft = initial
        ? { ...initial, name, locations, remotePolicies }
        : {
            name,
            enabled: true,
            keywords: [] as string[],
            excludeKeywords: [] as string[],
            locations,
            remotePolicies,
            sources,
            intervalMinutes: 12 * 60,
            maxDaysOld: 30,
          };
      const res = await saveSearchAction(draft);
      if (res.ok) {
        toast.success("Ricerca salvata");
        setOpen(false);
      } else toast.error(res.error);
    });

  return (
    <Dialog open={open} onOpenChange={openDialog}>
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
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initial ? "Modifica ricerca" : "Nuova ricerca"}</DialogTitle>
          <DialogDescription>Scegli dove vuoi lavorare e la modalità. Le parole chiave restano quelle delle ricerche già fatte.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5">
          <div className="space-y-1.5">
            <Label htmlFor="search-location">Posizione</Label>
            <TagInput id="search-location" value={locations} onChange={setLocations} placeholder="Palermo, Catania..." />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Modalità</legend>
            <div className="grid grid-cols-3 gap-2">
              {MODES.map(({ value, label }) => {
                const active = remotePolicies.includes(value);
                return (
                  <Button key={value} type="button" variant={active ? "default" : "outline"} className="px-2 text-xs sm:text-sm" aria-pressed={active} onClick={() => toggle(value)}>
                    {label}
                  </Button>
                );
              })}
            </div>
          </fieldset>
          <div className="space-y-2">
            <p className="text-sm font-medium">Parole chiave</p>
            {shownKeywords.length ? (
              <div className="flex flex-wrap gap-1.5">
                {shownKeywords.map((keyword) => (
                  <Badge key={keyword} variant="secondary" className="font-normal">
                    {keyword}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Ancora nessuna. Arrivano da profilo e candidature già inviate.</p>
            )}
            <p className="text-xs text-pretty text-muted-foreground">Non si reimpostano qui: si aggiornano da sole con le ricerche e le candidature già fatte.</p>
          </div>
        </div>
        <DialogFooter>
          <Button className="w-full sm:w-auto" onClick={save} disabled={pending || remotePolicies.length === 0}>
            {pending ? "Salvo..." : "Salva"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
