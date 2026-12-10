"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Check, Download, FileText, Loader2, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { CoverLetterContent, TailoredCv } from "@jopper/documents";
import type { DocumentArtifact } from "@jopper/domain";
import {
  generateCoverLetterAction,
  generateCvAction,
  reviseCvAction,
  saveManualCoverLetterAction,
  setDocumentStatusAction,
} from "@/app/actions/applications";
import { TagInput } from "@/components/tag-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Kind = "cv" | "cover_letter";

interface Props {
  kind: Kind;
  applicationId: string;
  docs: DocumentArtifact[];
  evidence: Record<string, string>;
  experiences: Record<string, { title: string; company: string; evidenceIds: string[] }>;
  aiAvailable: boolean;
}

const STATUS = {
  draft: { label: "Bozza", className: "" },
  approved: { label: "Approvato", className: "border-success/30 bg-success/10 text-success" },
  rejected: { label: "Rifiutato", className: "text-muted-foreground line-through" },
} as const;

function origin(doc: DocumentArtifact) {
  if (doc.promptVersion === "user-edit") return "modificato da te";
  return doc.aiProvider ? `AI · ${doc.aiProvider}` : "locale, senza AI";
}

export function DocumentPanel({ kind, applicationId, docs, evidence, experiences, aiAvailable }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [notes, setNotes] = useState("");
  const doc = docs.find((d) => d.id === selectedId) ?? docs[0] ?? null;
  const label = kind === "cv" ? "CV" : "cover letter";

  const run = (fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>, success: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        setSelectedId(null);
        setEditing(false);
      } else toast.error(res.error);
    });

  const generate = () =>
    run(() => (kind === "cv" ? generateCvAction(applicationId) : generateCoverLetterAction(applicationId, notes)), `Nuova versione di ${label} generata`);

  if (!doc && !editing) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{kind === "cv" ? "CV su misura" : "Cover letter"}</CardTitle>
          <CardDescription>
            {kind === "cv"
              ? "Seleziona e riformula i tuoi risultati più rilevanti per questa offerta usando il tuo template. In italiano i bullet sono impersonali (Progettazione e sviluppo di…), non «Progetta…». Ogni bullet cita un fatto del profilo."
              : "Una lettera specifica per azienda e ruolo, con 2 prove concrete e un piano onesto per i gap colmabili."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {kind === "cover_letter" ? (
            <div className="space-y-2">
              <Label htmlFor="motivation">Perché ti interessa (opzionale, migliora molto il risultato)</Label>
              <Textarea id="motivation" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Es. uso il loro prodotto da 2 anni, mi interessa il dominio pagamenti..." />
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button onClick={generate} disabled={pending || (kind === "cover_letter" && !aiAvailable)}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Genera {label}
            </Button>
            {kind === "cover_letter" ? (
              <Button variant="outline" onClick={() => setEditing(true)} disabled={pending}>
                <Pencil className="size-4" /> Scrivi a mano
              </Button>
            ) : null}
          </div>
          {kind === "cover_letter" && !aiAvailable ? <p className="text-xs text-muted-foreground">Configura un provider AI in Impostazioni per generarla.</p> : null}
          {kind === "cv" && !aiAvailable ? <p className="text-xs text-muted-foreground">Senza AI i risultati vengono ordinati per rilevanza senza riformulazione.</p> : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {docs.length > 0 && doc ? (
              <Select value={doc.id} onValueChange={(v) => { setSelectedId(v); setEditing(false); }}>
                <SelectTrigger className="h-8 w-auto min-w-36" aria-label="Versione">
                  <SelectValue>
                    v{doc.version} · {STATUS[doc.status].label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {docs.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      v{d.version} · {STATUS[d.status].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {doc ? (
              <>
                <Badge variant="outline" className={cn("font-normal", STATUS[doc.status].className)}>
                  {STATUS[doc.status].label}
                </Badge>
                <span className="text-xs text-muted-foreground">{origin(doc)}</span>
              </>
            ) : null}
          </div>
          {doc && !editing ? (
            <div className="flex flex-wrap gap-2">
              {doc.status !== "approved" ? (
                <Button size="sm" disabled={pending} onClick={() => run(() => setDocumentStatusAction(applicationId, doc.id, "approved"), `${label} approvato`)}>
                  <Check className="size-4" /> Approva
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setDocumentStatusAction(applicationId, doc.id, "draft"), "Approvazione revocata")}>
                  Revoca approvazione
                </Button>
              )}
              {doc.status === "draft" ? (
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setDocumentStatusAction(applicationId, doc.id, "rejected"), "Versione rifiutata")}>
                  <X className="size-4" /> Rifiuta
                </Button>
              ) : null}
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditing(true)}>
                <Pencil className="size-4" /> Modifica
              </Button>
              <Button size="sm" variant="outline" disabled={pending || (kind === "cover_letter" && !aiAvailable)} onClick={generate}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Rigenera
              </Button>
            </div>
          ) : null}
        </div>
        {doc && !editing ? (
          <div className="flex flex-wrap gap-2">
            {(["docx", "pdf", "md"] as const).map((format) =>
              doc.files.some((f) => f.format === format) ? (
                <Button key={format} size="sm" variant="secondary" asChild>
                  <a href={`/api/documents/${doc.id}/${format}`}>
                    <Download className="size-3.5" /> {format.toUpperCase()}
                  </a>
                </Button>
              ) : null,
            )}
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-6">
        {doc?.quality && !editing ? <QualityPanel quality={doc.quality} /> : null}
        {editing ? (
          kind === "cv" && doc ? (
            <CvEditor
              initial={doc.content as TailoredCv}
              experiences={experiences}
              evidence={evidence}
              pending={pending}
              onCancel={() => setEditing(false)}
              onSave={(cv) => run(() => reviseCvAction(applicationId, cv), "Nuova versione salvata")}
            />
          ) : (
            <CoverEditor
              initial={doc ? coverText(doc.content as CoverLetterContent) : ""}
              pending={pending}
              onCancel={() => setEditing(false)}
              onSave={(text) => run(() => saveManualCoverLetterAction(applicationId, text), "Nuova versione salvata")}
            />
          )
        ) : doc ? (
          kind === "cv" ? (
            <CvPreview cv={doc.content as TailoredCv} experiences={experiences} evidence={evidence} />
          ) : (
            <CoverPreview content={doc.content as CoverLetterContent} evidence={evidence} />
          )
        ) : null}
      </CardContent>
    </Card>
  );
}

function coverText(c: CoverLetterContent) {
  return [c.greeting, ...c.paragraphs.map((p) => p.text), c.closing].filter(Boolean).join("\n\n");
}

function QualityPanel({ quality }: { quality: NonNullable<DocumentArtifact["quality"]> }) {
  const coverage = Math.round(quality.mustKeywordCoverage * 100);
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>
          <span className="text-muted-foreground">Requisiti obbligatori citati </span>
          <span className={cn("font-medium tabular-nums", coverage >= 80 ? "text-success" : coverage < 60 ? "text-destructive" : "")}>{coverage}%</span>
        </span>
        <span>
          <span className="text-muted-foreground">Parole </span>
          <span className="font-medium tabular-nums">{quality.wordCount}</span>
        </span>
        {quality.lengthVsExamples !== null ? (
          <span>
            <span className="text-muted-foreground">vs tuoi esempi </span>
            <span className="font-medium tabular-nums">{Math.round(quality.lengthVsExamples * 100)}%</span>
          </span>
        ) : null}
      </div>
      {quality.warnings.length ? (
        <ul className="space-y-1">
          {quality.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" /> {w}
            </li>
          ))}
        </ul>
      ) : null}
      {quality.missingMustKeywords.length ? (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Requisiti non menzionati ({quality.missingMustKeywords.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {quality.missingMustKeywords.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {quality.unsupportedClaims.length ? (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Contenuti rimossi perché non supportati ({quality.unsupportedClaims.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {quality.unsupportedClaims.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function EvidenceChips({ ids, evidence }: { ids: string[]; evidence: Record<string, string> }) {
  if (!ids.length) return null;
  return (
    <span className="ml-1 inline-flex gap-1 align-middle">
      {ids.map((id, i) => (
        <Tooltip key={id}>
          <TooltipTrigger asChild>
            <button type="button" className="rounded bg-success/10 px-1 font-mono text-[10px] leading-4 text-success" aria-label={`Evidenza: ${evidence[id] ?? id}`}>
              {i + 1}
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">{evidence[id] ?? id}</TooltipContent>
        </Tooltip>
      ))}
    </span>
  );
}

function CvPreview({ cv, experiences, evidence }: { cv: TailoredCv; experiences: Props["experiences"]; evidence: Props["evidence"] }) {
  return (
    <article className="space-y-5 text-sm">
      <div className="space-y-1.5">
        <p className="text-base font-medium">{cv.headline}</p>
        <p className="leading-relaxed text-muted-foreground">{cv.summary}</p>
      </div>
      {cv.experiences.map((exp) => {
        const meta = experiences[exp.experienceId];
        return (
          <section key={exp.experienceId} className="space-y-1.5">
            <h3 className="font-medium">
              {meta?.title} <span className="font-normal text-muted-foreground">· {meta?.company}</span>
            </h3>
            {exp.bullets.length ? (
              <ul className="list-disc space-y-1 pl-5 marker:text-muted-foreground">
                {exp.bullets.map((b, i) => (
                  <li key={i} className="leading-relaxed">
                    {b.text}
                    <EvidenceChips ids={b.evidenceIds} evidence={evidence} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Solo intestazione (nessun bullet)</p>
            )}
          </section>
        );
      })}
      {cv.skills.length ? (
        <div className="flex flex-wrap gap-1.5">
          {cv.skills.map((s) => (
            <Badge key={s} variant="secondary" className="font-normal">
              {s}
            </Badge>
          ))}
        </div>
      ) : null}
    </article>
  );
}

function CoverPreview({ content, evidence }: { content: CoverLetterContent; evidence: Props["evidence"] }) {
  return (
    <article className="max-w-prose space-y-4 text-sm leading-relaxed">
      <p>{content.greeting}</p>
      {content.paragraphs.map((p, i) => (
        <p key={i}>
          {p.text}
          <EvidenceChips ids={p.evidenceIds} evidence={evidence} />
        </p>
      ))}
      <p className="whitespace-pre-line">{content.closing}</p>
    </article>
  );
}

function CvEditor({
  initial,
  experiences,
  evidence,
  pending,
  onSave,
  onCancel,
}: {
  initial: TailoredCv;
  experiences: Props["experiences"];
  evidence: Props["evidence"];
  pending: boolean;
  onSave: (cv: TailoredCv) => void;
  onCancel: () => void;
}) {
  const [cv, setCv] = useState<TailoredCv>(initial);
  const setBullet = (ei: number, bi: number, text: string) =>
    setCv((c) => ({ ...c, experiences: c.experiences.map((e, i) => (i === ei ? { ...e, bullets: e.bullets.map((b, j) => (j === bi ? { ...b, text } : b)) } : e)) }));
  const removeBullet = (ei: number, bi: number) =>
    setCv((c) => ({ ...c, experiences: c.experiences.map((e, i) => (i === ei ? { ...e, bullets: e.bullets.filter((_, j) => j !== bi) } : e)) }));
  const addBullet = (ei: number, evidenceId: string) =>
    setCv((c) => ({
      ...c,
      experiences: c.experiences.map((e, i) => (i === ei ? { ...e, bullets: [...e.bullets, { text: evidence[evidenceId]?.split(" — ")[0] ?? "", evidenceIds: [evidenceId] }] } : e)),
    }));

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="cv-headline">Titolo</Label>
        <Input id="cv-headline" value={cv.headline} onChange={(e) => setCv({ ...cv, headline: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="cv-summary">Profilo</Label>
        <Textarea id="cv-summary" rows={4} value={cv.summary} onChange={(e) => setCv({ ...cv, summary: e.target.value })} />
      </div>
      {cv.experiences.map((exp, ei) => {
        const meta = experiences[exp.experienceId];
        const used = new Set(exp.bullets.flatMap((b) => b.evidenceIds));
        const available = (meta?.evidenceIds ?? []).filter((id) => !used.has(id) && id !== exp.experienceId);
        return (
          <fieldset key={exp.experienceId} className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">
              {meta?.title} · {meta?.company}
            </legend>
            {exp.bullets.map((b, bi) => (
              <div key={bi} className="flex items-start gap-2">
                <Textarea rows={2} value={b.text} onChange={(e) => setBullet(ei, bi, e.target.value)} aria-label={`Bullet ${bi + 1}`} className="min-h-0" />
                <Button type="button" size="icon" variant="ghost" onClick={() => removeBullet(ei, bi)} aria-label="Rimuovi bullet">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            {available.length ? (
              <Select onValueChange={(v) => addBullet(ei, v)} value="">
                <SelectTrigger className="h-8 w-full text-muted-foreground sm:w-auto" aria-label="Aggiungi bullet">
                  <Plus className="size-3.5" />
                  <SelectValue placeholder="Aggiungi da un risultato" />
                </SelectTrigger>
                <SelectContent>
                  {available.map((id) => (
                    <SelectItem key={id} value={id} className="max-w-[80vw]">
                      <span className="truncate">{evidence[id]}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </fieldset>
        );
      })}
      <div className="space-y-2">
        <Label>Competenze (solo quelle presenti nel profilo vengono mantenute)</Label>
        <TagInput value={cv.skills} onChange={(skills) => setCv({ ...cv, skills })} />
      </div>
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => onSave(cv)}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />} Salva come nuova versione
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annulla
        </Button>
      </div>
    </div>
  );
}

function CoverEditor({ initial, pending, onSave, onCancel }: { initial: string; pending: boolean; onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const words = text.split(/\s+/).filter(Boolean).length;
  return (
    <div className="space-y-3">
      <Label htmlFor="cover-text">Testo (separa saluto, paragrafi e chiusura con una riga vuota)</Label>
      <Textarea id="cover-text" rows={16} value={text} onChange={(e) => setText(e.target.value)} className="font-[inherit] leading-relaxed" />
      <p className="text-xs text-muted-foreground tabular-nums">{words} parole</p>
      <div className="flex gap-2">
        <Button disabled={pending || text.trim().length < 200} onClick={() => onSave(text)}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />} Salva come nuova versione
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annulla
        </Button>
      </div>
    </div>
  );
}
