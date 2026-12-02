import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Static guard for migration 013 (no local Postgres; the live proof is the
// e2e spec "a session is listed under the lesson that was practiced").
//
// The migration is applied to production by CI on merge, while the app deploy
// happens separately, so it must be safe to run more than once and must not
// break rows written by the previous app version.

const sql = readFileSync(
  join(__dirname, "..", "supabase", "migrations", "013_training_session_lesson.sql"),
  "utf8"
).toLowerCase();

describe("migration 013 adds training_sessions.lesson_id", () => {
  it("adds the column idempotently, referencing lessons", () => {
    expect(sql).toMatch(
      /alter\s+table\s+public\.training_sessions\s+add\s+column\s+if\s+not\s+exists\s+lesson_id\s+uuid\s+references\s+public\.lessons\(id\)/
    );
  });

  it("keeps sessions when a lesson is deleted", () => {
    expect(sql).toMatch(/lesson_id\s+uuid\s+references\s+public\.lessons\(id\)\s+on\s+delete\s+set\s+null/);
  });

  it("leaves the column nullable so older rows and the previous app version keep working", () => {
    expect(sql).not.toMatch(/lesson_id[^;]*not\s+null/);
  });

  it("only backfills rows that have no lesson yet", () => {
    expect(sql).toMatch(/update\s+public\.training_sessions[\s\S]*where\s+s\.lesson_id\s+is\s+null/);
  });
});
