import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertApproved, createApproval, decideApproval } from "../core/approval.js";
import { agentBriefing, cleanProfile, COLLABORATION_HOP_LIMIT, defaultProfile } from "../core/briefing.js";
import { directiveInstructions, parseDirectives } from "../core/directives.js";
import { buildHandoff, handoffPrompt, markHandoff, workspaceTravelSummary } from "../core/handoff.js";
import { newId, nowIso } from "../core/ids.js";
import type {
  Agent,
  AppState,
  ApprovalRequest,
  ChatMessage,
  HandoffRecord,
  ProviderReply,
} from "../core/types.js";
import {
  publicUsage,
  recordLimitError,
  recordMessageSent,
  recordProviderError,
  recordProviderTokens,
} from "../core/usage.js";
import {
  addDecision,
  addNote,
  renderWorkspaceContext,
  setGoal,
  writeWorkspaceFile,
} from "../core/workspace.js";
import { AcpClient } from "../providers/acp-client.js";
import { ACP_CATALOG } from "../providers/acp-catalog.js";
import {
  ensureFreshCredentials,
  listChatGPTModels,
  streamChatGPTResponse,
} from "../providers/chatgpt.js";
import {
  buildAuthorizeUrl,
  createPkce,
  exchangeAuthorizationCode,
  newHostId,
  parseScopes,
  planSharingEnabled,
  randomToken,
  startLoopbackListener,
  validateIdToken,
  type ChatGPTCredentials,
} from "../providers/chatgpt-oauth.js";
import { demoReply } from "../providers/demo.js";
import { compactWorkspace, grokBotPromptLink, manualOutboundText } from "../providers/manual.js";
import { catalogStatus, commandExists } from "./probe.js";
import {
  loadChatGPTCredentials,
  loadState,
  saveChatGPTCredentials,
  saveState,
  workspaceDir,
} from "./store.js";

type Listener = (state: AppState) => void;

export class Engine {
  private state!: AppState;
  private hostId = newHostId();
  private chatgptClientId?: string;
  private credentials: ChatGPTCredentials | null = null;
  private listeners = new Set<Listener>();
  private acp = new Map<string, AcpClient>();
  private chatgptModel = "";
  private busy = new Set<string>();
  private collaborationHops = 0;

  async init(): Promise<void> {
    const loaded = await loadState();
    this.state = loaded.state;
    this.hostId = loaded.hostId;
    this.chatgptClientId = loaded.chatgptClientId;
    this.credentials = await loadChatGPTCredentials();
    this.refreshChatGPTStatus();
    await this.persist();
  }

