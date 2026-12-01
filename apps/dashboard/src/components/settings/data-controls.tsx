"use client";

import { useState, useTransition } from "react";
import { Download, Loader2, Lock, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { restoreBackupAction, wipeDataAction } from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DataControls({ dataDir }: { dataDir: string }) {
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState("");
  const [open, setOpen] = useState(false);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Esporta</CardTitle>
          <CardDescription>
            Dati in <code className="rounded bg-muted px-1 text-xs break-all">{dataDir}</code>. I campi personali sono cifrati con una chiave conservata nel Credential Manager di Windows (o in JOPPER_MASTER_KEY).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Button variant="outline" asChild>
            <a href="/api/export">
              <Download className="size-4" /> Esporta JSON (in chiaro)
            </a>
          </Button>
          <form method="post" action="/api/export" className="space-y-2">
            <Label htmlFor="backup-pass">Backup cifrato (passphrase di almeno 12 caratteri)</Label>
            <div className="flex gap-2">
              <Input id="backup-pass" name="passphrase" type="password" minLength={12} required autoComplete="new-password" />
              <Button type="submit" variant="outline">
                <Lock className="size-4" /> Scarica
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ripristina</CardTitle>
          <CardDescription>Importa profilo, offerte, ricerche e impostazioni da un backup cifrato.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            action={(fd) =>
              startTransition(async () => {
                const res = await restoreBackupAction(fd);
                if (res.ok) toast.success("Backup ripristinato");
                else toast.error(res.error);
              })
            }
          >
            <Input name="file" type="file" accept=".jopper,application/json" required aria-label="File di backup" />
            <Input name="passphrase" type="password" placeholder="Passphrase" required aria-label="Passphrase" />
            <Button type="submit" variant="outline" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Ripristina
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-destructive/30 lg:col-span-2">
        <CardHeader>
          <CardTitle>Elimina tutti i dati</CardTitle>
          <CardDescription>Cancella profilo, offerte, candidature, documenti generati, vault, registro AI e profilo browser. Irreversibile.</CardDescription>
        </CardHeader>
        <CardContent>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button variant="destructive">
                <Trash2 className="size-4" /> Elimina tutto
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Eliminare tutti i dati locali?</DialogTitle>
                <DialogDescription>Fai prima un backup cifrato se potrebbe servirti. Scrivi ELIMINA per confermare.</DialogDescription>
              </DialogHeader>
              <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="ELIMINA" aria-label="Conferma" />
              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Annulla
                </Button>
                <Button
                  variant="destructive"
                  disabled={confirm !== "ELIMINA" || pending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await wipeDataAction(confirm);
                      if (res.ok) {
                        toast.success("Dati eliminati");
                        setOpen(false);
                        setConfirm("");
                      } else toast.error(res.error);
                    })
                  }
                >
                  {pending ? <Loader2 className="size-4 animate-spin" /> : null} Elimina definitivamente
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </div>
  );
}
