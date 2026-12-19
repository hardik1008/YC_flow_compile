import {
  CandidateTaskSchema,
  CompiledPromptSchema,
  PredictedTaskSchema,
  type CompiledPrompt,
  type CompilePromptInput,
  type PredictedTask,
  type PredictionInput
} from "@compile/shared";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { Config } from "../config";
import type { ModelClient } from "./model-client";
import { COMPILE_PROMPT_SYSTEM, PREDICT_TASK_SYSTEM } from "./prompts";

const OpenAIPredictedTaskSchema = PredictedTaskSchema.extend({
  currentArtifactActivityId: z.string().nullable(),
  candidateTasks: z.array(CandidateTaskSchema)
});

const activityPayload = (input: PredictionInput) =>
  input.activity.map((event, index) => ({
    order: index + 1,
    id: event.id,
    timestamp: event.timestamp,
    application: event.application,
    pageType: event.pageType,
    title: event.title,
    url: event.url,
    selectedText: event.selectedText,
    extractedText: event.extractedText.slice(0, 8000),
    dwellMs: event.dwellMs,
    isCurrent: event.isCurrent,
    metadata: event.metadata
  }));

export class OpenAIModelClient implements ModelClient {
  readonly mode = "openai" as const;
  readonly modelName: string;
  private readonly qualityModel: string;
  private readonly client: OpenAI;

  constructor(config: Config) {
    if (!config.openAiApiKey) {
      throw new Error("OPENAI_API_KEY is required for OpenAIModelClient.");
    }
    this.client = new OpenAI({ apiKey: config.openAiApiKey });
    this.modelName = config.openAiModel;
    this.qualityModel = config.openAiQualityModel;
  }

  async predictTask(input: PredictionInput): Promise<PredictedTask> {
    const response = await this.client.responses.parse({
      model: this.modelName,
      reasoning: { effort: "low" },
      input: [
        { role: "developer", content: PREDICT_TASK_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            destination: input.destination,
            activity: activityPayload(input),
            userCorrection: input.userCorrection ?? null
          })
        }
      ],
      text: {
        format: zodTextFormat(
          OpenAIPredictedTaskSchema,
          "predicted_task"
        )
      }
    });
    if (!response.output_parsed) {
      throw new Error("The prediction model returned no structured output.");
    }
    const parsed = OpenAIPredictedTaskSchema.parse(response.output_parsed);
    const {
      currentArtifactActivityId,
      candidateTasks,
      ...requiredFields
    } = parsed;
    return PredictedTaskSchema.parse({
      ...requiredFields,
      ...(currentArtifactActivityId
        ? { currentArtifactActivityId }
        : {}),
      ...(candidateTasks.length ? { candidateTasks } : {})
    });
  }

  async compilePrompt(input: CompilePromptInput): Promise<CompiledPrompt> {
    const response = await this.client.responses.parse({
      model: this.modelName,
      reasoning: { effort: "low" },
      input: [
        { role: "developer", content: COMPILE_PROMPT_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            prediction: input.prediction,
            contextItems: input.context
              .filter((item) => !input.removedSourceIds.includes(item.id))
              .map((item) => ({
                id: item.id,
                sourceName: item.sourceName,
                title: item.title,
                url: item.url,
                excerpt: item.excerpt,
                reasonSelected: item.reasonSelected
              }))
          })
        }
      ],
      text: {
        format: zodTextFormat(CompiledPromptSchema, "compiled_prompt")
      }
    });
    if (!response.output_parsed) {
      throw new Error("The compiler model returned no structured output.");
    }
    return CompiledPromptSchema.parse(response.output_parsed);
  }

  getModelForQualityMode(mode: "fast" | "quality") {
    return mode === "quality" ? this.qualityModel : this.modelName;
  }
}