  snapshot(): AppState {
    return {
      ...this.state,
      usage: this.state.usage.map(publicUsage),
      approvals: this.state.approvals.filter((item) => item.status === "pending"),
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async setGoal(goal: string): Promise<AppState> {
    this.state.workspace = setGoal(this.state.workspace, goal);
    this.addSystem("You", "workspace", `Goal updated: ${this.state.workspace.goal || "(cleared)"}`);
    await this.persist();
    return this.snapshot();
  }

  async addUserNote(text: string): Promise<AppState> {
    this.state.workspace = addNote(this.state.workspace, text, "You");
    await this.persist();
    return this.snapshot();
  }

  async sendUserMessage(agentId: string, text: string): Promise<AppState> {
    const agent = this.requireAgent(agentId);
    const prompt = text.trim();
    if (!prompt) throw new Error("Write a message first.");
    await this.assertReady(agent);
    this.collaborationHops = 0;
    this.pushMessage({
      kind: "user",
      fromId: "user",
      fromName: "You",
      toId: agent.id,
      toName: agent.name,
      text: prompt,
      demo: agent.provider === "demo",
    });
    const followUps = await this.deliver(agent, prompt, "user");
    await this.routeFollowUps(agent, followUps);
    await this.persist();
    return this.snapshot();
  }

  async saveAgentProfile(agentId: string, assignment: string, instructions: string): Promise<AppState> {
    const agent = this.requireAgent(agentId);
    const profile = cleanProfile(assignment, instructions);
    this.updateAgent(agent.id, profile);
    await this.persist();
    return this.snapshot();
  }

  async pasteManualReply(agentId: string, text: string): Promise<AppState> {
    const agent = this.requireAgent(agentId);
    if (agent.provider !== "manual") throw new Error("Only a manual inbox accepts a pasted reply.");
    const reply = text.trim();
    if (!reply) throw new Error("Paste the reply first.");
    const waiting = [...this.state.handoffs]
      .reverse()
      .find((item) => item.toId === agent.id && item.status === "waiting_for_reply");
    if (!waiting) this.collaborationHops = 0;
    const asker = waiting ? this.requireAgent(waiting.fromId) : null;
    this.pushMessage({
      kind: "manual",
      fromId: agent.id,
      fromName: agent.name,
      toId: asker?.id ?? "user",
      toName: asker?.name ?? "You",
      text: reply,
      handoffId: waiting?.id,
    });
    const pastedFollowUps = await this.applyDirectives(agent, reply);
    if (waiting && asker) {
      this.replaceHandoff(markHandoff(waiting, "delivered"));
      if (asker.provider !== "manual") {
        const kind = waiting.kind === "consult" ? "consult" : "handoff";
        const followUps = await this.deliver(
          asker,
          `${agent.name} replied to the ${kind} "${waiting.task}":\n\n${reply}`,
          "agent",
        );
        await this.routeFollowUps(asker, followUps);
      } else {
        await this.routeFollowUps(agent, pastedFollowUps);
      }
    } else {
      await this.routeFollowUps(agent, pastedFollowUps);
    }
    await this.persist();
    return this.snapshot();
  }

  async requestHandoff(input: {
    fromId: string;
    toId: string;
    task: string;
    initiatedBy: "user" | "agent";
  }): Promise<AppState> {
    const from = this.requireAgent(input.fromId);
    const to = this.requireAgent(input.toId);
    await this.assertReady(to);
    const handoff = buildHandoff({
      from,
      to,
      task: input.task,
      workspace: this.state.workspace,
      initiatedBy: input.initiatedBy,
    });
    this.state.handoffs.push(handoff);

    if (input.initiatedBy === "user") this.collaborationHops = 0;
    await this.deliverHandoff(handoff);
    await this.persist();
    return this.snapshot();
  }

  async decide(approvalId: string, decision: "approved" | "denied"): Promise<AppState> {
    const index = this.state.approvals.findIndex((item) => item.id === approvalId);
    if (index < 0) throw new Error("That approval is no longer waiting.");
    const updated = decideApproval(this.state.approvals[index], decision);
    this.state.approvals[index] = updated;

    if (updated.kind === "write_file") {
      if (decision === "denied") {
        this.addSystem(updated.agentName, "You", `File write denied: ${String(updated.payload.path)}`, updated.agentId);
      } else {
        assertApproved(updated);
        const filePath = String(updated.payload.path);
        const content = String(updated.payload.content ?? "");
        this.state.workspace = writeWorkspaceFile(
          this.state.workspace,
          filePath,
          content,
          updated.agentName,
        );
        await this.writeWorkspaceFileToDisk(filePath, content);
        this.pushMessage({
          kind: "system",
          fromId: "somesort",
          fromName: updated.agentName,
          toId: "somesort",
          toName: "workspace",
          text: `Wrote ${filePath} after approval.`,
          demo: this.state.agents.find((agent) => agent.id === updated.agentId)?.provider === "demo",
        });
      }
    } else if (updated.kind === "acp_permission") {
      const waiter = this.permissionWaiters.get(updated.id);
      waiter?.(decision);
      this.permissionWaiters.delete(updated.id);
    }

    await this.persist();
    return this.snapshot();
  }

  async consult(input: { fromId: string; toId: string; question: string }): Promise<AppState> {
    const from = this.requireAgent(input.fromId);
    const to = this.requireAgent(input.toId);
    const question = input.question.trim();
    if (!question) throw new Error("Write the question to consult on.");
    await this.assertReady(to);
    this.collaborationHops = 0;

    const record = buildHandoff({
      from,
      to,
      task: question,
      workspace: this.state.workspace,
      initiatedBy: "user",
      kind: "consult",
    });
    this.state.handoffs.push(record);
    const prompt = [
      `Consult from ${from.name}.`,
      `Question: ${question}`,
      "",
      compactWorkspace(record.workspaceSnapshot),
    ].join("\n");

    this.pushMessage({
      kind: "user",
      fromId: "user",
      fromName: "You",
      toId: from.id,
      toName: from.name,
      text: `Consult ${to.name}: ${question}`,
      demo: from.provider === "demo",
    });
    this.pushMessage({
      kind: "handoff",
      fromId: from.id,
      fromName: from.name,
      toId: to.id,
      toName: to.name,
      text: `Consult: ${question}\nShared workspace attached: ${workspaceTravelSummary(record.workspaceSnapshot)}.`,
      handoffId: record.id,
      demo: from.provider === "demo" || to.provider === "demo",
    });

    const before = this.state.messages.length;
    const followUps = await this.deliver(to, prompt, "agent", from);
    await this.routeFollowUps(to, followUps);
    if (to.provider === "manual") {
      this.replaceHandoff(markHandoff(record, "waiting_for_reply"));
      this.pushMessage({
        kind: "system",
        fromId: "somesort",
        fromName: "somesort",
        toId: to.id,
        toName: to.name,
        text: `Waiting for a pasted reply from ${to.name}. Copy the prepared message into ${to.name}, then paste the reply to continue this consult.`,
        handoffId: record.id,
      });
    } else {
      const reply = [...this.state.messages.slice(before)].reverse().find((message) => message.fromId === to.id);
      if (reply) {
        if (from.provider === "manual") {
          this.pushMessage({
            kind: "manual",
            fromId: "somesort",
            fromName: "somesort",
            toId: from.id,
            toName: from.name,
            text: manualOutboundText(from, `${to.name} answered the consult:\n\n${reply.text}`),
            handoffId: record.id,
          });
        }
      }
    }
    await this.persist();
    return this.snapshot();
  }

  async connectAgent(agentId: string): Promise<AppState> {
    const agent = this.requireAgent(agentId);
    if (agent.provider === "chatgpt") {
      throw new Error("Use Continue with ChatGPT to connect ChatGPT.");
    }
    if (agent.provider !== "acp") {
      throw new Error(`${agent.name} does not use a local connection.`);
    }
    await this.assertReady(agent);
    this.updateAgent(agent.id, { connection: "connecting", detail: `Connecting to ${agent.name}…` });
    this.emit();
    try {
      await this.ensureAcp(agent);
      this.updateAgent(agent.id, {
        connection: "connected",
        badge: "Connected",
        detail: `${agent.name} answered over ACP. It used its own sign-in.`,
      });
    } catch (error) {
      const message = friendlyAgentError(agent, error);
      this.updateAgent(agent.id, { connection: "error", badge: "Needs attention", detail: message });
      throw new Error(message);
    }
    await this.persist();
    return this.snapshot();
  }

  async openManualTarget(agentId: string, text: string, openExternal: (url: string) => Promise<void>): Promise<AppState> {
    const agent = this.requireAgent(agentId);
    if (agent.manualProduct !== "grok-bot") {
      throw new Error("Only the Grok Bot inbox has an official deep link. Claude chat stays copy and paste.");
    }
    const link = grokBotPromptLink(text || this.state.workspace.goal || " ");
    await openExternal(link);
    this.addSystem(
      "somesort",
      agent.name,
      "Opened Grok Bot with the message filled in. The official deep link does not send it. Send it in Grok Bot, then paste the reply back here.",
    );
    await this.persist();
    return this.snapshot();
  }

  async addAcpAgent(catalogId: string): Promise<AppState> {
    const entry = ACP_CATALOG.find((item) => item.id === catalogId);
    if (!entry) throw new Error("Unknown coding agent.");
    if (this.state.agents.some((agent) => agent.id === entry.id)) {
      return this.snapshot();
    }
    const profile = defaultProfile({ id: entry.id, name: entry.name, role: entry.role, provider: "acp" });
    this.state.agents.push({
      id: entry.id,
      name: entry.name,
      role: entry.role,
      assignment: profile.assignment,
      instructions: profile.instructions,
      provider: "acp",
      badge: "Not connected",
      connection: "disconnected",
      detail: entry.installHint,
      command: entry.command,
      args: entry.args,
    });
    this.state.usage.push({
      agentId: entry.id,
      messagesSent: 0,
      inputTokens: null,
      outputTokens: null,
      tokenSource: "unavailable",
      limitErrors: [],
      lastError: null,
    });
    this.addSystem("You", entry.name, `${entry.name} added. It will use its own sign-in when you send the first message.`);
    await this.persist();
    return this.snapshot();
  }

  async startChatGPTSignIn(openBrowser: (url: string) => Promise<void>): Promise<{ url: string }> {
    const listener = await startLoopbackListener();
    const pkce = createPkce();
    const state = randomToken();
    const nonce = randomToken();
    const registering = !this.chatgptClientId;
    const url = buildAuthorizeUrl({
      clientId: this.chatgptClientId || "dynamic_agent_client",
      redirectUri: listener.redirectUri,
      state,
      nonce,
      challenge: pkce.challenge,
      hostId: this.hostId,
      registering,
      idTokenHint: this.credentials?.id_token,
    });

    void this.finishChatGPTSignIn({
      listener,
      state,
      nonce,
      verifier: pkce.verifier,
      registering,
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "ChatGPT sign-in failed.";
      this.updateAgent("chatgpt", { connection: "error", detail: message });
      this.addSystem("somesort", "You", message);
      this.emit();
    });

    await openBrowser(url);
    this.updateAgent("chatgpt", { connection: "connecting", detail: "Finish sign-in in the browser." });
    this.emit();
    return { url };
  }

  catalog() {
    return catalogStatus();
  }

  private permissionWaiters = new Map<string, (decision: "approved" | "denied") => void>();

  private async finishChatGPTSignIn(input: {
    listener: Awaited<ReturnType<typeof startLoopbackListener>>;
    state: string;
    nonce: string;
    verifier: string;
    registering: boolean;
  }): Promise<void> {
    try {
      const callback = await input.listener.waitForCallback(input.state);
      const clientId = input.registering ? callback.clientId : this.chatgptClientId;
      if (!clientId || clientId === "dynamic_agent_client") {
        throw new Error("ChatGPT registration did not return a client id.");
      }
      if (!input.registering && callback.clientId && callback.clientId !== this.chatgptClientId) {
        throw new Error("ChatGPT returned a different client id than the saved registration.");
      }
      this.chatgptClientId = clientId;
      const token = await exchangeAuthorizationCode({
        clientId,
        code: callback.code,
        verifier: input.verifier,
        redirectUri: input.listener.redirectUri,
      });
      if (typeof token.id_token !== "string" || typeof token.access_token !== "string") {
        throw new Error("ChatGPT did not return the expected tokens.");
      }
      const identity = await validateIdToken({
        idToken: token.id_token,
        clientId,
        nonce: input.nonce,
      });
      const scopes = parseScopes(token.scope);
      const credentials: ChatGPTCredentials = {
        email: identity.email,
        issuer: "https://auth.openai.com",
        subject: identity.subject,
        client_id: clientId,
        ext_agent_host_id: this.hostId,
        id_token: token.id_token,
        access_token: token.access_token,
        refresh_token: typeof token.refresh_token === "string" ? token.refresh_token : undefined,
        token_type: typeof token.token_type === "string" ? token.token_type : "Bearer",
        expires_in: typeof token.expires_in === "number" ? token.expires_in : 3600,
        scopes,
        saved_at: new Date().toISOString(),
      };
      await saveChatGPTCredentials(credentials);
      this.credentials = credentials;
      this.refreshChatGPTStatus();
      try {
        const models = await listChatGPTModels(credentials.access_token);
        if (models[0]) this.chatgptModel = models[0].slug;
      } catch {
        // Model listing is optional. A later message can still name a model.
      }
      await this.persist();
    } finally {
      input.listener.close();
    }
  }

  private async deliver(
    agent: Agent,
    prompt: string,
    from: "user" | "agent",
    replyTo?: Agent,
  ): Promise<Array<{ toAgentId: string; task: string }>> {
    if (this.busy.has(agent.id)) throw new Error(`${agent.name} is still working.`);
    this.busy.add(agent.id);
    this.bumpUsage(agent.id, (usage) => recordMessageSent(usage));
    try {
      if (agent.provider === "manual") {
        const outbound = manualOutboundText(agent, this.manualPrompt(prompt));
        this.pushMessage({
          kind: "manual",
          fromId: "somesort",
          fromName: "somesort",
          toId: agent.id,
          toName: agent.name,
          text: outbound,
        });
        return [];
      }

      const reply = await this.invoke(agent, prompt);
      if (reply.limitError) {
        this.bumpUsage(agent.id, (usage) => recordLimitError(usage, reply.limitError!));
        this.pushMessage({
          kind: "system",
          fromId: agent.id,
          fromName: agent.name,
          toId: "user",
          toName: "You",
          text: `Plan or rate limit: ${reply.limitError.message}`,
        });
      }
      if (reply.usage) {
        this.bumpUsage(agent.id, (usage) => recordProviderTokens(usage, reply.usage));
      }
      let followUps: Array<{ toAgentId: string; task: string }> = [];
      if (reply.text) {
        const parsed = parseDirectives(reply.text);
        this.pushMessage({
          kind: "agent",
          fromId: agent.id,
          fromName: agent.name,
          toId: replyTo?.id ?? "user",
          toName: replyTo?.name ?? "You",
          text: parsed.visibleText || reply.text,
          demo: agent.provider === "demo",
        });
        followUps = await this.applyParsed(agent, parsed.directives);
      }
      this.updateAgent(agent.id, {
        connection: agent.provider === "demo" ? "demo" : "connected",
      });
      return followUps;
    } catch (error) {
      const message = friendlyAgentError(agent, error);
      this.bumpUsage(agent.id, (usage) => recordProviderError(usage, message));
      this.updateAgent(agent.id, { connection: "error", badge: agent.provider === "demo" ? "DEMO" : "Needs attention", detail: message });
      this.pushMessage({
        kind: "system",
        fromId: agent.id,
        fromName: agent.name,
        toId: "user",
        toName: "You",
        text: message,
      });
      return [];
    } finally {
      this.busy.delete(agent.id);
    }
  }

  private async invoke(agent: Agent, prompt: string): Promise<ProviderReply> {
    const fullPrompt = this.withContext(agent, prompt);
    if (agent.provider === "demo") {
      return demoReply(agent, prompt, this.state.workspace);
    }
    if (agent.provider === "chatgpt") {
      if (!this.credentials) {
        throw new Error("ChatGPT is not signed in. Choose Continue with ChatGPT, finish the OpenAI sign-in, then send the message again.");
      }
      this.credentials = await ensureFreshCredentials(this.credentials);
      await saveChatGPTCredentials(this.credentials);
      if (!this.chatgptModel) {
        const models = await listChatGPTModels(this.credentials.access_token);
        if (!models[0]) throw new Error("ChatGPT did not return a model for this account.");
        this.chatgptModel = models[0].slug;
      }
      const history = this.state.messages
        .filter((message) => message.fromId === agent.id || message.toId === agent.id)
        .filter((message) => message.kind === "user" || message.kind === "agent" || message.kind === "handoff")
        .slice(-12)
        .map((message) => ({
          role: message.fromId === agent.id ? ("assistant" as const) : ("user" as const),
          content: message.text,
        }));
      // Drop the current raw turn only when history already ends with it. A manual
      // consult reply is stored as kind "manual" and is not in this history.
      const current = history.at(-1);
      if (current?.content === prompt) history.pop();
      history.push({ role: "user", content: fullPrompt });
      return streamChatGPTResponse({
        credentials: this.credentials,
        model: this.chatgptModel,
        instructions: [
          agentBriefing(agent, this.state.agents),
          directiveInstructions(this.state.agents.map((item) => item.id)),
        ].join("\n\n"),
        history,
      });
    }
    if (agent.provider === "acp") {
      const client = await this.ensureAcp(agent);
      return client.prompt(fullPrompt);
    }
    throw new Error(`${agent.name} cannot be invoked directly.`);
  }

  private async ensureAcp(agent: Agent): Promise<AcpClient> {
    const existing = this.acp.get(agent.id);
    if (existing) return existing;
    if (!agent.command) throw new Error(`${agent.name} has no ACP command.`);
    const client = new AcpClient({
      command: agent.command,
      args: agent.args ?? [],
      cwd: workspaceDir(),
      onPermission: (request) => this.waitForAcpPermission(agent, request.toolCall),
    });
    const started = await client.start();
    if (started.authMethods.length > 0) {
      // Prefer a cached or agent-owned method. The agent performs its own sign-in.
      const preferred =
        started.authMethods.find((method) => /cached|token|chatgpt|google|login/i.test(method.id)) ||
        started.authMethods[0];
      try {
        await client.authenticate(preferred.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Sign-in required.";
        throw new Error(
          `${agent.name} needs its own sign-in. ${message} Start the agent once in a terminal if it asks you to log in.`,
        );
      }
    }
    await client.ensureSession();
    this.acp.set(agent.id, client);
    this.updateAgent(agent.id, { connection: "connected", detail: `${agent.name} is connected over ACP.` });
    return client;
  }

  private waitForAcpPermission(agent: Agent, toolCall: Record<string, unknown>): Promise<"approved" | "denied"> {
    const title = typeof toolCall.title === "string" ? toolCall.title : "a tool with side effects";
    const approval = createApproval({
      kind: "acp_permission",
      agentId: agent.id,
      agentName: agent.name,
      title: `${agent.name} wants to ${title}`,
      detail: JSON.stringify(toolCall, null, 2),
      payload: { toolCall },
    });
    this.state.approvals.push(approval);
    this.pushMessage({
      kind: "approval",
      fromId: agent.id,
      fromName: agent.name,
      toId: "user",
      toName: "You",
          text: `Approval needed: ${approval.title}`,
          demo: agent.provider === "demo",
        });
    this.emit();
    return new Promise((resolve) => {
      this.permissionWaiters.set(approval.id, resolve);
    });
  }

  private async applyDirectives(
    agent: Agent,
    text: string,
  ): Promise<Array<{ toAgentId: string; task: string }>> {
    const parsed = parseDirectives(text);
    return this.applyParsed(agent, parsed.directives);
  }

  private async applyParsed(
    agent: Agent,
    directives: ReturnType<typeof parseDirectives>["directives"],
  ): Promise<Array<{ toAgentId: string; task: string }>> {
    const followUps: Array<{ toAgentId: string; task: string }> = [];
    for (const directive of directives) {
      if (directive.type === "workspace_note") {
        this.state.workspace = addNote(this.state.workspace, directive.text, agent.name);
      } else if (directive.type === "workspace_decision") {
        this.state.workspace = addDecision(this.state.workspace, directive.text, agent.name);
      } else if (directive.type === "write_file") {
        const approval = createApproval({
          kind: "write_file",
          agentId: agent.id,
          agentName: agent.name,
          title: `${agent.name} wants to write ${directive.path}`,
          detail: directive.content.slice(0, 500),
          payload: { path: directive.path, content: directive.content },
        });
        this.state.approvals.push(approval);
        this.pushMessage({
          kind: "approval",
          fromId: agent.id,
          fromName: agent.name,
          toId: "user",
          toName: "You",
          text: `Approval needed before writing ${directive.path}.`,
          demo: agent.provider === "demo",
        });
      } else if (directive.type === "handoff") {
        followUps.push({ toAgentId: directive.toAgentId, task: directive.task });
      }
    }
    return followUps;
  }

  private async routeFollowUps(
    from: Agent,
    followUps: Array<{ toAgentId: string; task: string }>,
  ): Promise<void> {
    for (const followUp of followUps) {
      if (this.collaborationHops >= COLLABORATION_HOP_LIMIT) {
        this.addSystem(
          "somesort",
          "You",
          `Collaboration stopped after ${COLLABORATION_HOP_LIMIT} agent-to-agent turns.`,
        );
        return;
      }
      const to = this.state.agents.find((agent) => agent.id === followUp.toAgentId);
      if (!to || to.id === from.id) {
        this.addSystem(from.name, "You", `${from.name} addressed an agent that is not available.`);
        continue;
      }
      this.collaborationHops += 1;
      const handoff = buildHandoff({
        from,
        to,
        task: followUp.task,
        workspace: this.state.workspace,
        initiatedBy: "agent",
      });
      this.state.handoffs.push(handoff);
      await this.deliverHandoff(handoff);
    }
  }

  private async deliverHandoff(handoff: HandoffRecord): Promise<void> {
    const from = this.requireAgent(handoff.fromId);
    const to = this.requireAgent(handoff.toId);
    const prompt = handoffPrompt(handoff, from.name);
    try {
      await this.assertReady(to);
    } catch (error) {
      const message = error instanceof Error ? error.message : `${to.name} is not ready.`;
      this.replaceHandoff(markHandoff(handoff, "failed"));
      this.pushMessage({
        kind: "handoff",
        fromId: from.id,
        fromName: from.name,
        toId: to.id,
        toName: to.name,
        text: `Handoff: ${handoff.task}\nShared workspace attached: ${workspaceTravelSummary(handoff.workspaceSnapshot)}.`,
        handoffId: handoff.id,
        demo: from.provider === "demo" || to.provider === "demo",
      });
      this.addSystem(to.name, "You", message);
      return;
    }
    this.pushMessage({
      kind: "handoff",
      fromId: from.id,
      fromName: from.name,
      toId: to.id,
      toName: to.name,
      text: `Handoff: ${handoff.task}\nShared workspace attached: ${workspaceTravelSummary(handoff.workspaceSnapshot)}.`,
      handoffId: handoff.id,
      demo: from.provider === "demo" || to.provider === "demo",
    });
    const followUps = await this.deliver(to, prompt, "agent");
    this.replaceHandoff(markHandoff(handoff, to.provider === "manual" ? "waiting_for_reply" : "delivered"));
    if (to.provider !== "manual") await this.routeFollowUps(to, followUps);
    if (to.provider === "manual") {
      this.pushMessage({
        kind: "system",
        fromId: "somesort",
        fromName: "somesort",
        toId: to.id,
        toName: to.name,
        text: `Waiting for a pasted reply from ${to.name}. Copy the prepared message into ${to.name}, then paste the reply to continue this handoff.`,
        handoffId: handoff.id,
      });
    }
  }

  private manualPrompt(prompt: string): string {
    if (prompt.includes("Goal:")) return prompt;
    return [prompt, "", compactWorkspace(this.state.workspace)].join("\n");
  }

  private withContext(agent: Agent, prompt: string): string {
    return [
      prompt,
      "",
      agentBriefing(agent, this.state.agents),
      "",
      directiveInstructions(this.state.agents.map((item) => item.id)),
      "",
      renderWorkspaceContext(this.state.workspace),
    ].join("\n");
  }

  private async writeWorkspaceFileToDisk(filePath: string, content: string): Promise<void> {
    const full = path.join(workspaceDir(), filePath);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, "utf8");
  }

  private refreshChatGPTStatus(): void {
    const connected = Boolean(this.credentials?.access_token);
    const planSharing = connected && planSharingEnabled(this.credentials?.scopes ?? []);
    this.state.chatgpt = {
      connected,
      planSharing,
      accountLabel: connected ? "ChatGPT account connected" : null,
    };
    this.updateAgent("chatgpt", {
      connection: connected && planSharing ? "connected" : connected ? "error" : "disconnected",
      badge: planSharing ? "ChatGPT plan" : connected ? "Plan not granted" : "Not signed in",
      detail: connected
        ? planSharing
          ? "Using your ChatGPT plan through the official Responses API."
          : "Signed in, but ChatGPT plan usage was not granted."
        : "Sign in with ChatGPT to use your plan through the official Responses API.",
    });
  }

  private async assertReady(agent: Agent): Promise<void> {
    if (agent.provider === "chatgpt" && !this.credentials) {
      throw new Error("ChatGPT is not signed in. Choose Continue with ChatGPT, finish the OpenAI sign-in, then send the message again.");
    }
    if (agent.provider === "chatgpt" && this.credentials && !planSharingEnabled(this.credentials.scopes)) {
      throw new Error("ChatGPT is signed in, but plan usage was not granted. Sign in again and approve plan sharing.");
    }
    if (agent.provider === "acp" && agent.command && !(await commandExists(agent.command))) {
      throw new Error(
        `${agent.name} is disconnected because \`${agent.command}\` was not found. Install it, then connect ${agent.name}. ${agent.detail}`,
      );
    }
  }

  private requireAgent(id: string): Agent {
    const agent = this.state.agents.find((item) => item.id === id);
    if (!agent) throw new Error("That agent is not in the sidebar.");
    return agent;
  }

  private updateAgent(id: string, patch: Partial<Agent>): void {
    this.state.agents = this.state.agents.map((agent) => (agent.id === id ? { ...agent, ...patch } : agent));
  }

  private bumpUsage(agentId: string, update: (usage: AppState["usage"][number]) => AppState["usage"][number]): void {
    this.state.usage = this.state.usage.map((usage) => (usage.agentId === agentId ? update(usage) : usage));
  }

  private replaceHandoff(handoff: HandoffRecord): void {
    this.state.handoffs = this.state.handoffs.map((item) => (item.id === handoff.id ? handoff : item));
  }

  private pushMessage(input: Omit<ChatMessage, "id" | "at">): void {
    this.state.messages.push({ ...input, id: newId("msg"), at: nowIso() });
  }

  private addSystem(fromName: string, toName: string, text: string, agentId?: string): void {
    const agent = agentId ? this.state.agents.find((item) => item.id === agentId) : undefined;
    this.pushMessage({
      kind: "system",
      fromId: "somesort",
      fromName,
      toId: "somesort",
      toName,
      text,
      demo: agent?.provider === "demo",
    });
  }

  private async persist(): Promise<void> {
    await saveState(this.state, this.hostId, this.chatgptClientId);
    this.emit();
  }

  private emit(): void {
    const snap = this.snapshot();
    for (const listener of this.listeners) listener(snap);
  }
}

function friendlyAgentError(agent: Agent, error: unknown): string {
  const raw = error instanceof Error ? error.message : "The agent failed.";
  if (/ENOENT|not found|was not found/i.test(raw)) {
    return `${agent.name} could not start. ${agent.detail || raw}`;
  }
  if (/auth|sign[- ]?in|login|unauthorized/i.test(raw)) {
    return `${agent.name} needs its own sign-in. ${raw}`;
  }
  return raw;
}
