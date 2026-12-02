import { existsSync } from "node:fs";
import { assertE2ETargetIsDev } from "./target-guard";

// The Playwright runner does not load env files the way Next.js does, so
// mirror `next dev` precedence: .env.development.local wins when it exists, and
// .env.local fills in any names it leaves unset. process.loadEnvFile never
// overrides a variable that is already set, so the first file loaded wins, and
// anything exported by the caller wins over both.
//
// These specs reset and restore the test account, so after loading, the
// target is checked against the dev project (./target-guard.ts) and anything
// else stops the run before a single request is made.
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
  assertE2ETargetIsDev(process.env.NEXT_PUBLIC_SUPABASE_URL);
}
