import { readFileSync } from "node:fs";
import { withoutPostSharingEdits } from "./post-sharing";

type Edit = { old: string; new: string };
type Baseline = Record<string, { sha256: string; edits: Edit[] }>;
export const postPermalinkBaseline = JSON.parse(readFileSync(new URL("./post-permalink-edits.json", import.meta.url), "utf8")) as Baseline;

/** Undo exact reviewed regions, keeping every other prior byte under its original hash. */
export function withoutPostPermalinkEdits(path: string, source: string): string {
  source = withoutPostSharingEdits(path, source);
  for (const edit of postPermalinkBaseline[path]?.edits ?? []) {
    if (source.split(edit.new).length !== 2) throw new Error(`Unexpected permalink edit region in ${path}`);
    source = source.replace(edit.new, edit.old);
  }
  return source;
}
