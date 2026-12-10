"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Bookmark, FilePlus2, Gauge, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { JobStatus } from "@jopper/domain";
import { createApplicationAction, evaluateJobAction } from "@/app/actions/fit";
import { setJobStatusAction } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";

export function JobActions({
  jobId,
  status,
  hasReport,
  applicationId,
  profileReady,
  evaluatePending = false,
}: {
  jobId: string;
  status: JobStatus;
  hasReport: boolean;
  applicationId: string | null;
  profileReady: boolean;
  evaluatePending?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const busy = pending || evaluatePending;

  const run = (fn: () => Promise<void>) => startTransition(fn);

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant={hasReport ? "outline" : "default"}
        disabled={busy || !profileReady}
        title={profileReady ? (evaluatePending ? "Valutazione già in corso" : undefined) : "Salva prima il profilo"}
        onClick={() =>
          run(async () => {
            const res = await evaluateJobAction(jobId);
            if (res.ok) {
              toast.success("Valutazione in coda");
              router.refresh();
            } else toast.error(res.error);
          })
        }
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Gauge className="size-4" />}
        {evaluatePending ? "In valutazione…" : hasReport ? "Rivaluta" : "Valuta fit"}
      </Button>
      {status !== "shortlisted" && status !== "applying" && status !== "applied" ? (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const res = await setJobStatusAction(jobId, "shortlisted");
              if (!res.ok) toast.error(res.error);
            })
          }
        >
          <Bookmark className="size-4" /> Shortlist
        </Button>
      ) : null}
      {status !== "skipped" && status !== "applied" ? (
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const res = await setJobStatusAction(jobId, "skipped");
              if (!res.ok) toast.error(res.error);
            })
          }
        >
          <XCircle className="size-4" /> Scarta
        </Button>
      ) : null}
      {applicationId ? (
        <Button asChild>
          <Link href={`/applications/${applicationId}`}>
            <FilePlus2 className="size-4" /> Apri candidatura
          </Link>
        </Button>
      ) : (
        <Button
          disabled={pending || !hasReport}
          title={hasReport ? undefined : "Valuta prima il fit"}
          onClick={() =>
            run(async () => {
              const res = await createApplicationAction(jobId);
              if (res.ok) router.push(`/applications/${res.data}`);
              else toast.error(res.error);
            })
          }
        >
          <FilePlus2 className="size-4" /> Prepara candidatura
        </Button>
      )}
    </div>
  );
}
