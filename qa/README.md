# Website preview and QA harness

This directory is **non-production**. `node qa/preview.mjs` serves the real React source through Vite with an isolated fixture API. It does not import the backend, read backend secrets or contact the production database. Every `/api` route terminates in the harness; unsupported writes fail explicitly. The conspicuous sample label is injected only by this server and is not part of production HTML or React.

Use `npm ci` then `node qa/preview.mjs` for an unpublished local/sample preview on port 3000. Sample names, posts, profile counts and unread badges are invented test data. Supported reactions, bookmarks and comments are memory-only, shared within this process, and reset on restart. Do not enter real credentials, upload private files or deploy this command. Use the unchanged `npm run build` and `npm start` production commands for the actual application with its existing Render environment.

The layout-refinement preview includes four sample recent viewers (initials when no photo is set) and English/Nepali headlines explicitly marked as sample/invented. Their `example.invalid` links are intentionally not real news destinations. These fixtures exist only in this harness; production keeps using the existing real profile and news APIs.

The harness cannot verify authentication, authorization, database persistence, uploads, video processing, push delivery or real-time calls. Those remain staging/physical-device release checks.

## Refinement checks

With the isolated server running, `python3 qa/browser_checks.py` exercises the existing 50 sample-interface cases and refreshes the screenshots. `python3 qa/refinement_checks.py` measures the wider columns, under-portrait viewer pile, cover presentation and owner/other boundaries. `python3 qa/refinement_edge_checks.py` adds synthetic response overrides for five photo thumbnails, large counts, empty/broken avatars, long content, edit layout and a non-default saved cover crop. Its landscape test thumbnails are not purported portraits of real people; no file is selected or uploaded. These Python checks use Playwright and system Chromium, not extra production dependencies. Results are under `results/`.

## Sample photo attribution

`assets/phewa-lake-jean-marie-hullot.jpg`: “Phewa Lake in Pokhara” by Jean-Marie Hullot, 30 October 2014, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Phewa_Lake_in_Pokhara_%2815715573565%29.jpg), licensed [Creative Commons Attribution 2.0 Generic](https://creativecommons.org/licenses/by/2.0/). This copy is the Wikimedia 1280 × 853 thumbnail. No color edits; the interface may crop it to cover its image region. Used solely as clearly labelled sample post/profile media. The source creator does not endorse FacingFace. Attribution is also visible in the sample preview.
