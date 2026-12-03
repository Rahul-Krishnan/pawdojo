import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Static guard for migration 015 (no local Postgres; the live proof is the
// e2e dogs spec). CI applies it to production on merge, separately from the
// app deploy, so it must be re-runnable and must leave every existing dog
// unarchived for the app version that is live when it lands.

const sql = readFileSync(
  join(__dirname, "..", "supabase", "migrations", "015_dog_archived_at.sql"),
  "utf8"
)
  .toLowerCase()
  // Comments mention rollback SQL; only the statements are under test.
  .replace(/--.*$/gm, "");

describe("migration 015 adds dogs.archived_at", () => {
  it("adds a nullable timestamp column idempotently", () => {
    expect(sql).toMatch(
      /alter\s+table\s+public\.dogs\s+add\s+column\s+if\s+not\s+exists\s+archived_at\s+timestamptz\s*;/
    );
  });

  it("leaves existing dogs unarchived (no default, no backfill)", () => {
    expect(sql).not.toMatch(/default/);
    expect(sql).not.toMatch(/\bupdate\b/);
    expect(sql).not.toMatch(/not\s+null/);
  });
});
