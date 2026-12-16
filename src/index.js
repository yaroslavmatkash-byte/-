
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/youtube-videos") {
      try {
        const channelUrl =
          "https://www.youtube.com/@ДаЭтоМайкст";

        const page = await fetch(channelUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0"
          }
        });

        if (!page.ok) {
          throw new Error("Не удалось открыть канал YouTube");
        }

        const html = await page.text();

        const match =
          html.match(/"channelId":"(UC[\w-]{22})"/) ||
          html.match(/channel\/(UC[\w-]{22})/);

        if (!match) {
          throw new Error("Не найден ID YouTube-канала");
        }

        const feed = await fetch(
          "https://www.youtube.com/feeds/videos.xml?channel_id=" +
          match[1]
        );

        if (!feed.ok) {
          throw new Error("Не удалось загрузить RSS YouTube");
        }

        const xml = await feed.text();

        const decode = (value) => value
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&#39;/g, "'");

        const entries = [
          ...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)
        ];

        const videos = entries.slice(0, 6).map(entry => {
          const content = entry[1];

          const id = content.match(
            /<yt:videoId>(.*?)<\/yt:videoId>/
          )?.[1];

          const title = content.match(
            /<title>([\s\S]*?)<\/title>/
          )?.[1];

          const published = content.match(
            /<published>(.*?)<\/published>/
          )?.[1];

          if (!id) return null;

          return {
            title: decode(title || "Новое видео"),
            video: `https://www.youtube.com/watch?v=${id}`,
            image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            published
          };
        }).filter(Boolean);

        return Response.json(
          { videos },
          {
            headers: {
              "Cache-Control": "public, max-age=300"
            }
          }
        );

      } catch (error) {
        return Response.json(
          { videos: [], error: error.message },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};
