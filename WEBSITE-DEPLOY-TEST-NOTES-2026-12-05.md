# FacingFace complete compact-entry ZIP — verification and limits

## Latest amendment — 5 December 2026 night

The current cumulative archive is `FacingFace-Website-Complete-Compact-Entry-2026-12-05.zip`, based on the previously delivered complete profile/composer archive with **634 entries / 609 files**. Every baseline path is retained, with the existing manifest regenerated. All previous redesign, fonts/widths, six themes, landing theme selection, larger rectangular stories, RSS thumbnails, clear short cover, full-width identity and smaller counts remain included. Project files are at the ZIP root.

The personal feed now uses the **same compact invitation pattern as the Page feed**: avatar, sharing prompt and +, followed by the retained quick tools. Clicking the invitation or + opens the existing full editor, which is now the only typing area. The previous inline textarea was intentionally removed in response to the user's clarification; saved local drafts and the full editor remain unchanged. The invitation is hidden while the full editor is open, with no duplicate entry or visible Continue wording. Page/Group-specific prompts and their established shared presentation remain intact.

**View photo, Adjust photo and Change Cover now share one tidy row directly below the cover and before the name/biography.** Desktop places the row beside the overlapping avatar; mobile uses one full-width, equal-cell row below the portrait, with labels wrapping inside buttons when needed. Only scoped CSS changes the header layout. The entire Profile component and every cover/view/upload/history/adjustment handler remain byte-identical.

### Fresh final verification

| Check | Result |
| --- | --- |
| Fresh isolated `npm ci` | Passed |
| TypeScript | Passed |
| Full regression suite | **609 passed / 18 skipped / 0 failed** |
| Frontend/backend production build | Passed; entry files present and nonempty |
| Updated source preservation contracts | 6/6 passed; existing handler/backend hashes retained |
| New focused sample-only browser suite | **9/9 passed in one 99.548-second invocation** |
| Compact entry keyboard/theme/width matrix | **18/18 passed** |
| Profile cover-row theme/width matrix | **18/18 passed** |

The clean checks used a separate source snapshot and minimal environment, without application secrets, a live backend or a production server. The source contracts update genuinely superseded inline-entry and flex-layout expectations only; frozen posting/full-modal/Profile/backend/Render/theme/landing/story hashes remain enforced, with Page/Group source checks added.

The new browser run covers all six themes at 1536, 390 and 320px: zero editable areas in the closed entry, one invitation, visible + and quick tools, keyboard focus/Enter and prompt opening one existing full editor, seeded synthetic draft autosave/reload/reopen, Keep editing and Discard cleanup, retained full-editor controls and Public/Private choices. Profile checks cover one-row controls below the photo and before full-width identity, no portrait/control intersection or overflow, preserved avatar overlap and 16/15px counts, own/other/blank control ownership, View/Close, Adjust/Cancel and Edit Profile/Cancel. No post, upload, schedule or audience change was submitted. Page/Group preservation is source evidence, not a fresh live Page/Group browser pass.

Safety audit: zero forwarded mutations (including cover position), zero file-picker/upload/publish/auth/live/download attempts, zero server websocket connections, unchanged invented profiles and zero page JavaScript errors. Thirty-two ambient requests were fulfilled only in-browser. All forwarded requests were exact-loopback allowlisted reads; only the licensed local lake image was allowed as an image. Supplied attachments were not reopened. Initial offline guard-assumption diagnostics are preserved separately; the successful offline-ready-v2 check preceded the sole browser invocation. There was no failed browser run or second invocation.

Evidence: `qa/results/compact-entry-cover-row-2026-12-05/` contains `summary.md`, `browser-results.json`, `browser-run.log`, `offline-ready-v2/self-check.json`, fresh unannotated screenshots, `clean-verification.json`, clean logs/results, `source-preservation.json` and `release-verification.json`. Source guards preserve 280 production text files, the entire Profile/Page/Group components, posting prefix/full editor and all 92 non-header profile CSS rules. Exactly three existing runtime files changed: `CreatePost.tsx`, `composer-entry.css`, `profile-community.css`. Dependencies/schema/Render/runtime and unrelated features are unchanged.

