// Test-only allowlist: removing these presentation additions must recover the
// exact pre-repair Page source, including every handler, permission and prop.
export const pageBannerHooks = [
  "ff-page-view", "ff-community-banner", "ff-community-banner-image",
  "ff-page-header", "ff-page-header-layout", "ff-page-logo", "ff-page-info",
  "ff-page-heading-row", "ff-page-title", "ff-community-header-actions",
  "ff-page-meta", "ff-page-about", "ff-page-cover-preview",
] as const;

export function withoutPageBannerLayout(source: string): string {
  let normalized = source.replace('import "@/components/page-banner.css";\n', "");
  for (const hook of pageBannerHooks) {
    normalized = normalized.replaceAll(`className="${hook} `, 'className="');
  }
  return normalized;
}
