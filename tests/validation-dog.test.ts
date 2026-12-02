import { describe, it, expect } from "vitest";
import { validateDogInput } from "@/lib/validation/dog";

// Pure validation coverage for validateDogInput (RK-8 gap: lib/validation/dog.ts).
// This guard is shared by create-dog and update-profile's updateDog; pinning its
// branches here keeps the action tests focused on wiring rather than re-asserting
// every validation message.

describe("validateDogInput", () => {
  it("accepts a valid name with a breed", () => {
    expect(validateDogInput({ name: "Rex", breed: "Border Collie" })).toBeNull();
  });

  it("accepts a valid name with a null breed", () => {
    expect(validateDogInput({ name: "Rex", breed: null })).toBeNull();
  });

  it("rejects an empty name", () => {
    expect(validateDogInput({ name: "", breed: null })).toBe(
      "Dog name is required"
    );
  });

  it("rejects a whitespace-only name (trimmed to empty)", () => {
    expect(validateDogInput({ name: "   ", breed: null })).toBe(
      "Dog name is required"
    );
  });

  it("rejects a name longer than 50 characters", () => {
    expect(validateDogInput({ name: "a".repeat(51), breed: null })).toBe(
      "Dog name too long (max 50 characters)"
    );
  });

  it("accepts a name exactly at the 50-character boundary", () => {
    expect(validateDogInput({ name: "a".repeat(50), breed: null })).toBeNull();
  });

  it("rejects a breed longer than 100 characters", () => {
    expect(
      validateDogInput({ name: "Rex", breed: "b".repeat(101) })
    ).toBe("Breed name too long");
  });

  it("accepts a breed exactly at the 100-character boundary", () => {
    expect(
      validateDogInput({ name: "Rex", breed: "b".repeat(100) })
    ).toBeNull();
  });

  // Found by e2e exploration (2026-12-02): the date input's max attribute is
  // the only guard, so a direct call (or an edited input) stored a birthday in
  // the future and the profile showed "< 1 month old" forever.
  describe("birthday", () => {
    const iso = (offsetDays: number) => {
      const date = new Date();
      date.setUTCDate(date.getUTCDate() + offsetDays);
      return date.toISOString().slice(0, 10);
    };

    it("accepts a missing or null birthday", () => {
      expect(validateDogInput({ name: "Rex", breed: null })).toBeNull();
      expect(validateDogInput({ name: "Rex", breed: null, birthday: null })).toBeNull();
    });

    it("accepts a past birthday and today", () => {
      expect(validateDogInput({ name: "Rex", breed: null, birthday: "2020-05-17" })).toBeNull();
      expect(validateDogInput({ name: "Rex", breed: null, birthday: iso(0) })).toBeNull();
    });

    // The server only knows UTC "today"; users east of UTC are a day ahead.
    it("accepts tomorrow by the UTC calendar", () => {
      expect(validateDogInput({ name: "Rex", breed: null, birthday: iso(1) })).toBeNull();
    });

    it("rejects a birthday in the future", () => {
      expect(validateDogInput({ name: "Rex", breed: null, birthday: iso(3) })).toBe(
        "Birthday can't be in the future"
      );
      expect(validateDogInput({ name: "Rex", breed: null, birthday: "2031-01-01" })).toBe(
        "Birthday can't be in the future"
      );
    });

    it("rejects malformed and impossible dates", () => {
      for (const bad of ["yesterday", "2024-13-01", "2024-02-30", "01/02/2020", "2020-1-2"]) {
        expect(validateDogInput({ name: "Rex", breed: null, birthday: bad })).toBe(
          "Birthday is not a valid date"
        );
      }
    });

    // A plausibility limit here once blocked every edit to a dog whose
    // stored birthday predated it, even a rename, because the edit form
    // resubmits the stored value. The birthday only drives an age label.
    it("accepts a very old birthday", () => {
      expect(validateDogInput({ name: "Rex", breed: null, birthday: "1950-01-01" })).toBeNull();
      expect(validateDogInput({ name: "Rex", breed: null, birthday: "1925-05-01" })).toBeNull();
    });
  });
});
