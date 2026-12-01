"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { rotateExtensionTokenAction } from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function ExtensionCard({ token, extensionDir }: { token: string | null; extensionDir: string | null }) {
  const [pending, startTransition] = useTransition();
  const [visible, setVisible] = useState(false);

  const rotate = (revoke: boolean) =>
    startTransition(async () => {
      const res = await rotateExtensionTokenAction(revoke);
      if (res.ok) {
        toast.success(revoke ? "Token revocato: l'estensione è scollegata" : "Nuovo token generato");
        setVisible(!revoke);
      } else toast.error(res.error);
    });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Token di collegamento</CardTitle>
          <CardDescription>L&apos;estensione lo invia a ogni richiesta. Rigeneralo se pensi sia stato esposto.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {token ? (
            <div className="flex gap-2">
              <Input readOnly value={visible ? token : "•".repeat(32)} className="font-mono text-xs" aria-label="Token" onFocus={() => setVisible(true)} />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copia token"
                onClick={() => {
                  void navigator.clipboard.writeText(token);
                  toast.success("Token copiato");
                }}
              >
                <Copy className="size-4" />
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nessun token: l&apos;estensione non può collegarsi.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => rotate(false)} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              {token ? "Rigenera" : "Genera token"}
            </Button>
            {token ? (
              <Button variant="ghost" onClick={() => rotate(true)} disabled={pending}>
                Revoca
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Installazione</CardTitle>
          <CardDescription>Chrome, Edge o Brave. L&apos;estensione legge solo la scheda attiva quando la apri, e parla solo con questa dashboard locale.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li>
              Esegui <code className="rounded bg-muted px-1">pnpm build:extension</code>
              {extensionDir ? " (già fatto)" : ""}.
            </li>
            <li>
              Apri <code className="rounded bg-muted px-1">chrome://extensions</code> e attiva la Modalità sviluppatore.
            </li>
            <li>
              Carica estensione non pacchettizzata →{" "}
              <code className="rounded bg-muted px-1 break-all">{extensionDir ?? "apps/extension/dist"}</code>
            </li>
            <li>Apri l&apos;icona Jopper e incolla il token.</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
