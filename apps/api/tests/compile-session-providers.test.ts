import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { engineeringActivity } from "./fixtures/activity";

const appWith = (env: NodeJS.ProcessEnv = {}) =>
  createApp({ config: loadConfig({ NODE_ENV: "test", ...env }) });

describe("provider registration (PRD §22.3)", () => {
  it("registers the standalone paths and no disabled integration by default", async () => {
    const response = await request(appWith()).get("/health").expect(200);

    expect(response.body.providers).toEqual(["recent_activity"]);
    expect(response.body.pageProviders).toEqual(["github", "slack"]);
    expect(response.body.externalProviders).toEqual([]);
    expect(response.body.optionalProviders).toEqual({
      githubApi: false,
      hexclave: false,
      slackSearch: false,
      staticKnowledge: false,
      crustdata: false
    });
  });

  it("registers CrustData only when its flag is on", async () => {
    const response = await request(appWith({ ENABLE_CRUSTDATA: "true" }))
      .get("/health")
      .expect(200);

    expect(response.body.externalProviders).toEqual(["public_web"]);
  });

  it("registers static company knowledge only when its flag is on", async () => {
    const response = await request(appWith({ ENABLE_STATIC_KNOWLEDGE: "true" }))
      .get("/health")
      .expect(200);

    expect(response.body.externalProviders).toEqual(["company_data"]);
  });
});

describe("compile session with page providers", () => {
  it("compiles from the standalone paths with no warnings", async () => {
    const response = await request(appWith())
      .post("/v1/compile-session")
      .send({
        sessionId: "provider-session",
        destination: "claude",
        activity: engineeringActivity
      })
      .expect(200);

    expect(response.body.state).toBe("prompt_ready");
    expect(response.body.warnings).toEqual([]);
    // The GitHub and Slack providers return the same observed pages as recent
    // activity, so the deduplicated context is still one item per page.
    expect(response.body.context).toHaveLength(3);
    expect(response.body.context[0].activityId).toBe("pr-a");
  });

  it("keeps every excerpt inside the per-item budget", async () => {
    const response = await request(appWith())
      .post("/v1/compile-session")
      .send({
        sessionId: "budget-session",
        destination: "claude",
        activity: engineeringActivity.map((event) => ({
          ...event,
          extractedText: `${event.extractedText} ${"Filler sentence with no requirement. ".repeat(300)}`
        }))
      })
      .expect(200);

    const total = response.body.context.reduce(
      (sum: number, item: { excerpt: string }) => sum + item.excerpt.length,
      0
    );
    expect(total).toBeLessThanOrEqual(24_000);
    // Selected text survives compression intact.
    expect(response.body.compiledPrompt.promptText).toContain("seven days");
  });

  it("warns without failing when GitHub enrichment is on but unconfigured", async () => {
    const response = await request(appWith({ ENABLE_GITHUB_API: "true" }))
      .post("/v1/compile-session")
      .send({
        sessionId: "github-flag-session",
        destination: "claude",
        activity: engineeringActivity
      })
      .expect(200);

    expect(response.body.state).toBe("prompt_ready");
    expect(response.body.warnings.join(" ")).toMatch(/GITHUB_TOKEN/);
    expect(response.body.context).toHaveLength(3);
  });
});
