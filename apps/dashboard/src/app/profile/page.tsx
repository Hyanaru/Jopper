import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ProfileEditor } from "@/components/profile/profile-editor";
import { ProfileImport } from "@/components/profile/profile-import";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const ctx = await getContext();
  const current = ctx.profile();
  const versions = ctx.store.profile.versions();
  const docs = ctx.vault.list().map(({ id, name, kind, format, importedAt }) => ({ id, name, kind, format, importedAt }));
  const aiAvailable = ctx.gateway().available;

  return (
    <>
      <PageHeader
        title="Profilo"
        description="La fonte di verità su di te: ogni frase dei CV e delle cover letter deve poter citare un'evidenza presente qui."
        actions={
          <Badge variant="secondary" className="font-mono">
            {current.version ? `v${current.version}` : "nessuna versione"}
          </Badge>
        }
      />
      <Tabs defaultValue={current.version ? "editor" : "import"} className="gap-6">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="editor">Editor</TabsTrigger>
          <TabsTrigger value="import">Importa</TabsTrigger>
          <TabsTrigger value="history">Versioni</TabsTrigger>
        </TabsList>
        <TabsContent value="editor">
          <ProfileEditor initial={current.profile} />
        </TabsContent>
        <TabsContent value="import">
          <ProfileImport documents={docs} aiAvailable={aiAvailable} currentProfile={current.profile} />
        </TabsContent>
        <TabsContent value="history">
          <ul className="divide-y rounded-xl border">
            {versions.length === 0 ? <li className="p-4 text-sm text-muted-foreground">Nessuna versione salvata.</li> : null}
            {versions.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                <span className="font-mono">v{v.version}</span>
                <span className="flex-1 text-muted-foreground">{v.note || "—"}</span>
                <time className="text-muted-foreground tabular-nums">{new Date(v.createdAt).toLocaleString("it-IT")}</time>
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>
    </>
  );
}
