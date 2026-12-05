# FacingFace — complete refined website update

**Latest cumulative handoff: 5 December 2026, compact feed entry and tidy cover controls.** This ZIP includes all earlier Option 2 redesign, font/width, six-theme, landing selection, rectangular story and cover-adjustment changes, plus the latest home, news and profile refinements. Earlier ZIPs do not need to be applied separately.

This guide supersedes older handoffs. The personal feed now uses the same compact invitation pattern as the Page feed; the separate inline typing box is intentionally removed. The previous tall full-masthead cover, narrow identity column, large home introduction, visible Continue label and cover controls below the biography are no longer current. Previous dated QA reports remain as history, not fresh evidence for this layout.

## What changed in this refinement

The home introduction is simply **“your daily connection”**. Redundant introduction, story and “Your feed” labels are removed; the existing **Latest / For You** controls remain. The personal feed has one compact avatar, sharing invitation and **+** row, matching the Page pattern. Click the invitation or + to open the existing full editor, the only place for typing. The underlying entry is hidden while the editor is open. There is no second inline typing box or visible Continue/helper label. Opening the editor does not publish a post. Existing locally saved drafts reopen in that editor; draft autosave, creation tools, audience settings and Page/Group isolation are retained.

The desktop news column is slightly wider and headed **“Today's Latest News”**. Articles show thumbnails where their RSS/Atom feed supplies an image. Missing or failed images use a tidy news-icon fallback, not an invented article photograph. Existing source configuration, news links, refresh intervals and administration are unchanged; no article-page scraping or additional server-side image fetch is introduced.

The profile has a **clear, short cover: 230 px desktop / 180 px mobile**. The avatar overlaps its lower edge. **View photo, Adjust photo and Change Cover are together in one tidy row directly below the cover**, before the name/biography; on narrow screens their labels may wrap inside equal-width buttons to keep the row usable. The name remains below the avatar and biography/details use the full width. Relationship actions and statistics remain below. Posts, Followers and **Fol.ing** numbers are quieter: 16 px desktop / 15 px mobile, with values unchanged. Empty covers stay compact. The adjustment preview measures the photo stage. Current-cover position-only Save, Cancel, new-cover upload/history, photo viewing, avatar crop, privacy and day/month birthday behavior remain available.

All six themes remain included: White, Light Blue, Soft Beige, Light Dark, midnight Dark Blue and FacingFace Red. Landing theme selection still switches and persists; with no saved choice visitors start Light Blue and members White. Existing rectangular home photo/video stories and compact Messenger uses remain unchanged.

## Update through your existing GitHub Desktop setup

1. Download and extract this **complete ZIP**. `package.json`, `render.yaml`, `client/` and `server/` are at the archive root, without an extra enclosing folder.
2. Copy the extracted contents into the local folder of your **same existing deployment repository**, replacing matching files and including the new files/folders. Use GitHub Desktop to review, commit and push the changes. Do not upload the ZIP itself as source or copy old `node_modules` / `dist`. No repository deletion is needed.
3. Keep the existing Render service, PostgreSQL database, `/var/data` media disk, backups and live environment variables. Do not replace secrets with `.env.example`, rotate credentials, detach the disk or create a replacement database/service.
4. Deploy the updated commit to your existing Render service when you are ready. Keep the existing settings below.

| Render setting | Existing value to keep |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Start command | `node dist/_core/index.js` |
| Health check | `/api/health` |
| `NODE_ENV` | `production` |
| `RUN_DATABASE_MIGRATIONS_ON_STARTUP` | `false` |

The dependency lockfiles, Render configuration, production startup and PostgreSQL schema are unchanged. **No new manual migration or schema reset is required for this interface update.** Retain the existing startup compatibility checks; do not replay the full migration history or run a database reset/schema push.

After Render reports your new commit live, check `https://www.facingface.com/api/health`, reload and sign in with your existing account. Confirm your existing content is present, then check compact invitation → one full editor, saved draft restoration, Latest / For You, news thumbnails, the below-cover tools row and Adjust photo. A saved vertical cover position can frame differently across screen shapes; position-only Save does not rewrite an older history row's crop. Existing remote-backed apps may load the website update after closing/reopening; no new native binary is included or claimed tested.

## Evidence and boundaries

Detailed fresh checks, prior evidence and operational limits are in `WEBSITE-DEPLOY-TEST-NOTES-2026-12-05.md` and the generated `PACKAGE-MANIFEST.json`.

**Dependency security note:** unchanged dependencies retain production advisories, including high-severity findings. Review relevant advisories before a live production rollout. Passing installation/build/UI checks is not security clearance; no forced upgrades were applied.

This package is website source, not a database/media backup, IPA/AAB or store-submission package. No live deployment, GitHub account operation, database/media write, native build, TestFlight upload or Apple action was performed while preparing it. Live authentication, real uploads/durable persistence and physical-device behavior still require your normal post-deployment checks. Supplied screenshots were not reopened.

Do **not** deploy `node qa/preview.mjs`: it is the separate invented-data QA harness, not the production start command. The ZIP excludes dependencies, compiled output, Git metadata, caches and real credentials; QA evidence is retained for traceability.
