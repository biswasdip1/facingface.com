# Website preview and QA harness

This directory is **non-production**. `node qa/preview.mjs` serves the real React source through Vite with an isolated fixture API. It does not import the backend, read backend secrets or contact the production database. Every `/api` route terminates in the harness; unsupported writes fail explicitly. The conspicuous sample label is injected only by this server and is not part of production HTML or React.

Use `npm ci` then `node qa/preview.mjs` for an unpublished local/sample preview on port 3000. Sample names, posts, profile counts and unread badges are invented test data. Supported reactions, bookmarks and comments are memory-only, shared within this process, and reset on restart. Do not enter real credentials, upload private files or deploy this command. Use the unchanged `npm run build` and `npm start` production commands for the actual application with its existing Render environment.

The harness cannot verify authentication, authorization, database persistence, uploads, video processing, push delivery or real-time calls. Those remain staging/physical-device release checks.

## Sample photo attribution

`assets/phewa-lake-jean-marie-hullot.jpg`: “Phewa Lake in Pokhara” by Jean-Marie Hullot, 30 October 2014, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Phewa_Lake_in_Pokhara_%2815715573565%29.jpg), licensed [Creative Commons Attribution 2.0 Generic](https://creativecommons.org/licenses/by/2.0/). This copy is the Wikimedia 1280 × 853 thumbnail. No color edits; the interface may crop it to cover its image region. Used solely as clearly labelled sample post/profile media. The source creator does not endorse FacingFace. Attribution is also visible in the sample preview.

## 5 December readability pass

`python3 qa/readability_checks.py` uses the local sample harness to measure home/menu typography and layout at 320–1919 CSS pixels. Fresh screenshots and results are in dated `readability-2026-12-05` subdirectories; the 3 December evidence remains intact. News fixtures are now invented English and Nepali headlines with reserved `.invalid` links, solely to check typography. They are not fetched news or production feed settings.

Zoom cases model 125%, 150% and 200% layout reflow by using the corresponding CSS viewport width for a 1920px screen. Separate root-font-size cases check 125% and 200% text scaling. Neither substitutes for physical-device Safari/WebKit, native-shell checks or manual browser-toolbar zoom verification.
