import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRssItems, resolveNewsImageUrl } from "./newsFeed";

const feedUrl = "https://publisher.example/feeds/latest.xml";
const articleUrl = "https://publisher.example/news/story.html";

function rss(body: string): string {
  return `<rss xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>${body}</channel></rss>`;
}

function item(extra = "", title = "Article", link = articleUrl): string {
  return `<item><title>${title}</title><link>${link}</link>${extra}</item>`;
}

function parseOne(extra = "", title = "Article", link = articleUrl) {
  return parseRssItems(
    rss(item(extra, title, link)),
    "Publisher",
    "en",
    4,
    feedUrl,
  )[0];
}

afterEach(() => vi.unstubAllGlobals());

describe("feed-provided article thumbnails", () => {
  it("preserves existing fields and supplies null when no article image exists", () => {
    expect(
      parseOne("<pubDate>Thu, 03 Dec 2026 12:00:00 GMT</pubDate>"),
    ).toEqual({
      title: "Article",
      link: articleUrl,
      sourceName: "Publisher",
      language: "en",
      publishedAt: "Thu, 03 Dec 2026 12:00:00 GMT",
      imageUrl: null,
    });
  });

  it.each([
    [
      '<media:thumbnail url="https://cdn.example/photo.jpg" />',
      "https://cdn.example/photo.jpg",
    ],
    [
      '<media:group><media:thumbnail url="//cdn.example/photo.jpg" /></media:group>',
      "https://cdn.example/photo.jpg",
    ],
    [
      '<media:content url="images/photo" medium="image" />',
      "https://publisher.example/feeds/images/photo",
    ],
    [
      '<media:content url="/photo" type="image/jpeg" />',
      "https://publisher.example/photo",
    ],
    [
      '<media:content url="/photo.webp?width=400" />',
      "https://publisher.example/photo.webp?width=400",
    ],
    [
      '<enclosure url="/photo" type="image/png" />',
      "https://publisher.example/photo",
    ],
    [
      '<enclosure url="photo.avif" />',
      "https://publisher.example/feeds/photo.avif",
    ],
    [
      '<MEDIA:THUMBNAIL URL="/photo.jpg" />',
      "https://publisher.example/photo.jpg",
    ],
  ])("reads image metadata %s", (extra, expected) => {
    expect(parseOne(extra).imageUrl).toBe(expected);
  });

  it("prefers media thumbnail, then image content, then enclosure, then body image", () => {
    const thumbnail = '<media:thumbnail url="/thumb.jpg" />';
    const content = '<media:content medium="image" url="/content.jpg" />';
    const enclosure = '<enclosure type="image/jpeg" url="/enclosure.jpg" />';
    const body = '<description><![CDATA[<img src="/body.jpg">]]></description>';
    expect(parseOne(body + enclosure + content + thumbnail).imageUrl).toBe(
      "https://publisher.example/thumb.jpg",
    );
    expect(parseOne(body + enclosure + content).imageUrl).toBe(
      "https://publisher.example/content.jpg",
    );
    expect(parseOne(body + enclosure).imageUrl).toBe(
      "https://publisher.example/enclosure.jpg",
    );
    expect(parseOne(body).imageUrl).toBe("https://publisher.example/body.jpg");
  });

  it("skips unsafe or empty metadata candidates and continues to a valid candidate", () => {
    expect(
      parseOne(`
      <media:thumbnail url="javascript:alert(1)" />
      <media:thumbnail url="" />
      <media:content type="image/jpeg" url="https://user:pass@cdn.example/a.jpg" />
      <enclosure type="image/jpeg" url="/safe.jpg" />
    `).imageUrl,
    ).toBe("https://publisher.example/safe.jpg");
  });

  it.each([
    '<media:content type="video/mp4" url="/video.mp4" />',
    '<media:content medium="video" url="/video.jpg" />',
    '<media:content type="audio/mpeg" url="/audio.jpg" />',
    '<media:content url="/unknown-resource" />',
    '<enclosure type="application/pdf" url="/document.jpg" />',
    '<enclosure type="audio/mpeg" url="/podcast.mp3" />',
  ])(
    "does not mistake non-image media for an article thumbnail: %s",
    (extra) => {
      expect(parseOne(extra).imageUrl).toBeNull();
    },
  );

  it("does not use channel logos, feed icons, or another item's image", () => {
    const xml = rss(`
      <image><url>https://cdn.example/logo.jpg</url></image>
      <media:thumbnail url="https://cdn.example/channel.jpg" />
      ${item()}
      ${item('<media:thumbnail url="/second.jpg" />', "Second")}
    `);
    const results = parseRssItems(xml, "Publisher", "en", 4, feedUrl);
    expect(results[0].imageUrl).toBeNull();
    expect(results[1].imageUrl).toBe("https://publisher.example/second.jpg");
  });

  it("uses a safe article link when the feed base was not supplied", () => {
    const results = parseRssItems(
      rss(item('<media:thumbnail url="photo.jpg" />')),
      "Publisher",
      "en",
      4,
    );
    expect(results[0].imageUrl).toBe(
      "https://publisher.example/news/photo.jpg",
    );
  });

  it("validates XML-decoded image URLs rather than accepting an encoded unsafe scheme", () => {
    expect(
      parseOne('<media:thumbnail url="&#x6a;avascript:alert(1)" />').imageUrl,
    ).toBeNull();
    expect(
      parseOne(
        '<media:thumbnail url="https://user&#58;pass&#64;cdn.example/photo.jpg" />',
      ).imageUrl,
    ).toBeNull();
  });
});

