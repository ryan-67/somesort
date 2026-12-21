import { newId, nowIso } from "./ids.js";
import type { ApprovalKind, ApprovalRequest } from "./types.js";

const SIDE_EFFECT_KINDS = new Set<ApprovalKind>([
  "handoff",
  "write_file",
  "run_command",
  "send",
  "acp_permission",
]);

export function isSideEffect(kind: ApprovalKind): boolean {
  return SIDE_EFFECT_KINDS.has(kind);
}

export function createApproval(input: {
  kind: ApprovalKind;
  agentId: string;
  agentName: string;
  title: string;
  detail: string;
  payload: Record<string, unknown>;
}): ApprovalRequest {
  if (!isSideEffect(input.kind)) {
    throw new Error(`Approval kind ${input.kind} is not a side effect.`);
  }
  return {
    id: newId("approval"),
    at: nowIso(),
    kind: input.kind,
    agentId: input.agentId,
    agentName: input.agentName,
    title: input.title,
    detail: input.detail,
    status: "pending",
    payload: input.payload,
  };
}

export function decideApproval(
  approval: ApprovalRequest,
  decision: "approved" | "denied",
): ApprovalRequest {
  if (approval.status !== "pending") {
    throw new Error("This approval was already decided.");
  }
  return { ...approval, status: decision };
}

/**
 * A side effect may run only after the user approved it.
 * Pending and denied requests both block the action.
 */
export function assertApproved(approval: ApprovalRequest | undefined): void {
  if (!approval) throw new Error("This action needs an approval request.");
  if (approval.status !== "approved") {
    throw new Error("This action is waiting for your approval.");
  }
}
