import type {
  CompileSessionResponse,
  ExtensionSession,
  PageExtraction
} from "@compile/shared";

/** Text the user has highlighted in the active tab, if any. */
export type PageSelection = {
  text: string;
  title: string;
  url: string;
};

export type RuntimeMessage =
  | { type: "EXTRACT_PAGE" }
  | { type: "READ_SELECTION" }
  | { type: "PAGE_CONTEXT"; payload: PageExtraction }
  | { type: "ADD_CURRENT_PAGE" }
  | { type: "ADD_SELECTION"; selection?: PageSelection }
  | { type: "GET_SELECTION" }
  | { type: "GET_SESSION" }
  | {
      type: "COMPILE_NOW";
      destination?: "chatgpt" | "claude" | "clipboard" | "other";
      userCorrection?: string;
      removedSourceIds?: string[];
      force?: boolean;
    }
  | { type: "SET_PAUSED"; paused: boolean }
  | { type: "CLEAR_SESSION" };

export type RuntimeResponse =
  | {
      ok: true;
      session?: ExtensionSession;
      extraction?: PageExtraction;
      selection?: PageSelection;
      /** URL of the active tab, used to expire a held selection. */
      activeUrl?: string;
    }
  | { ok: false; error: string };

/** Shortest highlight worth offering as its own source. */
export const MIN_SELECTION_LENGTH = 12;

export type StoredCompileResponse = CompileSessionResponse;