describe("RSS article-body HTML images", () => {
  it.each([
    '<content:encoded><![CDATA[<p>Story</p><img src="images/photo.jpg" alt="Article">]]></content:encoded>',
    '<description><![CDATA[<p>Story</p><img src="images/photo.jpg" alt="Article">]]></description>',
    "<description>&lt;p&gt;Story&lt;/p&gt;&lt;img src=&quot;images/photo.jpg&quot;&gt;</description>",
    '<description><p>Story</p><img src="images/photo.jpg" /></description>',
  ])("parses supplied HTML without fetching: %s", (extra) => {
    expect(parseOne(extra).imageUrl).toBe(
      "https://publisher.example/news/images/photo.jpg",
    );
  });

  it("prefers content:encoded over description and decodes image query entities", () => {
    expect(
      parseOne(`
      <description><![CDATA[<img src="/description.jpg">]]></description>
      <content:encoded><![CDATA[<img src="//cdn.example/article.jpg?width=400&amp;height=200">]]></content:encoded>
    `).imageUrl,
    ).toBe("https://cdn.example/article.jpg?width=400&height=200");
  });

  it("skips unsafe, missing, fragment-only, and explicit tracking-pixel images", () => {
    expect(
      parseOne(`<description><![CDATA[
      <img src="data:image/png;base64,abc">
      <img src="javascript:alert(1)">
      <img src="https://user:pass@cdn.example/a.jpg">
      <img src="">
      <img src="#photo">
      <img src="/pixel.gif" width="1" height="1">
      <img alt="No URL">
      <img src="/article.jpg" width="640" height="400">
    ]]></description>`).imageUrl,
    ).toBe("https://publisher.example/article.jpg");
  });

  it("resolves an article-relative body image using a relative article link", () => {
    expect(
      parseOne(
        '<description><![CDATA[<img src="photo.jpg">]]></description>',
        "Article",
        "../news/story.html",
      ).imageUrl,
    ).toBe("https://publisher.example/news/photo.jpg");
  });

  it("falls back to the feed URL when the article link is missing or unsafe", () => {
    expect(
      parseOne(
        '<description><![CDATA[<img src="photo.jpg">]]></description>',
        "Article",
        "javascript:alert(1)",
      ).imageUrl,
    ).toBe("https://publisher.example/feeds/photo.jpg");
    expect(
      parseRssItems(
        rss(
          '<item><title>Article</title><description><![CDATA[<img src="photo.jpg">]]></description></item>',
        ),
        "Publisher",
        "en",
        4,
        feedUrl,
      )[0].imageUrl,
    ).toBe("https://publisher.example/feeds/photo.jpg");
  });

  it("returns null when supplied HTML has no usable article image", () => {
    expect(
      parseOne(
        '<description><![CDATA[<p>Text only</p><img src="data:image/png;base64,abc">]]></description>',
      ).imageUrl,
    ).toBeNull();
  });
});

