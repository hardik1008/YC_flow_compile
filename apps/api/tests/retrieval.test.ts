import { describe, expect, it } from "vitest";
import type {
  CompileSessionRequest,
  PredictedTask
} from "@compile/shared";
import { RecentActivityProvider } from "../src/retrieval/recent-activity-provider";
import { RetrievalOrchestrator } from "../src/retrieval/orchestrator";
import { engineeringActivity } from "./fixtures/activity";

describe("RetrievalOrchestrator", () => {
  it("prioritizes the current artifact and preserves selected text", async () => {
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
        }
      ],
      confidence: 0.9,
      confidenceExplanation: "Three related sources",
      abstain: false
    };
    const request: CompileSessionRequest = {
      sessionId: "test",
      destination: "other",
      activity: engineeringActivity
    };
    const orchestrator = new RetrievalOrchestrator([
      new RecentActivityProvider()
    ]);

    const result = await orchestrator.retrieve(prediction, request);

    expect(result.context[0]?.activityId).toBe("pr-a");
    expect(
      result.context.find((item) => item.activityId === "slack-privacy")
        ?.excerpt
    ).toContain("seven days");
  });
});
