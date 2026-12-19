import {
  CONTEXT_BUDGET,
  type ActivityEvent,
  type CompileSessionRequest,
  type ContextItem,
  type PredictedTask,
  type RetrievalRequest
} from "@compile/shared";
import type { ContextProvider } from "./provider";

const sourceType = (
  event: ActivityEvent
): ContextItem["sourceType"] => {
  if (event.pageType.includes("pull_request")) return "github_pull_request";
  if (event.pageType === "issue") return "github_issue";
  if (event.application === "slack") return "slack_message";
  if (event.application === "github") return "activity";
  return "web_page";
};

const sourceName = (event: ActivityEvent) => {
  if (event.application === "slack") return "Slack";
  if (event.application === "github") return "GitHub";
  if (event.application === "docs") return "Document";
  return "Web page";
};

const excerptFor = (event: ActivityEvent, isCurrent: boolean) => {
  const primary = event.selectedText?.trim() || event.extractedText.trim();
  const limit = isCurrent
    ? CONTEXT_BUDGET.currentArtifactCharacters
    : CONTEXT_BUDGET.perItemCharacters;
  return primary.slice(0, limit);
};

export class RecentActivityProvider implements ContextProvider {
  readonly id = "recent_activity";
  readonly kind = "core" as const;

  isEnabled() {
    return true;
  }

  canHandle(request: RetrievalRequest) {
    return request.source === "recent_activity";
  }

  async retrieve(
    _request: RetrievalRequest,
    session: CompileSessionRequest,
    prediction: PredictedTask
  ): Promise<ContextItem[]> {
    const removed = new Set(session.removedSourceIds ?? []);
    const relevant = new Set(prediction.relevantActivityIds);
    const newestTimestamp = Math.max(
      ...session.activity.map((event) => event.timestamp)
    );

    return session.activity
      .filter(
        (event) =>
          relevant.has(event.id) &&
          !removed.has(`activity-${event.id}`) &&
          event.application !== "chatgpt" &&
          event.application !== "claude"
      )
      .map((event) => {
        const isCurrent =
          event.id === prediction.currentArtifactActivityId;
        const ageMinutes = Math.max(
          0,
          (newestTimestamp - event.timestamp) / 60_000
        );
        const recency = Math.max(0.2, 1 - ageMinutes / 20);
        const relevance =
          0.72 +
          (isCurrent ? 0.15 : 0) +
          (event.selectedText ? 0.1 : 0);

        return {
          id: `activity-${event.id}`,
          sourceType: sourceType(event),
          sourceName: sourceName(event),
          title: event.title || event.normalizedUrl,
          url: event.url,
          excerpt: excerptFor(event, isCurrent),
          fullText: event.extractedText,
          activityId: event.id,
          relevanceScore: Math.min(1, relevance),
          authorityScore:
            event.application === "github" || event.application === "slack"
              ? 0.78
              : 0.58,
          recencyScore: recency,
          reasonSelected: isCurrent
            ? "Current artifact for the predicted task"
            : event.selectedText
              ? "Explicitly selected by the user"
              : "Related to the predicted task",
          metadata: event.metadata
        } satisfies ContextItem;
      });
  }
}
