"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { saveSearchMemoryNotesAction } from "@/app/actions/searches";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

interface SentItem {
  company: string;
  title: string;
  location: string;
  statusLabel: string;
  at: string | null;
}

interface FitItem {
  company: string;
  title: string;
  location: string;
  score: number;
}

export function SearchMemoryCard({
  summary,
  updatedLabel,
  roles,
  terms,
  avoid,
  preferenceLine,
  sent,
  sentTotal,
  bestFits,
  bestFitTotal,
  notes,
  filePath,
}: {
  summary: string;
  updatedLabel: string;
  roles: string[];
  terms: string[];
  avoid: string[];
  preferenceLine: string;
  sent: SentItem[];
  sentTotal: number;
  bestFits: FitItem[];
  bestFitTotal: number;
  notes: string;
  filePath: string;
}) {
  const [draft, setDraft] = useState(notes);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const res = await saveSearchMemoryNotesAction(draft);
      if (res.ok) toast.success("Memoria aggiornata");
      else toast.error(res.error);
    });

  return (
    <Card className="mb-8">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <CardTitle>Memoria di ricerca</CardTitle>
          <CardDescription className="max-w-2xl text-pretty">{summary}</CardDescription>
          <p className="text-xs text-muted-foreground">Aggiornata {updatedLabel}</p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0" disabled={pending} onClick={save}>
          <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} />
          {pending ? "Aggiorno..." : "Aggiorna memoria"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">{preferenceLine}</p>
        <div className="grid gap-5 sm:grid-cols-3">
          <TermGroup label="Ruoli" items={roles} empty="Nessun ruolo ancora" />
          <TermGroup label="Competenze" items={terms} empty="Nessuna competenza ricorrente" />
          <TermGroup label="Da evitare" items={avoid} empty="Nessuna esclusione" muted />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <h2 className="text-sm font-medium">Candidature inviate</h2>
            {sent.length === 0 ? (
              <p className="text-sm text-muted-foreground">Quando segni una candidatura come inviata, ruolo e azienda entrano qui.</p>
            ) : (
              <ul className="space-y-2">
                {sent.map((item) => (
                  <li key={`${item.at}-${item.company}-${item.title}`} className="text-sm">
                    <span className="font-medium">{item.title}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {item.company} · {item.statusLabel}
                      {item.location ? ` · ${item.location}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {sentTotal > sent.length ? <p className="text-xs text-muted-foreground">e altre {sentTotal - sent.length} nel file</p> : null}
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-medium">Fit alto</h2>
            {bestFits.length === 0 ? (
              <p className="text-sm text-muted-foreground">Qui compaiono le offerte con decisione candidati per cui non hai ancora aperto una candidatura.</p>
            ) : (
              <ul className="space-y-2">
                {bestFits.map((item) => (
                  <li key={`${item.company}-${item.title}`} className="text-sm">
                    <span className="font-medium">{item.title}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {item.company} · {Math.round(item.score * 100)}/100
                      {item.location ? ` · ${item.location}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {bestFitTotal > bestFits.length ? <p className="text-xs text-muted-foreground">e altre {bestFitTotal - bestFits.length} nel file</p> : null}
          </div>
        </div>
        <div className="space-y-2">
          <label htmlFor="search-memory-notes" className="text-sm font-medium">
            Note
          </label>
          <Textarea
            id="search-memory-notes"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={"+ platform\n- consulenza\nPreferisco aziende di prodotto."}
            className="min-h-28"
          />
          <p className="text-xs text-pretty text-muted-foreground">
            Una riga che inizia con + aggiunge una competenza, una con - la esclude. Il resto resta nel file e non cambia i filtri. Aggiorna per rigenerare il file tenendo queste note.
          </p>
          <p className="text-xs break-all text-muted-foreground">
            File <code className="font-mono">{filePath}</code>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function TermGroup({ label, items, empty, muted = false }: { label: string; items: string[]; empty: string; muted?: boolean }) {
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium">{label}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <Badge key={item} variant={muted ? "outline" : "secondary"}>
              {item}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
