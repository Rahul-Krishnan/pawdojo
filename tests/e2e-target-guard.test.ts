import { describe, it, expect } from "vitest";
import { assertE2ETargetIsDev, E2E_DEV_PROJECT_REF } from "../e2e/target-guard";

// The e2e helpers wipe and rewrite the test user's rows with a service-role
// key, against whichever Supabase project the env files name. This guard is
// what stops that being production: it only accepts the dev project (or a
// local stack) and refuses everything else, including values it cannot parse.

describe("assertE2ETargetIsDev", () => {
  it("accepts the dev project", () => {
    expect(() =>
      assertE2ETargetIsDev(`https://${E2E_DEV_PROJECT_REF}.supabase.co`)
    ).not.toThrow();
  });

  it("accepts a local Supabase stack", () => {
    expect(() => assertE2ETargetIsDev("http://127.0.0.1:54321")).not.toThrow();
    expect(() => assertE2ETargetIsDev("http://localhost:54321")).not.toThrow();
  });

  it("refuses any other project", () => {
    expect(() =>
      assertE2ETargetIsDev("https://fzchwuojdjcrzgwgmixh.supabase.co")
    ).toThrow(/refusing to run/i);
  });

  it("refuses look-alike hosts", () => {
    for (const url of [
      `https://${E2E_DEV_PROJECT_REF}.supabase.co.evil.example`,
      `https://evil.example/${E2E_DEV_PROJECT_REF}.supabase.co`,
      `https://x${E2E_DEV_PROJECT_REF}.supabase.co`,
      "https://localhost.evil.example",
    ]) {
      expect(() => assertE2ETargetIsDev(url)).toThrow(/refusing to run/i);
    }
  });

  it("refuses a missing or malformed URL", () => {
    expect(() => assertE2ETargetIsDev(undefined)).toThrow(/refusing to run/i);
    expect(() => assertE2ETargetIsDev("")).toThrow(/refusing to run/i);
    expect(() => assertE2ETargetIsDev("not a url")).toThrow(/refusing to run/i);
  });
});
