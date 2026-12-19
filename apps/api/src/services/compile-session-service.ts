import {
  CONFIDENCE,
  type CompileRequest,
  type CompileSessionRequest,
  type CompileSessionResponse,
  type PredictedTask
} from "@compile/shared";
import type { ModelClient } from "../ai/model-client";
import type { ResilientModelClient } from "../ai/resilient-model-client";
import type { RetrievalOrchestrator } from "../retrieval/orchestrator";

const elapsed = (start: number) => performance.now() - start;

export class CompileSessionService {
  constructor(
    private readonly model: ModelClient,
    private readonly retrieval: RetrievalOrchestrator
  ) {}

  private modelMode() {
    const resilient = this.model as Partial<ResilientModelClient>;
    return resilient.activeMode ?? this.model.mode;
  }

  async predict(request: CompileSessionRequest) {
    return this.model.predictTask({
      sessionId: request.sessionId,
      destination: request.destination,
      activity: request.activity,
      ...(request.userCorrection
        ? { userCorrection: request.userCorrection }
        : {})
    });
  }

  async compile(
    request: CompileRequest
  ): Promise<Pick<CompileSessionResponse, "context" | "compiledPrompt" | "warnings">> {
    const compileSessionRequest: CompileSessionRequest = {
      sessionId: request.sessionId,
      destination: "other",
      activity: request.activity,
      ...(request.removedSourceIds
        ? { removedSourceIds: request.removedSourceIds }
        : {}),
      ...(request.options ? { options: request.options } : {})
    };
    const { context, warnings } = await this.retrieval.retrieve(
      request.prediction,
      compileSessionRequest
    );
    const compiledPrompt = await this.model.compilePrompt({
      sessionId: request.sessionId,
      prediction: request.prediction,
      context,
      removedSourceIds: request.removedSourceIds ?? []
    });
    return { context, compiledPrompt, warnings };
  }

  async run(request: CompileSessionRequest): Promise<CompileSessionResponse> {
    const totalStart = performance.now();
    const predictionStart = performance.now();
    const prediction = await this.predict(request);
    const predictionMs = elapsed(predictionStart);

    if (
      prediction.abstain ||
      prediction.confidence < CONFIDENCE.SHOW_CANDIDATES
    ) {
      return {
        state: "low_confidence",
        prediction,
        context: [],
        timing: {
          predictionMs,
          retrievalMs: 0,
          compilationMs: 0,
          totalMs: elapsed(totalStart)
        },
        warnings: [],
        modelMode: this.modelMode()
      };
    }

    const retrievalStart = performance.now();
    const { context, warnings } = await this.retrieval.retrieve(
      prediction,
      request
    );
    const retrievalMs = elapsed(retrievalStart);
    const compilationStart = performance.now();
    const compiledPrompt = await this.model.compilePrompt({
      sessionId: request.sessionId,
      prediction,
      context,
      removedSourceIds: request.removedSourceIds ?? []
    });
    const compilationMs = elapsed(compilationStart);

    return {
      state: "prompt_ready",
      prediction,
      context,
      compiledPrompt,
      timing: {
        predictionMs,
        retrievalMs,
        compilationMs,
        totalMs: elapsed(totalStart)
      },
      warnings,
      modelMode: this.modelMode()
    };
  }

  async recompileWithPrediction(
    request: CompileSessionRequest,
    prediction: PredictedTask
  ) {
    return this.compile({
      sessionId: request.sessionId,
      prediction,
      activity: request.activity,
      ...(request.removedSourceIds
        ? { removedSourceIds: request.removedSourceIds }
        : {}),
      ...(request.options ? { options: request.options } : {})
    });
  }
}
