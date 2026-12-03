"use client";

import { useTransition } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { prepareInterviewAction } from "@/app/actions/interviews";
import { Button } from "@/components/ui/button";

export function PrepareButton({ applicationId }: { applicationId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await prepareInterviewAction(applicationId);
          if (result.ok) toast.success(result.data.source === "ai" ? "Preparazione aggiornata con il modello" : "Salvata dai dati locali: aggiungi un token in Impostazioni per affinarla");
          else toast.error(result.error);
        })
      }
    >
      <Sparkles />
      {pending ? "Preparazione…" : "Affina con AI"}
    </Button>
  );
}
