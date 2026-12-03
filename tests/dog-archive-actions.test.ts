import { vi, describe, it, expect, beforeEach } from "vitest";

// archiveDog / unarchiveDog / switchDog against a fake Supabase client that
// records writes. The rules themselves are covered in dog-archive.test.ts;
// these check that the actions apply them: who is asked, what is written.

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));

type Row = Record<string, unknown>;
type Write = { table: string; op: "update" | "delete"; payload?: Row; filters: Row };

const state = vi.hoisted(() => ({
  user: null as Row | null,
  dogs: [] as Row[],
  profile: null as Row | null,
  writes: [] as Write[],
  writeError: null as Row | null,
}));

function makeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: state.user }, error: null }) },
    from(table: string) {
      const filters: Row = {};
      let write: Write | null = null;
      const rows = () =>
        (table === "dogs" ? state.dogs : state.profile ? [state.profile] : []).filter((row) =>
          Object.entries(filters).every(([key, value]) => row[key] === value)
        );
      const q = {
        select: () => q,
        order: () => q,
        eq(column: string, value: unknown) {
          filters[column] = value;
          return q;
        },
        update(payload: Row) {
          write = { table, op: "update", payload, filters };
          return q;
        },
        single: async () => ({ data: rows()[0] ?? null, error: null }),
        then(resolve: (v: { data: Row[] | null; error: unknown }) => unknown) {
          if (write) {
            state.writes.push(write);
            return Promise.resolve({ data: null, error: state.writeError }).then(resolve);
          }
          return Promise.resolve({ data: rows(), error: null }).then(resolve);
        },
      };
      return q;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => makeClient() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => makeClient() }));

const { archiveDog, unarchiveDog } = await import("@/app/actions/archive-dog");
const { switchDog } = await import("@/app/actions/switch-dog");

const USER = { id: "u1" };
const dog = (id: string, archived = false) => ({
  id,
  user_id: "u1",
  archived_at: archived ? "2026-12-01T00:00:00Z" : null,
});
const writesTo = (table: string) => state.writes.filter((w) => w.table === table);

beforeEach(() => {
  state.user = USER;
  state.dogs = [dog("a"), dog("b")];
  state.profile = { id: "u1", active_dog_id: "a" };
  state.writes = [];
  state.writeError = null;
  revalidatePath.mockClear();
});

describe("archiveDog", () => {
  it("requires a signed-in user", async () => {
    state.user = null;
    expect(await archiveDog("a")).toEqual({ error: "Not authenticated" });
    expect(state.writes).toHaveLength(0);
  });

  it("refuses the only dog and writes nothing", async () => {
    state.dogs = [dog("a")];
    expect(await archiveDog("a")).toEqual({ error: "You can't archive your only dog" });
    expect(state.writes).toHaveLength(0);
  });

  it("refuses another user's dog", async () => {
    expect(await archiveDog("someone-elses")).toEqual({ error: "Dog not found" });
    expect(state.writes).toHaveLength(0);
  });

  it("stamps archived_at on the user's own dog and leaves the active dog alone", async () => {
    expect(await archiveDog("b")).toEqual({ success: true });

    const [write] = writesTo("dogs");
    expect(write.filters).toEqual({ id: "b", user_id: "u1" });
    expect(typeof write.payload?.archived_at).toBe("string");
    expect(writesTo("user_profiles")).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("moves the active dog off the one being archived", async () => {
    expect(await archiveDog("a")).toEqual({ success: true });

    const [profileWrite] = writesTo("user_profiles");
    expect(profileWrite.payload?.active_dog_id).toBe("b");
    expect(profileWrite.filters).toEqual({ id: "u1" });
    expect(writesTo("dogs")).toHaveLength(1);
  });

  it("does nothing for a dog that is already archived", async () => {
    state.dogs = [dog("a"), dog("b", true)];
    expect(await archiveDog("b")).toEqual({ success: true });
    expect(state.writes).toHaveLength(0);
  });

  it("reports a failed write", async () => {
    state.writeError = { message: "boom" };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await archiveDog("b")).toEqual({ error: "Failed to archive. Please try again." });
    errorSpy.mockRestore();
  });
});

describe("unarchiveDog", () => {
  beforeEach(() => {
    state.dogs = [dog("a"), dog("b", true)];
  });

  it("requires a signed-in user and an owned dog", async () => {
    expect(await unarchiveDog("someone-elses")).toEqual({ error: "Dog not found" });
    state.user = null;
    expect(await unarchiveDog("b")).toEqual({ error: "Not authenticated" });
    expect(state.writes).toHaveLength(0);
  });

  it("clears archived_at and does not change the active dog", async () => {
    expect(await unarchiveDog("b")).toEqual({ success: true });

    const [write] = writesTo("dogs");
    expect(write.payload).toEqual({ archived_at: null });
    expect(write.filters).toEqual({ id: "b", user_id: "u1" });
    expect(writesTo("user_profiles")).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});

describe("switchDog", () => {
  it("refuses to make an archived dog active", async () => {
    state.dogs = [dog("a"), dog("b", true)];
    expect(await switchDog("b")).toEqual({
      error: "This dog is archived. Unarchive it first.",
    });
    expect(state.writes).toHaveLength(0);
  });

  it("still switches to an unarchived dog", async () => {
    expect(await switchDog("b")).toEqual({ success: true });
    expect(writesTo("user_profiles")[0].payload?.active_dog_id).toBe("b");
  });
});
