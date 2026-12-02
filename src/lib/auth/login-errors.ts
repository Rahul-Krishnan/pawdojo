// Messages for the ?error= codes other routes redirect to /login with.
const LOGIN_ERRORS: Record<string, string> = {
  auth_failed:
    "That link is invalid or has expired. Log in, or request a new link.",
};

// The code comes straight from the URL. Only the codes listed above produce a
// message, and the parameter's own text is never rendered. The own-key check
// matters: a bare LOGIN_ERRORS[code] also finds inherited names, so
// ?error=constructor returned the Object function and crashed the page.
export function loginErrorMessage(
  param: string | string[] | undefined
): string | null {
  const code = Array.isArray(param) ? param[0] : param;
  if (!code || !Object.hasOwn(LOGIN_ERRORS, code)) return null;
  return LOGIN_ERRORS[code];
}
