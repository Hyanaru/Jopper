import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@jopper/ai", "@jopper/autofill", "@jopper/core", "@jopper/db", "@jopper/documents", "@jopper/domain", "@jopper/connectors", "@jopper/scoring"],
  serverExternalPackages: ["better-sqlite3", "@napi-rs/keyring", "@cursor/sdk", "playwright", "mammoth", "unpdf", "docxtemplater", "pizzip", "docx", "cheerio"],
  turbopack: {
    root: path.resolve(import.meta.dirname, "../.."),
  },
  experimental: {
    serverActions: { bodySizeLimit: "15mb" },
  },
};

export default config;
