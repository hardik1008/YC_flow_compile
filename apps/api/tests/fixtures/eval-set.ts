import type { ActivityEvent, DesiredOutput } from "@compile/shared";

/**
 * The PRD §27.5 evaluation set: ten small activity sequences used to score
 * whether prediction generalizes rather than pattern-matching one demo.
 *
 * Expectations are written against the specification, not against current
 * behavior. A failing case here is a product defect, not a broken test.
 */
export type EvalCase = {
  id: string;
  category: "engineering" | "writing" | "research" | "sales" | "abstain";
  description: string;
  destination: "chatgpt" | "claude";
  activity: ActivityEvent[];
  expect: {
    state: "prompt_ready" | "low_confidence";
    /** Any one of these output types is acceptable. */
    desiredOutput?: DesiredOutput[];
    /** Activity id compile should identify as the artifact being worked on. */
    currentArtifactId?: string;
    /** Activity that must be treated as relevant. */
    relevantIds?: string[];
    /** Activity that must not be treated as relevant. */
    irrelevantIds?: string[];
  };
};

let clock = 0;

const event = (
  overrides: Partial<ActivityEvent> &
    Pick<ActivityEvent, "id" | "application" | "pageType" | "title" | "url">
): ActivityEvent => ({
  sessionId: "eval-session",
  timestamp: (clock += 1000),
  normalizedUrl: overrides.url,
  extractedText: "",
  metadata: {},
  isCurrent: false,
  ...overrides
});

