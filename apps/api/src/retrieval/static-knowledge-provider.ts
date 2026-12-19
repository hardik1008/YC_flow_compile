import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type {
  CompileSessionRequest,
  ContextItem,
  PredictedTask,
  RetrievalRequest
} from "@compile/shared";
import type { Config } from "../config";
import { queryTerms } from "./activity-context";
import { compressText } from "./compression";
import type { ContextProvider, ProviderResult } from "./provider";

type KnowledgeDocument = {
  id: string;
  title: string;
  text: string;
  path: string;
};

const MAX_DOCUMENTS = 4;
const MAX_EXCERPT_CHARACTERS = 1800;

const listJsonFiles = (directory: string): string[] => {
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) return listJsonFiles(full);
    return entry.isFile() && entry.name.endsWith(".json") ? [full] : [];
  });
};

/** Flatten arbitrary fixture JSON into readable text, keeping field labels. */
const flatten = (value: unknown, depth = 0): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => flatten(entry, depth + 1)).filter(Boolean).join("\n");
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !["id", "group", "color", "initials"].includes(key))
      .map(([key, entry]) => {
        const rendered = flatten(entry, depth + 1);
        if (!rendered) return "";
        return depth === 0 && key !== "title"
          ? `${key}: ${rendered}`
          : rendered;
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
};

const titleOf = (parsed: unknown, path: string) => {
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const record = parsed as Record<string, unknown>;
    for (const key of ["title", "label", "name"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  const file = path.split("/").pop() ?? path;
  return file.replace(/\.json$/, "").replace(/[-_]/g, " ");
};

/**
 * Static company-knowledge provider (PRD §19.2, §22.4 fallback).
 *
 * Flag-gated and offline: it reads the checked-in demo fixtures so a
 * company-aware task can be grounded without any external service. It answers
 * the `company_data` retrieval source and is registered only when
 * ENABLE_STATIC_KNOWLEDGE is on.
 */
export class StaticKnowledgeProvider implements ContextProvider {
  readonly id = "company_data";
  readonly kind = "optional" as const;

  constructor(private readonly config: Config) {}

  isEnabled() {
    return this.config.enableStaticKnowledge;
  }

  canHandle(request: RetrievalRequest) {
    return request.source === "company_data";
  }

  async retrieve(
    request: RetrievalRequest,
    _session: CompileSessionRequest,
    prediction: PredictedTask
  ): Promise<ProviderResult> {
    let documents: KnowledgeDocument[];
    try {
      documents = this.load();
    } catch (error) {
      return {
        items: [],
        warnings: [
          `Static company knowledge is unavailable (${
            error instanceof Error ? error.message : "unknown error"
          }); the prompt was compiled from observed activity only.`
        ]
      };
    }

    if (documents.length === 0) {
      return {
        items: [],
        warnings: [
          `No static knowledge fixtures were found in ${this.config.staticKnowledgeDir}.`
        ]
      };
    }

    const terms = new Set([
      ...queryTerms(request.query),
      ...prediction.entities.map((entity) => entity.name.toLowerCase())
    ]);

    const scored = documents
      .map((document) => {
        const haystack = `${document.title} ${document.text}`.toLowerCase();
        let matches = 0;
        for (const term of terms) if (haystack.includes(term)) matches += 1;
        return { document, score: terms.size ? matches / terms.size : 0 };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_DOCUMENTS);

    if (scored.length === 0) {
      return {
        items: [],
        warnings: [
          "No static company knowledge matched the predicted task; nothing was added."
        ]
      };
    }

    return {
      items: scored.map(({ document, score }) => ({
        id: `company-${document.id}`,
        sourceType: "company_profile",
        sourceName: "Company knowledge",
        title: document.title,
        excerpt: compressText(document.text, MAX_EXCERPT_CHARACTERS),
        fullText: document.text,
        query: request.query,
        relevanceScore: Math.min(1, 0.5 + score * 0.4),
        authorityScore: 0.7,
        // Static fixtures carry no timestamp; they are reference material,
        // not recent activity.
        recencyScore: 0.3,
        reasonSelected: "Internal company reference matching the predicted task",
        metadata: { staticKnowledgePath: document.path }
      })) satisfies ContextItem[]
    };
  }

  private load(): KnowledgeDocument[] {
    const directory = this.config.staticKnowledgeDir;
    if (!statSync(directory).isDirectory()) {
      throw new Error(`${directory} is not a directory`);
    }
    return listJsonFiles(directory).flatMap((path) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(readFileSync(path, "utf8"));
      } catch {
        // A malformed fixture is skipped, never fatal.
        return [];
      }
      const text = flatten(parsed).trim();
      if (!text) return [];
      return [
        {
          id: path.split("/").slice(-2).join("-").replace(/\.json$/, ""),
          title: titleOf(parsed, path),
          text,
          path
        }
      ];
    });
  }
}
