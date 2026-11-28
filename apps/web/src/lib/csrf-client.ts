const CSRF_COOKIE = "blackstart_csrf";

/**
 * Read the double-submit CSRF cookie in client components and attach x-csrf-token.
 */
export function getCsrfTokenFromCookie(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const cookies = document.cookie.split(";");
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${CSRF_COOKIE}=`)) {
      return decodeURIComponent(trimmed.slice(CSRF_COOKIE.length + 1));
    }
  }
  return null;
}

export function getCsrfHeaders(extraHeaders?: Record<string, string>): Record<string, string> {
  const token = getCsrfTokenFromCookie();
  const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
  if (token !== null && token.length > 0) {
    headers["x-csrf-token"] = token;
  }
  return headers;
}
