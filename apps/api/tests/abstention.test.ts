import type { ActivityEvent } from "@compile/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";

const app = createApp({
  config: loadConfig({ NODE_ENV: "test", ALLOW_HEURISTIC_MODEL_FALLBACK: "true" })
});

const event = (
  overrides: Partial<ActivityEvent> &
    Pick<ActivityEvent, "id" | "application" | "pageType" | "title" | "url">
): ActivityEvent => ({
  sessionId: "abstention-session",
  timestamp: 1,
  normalizedUrl: overrides.url,
  extractedText: "",
  metadata: {},
  isCurrent: false,
  ...overrides
});

const compileSession = (activity: ActivityEvent[], sessionId: string) =>
  request(app)
    .post("/v1/compile-session")
    .send({ sessionId, destination: "claude", activity })
    .expect(200);

/**
 * Two unrelated long-form articles. They share a fair amount of ordinary
 * English ("morning", "should", "before"), which is exactly the similarity
 * that must not be mistaken for a shared task.
 */
const weatherAndRecipe: ActivityEvent[] = [
  event({
    id: "weather",
    application: "web",
    pageType: "article",
    title: "Weekend weather forecast for the coastal region",
    url: "https://example.com/weather",
    extractedText:
      "Forecasters said conditions should remain mostly clear through the weekend, with morning fog along the coast before it clears by midday. Temperatures should reach the low seventies before falling back overnight. There is a small chance of light rain early next week, though most areas will stay dry."
  }),
  event({
    id: "recipe",
    application: "web",
    pageType: "article",
    title: "A simple recipe for sourdough pancakes",
    url: "https://example.org/recipe",
    extractedText:
      "These pancakes should come together quickly in the morning. Mix the discard starter with milk, then whisk in flour, eggs, sugar, and a little melted butter before cooking. Let the batter rest for a few minutes so it thickens, then cook over medium heat until the edges look set.",
    timestamp: 2,
    isCurrent: true
  })
];

describe("low-confidence abstention (PRD §29 scenario 4)", () => {
  it("abstains on two unrelated pages instead of compiling a prompt", async () => {
    const response = await compileSession(weatherAndRecipe, "two-page-session");

    expect(response.body.state).toBe("low_confidence");
    expect(response.body.prediction.abstain).toBe(true);
    expect(response.body.prediction.confidence).toBeLessThan(0.45);
    expect(response.body.compiledPrompt).toBeUndefined();
    expect(response.body.context).toEqual([]);
  });

  it("does not turn shared ordinary prose into an inferred topic", async () => {
    const response = await compileSession(weatherAndRecipe, "topic-session");

    const entities = response.body.prediction.entities.map(
      (entity: { name: string }) => entity.name
    );
    expect(entities).not.toContain("morning");
    expect(response.body.prediction.task.toLowerCase()).not.toContain("morning");
  });

  it("abstains without any weather- or recipe-specific rule", async () => {
    // Same structural situation, entirely different subject matter: two
    // unrelated generic pages with no artifact, no selection, and no repeated
    // distinctive term.
    const response = await compileSession(
      [
        event({
          id: "sports",
          application: "web",
          pageType: "article",
          title: "League roundup after the opening fixtures",
          url: "https://example.com/sport",
          extractedText:
            "The opening fixtures produced few surprises, though several teams looked short of match fitness after a compressed preseason schedule."
        }),
        event({
          id: "shopping",
          application: "web",
          pageType: "web_page",
          title: "Standing desks — category",
          url: "https://shop.example.com/desks",
          extractedText:
            "Compare adjustable standing desks by height range, finish, and warranty. Free delivery on orders placed before the end of the month.",
          timestamp: 2,
          isCurrent: true
        })
      ],
      "generic-session"
    );

    expect(response.body.state).toBe("low_confidence");
    expect(response.body.prediction.confidence).toBeLessThan(0.45);
  });

  it("still compiles when the pages share a distinctive term", async () => {
    const response = await compileSession(
      [
        event({
          id: "thread",
          application: "slack",
          pageType: "thread",
          title: "Northstar Voice retention decision",
          url: "http://localhost:4173/workspace/retention",
          extractedText:
            "Northstar Voice will keep raw transcripts for no more than seven days before deletion."
        }),
        event({
          id: "pr",
          application: "github",
          pageType: "pull_request",
          title: "Persist Northstar transcripts for analytics",
          url: "https://github.com/demo/northstar/pull/9",
          extractedText:
            "Adds a transcripts table storing raw bodies. No deletion job is included yet.",
          timestamp: 2,
          isCurrent: true
        })
      ],
      "coherent-session"
    );

    expect(response.body.state).toBe("prompt_ready");
    expect(response.body.prediction.confidence).toBeGreaterThanOrEqual(0.45);
  });

  it("abstains when a single generic page carries no task", async () => {
    const response = await compileSession(
      [
        event({
          id: "home",
          application: "github",
          pageType: "repository",
          title: "GitHub dashboard",
          url: "https://github.com/",
          extractedText: "Recently updated repositories and activity.",
          isCurrent: true
        })
      ],
      "single-page-session"
    );

    expect(response.body.state).toBe("low_confidence");
    expect(response.body.prediction.confidence).toBeLessThan(0.45);
  });
});
