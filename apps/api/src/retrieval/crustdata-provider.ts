import type {
  CompileSessionRequest,
  ContextItem,
  PredictedTask,
  RetrievalRequest
} from "@compile/shared";
import type { Config } from "../config";
import { compressText } from "./compression";
import type { ContextProvider, ProviderResult } from "./provider";

const API_TIMEOUT_MS = 5000;
const MAX_EXCERPT_CHARACTERS = 1800;

type EnrichedCompany = Record<string, unknown> & {
  company_name?: string;
  name?: string;
  domain?: string;
  description?: string;
};

/** Hosts that are never the subject of company research. */
const IGNORED_HOSTS =
  /(^|\.)(github\.com|slack\.com|chatgpt\.com|claude\.ai|google\.[a-z.]+|localhost)$/i;

export const hostOf = (url: string): string | undefined => {
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(
      /^www\./,
      ""
    );
  } catch {
    return undefined;
  }
};

const renderCompany = (company: EnrichedCompany): string => {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(company)) {
    if (value === null || value === undefined) continue;
    const label = key.replace(/_/g, " ");
    if (typeof value === "string" || typeof value === "number") {
      lines.push(`${label}: ${value}`);
    } else if (Array.isArray(value)) {
      const rendered = value
        .map((entry) =>
          typeof entry === "string" || typeof entry === "number"
            ? String(entry)
            : JSON.stringify(entry)
        )
        .slice(0, 8)
        .join(", ");
      if (rendered) lines.push(`${label}: ${rendered}`);
    } else if (typeof value === "object") {
      lines.push(`${label}: ${JSON.stringify(value)}`);
    }
  }
  return lines.join("\n");
};

/**
 * CrustData company enrichment (PRD §22.4).
 *
 * Registered only when ENABLE_CRUSTDATA is on, and only ever called for a
 * company-centric task with an identifiable domain. When the call fails or the
 * key is missing, the prompt is still compiled from observed context and a
 * warning explains that no external enrichment was applied — the provider
 * never invents substitute results and never throws.
 */
export class CrustDataProvider implements ContextProvider {
  readonly id = "public_web";
  readonly kind = "optional" as const;

  constructor(
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  isEnabled() {
    return this.config.enableCrustData;
  }

  canHandle(request: RetrievalRequest) {
    return request.source === "public_web";
  }

  async retrieve(
    request: RetrievalRequest,
    session: CompileSessionRequest,
    prediction: PredictedTask
  ): Promise<ProviderResult> {
    if (session.options?.includeExternalCompanyData === false) {
      return {
        items: [],
        warnings: ["External company enrichment is disabled for this session."]
      };
    }

    const domain = this.resolveDomain(session, prediction);
    if (!domain) {
      return {
        items: [],
        warnings: [
          "No company domain was observed, so external enrichment was skipped."
        ]
      };
    }

    if (!this.config.crustDataApiKey) {
      return {
        items: [],
        warnings: [
          `CRUSTDATA_API_KEY is not configured; ${domain} was not enriched and the prompt uses observed context only.`
        ]
      };
    }

    try {
      const companies = await this.enrich(domain);
      if (companies.length === 0) {
        return {
          items: [],
          warnings: [`CrustData returned no profile for ${domain}.`]
        };
      }
      return { items: companies.map((company) => this.toItem(company, domain, request)) };
    } catch (error) {
      return {
        items: [],
        warnings: [
          `CrustData enrichment failed for ${domain} (${
            error instanceof Error ? error.message : "unknown error"
          }); the prompt was compiled from observed context only.`
        ]
      };
    }
  }

  /** Prefer an explicitly predicted company, then the observed non-tool host. */
  private resolveDomain(
    session: CompileSessionRequest,
    prediction: PredictedTask
  ): string | undefined {
    const named = prediction.entities.find((entity) => entity.type === "company");
    if (named) {
      const host = hostOf(named.name);
      if (host?.includes(".")) return host;
    }
    const relevant = new Set(prediction.relevantActivityIds);
    const candidates = session.activity
      .filter((event) => relevant.has(event.id))
      .concat(session.activity);
    for (const event of candidates) {
      const host = hostOf(event.normalizedUrl || event.url);
      if (host && host.includes(".") && !IGNORED_HOSTS.test(host)) return host;
    }
    return undefined;
  }

  private async enrich(domain: string): Promise<EnrichedCompany[]> {
    const response = await this.fetchImpl(
      "https://api.crustdata.com/company/enrich",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Token ${this.config.crustDataApiKey}`,
          "x-api-version": this.config.crustDataApiVersion
        },
        body: JSON.stringify({
          domains: [domain],
          exact_match: true,
          fields: ["basic_info", "headcount", "funding", "hiring", "people"]
        }),
        signal: AbortSignal.timeout(API_TIMEOUT_MS)
      }
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as unknown;
    if (Array.isArray(payload)) return payload as EnrichedCompany[];
    if (payload && typeof payload === "object") {
      const record = payload as Record<string, unknown>;
      const companies = record.companies ?? record.data ?? record.results;
      if (Array.isArray(companies)) return companies as EnrichedCompany[];
      return [record as EnrichedCompany];
    }
    return [];
  }

  private toItem(
    company: EnrichedCompany,
    domain: string,
    request: RetrievalRequest
  ): ContextItem {
    const name = company.company_name ?? company.name ?? domain;
    const text = renderCompany(company);
    return {
      id: `crustdata-${company.domain ?? domain}`,
      sourceType: "company_profile",
      sourceName: "CrustData",
      title: `${name} — external company profile`,
      url: `https://${company.domain ?? domain}`,
      excerpt: compressText(text, MAX_EXCERPT_CHARACTERS),
      fullText: text,
      query: request.query,
      relevanceScore: 0.66,
      // External enrichment is current but is not internal company truth.
      authorityScore: 0.6,
      recencyScore: 0.8,
      reasonSelected: "External company profile requested for this task",
      metadata: { provider: "crustdata", domain: company.domain ?? domain }
    };
  }
}
