"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function JobFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [, startTransition] = useTransition();

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`));
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== q) update("q", q || null);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_200px]">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per titolo, azienda, tecnologia..." className="pl-9" aria-label="Cerca offerte" />
      </div>
      <Select value={params.get("view") ?? "active"} onValueChange={(v) => update("view", v === "active" ? null : v)}>
        <SelectTrigger className="w-full" aria-label="Stato">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="active">Attive</SelectItem>
          <SelectItem value="new">Nuove</SelectItem>
          <SelectItem value="shortlisted">In shortlist</SelectItem>
          <SelectItem value="applied">Inviate</SelectItem>
          <SelectItem value="skipped">Scartate</SelectItem>
          <SelectItem value="all">Tutte</SelectItem>
        </SelectContent>
      </Select>
      <Select value={params.get("decision") ?? "any"} onValueChange={(v) => update("decision", v === "any" ? null : v)}>
        <SelectTrigger className="w-full" aria-label="Decisione">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Qualsiasi decisione</SelectItem>
          <SelectItem value="apply">Candidati</SelectItem>
          <SelectItem value="review">Da valutare</SelectItem>
          <SelectItem value="skip">Scarta</SelectItem>
          <SelectItem value="none">Non valutate</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
