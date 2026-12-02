"use client";

import { useRef, useState, useTransition } from "react";
import { FileText, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { ProfileProposal } from "@jopper/core";
import type { CandidateProfile } from "@jopper/domain";
import { importDocumentsAction, proposeProfileAction, removeDocumentAction, saveProfileAction } from "@/app/actions/profile";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const KIND_LABELS: Record<string, string> = {
  source_cv: "CV sorgente",
  cv_example: "Esempio CV",
  cover_example: "Esempio cover letter",
  cv_template: "Template CV (PDF o DOCX)",
  experience_notes: "Note ed esperienze",
};

interface DocSummary {
  id: string;
  name: string;
  kind: string;
  format: string;
  importedAt: string;
}

export function ProfileImport({ documents, aiAvailable, currentProfile }: { documents: DocSummary[]; aiAvailable: boolean; currentProfile: CandidateProfile }) {
  const [kind, setKind] = useState("source_cv");
  const [selected, setSelected] = useState<string[]>(() => documents.filter((d) => d.kind === "source_cv" || d.kind === "experience_notes").map((d) => d.id));
  const [proposal, setProposal] = useState<ProfileProposal | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const importable = documents.filter((d) => d.kind !== "cv_template");

  const upload = (formData: FormData) =>
    startTransition(async () => {
      formData.set("kind", kind);
      const res = await importDocumentsAction(formData);
      if (res.ok) {
        toast.success(`${res.data} documento/i importato/i`);
        if (fileRef.current) fileRef.current.value = "";
      } else toast.error(res.error);
    });

  const propose = () =>
    startTransition(async () => {
      const ids = selected.length > 0 ? selected : importable.map((d) => d.id);
      const res = await proposeProfileAction(ids);
      if (res.ok) setProposal(res.data);
      else toast.error(res.error);
    });

  const approve = () =>
    startTransition(async () => {
      if (!proposal) return;
      const res = await saveProfileAction(proposal.profile, `Import da ${proposal.sourceDocumentIds.length} documento/i`);
      if (res.ok) {
        toast.success(`Profilo salvato come v${res.data}`);
        setProposal(null);
        setSelected([]);
      } else toast.error(res.error);
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Carica documenti</CardTitle>
          <CardDescription>DOCX, PDF, Markdown o testo. I file restano nella cartella locale <code className="font-mono text-xs">data/vault</code>.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={upload} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="doc-kind">Tipo</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger id="doc-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(KIND_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Un PDF caricato come template diventa un DOCX con le stesse sezioni e i segnaposto necessari. Le note ed esperienze vengono fuse nel profilo e usate per il match.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="doc-files">File</Label>
              <input
                ref={fileRef}
                id="doc-files"
                name="files"
                type="file"
                multiple
                accept=".docx,.pdf,.md,.txt,.zip"
                className="block w-full cursor-pointer rounded-md border border-input bg-background text-sm file:mr-3 file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium"
              />
            </div>
            <Button type="submit" disabled={pending} className="w-full sm:w-auto">
              <Upload className="size-4" /> Importa
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Documenti nel vault</CardTitle>
          <CardDescription>Seleziona i CV da cui estrarre una proposta di profilo strutturato.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {documents.length === 0 ? <p className="text-sm text-muted-foreground">Ancora nessun documento.</p> : null}
          {documents.map((doc) => (
            <div key={doc.id} className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
              {doc.kind !== "cv_template" ? (
                <Checkbox
                  checked={selected.includes(doc.id)}
                  onCheckedChange={(checked) => setSelected((s) => (checked ? [...s, doc.id] : s.filter((x) => x !== doc.id)))}
                  aria-label={`Seleziona ${doc.name}`}
                />
              ) : (
                <FileText className="size-4 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{doc.name}</p>
                <p className="text-xs text-muted-foreground">{new Date(doc.importedAt).toLocaleDateString("it-IT")}</p>
              </div>
              <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
                {KIND_LABELS[doc.kind] ?? doc.kind}
              </Badge>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Elimina ${doc.name}`}
                onClick={() =>
                  startTransition(async () => {
                    const res = await removeDocumentAction(doc.id);
                    if (!res.ok) toast.error(res.error);
                  })
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Button onClick={propose} disabled={pending || !aiAvailable || importable.length === 0}>
            <Sparkles className="size-4" /> Genera proposta profilo
          </Button>
          {!aiAvailable ? (
            <p className="text-xs text-muted-foreground">Configura un provider AI in Impostazioni, oppure compila il profilo a mano nell&apos;editor.</p>
          ) : importable.length === 0 ? (
            <p className="text-xs text-muted-foreground">Carica almeno un CV sorgente. Il template DOCX non viene usato per estrarre il profilo.</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {selected.length > 0 ? `${selected.length} document${selected.length === 1 ? "o" : "i"} selezionat${selected.length === 1 ? "o" : "i"}.` : "Nessuna selezione: uso tutti i CV caricati."} Nome e contatti restano in locale e vengono pseudonimizzati prima dell&apos;invio.
            </p>
          )}
        </CardFooter>
      </Card>

      {proposal ? (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Proposta da verificare</CardTitle>
            <CardDescription>Nulla è stato salvato. Controlla e approva per creare una nuova versione del profilo.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {proposal.uncertainties.length > 0 ? (
              <Alert>
                <AlertTitle>Da verificare</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {proposal.uncertainties.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {proposal.changes.length === 0 ? <span className="text-sm text-muted-foreground">Nessuna novità rispetto al profilo attuale.</span> : null}
              {proposal.changes.map((c) => (
                <Badge key={c} variant="secondary">
                  {c}
                </Badge>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {proposal.profile.experiences.map((exp) => {
                const isNew = !currentProfile.experiences.some((e) => e.id === exp.id);
                return (
                  <div key={exp.id} className="rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">
                        {exp.title} · {exp.company}
                      </p>
                      {isNew ? <Badge className="shrink-0">nuova</Badge> : null}
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {exp.start} – {exp.end ?? "oggi"}
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                      {exp.achievements.slice(0, 4).map((a) => (
                        <li key={a.id}>{a.text}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </CardContent>
          <CardFooter className="gap-2">
            <Button onClick={approve} disabled={pending}>
              Approva e salva
            </Button>
            <Button variant="ghost" onClick={() => setProposal(null)}>
              Scarta
            </Button>
          </CardFooter>
        </Card>
      ) : null}
    </div>
  );
}
