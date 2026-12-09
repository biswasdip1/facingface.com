import { readFileSync } from "node:fs";
import { withoutDanceLiveEdits } from "./dance-live";

type Edit = { old: string; new: string };
type Baseline = Record<string, { sha256: string; edits: Edit[] }>;
export const postSharingBaseline = JSON.parse(readFileSync(new URL("./post-sharing-edits.json", import.meta.url), "utf8")) as Baseline;

/** Undo only exact approved enhancement regions; preserve all other source bytes. */
export function withoutPostSharingEdits(path: string, source: string): string {
  source = withoutDanceLiveEdits(path, source);
  for (const edit of postSharingBaseline[path]?.edits ?? []) {
    if (source.split(edit.new).length !== 2) throw new Error(`Unexpected post-sharing edit region in ${path}`);
    source = source.replace(edit.new, edit.old);
  }
  return source;
}
