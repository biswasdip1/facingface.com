# FacingFace Website — Option 2 community redesign

This is the complete cumulative **website source**, based on the 3 December 2026 “Faster Landing Previews” archive. All 339 original source files are retained. The signed-in feed, navigation, composer, post cards and profiles now have a warm-neutral/deep-teal community identity, while keeping the existing FacingFace mark and name. The source includes the earlier landing-preview speed changes. Historical update/deployment documents remain for continuity; this document describes the newest handoff.

## What changed

The member experience uses self-hosted Manrope headings, readable Inter body text, warm canvas surfaces, quieter card borders and a consistent teal interaction color. Existing White, Light Blue, Beige, Light Dark and Dark Blue options remain. The styling scope is activated only after authentication and is removed for visitors, including on logout; portalled dialogs inherit the member tokens.

Home has an editorial heading, a clearer community shortcut rail, a compact mobile Page/Public Group/Events row, a personalized composer invitation, a compact stories section and explicit Latest/For You controls. Latest remains the default. Posts retain media, links, reactions, comments, resharing, sharing, saving, editing and moderation. The seven reaction types have an explicit keyboard-operable chooser as well as the existing direct/hover/long-press behavior; totals and recent reactors remain visible above the action dock on mobile.

Navigation retains the 64px header, existing routes/search/account controls and badges. Mobile keeps all six destinations, scroll-hide/inert behavior and the open-direct-conversation dock exclusion. Desktop route overflow and the existing chat-tray interaction remain. The account flyout closes on outside click or Escape and restores focus to its trigger.

Profiles use a non-overlapping portrait/identity masthead with a larger landscape cover, clear relationship actions, readable statistics and an organized activity/sidebar layout. Existing editing, uploads, crop/view/history tools, owner-only profile-viewer information, photos, member card, relationships and private controls remain wired to their original queries/mutations. Visible Following labels use **Fol.ing**, including the Reels tab and Page-follow success message.

The composer still opens without an audience-selection popup. New posts default to **Public**; its audience dropdown offers only **Public** and **Private**. Media, poll, live, document, schedule, draft and social-metadata tools retain their existing logic. Page/Public Group content isolation and URL-preview suppression are unchanged. Their media, thumbnails, clickable links, comments and reactions remain handled by the original implementation.

## Latest refinement included

This cumulative revision also includes the requested layout follow-up. Home now uses a more open, fluid desktop main column inside a 1600px maximum shell; its news rail is 320px from 1280px viewport width and 360px from 1536px. These rules affect Home only, not every app container. News headlines have a slightly larger reading size.

The private profile-viewer summary now sits directly beneath the portrait rather than in a separate sidebar panel. Up to five recent viewers form an overlapping photo pile, using their real avatar or an initial fallback; the total, named profile links and private 30-day caption remain. A larger cover occupies roughly half the desktop masthead and becomes a full-width landscape region on phones. Actions/statistics share a compact desktop toolbar, with responsive stacking. Existing saved cover positioning and change/view controls are retained. The sample preview has invented English/Nepali news and several invented viewers for inspecting these layouts; production data is not replaced.

## Preview is sample-only and unpublished

Use the Manus **Preview** panel to inspect the redesign. It is deliberately connected to `qa/preview.mjs`, not the production server. The visible “Preview only · sample content · no live account” label identifies invented sample accounts, posts and counts. Reactions/bookmarks/comments supported there are memory-only. Unsupported writes and live uploads are blocked. Sample content and the label are not imported by production source.

To run that same isolated preview locally:

```bash
npm ci
node qa/preview.mjs
```

The local preview listens on port 3000. The preview-only links can switch between a sample member and the visitor view. Do not enter real credentials or private content there. See `qa/README.md` for limitations and sample-photo attribution.

## Actual website build and deployment configuration

The existing application dependencies, lockfile, backend runtime source, database schema, Vite configuration and `render.yaml` are unchanged. The existing build/start commands remain:

```bash
npm ci
npm run check
npm test
npm run build
npm start
```

Use the existing Render environment and external PostgreSQL/storage/authentication configuration when a future staging or production deployment is authorized. **Do not use `node qa/preview.mjs` as a production command.** No database migration is introduced by this redesign. Only an existing source-layout test’s obsolete literal expectations were updated; additional redesign tests were added separately.

No live website deployment, native build, TestFlight upload or Apple App Review submission was performed. The previous native iOS momentum adjustment remains a separate saved native-source change; this website ZIP neither replaces it nor contains a new IPA/AAB/APK. Existing installed WebView apps continue to show the currently deployed website until a separately authorized website deployment occurs.

## Validation and release status

Read `WEBSITE-TEST-AND-RELEASE-NOTES-2026-12-03.md` for actual check counts, remaining release gates and distinctions between sample UI checks and real backend/device testing. Screenshots and reproducible QA scripts are included under `qa/`. Build output and dependencies are intentionally excluded; this is a complete installable source archive, not a native binary or a deployed release.
