import type {
  ActivityEvent,
  CompileSessionRequest,
  ContextItem,
  PredictedTask,
  RetrievalRequest
} from "@compile/shared";
import type { Config } from "../config";
import {
  activityItemId,
  excerptFor,
  isRemoved,
  newestTimestampOf,
  queryMatchScore,
  recencyScoreFor
} from "./activity-context";
import type { ContextProvider, ProviderResult } from "./provider";

const isSlackEvent = (event: ActivityEvent) =>
  event.application === "slack" ||
  /(^|\/\/|\.)slack\.com\//i.test(event.url) ||
  /(^|\/\/|\.)slack\.com\//i.test(event.normalizedUrl);

/**
 * Slack context provider (PRD §19.2, §22.6).
 *
 * Selected text first, then the visible messages on the page. Workspace-wide
 * search is a deliberate stub: when ENABLE_SLACK_SEARCH is on, the provider
 * still serves visible content and warns, because the product must never claim
 * a workspace search occurred when it did not.
 */
export class SlackProvider implements ContextProvider {
  readonly id = "slack";
  readonly kind = "page" as const;

  constructor(private readonly config: Config) {}

  isEnabled() {
    // Visible and selected Slack text needs no credentials.
    return true;
  }

  canHandle(request: RetrievalRequest) {
    return request.source === "slack";
  }

  async retrieve(
    request: RetrievalRequest,
    session: CompileSessionRequest,
    prediction: PredictedTask
  ): Promise<ProviderResult> {
    const warnings: string[] = [];
    if (this.config.enableSlackSearch) {
      warnings.push(
        "Slack workspace search is not implemented; only visible and selected Slack messages were used."
      );
    }

    const relevant = new Set(prediction.relevantActivityIds);
    const events = session.activity.filter(
      (event) =>
        isSlackEvent(event) &&
        !isRemoved(session, event) &&
        (relevant.size === 0 || relevant.has(event.id))
    );
    if (events.length === 0) {
      return {
        items: [],
        warnings: [
          ...warnings,
          "No Slack page was observed in the recent activity window."
        ]
      };
    }

    const newest = newestTimestampOf(session.activity);
    // Selected text first, then visible messages.
    const ordered = [...events].sort((a, b) => {
      const selection = Number(Boolean(b.selectedText)) - Number(Boolean(a.selectedText));
      return selection !== 0 ? selection : b.timestamp - a.timestamp;
    });

    const items = ordered.map((event) => {
      const isCurrent = event.id === prediction.currentArtifactActivityId;
      const relevance =
        0.6 +
        (event.selectedText ? 0.2 : 0) +
        (isCurrent ? 0.1 : 0) +
        (relevant.has(event.id) ? 0.08 : 0) +
        queryMatchScore(request.query, event) * 0.15;

      return {
        id: activityItemId(event),
        sourceType: "slack_message",
        sourceName: "Slack",
        title: event.title || event.normalizedUrl,
        url: event.url,
        excerpt: excerptFor(event, isCurrent),
        fullText: event.extractedText,
        activityId: event.id,
        relevanceScore: Math.min(1, relevance),
        authorityScore: 0.78,
        recencyScore: recencyScoreFor(event, newest),
        reasonSelected: isCurrent
          ? "Current artifact for the predicted task"
          : event.selectedText
            ? "Explicitly selected by the user"
            : "Visible Slack discussion related to the predicted task",
        metadata: event.metadata
      } satisfies ContextItem;
    });

    return { items, warnings };
  }
}
