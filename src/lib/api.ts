interface ApiEnvelope<T> {
  data: T | null;
  error: { code: string; message: string } | null;
}

let memoryToken: string | null = null;
let tokenRefresher: (() => Promise<string | null>) | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setTokenRefresher(
  fn: (() => Promise<string | null>) | null
): void {
  tokenRefresher = fn;
}

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  public code: string;
  public status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  isRetry = false
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (memoryToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${memoryToken}`);
  }

  const apiBase = (
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_URL ?? ""
  ).replace(/\/+$/, "");

  const res = await fetch(`${apiBase}${path}`, {
    ...options,
    headers,
  });

  // Attempt one silent Cognito token refresh on 401 before failing.
  if (res.status === 401 && !isRetry && memoryToken && tokenRefresher) {
    const refreshed = await tokenRefresher();
    if (refreshed) {
      headers.set("Authorization", `Bearer ${refreshed}`);
      return apiRequest<T>(path, { ...options, headers }, true);
    }
    unauthorizedHandler?.();
  }

  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !payload || payload.error || payload.data === null) {
    const code = payload?.error?.code ?? "REQUEST_FAILED";
    const message =
      payload?.error?.message ?? `Request failed with status ${res.status}.`;
    throw new ApiError(code, message, res.status);
  }
  return payload.data;
}
