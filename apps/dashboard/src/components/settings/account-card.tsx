"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { saveAccountAction } from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AccountCard({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const [pending, startTransition] = useTransition();
  const [mail, setMail] = useState(email);
  const [password, setPassword] = useState("");

  const save = (clearPassword = false) =>
    startTransition(async () => {
      const res = await saveAccountAction(mail, password, clearPassword);
      if (res.ok) {
        toast.success(clearPassword ? "Password rimossa" : "Account salvato");
        setPassword("");
      } else toast.error(res.error);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Account per le registrazioni</CardTitle>
        <CardDescription>
          Email e password usate quando un sito chiede di creare un account. Restano su questo computer, la password è cifrata. L&apos;estensione le inserisce solo quando lo chiedi, e non preme mai Registrati o Accedi.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="account-email">Email</Label>
          <Input id="account-email" type="email" autoComplete="off" value={mail} onChange={(e) => setMail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-password">Password</Label>
          <Input
            id="account-password"
            type="password"
            autoComplete="new-password"
            value={password}
            placeholder={hasPassword ? "Password già salvata: scrivi solo per sostituirla" : "Password da riusare nei form"}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="button" onClick={() => save(false)} disabled={pending}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null}
            Salva account
          </Button>
          {hasPassword ? (
            <Button type="button" variant="ghost" onClick={() => save(true)} disabled={pending}>
              Rimuovi password
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
