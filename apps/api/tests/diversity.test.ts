import {
  CONTEXT_BUDGET,
  type CompileSessionRequest,
  type ContextItem,
  type PredictedTask,
  type RetrievalRequest
} from "@compile/shared";
import { describe, expect, it } from "vitest";
import { compressText } from "../src/retrieval/compression";
import { applyDiversity, enforceContextBudget } from "../src/retrieval/diversity";
import { RetrievalOrchestrator } from "../src/retrieval/orchestrator";
import type { ContextProvider, ProviderResult } from "../src/retrieval/provider";
import { RecentActivityProvider } from "../src/retrieval/recent-activity-provider";
import { engineeringActivity } from "./fixtures/activity";

const item = (overrides: Partial<ContextItem> & Pick<ContextItem, "id">): ContextItem => ({
  sourceType: "web_page",
  sourceName: "Web page",
  title: overrides.id,
  excerpt: `Excerpt for ${overrides.id}`,
  relevanceScore: 0.7,
  authorityScore: 0.6,
  recencyScore: 0.6,
  reasonSelected: "Related to the predicted task",
  metadata: {},
  ...overrides
});

const ranked = (items: ContextItem[], providerId = "recent_activity") =>
  items.map((entry, index) => ({
    item: entry,
    providerId,
    score: 1 - index * 0.01
  }));

describe("PRD §19.5 diversity constraints", () => {
  it("keeps at most three excerpts from one page", () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      item({
        id: `excerpt-${index}`,
        url: "https://example.com/long-doc",
        excerpt: `Distinct passage number ${index} covering separate material entirely.`
      })
    );

    const result = applyDiversity(ranked(items), { maxItems: 8 });

    expect(result).toHaveLength(3);
  });

  it("keeps at most four items from one provider", () => {
    const items = Array.from({ length: 6 }, (_, index) =>
      item({
        id: `provider-item-${index}`,
        url: `https://example.com/page-${index}`,
        excerpt: `Passage ${index} about a completely separate subject area.`
      })
    );

    const result = applyDiversity(ranked(items), { maxItems: 8 });

    expect(result).toHaveLength(4);
  });

  it("drops near-duplicate excerpts", () => {
    const text =
      "Raw transcript data may exist for debugging for no more than seven days before deletion.";
    const result = applyDiversity(
      ranked([
        item({ id: "a", url: "https://example.com/a", excerpt: text }),
        item({ id: "b", url: "https://example.com/b", excerpt: text })
      ]),
      { maxItems: 8 }
    );

    expect(result).toHaveLength(1);
  });

  it("reaches for a second source type when one is available", () => {
    const sameType = Array.from({ length: 3 }, (_, index) =>
      item({
        id: `web-${index}`,
        url: `https://example.com/${index}`,
        excerpt: `Independent web passage ${index} on its own subject.`
      })
    );
    const other = item({
      id: "slack-1",
      sourceType: "slack_message",
      url: "https://slack.example.com/thread",
      excerpt: "A short decision recorded in the discussion thread.",
      relevanceScore: 0.2
    });

    const result = applyDiversity(ranked([...sameType, other]), { maxItems: 2 });

    expect(new Set(result.map((entry) => entry.sourceType)).size).toBe(2);
  });

  it("never drops the current artifact or selected text", () => {
    const filler = Array.from({ length: 6 }, (_, index) =>
      item({
        id: `filler-${index}`,
        url: `https://example.com/${index}`,
        excerpt: `Filler passage ${index} about an unrelated subject.`
      })
    );
    const current = item({
      id: "current",
      activityId: "pr-a",
      url: "https://github.com/demo/app/pull/4",
      excerpt: "The current artifact under review.",
      reasonSelected: "Current artifact for the predicted task",
      relevanceScore: 0.1,
      authorityScore: 0.1,
      recencyScore: 0.1
    });
    const selected = item({
      id: "selected",
      url: "https://slack.example.com/thread",
      sourceType: "slack_message",
      excerpt: "The exact sentence the user highlighted.",
      reasonSelected: "Explicitly selected by the user",
      relevanceScore: 0.1,
      authorityScore: 0.1,
      recencyScore: 0.1
    });

    const result = applyDiversity(
      [...ranked(filler), ...ranked([current, selected])].map((entry, index) => ({
        ...entry,
        score: 1 - index * 0.05
      })),
      { maxItems: 3, currentArtifactId: "pr-a" }
    );

    expect(result.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(["current", "selected"])
    );
  });
});

