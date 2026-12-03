import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { inspectTemplate, pdfEngineAvailable } from "@jopper/documents";
import { PII_FIELDS, type AppSettings } from "@jopper/domain";
import { PageHeader } from "@/components/page-header";
import { AiCallLog } from "@/components/settings/ai-call-log";
import { DataControls } from "@/components/settings/data-controls";
import { ExtensionCard } from "@/components/settings/extension-card";
import { AccountCard } from "@/components/settings/account-card";
import { SettingsForm } from "@/components/settings/settings-form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Impostazioni" };

function withoutSecrets(settings: AppSettings): AppSettings {
  return {
    ...settings,
    adzuna: { ...settings.adzuna, appIdEnc: "", appKeyEnc: "" },
    ai: settings.ai.kind === "none" ? settings.ai : { ...settings.ai, apiKeyEnc: "" },
  };
}

export default async function SettingsPage() {
  const ctx = await getContext();
  const settings = ctx.store.settings.get();
  const envStatus = {
    ai: settings.ai.kind === "none" ? null : Boolean(process.env[settings.ai.apiKeyEnv]),
    adzuna: Boolean(process.env[settings.adzuna.appIdEnv] && process.env[settings.adzuna.appKeyEnv]),
  };
  const stored = {
    ai: settings.ai.kind !== "none" && Boolean(settings.ai.apiKeyEnc),
    adzunaId: Boolean(settings.adzuna.appIdEnc),
    adzunaKey: Boolean(settings.adzuna.appKeyEnc),
  };
  const template = settings.cvTemplatePath && existsSync(settings.cvTemplatePath)
    ? { name: path.basename(path.dirname(settings.cvTemplatePath)), inspection: inspectTemplate(readFileSync(settings.cvTemplatePath)) }
    : null;
  const calls = ctx.store.aiCalls.list(100);
  const extensionDir = path.resolve(process.cwd(), "../extension/dist");

  return (
    <>
      <PageHeader title="Impostazioni" description="Tutto resta su questo computer. Token e chiavi che incolli qui vengono cifrati prima di essere salvati." />
      <Tabs defaultValue="general">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="general">Generali</TabsTrigger>
          <TabsTrigger value="extension">Estensione</TabsTrigger>
          <TabsTrigger value="ai-log">Registro AI</TabsTrigger>
          <TabsTrigger value="data">Dati</TabsTrigger>
        </TabsList>
        <TabsContent value="general" className="mt-6 space-y-6">
          <AccountCard email={settings.account?.email ?? ""} hasPassword={Boolean(settings.account?.passwordEnc)} />
          <SettingsForm
            initial={withoutSecrets(settings)}
            piiFields={[...PII_FIELDS]}
            envStatus={envStatus}
            stored={stored}
            template={template}
            pdfAvailable={pdfEngineAvailable()}
          />
        </TabsContent>
        <TabsContent value="extension" className="mt-6">
          <ExtensionCard token={settings.extensionToken} extensionDir={existsSync(extensionDir) ? extensionDir : null} />
        </TabsContent>
        <TabsContent value="ai-log" className="mt-6">
          <AiCallLog calls={calls} />
        </TabsContent>
        <TabsContent value="data" className="mt-6">
          <DataControls dataDir={ctx.store.dataDir} />
        </TabsContent>
      </Tabs>
    </>
  );
}
