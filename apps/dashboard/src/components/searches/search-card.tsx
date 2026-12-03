"use client";

import { useTransition } from "react";
import { Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { SavedSearch } from "@jopper/domain";
import { deleteSearchAction, runSearchNowAction, saveSearchAction } from "@/app/actions/searches";
import { SearchFormDialog } from "@/components/searches/search-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

function sourceLabel(s: SavedSearch["sources"][number]) {
  switch (s.type) {
    case "greenhouse":
      return `Greenhouse · ${s.boardToken}`;
    case "lever":
      return `Lever · ${s.site}${s.region === "eu" ? " (EU)" : ""}`;
    case "smartrecruiters":
      return `SmartRecruiters · ${s.companyId}`;
    case "adzuna":
      return `Adzuna · ${s.country.toUpperCase()}`;
  }
}

const MODE_LABEL: Record<string, string> = { remote: "Remoto", hybrid: "Ibrido", onsite: "In presenza" };

export function SearchCard({ search, keywords = [] }: { search: SavedSearch; keywords?: string[] }) {
  const [pending, startTransition] = useTransition();
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <CardTitle className="truncate">{search.name}</CardTitle>
          <p className="text-xs text-muted-foreground">
            Ogni {Math.round(search.intervalMinutes / 60)} h · ultima esecuzione {search.lastRunAt ? new Date(search.lastRunAt).toLocaleString("it-IT") : "mai"}
          </p>
        </div>
        <Switch
          checked={search.enabled}
          aria-label="Attiva ricerca"
          onCheckedChange={(enabled) =>
            startTransition(async () => {
              const res = await saveSearchAction({ ...search, enabled });
              if (!res.ok) toast.error(res.error);
            })
          }
        />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {search.locations.length ? search.locations.join(", ") : "Qualsiasi posizione"}
          {search.remotePolicies.length ? ` · ${search.remotePolicies.map((policy) => MODE_LABEL[policy] ?? policy).join(", ")}` : ""}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {(search.keywords.length ? search.keywords : keywords).map((k) => (
            <Badge key={k} variant="secondary">
              {k}
            </Badge>
          ))}
          {search.excludeKeywords.map((k) => (
            <Badge key={k} variant="outline" className="text-muted-foreground line-through">
              {k}
            </Badge>
          ))}
        </div>
        {search.keywords.length === 0 ? <p className="text-xs text-muted-foreground">Parole chiave dalle ricerche già fatte.</p> : null}
        <ul className="space-y-1 text-xs text-muted-foreground">
          {search.sources.map((s, i) => (
            <li key={i} className="font-mono">
              {sourceLabel(s)}
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="gap-2">
        <Button
          size="sm"
          disabled={pending || search.sources.length === 0}
          onClick={() =>
            startTransition(async () => {
              const res = await runSearchNowAction(search.id);
              if (!res.ok) return void toast.error(res.error);
              const { fetched, matched, created, errors } = res.data;
              toast.success(`${fetched} scaricate · ${matched} pertinenti · ${created} nuove`);
              errors.forEach((e) => toast.warning(`${e.source}: ${e.error}`));
            })
          }
        >
          <Play className="size-4" /> {pending ? "In esecuzione..." : "Esegui ora"}
        </Button>
        <SearchFormDialog initial={search} keywords={keywords} />
        <Button
          size="icon"
          variant="ghost"
          className="ml-auto"
          aria-label="Elimina ricerca"
          onClick={() =>
            startTransition(async () => {
              if (!confirm(`Eliminare la ricerca "${search.name}"?`)) return;
              const res = await deleteSearchAction(search.id);
              if (!res.ok) toast.error(res.error);
            })
          }
        >
          <Trash2 className="size-4" />
        </Button>
      </CardFooter>
    </Card>
  );
}
