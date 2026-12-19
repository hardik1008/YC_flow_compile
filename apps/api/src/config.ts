import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({
  path: [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env")
  ],
  quiet: true
});

const bool = (value: string | undefined, fallback = false) =>
  value === undefined ? fallback : value.toLowerCase() === "true";

const int = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export type Config = {
  port: number;
  corsOrigin: string;
  openAiApiKey?: string;
  openAiModel: string;
  openAiQualityModel: string;
  allowHeuristicFallback: boolean;
  enableCrustData: boolean;
  enableSlackSearch: boolean;
  enableGitHubApi: boolean;
  enableStaticKnowledge: boolean;
  enableHexclave: boolean;
  hexclaveProjectId?: string;
  hexclaveSecretServerKey?: string;
  gitHubToken?: string;
  slackBotToken?: string;
  crustDataApiKey?: string;
  crustDataApiVersion: string;
  staticKnowledgeDir: string;
  sessionTtlMinutes: number;
  maxActivityEvents: number;
  maxContextItems: number;
};

export const loadConfig = (
  env: NodeJS.ProcessEnv = process.env
): Config => ({
  port: int(env.PORT, 8787),
  corsOrigin: env.CORS_ORIGIN ?? "*",
  ...(env.OPENAI_API_KEY ? { openAiApiKey: env.OPENAI_API_KEY } : {}),
  openAiModel: env.OPENAI_MODEL ?? "gpt-5.6-luna",
  openAiQualityModel: env.OPENAI_QUALITY_MODEL ?? "gpt-5.6-terra",
  allowHeuristicFallback: bool(env.ALLOW_HEURISTIC_MODEL_FALLBACK, true),
  enableCrustData: bool(env.ENABLE_CRUSTDATA),
  enableSlackSearch: bool(env.ENABLE_SLACK_SEARCH),
  enableGitHubApi: bool(env.ENABLE_GITHUB_API),
  enableStaticKnowledge: bool(env.ENABLE_STATIC_KNOWLEDGE),
  enableHexclave: bool(env.ENABLE_HEXCLAVE),
  ...(env.HEXCLAVE_PROJECT_ID
    ? { hexclaveProjectId: env.HEXCLAVE_PROJECT_ID }
    : {}),
  ...(env.HEXCLAVE_SECRET_SERVER_KEY
    ? { hexclaveSecretServerKey: env.HEXCLAVE_SECRET_SERVER_KEY }
    : {}),
  ...(env.GITHUB_TOKEN ? { gitHubToken: env.GITHUB_TOKEN } : {}),
  ...(env.SLACK_BOT_TOKEN ? { slackBotToken: env.SLACK_BOT_TOKEN } : {}),
  ...(env.CRUSTDATA_API_KEY ? { crustDataApiKey: env.CRUSTDATA_API_KEY } : {}),
  crustDataApiVersion: env.CRUSTDATA_API_VERSION ?? "2025-11-01",
  staticKnowledgeDir:
    env.STATIC_KNOWLEDGE_DIR ?? resolve(process.cwd(), "../../demo/data"),
  sessionTtlMinutes: int(env.SESSION_TTL_MINUTES, 30),
  maxActivityEvents: int(env.MAX_ACTIVITY_EVENTS, 12),
  maxContextItems: int(env.MAX_CONTEXT_ITEMS, 8)
});
