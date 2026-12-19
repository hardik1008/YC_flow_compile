import type {
  ActivityEvent,
  CompileSessionRequest,
  PredictedTask,
  RetrievalRequest
} from "@compile/shared";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config";
import { CrustDataProvider } from "../src/retrieval/crustdata-provider";
import { GitHubProvider, parseGitHubRef } from "../src/retrieval/github-provider";
import { SlackProvider } from "../src/retrieval/slack-provider";
import { StaticKnowledgeProvider } from "../src/retrieval/static-knowledge-provider";
import { engineeringActivity } from "./fixtures/activity";

const config = (env: NodeJS.ProcessEnv = {}) =>
  loadConfig({ NODE_ENV: "test", ...env });

const prediction: PredictedTask = {
  task: "Review the pull request against the retention decision",
  likelyGoal: "Find evidence-backed risks",
  desiredOutput: "analysis",
  currentArtifactActivityId: "pr-a",
  entities: [{ name: "transcript", type: "topic" }],
  informationNeeds: [],
  relevantActivityIds: ["slack-privacy", "issue-1", "pr-a"],
  irrelevantActivityIds: [],
  retrievalRequests: [],
  confidence: 0.9,
  confidenceExplanation: "Three related sources",
  abstain: false
};

const session: CompileSessionRequest = {
  sessionId: "provider-test",
  destination: "other",
  activity: engineeringActivity
};

const gitHubRequest: RetrievalRequest = {
  source: "github",
  query: "transcript retention pull request",
  reason: "The visible pull request",
  required: true
};

const slackRequest: RetrievalRequest = {
  source: "slack",
  query: "transcript retention decision",
  reason: "The visible discussion",
  required: true
};

const jsonResponse = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as Response;

describe("GitHubProvider", () => {
  it("serves visible GitHub page text without any API call", async () => {
    const fetchImpl = vi.fn();
    const provider = new GitHubProvider(config(), fetchImpl as unknown as typeof fetch);

    const result = await provider.retrieve(gitHubRequest, session, prediction);

    expect(fetchImpl).not.toHaveBeenCalled();
    const items = Array.isArray(result) ? result : result.items;
    expect(items.map((item) => item.activityId)).toEqual(["issue-1", "pr-a"]);
    expect(items.find((item) => item.activityId === "pr-a")?.excerpt).toContain(
      "transcript_records"
    );
  });

  it("parses issue and pull-request URLs", () => {
    expect(parseGitHubRef("https://github.com/demo/app/pull/4")).toMatchObject({
      owner: "demo",
      repo: "app",
      number: 4,
      isPull: true
    });
    expect(parseGitHubRef("https://github.com/demo/app/issues/1")).toMatchObject({
      number: 1,
      isPull: false
    });
    expect(parseGitHubRef("https://github.com/")).toBeUndefined();
  });

  it("enriches through the REST API when the flag and token are set", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/pulls/4/files")) {
        return jsonResponse([
          { filename: "migrations/0004_transcript_records.sql", patch: "+ raw_body text" }
        ]);
      }
      return jsonResponse({
        title: "Persist transcript records for analytics",
        body: "Adds a transcript_records table with a raw transcript body column. No deletion job is included.",
        state: "open",
        user: { login: "octocat" },
        labels: [{ name: "analytics" }]
      });
    });
    const provider = new GitHubProvider(
      config({ ENABLE_GITHUB_API: "true", GITHUB_TOKEN: "token" }),
      fetchImpl as unknown as typeof fetch
    );

    const result = await provider.retrieve(gitHubRequest, session, prediction);
    const items = Array.isArray(result) ? result : result.items;
    const pull = items.find((item) => item.activityId === "pr-a");

    expect(pull?.author).toBe("octocat");
    expect(pull?.excerpt).toContain("0004_transcript_records.sql");
    expect(pull?.metadata.githubChangedFiles).toEqual([
      "migrations/0004_transcript_records.sql"
    ]);
  });

  it("falls back to visible text and warns when the API fails", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, false, 503));
    const provider = new GitHubProvider(
      config({ ENABLE_GITHUB_API: "true", GITHUB_TOKEN: "token" }),
      fetchImpl as unknown as typeof fetch
    );

    const result = await provider.retrieve(gitHubRequest, session, prediction);
    const { items, warnings } = Array.isArray(result)
      ? { items: result, warnings: [] as string[] }
      : { items: result.items, warnings: result.warnings ?? [] };

    expect(items).toHaveLength(2);
    expect(items.find((item) => item.activityId === "pr-a")?.excerpt).toContain(
      "transcript_records"
    );
    expect(warnings.join(" ")).toMatch(/GitHub API enrichment failed/);
  });

  it("warns instead of throwing when the API flag is set without a token", async () => {
    const provider = new GitHubProvider(config({ ENABLE_GITHUB_API: "true" }));

    const result = await provider.retrieve(gitHubRequest, session, prediction);
    const warnings = Array.isArray(result) ? [] : (result.warnings ?? []);

    expect(warnings.join(" ")).toMatch(/GITHUB_TOKEN is not configured/);
  });
});

