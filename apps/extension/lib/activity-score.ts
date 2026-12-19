import {
  CHATBOT_HOSTS,
  CONTEXT_BUDGET,
  type ActivityEvent
} from "@compile/shared";

export type CaptureMode = "auto" | "manual";

/**
 * The shared `ActivityEvent` contract does not yet carry `score` or
 * `captureMode`. Both are mirrored into `metadata` so they survive the
 * shared zod schema, which strips unknown top-level keys.
 */
export type ScoredActivityEvent = ActivityEvent & {
  score?: number;
  captureMode?: CaptureMode;
};

export const SCORE_WEIGHTS = {
  currentPage: 3,
  selectedText: 3,
  manualCapture: 3,
  supportedArtifact: 2,
  dwellOverThreshold: 1,
  repeatedEntity: 1,
  chatbotChrome: -4,
  emptyContent: -5
} as const;

export const DWELL_THRESHOLD_MS = 10_000;
const EMPTY_CONTENT_CHARACTERS = 40;

const ARTIFACT_PAGE_TYPES = new Set([
  "pull_request",
  "pull_request_files",
  "issue",
  "thread",
  "channel",
  "repository"
]);

export const captureModeOf = (event: ScoredActivityEvent): CaptureMode =>
  event.captureMode ??
  (event.metadata.captureMode === "manual" ? "manual" : "auto");

export const isManual = (event: ScoredActivityEvent) =>
  captureModeOf(event) === "manual";

export const hasSelection = (event: ScoredActivityEvent) =>
  Boolean(event.selectedText && event.selectedText.trim().length > 0);

/** Manual captures and explicit selections are never trimmed away. */
export const isProtected = (event: ScoredActivityEvent) =>
  isManual(event) || hasSelection(event);

const isChatbotChrome = (event: ScoredActivityEvent) => {
  if (event.application === "chatgpt" || event.application === "claude") {
    return true;
  }
  try {
    return CHATBOT_HOSTS.has(new URL(event.url).hostname);
  } catch {
    return false;
  }
};

const isSupportedArtifact = (event: ScoredActivityEvent) => {
  if (ARTIFACT_PAGE_TYPES.has(event.pageType)) return true;
  const adapter = event.metadata.adapter;
  return adapter === "github" || adapter === "slack";
};

const isEmptyContent = (event: ScoredActivityEvent) =>
  event.extractedText.trim().length < EMPTY_CONTENT_CHARACTERS &&
  !hasSelection(event);

/**
 * Entity key used for the repeated-entity signal: host plus the first two
 * path segments, which keeps a repo, a Slack channel or a doc together
 * across sub-pages.
 */
export const entityKey = (event: ScoredActivityEvent) => {
  try {
    const url = new URL(event.normalizedUrl);
    const segments = url.pathname.split("/").filter(Boolean).slice(0, 2);
    return `${url.hostname}/${segments.join("/")}`;
  } catch {
    return event.normalizedUrl;
  }
};

/** Deterministic pre-AI relevance score, per PRD §15.5. */
export const scoreEvent = (
  event: ScoredActivityEvent,
  context: ScoredActivityEvent[] = []
): number => {
  const w = SCORE_WEIGHTS;
  const key = entityKey(event);
  const repeated = context.some(
    (other) => other.id !== event.id && entityKey(other) === key
  );
  return (
    (event.isCurrent ? w.currentPage : 0) +
    (hasSelection(event) ? w.selectedText : 0) +
    (isManual(event) ? w.manualCapture : 0) +
    (isSupportedArtifact(event) ? w.supportedArtifact : 0) +
    ((event.dwellMs ?? 0) > DWELL_THRESHOLD_MS ? w.dwellOverThreshold : 0) +
    (repeated ? w.repeatedEntity : 0) +
    (isChatbotChrome(event) ? w.chatbotChrome : 0) +
    (isEmptyContent(event) ? w.emptyContent : 0)
  );
};

/** Recomputes every score against the current window and stores it. */
export const rescore = (
  events: ScoredActivityEvent[]
): ScoredActivityEvent[] =>
  events.map((event) => {
    const score = scoreEvent(event, events);
    return {
      ...event,
      score,
      captureMode: captureModeOf(event),
      metadata: {
        ...event.metadata,
        score,
        captureMode: captureModeOf(event)
      }
    };
  });

/**
 * Trims the window to the activity budget by score, keeping every manual
 * capture and every event carrying selected text regardless of rank.
 */
export const trimByScore = (
  events: ScoredActivityEvent[],
  limit: number = CONTEXT_BUDGET.activityEvents
): ScoredActivityEvent[] => {
  if (events.length <= limit) return events;
  const protectedEvents = events.filter(isProtected);
  const candidates = events
    .filter((event) => !isProtected(event))
    .sort(
      (a, b) => (b.score ?? 0) - (a.score ?? 0) || b.timestamp - a.timestamp
    )
    .slice(0, Math.max(0, limit - protectedEvents.length));
  const keep = new Set([
    ...protectedEvents.map((event) => event.id),
    ...candidates.map((event) => event.id)
  ]);
  return events.filter((event) => keep.has(event.id));
};
