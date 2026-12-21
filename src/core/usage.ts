import type { AgentUsage, ProviderUsageReport, UsageLimitError } from "./types.js";

export function emptyUsage(agentId: string): AgentUsage {
  return {
    agentId,
    messagesSent: 0,
    inputTokens: null,
    outputTokens: null,
    tokenSource: "unavailable",
    limitErrors: [],
    lastError: null,
  };
}

export function recordMessageSent(usage: AgentUsage): AgentUsage {
  return { ...usage, messagesSent: usage.messagesSent + 1 };
}

/**
 * Record tokens only when the provider actually returned them.
 * Missing counts stay null. This function never estimates a remaining quota.
 */
export function recordProviderTokens(usage: AgentUsage, report: ProviderUsageReport | undefined): AgentUsage {
  if (!report) return usage;
  const hasInput = typeof report.inputTokens === "number" && Number.isFinite(report.inputTokens);
  const hasOutput = typeof report.outputTokens === "number" && Number.isFinite(report.outputTokens);
  if (!hasInput && !hasOutput) return usage;
  return {
    ...usage,
    inputTokens: hasInput ? (usage.inputTokens ?? 0) + report.inputTokens! : usage.inputTokens,
    outputTokens: hasOutput ? (usage.outputTokens ?? 0) + report.outputTokens! : usage.outputTokens,
    tokenSource: "provider",
  };
}

export function recordLimitError(usage: AgentUsage, error: UsageLimitError): AgentUsage {
  return {
    ...usage,
    limitErrors: [...usage.limitErrors, error],
    lastError: error.message,
  };
}

export function recordProviderError(usage: AgentUsage, message: string): AgentUsage {
  return { ...usage, lastError: message };
}

/** Short measured summary for the sidebar. Never includes a remaining quota. */
export function usageGlance(usage: AgentUsage): string {
  const messages = `${usage.messagesSent} sent`;
  if (usage.limitErrors.length > 0) return `${messages} · limit hit`;
  if (usage.tokenSource === "provider") {
    const input = usage.inputTokens ?? 0;
    const output = usage.outputTokens ?? 0;
    return `${messages} · ${input + output} tokens`;
  }
  return messages;
}

/** Public usage view. Intentionally has no remaining-quota field. */
export function publicUsage(usage: AgentUsage): AgentUsage {
  return {
    agentId: usage.agentId,
    messagesSent: usage.messagesSent,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    tokenSource: usage.tokenSource,
    limitErrors: usage.limitErrors,
    lastError: usage.lastError,
  };
}
