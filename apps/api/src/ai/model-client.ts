import type {
  CompiledPrompt,
  CompilePromptInput,
  ModelMode,
  PredictedTask,
  PredictionInput
} from "@compile/shared";

export interface ModelClient {
  readonly mode: ModelMode;
  readonly modelName: string;
  predictTask(input: PredictionInput): Promise<PredictedTask>;
  compilePrompt(input: CompilePromptInput): Promise<CompiledPrompt>;
}
