import type { PageExtraction } from "@compile/shared";
import { redactSensitiveText } from "../lib/redaction";
import { selectedText } from "./generic.adapter";
import type { PageAdapter } from "./adapter.types";

const githubPageType = (pathname: string) => {
  if (/\/pull\/\d+\/files\/?$/.test(pathname)) return "pull_request_files";
  if (/\/pull\/\d+/.test(pathname)) return "pull_request";
  if (/\/issues\/\d+/.test(pathname)) return "issue";
  return "repository";
};

export const githubAdapter: PageAdapter = {
  id: "github",
  matches: (url) => url.hostname === "github.com",
  extract(document, url): PageExtraction {
    const pathParts = url.pathname.split("/").filter(Boolean);
    const owner = pathParts[0] ?? "";
    const repository = pathParts[1] ?? "";
    const numberMatch = url.pathname.match(/\/(?:pull|issues)\/(\d+)/);
    const contentSelectors = [
      "[data-testid='issue-body']",
      ".js-comment-body",
      ".markdown-body",
      "#files",
      "main"
    ];
    const content = contentSelectors
      .flatMap((selector) =>
        [...document.querySelectorAll<HTMLElement>(selector)].slice(0, 12)
      )
      .map((element) => element.innerText)
      .filter(Boolean)
      .join("\n\n");
    const changedFiles = [
      ...document.querySelectorAll<HTMLElement>(
        ".file-info a, [data-testid='file-name']"
      )
    ]
      .map((element) => element.innerText.trim())
      .filter(Boolean)
      .slice(0, 30);
    const selection = selectedText(document);
    return {
      application: "github",
      pageType: githubPageType(url.pathname),
      title: document.title.replace(/\s*·\s*GitHub\s*$/, ""),
      url: url.toString(),
      extractedText: redactSensitiveText(content).slice(0, 12_000),
      ...(selection ? { selectedText: selection } : {}),
      metadata: {
        adapter: "github",
        owner,
        repository,
        ...(numberMatch?.[1]
          ? { artifactNumber: Number(numberMatch[1]) }
          : {}),
        changedFiles
      }
    };
  }
};
