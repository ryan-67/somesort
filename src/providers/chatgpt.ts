import type { ProviderReply, UsageLimitError } from "../core/types.js";
import type { ChatGPTCredentials } from "./chatgpt-oauth.js";
import { planSharingEnabled, refreshAccessToken } from "./chatgpt-oauth.js";

const RESPONSES_URL = "https://api.openai.com/v1/responses";
const MODELS_URL = "https://api.openai.com/v1/models";

export interface ChatGPTModel {
  slug: string;
  displayName: string;
}

export async function listChatGPTModels(accessToken: string): Promise<ChatGPTModel[]> {
  const response = await fetch(MODELS_URL, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Could not list ChatGPT models (${response.status}).`);
  }
  const json = (await response.json()) as {
    models?: Array<{ slug?: string; display_name?: string; visibility?: string }>;
    data?: Array<{ id?: string }>;
  };
  if (Array.isArray(json.models)) {
    return json.models
      .filter((model) => model.visibility === "list" && model.slug)
      .map((model) => ({
        slug: model.slug!,
        displayName: model.display_name || model.slug!,
      }));
  }
  return [];
}

export async function ensureFreshCredentials(
  credentials: ChatGPTCredentials,
): Promise<ChatGPTCredentials> {
  const savedAt = Date.parse(credentials.saved_at);
  const expiresAt = savedAt + credentials.expires_in * 1000;
  if (Number.isFinite(expiresAt) && Date.now() < expiresAt - 60_000) {
    return credentials;
  }
  if (!credentials.refresh_token) {
    throw new Error("ChatGPT sign-in expired. Sign in again.");
  }
  const refreshed = await refreshAccessToken({
    clientId: credentials.client_id,
    refreshToken: credentials.refresh_token,
  });
  return {
    ...credentials,
    access_token: String(refreshed.access_token || ""),
    refresh_token:
      typeof refreshed.refresh_token === "string" ? refreshed.refresh_token : credentials.refresh_token,
    id_token: typeof refreshed.id_token === "string" ? refreshed.id_token : credentials.id_token,
    expires_in: typeof refreshed.expires_in === "number" ? refreshed.expires_in : 3600,
    saved_at: new Date().toISOString(),
  };
}

export async function streamChatGPTResponse(input: {
  credentials: ChatGPTCredentials;
  model: string;
  instructions: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<ProviderReply> {
  if (!planSharingEnabled(input.credentials.scopes)) {
    throw new Error("ChatGPT plan usage is not enabled for this sign-in.");
  }

  const response = await fetch(RESPONSES_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${input.credentials.access_token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      instructions: input.instructions,
      input: input.history.map((item) => ({
        role: item.role,
        content: item.content,
      })),
      store: false,
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const limitError = await readHttpLimitError(response);
    if (limitError) return { text: "", limitError };
    throw new Error(`ChatGPT request failed (${response.status}).`);
  }

  return readResponsesStream(response.body);
}

async function readHttpLimitError(response: Response): Promise<UsageLimitError | undefined> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const code = extractErrorCode(body);
  if (response.status === 429 || isLimitCode(code)) {
    return {
      at: new Date().toISOString(),
      code: code || `http_${response.status}`,
      message: extractErrorMessage(body) || "ChatGPT reported a plan or rate limit.",
      httpStatus: response.status,
    };
  }
  return undefined;
}

async function readResponsesStream(body: ReadableStream<Uint8Array>): Promise<ProviderReply> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let completed = false;
  let usage: ProviderReply["usage"];
  let limitError: UsageLimitError | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() || "";
    for (const line of parts) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let event: Record<string, unknown>;
      try {
        event = JSON.parse(data) as Record<string, unknown>;
      } catch {
        continue;
      }
      const type = typeof event.type === "string" ? event.type : "";
      if (type === "response.output_text.delta" && typeof event.delta === "string") {
        text += event.delta;
      } else if (type === "response.completed") {
        completed = true;
        usage = readUsage(event.response);
      } else if (type === "response.failed" || type === "error") {
        const responseObj = event.response as Record<string, unknown> | undefined;
        const errorObj = (responseObj?.error || event.error) as Record<string, unknown> | undefined;
        const code = typeof errorObj?.code === "string" ? errorObj.code : "response_failed";
        const message =
          typeof errorObj?.message === "string" ? errorObj.message : "ChatGPT response failed.";
        if (isLimitCode(code)) {
          limitError = { at: new Date().toISOString(), code, message };
        } else {
          throw new Error(message);
        }
      }
    }
  }

  if (limitError) return { text, usage, limitError };
  if (!completed) throw new Error("ChatGPT stream ended before the response completed.");
  return { text, usage };
}

function readUsage(response: unknown): ProviderReply["usage"] {
  if (!response || typeof response !== "object") return undefined;
  const usage = (response as { usage?: Record<string, unknown> }).usage;
  if (!usage) return undefined;
  const input = usage.input_tokens;
  const output = usage.output_tokens;
  const report: { inputTokens?: number; outputTokens?: number } = {};
  if (typeof input === "number") report.inputTokens = input;
  if (typeof output === "number") report.outputTokens = output;
  return report.inputTokens === undefined && report.outputTokens === undefined ? undefined : report;
}

function extractErrorCode(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const error = (body as { error?: { code?: unknown } }).error;
  return typeof error?.code === "string" ? error.code : undefined;
}

function extractErrorMessage(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const error = (body as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" ? error.message : undefined;
}

function isLimitCode(code: string | undefined): boolean {
  if (!code) return false;
  return (
    code === "subscription_sharing_usage_limit_exceeded" ||
    code === "rate_limit_exceeded" ||
    code.includes("usage_limit") ||
    code.includes("rate_limit")
  );
}
