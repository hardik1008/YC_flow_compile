import type { z } from "zod";
import type {
  ActivityEventSchema,
  ApplicationTypeSchema,
  CompiledPromptSchema,
  CompileRequestSchema,
  CompileSessionRequestSchema,
  CompileSessionResponseSchema,
  ContextItemSchema,
  DesiredOutputSchema,
  ExtensionSessionSchema,
  FeedbackRequestSchema,
  PageExtractionSchema,
  PredictedTaskSchema,
  RetrievalRequestSchema,
  RetrievalSourceSchema
} from "./schemas";

export type ApplicationType = z.infer<typeof ApplicationTypeSchema>;
export type ActivityEvent = z.infer<typeof ActivityEventSchema>;
export type DesiredOutput = z.infer<typeof DesiredOutputSchema>;
export type RetrievalSource = z.infer<typeof RetrievalSourceSchema>;
export type RetrievalRequest = z.infer<typeof RetrievalRequestSchema>;
export type PredictedTask = z.infer<typeof PredictedTaskSchema>;
export type ContextItem = z.infer<typeof ContextItemSchema>;
export type CompiledPrompt = z.infer<typeof CompiledPromptSchema>;
export type CompileSessionRequest = z.infer<typeof CompileSessionRequestSchema>;
export type CompileRequest = z.infer<typeof CompileRequestSchema>;
export type FeedbackRequest = z.infer<typeof FeedbackRequestSchema>;
export type CompileSessionResponse = z.infer<typeof CompileSessionResponseSchema>;
export type PageExtraction = z.infer<typeof PageExtractionSchema>;
export type ExtensionSession = z.infer<typeof ExtensionSessionSchema>;

export type ModelMode = "openai" | "heuristic";

export type PredictionInput = {
  sessionId: string;
  destination: CompileSessionRequest["destination"];
  activity: ActivityEvent[];
  userCorrection?: string;
};

export type CompilePromptInput = {
  sessionId: string;
  prediction: PredictedTask;
  context: ContextItem[];
  removedSourceIds: string[];
};
