import {
  CONTEXT_BUDGET,
  type ActivityEvent,
  type CompileSessionRequest,
  type ContextItem
} from "@compile/shared";
import { compressText } from "./compression";

/** Stable id for anything derived from an observed page. */
export const activityItemId = (event: ActivityEvent) => `activity-${event.id}`;

export const sourceTypeFor = (event: ActivityEvent): ContextItem["sourceType"] => {
  if (event.pageType.includes("pull_request")) return "github_pull_request";
  if (event.pageType === "issue") return "github_issue";
  if (event.application === "slack") return "slack_message";
  if (event.application === "github") return "activity";
  return "web_page";
};

export const sourceNameFor = (event: ActivityEvent) => {
  if (event.application === "slack") return "Slack";
  if (event.application === "github") return "GitHub";
  if (event.application === "docs") return "Document";
  return "Web page";
};

/**
 * Selected text always wins over page text: it is the clearest statement of
 * what the user cares about on that page.
 */
export const excerptFor = (event: ActivityEvent, isCurrent: boolean) => {
  const primary = event.selectedText?.trim() || event.extractedText.trim();
  const limit = isCurrent
    ? CONTEXT_BUDGET.currentArtifactCharacters
    : CONTEXT_BUDGET.perItemCharacters;
  return compressText(primary, limit);
};

export const isRemoved = (
  session: CompileSessionRequest,
  event: ActivityEvent
) => (session.removedSourceIds ?? []).includes(activityItemId(event));

export const recencyScoreFor = (
  event: ActivityEvent,
  newestTimestamp: number
) => {
  const ageMinutes = Math.max(0, (newestTimestamp - event.timestamp) / 60_000);
  return Math.max(0.2, 1 - ageMinutes / 20);
};

export const newestTimestampOf = (events: ActivityEvent[]) =>
  events.length === 0 ? 0 : Math.max(...events.map((event) => event.timestamp));

/** The words a retrieval query is asking about, minus punctuation and noise. */
export const queryTerms = (query: string) =>
  new Set(
    query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((term) => term.length >= 4)
  );

/** Fraction of query terms a page actually mentions. */
export const queryMatchScore = (query: string, event: ActivityEvent) => {
  const terms = queryTerms(query);
  if (terms.size === 0) return 0;
  const haystack =
    `${event.title} ${event.selectedText ?? ""} ${event.extractedText}`.toLowerCase();
  let matches = 0;
  for (const term of terms) if (haystack.includes(term)) matches += 1;
  return matches / terms.size;
};
