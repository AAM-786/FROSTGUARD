import {
  CognitoAuth,
  type AuthTokens,
  type StorageAdapter,
} from "amazon-cognito-identity-js";
import type { AuthUser } from "../types";

/**
 * Strict in-memory StorageAdapter so Cognito SRP tokens NEVER touch
 * localStorage or sessionStorage.
 */
export class InMemoryCognitoStorage implements StorageAdapter {
  private map = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}

const memoryStorage = new InMemoryCognitoStorage();

function getViteEnv(name: string): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return (env?.[name] ?? "").trim();
}

export function getCognitoConfig(): {
  userPoolId: string;
  clientId: string;
  region: string;
} {
  return {
    userPoolId: getViteEnv("VITE_USER_POOL_ID"),
    clientId: getViteEnv("VITE_USER_POOL_CLIENT_ID"),
    region: getViteEnv("VITE_AWS_REGION") || "ap-south-1",
  };
}

export function isCognitoConfigured(): boolean {
  const cfg = getCognitoConfig();
  return Boolean(cfg.userPoolId && cfg.clientId);
}

let cachedAuth: CognitoAuth | null = null;
let cachedKey = "";

function getCognitoClient(): CognitoAuth {
  const cfg = getCognitoConfig();
  if (!cfg.userPoolId || !cfg.clientId) {
    throw new Error("Amazon Cognito is not configured in this environment.");
  }
  const key = `${cfg.userPoolId}:${cfg.clientId}:${cfg.region}`;
  if (!cachedAuth || cachedKey !== key) {
    cachedAuth = new CognitoAuth(
      {
        userPoolId: cfg.userPoolId,
        clientId: cfg.clientId,
        region: cfg.region,
        tokenStorage: memoryStorage,
        tokenRefreshThreshold: 120,
        refreshStrategy: "proactive-with-fallback",
      },
      memoryStorage,
      false
    );
    cachedKey = key;
  }
  return cachedAuth;
}

export interface CognitoAuthResult {
  idToken: string;
  expiresAtMs: number;
  user: AuthUser;
}

function tokensToAuthResult(
  tokens: AuthTokens,
  fallbackEmail: string
): CognitoAuthResult {
  if (!tokens.idToken) {
    throw new Error("Cognito session did not return an ID token.");
  }
  const payload = tokens.idToken.payload as {
    sub?: string;
    email?: string;
    name?: string;
    email_verified?: boolean;
    exp?: number;
  };
  const email = payload.email ?? fallbackEmail.trim().toLowerCase();
  return {
    idToken: tokens.idToken.toString(),
    expiresAtMs: (payload.exp ?? 0) * 1000,
    user: {
      sub: payload.sub ?? "",
      email,
      displayName: payload.name || email.split("@")[0] || email,
      verified: Boolean(payload.email_verified),
    },
  };
}

export async function cognitoSignUp(
  email: string,
  password: string,
  displayName: string
): Promise<{ userConfirmed: boolean; email: string }> {
  const normalized = email.trim().toLowerCase();
  const out = await getCognitoClient().signUp({
    username: normalized,
    password,
    options: {
      userAttributes: {
        email: normalized,
        name: displayName.trim(),
      },
    },
  });
  return {
    userConfirmed:
      out.isSignUpComplete || out.nextStep.signUpStep === "DONE",
    email: normalized,
  };
}

export async function cognitoConfirmSignUp(
  email: string,
  code: string
): Promise<void> {
  await getCognitoClient().confirmSignUp({
    username: email.trim().toLowerCase(),
    confirmationCode: code.trim(),
  });
}

export async function cognitoResendCode(email: string): Promise<void> {
  await getCognitoClient().resendSignUpCode({
    username: email.trim().toLowerCase(),
  });
}

export async function cognitoLogin(
  email: string,
  password: string
): Promise<CognitoAuthResult> {
  const normalized = email.trim().toLowerCase();
  const client = getCognitoClient();
  const out = await client.signIn({
    username: normalized,
    password,
    options: {
      authFlowType: "USER_SRP_AUTH",
    },
  });

  if (out.nextStep.signInStep === "CONFIRM_SIGN_UP") {
    const err = new Error(
      "Please verify your email address before signing in."
    ) as Error & { code?: string };
    err.code = "UserNotConfirmedException";
    throw err;
  }

  if (!out.isSignedIn) {
    throw new Error(
      `Additional sign-in step required: ${out.nextStep.signInStep}`
    );
  }

  const session = await client.fetchAuthSession();
  if (!session.tokens?.idToken) {
    throw new Error("Cognito sign-in succeeded but no ID token was returned.");
  }
  return tokensToAuthResult(session.tokens, normalized);
}

export async function cognitoRefreshSession(): Promise<CognitoAuthResult | null> {
  if (!isCognitoConfigured()) return null;
  try {
    const session = await getCognitoClient().fetchAuthSession({
      forceRefresh: true,
    });
    if (!session.tokens?.idToken) {
      memoryStorage.clear();
      return null;
    }
    return tokensToAuthResult(session.tokens, "");
  } catch {
    memoryStorage.clear();
    return null;
  }
}

export function cognitoLogout(): void {
  if (isCognitoConfigured()) {
    void getCognitoClient().signOut().catch(() => {});
  }
  memoryStorage.clear();
}
