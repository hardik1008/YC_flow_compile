import { defineConfig } from "wxt";
import { DEFAULT_DEMO_WORKSPACE_PORT } from "./lib/demo-origin";

const demoPort =
  process.env.WXT_PUBLIC_DEMO_WORKSPACE_PORT?.trim() ||
  DEFAULT_DEMO_WORKSPACE_PORT;

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "compile",
    description: "Compile recent work activity into grounded AI prompts.",
    version: "0.1.0",
    permissions: ["tabs", "storage", "sidePanel", "scripting", "activeTab"],
    host_permissions: [
      "https://github.com/*",
      "https://*.slack.com/*",
      "https://chatgpt.com/*",
      "https://claude.ai/*",
      `http://localhost:${demoPort}/*`,
      "http://localhost:8787/*"
    ],
    action: {
      default_title: "Open compile"
    },
    commands: {
      "compile-context": {
        suggested_key: {
          default: "Ctrl+Shift+K",
          mac: "Command+Shift+K"
        },
        description: "Compile recent activity into a prompt"
      }
    }
  }
});
