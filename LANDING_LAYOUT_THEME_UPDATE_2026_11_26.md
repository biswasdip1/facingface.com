# Landing layout, theme and text-size update (26 November 2026)

Visitor landing page only (signed out). Changes:

1. Desktop: the scrolling "Happening on FacingFace" column is now on the LEFT and the log-in / sign-up form on the RIGHT. On phones and narrow screens the sign-in form stays first, previews below. The HTML order is unchanged, so keyboard and screen-reader order still starts with sign-in.
2. Theme buttons (W, LB, Be, LD, DB) sit next to Pause. They are the same five themes as the signed-in header menu and use the same saved browser setting (`facingface-theme`), so the choice carries into the app after sign-in.
3. Larger, more spacious text closer to truthsocial.com: headline about 40px, body 16-17px, form fields 54px high, post text 17px, wider columns and taller scrolling area.

Files changed: `client/src/pages/Landing.tsx` (column order, theme-aware colours), `client/src/pages/Landing.module.css`, `client/src/components/LandingPostPreview.tsx` (theme buttons), `client/src/components/LandingPostPreview.module.css`, plus one test expectation update. Login, passkey, 2FA, sign-up, 13+ declaration, preview API, report-schema fix, YouTube protection and all signed-in pages are unchanged. No database, dependency or server change.
