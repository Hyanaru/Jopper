"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AppSettings } from "@jopper/domain";
import { resetTemplateAction, saveAdzunaAction, saveAiTokenAction, saveSettingsAction } from "@/app/actions/settings";
import { TagInput } from "@/components/tag-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

const PII_LABEL: Record<string, string> = {
  fullName: "Nome completo",
  email: "Email",
  phone: "Telefono",
  address: "Indirizzo",
  city: "Città",
  country: "Paese",
  linkedinUrl: "LinkedIn",
  githubUrl: "GitHub",
  websiteUrl: "Sito web",
  dateOfBirth: "Data di nascita",
};

const WEIGHT_LABEL: Record<string, string> = { skills: "Competenze", impact: "Impatto", domain: "Dominio", seniority: "Seniority", preferences: "Preferenze" };

interface Props {
  initial: AppSettings;
  piiFields: string[];
  envStatus: { ai: boolean | null; adzuna: boolean };
  stored: { ai: boolean; adzunaId: boolean; adzunaKey: boolean };
  template: { name: string; inspection: { valid: boolean; unknownTags: string[]; missingRequired: string[]; tags: string[] } } | null;
  pdfAvailable: boolean;
}

function EnvBadge({ ok, name }: { ok: boolean; name: string }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${ok ? "text-success" : "text-muted-foreground"}`}>
      {ok ? <CheckCircle2 className="size-3.5" /> : <CircleAlert className="size-3.5" />}
      <code>{name}</code> {ok ? "impostata" : "non impostata"}
    </span>
  );
}

export function SettingsForm({ initial, piiFields, envStatus, stored, template, pdfAvailable }: Props) {
  const [s, setS] = useState<AppSettings>(initial);
  const [aiToken, setAiToken] = useState("");
  const [adzunaId, setAdzunaId] = useState("");
  const [adzunaKey, setAdzunaKey] = useState("");
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(s) !== JSON.stringify(initial) || Boolean(aiToken || adzunaId || adzunaKey);
  const ai = s.ai;

  const setAiKind = (kind: AppSettings["ai"]["kind"]) => {
    if (kind === "none") setS({ ...s, ai: { kind } });
    else if (kind === "cursor") setS({ ...s, ai: { kind, model: "composer-2.5", apiKeyEnv: "CURSOR_API_KEY", apiKeyEnc: "" } });
    else if (kind === "chatgpt") setS({ ...s, ai: { kind, model: "gpt-4o", apiKeyEnv: "OPENAI_API_KEY", apiKeyEnc: "" } });
    else setS({ ...s, ai: { kind, baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1", apiKeyEnv: "OPENAI_API_KEY", apiKeyEnc: "" } });
  };
  const num = (v: string, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

  return (
    <div className="space-y-6 pb-24">
      <Card>
        <CardHeader>
          <CardTitle>Provider AI</CardTitle>
          <CardDescription>I dati personali vengono pseudonimizzati prima di ogni chiamata. Senza provider Jopper usa solo euristiche locali.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Provider</Label>
            <Select value={ai.kind} onValueChange={(v) => setAiKind(v as AppSettings["ai"]["kind"])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nessuno (solo locale)</SelectItem>
                <SelectItem value="cursor">Cursor</SelectItem>
                <SelectItem value="chatgpt">ChatGPT (Free, Plus o Pro)</SelectItem>
                <SelectItem value="openai_compatible">Compatibile OpenAI (anche Ollama/LM Studio)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {ai.kind !== "none" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="ai-model">Modello</Label>
                <Input id="ai-model" value={ai.model} onChange={(e) => setS({ ...s, ai: { ...ai, model: e.target.value } })} />
              </div>
              {ai.kind === "openai_compatible" ? (
                <div className="space-y-2">
                  <Label htmlFor="ai-base">Base URL</Label>
                  <Input id="ai-base" value={ai.baseUrl} onChange={(e) => setS({ ...s, ai: { ...ai, baseUrl: e.target.value } })} />
                </div>
              ) : null}
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="ai-token">{ai.kind === "chatgpt" ? "Token ChatGPT" : "Token"}</Label>
                <Input
                  id="ai-token"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={aiToken}
                  placeholder={stored.ai && initial.ai.kind === ai.kind ? "Token già salvato: incolla solo per sostituirlo" : ai.kind === "chatgpt" ? "Token dell'account o API key sk-…" : "Incolla il token"}
                  onChange={(e) => setAiToken(e.target.value)}
                />
                <p className="text-xs text-pretty text-muted-foreground">
                  {ai.kind === "chatgpt"
                    ? "Usa il token dell'account Free, Plus o Pro, oppure una API key sk-. Non serve riavviare."
                    : "Il token resta cifrato su questo computer. Se lasci vuoto, Jopper prova la variabile d'ambiente."}
                </p>
                {stored.ai && initial.ai.kind === ai.kind ? <EnvBadge ok name="token salvato" /> : null}
                {envStatus.ai && !(stored.ai && initial.ai.kind === ai.kind) ? <EnvBadge ok name={ai.apiKeyEnv} /> : null}
                {!stored.ai && !envStatus.ai ? <EnvBadge ok={false} name={ai.kind === "chatgpt" ? "token ChatGPT" : ai.apiKeyEnv} /> : null}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Privacy</CardTitle>
          <CardDescription>Campi che possono essere inviati in chiaro al provider AI. Di default nessuno: vengono sostituiti da segnaposto e ripristinati in locale.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {piiFields.map((f) => (
              <label key={f} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={s.privacy.allowedPiiFields.includes(f)}
                  onCheckedChange={(v) =>
                    setS({
                      ...s,
                      privacy: { ...s.privacy, allowedPiiFields: v ? [...s.privacy.allowedPiiFields, f] : s.privacy.allowedPiiFields.filter((x) => x !== f) },
                    })
                  }
                />
                {PII_LABEL[f] ?? f}
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="scrub" className="font-normal">
              Oscura email e telefoni di terzi trovati nei testi
            </Label>
            <Switch id="scrub" checked={s.privacy.redactEmailsAndPhonesInText} onCheckedChange={(v) => setS({ ...s, privacy: { ...s.privacy, redactEmailsAndPhonesInText: v } })} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="store-payloads" className="font-normal">
              Conserva nel registro il testo pseudonimizzato inviato (per verifica)
            </Label>
            <Switch id="store-payloads" checked={s.privacy.storeRedactedPayloads} onCheckedChange={(v) => setS({ ...s, privacy: { ...s.privacy, storeRedactedPayloads: v } })} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Soglie di candidatura</CardTitle>
          <CardDescription>Punteggio 0-1. Sopra la soglia &quot;candidati&quot; Jopper propone di candidarti, tra le due chiede la tua valutazione.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="apply-th">Soglia candidati</Label>
              <Input id="apply-th" type="number" step="0.01" min="0" max="1" value={s.scoring.applyThreshold} onChange={(e) => setS({ ...s, scoring: { ...s.scoring, applyThreshold: num(e.target.value, s.scoring.applyThreshold) } })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-th">Soglia da valutare</Label>
              <Input id="review-th" type="number" step="0.01" min="0" max="1" value={s.scoring.reviewThreshold} onChange={(e) => setS({ ...s, scoring: { ...s.scoring, reviewThreshold: num(e.target.value, s.scoring.reviewThreshold) } })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="max-block">Gap bloccanti tollerati</Label>
              <Input id="max-block" type="number" step="1" min="0" max="5" value={s.scoring.maxBlockingGaps} onChange={(e) => setS({ ...s, scoring: { ...s.scoring, maxBlockingGaps: num(e.target.value, s.scoring.maxBlockingGaps) } })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {Object.entries(s.scoring.weights).map(([k, v]) => (
              <div key={k} className="space-y-2">
                <Label htmlFor={`w-${k}`} className="text-xs text-muted-foreground">
                  Peso {WEIGHT_LABEL[k] ?? k}
                </Label>
                <Input id={`w-${k}`} type="number" step="0.05" min="0" max="1" value={v} onChange={(e) => setS({ ...s, scoring: { ...s.scoring, weights: { ...s.scoring.weights, [k]: num(e.target.value, v) } } })} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Browser e fonti</CardTitle>
          <CardDescription>Il browser assistito opera solo su questi host. LinkedIn è escluso per scelta: usa l&apos;estensione.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>Allowlist browser assistito</Label>
            <TagInput value={s.browser.playwrightAllowlist} onChange={(v) => setS({ ...s, browser: { ...s.browser, playwrightAllowlist: v } })} />
          </div>
          <div className="space-y-2">
            <Label>Siti che le ricerche pianificate possono leggere (oltre alle API ATS)</Label>
            <TagInput value={s.browser.crawlAllowlist} onChange={(v) => setS({ ...s, browser: { ...s.browser, crawlAllowlist: v } })} placeholder="es. careers.azienda.it" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Browser</Label>
              <Select value={s.browser.browserChannel} onValueChange={(v) => setS({ ...s, browser: { ...s.browser, browserChannel: v as AppSettings["browser"]["browserChannel"] } })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="chrome">Google Chrome</SelectItem>
                  <SelectItem value="msedge">Microsoft Edge</SelectItem>
                  <SelectItem value="chromium">Chromium di Playwright</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="adzuna-id">Adzuna App ID</Label>
              <Input id="adzuna-id" autoComplete="off" spellCheck={false} value={adzunaId} placeholder={stored.adzunaId ? "App ID già salvato" : "App ID"} onChange={(e) => setAdzunaId(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="adzuna-key">Adzuna App Key</Label>
              <Input id="adzuna-key" type="password" autoComplete="off" spellCheck={false} value={adzunaKey} placeholder={stored.adzunaKey ? "App key già salvata" : "App key"} onChange={(e) => setAdzunaKey(e.target.value)} />
              <div className="flex flex-wrap gap-2 pt-1">
                {stored.adzunaId && stored.adzunaKey ? <EnvBadge ok name="credenziali salvate" /> : null}
                {envStatus.adzuna && !(stored.adzunaId && stored.adzunaKey) ? <EnvBadge ok name="ADZUNA_APP_ID / ADZUNA_APP_KEY" /> : null}
                {!(stored.adzunaId && stored.adzunaKey) && !envStatus.adzuna ? <EnvBadge ok={false} name="ADZUNA_APP_ID / ADZUNA_APP_KEY" /> : null}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Template CV ed export</CardTitle>
          <CardDescription>Il PDF del CV viene convertito in un DOCX con le stesse sezioni. Un DOCX già pronto deve contenere {"{fullName}"} e {"{#experiences}"}.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {template ? (
            <div className="space-y-1">
              <p>
                Template personale in uso{" "}
                {template.inspection.valid ? <span className="text-success">· valido</span> : <span className="text-destructive">· da correggere</span>}
              </p>
              {template.inspection.missingRequired.length ? <p className="text-xs text-destructive">Mancano: {template.inspection.missingRequired.join(", ")}</p> : null}
              {template.inspection.unknownTags.length ? <p className="text-xs text-muted-foreground">Tag sconosciuti (resteranno vuoti): {template.inspection.unknownTags.join(", ")}</p> : null}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  startTransition(async () => {
                    const res = await resetTemplateAction();
                    if (!res.ok) toast.error(res.error);
                  })
                }
              >
                Torna al template predefinito
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">
              In uso il template predefinito.{" "}
              <Link href="/profile" className="text-primary hover:underline">
                Carica il tuo
              </Link>
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            PDF: {pdfAvailable ? "generato con Chrome, con le stesse sezioni del CV di riferimento." : "Chrome non trovato: restano DOCX e Markdown."}
          </p>
        </CardContent>
      </Card>

      {dirty ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur md:left-[232px]">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="text-sm text-muted-foreground">Modifiche non salvate</p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setS(initial)} disabled={pending}>
                Annulla
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await saveSettingsAction(s);
                    if (!res.ok) return void toast.error(res.error);
                    if (ai.kind !== "none" && aiToken) {
                      const token = await saveAiTokenAction(aiToken);
                      if (!token.ok) return void toast.error(token.error);
                      setAiToken("");
                    }
                    if (adzunaId || adzunaKey) {
                      const adzuna = await saveAdzunaAction(adzunaId, adzunaKey);
                      if (!adzuna.ok) return void toast.error(adzuna.error);
                      setAdzunaId("");
                      setAdzunaKey("");
                    }
                    toast.success("Impostazioni salvate");
                  })
                }
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : null} Salva
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
