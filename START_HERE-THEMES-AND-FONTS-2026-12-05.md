# FacingFace — themes, readable fonts and flexible width

**Historical handoff notice:** for the current complete ZIP, follow `START_HERE-DEPLOY-2026-12-05.md`. The landing now switches/persists all six selected themes; blue is only the no-preference visitor default. Larger rectangular Little moments and full profile-header cover adjustment are also included. The fixed-blue behavior and old visitor assertions below are superseded; this guide is retained as history.

**Latest complete website source handoff: 5 December 2026.** This is one cumulative update, not a theme-only patch. It starts from the complete font/width ZIP already delivered on 5 December, retaining all 402 files / 427 entries from that archive, including the earlier Option 2 redesign. You do **not** need to install the earlier font ZIP separately. Install this complete source as your single website update.

This guide supersedes earlier handoff notes for the current website amendment; those notes and their dated evidence remain in the source as history. Final checks and limitations are in `WEBSITE-THEMES-AND-FONTS-TEST-NOTES-2026-12-05.md`.

## The requested theme changes

| Choice | Updated presentation |
| --- | --- |
| White | Genuinely white page canvas and white reading cards (`#ffffff`), with quiet borders and shadows rather than a beige background. The distinctive FacingFace teal accents remain. |
| Dark Blue | Midnight page canvas (`#0b1424`), layered navy cards (`#14243a`), pale-blue highlights and warm coral details. This is not the previous bright Facebook-like blue or petrol/teal palette. |
| Red — new sixth choice | FacingFace-inspired red accents (`#c51c2c`), a gentle red canvas, white content cards, a soft red gradient and a faint decorative background using the supplied FacingFace logo. Long reading text is not placed on an intense red sheet. |
| Light Blue, Soft Beige, Light Dark | Existing choices and saved preference keys retained. |

Red appears in the account menu, landing post preview, Messenger preferences and subscription theme selector. Theme selection continues to save under the existing `facingface-theme` key. Existing saved choices still work, and switching clears previous/legacy theme classes.

Before login, the landing page keeps a separate refined blue presentation: pale-blue background and gradient, navy text, existing white fields/cards and unchanged form layout. A saved Red, White or Dark Blue member choice does not recolor that visitor page after logout; it remains available when the member signs in again.

The supplied FacingFace logo is copied unchanged to `client/public/theme-assets/facingface-red-brand-reference.png`. It is used only as decorative member-page artwork; existing website, chat and native brand icons are not replaced. The other attached logo was a red-color reference only and is not used as FacingFace artwork. Original attached images were not reopened with file-viewing tools.

## The font and width update is included

The earlier readability implementation is preserved. Normal plain post bodies are at least 16px, names and left shortcuts 16px, primary top navigation 15px, account-menu destinations 16px, metadata 13px, supporting actions/comments 14px and mobile dock labels 12px. The composer invitation is 18px on desktop and 16px on mobile; common editable fields remain at least 16px. Supporting comment copy is intentionally 14px, not an accidental new theme regression.

The home shell is flexible up to 1664px, with a feed up to 880px and bounded rails. News collapses below 1280px and left shortcuts below 1024px. Secondary top destinations use the existing overflow menu instead of tiny labels. Account menus remain viewport-bounded and scrollable; mobile dock words remain whole, with horizontal dock scrolling available for unusually enlarged text. The seven main font/width implementation files are byte-identical to the delivered readability archive.

## Preserved functionality and installation

The existing Option 2 feed, navigation and profile design remains. Routes, authentication handlers, Latest/For You behavior, Public/Private composer choices, posting tools, reactions, comments, saving/sharing, account/security destinations, Page/Public Group separation and native free-edition restrictions are preserved. Dedicated Messenger retains its existing light conversation panels on the selected themed canvas; explicit dark text prevents unreadable inherited pale text on those light panels. Chat handlers and host-only routing are unchanged.

Use the source files at the archive root with your existing website repository and deployment process. Keep your current Render environment variables, PostgreSQL database and runtime settings. This archive is website code—not a database backup, IPA, native binary or Apple submission package. No new production dependencies, schema migrations or deployment configuration changes were introduced.

Existing commands remain:

```bash
npm ci
npm run check
npm test
npm run build
npm start
```

`npm start` is the existing production entry point and requires your normal environment. Do not substitute the sample preview server for production. No Render deployment, live database change, native/TestFlight upload or Apple action has been performed by this amendment.

## Safe preview and evidence

The Manus Preview panel is an unpublished sample interface. For a local reproducible sample only, use `node qa/preview.mjs` after dependency installation. It intercepts API calls and uses invented profiles, posts and headlines, without connecting to production accounts or data. Do not enter real credentials or deploy that harness.

The focused theme checks are `python3 qa/theme_checks.py`, using Python Playwright and system Chromium as QA tools, not production dependencies. New evidence is under `qa/results/themes-2026-12-05/` and `qa/screenshots/themes-2026-12-05/`. The separate historical 39-case readability evidence remains untouched in its earlier directory. The final notes distinguish fresh/targeted sample checks, independent source review and still-unverified live-backend/native/cross-browser behavior.
