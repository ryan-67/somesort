import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withEngine } from "./helpers.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("ChatGPT collaboration without a new sign-in", () => {
  it("sends the saved role, routes a handoff into activity, and waits before a file write", async () => {
    const { engine, cleanup } = await withEngine();
    const home = process.env.SOMESORT_HOME!;
    try {
      await mkdir(path.join(home, "credentials"), { recursive: true });
      await writeFile(
        path.join(home, "credentials", "chatgpt.json"),
        JSON.stringify({
          issuer: "https://auth.openai.com",
          subject: "test-subject",
          client_id: "test-client",
          ext_agent_host_id: "urn:uuid:test",
          id_token: "test-id-token",
          access_token: "test-access-token",
          token_type: "Bearer",
          expires_in: 3600,
          scopes: ["chatgpt.tokens.use.direct"],
          saved_at: new Date().toISOString(),
        }),
      );
      await engine.init();
      await engine.saveAgentProfile(
        "chatgpt",
        "Planner",
        "Plan the work, then ask Demo Coder to write the draft.",
      );

      const requests: Array<{ instructions?: string; input?: Array<{ content?: string }> }> = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/models")) {
          return new Response(JSON.stringify({ models: [{ slug: "test-model", visibility: "list" }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url.endsWith("/responses")) {
          const body = JSON.parse(String(init?.body || "{}")) as {
            instructions?: string;
            input?: Array<{ content?: string }>;
          };
          requests.push(body);
          const text = [
            "I planned the draft and asked Demo Coder to write it.",
            "```somesort",
            JSON.stringify({
              type: "handoff",
              toAgentId: "demo-coder",
              task: "Write a short draft for the shared goal.",
            }),
            "```",
          ].join("\n");
          const stream = [
            `data: ${JSON.stringify({ type: "response.output_text.delta", delta: text })}`,
            `data: ${JSON.stringify({ type: "response.completed", response: { usage: { input_tokens: 11, output_tokens: 7 } } })}`,
            "data: [DONE]",
            "",
          ].join("\n");
          return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const state = await engine.sendUserMessage("chatgpt", "Plan a short draft for the shared goal.");
      expect(requests).toHaveLength(1);
      expect(requests[0]?.instructions).toContain("Your role: Planner");
      expect(requests[0]?.instructions).toContain("ask Demo Coder to write the draft");
      expect(requests[0]?.instructions).toContain("demo-coder: Demo Coder, role Coder");
      const prompted = requests[0]?.input?.map((item) => item.content || "").join("\n") || "";
      expect(prompted.split("Plan a short draft for the shared goal.").length - 1).toBe(1);
      expect(
        state.messages.some(
          (message) => message.kind === "handoff" && message.fromName === "ChatGPT" && message.toName === "Demo Coder",
        ),
      ).toBe(true);
      expect(state.approvals.some((item) => item.kind === "write_file" && item.status === "pending")).toBe(true);
      expect(state.workspace.files).toHaveLength(0);
      expect(state.usage.find((item) => item.agentId === "chatgpt")?.inputTokens).toBe(11);
    } finally {
      await cleanup();
    }
  });
});
