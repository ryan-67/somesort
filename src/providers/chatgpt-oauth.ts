import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";

export const CHATGPT_AUTH_ISSUER = "https://auth.openai.com";
export const CHATGPT_AUTHORIZE_URL = "https://auth.openai.com/api/accounts/authorize";
export const CHATGPT_TOKEN_URL = "https://auth.openai.com/api/accounts/oauth/token";
export const CHATGPT_RESOURCE = "https://api.openai.com/v1";
export const CHATGPT_SCOPES =
  "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
export const CHATGPT_AGENT_NAME = "somesort";
export const PLAN_SCOPE = "chatgpt.tokens.use.direct";

export interface ChatGPTCredentials {
  email?: string;
  issuer: string;
  subject: string;
  client_id: string;
  ext_agent_host_id: string;
  id_token: string;
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
  scopes: string[];
  saved_at: string;
}

export function newHostId(): string {
  return `urn:uuid:${randomUUID()}`;
}

export function createPkce(): { verifier: string; challenge: string } {
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function randomToken(): string {
  return base64Url(randomBytes(24));
}

export function buildAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  challenge: string;
  hostId: string;
  registering: boolean;
  idTokenHint?: string;
}): string {
  const url = new URL(CHATGPT_AUTHORIZE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", CHATGPT_SCOPES);
  url.searchParams.set("resource", CHATGPT_RESOURCE);
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("ext_agent_host_id", input.hostId);
  if (input.registering) {
    url.searchParams.set("client_id", "dynamic_agent_client");
    url.searchParams.set("agent_name_hint", CHATGPT_AGENT_NAME);
  } else if (input.idTokenHint) {
    url.searchParams.set("id_token_hint", input.idTokenHint);
  }
  return url.toString();
}

export function planSharingEnabled(scopes: string[]): boolean {
  return scopes.includes(PLAN_SCOPE);
}

export async function exchangeAuthorizationCode(input: {
  clientId: string;
  code: string;
  verifier: string;
  redirectUri: string;
}): Promise<Record<string, unknown>> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: input.clientId,
    code: input.code,
    code_verifier: input.verifier,
    redirect_uri: input.redirectUri,
    resource: CHATGPT_RESOURCE,
  });
  const response = await fetch(CHATGPT_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof json.error === "string" ? json.error : `http_${response.status}`;
    throw new Error(`ChatGPT token exchange failed: ${code}`);
  }
  return json;
}

export async function refreshAccessToken(input: {
  clientId: string;
  refreshToken: string;
}): Promise<Record<string, unknown>> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: input.clientId,
    refresh_token: input.refreshToken,
    resource: CHATGPT_RESOURCE,
  });
  const response = await fetch(CHATGPT_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof json.error === "string" ? json.error : `http_${response.status}`;
    throw new Error(`ChatGPT token refresh failed: ${code}`);
  }
  return json;
}

const jwks = createRemoteJWKSet(new URL("https://auth.openai.com/.well-known/jwks.json"));

export async function validateIdToken(input: {
  idToken: string;
  clientId: string;
  nonce: string;
}): Promise<{ subject: string; email?: string }> {
  const { payload } = await jwtVerify(input.idToken, jwks, {
    issuer: CHATGPT_AUTH_ISSUER,
    audience: input.clientId,
  });
  if (payload.nonce !== input.nonce) {
    throw new Error("ChatGPT ID token nonce did not match this sign-in attempt.");
  }
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new Error("ChatGPT ID token did not include a subject.");
  }
  return {
    subject: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
  };
}

export function parseScopes(scope: unknown): string[] {
  if (typeof scope !== "string") return [];
  return scope.split(/\s+/).filter(Boolean);
}

export interface CallbackResult {
  code: string;
  clientId?: string;
  scope?: string;
}

export function startLoopbackListener(): Promise<{
  redirectUri: string;
  waitForCallback: (expectedState: string) => Promise<CallbackResult>;
  close: () => void;
}> {
  return new Promise((resolve, reject) => {
    let pending:
      | {
          state: string;
          resolve: (value: CallbackResult) => void;
          reject: (error: Error) => void;
        }
      | undefined;

    const server: Server = createServer((req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname !== "/auth/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const finish = (status: number, message: string) => {
        res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><title>somesort</title><p>${message}</p>`);
      };
      if (!pending) {
        finish(400, "No sign-in is waiting.");
        return;
      }
      const state = url.searchParams.get("state") || "";
      if (state !== pending.state) {
        finish(400, "Sign-in state did not match.");
        pending.reject(new Error("ChatGPT sign-in state did not match."));
        pending = undefined;
        return;
      }
      const error = url.searchParams.get("error");
      if (error) {
        finish(400, "Sign-in was not completed. You can close this tab.");
        pending.reject(new Error(`ChatGPT sign-in failed: ${error}`));
        pending = undefined;
        return;
      }
      const code = url.searchParams.get("code");
      if (!code) {
        finish(400, "Sign-in callback was missing a code.");
        pending.reject(new Error("ChatGPT sign-in callback was missing a code."));
        pending = undefined;
        return;
      }
      finish(200, "ChatGPT sign-in finished. You can return to somesort.");
      pending.resolve({
        code,
        clientId: url.searchParams.get("client_id") || undefined,
        scope: url.searchParams.get("scope") || undefined,
      });
      pending = undefined;
    });

    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not start the local sign-in listener."));
        return;
      }
      resolve({
        redirectUri: `http://127.0.0.1:${address.port}/auth/callback`,
        waitForCallback: (expectedState: string) =>
          new Promise<CallbackResult>((resolveCallback, rejectCallback) => {
            pending = { state: expectedState, resolve: resolveCallback, reject: rejectCallback };
          }),
        close: () => server.close(),
      });
    });
    server.on("error", reject);
  });
}

function base64Url(buffer: Buffer): string {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
