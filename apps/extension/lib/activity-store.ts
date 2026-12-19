import {
  ACTIVITY_WINDOW_MS,
  ExtensionSessionSchema,
  SESSION_STORAGE_KEY,
  type ActivityEvent,
  type ExtensionSession
} from "@compile/shared";
import { browser } from "wxt/browser";
import {
  captureModeOf,
  rescore,
  trimByScore,
  type ScoredActivityEvent
} from "./activity-score";

const createSession = (): ExtensionSession => ({
  sessionId: crypto.randomUUID(),
  state: "observing",
  paused: false,
  activity: [],
  updatedAt: Date.now()
});

export const getSession = async (): Promise<ExtensionSession> => {
  const stored = await browser.storage.session.get(SESSION_STORAGE_KEY);
  const parsed = ExtensionSessionSchema.safeParse(stored[SESSION_STORAGE_KEY]);
  if (parsed.success) return parsed.data;
  const session = createSession();
  await saveSession(session);
  return session;
};

export const saveSession = async (session: ExtensionSession) => {
  const parsed = ExtensionSessionSchema.parse({
    ...session,
    updatedAt: Date.now()
  });
  await browser.storage.session.set({ [SESSION_STORAGE_KEY]: parsed });
  return parsed;
};

export const updateSession = async (
  updater: (session: ExtensionSession) => ExtensionSession
) => {
  const current = await getSession();
  return saveSession(updater(current));
};

export const clearSession = async () => {
  const next = createSession();
  await saveSession(next);
  return next;
};

export const DEDUPE_WINDOW_MS = 10_000;

/**
 * PRD §15.3: same normalized URL, same title, same first 500 characters,
 * within 10 seconds.
 */
const duplicateIndex = (
  events: ScoredActivityEvent[],
  incoming: ScoredActivityEvent
) =>
  events.findIndex(
    (event) =>
      event.normalizedUrl === incoming.normalizedUrl &&
      event.title === incoming.title &&
      event.extractedText.slice(0, 500) ===
        incoming.extractedText.slice(0, 500) &&
      incoming.timestamp - event.timestamp < DEDUPE_WINDOW_MS
  );

/** Keeps the newer event while carrying forward dwell and stronger signals. */
const mergeInto = (
  previous: ScoredActivityEvent,
  incoming: ScoredActivityEvent
): ScoredActivityEvent => {
  const captureMode =
    captureModeOf(previous) === "manual" || captureModeOf(incoming) === "manual"
      ? "manual"
      : "auto";
  const selectedText = incoming.selectedText ?? previous.selectedText;
  return {
    ...incoming,
    dwellMs: (previous.dwellMs ?? 0) + (incoming.dwellMs ?? 0),
    ...(selectedText ? { selectedText } : {}),
    captureMode,
    metadata: { ...previous.metadata, ...incoming.metadata, captureMode }
  };
};

export const addActivity = async (incoming: ScoredActivityEvent) =>
  updateSession((session) => {
    if (session.paused) return session;
    const cutoff = Date.now() - ACTIVITY_WINDOW_MS;
    const retained: ScoredActivityEvent[] = session.activity
      .filter((event) => event.timestamp >= cutoff)
      .map((event) => ({ ...event, isCurrent: false }));
    let merged = incoming;
    const duplicate = duplicateIndex(retained, incoming);
    if (duplicate >= 0) {
      merged = mergeInto(retained[duplicate]!, merged);
      retained.splice(duplicate, 1);
    }
    // Collapsing by URL keeps automatic capture tidy, but a deliberate
    // capture is never folded away: two highlights from one page are two
    // distinct sources, and adding a highlight must not evict the page.
    const sameUrl = retained.findIndex(
      (event) =>
        event.normalizedUrl === merged.normalizedUrl &&
        captureModeOf(event) !== "manual" &&
        captureModeOf(merged) !== "manual"
    );
    if (sameUrl >= 0) {
      merged = mergeInto(retained[sameUrl]!, merged);
      retained.splice(sameUrl, 1);
    }
    // An identical highlight re-added later replaces the earlier copy.
    const sameSelection = retained.findIndex(
      (event) =>
        captureModeOf(event) === "manual" &&
        captureModeOf(merged) === "manual" &&
        event.normalizedUrl === merged.normalizedUrl &&
        event.extractedText === merged.extractedText
    );
    if (sameSelection >= 0) {
      merged = mergeInto(retained[sameSelection]!, merged);
      retained.splice(sameSelection, 1);
    }
    return {
      ...session,
      state: "observing",
      error: undefined,
      response: undefined,
      activity: trimByScore(rescore([...retained, merged]))
    };
  });

/**
 * Adds elapsed foreground time to the most recent event captured from a tab,
 * so dwell keeps growing after the page was first extracted.
 */
export const accumulateDwell = async (tabId: number, elapsedMs: number) => {
  if (elapsedMs <= 0) return;
  await updateSession((session) => {
    const index = session.activity.reduce(
      (latest, event, position) =>
        event.tabId === tabId ? position : latest,
      -1
    );
    if (index < 0) return session;
    const activity = [...session.activity];
    const target = activity[index]!;
    activity[index] = {
      ...target,
      dwellMs: (target.dwellMs ?? 0) + elapsedMs
    };
    return { ...session, activity: rescore(activity) };
  });
};

export const activityFingerprint = (events: ActivityEvent[]) =>
  events
    .map(
      (event) =>
        `${event.normalizedUrl}:${event.extractedText.slice(0, 160)}`
    )
    .join("|");