The production dependency audit remains **16 findings: 7 low, 3 moderate, 6 high, 0 critical**. No forced upgrades or security-clearance claim. Review relevant high-severity advisories before rollout. The new ZIP is website source, not a media/database backup or native package. Live authentication, uploads/history, durable persistence, real RSS image availability, cross-browser/native behavior and Apple/TestFlight work remain outside these sample/source checks. Existing deployment/database/disk/secrets/settings remain intact; no manual migration or reset is introduced. Do not deploy `qa/preview.mjs`. This release is saved unpublished; no live deployment or account/database/media operation occurred.

## Earlier late-evening profile/composer release — historical evidence

The current cumulative archive is `FacingFace-Website-Complete-Profile-Composer-2026-12-05.zip`, based on the previously delivered complete refined archive with **600 entries / 575 files**. Every baseline path is retained; the existing manifest path is regenerated. All earlier redesign, fonts/widths, six themes, landing theme selection, rectangular stories, RSS thumbnails and cover adjustment remain included. Project source is at the ZIP root, not inside a redundant folder.

The profile name now sits below the overlapping avatar. Introduction, biography and metadata use the full available width; Posts / Followers / Fol.ing values are 16px on desktop and 15px on mobile, with their values and exact labels preserved. The feed entry is hidden, not unmounted, while the existing full editor is open. The visible action is only **+**, with an accessible name and a 44×44px target. No visible Continue/helper wording remains. The shared draft state, full editor, discard confirmation, audience and creation tools are unchanged.

### Final clean-source checks

A fresh isolated `npm ci` passed with a minimal environment, no application secrets, no live backend and no production server. After the focused CSS correction, only that stylesheet was synchronized into the same clean-installed snapshot, and TypeScript, the full regression suite and production build were rerun. The unchanged lockfile did not require another installation. Initial logs/results are retained separately.

| Check | Latest result |
| --- | --- |
| Fresh `npm ci` | Passed |
| Final `npm run check` | Passed |
| Final full tests | **609 passed / 18 skipped / 0 failed** |
| Final frontend/backend build | Passed |
| Production entry files | Present and nonempty |
| Six new source preservation contracts | Passed within the full suite |

### Focused reported-defect QA

The new bounded sample-only suite ran once: **8/9 grouped checks passed**. The initial focus check correctly detected that the shared member focus rule overrode the intended zero-offset composer outline. Only the composer selector was strengthened; the global focus stylesheet was not edited. A separate targeted focus/network recheck then passed **2/2**, including every one of the **18 theme/width cells** (six themes × 1536, 390 and 320px), visible 2px solid zero-offset focus, transparent focus border and readable text/placeholder contrast. All nine unique outcomes now have successful evidence; **no fresh full nine-case rerun is claimed**. The initial failure report and image remain unchanged.

Other passing outcomes include full-width identity and name below avatar, smaller values without overflow, clear 230/180px cover and preserved overlap, own/other/blank profile controls and Cancel paths, plus-only action, one visible editor, desktop/mobile draft autosave/reload and shared hidden textarea synchronization, Discard → Keep editing continuity, and retained full-editor tools/audience/Schedule/Post controls. No post was submitted or real upload attempted. Both runs had zero page errors or forbidden attempts, zero forwarded mutations (including cover position), no server websocket connections and unchanged invented profiles. Ambient presence/profile-view writes were fulfilled only inside the browser. Only the exact licensed local fixture photo was allowed as an image. Newly generated QA captures were inspected; supplied attachments were not reopened.

Evidence is under `qa/results/single-composer-profile-2026-12-05/`: original `browser-results.json`, `single-composer-qa-summary.md`, `focus-recheck/browser-results.json`, clean initial results, `clean-*-post-focus` logs/results, `clean-verification.json` and `release-verification.json`.

### Preservation, audit and handoff limits

Only three existing runtime files differ from the prior refined ZIP: `CreatePost.tsx`, `composer-entry.css` and `profile-community.css`. The entire Profile component, posting logic prefix and full-editor/discard suffix remain byte-identical. Exactly 11 profile CSS declarations changed; all non-header rules remain unchanged. Backend, schema, package/lockfiles, production runtime/Render settings, landing, themes and stories remain unchanged. The packager independently checks unrelated source equality, all retained baseline paths, CRC, duplicate/path exclusions, saved-source equality and agreement with the final clean snapshot. Dependencies, compiled output, Git metadata, caches and real credentials are excluded; `.env.example` remains a template.

