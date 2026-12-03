import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Static guard for migration 014 (no local Postgres; the live proof is the
// e2e timezone spec). CI applies it to production on merge, separately from
// the app deploy, so it must be re-runnable and must not disturb the app
// version that is live when it lands.

const sql = readFileSync(
  join(__dirname, "..", "supabase", "migrations", "014_timezone_set.sql"),
  "utf8"
).toLowerCase();

describe("migration 014 adds user_profiles.timezone_set", () => {
  it("adds the column idempotently, defaulting to false", () => {
    expect(sql).toMatch(
      /alter\s+table\s+public\.user_profiles\s+add\s+column\s+if\s+not\s+exists\s+timezone_set\s+boolean\s+not\s+null\s+default\s+false/
    );
  });

  it("marks only non-UTC timezones as already chosen", () => {
    expect(sql).toMatch(
      /update\s+public\.user_profiles\s+set\s+timezone_set\s*=\s*true\s+where\s+timezone\s*<>\s*'utc'/
    );
  });

  it("does not touch the timezone values themselves", () => {
    expect(sql).not.toMatch(/set\s+timezone\s*=/);
  });
});
