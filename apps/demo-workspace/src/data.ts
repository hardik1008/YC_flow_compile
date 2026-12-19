import callAnalytics from "../../../demo/data/slack/call-analytics.json";
import customerUpdates from "../../../demo/data/slack/customer-updates.json";
import salesResearch from "../../../demo/data/slack/sales-research.json";
import q3Launch from "../../../demo/data/artifacts/q3-launch.json";
import julyReleaseNotes from "../../../demo/data/artifacts/july-2026-release-notes.json";
import trailConditions from "../../../demo/data/noise/cascade-trail-conditions.json";

export type WorkspaceMessage = {
  author: string;
  role: string;
  initials: string;
  color: string;
  date: string;
  text: string;
};

export type WorkspacePage = {
  id: string;
  group: "Channels" | "Artifacts" | "Unrelated";
  label: string;
  eyebrow: string;
  title: string;
  description: string;
  messages?: WorkspaceMessage[];
  sections?: Array<{ heading: string; body: string; items?: string[] }>;
};

/**
 * Canonical demo content lives in `demo/data/` so the workspace, the API
 * evaluation fixtures, and any live source edit during a demo all read the
 * same bytes. Edit the JSON, not this file.
 */
export const pages: WorkspacePage[] = [
  callAnalytics as WorkspacePage,
  customerUpdates as WorkspacePage,
  salesResearch as WorkspacePage,
  q3Launch as WorkspacePage,
  julyReleaseNotes as WorkspacePage,
  trailConditions as WorkspacePage
];

export const groups = ["Channels", "Artifacts", "Unrelated"] as const;

export const pageById = (id: string) =>
  pages.find((page) => page.id === id) ?? pages[0]!;