The unchanged production dependency audit is **16 findings: 7 low, 3 moderate, 6 high, 0 critical**. No forced upgrades were applied; this is not security clearance. Review the high-severity advisories before live rollout. Live authentication, uploads/history, durable database operations, production RSS image availability, cross-browser/native behavior and Apple/TestFlight work are not certified by these invented-data/source checks. Keep existing database/media/backups/secrets and deployment settings; no new manual migration or schema reset is introduced. Do not deploy `qa/preview.mjs`; use the existing production command in `START_HERE-DEPLOY-2026-12-05.md`. This release is saved unpublished: no live deployment or account/database/media operation occurred.

## Earlier evening refinement — historical evidence

Prepared 5 December 2026, evening refinement, from the complete accumulated source. The new archive retains all **523 entries / 498 files** from the last complete ready-to-deploy ZIP, adds the latest source/evidence and regenerates the existing `PACKAGE-MANIFEST.json` entry. Earlier redesign, font/width, themes, landing selection, rectangular story and cover-adjustment amendments remain included. Source is at the ZIP root, without a redundant enclosing folder.

`START_HERE-DEPLOY-2026-12-05.md` is the current handoff. Older handoffs and dated QA remain as history. The previous tall full-masthead cover, large home introduction and fixed-blue visitor expectations are superseded; their historical reports are not evidence for the new layout.

## Fresh clean-source checks

A separate source snapshot was installed without the workspace's dependency/build tree. Commands received a minimal environment, without application/database secrets. No production server was started or live backend connected.

| Check | Final result |
| --- | --- |
| `npm ci` | Passed, fresh installation |
| `npm run check` | Passed, TypeScript |
| `npm test` | **603 passed / 18 skipped / 0 failed** |
| `npm run build` | Passed, frontend and backend |
| Production output | `dist/public/index.html` and `dist/_core/index.js` present and nonempty |
| Pure news parser | **77 synthetic cases passed**, strict targeted TypeScript passed; no network calls |

The initial coherent source and clean checks passed 591 tests. Independent review then identified a real compatibility gap for Atom body photographs; only the pure helper and its tests were amended. The correction supports declared HTML/XHTML content/summary images while ignoring plain-text and out-of-line content, preserving URL safety, tracking-pixel exclusion and enclosure priority. Those two files were synchronized into the clean-installed snapshot, and TypeScript, the full suite and production build were rerun successfully to the final 603-test result. Installation and initial logs remain retained separately; no forced dependency changes were applied.

Non-fatal build-size warnings remain. New documentation and QA evidence are not compiled runtime code. The packager checks every packaged non-QA/non-Markdown source file against the final clean-verified snapshot.

Evidence: `qa/results/feed-profile-refinements-2026-12-05/clean-verification.json`, `clean-verification-initial.json`, `clean-*-post-review.log`, `clean-regression-post-review.json`, `parser-post-review.log` and `release-verification.json`. Initial TypeScript and obsolete full-masthead contract failures are preserved as initial evidence, not final failures; only superseded layout expectations were updated. Crop ownership, bounds, Save/Cancel, file/MIME/upload-history and persistence contracts remain enforced. Router bytes outside the intentional news extraction/import/feed-URL argument remain frozen.

## Focused sample-only UI checks

The new bounded Chromium suite executed all 25 cases once: **24 passed**, one story geometry check ran before sample stories finished loading. The report and failure screenshot are retained unchanged. An explicit wait for sample media was added only to the new QA script; the separate targeted **story geometry and network audit recheck passed 2/2**. All 25 unique outcomes now have successful evidence, but **no fresh full 25-case rerun is claimed**.

The primary and targeted runs reported zero page errors, missing selected cases or forbidden mutation attempts. Coverage includes:

