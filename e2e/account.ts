import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadE2EEnv } from "./env";

// Whole-account snapshot / restore for the e2e test user.
//
// The older specs each snapshot the handful of rows they touch, which leaves
// the append-only ledgers behind (xp_transactions, streak_events,
// user_achievements). That residue is not harmless: lesson XP is idempotent
// per dog+lesson, and achievements unlock once per user, so a second run of
// the same spec silently exercises a different code path than the first.
//
// snapshotAccount() captures every row the test user owns and restoreAccount()
// puts the account back exactly, ledgers included. resetAccount() gives a spec
// a known-empty starting point (one dog, no history) so it can assert exact
// XP amounts and first-time achievements.

type Row = Record<string, unknown>;

// Tables holding rows keyed by user_id, in an order that is safe to re-insert
// once the dogs exist.
const USER_TABLES = [
  "training_sessions",
  "lesson_completions",
  "dog_skill_progress",
  "xp_transactions",
  "streak_events",
  "user_achievements",
] as const;

// These tables use "generated always as identity" ids, which Postgres refuses
// to accept on insert. Their ids are never referenced elsewhere, so restore
// re-inserts the rows without them and lets the database assign new ones.
const IDENTITY_ID_TABLES = new Set<string>([
  "lesson_completions",
  "dog_skill_progress",
  "xp_transactions",
  "streak_events",
  "user_achievements",
]);

function insertable(table: string, rows: Row[]): Row[] {
  if (!IDENTITY_ID_TABLES.has(table)) return rows;
  return rows.map((row) => {
    const copy = { ...row };
    delete copy.id;
    return copy;
  });
}

export type AccountSnapshot = {
  userId: string;
  profile: Row;
  dogs: Row[];
  dogStreaks: Row[];
  rateLimit: Row | null;
  tables: Record<(typeof USER_TABLES)[number], Row[]>;
};

let adminClient: SupabaseClient | null = null;
let cachedUserId: string | null = null;

export function getAdmin(): SupabaseClient {
  if (adminClient) return adminClient;
  loadE2EEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "e2e needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY"
    );
  }
  adminClient = createClient(url, key, { auth: { persistSession: false } });
  return adminClient;
}

export async function getTestUserId(): Promise<string> {
  if (cachedUserId) return cachedUserId;
  loadE2EEnv();
  const email = process.env.E2E_TEST_EMAIL;
  if (!email) throw new Error("E2E_TEST_EMAIL is not set");
  const admin = getAdmin();
  // listUsers is paginated; walk pages until the test user turns up.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const user = data.users.find((u) => u.email === email);
    if (user) {
      cachedUserId = user.id;
      return user.id;
    }
    if (data.users.length < 200) break;
  }
  throw new Error(`Test user ${email} not found`);
}

function must<T>(
  result: { data: T | null; error: { message: string } | null },
  what: string
): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as T;
}

export async function snapshotAccount(): Promise<AccountSnapshot> {
  const admin = getAdmin();
  const userId = await getTestUserId();

  const profile = must(
    await admin.from("user_profiles").select("*").eq("id", userId).single(),
    "read profile"
  ) as Row;
  const dogs = must(
    await admin
      .from("dogs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at"),
    "read dogs"
  ) as Row[];
  const dogIds = dogs.map((d) => d.id as string);
  const dogStreaks = dogIds.length
    ? (must(
        await admin.from("dog_streaks").select("*").in("dog_id", dogIds),
        "read dog_streaks"
      ) as Row[])
    : [];
  const rateLimit = must(
    await admin
      .from("user_rate_limits")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    "read user_rate_limits"
  ) as Row | null;

  const tables = {} as AccountSnapshot["tables"];
  for (const table of USER_TABLES) {
    tables[table] = must(
      await admin.from(table).select("*").eq("user_id", userId),
      `read ${table}`
    ) as Row[];
  }

  return { userId, profile, dogs, dogStreaks, rateLimit, tables };
}

