import type { Metadata } from "next";
import { Radar } from "lucide-react";
import { refreshSearchMemory } from "@jopper/core";
import type { AtsSource } from "@jopper/domain";
import { EmptyState, PageHeader } from "@/components/page-header";
import { SearchCard } from "@/components/searches/search-card";
import { SearchFormDialog } from "@/components/searches/search-form-dialog";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ricerche" };

function inheritedSources(searches: { sources: AtsSource[] }[]): AtsSource[] {
  const seen = new Set<string>();
  const sources: AtsSource[] = [];
  for (const search of searches) {
    for (const source of search.sources) {
      const key = JSON.stringify(source);
      if (seen.has(key)) continue;
      seen.add(key);
      sources.push(source);
    }
  }
  return sources.length ? sources : [{ type: "adzuna", country: "it" }];
}

export default async function SearchesPage() {
  const ctx = await getContext();
  const searches = ctx.store.searches.list();
  const memory = refreshSearchMemory(ctx);
  const roles = memory.roles.slice(0, 4);
  const skills = memory.positiveTerms
    .map((item) => item.term)
    .filter((term) => !roles.some((role) => role.toLowerCase() === term.toLowerCase()))
    .slice(0, 4);
  const keywords = [...roles, ...skills];
  const sources = inheritedSources(searches);
  return (
    <>
      <PageHeader
        title="Ricerche salvate"
        description="Indica posizione e modalità. Parole chiave, esclusioni e fonti arrivano dalle ricerche e dalle candidature già fatte."
        actions={<SearchFormDialog sources={sources} keywords={keywords} />}
      />
      {searches.length === 0 ? (
        <EmptyState
          icon={<Radar className="size-5" />}
          title="Nessuna ricerca"
          description="Scegli una posizione e se la vuoi in remoto, ibrido o in presenza. Il resto lo ricaviamo dalle ricerche già fatte."
          action={<SearchFormDialog sources={sources} keywords={keywords} />}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {searches.map((search) => (
            <SearchCard key={search.id} search={search} keywords={keywords} />
          ))}
        </div>
      )}
    </>
  );
}
