import {
  type CompileSessionRequest,
  PageExtractionSchema
} from "@compile/shared";
import { compileSession } from "../lib/api-client";
import {
  accumulateDwell,
  activityFingerprint,
  addActivity,
  clearSession,
  getSession,
  saveSession,
  updateSession
} from "../lib/activity-store";
import type {
  CaptureMode,
  ScoredActivityEvent
} from "../lib/activity-score";
import {
  MIN_SELECTION_LENGTH,
  type PageSelection,
  type RuntimeMessage,
  type RuntimeResponse
} from "../lib/messaging";
import { normalizeUrl } from "../lib/normalize-url";
import { redactSensitiveText } from "../lib/redaction";
import {
  canAutoCaptureUrl,
  destinationForUrl,
  isSensitiveUrl
} from "../lib/task-boundary";

export default defineBackground({
  type: "module",
  main() {
    const pending = new Map<number, ReturnType<typeof setTimeout>>();
    /** Wall-clock instant each tab last became the foreground tab. */
    const foregroundSince = new Map<number, number>();
    let foregroundTabId: number | undefined;
    let compiling = false;

    const CAPTURE_DEBOUNCE_MS = 2000;

    /** Flushes the elapsed foreground time of the outgoing tab into its event. */
    const flushDwell = async (tabId: number | undefined) => {
      if (tabId === undefined) return;
      const since = foregroundSince.get(tabId);
      if (since === undefined) return;
      foregroundSince.delete(tabId);
      await accumulateDwell(tabId, Date.now() - since).catch(console.error);
    };

    const markForeground = (tabId: number) => {
      if (foregroundTabId === tabId) return;
      const previous = foregroundTabId;
      foregroundTabId = tabId;
      foregroundSince.set(tabId, Date.now());
      void flushDwell(previous);
    };

    const dwellFor = (tabId: number) => {
      const since = foregroundSince.get(tabId);
      return since === undefined ? 0 : Date.now() - since;
    };

    const ensureSession = () => getSession().catch(console.error);

    const setState = async (
      state:
        | "observing"
        | "predicting"
        | "prompt_ready"
        | "low_confidence"
        | "error",
      error?: string
    ) =>
      updateSession((session) => ({
        ...session,
        state,
        ...(error ? { error } : { error: undefined })
      }));

    const capture = async (
      tabId: number,
      options: {
        allowActiveTabInjection?: boolean;
        captureMode?: CaptureMode;
      } = {}
    ): Promise<ScoredActivityEvent | undefined> => {
      const captureMode = options.captureMode ?? "auto";
      const manual = captureMode === "manual";
      const allowActiveTabInjection =
        options.allowActiveTabInjection ?? manual;
      const tab = await browser.tabs.get(tabId);
      // The denylist and the http/https scheme check apply to every capture.
      // Chatbot pages are only skipped for automatic capture — an explicit
      // request still wins, and scoring penalises chatbot chrome.
      if (!tab.url || isSensitiveUrl(tab.url)) return undefined;
      if (!manual && (!tab.active || destinationForUrl(tab.url))) {
        return undefined;
      }
      let extraction: unknown;
      try {
        const response = (await browser.tabs.sendMessage(tabId, {
          type: "EXTRACT_PAGE"
        } satisfies RuntimeMessage)) as RuntimeResponse;
        if (response.ok && response.extraction) extraction = response.extraction;
      } catch {
        if (!allowActiveTabInjection) return undefined;
        const results = await browser.scripting.executeScript({
          target: { tabId },
          func: () => {
            const url = new URL(location.href);
            const root =
              document.querySelector<HTMLElement>(
                "main, article, [role='main']"
              ) ?? document.body;
            const clone = root.cloneNode(true) as HTMLElement;
            clone
              .querySelectorAll(
                "script, style, nav, footer, header, form, input, textarea, select, [hidden], [aria-hidden='true']"
              )
              .forEach((element) => element.remove());
            const clean = (value: string) =>
              value
                .replace(
                  /\b(?:sk-[a-zA-Z0-9_-]{16,}|gh[oprsu]_[a-zA-Z0-9]{20,}|xox[baprs]-[a-zA-Z0-9-]{10,})\b/g,
                  "[REDACTED TOKEN]"
                )
                .replace(/\s+/g, " ")
                .trim();
            const selected = clean(
              document.getSelection()?.toString() ?? ""
            ).slice(0, 12_000);
            const canonical =
              document
                .querySelector<HTMLLinkElement>('link[rel="canonical"]')
                ?.href.trim() || url.toString();
            return {
              application: /docs|notion|confluence/i.test(url.hostname)
                ? ("docs" as const)
                : ("web" as const),
              pageType: "web_page",
              title: document.title || url.hostname,
              url: url.toString(),
              canonicalUrl: canonical,
              extractedText: clean(
                clone.innerText || clone.textContent || ""
              ).slice(0, 12_000),
              ...(selected ? { selectedText: selected } : {}),
              metadata: {
                adapter: "activeTab",
                hostname: url.hostname
              }
            };
          }
        });
        extraction = results[0]?.result;
      }
      const parsed = PageExtractionSchema.safeParse(extraction);
      if (!parsed.success) return undefined;
      const snapshot = parsed.data;
      // Automatic capture ignores near-empty pages. An explicit request is
      // always honoured — scoring already penalises empty content.
      if (
        !manual &&
        snapshot.extractedText.length < 40 &&
        !snapshot.selectedText
      ) {
        return undefined;
      }
      const session = await getSession();
      const dwellMs = dwellFor(tabId);
      const event: ScoredActivityEvent = {
        id: crypto.randomUUID(),
        sessionId: session.sessionId,
        timestamp: Date.now(),
        tabId,
        application: snapshot.application,
        pageType: snapshot.pageType,
        url: snapshot.url,
        normalizedUrl: normalizeUrl(
          snapshot.canonicalUrl ?? snapshot.url
        ),
        title: snapshot.title || tab.title || snapshot.url,
        extractedText: snapshot.extractedText,
        ...(snapshot.selectedText
          ? { selectedText: snapshot.selectedText }
          : {}),
        metadata: { ...snapshot.metadata, captureMode },
        ...(dwellMs > 0 ? { dwellMs } : {}),
        isCurrent: true,
        captureMode
      };
      await addActivity(event);
      return event;
    };

    /**
     * Reads whatever the user has highlighted in a tab. Prefers the content
     * script and falls back to the activeTab injection path, so highlights
     * work on any allowed page rather than only the matched hosts.
     */
    const readSelection = async (
      tabId: number
    ): Promise<PageSelection | undefined> => {
      const normalize = (raw: {
        text: string;
        title: string;
        url: string;
      }): PageSelection | undefined => {
        const text = redactSensitiveText(raw.text).slice(0, 12_000);
        if (text.length < MIN_SELECTION_LENGTH) return undefined;
        return { text, title: raw.title, url: raw.url };
      };
      try {
        const response = (await browser.tabs.sendMessage(tabId, {
          type: "READ_SELECTION"
        } satisfies RuntimeMessage)) as RuntimeResponse;
        // The content script owns this page; trust its answer either way.
        return response.ok ? response.selection : undefined;
      } catch {
        /* no content script here — fall through to injection */
      }
      try {
        const results = await browser.scripting.executeScript({
          target: { tabId },
          func: () => ({
            text: document.getSelection()?.toString() ?? "",
            title: document.title || location.hostname,
            url: location.href
          })
        });
        const raw = results[0]?.result;
        return raw ? normalize(raw) : undefined;
      } catch {
        return undefined;
      }
    };

    const activeSelection = async (): Promise<
      { tab: Browser.tabs.Tab; selection: PageSelection | undefined } | undefined
    > => {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true
      });
      if (tab?.id === undefined || !tab.url || isSensitiveUrl(tab.url)) {
        return undefined;
      }
      return { tab, selection: await readSelection(tab.id) };
    };

    const applicationForUrl = (rawUrl: string) => {
      try {
        const { hostname } = new URL(rawUrl);
        if (hostname === "github.com") return "github" as const;
        if (hostname.endsWith("slack.com")) return "slack" as const;
        if (hostname === "chatgpt.com") return "chatgpt" as const;
        if (hostname === "claude.ai") return "claude" as const;
        if (/docs|notion|confluence/i.test(hostname)) return "docs" as const;
        return "web" as const;
      } catch {
        return "web" as const;
      }
    };

    /**
     * Stores highlighted text as its own focused source. Built straight from
     * the selection so it still works when the full page cannot be read.
     */
    const addSelection = async (
      tab: Browser.tabs.Tab,
      selection: PageSelection
    ) => {
      const session = await getSession();
      const event: ScoredActivityEvent = {
        id: crypto.randomUUID(),
        sessionId: session.sessionId,
        timestamp: Date.now(),
        ...(tab.id !== undefined ? { tabId: tab.id } : {}),
        application: applicationForUrl(selection.url),
        pageType: "selection",
        url: selection.url,
        normalizedUrl: normalizeUrl(selection.url),
        title: selection.title || tab.title || selection.url,
        extractedText: selection.text,
        selectedText: selection.text,
        metadata: {
          adapter: "selection",
          captureMode: "manual",
          captureFocus: "selection",
          selectionLength: selection.text.length
        },
        ...(tab.id !== undefined && dwellFor(tab.id) > 0
          ? { dwellMs: dwellFor(tab.id) }
          : {}),
        isCurrent: true,
        captureMode: "manual"
      };
      await addActivity(event);
      return event;
    };

    const scheduleCapture = (
      tabId: number,
      allowActiveTabInjection = false
    ) => {
      const existing = pending.get(tabId);
      if (existing) clearTimeout(existing);
      const timeout = setTimeout(() => {
        pending.delete(tabId);
        // Confirm the tab is still the foreground tab before extracting.
        browser.tabs
          .get(tabId)
          .then((tab) =>
            tab.active
              ? capture(tabId, { allowActiveTabInjection })
              : undefined
          )
          .catch(console.error);
      }, CAPTURE_DEBOUNCE_MS);
      pending.set(tabId, timeout);
    };

    const triggerCompile = async (options: {
      destination: "chatgpt" | "claude" | "clipboard" | "other";
      userCorrection?: string;
      removedSourceIds?: string[];
      force?: boolean;
    }) => {
      if (compiling) return getSession();
      const session = await getSession();
      if (session.paused) return session;
      if (session.activity.length === 0) {
        return setState(
          "error",
          "No approved page context yet. Visit a work page or select text, then try again."
        );
      }
      const fingerprint = activityFingerprint(session.activity);
      if (
        !options.force &&
        !options.userCorrection &&
        fingerprint === session.lastFingerprint
      ) {
        return session;
      }
      compiling = true;
      await saveSession({
        ...session,
        state: "predicting",
        error: undefined,
        lastFingerprint: fingerprint
      });
      try {
        const request: CompileSessionRequest = {
          sessionId: session.sessionId,
          activity: session.activity,
          destination: options.destination,
          ...(options.userCorrection
            ? { userCorrection: options.userCorrection }
            : {}),
          ...(options.removedSourceIds
            ? { removedSourceIds: options.removedSourceIds }
            : {}),
          options: {
            includeExternalCompanyData: false,
            maxContextItems: 8,
            qualityMode: "fast"
          }
        };
        const response = await compileSession(request);
        return saveSession({
          ...session,
          state: response.state,
          error: undefined,
          response,
          lastFingerprint: fingerprint
        });
      } catch (error) {
        return saveSession({
          ...session,
          state: "error",
          error:
            error instanceof Error
              ? error.message
              : "The local compiler could not be reached.",
          lastFingerprint: fingerprint
        });
      } finally {
        compiling = false;
      }
    };

    const maybeTriggerForTab = async (tab: Browser.tabs.Tab) => {
      if (tab.id !== undefined) markForeground(tab.id);
      const destination = destinationForUrl(tab.url);
      if (!destination) {
        if (tab.id !== undefined) {
          scheduleCapture(tab.id, canAutoCaptureUrl(tab.url));
        }
        return;
      }
      const session = await getSession();
      if (
        session.activity.filter(
          (event) =>
            event.application !== "chatgpt" &&
            event.application !== "claude"
        ).length >= 2
      ) {
        void triggerCompile({ destination });
      }
    };

    browser.runtime.onInstalled.addListener(() => {
      chrome.sidePanel
        .setPanelBehavior({ openPanelOnActionClick: true })
        .catch(console.error);
      void ensureSession();
    });
    browser.runtime.onStartup.addListener(() => void ensureSession());

    browser.tabs.onActivated.addListener(async ({ tabId }) => {
      try {
        const tab = await browser.tabs.get(tabId);
        await maybeTriggerForTab(tab);
      } catch (error) {
        console.error(error);
      }
    });

    browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (!tab.active) return;
      if (changeInfo.status !== "complete" && !changeInfo.url) return;
      // A navigation restarts the dwell clock for this tab.
      if (changeInfo.url) {
        void flushDwell(tabId);
        foregroundTabId = undefined;
      }
      void maybeTriggerForTab({ ...tab, id: tabId });
    });

    browser.tabs.onRemoved.addListener((tabId) => {
      const timeout = pending.get(tabId);
      if (timeout) clearTimeout(timeout);
      pending.delete(tabId);
      if (foregroundTabId === tabId) foregroundTabId = undefined;
      void flushDwell(tabId);
    });

    browser.windows.onFocusChanged.addListener((windowId) => {
      if (windowId !== browser.windows.WINDOW_ID_NONE) return;
      // The browser lost focus: stop counting dwell for the foreground tab.
      const tabId = foregroundTabId;
      foregroundTabId = undefined;
      void flushDwell(tabId);
    });

    browser.commands.onCommand.addListener(async (command) => {
      if (command !== "compile-context") return;
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true
      });
      if (tab?.id !== undefined && !destinationForUrl(tab.url)) {
        await capture(tab.id, { allowActiveTabInjection: true });
      }
      if (tab?.id !== undefined) {
        await chrome.sidePanel.open({ tabId: tab.id }).catch(() => undefined);
      }
      await triggerCompile({
        destination: destinationForUrl(tab?.url) ?? "clipboard",
        force: true
      });
    });

    browser.runtime.onMessage.addListener(
      async (message: RuntimeMessage): Promise<RuntimeResponse> => {
        try {
          if (message.type === "PAGE_CONTEXT") {
            const [tab] = await browser.tabs.query({
              active: true,
              currentWindow: true
            });
            if (tab?.id !== undefined) await capture(tab.id);
            return { ok: true };
          }
          if (message.type === "ADD_CURRENT_PAGE") {
            const [tab] = await browser.tabs.query({
              active: true,
              currentWindow: true
            });
            if (tab?.id === undefined || !tab.url) {
              return { ok: false, error: "No active tab to capture." };
            }
            if (isSensitiveUrl(tab.url)) {
              return {
                ok: false,
                error:
                  "This page is excluded. compile skips sensitive sites and non-web pages."
              };
            }
            const event = await capture(tab.id, {
              allowActiveTabInjection: true,
              captureMode: "manual"
            });
            if (!event) {
              return {
                ok: false,
                error: "This page could not be read. Try selecting text first."
              };
            }
            return { ok: true, session: await getSession() };
          }
          if (message.type === "GET_SELECTION") {
            const active = await activeSelection();
            return {
              ok: true,
              ...(active?.selection ? { selection: active.selection } : {}),
              ...(active?.tab.url ? { activeUrl: active.tab.url } : {})
            };
          }
          if (message.type === "ADD_SELECTION") {
            const active = await activeSelection();
            if (!active) {
              return {
                ok: false,
                error:
                  "This page is excluded. compile skips sensitive sites and non-web pages."
              };
            }
            // The panel holds the highlight after it stops being selected on
            // the page, so it passes the text back rather than relying on the
            // live selection still being there at click time.
            const held = message.selection;
            const chosen = held
              ? {
                  ...held,
                  text: redactSensitiveText(held.text).slice(0, 12_000)
                }
              : active.selection;
            if (!chosen || chosen.text.length < MIN_SELECTION_LENGTH) {
              return {
                ok: false,
                error: "Highlight some text on the page first."
              };
            }
            await addSelection(active.tab, chosen);
            return { ok: true, session: await getSession() };
          }
          if (message.type === "GET_SESSION") {
            const [tab] = await browser.tabs.query({
              active: true,
              currentWindow: true
            });
            if (
              tab?.id !== undefined &&
              !destinationForUrl(tab.url) &&
              !isSensitiveUrl(tab.url)
            ) {
              await capture(tab.id, {
                allowActiveTabInjection: true
              }).catch((error) => {
                console.debug("Active tab was not capturable.", error);
              });
            }
            return { ok: true, session: await getSession() };
          }
          if (message.type === "CLEAR_SESSION") {
            return { ok: true, session: await clearSession() };
          }
          if (message.type === "SET_PAUSED") {
            const session = await updateSession((current) => ({
              ...current,
              paused: message.paused,
              state: message.paused ? "paused" : "observing",
              response: message.paused ? undefined : current.response
            }));
            return { ok: true, session };
          }
          if (message.type === "COMPILE_NOW") {
            const [tab] = await browser.tabs.query({
              active: true,
              currentWindow: true
            });
            if (
              tab?.id !== undefined &&
              !destinationForUrl(tab.url) &&
              !isSensitiveUrl(tab.url)
            ) {
              await capture(tab.id, { allowActiveTabInjection: true });
            }
            const session = await triggerCompile({
              destination:
                message.destination ??
                destinationForUrl(tab?.url) ??
                "clipboard",
              ...(message.userCorrection
                ? { userCorrection: message.userCorrection }
                : {}),
              ...(message.removedSourceIds
                ? { removedSourceIds: message.removedSourceIds }
                : {}),
              force: message.force ?? true
            });
            return { ok: true, session };
          }
          return { ok: false, error: "Unknown message." };
        } catch (error) {
          return {
            ok: false,
            error: error instanceof Error ? error.message : "Unknown error."
          };
        }
      }
    );

    void ensureSession();
  }
});
