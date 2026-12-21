import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startServer } from "../src/server/http.js";

const homes: string[] = [];
const closers: Array<() => void> = [];

afterEach(async () => {
  for (const close of closers.splice(0)) close();
  await Promise.all(homes.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("ChatGPT sign-in endpoint", () => {
  it("returns the OpenAI link without replacing app state, and records a failed callback", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "somesort-signin-"));
    homes.push(home);
    process.env.SOMESORT_HOME = home;

    const started = await startServer({ port: 0 });
    closers.push(started.close);
    const origin = `http://127.0.0.1:${started.port}`;

    const response = await fetch(`${origin}/api/chatgpt/signin`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(response.ok).toBe(true);
    const body = (await response.json()) as { url?: string; agents?: unknown };
    expect(body.agents).toBeUndefined();
    expect(body.url).toMatch(/^https:\/\/auth\.openai\.com\/api\/accounts\/authorize\?/);

    const stateResponse = await fetch(`${origin}/api/state`);
    const state = (await stateResponse.json()) as {
      agents: Array<{ id: string; connection: string }>;
      chatgpt: { connected: boolean };
    };
    expect(state.agents.some((agent) => agent.id === "chatgpt")).toBe(true);
    expect(state.chatgpt.connected).toBe(false);

    const authorize = new URL(body.url!);
    const redirect = authorize.searchParams.get("redirect_uri");
    const oauthState = authorize.searchParams.get("state");
    expect(redirect).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
    expect(oauthState).toBeTruthy();

    const callback = await fetch(
      `${redirect}?error=access_denied&state=${encodeURIComponent(oauthState!)}`,
    );
    expect(callback.status).toBe(400);

    const failed = await waitForChatGPTError(origin);
    expect(failed.connection).toBe("error");
    expect(failed.detail).toContain("access_denied");
    expect(failed.agentsPresent).toBe(true);
  });
});

async function waitForChatGPTError(origin: string): Promise<{
  connection: string;
  detail: string;
  agentsPresent: boolean;
}> {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const response = await fetch(`${origin}/api/state`);
    const state = (await response.json()) as {
      agents: Array<{ id: string; connection: string; detail: string }>;
    };
    const chatgpt = state.agents.find((agent) => agent.id === "chatgpt");
    if (chatgpt?.connection === "error") {
      return {
        connection: chatgpt.connection,
        detail: chatgpt.detail,
        agentsPresent: state.agents.length > 0,
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("ChatGPT sign-in error did not appear in app state.");
}
