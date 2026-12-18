export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Тест ИИ
    if (url.pathname === "/api/test-ai") {
      try {
        const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
          messages: [
            { role: "user", content: "Скажи одним словом: привет" }
          ],
          max_tokens: 20
        });

        return Response.json({
          success: true,
          raw: response
        });
      } catch (err) {
        return Response.json({
          success: false,
          error: err.message,
          stack: err.stack
        });
      }
    }

    // Обычные видео (чтобы сайт не ломался)
    if (url.pathname === "/api/youtube-videos") {
      try {
        const page = await fetch("https://www.youtube.com/@ДаЭтоМайкст", {
          headers: { "User-Agent": "Mozilla/5.0" }
        });
        const html = await page.text();
        const match = html.match(/"channelId":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/);
        if (!match) throw new Error("Не найден ID канала");

        const feed = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + match[1]);
        const xml = await feed.text();
        const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

        const videos = entries.slice(0, 6).map(entry => {
          const content = entry[1];
          const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
          const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
          if (!id) return null;
          return {
            title: title || "Видео",
            video: `https://www.youtube.com/watch?v=${id}`,
            image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
          };
        }).filter(Boolean);

        return Response.json({ videos });
      } catch (e) {
        return Response.json({ videos: [], error: e.message });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
