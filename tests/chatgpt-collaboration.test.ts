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

  it("keeps the previous ChatGPT turn when a manual consult reply continues the thread", async () => {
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

      const requests: Array<{ input?: Array<{ content?: string }> }> = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/models")) {
          return new Response(JSON.stringify({ models: [{ slug: "test-model", visibility: "list" }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url.endsWith("/responses")) {
          requests.push(JSON.parse(String(init?.body || "{}")) as { input?: Array<{ content?: string }> });
          const text = requests.length === 1 ? "I will ask Claude which draft to keep." : "Claude said to keep the shorter draft.";
          const stream = [
            `data: ${JSON.stringify({ type: "response.output_text.delta", delta: text })}`,
            `data: ${JSON.stringify({ type: "response.completed", response: { usage: { input_tokens: 4, output_tokens: 3 } } })}`,
            "data: [DONE]",
            "",
          ].join("\n");
          return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      await engine.sendUserMessage("chatgpt", "Ask Claude which draft to keep.");
      await engine.consult({
        fromId: "chatgpt",
        toId: "manual-claude",
        question: "Which draft should we keep?",
      });
      await engine.pasteManualReply("manual-claude", "Keep the shorter draft.");

      expect(requests).toHaveLength(2);
      const continued = requests[1]?.input?.map((item) => item.content || "") ?? [];
      expect(continued.some((content) => content.includes("I will ask Claude which draft to keep."))).toBe(true);
      expect(continued.some((content) => content.includes("Claude replied to the consult"))).toBe(true);
      expect(continued.filter((content) => content.includes("Ask Claude which draft to keep.")).length).toBe(1);
    } finally {
      await cleanup();
    }
  });
});
