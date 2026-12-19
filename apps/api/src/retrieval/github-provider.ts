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
import { compressText } from "./compression";
import type { ContextProvider, ProviderResult } from "./provider";

type GitHubRef = { owner: string; repo: string; number: number; isPull: boolean };

type IssueResponse = {
  title?: string;
  body?: string;
  state?: string;
  user?: { login?: string };
  updated_at?: string;
  labels?: ({ name?: string } | string)[];
};

type FileResponse = { filename?: string; patch?: string };

const API_TIMEOUT_MS = 4000;
const MAX_PATCH_CHARACTERS = 1200;

/** github.com/<owner>/<repo>/(issues|pull)/<number> */
export const parseGitHubRef = (url: string): GitHubRef | undefined => {
  const match = /github\.com\/([^/]+)\/([^/]+)\/(issues|pull|pulls)\/(\d+)/i.exec(
    url
  );
  if (!match) return undefined;
  const [, owner, repo, kind, number] = match;
  if (!owner || !repo || !number) return undefined;
  return {
    owner,
    repo,
    number: Number(number),
    isPull: kind !== "issues"
  };
};

const isGitHubEvent = (event: ActivityEvent) =>
  event.application === "github" ||
  /(^|\/\/|\.)github\.com\//i.test(event.url) ||
  /(^|\/\/|\.)github\.com\//i.test(event.normalizedUrl);

const labelNames = (labels: IssueResponse["labels"]) =>
  (labels ?? [])
    .map((label) => (typeof label === "string" ? label : label?.name))
    .filter((name): name is string => Boolean(name));

/**
 * GitHub context provider (PRD §19.2, §22.5).
 *
 * The primary path uses GitHub page text that was already captured in the
 * activity window — no API call, no token, works offline. When
 * ENABLE_GITHUB_API is on, the REST API adds the full issue or pull-request
 * body and changed filenames on top of that. Enrichment failure is reported as
 * a warning and falls back to the visible text; it never throws.
 */
export class GitHubProvider implements ContextProvider {
  readonly id = "github";
  readonly kind = "page" as const;

  constructor(
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  isEnabled() {
    // The visible-page path needs nothing configured, so the provider is
    // always available; the API flag only controls enrichment.
    return true;
  }

  canHandle(request: RetrievalRequest) {
    return request.source === "github";
  }

  async retrieve(
    request: RetrievalRequest,
    session: CompileSessionRequest,
    prediction: PredictedTask
  ): Promise<ProviderResult> {
    const relevant = new Set(prediction.relevantActivityIds);
    // Only pages the prediction approved: a GitHub page the model judged
    // irrelevant must not re-enter through this provider (PRD §29 scenario 6).
    const events = session.activity.filter(
      (event) =>
        isGitHubEvent(event) &&
        !isRemoved(session, event) &&
        (relevant.size === 0 || relevant.has(event.id))
    );
    if (events.length === 0) {
      return {
        items: [],
        warnings: ["No GitHub page was observed in the recent activity window."]
      };
    }

    const newest = newestTimestampOf(session.activity);
    const items = events.map((event) =>
      this.toItem(event, {
        isCurrent: event.id === prediction.currentArtifactActivityId,
        isRelevant: relevant.has(event.id),
        queryScore: queryMatchScore(request.query, event),
        newest
      })
    );

    if (!this.config.enableGitHubApi) return { items };

    if (!this.config.gitHubToken) {
      return {
        items,
        warnings: [
          "GITHUB_TOKEN is not configured; using the visible GitHub page text."
        ]
      };
    }

    const warnings: string[] = [];
    const enriched = await Promise.all(
      items.map(async (item, index) => {
        const event = events[index];
        if (!event) return item;
        const ref = parseGitHubRef(event.url) ?? parseGitHubRef(event.normalizedUrl);
        if (!ref) return item;
        try {
          return await this.enrich(item, ref);
        } catch (error) {
          warnings.push(
            `GitHub API enrichment failed for ${ref.owner}/${ref.repo}#${ref.number} (${
              error instanceof Error ? error.message : "unknown error"
            }); using the visible page text.`
          );
          return item;
        }
      })
    );

    return { items: enriched, warnings };
  }

  private toItem(
    event: ActivityEvent,
    context: {
      isCurrent: boolean;
      isRelevant: boolean;
      queryScore: number;
      newest: number;
    }
  ): ContextItem {
    const relevance =
      0.62 +
      (context.isCurrent ? 0.15 : 0) +
      (context.isRelevant ? 0.1 : 0) +
      (event.selectedText ? 0.08 : 0) +
      context.queryScore * 0.15;

    return {
      id: activityItemId(event),
      sourceType: event.pageType.includes("pull_request")
        ? "github_pull_request"
        : event.pageType === "issue"
          ? "github_issue"
          : "activity",
      sourceName: "GitHub",
      title: event.title || event.normalizedUrl,
      url: event.url,
      excerpt: excerptFor(event, context.isCurrent),
      fullText: event.extractedText,
      activityId: event.id,
      relevanceScore: Math.min(1, relevance),
      authorityScore: 0.78,
      recencyScore: recencyScoreFor(event, context.newest),
      reasonSelected: context.isCurrent
        ? "Current artifact for the predicted task"
        : event.selectedText
          ? "Explicitly selected by the user"
          : "Visible GitHub artifact related to the predicted task",
      metadata: event.metadata
    };
  }

  private async enrich(item: ContextItem, ref: GitHubRef): Promise<ContextItem> {
    const issue = await this.request<IssueResponse>(
      `/repos/${ref.owner}/${ref.repo}/issues/${ref.number}`
    );

    const sections: string[] = [];
    if (issue.body?.trim()) sections.push(issue.body.trim());

    const metadata: ContextItem["metadata"] = {
      ...item.metadata,
      githubNumber: ref.number,
      githubRepository: `${ref.owner}/${ref.repo}`,
      ...(issue.state ? { githubState: issue.state } : {}),
      ...(labelNames(issue.labels).length
        ? { githubLabels: labelNames(issue.labels) }
        : {})
    };

    if (ref.isPull) {
      const files = await this.request<FileResponse[]>(
        `/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}/files?per_page=20`
      );
      const filenames = files
        .map((file) => file.filename)
        .filter((name): name is string => Boolean(name));
      if (filenames.length) {
        metadata.githubChangedFiles = filenames;
        sections.push(`Changed files:\n${filenames.join("\n")}`);
      }
      const patch = files
        .map((file) => (file.patch ? `--- ${file.filename}\n${file.patch}` : ""))
        .filter(Boolean)
        .join("\n\n");
      if (patch) {
        sections.push(
          `Patch excerpt:\n${compressText(patch, MAX_PATCH_CHARACTERS)}`
        );
      }
    }

    if (sections.length === 0) return { ...item, metadata };

    const body = sections.join("\n\n");
    return {
      ...item,
      title: issue.title?.trim() || item.title,
      ...(issue.user?.login ? { author: issue.user.login } : {}),
      ...(issue.updated_at ? { timestamp: issue.updated_at } : {}),
      excerpt: compressText(body, 3500),
      fullText: body,
      relevanceScore: Math.min(1, item.relevanceScore + 0.05),
      authorityScore: 0.88,
      reasonSelected: `${item.reasonSelected} (enriched via the GitHub API)`,
      metadata
    };
  }

  private async request<T>(path: string): Promise<T> {
    const response = await this.fetchImpl(`https://api.github.com${path}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${this.config.gitHubToken}`,
        "x-github-api-version": "2022-11-28"
      },
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  }
}
