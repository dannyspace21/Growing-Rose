import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(res.status, String(json.error ?? "error"), String(json.message ?? "Something went wrong"), json);
  }
  return json as T;
}

export interface AuthState {
  setupRequired: boolean;
  signedIn: boolean;
  /** No sign-in is set up: anyone who can reach this address can use the app. */
  open: boolean;
  /** This address is secure enough for passkeys (HTTPS, or localhost). */
  canProtect: boolean;
  account: { handle: string; isAdmin: boolean; mustAddPasskey: boolean } | null;
}

export const getAuthState = () => api<AuthState>("GET", "/api/auth/state");

/** Creates an account with a new passkey. Returns one-time recovery codes. */
export async function register(handle: string, invite?: string): Promise<string[]> {
  const { challengeId, options } = await api<{ challengeId: string; options: never }>("POST", "/api/auth/register/options", {
    handle,
    invite: invite || undefined,
  });
  const response = await startRegistration({ optionsJSON: options });
  const res = await api<{ recoveryCodes: string[] }>("POST", "/api/auth/register/verify", { challengeId, response });
  return res.recoveryCodes;
}

export async function signIn(): Promise<void> {
  const { challengeId, options } = await api<{ challengeId: string; options: never }>("POST", "/api/auth/login/options", {});
  const response = await startAuthentication({ optionsJSON: options });
  await api("POST", "/api/auth/login/verify", { challengeId, response });
}

/** Adds a passkey. The first one turns on sign-in and returns recovery codes. */
export async function addPasskey(): Promise<string[] | null> {
  const { challengeId, options } = await api<{ challengeId: string; options: never }>("POST", "/api/account/passkeys/options", {});
  const response = await startRegistration({ optionsJSON: options });
  const res = await api<{ recoveryCodes?: string[] }>("POST", "/api/account/passkeys/verify", { challengeId, response });
  return res.recoveryCodes ?? null;
}

/** Turns browser and API errors into a sentence for the user. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.name === "NotAllowedError") return "The passkey request was cancelled or timed out.";
  if (err instanceof Error && err.name === "InvalidStateError") return "This device already has a passkey for this account.";
  return "Something went wrong. Please try again.";
}
