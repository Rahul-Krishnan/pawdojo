import { existsSync } from "node:fs";

// The Playwright runner does not load env files the way Next.js does. Mirror
// `next dev` precedence instead of hardcoding .env.local: when
// .env.development.local exists (the dev Supabase project) it wins, and
// .env.local (production) only fills in names the dev file leaves unset.
// process.loadEnvFile never overrides a variable that is already set, so the
// first file loaded wins, and anything exported by the caller wins over both.
const ENV_FILES = [".env.development.local", ".env.local"];

let loaded = false;

export function loadE2EEnv() {
  if (loaded) return;
  loaded = true;
  for (const file of ENV_FILES) {
    if (existsSync(file)) {
      (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(
        file
      );
    }
  }
}