describe("SlackProvider", () => {
  it("puts selected text ahead of visible messages", async () => {
    const withVisibleOnly: ActivityEvent = {
      ...engineeringActivity[0]!,
      id: "slack-visible",
      timestamp: 5
    };
    delete (withVisibleOnly as { selectedText?: string }).selectedText;

    const provider = new SlackProvider(config());
    const result = await provider.retrieve(
      slackRequest,
      { ...session, activity: [withVisibleOnly, engineeringActivity[0]!] },
      prediction
    );
    const items = Array.isArray(result) ? result : result.items;

    expect(items[0]?.activityId).toBe("slack-privacy");
    expect(items[0]?.excerpt).toContain("seven days");
    expect(items[0]?.reasonSelected).toBe("Explicitly selected by the user");
  });

  it("never claims a workspace search happened when the stub flag is on", async () => {
    const provider = new SlackProvider(config({ ENABLE_SLACK_SEARCH: "true" }));

    const result = await provider.retrieve(slackRequest, session, prediction);
    const warnings = Array.isArray(result) ? [] : (result.warnings ?? []);

    expect(warnings.join(" ")).toMatch(/workspace search is not implemented/i);
    const items = Array.isArray(result) ? result : result.items;
    expect(items).toHaveLength(1);
  });
});

describe("StaticKnowledgeProvider", () => {
  const knowledgeRequest: RetrievalRequest = {
    source: "company_data",
    query: "transcript retention analytics decisions",
    reason: "Internal reference",
    required: false
  };

  it("is disabled unless its flag is set", () => {
    expect(new StaticKnowledgeProvider(config()).isEnabled()).toBe(false);
    expect(
      new StaticKnowledgeProvider(
        config({ ENABLE_STATIC_KNOWLEDGE: "true" })
      ).isEnabled()
    ).toBe(true);
  });

  it("reads the demo fixtures when enabled", async () => {
    const provider = new StaticKnowledgeProvider(
      config({
        ENABLE_STATIC_KNOWLEDGE: "true",
        STATIC_KNOWLEDGE_DIR: new URL("../../../demo/data", import.meta.url).pathname
      })
    );

    const result = await provider.retrieve(knowledgeRequest, session, prediction);
    const items = Array.isArray(result) ? result : result.items;

    expect(items.length).toBeGreaterThan(0);
    expect(items[0]?.sourceType).toBe("company_profile");
    expect(items.length).toBeLessThanOrEqual(4);
  });

  it("warns rather than throwing when the fixture directory is missing", async () => {
    const provider = new StaticKnowledgeProvider(
      config({
        ENABLE_STATIC_KNOWLEDGE: "true",
        STATIC_KNOWLEDGE_DIR: "/nonexistent/knowledge"
      })
    );

    const result = await provider.retrieve(knowledgeRequest, session, prediction);
    const warnings = Array.isArray(result) ? [] : (result.warnings ?? []);

    expect(warnings.join(" ")).toMatch(/unavailable/i);
  });
});

describe("CrustDataProvider", () => {
  const webRequest: RetrievalRequest = {
    source: "public_web",
    query: "company profile",
    reason: "External company context",
    required: false
  };
  const companySession: CompileSessionRequest = {
    sessionId: "crust",
    destination: "other",
    activity: [
      {
        ...engineeringActivity[2]!,
        id: "site",
        application: "web",
        pageType: "web_page",
        url: "https://meridian-analytics.example.com/platform",
        normalizedUrl: "https://meridian-analytics.example.com/platform"
      }
    ]
  };
  const companyPrediction: PredictedTask = {
    ...prediction,
    currentArtifactActivityId: "site",
    relevantActivityIds: ["site"]
  };

  it("is registered only behind its flag", () => {
    expect(new CrustDataProvider(config()).isEnabled()).toBe(false);
    expect(
      new CrustDataProvider(config({ ENABLE_CRUSTDATA: "true" })).isEnabled()
    ).toBe(true);
  });

  it("returns an external company profile when enrichment succeeds", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        companies: [
          {
            company_name: "Meridian Analytics",
            domain: "meridian-analytics.example.com",
            headcount: 240
          }
        ]
      })
    );
    const provider = new CrustDataProvider(
      config({ ENABLE_CRUSTDATA: "true", CRUSTDATA_API_KEY: "key" }),
      fetchImpl as unknown as typeof fetch
    );

    const result = await provider.retrieve(
      webRequest,
      companySession,
      companyPrediction
    );
    const items = Array.isArray(result) ? result : result.items;

    expect(items[0]?.sourceName).toBe("CrustData");
    expect(items[0]?.excerpt).toContain("Meridian Analytics");
  });

  it("compiles without external claims when enrichment fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });
    const provider = new CrustDataProvider(
      config({ ENABLE_CRUSTDATA: "true", CRUSTDATA_API_KEY: "key" }),
      fetchImpl as unknown as typeof fetch
    );

    const result = await provider.retrieve(
      webRequest,
      companySession,
      companyPrediction
    );
    const { items, warnings } = Array.isArray(result)
      ? { items: result, warnings: [] as string[] }
      : { items: result.items, warnings: result.warnings ?? [] };

    expect(items).toEqual([]);
    expect(warnings.join(" ")).toMatch(/enrichment failed/i);
  });

  it("skips enrichment when no company domain was observed", async () => {
    const provider = new CrustDataProvider(
      config({ ENABLE_CRUSTDATA: "true", CRUSTDATA_API_KEY: "key" })
    );

    const result = await provider.retrieve(webRequest, session, prediction);
    const warnings = Array.isArray(result) ? [] : (result.warnings ?? []);

    expect(warnings.join(" ")).toMatch(/no company domain/i);
  });
});
