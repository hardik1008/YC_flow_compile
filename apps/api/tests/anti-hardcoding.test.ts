import { describe, expect, it } from "vitest";
import request from "supertest";
import type { ActivityEvent } from "@compile/shared";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { evalSet } from "./fixtures/eval-set";

/**
 * PRD §31.4 — a build passes only when behavior is a function of the input.
 * These tests exist to make "it is not hardcoded" falsifiable rather than a
 * claim made on stage.
 */
const app = createApp({
  config: loadConfig({
    NODE_ENV: "test",
    ALLOW_HEURISTIC_MODEL_FALLBACK: "true"
  })
});

const compile = async (
  activity: ActivityEvent[],
  overrides: { sessionId?: string; destination?: "chatgpt" | "claude" } = {}
) => {
  const response = await request(app)
    .post("/v1/compile-session")
    .send({
      sessionId: overrides.sessionId ?? "anti-hardcoding",
      destination: overrides.destination ?? "claude",
      activity
    })
    .expect(200);
  return response.body;
};

const caseById = (id: string) => {
  const found = evalSet.find((testCase) => testCase.id === id);
  if (!found) throw new Error(`Unknown eval case: ${id}`);
  return found;
};

const engineering = caseById("eng-retention-conflict");
const writing = caseById("write-customer-update");
const noise = caseById("abstain-unrelated-leisure");

const edit = (
  activity: ActivityEvent[],
  id: string,
  changes: Partial<ActivityEvent>
) =>
  activity.map((event) =>
    event.id === id ? { ...event, ...changes } : event
  );

describe("§31.4 dynamic-behavior verification", () => {
  it("produces a different task for a different browsing sequence", async () => {
    const [engineeringResult, writingResult] = await Promise.all([
      compile(engineering.activity, { sessionId: "seq-a" }),
      compile(writing.activity, { sessionId: "seq-b", destination: "chatgpt" })
    ]);

    expect(engineeringResult.prediction.task).not.toBe(
      writingResult.prediction.task
    );
    expect(engineeringResult.prediction.desiredOutput).not.toBe(
      writingResult.prediction.desiredOutput
    );
  });

  it("reflects an edited source value in the compiled prompt", async () => {
    const sevenDays = await compile(engineering.activity, {
      sessionId: "retention-7"
    });
    const thirtyDays = await compile(
      edit(engineering.activity, "eng1-slack", {
        selectedText:
          "Raw transcript data may exist for debugging for no more than thirty days. Derived aggregate metrics can be retained for ninety days.",
        extractedText:
          "PII must be redacted before any transcript data is persisted. Raw transcript data may exist for debugging for no more than thirty days."
      }),
      { sessionId: "retention-30" }
    );

    const before = sevenDays.compiledPrompt.promptText;
    const after = thirtyDays.compiledPrompt.promptText;

    expect(before).toContain("seven days");
    expect(after).toContain("thirty days");
    expect(after).not.toContain("seven days");
  });

  it("does not depend on a specific pull-request number", async () => {
    const original = await compile(engineering.activity, {
      sessionId: "pr-original"
    });
    const renumbered = await compile(
      edit(engineering.activity, "eng1-pr", {
        url: "https://github.com/demo/compile-demo-company/pull/9137",
        normalizedUrl: "https://github.com/demo/compile-demo-company/pull/9137"
      }),
      { sessionId: "pr-renumbered" }
    );

    expect(renumbered.state).toBe(original.state);
    expect(renumbered.prediction.desiredOutput).toBe(
      original.prediction.desiredOutput
    );
    expect(renumbered.compiledPrompt.promptText).toContain("9137");
  });

  it("still centres the task on the artifact when unrelated tabs are added", async () => {
    const withNoise = await compile(
      [...engineering.activity, ...noise.activity.map((event) => ({
        ...event,
        isCurrent: false
      }))],
      { sessionId: "with-noise" }
    );

    expect(withNoise.state).toBe("prompt_ready");
    for (const noiseEvent of noise.activity) {
      expect(withNoise.prediction.relevantActivityIds).not.toContain(
        noiseEvent.id
      );
    }
    expect(withNoise.prediction.relevantActivityIds).toContain("eng1-pr");
  });

  it("is not order-dependent about which page is the artifact", async () => {
    const reversed = [...engineering.activity].reverse().map((event, index, all) => ({
      ...event,
      timestamp: (index + 1) * 1000,
      isCurrent: index === all.length - 1
    }));
    const result = await compile(reversed, { sessionId: "reversed" });

    // The Slack thread is now the final page, so it — not the PR — is the
    // artifact in focus. The point is that the answer moved with the input.
    expect(result.prediction.currentArtifactActivityId).toBe("eng1-slack");
  });

  it("drops conclusions that depended only on a removed source", async () => {
    const full = await compile(engineering.activity, { sessionId: "full" });
    const retentionSourceId = full.context.find(
      (item: { activityId?: string }) => item.activityId === "eng1-slack"
    )?.id;
    expect(retentionSourceId).toBeDefined();

    const response = await request(app)
      .post("/v1/compile")
      .send({
        sessionId: "full",
        prediction: full.prediction,
        activity: engineering.activity,
        removedSourceIds: [retentionSourceId]
      })
      .expect(200);

    const usedIds: string[] = response.body.compiledPrompt.sourceIdsUsed;
    expect(usedIds).not.toContain(retentionSourceId);
    expect(response.body.compiledPrompt.promptText).not.toContain("seven days");
  });

  it("carries a user correction into the recompiled prompt", async () => {
    const baseline = await compile(engineering.activity, {
      sessionId: "correction-base"
    });
    const corrected = await request(app)
      .post("/v1/compile-session")
      .send({
        sessionId: "correction-applied",
        destination: "claude",
        activity: engineering.activity,
        userCorrection:
          "Write one concise pull-request review comment, not a full assessment."
      })
      .expect(200);

    expect(corrected.body.prediction.task).not.toBe(baseline.prediction.task);
  });
});

describe("§31.1 forbidden patterns are absent", () => {
  it("keeps every cited source traceable to observed activity", async () => {
    const body = await compile(engineering.activity, {
      sessionId: "provenance"
    });
    const activityIds = new Set(engineering.activity.map((event) => event.id));

    for (const item of body.context) {
      if (item.activityId) expect(activityIds.has(item.activityId)).toBe(true);
      expect(item.reasonSelected.length).toBeGreaterThan(0);
    }
  });
});