describe("PRD §19.6 context budget and §19.7 compression", () => {
  it("preserves numbers, dates, and requirements when compressing", () => {
    const text = [
      "This page collects assorted notes from the team.",
      "Navigation, footer links, and newsletter signup follow below.",
      "Raw transcript data must be deleted after no more than seven days.",
      "The migration target moved to August 15, 2026.",
      "Assorted unrelated commentary continues for a while afterwards.",
      "More filler text that carries no requirement and no number at all."
    ].join(" ");

    const compressed = compressText(text, 160);

    expect(compressed.length).toBeLessThanOrEqual(160);
    expect(compressed).toContain("seven days");
    expect(compressed).toContain("August 15, 2026");
  });

  it("returns short text untouched", () => {
    expect(compressText("Short and complete.", 500)).toBe("Short and complete.");
  });

  it("keeps the whole context set inside the total character budget", () => {
    const long = (id: string) =>
      item({
        id,
        url: `https://example.com/${id}`,
        excerpt: `Passage for ${id}. `.repeat(600)
      });

    const result = enforceContextBudget(
      [long("a"), long("b"), long("c"), long("d"), long("e"), long("f"), long("g"), long("h")],
      "pr-a"
    );

    const total = result.reduce((sum, entry) => sum + entry.excerpt.length, 0);
    expect(total).toBeLessThanOrEqual(CONTEXT_BUDGET.totalCharacters);
    expect(result.every((entry) => entry.excerpt.length > 0)).toBe(true);
  });
});

describe("RetrievalOrchestrator", () => {
  const prediction: PredictedTask = {
    task: "Review the pull request",
    likelyGoal: "Find evidence-backed risks",
    desiredOutput: "analysis",
    currentArtifactActivityId: "pr-a",
    entities: [],
    informationNeeds: [],
    relevantActivityIds: ["slack-privacy", "issue-1", "pr-a"],
    irrelevantActivityIds: [],
    retrievalRequests: [
      {
        source: "recent_activity",
        query: "review evidence",
        reason: "Visible evidence",
        required: true
      },
      {
        source: "company_data",
        query: "internal reference",
        reason: "Reference material",
        required: false
      }
    ],
    confidence: 0.9,
    confidenceExplanation: "Three related sources",
    abstain: false
  };
  const session: CompileSessionRequest = {
    sessionId: "orchestrator",
    destination: "other",
    activity: engineeringActivity
  };

  it("warns when no enabled provider can serve a requested source", async () => {
    const orchestrator = new RetrievalOrchestrator([new RecentActivityProvider()]);

    const result = await orchestrator.retrieve(prediction, session);

    expect(result.warnings.join(" ")).toContain("company_data");
    expect(result.context[0]?.activityId).toBe("pr-a");
  });

  it("surfaces provider warnings and still returns the other providers' items", async () => {
    const failing: ContextProvider = {
      id: "company_data",
      kind: "optional",
      isEnabled: () => true,
      canHandle: (request: RetrievalRequest) => request.source === "company_data",
      retrieve: async (): Promise<ProviderResult> => ({
        items: [],
        warnings: ["Static company knowledge is unavailable."]
      })
    };
    const orchestrator = new RetrievalOrchestrator([
      new RecentActivityProvider(),
      failing
    ]);

    const result = await orchestrator.retrieve(prediction, session);

    expect(result.warnings).toContain("Static company knowledge is unavailable.");
    expect(result.context.length).toBeGreaterThan(0);
  });

  it("does not fail the compile when a provider throws", async () => {
    const throwing: ContextProvider = {
      id: "company_data",
      kind: "optional",
      isEnabled: () => true,
      canHandle: (request: RetrievalRequest) => request.source === "company_data",
      retrieve: async () => {
        throw new Error("boom");
      }
    };
    const orchestrator = new RetrievalOrchestrator([
      new RecentActivityProvider(),
      throwing
    ]);

    const result = await orchestrator.retrieve(prediction, session);

    expect(result.warnings.join(" ")).toContain("boom");
    expect(result.context.length).toBeGreaterThan(0);
  });
});
