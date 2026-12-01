"use client";

import { useMemo, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { CandidateProfile, Experience, RemotePolicy, Seniority, SkillLevel } from "@jopper/domain";
import { saveProfileAction } from "@/app/actions/profile";
import { TagInput } from "@/components/tag-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const uid = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
const SENIORITIES: Seniority[] = ["intern", "junior", "mid", "senior", "lead", "principal", "executive"];
const LEVELS: SkillLevel[] = ["basic", "intermediate", "advanced", "expert"];
const REMOTE: { value: RemotePolicy; label: string }[] = [
  { value: "remote", label: "Remoto" },
  { value: "hybrid", label: "Ibrido" },
  { value: "onsite", label: "In sede" },
  { value: "unknown", label: "Non specificato" },
];
const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2", "native"] as const;

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function ProfileEditor({ initial }: { initial: CandidateProfile }) {
  const [profile, setProfile] = useState<CandidateProfile>(initial);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const dirty = useMemo(() => JSON.stringify(profile) !== JSON.stringify(initial), [profile, initial]);

  const set = <K extends keyof CandidateProfile>(key: K, value: CandidateProfile[K]) => setProfile((p) => ({ ...p, [key]: value }));
  const setIdentity = (key: keyof CandidateProfile["identity"], value: string) => set("identity", { ...profile.identity, [key]: value });
  const setExperience = (id: string, patch: Partial<Experience>) =>
    set(
      "experiences",
      profile.experiences.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    );
  const constraints = profile.preferences.constraints;
  const setConstraints = (patch: Partial<typeof constraints>) => set("preferences", { ...profile.preferences, constraints: { ...constraints, ...patch } });

  const save = () =>
    startTransition(async () => {
      const res = await saveProfileAction(profile, note);
      if (res.ok) {
        toast.success(`Salvato come v${res.data}`);
        setNote("");
      } else toast.error(res.error);
    });

  return (
    <div className="space-y-6 pb-24">
      <Tabs defaultValue="identity" className="gap-6">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
            <TabsList className="w-max">
              <TabsTrigger value="identity">Identità</TabsTrigger>
              <TabsTrigger value="experience">Esperienze</TabsTrigger>
              <TabsTrigger value="skills">Competenze</TabsTrigger>
              <TabsTrigger value="education">Formazione</TabsTrigger>
              <TabsTrigger value="answers">Risposte</TabsTrigger>
              <TabsTrigger value="preferences">Preferenze</TabsTrigger>
            </TabsList>
          </div>
        </div>

        <TabsContent value="identity" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Dati personali</CardTitle>
              <CardDescription>Cifrati sul disco e sostituiti da segnaposto prima di qualunque chiamata AI.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["fullName", "Nome e cognome"],
                  ["email", "Email"],
                  ["phone", "Telefono"],
                  ["address", "Indirizzo"],
                  ["city", "Città"],
                  ["country", "Paese"],
                  ["linkedinUrl", "LinkedIn"],
                  ["githubUrl", "GitHub"],
                  ["websiteUrl", "Sito web"],
                ] as const
              ).map(([key, label]) => (
                <Field key={key} label={label} htmlFor={`id-${key}`}>
                  <Input id={`id-${key}`} value={profile.identity[key]} onChange={(e) => setIdentity(key, e.target.value)} />
                </Field>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Posizionamento</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
                <Field label="Headline" htmlFor="headline">
                  <Input id="headline" value={profile.headline} onChange={(e) => set("headline", e.target.value)} placeholder="Senior Backend Engineer · Fintech" />
                </Field>
                <Field label="Seniority attuale">
                  <Select value={profile.currentSeniority ?? ""} onValueChange={(v) => set("currentSeniority", v as Seniority)}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Seleziona" />
                    </SelectTrigger>
                    <SelectContent>
                      {SENIORITIES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field label="Summary" htmlFor="summary">
                <Textarea id="summary" rows={4} value={profile.summary} onChange={(e) => set("summary", e.target.value)} />
              </Field>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="experience" className="space-y-4">
          {profile.experiences.map((exp) => (
            <Card key={exp.id}>
              <CardContent className="space-y-4 pt-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Ruolo">
                    <Input value={exp.title} onChange={(e) => setExperience(exp.id, { title: e.target.value })} />
                  </Field>
                  <Field label="Azienda">
                    <Input value={exp.company} onChange={(e) => setExperience(exp.id, { company: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Inizio (AAAA-MM)">
                      <Input value={exp.start} onChange={(e) => setExperience(exp.id, { start: e.target.value })} inputMode="numeric" />
                    </Field>
                    <Field label="Fine (vuoto = oggi)">
                      <Input value={exp.end ?? ""} onChange={(e) => setExperience(exp.id, { end: e.target.value || null })} inputMode="numeric" />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Luogo">
                      <Input value={exp.location} onChange={(e) => setExperience(exp.id, { location: e.target.value })} />
                    </Field>
                    <Field label="Settore">
                      <Input value={exp.industry} onChange={(e) => setExperience(exp.id, { industry: e.target.value })} />
                    </Field>
                  </div>
                </div>
                <Field label="Descrizione">
                  <Textarea rows={2} value={exp.description} onChange={(e) => setExperience(exp.id, { description: e.target.value })} />
                </Field>
                <Field label="Competenze usate">
                  <TagInput value={exp.skills} onChange={(skills) => setExperience(exp.id, { skills })} />
                </Field>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Risultati (evidenze citabili)</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setExperience(exp.id, { achievements: [...exp.achievements, { id: uid("ach"), text: "", metrics: "", skills: [] }] })}
                    >
                      <Plus className="size-4" /> Risultato
                    </Button>
                  </div>
                  {exp.achievements.map((ach) => (
                    <div key={ach.id} className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[1fr_180px_auto]">
                      <Textarea
                        rows={2}
                        value={ach.text}
                        placeholder="Cosa hai fatto e con quale risultato"
                        onChange={(e) =>
                          setExperience(exp.id, { achievements: exp.achievements.map((a) => (a.id === ach.id ? { ...a, text: e.target.value } : a)) })
                        }
                      />
                      <Input
                        value={ach.metrics}
                        placeholder="Metrica (es. -40% latenza)"
                        onChange={(e) =>
                          setExperience(exp.id, { achievements: exp.achievements.map((a) => (a.id === ach.id ? { ...a, metrics: e.target.value } : a)) })
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Elimina risultato"
                        onClick={() => setExperience(exp.id, { achievements: exp.achievements.filter((a) => a.id !== ach.id) })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => set("experiences", profile.experiences.filter((e) => e.id !== exp.id))}>
                    <Trash2 className="size-4" /> Elimina esperienza
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              set("experiences", [
                { id: uid("exp"), company: "", title: "", location: "", start: "", end: null, industry: "", description: "", achievements: [], skills: [] },
                ...profile.experiences,
              ])
            }
          >
            <Plus className="size-4" /> Aggiungi esperienza
          </Button>
        </TabsContent>

        <TabsContent value="skills" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Competenze</CardTitle>
              <CardDescription>Il CV su misura può includere solo competenze elencate qui.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {profile.skills.map((skill, i) => (
                <div key={i} className="grid grid-cols-[1fr_140px_80px_auto] items-center gap-2">
                  <Input value={skill.name} aria-label="Competenza" onChange={(e) => set("skills", profile.skills.map((s, j) => (j === i ? { ...s, name: e.target.value } : s)))} />
                  <Select value={skill.level} onValueChange={(v) => set("skills", profile.skills.map((s, j) => (j === i ? { ...s, level: v as SkillLevel } : s)))}>
                    <SelectTrigger className="w-full" aria-label="Livello">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEVELS.map((l) => (
                        <SelectItem key={l} value={l}>
                          {l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min={0}
                    aria-label="Anni"
                    placeholder="anni"
                    value={skill.years ?? ""}
                    onChange={(e) => set("skills", profile.skills.map((s, j) => (j === i ? { ...s, years: e.target.value ? Number(e.target.value) : undefined } : s)))}
                  />
                  <Button type="button" variant="ghost" size="icon" aria-label="Elimina" onClick={() => set("skills", profile.skills.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => set("skills", [...profile.skills, { name: "", level: "intermediate", aliases: [] }])}>
                <Plus className="size-4" /> Competenza
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Lingue</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {profile.languages.map((lang, i) => (
                <div key={i} className="grid grid-cols-[1fr_120px_auto] gap-2">
                  <Input value={lang.name} aria-label="Lingua" onChange={(e) => set("languages", profile.languages.map((l, j) => (j === i ? { ...l, name: e.target.value } : l)))} />
                  <Select value={lang.level} onValueChange={(v) => set("languages", profile.languages.map((l, j) => (j === i ? { ...l, level: v as (typeof CEFR)[number] } : l)))}>
                    <SelectTrigger className="w-full" aria-label="Livello">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CEFR.map((l) => (
                        <SelectItem key={l} value={l}>
                          {l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="ghost" size="icon" aria-label="Elimina" onClick={() => set("languages", profile.languages.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => set("languages", [...profile.languages, { name: "", level: "B2" }])}>
                <Plus className="size-4" /> Lingua
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Progetti</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {profile.projects.map((p, i) => (
                <div key={p.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[200px_1fr_auto]">
                  <Input value={p.name} placeholder="Nome" onChange={(e) => set("projects", profile.projects.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <Textarea rows={2} value={p.description} placeholder="Descrizione e risultati" onChange={(e) => set("projects", profile.projects.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                  <Button type="button" variant="ghost" size="icon" aria-label="Elimina" onClick={() => set("projects", profile.projects.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => set("projects", [...profile.projects, { id: uid("proj"), name: "", description: "", url: "", skills: [] }])}>
                <Plus className="size-4" /> Progetto
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="education" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Formazione</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {profile.education.map((ed, i) => (
                <div key={ed.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_1fr_90px_90px_auto]">
                  {(["institution", "degree", "field", "start", "end"] as const).map((k) => (
                    <Input
                      key={k}
                      aria-label={k}
                      placeholder={{ institution: "Istituto", degree: "Titolo", field: "Indirizzo", start: "Inizio", end: "Fine" }[k]}
                      value={ed[k]}
                      onChange={(e) => set("education", profile.education.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                    />
                  ))}
                  <Button type="button" variant="ghost" size="icon" aria-label="Elimina" onClick={() => set("education", profile.education.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => set("education", [...profile.education, { id: uid("edu"), institution: "", degree: "", field: "", start: "", end: "", notes: "" }])}
              >
                <Plus className="size-4" /> Titolo di studio
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Certificazioni</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {profile.certifications.map((c, i) => (
                <div key={c.id} className="grid grid-cols-[1fr_1fr_90px_auto] gap-2">
                  {(["name", "issuer", "year"] as const).map((k) => (
                    <Input
                      key={k}
                      aria-label={k}
                      placeholder={{ name: "Nome", issuer: "Ente", year: "Anno" }[k]}
                      value={c[k]}
                      onChange={(e) => set("certifications", profile.certifications.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                    />
                  ))}
                  <Button type="button" variant="ghost" size="icon" aria-label="Elimina" onClick={() => set("certifications", profile.certifications.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => set("certifications", [...profile.certifications, { id: uid("cert"), name: "", issuer: "", year: "" }])}>
                <Plus className="size-4" /> Certificazione
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="answers">
          <Card>
            <CardHeader>
              <CardTitle>Risposte ricorrenti</CardTitle>
              <CardDescription>Preavviso, disponibilità a trasferirsi, RAL attesa, permesso di lavoro... usate per compilare i form. Le risposte sensibili non vengono mai inviate all&apos;AI.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {profile.answers.map((a, i) => (
                <div key={a.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center">
                  <Input value={a.question} placeholder="Domanda" onChange={(e) => set("answers", profile.answers.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
                  <Input value={a.answer} placeholder="Risposta" onChange={(e) => set("answers", profile.answers.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={a.sensitive} onCheckedChange={(v) => set("answers", profile.answers.map((x, j) => (j === i ? { ...x, sensitive: v } : x)))} />
                    Sensibile
                  </label>
                  <Button type="button" variant="ghost" size="icon" aria-label="Elimina" onClick={() => set("answers", profile.answers.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => set("answers", [...profile.answers, { id: uid("ans"), question: "", answer: "", tags: [], sensitive: false }])}>
                <Plus className="size-4" /> Risposta
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="preferences" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Cosa cerchi</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Ruoli target">
                <TagInput value={profile.preferences.targetRoles} onChange={(v) => set("preferences", { ...profile.preferences, targetRoles: v })} />
              </Field>
              <Field label="Settori preferiti">
                <TagInput value={profile.preferences.preferredIndustries} onChange={(v) => set("preferences", { ...profile.preferences, preferredIndustries: v })} />
              </Field>
              <Field label="Settori da evitare">
                <TagInput value={profile.preferences.avoidIndustries} onChange={(v) => set("preferences", { ...profile.preferences, avoidIndustries: v })} />
              </Field>
              <Field label="Preavviso" htmlFor="notice">
                <Input id="notice" value={profile.preferences.noticePeriod} onChange={(e) => set("preferences", { ...profile.preferences, noticePeriod: e.target.value })} />
              </Field>
              <label className="flex items-center gap-3 text-sm">
                <Switch checked={profile.preferences.relocation} onCheckedChange={(v) => set("preferences", { ...profile.preferences, relocation: v })} />
                Disponibile a trasferirmi
              </label>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Vincoli bloccanti</CardTitle>
              <CardDescription>Un&apos;offerta che viola uno di questi vincoli viene scartata prima di ogni valutazione AI.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Modalità accettate">
                <div className="flex flex-wrap gap-2">
                  {REMOTE.map(({ value, label }) => {
                    const active = constraints.acceptedRemotePolicies.includes(value);
                    return (
                      <Badge
                        key={value}
                        asChild
                        variant={active ? "default" : "outline"}
                        className="cursor-pointer"
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setConstraints({
                              acceptedRemotePolicies: active ? constraints.acceptedRemotePolicies.filter((r) => r !== value) : [...constraints.acceptedRemotePolicies, value],
                            })
                          }
                        >
                          {label}
                        </button>
                      </Badge>
                    );
                  })}
                </div>
              </Field>
              <Field label="Località ammesse (per ibrido/in sede)" hint="Vuoto = qualsiasi">
                <TagInput value={constraints.allowedLocations} onChange={(v) => setConstraints({ allowedLocations: v })} />
              </Field>
              <Field label="Paesi in cui puoi lavorare">
                <TagInput value={constraints.workAuthorizationCountries} onChange={(v) => setConstraints({ workAuthorizationCountries: v })} />
              </Field>
              <Field label="Aziende escluse">
                <TagInput value={constraints.excludedCompanies} onChange={(v) => setConstraints({ excludedCompanies: v })} />
              </Field>
              <Field label="Seniority minima">
                <Select value={constraints.minSeniority ?? "none"} onValueChange={(v) => setConstraints({ minSeniority: v === "none" ? undefined : (v as Seniority) })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nessuna</SelectItem>
                    {SENIORITIES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="RAL minima (EUR/anno)" htmlFor="minsal" hint="Applicata solo se l'offerta indica la retribuzione">
                <Input
                  id="minsal"
                  type="number"
                  min={0}
                  value={constraints.minSalary?.amount ?? ""}
                  onChange={(e) => setConstraints({ minSalary: e.target.value ? { amount: Number(e.target.value), currency: "EUR" } : undefined })}
                />
              </Field>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 backdrop-blur transition-transform md:left-[232px] ${dirty ? "translate-y-0" : "translate-y-full"}`}
        aria-hidden={!dirty}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-6">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota sulla versione (opzionale)" className="sm:max-w-sm" tabIndex={dirty ? 0 : -1} />
          <div className="flex gap-2 sm:ml-auto">
            <Button variant="ghost" onClick={() => setProfile(initial)} tabIndex={dirty ? 0 : -1}>
              Annulla
            </Button>
            <Button onClick={save} disabled={pending} tabIndex={dirty ? 0 : -1}>
              Salva nuova versione
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
