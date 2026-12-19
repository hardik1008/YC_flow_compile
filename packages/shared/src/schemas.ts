import { z } from "zod";

export const ApplicationTypeSchema = z.enum([
  "slack",
  "github",
  "chatgpt",
  "claude",
  "docs",
  "web",
  "other"
]);

export const ActivityMetadataValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string())
]);

export const ActivityEventSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  timestamp: z.number().int().nonnegative(),
  tabId: z.number().int().optional(),
  application: ApplicationTypeSchema,
  pageType: z.string().min(1),
  url: z.string().min(1),
  normalizedUrl: z.string().min(1),
  title: z.string(),
  extractedText: z.string(),
  selectedText: z.string().optional(),
  metadata: z.record(z.string(), ActivityMetadataValueSchema),
  dwellMs: z.number().nonnegative().optional(),
  isCurrent: z.boolean()
});

export const DesiredOutputSchema = z.enum([
  "analysis",
  "writing",
  "coding",
  "research",
  "decision",
  "planning",
  "communication",
  "unknown"
]);

export const RetrievalSourceSchema = z.enum([
  "recent_activity",
  "github",
  "slack",
  "company_data",
  "public_web"
]);

export const RetrievalRequestSchema = z.object({
  source: RetrievalSourceSchema,
  query: z.string(),
  reason: z.string(),
  required: z.boolean()
});

export const EntitySchema = z.object({
  name: z.string(),
  type: z.enum([
    "company",
    "person",
    "project",
    "artifact",
    "topic",
    "unknown"
  ])
});

export const CandidateTaskSchema = z.object({
  task: z.string(),
  confidence: z.number().min(0).max(1)
});

export const PredictedTaskSchema = z.object({
  task: z.string(),
  likelyGoal: z.string(),
  desiredOutput: DesiredOutputSchema,
  currentArtifactActivityId: z.string().optional(),
  entities: z.array(EntitySchema),
  informationNeeds: z.array(z.string()),
  relevantActivityIds: z.array(z.string()),
  irrelevantActivityIds: z.array(z.string()),
  retrievalRequests: z.array(RetrievalRequestSchema),
  confidence: z.number().min(0).max(1),
  confidenceExplanation: z.string(),
  abstain: z.boolean(),
  candidateTasks: z.array(CandidateTaskSchema).optional()
});

export const ContextItemSchema = z.object({
  id: z.string(),
  sourceType: z.enum([
    "activity",
    "slack_message",
    "github_issue",
    "github_pull_request",
    "github_diff",
    "company_profile",
    "web_page"
  ]),
  sourceName: z.string(),
  title: z.string(),
  url: z.string().optional(),
  author: z.string().optional(),
  timestamp: z.string().optional(),
  excerpt: z.string(),
  fullText: z.string().optional(),
  activityId: z.string().optional(),
  query: z.string().optional(),
  relevanceScore: z.number().min(0).max(1),
  authorityScore: z.number().min(0).max(1),
  recencyScore: z.number().min(0).max(1),
  reasonSelected: z.string(),
  metadata: z.record(z.string(), z.unknown())
});

export const CompiledPromptSchema = z.object({
  title: z.string(),
  task: z.string(),
  goal: z.string(),
  promptText: z.string().min(1),
  sourceIdsUsed: z.array(z.string()),
  omittedSourceIds: z.array(z.string()),
  unresolvedQuestions: z.array(z.string()),
  assumptions: z.array(z.string()),
  qualityNotes: z.array(z.string())
});

export const CompileOptionsSchema = z.object({
  includeExternalCompanyData: z.boolean().default(false),
  maxContextItems: z.number().int().min(1).max(12).default(8),
  qualityMode: z.enum(["fast", "quality"]).default("fast")
});

export const CompileSessionRequestSchema = z.object({
  sessionId: z.string().min(1),
  activity: z.array(ActivityEventSchema).min(1).max(50),
  destination: z.enum(["chatgpt", "claude", "clipboard", "other"]),
  userCorrection: z.string().max(2000).optional(),
  removedSourceIds: z.array(z.string()).optional(),
  options: CompileOptionsSchema.optional()
});

export const CompileRequestSchema = z.object({
  sessionId: z.string().min(1),
  prediction: PredictedTaskSchema,
  activity: z.array(ActivityEventSchema).min(1).max(50),
  removedSourceIds: z.array(z.string()).optional(),
  options: CompileOptionsSchema.optional()
});

export const FeedbackRequestSchema = z.object({
  sessionId: z.string().min(1),
  predictionCorrect: z.boolean(),
  userCorrection: z.string().max(2000).optional(),
  removedSourceIds: z.array(z.string()).optional()
});

export const CompileSessionResponseSchema = z.object({
  state: z.enum(["prompt_ready", "low_confidence"]),
  prediction: PredictedTaskSchema,
  context: z.array(ContextItemSchema),
  compiledPrompt: CompiledPromptSchema.optional(),
  timing: z.object({
    predictionMs: z.number(),
    retrievalMs: z.number(),
    compilationMs: z.number(),
    totalMs: z.number()
  }),
  warnings: z.array(z.string()).default([]),
  modelMode: z.enum(["openai", "heuristic"])
});

export const PageExtractionSchema = z.object({
  application: ApplicationTypeSchema,
  pageType: z.string(),
  title: z.string(),
  url: z.string(),
  canonicalUrl: z.string().optional(),
  extractedText: z.string(),
  selectedText: z.string().optional(),
  metadata: z.record(z.string(), ActivityMetadataValueSchema)
});

export const ExtensionSessionSchema = z.object({
  sessionId: z.string(),
  state: z.enum([
    "paused",
    "observing",
    "possible_task",
    "predicting",
    "retrieving",
    "compiling",
    "prompt_ready",
    "low_confidence",
    "error"
  ]),
  paused: z.boolean(),
  activity: z.array(ActivityEventSchema),
  response: CompileSessionResponseSchema.optional(),
  error: z.string().optional(),
  lastFingerprint: z.string().optional(),
  updatedAt: z.number()
});
