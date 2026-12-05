import { load } from "cheerio";

export type NewsFeedItem = {
  title: string;
  link: string;
  sourceName: string;
  language: string;
  publishedAt: string | null;
  imageUrl?: string | null;
};

function decodeHtmlEntities(value: string): string {
  // A textarea decodes HTML/numeric entities without treating the title as
  // markup. Escape '<' so even a literal closing tag remains ordinary text.
  return load(`<textarea>${value.replace(/</g, "&lt;")}</textarea>`, {}, false)
    .text()
    .trim();
}

function safeHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

/** Resolve only feed-supplied HTTP(S) images; this helper performs no I/O. */
export function resolveNewsImageUrl(
  value: string | undefined | null,
  baseUrl?: string,
  fallbackBaseUrl?: string,
): string | null {
  const candidate = value?.trim();
  if (
    !candidate ||
    candidate.startsWith("#") ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return null;
  }
  const base =
    (baseUrl && safeHttpUrl(baseUrl)) ||
    (fallbackBaseUrl && safeHttpUrl(fallbackBaseUrl)) ||
    undefined;
  try {
    const resolved = new URL(candidate, base || undefined);
    return safeHttpUrl(resolved.href)?.href ?? null;
  } catch {
    return null;
  }
}

function isImage(type?: string, medium?: string, url?: string): boolean {
  if (medium) return medium.toLowerCase() === "image";
  if (type) return /^image\//i.test(type.trim());
  // Some feeds omit MIME/medium but explicitly point to an image filename.
  return /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i.test(url ?? "");
}

/** Parse a feed without fetching article pages, images, or any other resource. */
export function parseRssItems(
  xml: string,
  sourceName: string,
  language: string,
  limit: number,
  feedUrl?: string,
): NewsFeedItem[] {
  const $ = load(xml, {
    xml: {
      lowerCaseTags: true,
      lowerCaseAttributeNames: true,
    },
  });
  const rssItems = $("item");
  const entries = rssItems.length ? rssItems : $("entry");
  return entries
    .toArray()
    .slice(0, limit)
    .map((element): NewsFeedItem => {
      const item = $(element);
      const readTag = (tag: string): string | null => {
        const node = item.children(tag).first();
        return node.length ? decodeHtmlEntities(node.text()) : null;
      };
      const title = readTag("title") ?? "News update";
      const links = item.children("link");
      // Atom enclosures/self links are not article links. Prefer alternate (or
      // the Atom default relation) even when an enclosure precedes the article.
      const atomLink = links
        .filter((_index, node) => {
          const rel = $(node).attr("rel")?.toLowerCase();
          return !!$(node).attr("href") && (!rel || rel === "alternate");
        })
        .first()
        .attr("href");
      const textLink = readTag("link");
      const link =
        textLink ||
        (atomLink && decodeHtmlEntities(atomLink)) ||
        (textLink ?? "#");
      const publishedAt =
        readTag("pubdate") ?? readTag("published") ?? readTag("updated");
      // Keep the API's article link unchanged; normalize it only for image bases.
      const articleBase =
        link !== "#"
          ? (resolveNewsImageUrl(link, feedUrl) ?? undefined)
          : undefined;
      let imageUrl: string | null = null;
      const tryImage = (url?: string) => {
        imageUrl ??= resolveNewsImageUrl(url, feedUrl, articleBase);
      };

      item.find("media\\:thumbnail").each((_index, node) => {
        tryImage($(node).attr("url"));
      });
      item.find("media\\:content").each((_index, node) => {
        const media = $(node);
        if (
          isImage(media.attr("type"), media.attr("medium"), media.attr("url"))
        ) {
          tryImage(media.attr("url"));
        }
      });
      item.children("enclosure").each((_index, node) => {
        const enclosure = $(node);
        if (isImage(enclosure.attr("type"), undefined, enclosure.attr("url"))) {
          tryImage(enclosure.attr("url"));
        }
      });
      links
        .filter(
          (_index, node) => $(node).attr("rel")?.toLowerCase() === "enclosure",
        )
        .each((_index, node) => {
          const enclosure = $(node);
          if (
            isImage(enclosure.attr("type"), undefined, enclosure.attr("href"))
          ) {
            tryImage(enclosure.attr("href"));
          }
        });

      for (const tag of [
        "content\\:encoded",
        "description",
        "content",
        "summary",
      ]) {
        if (imageUrl) break;
        item.children(tag).each((_index, node) => {
          if (tag === "content" || tag === "summary") {
            const bodyNode = $(node);
            const type = bodyNode.attr("type")?.trim().toLowerCase();
            // Atom defaults to plain text. Only declared HTML/XHTML bodies are
            // markup, and out-of-line content is never fetched or interpreted.
            if (
              !item.is("entry") ||
              !["html", "xhtml"].includes(type ?? "") ||
              bodyNode.attr("src")
            )
              return;
          }
          // CDATA/escaped HTML is text; actual embedded markup is serialized.
          const body = $(node).children().length
            ? ($(node).html() ?? "")
            : $(node).text();
          const html = load(body, {}, false);
          html("*")
            .filter(
              (_imageIndex, image) =>
                image.type === "tag" &&
                /(?:^|:)img$/.test(image.name) &&
                !!html(image).attr("src"),
            )
            .each((_imageIndex, image) => {
              const img = html(image);
              // Do not use an explicitly declared one-pixel tracking image.
              if (
                [img.attr("width"), img.attr("height")].some(
                  (size) => size && Number(size) > 0 && Number(size) <= 1,
                )
              ) {
                return;
              }
              imageUrl ??= resolveNewsImageUrl(
                img.attr("src"),
                articleBase,
                feedUrl,
              );
            });
        });
      }
      return { title, link, sourceName, language, publishedAt, imageUrl };
    })
    .filter((item) => item.title && item.link);
}
