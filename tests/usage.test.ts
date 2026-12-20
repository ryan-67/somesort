import { describe, expect, it } from "vitest";
import {
  emptyUsage,
  publicUsage,
  recordLimitError,
  recordMessageSent,
  recordProviderTokens,
} from "../src/core/usage.js";

describe("usage accounting", () => {
  it("counts messages and records tokens only when the provider returns them", () => {
    let usage = emptyUsage("chatgpt");
    usage = recordMessageSent(usage);
    usage = recordMessageSent(usage);
    expect(usage.messagesSent).toBe(2);
    expect(usage.inputTokens).toBeNull();
    expect(usage.tokenSource).toBe("unavailable");

    usage = recordProviderTokens(usage, { inputTokens: 12, outputTokens: 4 });
    expect(usage.inputTokens).toBe(12);
    expect(usage.outputTokens).toBe(4);
    expect(usage.tokenSource).toBe("provider");

    const unchanged = recordProviderTokens(usage, undefined);
    expect(unchanged.inputTokens).toBe(12);
  });

  it("records plan-limit errors and never invents a remaining quota", () => {
    let usage = emptyUsage("chatgpt");
    usage = recordLimitError(usage, {
      at: "2026-12-20T00:00:00.000Z",
      code: "subscription_sharing_usage_limit_exceeded",
      message: "ChatGPT plan limit reached",
      httpStatus: 429,
    });
    const view = publicUsage(usage) as unknown as Record<string, unknown>;
    expect(usage.limitErrors).toHaveLength(1);
    expect(view).not.toHaveProperty("remainingQuota");
    expect(view).not.toHaveProperty("remaining");
    expect(JSON.stringify(view)).not.toMatch(/remaining/i);
  });
});
