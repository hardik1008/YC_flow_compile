import { describe, expect, it } from "vitest";
import {
  entityKey,
  isProtected,
  rescore,
  scoreEvent,
  trimByScore,
  type ScoredActivityEvent
} from "./activity-score";

const event = (
  overrides: Partial<ScoredActivityEvent> & { id: string }
): ScoredActivityEvent => ({
  sessionId: "session",
  timestamp: 1000,
  application: "web",
  pageType: "web_page",
  url: `https://example.com/${overrides.id}`,
  normalizedUrl: `https://example.com/${overrides.id}`,
  title: `Page ${overrides.id}`,
  extractedText: "x".repeat(200),
  metadata: {},
  isCurrent: false,
  ...overrides
});

describe("scoreEvent", () => {
  it("applies the PRD weights", () => {
    expect(scoreEvent(event({ id: "a", isCurrent: true }))).toBe(3);
    expect(scoreEvent(event({ id: "b", selectedText: "hello there" }))).toBe(3);
    expect(
      scoreEvent(event({ id: "c", application: "github", pageType: "issue" }))
    ).toBe(2);
    expect(scoreEvent(event({ id: "d", dwellMs: 11_000 }))).toBe(1);
    expect(scoreEvent(event({ id: "e", dwellMs: 9_000 }))).toBe(0);
  });

  it("penalises chatbot chrome and empty content", () => {
    expect(
      scoreEvent(
        event({
          id: "f",
          application: "chatgpt",
          url: "https://chatgpt.com/c/1",
          normalizedUrl: "https://chatgpt.com/c/1"
        })
      )
    ).toBe(-4);
    expect(scoreEvent(event({ id: "g", extractedText: "  " }))).toBe(-5);
  });

  it("rewards a repeated entity", () => {
    const one = event({
      id: "h",
      normalizedUrl: "https://github.com/acme/api/pull/1"
    });
    const two = event({
      id: "i",
      normalizedUrl: "https://github.com/acme/api/issues/9"
    });
    expect(entityKey(one)).toBe(entityKey(two));
    expect(scoreEvent(one, [one, two])).toBe(1);
    expect(scoreEvent(one, [one])).toBe(0);
  });

  it("scores a manual capture at least as high as selected text", () => {
    const manual = scoreEvent(event({ id: "j", captureMode: "manual" }));
    const selected = scoreEvent(event({ id: "k", selectedText: "quoted" }));
    expect(manual).toBeGreaterThanOrEqual(selected);
  });

  it("reads the capture mode back out of metadata", () => {
    const stored = event({ id: "l", metadata: { captureMode: "manual" } });
    expect(scoreEvent(stored)).toBe(3);
    expect(isProtected(stored)).toBe(true);
  });
});

describe("trimByScore", () => {
  it("keeps the highest scoring events within the budget", () => {
    const events = rescore(
      Array.from({ length: 20 }, (_, index) =>
        event({
          id: `n${index}`,
          timestamp: 1000 + index,
          // Every third event is a scoring artifact.
          ...(index % 3 === 0
            ? { application: "github" as const, pageType: "issue" }
            : {})
        })
      )
    );
    const trimmed = trimByScore(events);
    expect(trimmed).toHaveLength(12);
    // Every artifact survives; the remaining slots go to the newest of the rest.
    const artifacts = events.filter((item) => (item.score ?? 0) >= 2);
    expect(artifacts).toHaveLength(7);
    for (const artifact of artifacts) {
      expect(trimmed.map((item) => item.id)).toContain(artifact.id);
    }
    expect(trimmed.map((item) => item.timestamp)).toEqual(
      [...trimmed.map((item) => item.timestamp)].sort((a, b) => a - b)
    );
  });

  it("never drops manual captures or selected text", () => {
    const events = rescore([
      ...Array.from({ length: 15 }, (_, index) =>
        event({ id: `q${index}`, timestamp: 1000 + index })
      ),
      event({ id: "manual", timestamp: 900, captureMode: "manual" }),
      event({ id: "selected", timestamp: 901, selectedText: "quoted line" })
    ]);
    const ids = trimByScore(events).map((item) => item.id);
    expect(ids).toContain("manual");
    expect(ids).toContain("selected");
    expect(ids).toHaveLength(12);
  });

  it("keeps every protected event even beyond the budget", () => {
    const events = rescore(
      Array.from({ length: 14 }, (_, index) =>
        event({ id: `p${index}`, captureMode: "manual" })
      )
    );
    expect(trimByScore(events)).toHaveLength(14);
  });
});
