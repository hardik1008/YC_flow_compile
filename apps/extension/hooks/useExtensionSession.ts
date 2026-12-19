import {
  SESSION_STORAGE_KEY,
  type ExtensionSession
} from "@compile/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import type { ScoredActivityEvent } from "../lib/activity-score";
import type {
  PageSelection,
  RuntimeMessage,
  RuntimeResponse
} from "../lib/messaging";

/**
 * REMOVE_ACTIVITY is not part of the background contract yet; the side panel
 * hides the event locally when the background does not know the message.
 */
export type SidePanelMessage =
  | RuntimeMessage
  | { type: "REMOVE_ACTIVITY"; activityId: string };

export type CapturedEvent = ScoredActivityEvent;

export const capturedEvents = (session?: ExtensionSession): CapturedEvent[] =>
  (session?.activity ?? []) as CapturedEvent[];

const SELECTION_POLL_MS = 900;

/**
 * Tracks the text highlighted in the active tab so the panel can offer to add
 * it. Polled rather than pushed: a selection can be made on pages that have
 * no content script, and the panel only needs to notice it while open.
 *
 * The offer is sticky. Clearing a highlight on the page — a stray click, a
 * scroll, reaching for the panel — must not withdraw the offer before the
 * user can act on it. It is held until it is added, dismissed, or the tab
 * moves to a different page.
 */
export const useActiveSelection = (enabled = true) => {
  const [selection, setSelection] = useState<PageSelection>();
  const dismissed = useRef<string | undefined>(undefined);

  const clearSelection = useCallback(() => {
    setSelection((current) => {
      if (current) dismissed.current = current.text;
      return undefined;
    });
  }, []);

  useEffect(() => {
    if (!enabled) {
      setSelection(undefined);
      return;
    }
    let cancelled = false;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const response = (await browser.runtime.sendMessage({
          type: "GET_SELECTION"
        } satisfies RuntimeMessage)) as RuntimeResponse;
        if (cancelled || !response.ok) return;
        const { selection: live, activeUrl } = response;
        setSelection((current) => {
          if (live) {
            // A fresh highlight always wins, including re-highlighting
            // something previously dismissed.
            if (live.text !== dismissed.current) dismissed.current = undefined;
            return live.text === dismissed.current ? current : live;
          }
          // No live highlight: hold the last one unless the tab has moved on.
          if (!current) return current;
          return activeUrl && activeUrl !== current.url ? undefined : current;
        });
      } catch {
        /* keep the held selection; the panel can still act on it */
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), SELECTION_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return { selection, clearSelection };
};

export const useExtensionSession = () => {
  const [session, setSession] = useState<ExtensionSession>();
  const [sending, setSending] = useState(false);

  const send = useCallback(async (message: SidePanelMessage) => {
    setSending(true);
    try {
      const response = (await browser.runtime.sendMessage(
        message as RuntimeMessage
      )) as RuntimeResponse;
      if (!response.ok) throw new Error(response.error);
      if (response.session) setSession(response.session);
      return response;
    } finally {
      setSending(false);
    }
  }, []);

  useEffect(() => {
    void send({ type: "GET_SESSION" });
    const onChanged = (
      changes: Record<string, Browser.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== "session") return;
      const next = changes[SESSION_STORAGE_KEY]?.newValue as
        | ExtensionSession
        | undefined;
      if (next) setSession(next);
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [send]);

  return { session, sending, send };
};
