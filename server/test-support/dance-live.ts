import { readFileSync } from "node:fs";

type Edit = { old: string; new: string };
type Baseline = Record<string, { sha256: string; edits: Edit[] }>;
export const danceLiveBaseline = JSON.parse(
  readFileSync(new URL("./dance-live-edits.json", import.meta.url), "utf8"),
) as Baseline;

/** Restore only the exact approved D&L regions; every other prior byte remains checked. */
export function withoutDanceLiveEdits(path: string, source: string): string {
  for (const edit of danceLiveBaseline[path]?.edits ?? []) {
    if (source.split(edit.new).length !== 2)
      throw new Error(`Unexpected Dance & Live edit region in ${path}`);
    source = source.replace(edit.new, edit.old);
  }
  return source;
}