- Only lowercase “your daily connection”; redundant personal composer, introduction, story and feed headings absent. Latest / For You, their accessible panel linkage and existing creation-tool controls retained.
- Genuine inline typing, continuation into the existing editor, local draft autosave/reload, full-editor changes and Cancel continuity; no publication or audience-setting writes.
- News image success, missing-image icon and failed-image icon, using only local invented fixtures. The failed image was browser-mocked 404; external article links were not clicked.
- Visible field boundary, text/placeholder contrast and keyboard focus across six themes and five widths: 1536 / 1280 / 1024 / 390 / 320 px. Desktop news rail measured 304–368 px; existing below-1280 hiding behavior and no horizontal page overflow verified.
- Short, clear photo stage and avatar overlap at all five widths; no image filter, opacity reduction or decorative overlay; details/actions/stats/tools below the photo. Six-theme identity readability, own/other/blank controls and mobile framing verified.
- Existing-cover presets, slider, pointer capture and drag, Cancel/Escape, measured photo-stage editor ratio, pending locks, position-only Save/reload/reopen, licensed-file selection + Cancel, lightbox and profile Edit + Cancel.
- Preserved rectangular story geometry and internal scrolling at all five widths in the successful targeted recheck. Story viewing was not triggered by this refinement suite.

Only exact single-item, integer `coverCropY` sample-memory writes 23 and 17 were forwarded in the primary run. All other mutations, uploads/auth, external/original image reads and live backend access were blocked; ambient presence/profile-view writes were mocked in the browser. The targeted run forwarded no mutations. Offline guards accepted positions 0/17/100 and rejected 19 unsafe mutation shapes plus six unsafe router changes. Websockets never connected to a server.

Reports: `browser-results.json`, `browser-run.log`, `offline-guard-self-check.json`, and `story-loading-recheck/browser-results.json` under the new dated folder. Screenshots are fresh sample-only captures, not reopened user attachments. Some layout captures include normal loading states; loaded-news and specific interaction assertions are separate. This is focused defect QA, not a full-feature or accessibility certification.

## Preservation and historical evidence

Independent source review confirmed the entire profile-body JSX suffix and non-header CSS rules, including responsive body/sidebar/content sections, unchanged. The news router/source administration is unchanged after normalizing the helper extraction/import/feed-URL argument. Package/lockfiles, Render configuration, Express entrypoint, PostgreSQL implementation/schema, Vite configuration and theme context remain byte-identical. Landing/theme/story files and compact Messenger story uses are unchanged.

The packager retains all prior archive paths, checks unrelated source byte equality, verifies the normalized router and profile body, confirms ZIP CRC/duplicates/path exclusions and matches all payload bytes to saved source. The prior integrity manifest path is retained with regenerated content. Dependencies, compiled output, Git metadata, caches and real credentials are excluded; `.env.example` is only a template.

Earlier landing/story evidence retains 22 primary passes plus two successful targeted corrections, not a newly rerun full 24-case suite. Earlier profile-cover and theme/font reports remain unchanged as history; the old tall-masthead geometry and fixed-blue visitor assertions are no longer current. The latest refinement suite does not freshly certify every older feature.

## Dependency audit — not security-cleared

The unchanged lockfile's fresh installation still reports full-tree advisories. The new production-only `npm audit --omit=dev --json` reports **16 findings: 7 low, 3 moderate, 6 high, 0 critical**. Its output is `production-audit.json` in the new evidence folder. Relevant high-severity production advisories should be reviewed/remediated before live rollout. These are advisory counts, not proof each issue is exploitable here; passing build/UI checks is not security clearance. No `npm audit fix` or forced upgrade was applied.

## Operational limits

No new schema or manual migration is introduced. Keep the existing Render service, PostgreSQL database, `/var/data` disk, backups, secrets and disabled global startup migration flag. Existing compatibility checks remain in place; do not reset/schema-push the database for this update.

Live authentication, real uploads/history, durable persistence, production feed image availability, cross-browser behavior and physical iOS/Android behavior remain outside these invented-data/source checks. Feeds without a usable image show the neutral fallback; different screen shapes may frame the same saved vertical cover position differently. Position-only Save does not rewrite an older history row's stored crop.

No live GitHub/Render deployment, live account/database/media operation, native build, TestFlight upload or Apple action was performed. The ZIP is website source, not a database/media backup or native/store-submission package. Do not deploy the invented-data `qa/preview.mjs` server. Use the existing production start command from the handoff.
