import type {
  CompileSessionRequest,
  ContextItem,
  PredictedTask,
  RetrievalRequest
} from "@compile/shared";

/**
 * `core` providers work off the observed activity window, `page` providers read
 * already-captured text for a specific application, and `optional` providers
 * reach outside the window and are registered only when their flag is on
 * (PRD §22.3).
 */
export type ProviderKind = "core" | "page" | "optional";

export type ProviderResult = {
  items: ContextItem[];
  /**
   * Non-fatal problems worth surfacing. A provider reports a warning rather
   * than throwing: a failed optional enrichment must never fail the compile
   * (PRD §22.12).
   */
  warnings?: string[];
};

export interface ContextProvider {
  readonly id: string;
  readonly kind: ProviderKind;
  isEnabled(): boolean;
  canHandle(request: RetrievalRequest): boolean;
  retrieve(
    request: RetrievalRequest,
    session: CompileSessionRequest,
    prediction: PredictedTask
  ): Promise<ContextItem[] | ProviderResult>;
}

export const toProviderResult = (
  result: ContextItem[] | ProviderResult
): ProviderResult => (Array.isArray(result) ? { items: result } : result);