// Remove everything the test user owns except the profile row and the dogs
// named in keepDogIds.
async function clearAccount(userId: string, keepDogIds: string[]) {
  const admin = getAdmin();
  const { data: currentDogs } = await admin
    .from("dogs")
    .select("id")
    .eq("user_id", userId);
  const currentDogIds = (currentDogs ?? []).map((d) => d.id as string);

  for (const table of USER_TABLES) {
    must(
      await admin.from(table).delete().eq("user_id", userId).select("id"),
      `clear ${table}`
    );
  }
  if (currentDogIds.length > 0) {
    must(
      await admin
        .from("dog_streaks")
        .delete()
        .in("dog_id", currentDogIds)
        .select("dog_id"),
      "clear dog_streaks"
    );
  }
  const extraDogIds = currentDogIds.filter((id) => !keepDogIds.includes(id));
  if (extraDogIds.length > 0) {
    must(
      await admin.from("dogs").delete().in("id", extraDogIds).select("id"),
      "delete extra dogs"
    );
  }
}

export async function restoreAccount(snapshot: AccountSnapshot) {
  const admin = getAdmin();
  const { userId } = snapshot;

  await clearAccount(
    userId,
    snapshot.dogs.map((d) => d.id as string)
  );

  if (snapshot.dogs.length > 0) {
    must(
      await admin.from("dogs").upsert(snapshot.dogs).select("id"),
      "restore dogs"
    );
  }
  if (snapshot.dogStreaks.length > 0) {
    must(
      await admin
        .from("dog_streaks")
        .upsert(snapshot.dogStreaks)
        .select("dog_id"),
      "restore dog_streaks"
    );
  }
  for (const table of USER_TABLES) {
    const rows = snapshot.tables[table];
    if (rows.length > 0) {
      must(
        await admin.from(table).insert(insertable(table, rows)).select("id"),
        `restore ${table}`
      );
    }
  }
  must(
    await admin.from("user_profiles").upsert(snapshot.profile).select("id"),
    "restore profile"
  );
  if (snapshot.rateLimit) {
    await admin.from("user_rate_limits").upsert(snapshot.rateLimit);
  } else {
    await admin.from("user_rate_limits").delete().eq("user_id", userId);
  }
}

// Put the account in a known-empty state: the first dog only, zero XP, no
// sessions, completions, streak, achievements or ledger rows. Returns that
// dog's id. Call snapshotAccount() first and restoreAccount() afterwards.
//
// timezoneSet mirrors user_profiles.timezone_set: false (the default here) is
// an account whose timezone was never chosen, true is one where the user
// picked it.
export async function resetAccount(
  options: { timezone?: string; timezoneSet?: boolean } = {}
): Promise<string> {
  const admin = getAdmin();
  const userId = await getTestUserId();

  const dogs = must(
    await admin
      .from("dogs")
      .select("id")
      .eq("user_id", userId)
      .order("created_at"),
    "read dogs"
  ) as { id: string }[];
  if (dogs.length === 0) throw new Error("Test user has no dogs");
  const dogId = dogs[0].id;

  await clearAccount(userId, [dogId]);

  must(
    await admin
      .from("dogs")
      .update({ total_xp: 0, current_level: 1, archived_at: null })
      .eq("id", dogId)
      .select("id"),
    "reset dog"
  );
  must(
    await admin
      .from("user_profiles")
      .update({
        active_dog_id: dogId,
        total_xp: 0,
        current_level: 1,
        timezone: options.timezone ?? "UTC",
        timezone_set: options.timezoneSet ?? false,
      })
      .eq("id", userId)
      .select("id"),
    "reset profile"
  );
  await clearRateLimit();
  return dogId;
}

// The session-log rate limit (one log per 2s per user) is real behaviour, but
// a spec that logs several sessions back to back should not have to sleep.
export async function clearRateLimit() {
  const admin = getAdmin();
  const userId = await getTestUserId();
  await admin.from("user_rate_limits").delete().eq("user_id", userId);
}

// Today's calendar date (YYYY-MM-DD) in a timezone, optionally shifted by days.
export function localDate(timezone: string, offsetDays = 0): string {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: timezone });
  const date = new Date(today + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}
