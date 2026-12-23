// Lance la base de démo et l'application ensemble. « start » : version compilée (hors connexion actif).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = {
  ...process.env,
  PORT: process.argv[3] ?? "3002", // jamais 3000 : c'est l'adresse de la version reliée à la vraie base
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "demo-anon",
  SUPABASE_SERVICE_ROLE_KEY: "demo-service",
  PAYMENT_MODE: "simulation",
  NEXT_PUBLIC_DEMO: "1",
};
const run = (args) => spawn(process.execPath, args, { cwd: root, env, stdio: "inherit" });
const children = [run(["demo/server.mjs"]), run(["node_modules/next/dist/bin/next", process.argv[2] === "start" ? "start" : "dev"])];
const stop = () => { for (const c of children) c.kill(); };
for (const c of children) c.on("exit", () => { stop(); process.exit(); });
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
