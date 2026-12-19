import type { PageExtraction } from "@compile/shared";

export interface PageAdapter {
  id: string;
  matches(url: URL, document: Document): boolean;
  extract(document: Document, url: URL): PageExtraction;
}
