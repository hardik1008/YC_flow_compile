import type { ActivityEvent } from "@compile/shared";

const base = (
  overrides: Partial<ActivityEvent> &
    Pick<ActivityEvent, "id" | "application" | "pageType" | "title" | "url">
): ActivityEvent => ({
  sessionId: "test-session",
  timestamp: Date.now(),
  normalizedUrl: overrides.url,
  extractedText: "",
  metadata: {},
  isCurrent: false,
  ...overrides
});

export const engineeringActivity: ActivityEvent[] = [
  base({
    id: "slack-privacy",
    application: "slack",
    pageType: "thread",
    title: "Call analytics — launch decisions",
    url: "http://localhost:4173/workspace/call-analytics",
    selectedText:
      "PII must be redacted before any transcript data is persisted. Raw transcript data may exist for debugging for no more than seven days. Derived aggregate metrics can be retained for thirty days.",
    extractedText:
      "For the first release, we need account-level usage, duration, sentiment, and topic analytics. The product requirement does not require us to keep raw transcript bodies.",
    timestamp: 1
  }),
  base({
    id: "issue-1",
    application: "github",
    pageType: "issue",
    title: "Add account-level call analytics",
    url: "https://github.com/demo/compile-demo-company/issues/1",
    extractedText:
      "Aggregate metrics by account. Support sentiment and topic summaries. Raw transcript retention is not a product requirement.",
    timestamp: 2
  }),
  base({
    id: "pr-a",
    application: "github",
    pageType: "pull_request",
    title: "Persist transcript records for analytics",
    url: "https://github.com/demo/compile-demo-company/pull/4",
    extractedText:
      "Adds transcript_records with raw transcript body and analytics calculation. No deletion job is included.",
    timestamp: 3,
    isCurrent: true
  })
];

export const writingActivity: ActivityEvent[] = [
  base({
    id: "customer-channel",
    application: "slack",
    pageType: "channel",
    title: "Acme Health migration update",
    url: "http://localhost:4173/workspace/customer-updates",
    extractedText:
      "Acme Health expected migration on August 1. Their concern is missing call records from a rushed migration.",
    timestamp: 1
  }),
  base({
    id: "roadmap",
    application: "docs",
    pageType: "roadmap",
    title: "Q3 analytics launch roadmap",
    url: "http://localhost:4173/workspace/q3-roadmap",
    extractedText:
      "Migration testing needs two more weeks. The approved revised target is August 15, 2026.",
    timestamp: 2
  }),
  base({
    id: "release-notes",
    application: "docs",
    pageType: "release_notes",
    title: "July account analytics release notes",
    url: "http://localhost:4173/workspace/july-release-notes",
    extractedText:
      "Core account analytics is complete. Data migration verification remains in progress.",
    timestamp: 3,
    isCurrent: true
  })
];

export const unrelatedActivity: ActivityEvent[] = [
  base({
    id: "weather",
    application: "web",
    pageType: "article",
    title: "Weekend weather forecast",
    url: "https://example.com/weather",
    extractedText: "Sunny skies with coastal fog in the evening.",
    timestamp: 1
  }),
  base({
    id: "recipe",
    application: "web",
    pageType: "article",
    title: "A recipe for sourdough pancakes",
    url: "https://example.org/recipe",
    extractedText: "Mix starter, flour, milk, and eggs before cooking.",
    timestamp: 2
  }),
  base({
    id: "github-home",
    application: "github",
    pageType: "repository",
    title: "GitHub dashboard",
    url: "https://github.com/",
    extractedText: "Recently updated repositories and activity.",
    timestamp: 3,
    isCurrent: true
  })
];
