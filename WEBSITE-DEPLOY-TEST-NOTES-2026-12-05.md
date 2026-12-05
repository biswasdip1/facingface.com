# FacingFace deployment ZIP — verification and limits

Prepared 5 December 2026 from the complete accumulated website source. The new ZIP preserves all 432 files / 457 entries from the last delivered themes-and-fonts archive, adding the landing/story/profile changes and latest handoff/evidence. The archive's generated `PACKAGE-MANIFEST.json` records the saved source checkpoint, verification summary and file hashes. `START_HERE-DEPLOY-2026-12-05.md` is the current deployment guide; older notes are history.

## Fresh clean-source deployment check

The saved implementation checkpoint `58aee20f1e9144d157d51590e79ac8c075c6c191` was extracted to a separate directory without the existing dependency/build tree. With live database and application-secret variables removed from these commands:

| Check | Result |
| --- | --- |
| `npm ci` | Passed, fresh dependency installation |
| `npm run check` | Passed, TypeScript |
| `npm test` | 526 passed / 18 skipped / 0 failed; 34 test files passed / 3 skipped |
| `npm run build` | Passed, frontend and backend output |
| Production entries | `dist/public/index.html` and `dist/_core/index.js` both present and nonempty |

Build-size warnings remain non-fatal. The new handoff, TODO and QA evidence were added after this clean check; the packager independently asserts that all other packaged source is byte-identical to the clean-verified source. Build outputs and dependencies are intentionally excluded from the source ZIP; Render builds them using the existing commands.

Logs and the machine-readable verification are under `qa/results/deployment-package-2026-12-05/`. No production server was started, no live backend was connected and no deployment was performed.

## Dependency audit — not security-cleared

The unchanged lockfile's clean installation reported **27 advisory findings: 7 low, 11 moderate, 7 high and 2 critical** across the full dependency tree. A separate `npm audit --omit=dev --json` reported **16 production-dependency findings: 7 low, 3 moderate, 6 high and 0 critical**. The production audit output is included with the release evidence.

These counts are dependency advisories, not a finding that every issue is exploitable in this application. Nevertheless, review/remediate the relevant high-severity production advisories before live production rollout. This interface amendment deliberately preserved existing dependencies and is **build-ready, not a security certification**. No `npm audit fix`, force upgrade or unrequested dependency/backend change was applied.

## Current functional evidence

- Full profile cover: fresh bounded sample Chromium run passed **16/16** cases, with no missing cases, page errors or forbidden mutations. It covered full header geometry at 1536/390/320 px, identity readability across six member themes, own/other/blank controls, presets/keyboard slider, pointer capture and outside-preview drag, mobile preview ratio/reachability, pending locks, current-cover position-only Save/reload/reopen, licensed-file picker + Cancel, lightbox open/close and profile Edit + Cancel. Only sample-memory coverCropY writes 23 and 17 were forwarded. The initial Vite-module guard failures and successful final report are retained separately.
- Landing/Little moments: the earlier focused run retained 22 passing cases; its two harness-only failures were corrected and the two targeted rechecks passed with no page errors. All six landing palettes visibly switch/persist, no-preference visitor/member defaults are Light Blue/White, and larger home story cards preserve compact Messenger uses. No fresh full 24-case run is claimed for this packaging step. See `qa/results/landing-moments-2026-12-05/`.
- Themes/fonts/redesign: prior dated evidence remains included. Those reports are historical, not newly rerun browser evidence. The old fixed-blue visitor assertions in `qa/theme_checks.py` are superseded by the landing correction.
- Read-only profile integration review found no confirmed significant new defect. The exact profile-body JSX and 89 non-header CSS rules were preserved. The production backend/schema/runtime, earlier typography/width and all earlier accumulated source are retained.

## Preservation and operational limits

The packager verifies all prior archive entries are retained, all 93 protected production files remain byte-identical, the main font/width files remain unchanged, required cumulative source is present, ZIP integrity passes and every payload file matches the source. Source is directly at the archive root, without a redundant enclosing directory. Git metadata, dependencies, compiled output, caches and real environment/credential files are excluded. `.env.example` is only a template: do not overwrite your live secrets with it.

These UI changes require no new schema or manual migration. Keep the existing Render service, persistent `/var/data` disk, PostgreSQL database, secrets and disabled global migration flag. Existing startup compatibility checks are retained, not newly introduced by these changes.

Live authentication, real media uploads/history, durable persistence, cross-browser behavior and physical Android/iOS device behavior are not certified by these sample/source checks. Perform your normal non-destructive post-deployment checks with your existing account. A saved vertical cover position can frame differently on different header shapes; position-only Save does not rewrite an older history row's stored crop.

The website source ZIP is not a database/media backup, native binary or store-submission package. No supplied attachment was reopened for these amendments. No Render deployment, live account/database operation, native build, TestFlight upload or Apple action was performed.
