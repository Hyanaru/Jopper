"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { ChecklistItem } from "@jopper/domain";
import { saveNotesAction, toggleChecklistAction } from "@/app/actions/applications";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

export function ApplicationChecklist({ applicationId, items, notes }: { applicationId: string; items: ChecklistItem[]; notes: string }) {
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState(notes);
  const done = items.filter((i) => i.done).length;

  return (
    <Card className="h-fit lg:sticky lg:top-6">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Checklist</CardTitle>
        <span className="text-sm text-muted-foreground tabular-nums">
          {done}/{items.length}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="flex items-start gap-2.5">
              <Checkbox
                id={`chk-${item.id}`}
                checked={item.done}
                disabled={pending || item.id === "cv_approved"}
                onCheckedChange={(v) =>
                  startTransition(async () => {
                    const res = await toggleChecklistAction(applicationId, item.id, v === true);
                    if (!res.ok) toast.error(res.error);
                  })
                }
                className="mt-0.5"
              />
              <Label htmlFor={`chk-${item.id}`} className="text-sm leading-snug font-normal">
                {item.label}
              </Label>
            </li>
          ))}
        </ul>
        <Separator />
        <div className="space-y-2">
          <Label htmlFor="app-notes">Note</Label>
          <Textarea id="app-notes" rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Referral, contatti, follow-up..." />
          {draft !== notes ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await saveNotesAction(applicationId, draft);
                  if (!res.ok) toast.error(res.error);
                })
              }
            >
              Salva note
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
