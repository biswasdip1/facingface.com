import type { Express } from "express";
import {
  CHILD_SAFETY_PATH, CHILD_SAFETY_TITLE, CHILD_SAFETY_UPDATED,
  CHILD_SAFETY_INTRO, CHILD_SAFETY_SECTIONS, CHILD_SAFETY_CONTACT,
} from "../shared/childSafety";

export function escapeSafetyHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function renderChildSafetyHtml(): string {
  const esc = escapeSafetyHtml;
  const sections = CHILD_SAFETY_SECTIONS.map(section => `<section id="${esc(section.id)}"><h2>${esc(section.title)}</h2>${section.paragraphs.map(p => `<p>${esc(p)}</p>`).join("")}${section.bullets.length ? `<ul>${section.bullets.map(p => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}</section>`).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(CHILD_SAFETY_TITLE)}</title><meta name="description" content="FacingFace standards against child sexual abuse and exploitation, reporting instructions and child-safety contact."><style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#fff;color:#202124;font-family:Arial,Helvetica,sans-serif;line-height:1.65}header{border-bottom:1px solid #e5e7eb;padding:14px 20px}header a{display:inline-flex;align-items:center;gap:10px;font-weight:700;text-decoration:none;color:#202124}header img{width:32px;height:32px;border-radius:6px;background:#e63329}main{max-width:820px;margin:auto;padding:32px 20px 48px}h1{font-size:28px;line-height:1.25;margin:0 0 8px}h2{font-size:20px;line-height:1.4;margin:28px 0 10px}p{margin:12px 0}li{margin:8px 0}a{color:#b91c1c;overflow-wrap:anywhere}a:focus-visible{outline:3px solid #1877f2;outline-offset:4px}.updated{color:#5f6368;font-size:13px}.actions{display:flex;flex-wrap:wrap;gap:12px 24px;padding:16px;border:1px solid #e5e7eb;border-radius:8px;margin:20px 0}footer{border-top:1px solid #e5e7eb;text-align:center;padding:24px 20px;font-size:14px}footer a{margin:0 10px}@media(max-width:480px){h1{font-size:24px}main{padding-top:24px}}
</style></head><body><header><a href="/"><img src="/brand/facingface-mark-192-20261103.png" alt=""><span>FacingFace</span></a></header><main><h1>${esc(CHILD_SAFETY_TITLE)}</h1><p class="updated">Last updated ${esc(CHILD_SAFETY_UPDATED)}</p><p>${esc(CHILD_SAFETY_INTRO)}</p><nav class="actions" aria-label="Safety reporting"><a href="/contact-support?topic=child-safety">Report a child-safety concern in-app</a><a href="mailto:${esc(CHILD_SAFETY_CONTACT)}?subject=FacingFace%20child-safety%20concern">Email the child-safety contact</a></nav>${sections}</main><footer><a href="/">FacingFace</a><a href="/help">Help</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><p>FacingFace.com · ${esc(CHILD_SAFETY_CONTACT)}</p></footer></body></html>`;
}

// Register before SPA/static fallbacks. A normal GET/HEAD returns complete,
// read-only policy HTML even with no session, database or JavaScript.
export function registerChildSafetyPage(app: Express): void {
  app.get([CHILD_SAFETY_PATH, `${CHILD_SAFETY_PATH}/`], (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    res.status(200).type("html").send(renderChildSafetyHtml());
  });
}