describe("Atom image enclosures and existing metadata", () => {
  it("keeps the alternate article URL even if self/enclosure links appear first", () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
      <title>Atom &#8216;story&#8217;</title>
      <link rel="self" href="https://publisher.example/entry.xml" />
      <link rel="enclosure" type="image/jpeg" href="/atom.jpg" />
      <link rel="alternate" href="${articleUrl}" />
      <published>2026-12-03T12:00:00Z</published>
      <updated>2026-12-04T12:00:00Z</updated>
    </entry></feed>`;
    expect(parseRssItems(xml, "Atom Publisher", "fr", 4, feedUrl)).toEqual([
      {
        title: "Atom ‘story’",
        link: articleUrl,
        sourceName: "Atom Publisher",
        language: "fr",
        publishedAt: "2026-12-03T12:00:00Z",
        imageUrl: "https://publisher.example/atom.jpg",
      },
    ]);
  });

  it("supports default alternate links, updated dates, and ignores audio enclosures", () => {
    const xml = `<feed><entry><title>Atom</title>
      <link href="${articleUrl}" />
      <link rel="enclosure" type="audio/mpeg" href="/audio.mp3" />
      <updated>2026-12-04T12:00:00Z</updated>
    </entry></feed>`;
    expect(parseRssItems(xml, "Publisher", "en", 4, feedUrl)[0]).toMatchObject({
      link: articleUrl,
      publishedAt: "2026-12-04T12:00:00Z",
      imageUrl: null,
    });
  });
});

describe("Atom supplied HTML/XHTML body thumbnails", () => {
  const parseAtom = (body: string) =>
    parseRssItems(
      `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom body</title><link href="${articleUrl}" />${body}</entry></feed>`,
      "Publisher",
      "en",
      4,
      feedUrl,
    )[0];

  it.each([
    '<content type="html"><![CDATA[<img src="images/photo.jpg">]]></content>',
    '<content type="html">&lt;img src=&quot;images/photo.jpg&quot;&gt;</content>',
    '<content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><img src="images/photo.jpg" /></div></content>',
    '<content type="xhtml"><x:div xmlns:x="http://www.w3.org/1999/xhtml"><x:img src="images/photo.jpg" /></x:div></content>',
    '<summary type="html"><![CDATA[<img src="images/photo.jpg">]]></summary>',
    '<summary type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><img src="images/photo.jpg" /></div></summary>',
  ])(
    "reads declared Atom markup with article-relative resolution: %s",
    (body) => {
      expect(parseAtom(body).imageUrl).toBe(
        "https://publisher.example/news/images/photo.jpg",
      );
    },
  );

  it.each([
    '<content type="text">&lt;img src="/literal.jpg"&gt;</content>',
    '<summary>&lt;img src="/literal.jpg"&gt;</summary>',
    '<content type="application/json"><![CDATA[<img src="/literal.jpg">]]></content>',
    '<content type="html" src="https://cdn.example/external.html"><![CDATA[<img src="/literal.jpg">]]></content>',
  ])("ignores plain-text or out-of-line Atom content: %s", (body) => {
    expect(parseAtom(body).imageUrl).toBeNull();
  });

  it("preserves metadata priority, unsafe URL rejection and tracking-pixel exclusion", () => {
    const body =
      '<content type="html"><![CDATA[<img src="javascript:alert(1)"><img src="https://user:pass@cdn.example/photo.jpg"><img src="/pixel.gif" width="1"><img src="//cdn.example/body.jpg">]]></content>';
    expect(parseAtom(body).imageUrl).toBe("https://cdn.example/body.jpg");
    expect(
      parseAtom(
        '<link rel="enclosure" type="image/jpeg" href="/enclosure.jpg" />' +
          body,
      ).imageUrl,
    ).toBe("https://publisher.example/enclosure.jpg");
  });

  it("does not fetch Atom bodies or supplied images", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Network forbidden");
    });
    vi.stubGlobal("fetch", fetchSpy);
    parseAtom(
      '<content type="html"><![CDATA[<img src="https://cdn.example/photo.jpg">]]></content>',
    );
    parseAtom(
      '<content type="html" src="https://cdn.example/external.html" />',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("title decoding and feed compatibility", () => {
  it.each([
    ["The &#8216;story&#8217; &#x2014; &#x1F30D;", "The ‘story’ — 🌍"],
    [
      "<![CDATA[The &#8216;story&#8217; &ldquo;quoted&rdquo; &amp; more]]>",
      "The ‘story’ “quoted” & more",
    ],
    [
      "&amp;#8216;story&amp;#8217; &amp;ldquo;quoted&amp;rdquo;",
      "‘story’ “quoted”",
    ],
    [
      "A &lt; B &amp; C &quot;quoted&quot; &apos;word&apos;",
      "A < B & C \"quoted\" 'word'",
    ],
    [
      "<![CDATA[&lt;img src=x onerror=alert(1)&gt;]]>",
      "<img src=x onerror=alert(1)>",
    ],
    [
      "<![CDATA[</textarea><script>alert(1)</script>]]>",
      "</textarea><script>alert(1)</script>",
    ],
  ])(
    "decodes entities but returns an ordinary text string: %s",
    (title, expected) => {
      expect(parseOne("", title).title).toBe(expected);
    },
  );

  it("preserves source order and slices before filtering empty titles, as before", () => {
    const xml = rss(
      item("", "First") + item("", "") + item("", "Third") + item("", "Fourth"),
    );
    expect(
      parseRssItems(xml, "Publisher", "en", 3, feedUrl).map(
        (result) => result.title,
      ),
    ).toEqual(["First", "Third"]);
  });

  it("preserves default title/link/date, empty feed behavior, and the per-source limit", () => {
    expect(
      parseRssItems(
        rss("<item><description>No image</description></item>"),
        "Publisher",
        "en",
        4,
        feedUrl,
      )[0],
    ).toMatchObject({
      title: "News update",
      link: "#",
      publishedAt: null,
      imageUrl: null,
    });
    expect(parseRssItems(rss(""), "Publisher", "en", 4, feedUrl)).toEqual([]);
    expect(
      parseRssItems(rss(item() + item()), "Publisher", "en", 1, feedUrl),
    ).toHaveLength(1);
  });

  it("continues to filter empty RSS links without backfilling past the limit", () => {
    const xml = rss(
      item("", "Empty link", "") + item("", "Second") + item("", "Third"),
    );
    expect(
      parseRssItems(xml, "Publisher", "en", 2, feedUrl).map(
        (result) => result.title,
      ),
    ).toEqual(["Second"]);
  });

  it("prefers RSS items over Atom entries when both are present", () => {
    expect(
      parseRssItems(
        rss(item("", "RSS") + "<entry><title>Atom</title></entry>"),
        "Publisher",
        "en",
        4,
        feedUrl,
      ).map((result) => result.title),
    ).toEqual(["RSS"]);
  });

  it("performs no network calls for media, enclosure, or HTML image URLs", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Network access is forbidden in parser tests");
    });
    vi.stubGlobal("fetch", fetchSpy);
    parseOne('<media:thumbnail url="https://cdn.example/image.jpg" />');
    parseOne(
      '<enclosure type="image/jpeg" url="https://cdn.example/image.jpg" />',
    );
    parseOne(
      '<description><![CDATA[<img src="https://cdn.example/image.jpg">]]></description>',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("safe image URL resolution", () => {
  it.each([
    ["https://cdn.example/photo.jpg", "https://cdn.example/photo.jpg"],
    ["http://cdn.example/photo.jpg", "http://cdn.example/photo.jpg"],
    ["//cdn.example/photo.jpg", "https://cdn.example/photo.jpg"],
    ["/photo.jpg", "https://publisher.example/photo.jpg"],
    ["../photo.jpg", "https://publisher.example/photo.jpg"],
    [" photo.jpg ", "https://publisher.example/feeds/photo.jpg"],
  ])("accepts and resolves HTTP(S) image URL %s", (value, expected) => {
    expect(resolveNewsImageUrl(value, feedUrl)).toBe(expected);
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:image/png;base64,abc",
    "file:///tmp/photo.jpg",
    "ftp://cdn.example/photo.jpg",
    "blob:https://cdn.example/id",
    "https://user:pass@cdn.example/photo.jpg",
    "https://user@cdn.example/photo.jpg",
    "//user:pass@cdn.example/photo.jpg",
    "https://cdn.example:bad/photo.jpg",
    "https://",
    "",
    " ",
    "#photo",
    "java\tscript:alert(1)",
    "https://cdn.example/\nphoto.jpg",
  ])("rejects unsafe or unusable image URL %s", (value) => {
    expect(resolveNewsImageUrl(value, feedUrl)).toBeNull();
  });

  it("rejects relative images without a safe base and never inherits credentials", () => {
    expect(resolveNewsImageUrl("photo.jpg")).toBeNull();
    expect(resolveNewsImageUrl("//cdn.example/photo.jpg")).toBeNull();
    expect(
      resolveNewsImageUrl(
        "photo.jpg",
        "https://user:pass@publisher.example/feed.xml",
      ),
    ).toBeNull();
    expect(
      resolveNewsImageUrl("photo.jpg", "javascript:alert(1)", articleUrl),
    ).toBe("https://publisher.example/news/photo.jpg");
    expect(
      resolveNewsImageUrl(
        "https://cdn.example/photo.jpg",
        "file:///tmp/feed.xml",
      ),
    ).toBe("https://cdn.example/photo.jpg");
  });
});
