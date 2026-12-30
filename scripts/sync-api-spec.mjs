// Update the copy of the API spec that src/lib/api is tested against.
// Usage: node scripts/sync-api-spec.mjs <path to a stellarsafe-api checkout>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const repo = process.argv[2];
if (!repo) throw new Error("Pass the path to a stellarsafe-api checkout.");

/** Endpoints src/lib/api/client.ts calls. */
const USED = {
  "/auth/challenge": ["post"],
  "/auth/verify": ["post"],
  "/auth/refresh": ["post"],
  "/treasuries": ["get", "post"],
  "/treasuries/{id}": ["get", "patch"],
  "/treasuries/{id}/recipients": ["get"],
  "/treasuries/{id}/budgets": ["get"],
  "/treasuries/{id}/proposals": ["get"],
  "/treasuries/{id}/proposal-metadata": ["post"],
  "/treasuries/{id}/activity": ["get"],
  "/notifications/preferences": ["get", "post"],
  "/notifications/preferences/{id}": ["patch", "delete"],
};

const spec = JSON.parse(readFileSync(join(repo, "openapi.json"), "utf8"));
const commit = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

const endpoints = {};
for (const [path, methods] of Object.entries(USED)) {
  for (const method of methods) {
    const op = spec.paths[path]?.[method];
    if (!op) throw new Error(`stellarsafe-api has no ${method.toUpperCase()} ${path}`);
    const [status, response] = Object.entries(op.responses).find(([code]) => code.startsWith("2"));
    endpoints[`${method.toUpperCase()} ${path}`] = {
      query: (op.parameters ?? []).filter((p) => p.in === "query").map((p) => p.name),
      body: op.requestBody?.content["application/json"].schema ?? null,
      status: Number(status),
      response: response.content?.["application/json"]?.schema ?? null,
    };
  }
}

const out = new URL("../src/lib/api/__tests__/api-spec.json", import.meta.url);
const source = `stellarsafe-api openapi.json at ${commit}`;
writeFileSync(out, JSON.stringify({ source, endpoints, schemas: spec.components.schemas }));
execFileSync("npx", ["prettier", "--write", out.pathname], { stdio: "inherit" });
