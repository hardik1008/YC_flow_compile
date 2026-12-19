import type { PageExtraction } from "@compile/shared";
import { genericAdapter } from "./generic.adapter";
import { githubAdapter } from "./github.adapter";
import { slackAdapter } from "./slack.adapter";

const adapters = [githubAdapter, slackAdapter, genericAdapter];

export const extractPage = (
  document: Document,
  location: Location
): PageExtraction => {
  const url = new URL(location.href);
  const adapter = adapters.find((candidate) =>
    candidate.matches(url, document)
  );
  return (adapter ?? genericAdapter).extract(document, url);
};