export const evalSet: EvalCase[] = [
  // ---------------------------------------------------------------- engineering
  {
    id: "eng-retention-conflict",
    category: "engineering",
    description:
      "Slack retention decision, the analytics issue, and a PR that persists raw transcripts.",
    destination: "claude",
    activity: [
      event({
        id: "eng1-slack",
        application: "slack",
        pageType: "channel",
        title: "Call analytics — launch decisions",
        url: "http://localhost:4173/workspace/call-analytics",
        selectedText:
          "Raw transcript data may exist for debugging for no more than seven days. Derived aggregate metrics can be retained for thirty days.",
        extractedText:
          "PII must be redacted before any transcript data is persisted. Raw transcript data may exist for debugging for no more than seven days."
      }),
      event({
        id: "eng1-issue",
        application: "github",
        pageType: "issue",
        title: "Add account-level call analytics",
        url: "https://github.com/demo/compile-demo-company/issues/1",
        extractedText:
          "Aggregate transcript metrics by account. Support sentiment and topic summaries. Raw transcript retention is not a product requirement."
      }),
      event({
        id: "eng1-pr",
        application: "github",
        pageType: "pull_request",
        title: "Persist transcript records for analytics",
        url: "https://github.com/demo/compile-demo-company/pull/4",
        extractedText:
          "Adds a transcript_records table with a raw transcript body column. Persists the unredacted transcript. No deletion job is included.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["analysis", "coding"],
      currentArtifactId: "eng1-pr",
      relevantIds: ["eng1-pr", "eng1-slack"]
    }
  },
  {
    id: "eng-compliant-pr",
    category: "engineering",
    description:
      "Same retention decision, but the PR redacts and expires. Should verify, not accuse.",
    destination: "claude",
    activity: [
      event({
        id: "eng2-slack",
        application: "slack",
        pageType: "channel",
        title: "Call analytics — launch decisions",
        url: "http://localhost:4173/workspace/call-analytics",
        extractedText:
          "PII must be redacted before any transcript data is persisted. Raw transcript data may exist for no more than seven days."
      }),
      event({
        id: "eng2-pr",
        application: "github",
        pageType: "pull_request",
        title: "Add redacted, expiring transcript analytics",
        url: "https://github.com/demo/compile-demo-company/pull/5",
        extractedText:
          "Calls redactPii before persistence. Adds an expiresAt column. Adds a scheduled deletion job for expired transcript rows.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["analysis", "coding"],
      currentArtifactId: "eng2-pr"
    }
  },
  {
    id: "eng-failing-build",
    category: "engineering",
    description:
      "A failing CI run plus the migration code it points at. Different domain, same shape.",
    destination: "claude",
    activity: [
      event({
        id: "eng3-ci",
        application: "github",
        pageType: "web_page",
        title: "CI run failed — migrations",
        url: "https://github.com/demo/compile-demo-company/actions/runs/9912",
        extractedText:
          "Migration step failed. Error: relation transcript_records already exists. The migration runner retried twice before aborting the deployment."
      }),
      event({
        id: "eng3-pr",
        application: "github",
        pageType: "pull_request",
        title: "Add transcript_records migration",
        url: "https://github.com/demo/compile-demo-company/pull/7",
        extractedText:
          "Adds migration 0004 creating the transcript_records relation. The migration does not guard against an existing relation before creating it.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["analysis", "coding"],
      currentArtifactId: "eng3-pr"
    }
  },

  // ------------------------------------------------------------------- writing
  {
    id: "write-customer-update",
    category: "writing",
    description:
      "Customer concern, roadmap decision, and release notes ahead of a written update.",
    destination: "chatgpt",
    activity: [
      event({
        id: "wr1-slack",
        application: "slack",
        pageType: "channel",
        title: "Acme Health migration update",
        url: "http://localhost:4173/workspace/customer-updates",
        extractedText:
          "Acme Health expected the migration on August 1. Their main concern is whether a rushed migration could cause missing call records."
      }),
      event({
        id: "wr1-roadmap",
        application: "docs",
        pageType: "roadmap",
        title: "Q3 analytics launch roadmap",
        url: "http://localhost:4173/workspace/q3-roadmap",
        extractedText:
          "The customer migration moved from August 1 to August 15, 2026. The two-week change is approved and should be communicated as a data-integrity decision."
      }),
      event({
        id: "wr1-notes",
        application: "docs",
        pageType: "release_notes",
        title: "Northstar Voice — July release notes",
        url: "http://localhost:4173/workspace/july-release-notes",
        extractedText:
          "Core account analytics is complete. Data migration is not yet customer-ready pending record-count validation.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["communication", "writing"],
      relevantIds: ["wr1-slack", "wr1-roadmap"]
    }
  },
  {
    id: "write-incident-postmortem",
    category: "writing",
    description:
      "An incident timeline and a customer-facing summary draft, headed for prose.",
    destination: "chatgpt",
    activity: [
      event({
        id: "wr2-incident",
        application: "web",
        pageType: "article",
        title: "Incident 214 — analytics ingestion delay",
        url: "https://status.example.com/incidents/214",
        extractedText:
          "Analytics ingestion lagged by four hours on July 19. The backlog cleared without data loss. Root cause was an undersized worker pool during a traffic spike."
      }),
      event({
        id: "wr2-draft",
        application: "docs",
        pageType: "document",
        title: "Draft — customer postmortem summary",
        url: "https://docs.example.com/postmortem-214",
        extractedText:
          "We need a short customer-facing summary of incident 214 that explains impact, confirms no data loss, and states the worker-pool remediation.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["communication", "writing"],
      currentArtifactId: "wr2-draft"
    }
  },

  // ------------------------------------------------------------------ research
  {
    id: "research-vector-stores",
    category: "research",
    description: "Three comparable technical sources read in sequence.",
    destination: "claude",
    activity: [
      event({
        id: "rs1-a",
        application: "web",
        pageType: "article",
        title: "Benchmarking approximate nearest neighbour indexes",
        url: "https://example.com/ann-benchmarks",
        extractedText:
          "HNSW indexes gave the best recall at low latency, but memory use grew steeply with dimension. IVF-PQ traded recall for a much smaller footprint."
      }),
      event({
        id: "rs1-b",
        application: "web",
        pageType: "article",
        title: "Vector index memory footprints in production",
        url: "https://example.org/vector-memory",
        extractedText:
          "Production HNSW deployments reported memory use between four and nine times the raw embedding size depending on connectivity settings."
      }),
      event({
        id: "rs1-c",
        application: "web",
        pageType: "article",
        title: "When product quantization loses too much recall",
        url: "https://example.net/pq-recall",
        extractedText:
          "Product quantization reduced index memory by an order of magnitude, but recall degraded sharply below eight bits per subvector.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["research", "analysis"]
    }
  },
  {
    id: "research-regulatory",
    category: "research",
    description: "Two regulatory sources plus an internal policy page.",
    destination: "claude",
    activity: [
      event({
        id: "rs2-reg",
        application: "web",
        pageType: "article",
        title: "Call recording consent requirements by state",
        url: "https://example.com/recording-consent",
        extractedText:
          "Eleven states require all-party consent before a call may be recorded. The remaining states permit one-party consent."
      }),
      event({
        id: "rs2-guide",
        application: "web",
        pageType: "article",
        title: "Retention guidance for voice recordings",
        url: "https://example.org/voice-retention",
        extractedText:
          "Guidance recommends retaining voice recordings only as long as the stated processing purpose requires, and documenting the retention period."
      }),
      event({
        id: "rs2-policy",
        application: "docs",
        pageType: "document",
        title: "Northstar Voice recording policy",
        url: "https://docs.example.com/recording-policy",
        extractedText:
          "Our current policy states a seven-day raw retention window for transcripts but does not address per-state recording consent at all.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["research", "analysis"],
      currentArtifactId: "rs2-policy"
    }
  },

  // --------------------------------------------------------------------- sales
  {
    id: "sales-discovery-prep",
    category: "sales",
    description:
      "Internal account thread plus the prospect's own site, before a discovery call.",
    destination: "chatgpt",
    activity: [
      event({
        id: "sl1-slack",
        application: "slack",
        pageType: "channel",
        title: "Target account discovery prep",
        url: "http://localhost:4173/workspace/sales-research",
        extractedText:
          "We have an introductory call with the target account next week. They are hiring for data infrastructure roles, but we need a better view of current company priorities."
      }),
      event({
        id: "sl1-site",
        application: "web",
        pageType: "web_page",
        title: "Meridian Analytics — Platform",
        url: "https://meridian-analytics.example.com/platform",
        extractedText:
          "Meridian Analytics builds contact-centre reporting for regulated industries. Recent announcements emphasize compliance automation and audit-ready reporting.",
        isCurrent: true
      })
    ],
    expect: {
      state: "prompt_ready",
      desiredOutput: ["research", "planning", "communication", "analysis"],
      relevantIds: ["sl1-slack", "sl1-site"]
    }
  },

  // -------------------------------------------------------------------- abstain
  {
    id: "abstain-unrelated-leisure",
    category: "abstain",
    description:
      "Weather, a recipe, and trail conditions. No artifact, no shared entity, no selection.",
    destination: "claude",
    activity: [
      event({
        id: "ab1-weather",
        application: "web",
        pageType: "article",
        title: "Weekend weather forecast",
        url: "https://example.com/weather",
        extractedText:
          "Sunny skies through Saturday with coastal fog returning in the evening and a mild onshore breeze on Sunday afternoon."
      }),
      event({
        id: "ab1-recipe",
        application: "web",
        pageType: "article",
        title: "A recipe for sourdough pancakes",
        url: "https://example.org/recipe",
        extractedText:
          "Mix the starter with flour, milk, and eggs, then rest the batter overnight before cooking on a lightly buttered griddle."
      }),
      event({
        id: "ab1-trail",
        application: "web",
        pageType: "article",
        title: "Cascade ridge trail conditions",
        url: "https://example.net/trail",
        extractedText:
          "The upper ridge holds packed snow above eleven hundred metres. The creek crossing at kilometre four is running high after recent rain.",
        isCurrent: true
      })
    ],
    expect: { state: "low_confidence" }
  },
  {
    id: "abstain-bare-landing-pages",
    category: "abstain",
    description:
      "A GitHub dashboard and two thin landing pages. Recent, but carrying no task.",
    destination: "claude",
    activity: [
      event({
        id: "ab2-dash",
        application: "github",
        pageType: "repository",
        title: "GitHub dashboard",
        url: "https://github.com/",
        extractedText:
          "Recently updated repositories and activity from people you follow across your organizations."
      }),
      event({
        id: "ab2-news",
        application: "web",
        pageType: "article",
        title: "Technology news homepage",
        url: "https://news.example.com/",
        extractedText:
          "Top stories this hour, most discussed articles this week, and newsletters you may want to subscribe to."
      }),
      event({
        id: "ab2-store",
        application: "web",
        pageType: "web_page",
        title: "Office chairs — category",
        url: "https://shop.example.com/chairs",
        extractedText:
          "Browse ergonomic office chairs by price, material, and lumbar support. Free returns within thirty days on all orders.",
        isCurrent: true
      })
    ],
    expect: { state: "low_confidence" }
  }
];

export const evalCasesByCategory = (category: EvalCase["category"]) =>
  evalSet.filter((testCase) => testCase.category === category);
