const CHANNEL_URL = "https://www.youtube.com/@ДаЭтоМайкст";
const FEED_URL = "https://www.youtube.com/feeds/videos.xml?channel_id=";

function decodeXml(value = "") {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export default async () => {
  try {
    const channelPage = await fetch(CHANNEL_URL, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MaixtSite/1.0)" }
    });
    if (!channelPage.ok) throw new Error("Не удалось открыть страницу YouTube-канала");

    const pageText = await channelPage.text();
    const idMatch =
      pageText.match(/"channelId"\s*:\s*"(UC[a-zA-Z0-9_-]{20,})"/) ||
      pageText.match(/"externalId"\s*:\s*"(UC[a-zA-Z0-9_-]{20,})"/);

    if (!idMatch) throw new Error("Не удалось определить ID YouTube-канала");

    const feedResponse = await fetch(FEED_URL + encodeURIComponent(idMatch[1]), {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MaixtSite/1.0)" }
    });
    if (!feedResponse.ok) throw new Error("Не удалось получить ленту YouTube");

    const xml = await feedResponse.text();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((match) => {
      const entry = match[1];
      const pick = (tag) => {
        const found = entry.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`));
        return found ? decodeXml(found[1].trim()) : "";
      };
      const videoId = pick("yt:videoId");
      if (!videoId) return null;
      return {
        title: pick("title"),
        video: `https://www.youtube.com/watch?v=${videoId}`,
        image: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        published: pick("published")
      };
    }).filter(Boolean);

    return new Response(JSON.stringify({ videos: entries }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=300"
      }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message, videos: [] }), {
      status: 502,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }
};
