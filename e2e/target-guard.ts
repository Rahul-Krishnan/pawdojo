// The e2e helpers in ./account.ts delete and rewrite every row the test user
// owns, using a service-role key, against whichever Supabase project the env
// files name. This is the check that the project is the dev one.
//
// The allowed project is written here, not read from an env var, on purpose:
// an allow-list kept in the same env file as the URL gets edited along with
// it, and pointing the suite at another project should take a reviewed code
// change. Project refs are public (they are in every client request).
export const E2E_DEV_PROJECT_REF = "eypkhyviagfdnbgcrlgb"; // pawdojo_dev

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function assertE2ETargetIsDev(supabaseUrl: string | undefined): void {
  let host: string | null = null;
  try {
    host = supabaseUrl ? new URL(supabaseUrl).hostname : null;
  } catch {
    host = null;
  }
  const allowed =
    host !== null &&
    (host === `${E2E_DEV_PROJECT_REF}.supabase.co` || LOCAL_HOSTS.has(host));
  if (!allowed) {
    throw new Error(
      `Refusing to run e2e: NEXT_PUBLIC_SUPABASE_URL points at "${host ?? supabaseUrl ?? "(unset)"}", ` +
        `not the dev project (${E2E_DEV_PROJECT_REF}) or a local stack. ` +
        "These specs wipe and restore the test account. Point .env.development.local " +
        "at the dev project, or change E2E_DEV_PROJECT_REF in e2e/target-guard.ts."
    );
  }
}
