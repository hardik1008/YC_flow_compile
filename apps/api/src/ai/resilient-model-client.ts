import type {
  CompiledPrompt,
  CompilePromptInput,
  PredictedTask,
  PredictionInput
} from "@compile/shared";
import type { ModelClient } from "./model-client";

export class ResilientModelClient implements ModelClient {
  readonly mode: ModelClient["mode"];
  readonly modelName: string;
  private didFallback = false;

  constructor(
    private readonly primary: ModelClient,
    private readonly fallback: ModelClient
  ) {
    this.mode = primary.mode;
    this.modelName = primary.modelName;
  }

  get activeMode() {
    return this.didFallback ? this.fallback.mode : this.primary.mode;
  }

  async predictTask(input: PredictionInput): Promise<PredictedTask> {
    try {
      return await this.primary.predictTask(input);
    } catch (error) {
      this.didFallback = true;
      console.warn("Model prediction failed; using local fallback.", {
        message: error instanceof Error ? error.message : "Unknown model error"
      });
      return this.fallback.predictTask(input);
    }
  }

  async compilePrompt(input: CompilePromptInput): Promise<CompiledPrompt> {
    if (this.didFallback) return this.fallback.compilePrompt(input);
    try {
      return await this.primary.compilePrompt(input);
    } catch (error) {
      this.didFallback = true;
      console.warn("Model compilation failed; using local fallback.", {
        message: error instanceof Error ? error.message : "Unknown model error"
      });
      return this.fallback.compilePrompt(input);
    }
  }
}
