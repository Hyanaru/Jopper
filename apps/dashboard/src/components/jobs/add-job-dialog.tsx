"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Link2, Plus } from "lucide-react";
import { toast } from "sonner";
import type { RemotePolicy } from "@jopper/domain";
import { addManualJobAction, importUrlAction } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export function AddJobDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("url");
  const [url, setUrl] = useState("");
  const [manual, setManual] = useState({ url: "", company: "", title: "", location: "", remote: "unknown" as RemotePolicy, description: "" });
  const [pending, startTransition] = useTransition();

  const submitUrl = () =>
    startTransition(async () => {
      const res = await importUrlAction(url);
      if (res.ok) {
        toast.success(res.data.created ? "Offerta importata" : "Offerta già presente: aggiornata");
        setOpen(false);
        setUrl("");
        router.push(`/jobs/${res.data.id}`);
      } else {
        toast.error(res.error);
        if (/linkedin|robots|incolla/i.test(res.error)) {
          setManual((m) => ({ ...m, url }));
          setTab("manual");
        }
      }
    });

  const submitManual = () =>
    startTransition(async () => {
      const res = await addManualJobAction(manual);
      if (res.ok) {
        toast.success("Offerta aggiunta");
        setOpen(false);
        router.push(`/jobs/${res.data.id}`);
      } else toast.error(res.error);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> Aggiungi offerta
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Aggiungi un&apos;offerta</DialogTitle>
          <DialogDescription>Greenhouse, Lever e SmartRecruiters usano le API pubbliche. Per LinkedIn usa l&apos;estensione o incolla il testo.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="gap-4">
          <TabsList className="w-full">
            <TabsTrigger value="url">Da link</TabsTrigger>
            <TabsTrigger value="manual">Incolla descrizione</TabsTrigger>
          </TabsList>
          <TabsContent value="url" className="space-y-2">
            <Label htmlFor="job-url">Link dell&apos;offerta</Label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="job-url" className="pl-9" placeholder="https://jobs.lever.co/azienda/..." value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && url && submitUrl()} />
            </div>
            <DialogFooter className="pt-2">
              <Button onClick={submitUrl} disabled={pending || !url}>
                Importa
              </Button>
            </DialogFooter>
          </TabsContent>
          <TabsContent value="manual" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="m-title">Ruolo</Label>
                <Input id="m-title" value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-company">Azienda</Label>
                <Input id="m-company" value={manual.company} onChange={(e) => setManual({ ...manual, company: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-location">Località</Label>
                <Input id="m-location" value={manual.location} onChange={(e) => setManual({ ...manual, location: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Modalità</Label>
                <Select value={manual.remote} onValueChange={(v) => setManual({ ...manual, remote: v as RemotePolicy })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="remote">Remoto</SelectItem>
                    <SelectItem value="hybrid">Ibrido</SelectItem>
                    <SelectItem value="onsite">In sede</SelectItem>
                    <SelectItem value="unknown">Non specificato</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-url">Link (opzionale)</Label>
              <Input id="m-url" value={manual.url} onChange={(e) => setManual({ ...manual, url: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-desc">Descrizione completa</Label>
              <Textarea id="m-desc" rows={8} value={manual.description} onChange={(e) => setManual({ ...manual, description: e.target.value })} />
            </div>
            <DialogFooter>
              <Button onClick={submitManual} disabled={pending || !manual.title || !manual.company || manual.description.length < 80}>
                Aggiungi
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
