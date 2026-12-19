import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import {
  engineeringActivity,
  unrelatedActivity,
  writingActivity
} from "./fixtures/activity";

const app = createApp({
  config: loadConfig({
    NODE_ENV: "test",
    ALLOW_HEURISTIC_MODEL_FALLBACK: "true"
  })
});

describe("compile API", () => {
  it("reports a standalone local health state", async () => {
    const response = await request(app).get("/health").expect(200);
    expect(response.body).toMatchObject({
      status: "ok",
      modelMode: "heuristic",
      providers: ["recent_activity"]
    });
  });

  it("compiles real engineering evidence into a grounded prompt", async () => {
    const response = await request(app)
      .post("/v1/compile-session")
      .send({
        sessionId: "engineering-session",
        destination: "claude",
        activity: engineeringActivity
      })
      .expect(200);

    expect(response.body.state).toBe("prompt_ready");
    expect(response.body.prediction.desiredOutput).toBe("analysis");
    expect(response.body.context).toHaveLength(3);
    expect(response.body.compiledPrompt.promptText).toContain("seven days");
    expect(response.body.compiledPrompt.promptText).toContain(
      "Persist transcript records for analytics"
    );
    expect(response.body.compiledPrompt.sourceIdsUsed).toEqual(
      expect.arrayContaining([
        "activity-slack-privacy",
        "activity-issue-1",
        "activity-pr-a"
      ])
    );
  });

  it("produces a different communication task for a writing sequence", async () => {
    const response = await request(app)
      .post("/v1/compile-session")
      .send({
        sessionId: "writing-session",
        destination: "chatgpt",
        activity: writingActivity
      })
      .expect(200);

    expect(response.body.state).toBe("prompt_ready");
    expect(response.body.prediction.desiredOutput).toBe("communication");
    expect(response.body.prediction.task.toLowerCase()).toContain("draft");
    expect(response.body.compiledPrompt.promptText).toContain("August 15");
  });

  it("abstains when recent pages are unrelated", async () => {
    const response = await request(app)
      .post("/v1/compile-session")
      .send({
        sessionId: "low-confidence-session",
        destination: "claude",
        activity: unrelatedActivity
      })
      .expect(200);

    expect(response.body.state).toBe("low_confidence");
    expect(response.body.prediction.abstain).toBe(true);
    expect(response.body.prediction.confidence).toBeLessThan(0.45);
    expect(response.body.compiledPrompt).toBeUndefined();
  });

  it("honors corrections and removed sources", async () => {
    const response = await request(app)
      .post("/v1/compile-session")
      .send({
        sessionId: "corrected-session",
        destination: "clipboard",
        activity: engineeringActivity,
        userCorrection:
          "Write one concise PR review comment focused on implementation risk.",
        removedSourceIds: ["activity-slack-privacy"]
      })
      .expect(200);

    expect(response.body.prediction.task).toContain("one concise PR");
    expect(response.body.context.map((item: { id: string }) => item.id)).not.toContain(
      "activity-slack-privacy"
    );
    expect(response.body.compiledPrompt.promptText).not.toContain("seven days");
  });

  it("rejects malformed activity", async () => {
    const response = await request(app)
      .post("/v1/compile-session")
      .send({
        sessionId: "bad-session",
        destination: "other",
        activity: []
      })
      .expect(400);

    expect(response.body.error).toBe("invalid_request");
    expect(response.headers["x-request-id"]).toBeTruthy();
  });
});
