import type { Metadata } from "next";
import { Radar } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { SearchCard } from "@/components/searches/search-card";
import { SearchFormDialog } from "@/components/searches/search-form-dialog";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ricerche" };

export default async function SearchesPage() {
  const ctx = await getContext();
  const searches = ctx.store.searches.list();
  return (
    <>
      <PageHeader
        title="Ricerche salvate"
        description="Il worker le esegue periodicamente sulle fonti ufficiali (API pubbliche degli ATS e Adzuna). LinkedIn non viene scansionato: per quelle offerte usa link ed estensione."
        actions={<SearchFormDialog />}
      />
      {searches.length === 0 ? (
        <EmptyState
          icon={<Radar className="size-5" />}
          title="Nessuna ricerca"
          description="Crea una ricerca indicando parole chiave, località e le aziende (board Greenhouse/Lever/SmartRecruiters) da monitorare."
          action={<SearchFormDialog />}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {searches.map((s) => (
            <SearchCard key={s.id} search={s} />
          ))}
        </div>
      )}
    </>
  );
}
