import { describe, expect, it } from "vitest";
import {
  canAutoCaptureUrl,
  destinationForUrl,
  isSensitiveUrl
} from "./task-boundary";

describe("task boundary URL policy", () => {
  it("recognizes supported AI destinations", () => {
    expect(destinationForUrl("https://chatgpt.com/")).toBe("chatgpt");
    expect(destinationForUrl("https://claude.ai/new")).toBe("claude");
    expect(destinationForUrl("https://github.com/openai/codex")).toBeUndefined();
  });

  it("allows automatic fallback capture only on approved work hosts", () => {
    expect(
      canAutoCaptureUrl(
        "http://localhost:4173/demo-data/docs/q3-roadmap.html"
      )
    ).toBe(true);
    expect(canAutoCaptureUrl("https://github.com/openai/codex/pull/1")).toBe(
      true
    );
    expect(canAutoCaptureUrl("https://app.slack.com/client/T1/C1")).toBe(true);

    expect(canAutoCaptureUrl("http://localhost:8787/health")).toBe(false);
    expect(canAutoCaptureUrl("https://chatgpt.com/")).toBe(false);
    expect(canAutoCaptureUrl("https://example.com/")).toBe(false);
  });

  it("rejects restricted and authentication pages", () => {
    expect(isSensitiveUrl("chrome://extensions/")).toBe(true);
    expect(isSensitiveUrl("https://example.com/signin")).toBe(true);
    expect(isSensitiveUrl("https://mychart.example.com/records")).toBe(true);
  });
});
