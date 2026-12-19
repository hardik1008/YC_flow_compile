import {
  CompileRequestSchema,
  CompileSessionRequestSchema,
  FeedbackRequestSchema
} from "@compile/shared";
import cors from "cors";
import express from "express";
import { HeuristicModelClient } from "./ai/heuristic-model-client";
import type { ModelClient } from "./ai/model-client";
import { OpenAIModelClient } from "./ai/openai-model-client";
import { ResilientModelClient } from "./ai/resilient-model-client";
import { type Config, loadConfig } from "./config";
import { errorHandler } from "./middleware/error-handler";
import { hexclaveAuth, createJwksVerifier } from "./middleware/hexclave-auth";
import { requestId } from "./middleware/request-id";
import { CrustDataProvider } from "./retrieval/crustdata-provider";
import { GitHubProvider } from "./retrieval/github-provider";
import { RetrievalOrchestrator } from "./retrieval/orchestrator";
import { SlackProvider } from "./retrieval/slack-provider";
import { StaticKnowledgeProvider } from "./retrieval/static-knowledge-provider";
import { RecentActivityProvider } from "./retrieval/recent-activity-provider";
import { CompileSessionService } from "./services/compile-session-service";

export type AppDependencies = {
  config?: Config;
  model?: ModelClient;
  /** Injected in tests so token verification needs no network. */
  verifyAccessToken?: (token: string) => Promise<string>;
};

export const createApp = (dependencies: AppDependencies = {}) => {
  const config = dependencies.config ?? loadConfig();
  const heuristic = new HeuristicModelClient();
  let model: ModelClient = dependencies.model ?? heuristic;

  if (!dependencies.model && config.openAiApiKey) {
    const openai = new OpenAIModelClient(config);
    model = config.allowHeuristicFallback
      ? new ResilientModelClient(openai, heuristic)
      : openai;
  }

  // PRD §22.3: the standalone paths are always registered; anything that
  // reaches outside the observed activity window is registered only when its
  // flag is on, so a disabled integration cannot appear in the UI or silently
  // change a compiled prompt.
  const retrieval = new RetrievalOrchestrator([
    new RecentActivityProvider(),
    new GitHubProvider(config),
    new SlackProvider(config),
    ...(config.enableStaticKnowledge
      ? [new StaticKnowledgeProvider(config)]
      : []),
    ...(config.enableCrustData
      ? [new CrustDataProvider(config)]
      : [])
  ]);
  const service = new CompileSessionService(model, retrieval);
  const app = express();

  app.disable("x-powered-by");
  app.use(requestId);
  app.use(
    cors({
      origin:
        config.corsOrigin === "*"
          ? true
          : config.corsOrigin.split(",").map((origin) => origin.trim())
    })
  );
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", (_request, response) => {
    response.json({
      status: "ok",
      model: model.modelName,
      modelMode: model.mode,
      // Providers that retrieve over the observed activity window.
      providers: retrieval.providerIdsOfKind("core"),
      // Providers that read already-captured page text for one application.
      pageProviders: retrieval.providerIdsOfKind("page"),
      // Flag-gated providers that reach outside the window (PRD §22.3).
      externalProviders: retrieval.providerIdsOfKind("optional"),
      optionalProviders: {
        githubApi: config.enableGitHubApi,
        slackSearch: config.enableSlackSearch,
        staticKnowledge: config.enableStaticKnowledge,
        crustdata: config.enableCrustData,
        hexclave: config.enableHexclave
      },
      auth: config.enableHexclave ? "hexclave" : "none"
    });
  });

  // Authentication guards the compile surface only: /health stays open so the
  // demo can show the integration is live without a token.
  if (config.enableHexclave) {
    const verify =
      dependencies.verifyAccessToken ?? createJwksVerifier(config);
    app.use(["/v1/predict", "/v1/compile", "/v1/compile-session", "/v1/feedback"],
      hexclaveAuth(verify));
  }

  app.post("/v1/predict", async (request, response, next) => {
    try {
      const body = CompileSessionRequestSchema.parse(request.body);
      const prediction = await service.predict(body);
      response.json({ prediction });
    } catch (error) {
      next(error);
    }
  });

  app.post("/v1/compile", async (request, response, next) => {
    try {
      const body = CompileRequestSchema.parse(request.body);
      const result = await service.compile(body);
      response.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post("/v1/compile-session", async (request, response, next) => {
    try {
      const body = CompileSessionRequestSchema.parse(request.body);
      const result = await service.run(body);
      response.status(result.state === "low_confidence" ? 200 : 200).json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post("/v1/feedback", (request, response, next) => {
    try {
      const body = FeedbackRequestSchema.parse(request.body);
      console.info("Feedback received", {
        requestId: response.locals.requestId,
        sessionId: body.sessionId,
        predictionCorrect: body.predictionCorrect,
        sourceRemovalCount: body.removedSourceIds?.length ?? 0
      });
      response.status(202).json({ accepted: true });
    } catch (error) {
      next(error);
    }
  });

  app.use(errorHandler);
  return app;
};
