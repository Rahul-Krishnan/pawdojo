import { describe, it, expect } from "vitest";
import {
  isArchived,
  liveDogs,
  resolveActiveDog,
  planArchive,
  planDelete,
} from "@/lib/dogs/archive";

// The rules for archiving a dog, kept as pure functions so the server actions
// and the pages agree on them:
//   - an archived dog keeps all its data but cannot be the active dog
//   - an account with dogs always has at least one that is not archived

const dog = (id: string, archived = false) => ({
  id,
  archived_at: archived ? "2026-12-01T00:00:00Z" : null,
});

describe("isArchived / liveDogs", () => {
  it("treats a null or missing archived_at as not archived", () => {
    expect(isArchived({ archived_at: null })).toBe(false);
    expect(isArchived({})).toBe(false);
    expect(isArchived({ archived_at: "2026-12-01T00:00:00Z" })).toBe(true);
  });

  it("keeps only dogs that are not archived, in order", () => {
    expect(liveDogs([dog("a"), dog("b", true), dog("c")]).map((d) => d.id)).toEqual(["a", "c"]);
  });
});

describe("resolveActiveDog", () => {
  it("returns the stored active dog when it is not archived", () => {
    expect(resolveActiveDog([dog("a"), dog("b")], "b")?.id).toBe("b");
  });

  it("falls back to the first unarchived dog when the stored one is archived, missing or unset", () => {
    const dogs = [dog("a", true), dog("b"), dog("c")];
    expect(resolveActiveDog(dogs, "a")?.id).toBe("b");
    expect(resolveActiveDog(dogs, "gone")?.id).toBe("b");
    expect(resolveActiveDog(dogs, null)?.id).toBe("b");
  });

  it("still returns a dog if every dog is archived, and null with no dogs", () => {
    // Should not happen (the actions refuse it), but a page must not crash.
    expect(resolveActiveDog([dog("a", true)], "a")?.id).toBe("a");
    expect(resolveActiveDog([], null)).toBeNull();
  });
});

describe("planArchive", () => {
  it("refuses a dog the user does not own", () => {
    expect(planArchive([dog("a"), dog("b")], "x", "a")).toEqual({ error: "Dog not found" });
  });

  it("refuses the only dog", () => {
    expect(planArchive([dog("a")], "a", "a")).toEqual({
      error: "You can't archive your only dog",
    });
  });

  it("refuses the last unarchived dog when the others are archived", () => {
    expect(planArchive([dog("a"), dog("b", true)], "a", "a")).toEqual({
      error: "You need at least one dog that isn't archived",
    });
  });

  it("is a no-op for a dog that is already archived", () => {
    expect(planArchive([dog("a"), dog("b", true)], "b", "a")).toEqual({
      alreadyArchived: true,
    });
  });

  it("archives an inactive dog without moving the active dog", () => {
    expect(planArchive([dog("a"), dog("b")], "b", "a")).toEqual({ nextActiveDogId: null });
  });

  it("moves the active dog to the first other unarchived dog", () => {
    expect(planArchive([dog("a"), dog("b", true), dog("c")], "a", "a")).toEqual({
      nextActiveDogId: "c",
    });
  });

  it("treats an unset active dog as the first unarchived one", () => {
    // The pages show the first dog when active_dog_id is null, so archiving
    // that dog must point the profile at another one.
    expect(planArchive([dog("a"), dog("b")], "a", null)).toEqual({ nextActiveDogId: "b" });
  });
});

describe("planDelete", () => {
  it("refuses a dog the user does not own, and the only dog", () => {
    expect(planDelete([dog("a"), dog("b")], "x", "a")).toEqual({ error: "Dog not found" });
    expect(planDelete([dog("a")], "a", "a")).toEqual({
      error: "You can't delete your only dog",
    });
  });

  it("refuses the last unarchived dog when the others are archived", () => {
    // Otherwise the account is left with only dogs it cannot train.
    expect(planDelete([dog("a"), dog("b", true)], "a", "a")).toEqual({
      error: "You need at least one dog that isn't archived",
    });
  });

  it("deletes an archived dog without moving the active dog", () => {
    expect(planDelete([dog("a"), dog("b", true)], "b", "a")).toEqual({ nextActiveDogId: null });
  });

  it("moves the active dog to an unarchived dog, never an archived one", () => {
    expect(planDelete([dog("a"), dog("b", true), dog("c")], "a", "a")).toEqual({
      nextActiveDogId: "c",
    });
  });
});
