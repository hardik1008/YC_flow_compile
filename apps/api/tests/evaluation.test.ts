import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { evalSet } from "./fixtures/eval-set";

const app = createApp({
  config: loadConfig({
    NODE_ENV: "test",
    ALLOW_HEURISTIC_MODEL_FALLBACK: "true"
  })
});

const run = async (testCase: (typeof evalSet)[number]) => {
  const response = await request(app)
    .post("/v1/compile-session")
    .send({
      sessionId: `eval-${testCase.id}`,
      destination: testCase.destination,
      activity: testCase.activity
    })
    .expect(200);
  return response.body;
};

describe("PRD §27.5 evaluation set", () => {
  it("covers the specified category distribution", () => {
    const counts = evalSet.reduce<Record<string, number>>((acc, testCase) => {
      acc[testCase.category] = (acc[testCase.category] ?? 0) + 1;
      return acc;
    }, {});
    expect(evalSet).toHaveLength(10);
    expect(counts).toEqual({
      engineering: 3,
      writing: 2,
      research: 2,
      sales: 1,
      abstain: 2
    });
  });

  for (const testCase of evalSet) {
    describe(`${testCase.category}: ${testCase.id}`, () => {
      it(`reaches state "${testCase.expect.state}"`, async () => {
        const body = await run(testCase);
        expect(body.state).toBe(testCase.expect.state);
      });

      if (testCase.expect.state === "low_confidence") {
        it("abstains rather than inventing an objective", async () => {
          const body = await run(testCase);
          expect(body.prediction.confidence).toBeLessThan(0.45);
          expect(body.compiledPrompt).toBeUndefined();
        });
      }

      if (testCase.expect.desiredOutput) {
        it("infers an acceptable output type", async () => {
          const body = await run(testCase);
          expect(testCase.expect.desiredOutput).toContain(
            body.prediction.desiredOutput
          );
        });
      }

      if (testCase.expect.currentArtifactId) {
        it("identifies the artifact being worked on", async () => {
          const body = await run(testCase);
          expect(body.prediction.currentArtifactActivityId).toBe(
            testCase.expect.currentArtifactId
          );
        });
      }

      if (testCase.expect.relevantIds) {
        it("treats the supporting evidence as relevant", async () => {
          const body = await run(testCase);
          for (const id of testCase.expect.relevantIds ?? []) {
            expect(body.prediction.relevantActivityIds).toContain(id);
          }
        });
      }

      if (testCase.expect.irrelevantIds) {
        it("rejects the unrelated activity", async () => {
          const body = await run(testCase);
          for (const id of testCase.expect.irrelevantIds ?? []) {
            expect(body.prediction.relevantActivityIds).not.toContain(id);
          }
        });
      }

      if (testCase.expect.state === "prompt_ready") {
        it("grounds every cited source in observed activity", async () => {
          const body = await run(testCase);
          const contextIds = new Set(
            body.context.map((item: { id: string }) => item.id)
          );
          for (const id of body.compiledPrompt.sourceIdsUsed) {
            expect(contextIds.has(id)).toBe(true);
          }
          expect(body.compiledPrompt.promptText.length).toBeGreaterThan(0);
        });
      }
    });
  }
});
