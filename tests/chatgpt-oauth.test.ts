import { describe, expect, it } from "vitest";
import { buildAuthorizeUrl, createPkce, planSharingEnabled } from "../src/providers/chatgpt-oauth.js";

describe("ChatGPT sign-in request", () => {
  it("uses the official open-source authorization parameters", () => {
    const pkce = createPkce();
    const url = new URL(
      buildAuthorizeUrl({
        clientId: "dynamic_agent_client",
        redirectUri: "http://127.0.0.1:1455/auth/callback",
        state: "state-1",
        nonce: "nonce-1",
        challenge: pkce.challenge,
        hostId: "urn:uuid:00000000-0000-4000-8000-000000000000",
        registering: true,
      }),
    );
    expect(url.origin + url.pathname).toBe("https://auth.openai.com/api/accounts/authorize");
    expect(url.searchParams.get("client_id")).toBe("dynamic_agent_client");
    expect(url.searchParams.get("agent_name_hint")).toBe("somesort");
    expect(url.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:1455/auth/callback");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("resource")).toBe("https://api.openai.com/v1");
    expect(url.searchParams.get("scope")).toContain("chatgpt.tokens.use.direct");
    expect(url.searchParams.get("ext_agent_host_id")).toMatch(/^urn:uuid:/);
    expect(pkce.challenge).not.toContain("+");
  });

  it("treats plan usage as enabled only when the scope was granted", () => {
    expect(planSharingEnabled(["openid", "profile"])).toBe(false);
    expect(planSharingEnabled(["openid", "chatgpt.tokens.use.direct"])).toBe(true);
  });
});
