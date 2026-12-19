export const DEFAULT_DEMO_WORKSPACE_PORT = "4173";

/**
 * Origin of the local demo workspace. Configurable so the demo can run on
 * any port instead of being pinned to the Vite preview default.
 * Set `WXT_PUBLIC_DEMO_WORKSPACE_PORT` in `apps/extension/.env`.
 */
export const demoWorkspacePort = (): string => {
  const configured =
    typeof import.meta.env === "undefined"
      ? undefined
      : import.meta.env.WXT_PUBLIC_DEMO_WORKSPACE_PORT;
  return String(configured ?? "").trim() || DEFAULT_DEMO_WORKSPACE_PORT;
};

export const demoWorkspaceMatchPattern = () =>
  `http://localhost:${demoWorkspacePort()}/*`;
