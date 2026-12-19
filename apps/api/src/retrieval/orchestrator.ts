import {
  CONTEXT_BUDGET,
  type CompileSessionRequest,
  type ContextItem,
  type PredictedTask
} from "@compile/shared";
import { applyDiversity, enforceContextBudget, type RankedItem } from "./diversity";
import {
  type ContextProvider,
  type ProviderKind,
  toProviderResult
} from "./provider";

/** PRD §19.4 heuristic ranking weights. */
const score = (item: ContextItem) =>
  item.relevanceScore * 0.5 +
  item.authorityScore * 0.2 +
  item.recencyScore * 0.1 +
  (item.reasonSelected.startsWith("Explicitly selected by the user") ? 0.1 : 0) +
  (item.reasonSelected.startsWith("Current artifact for the predicted task")
    ? 0.1
    : 0);

export class RetrievalOrchestrator {
  constructor(private readonly providers: ContextProvider[]) {}

  get enabledProviderIds() {
    return this.providers
      .filter((provider) => provider.isEnabled())
      .map((provider) => provider.id);
  }

  providerIdsOfKind(kind: ProviderKind) {
    return this.providers
      .filter((provider) => provider.isEnabled() && provider.kind === kind)
      .map((provider) => provider.id);
  }

  async retrieve(
    prediction: PredictedTask,
    request: CompileSessionRequest
  ): Promise<{ context: ContextItem[]; warnings: string[] }> {
    const settled = await Promise.allSettled(
      prediction.retrievalRequests.map(async (retrievalRequest) => {
        const provider = this.providers.find(
          (candidate) =>
            candidate.isEnabled() && candidate.canHandle(retrievalRequest)
        );
        if (!provider) {
          return {
            providerId: "none",
            items: [] as ContextItem[],
            warnings: [
              `No enabled provider could handle ${retrievalRequest.source}.`
            ]
          };
        }
        const result = toProviderResult(
          await provider.retrieve(retrievalRequest, request, prediction)
        );
        return {
          providerId: provider.id,
          items: result.items,
          warnings: result.warnings ?? []
        };
      })
    );

    const warnings: string[] = [];
    const collected: { item: ContextItem; providerId: string }[] = [];
    for (const result of settled) {
      if (result.status === "rejected") {
        warnings.push(
          `An optional context provider failed: ${
            result.reason instanceof Error
              ? result.reason.message
              : "unknown error"
          }`
        );
        continue;
      }
      for (const item of result.value.items) {
        collected.push({ item, providerId: result.value.providerId });
      }
      warnings.push(...result.value.warnings);
    }

    // The same page can arrive from more than one provider — an observed
    // GitHub page is both recent activity and a GitHub artifact. Keep the
    // better-scoring version.
    const deduped = new Map<string, RankedItem>();
    for (const { item, providerId } of collected) {
      const candidate: RankedItem = { item, providerId, score: score(item) };
      const existing = deduped.get(item.id);
      if (!existing || candidate.score > existing.score) {
        deduped.set(item.id, candidate);
      }
    }

    const maxItems =
      request.options?.maxContextItems ?? CONTEXT_BUDGET.contextItems;
    const ranked = [...deduped.values()].sort((a, b) => b.score - a.score);
    const diverse = applyDiversity(ranked, {
      maxItems,
      ...(prediction.currentArtifactActivityId
        ? { currentArtifactId: prediction.currentArtifactActivityId }
        : {})
    });

    // The current artifact always leads the compiled prompt.
    const currentIndex = diverse.findIndex(
      (item) => item.activityId === prediction.currentArtifactActivityId
    );
    if (currentIndex > 0) {
      const [current] = diverse.splice(currentIndex, 1);
      if (current) diverse.unshift(current);
    }

    const context = enforceContextBudget(
      diverse,
      prediction.currentArtifactActivityId
    );
    return { context, warnings };
  }
}
