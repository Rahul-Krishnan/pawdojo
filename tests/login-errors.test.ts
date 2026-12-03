import { describe, it, expect } from "vitest";
import { loginErrorMessage } from "@/lib/auth/login-errors";

// /login?error=<code> shows a message for codes the app itself redirects
// with. The code comes straight from the URL, so anything else must be
// ignored. A plain object lookup let inherited names through:
// ?error=constructor returned the Object function, which cannot be passed to
// a client component, and the login page crashed for anyone given that link.

describe("loginErrorMessage", () => {
  it("returns the message for a known code", () => {
    expect(loginErrorMessage("auth_failed")).toMatch(/invalid or has expired/);
  });

  it("returns null for no code and for unknown codes", () => {
    expect(loginErrorMessage(undefined)).toBeNull();
    expect(loginErrorMessage("")).toBeNull();
    expect(loginErrorMessage("nope")).toBeNull();
  });

  it("uses the first value when the parameter is repeated", () => {
    expect(loginErrorMessage(["auth_failed", "nope"])).toMatch(/invalid or has expired/);
    expect(loginErrorMessage([])).toBeNull();
  });

  it("returns null for names inherited from Object.prototype", () => {
    for (const name of [
      "constructor",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "isPrototypeOf",
      "propertyIsEnumerable",
      "toLocaleString",
      "__proto__",
      "__defineGetter__",
      "__lookupSetter__",
    ]) {
      expect(loginErrorMessage(name)).toBeNull();
    }
  });
});
