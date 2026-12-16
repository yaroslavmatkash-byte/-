
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // YOUTUBE: последние 6 видео
    if (url.pathname === "/api/youtube-videos") {
      try {
        const page = await fetch(
          "https://www.youtube.com/@ДаЭтоМайкст",
          { headers: { "User-Agent": "Mozilla/5.0" } }
        );

        const html = await page.text();

        const match =
          html.match(/"channelId":"(UC[\w-]{22})"/) ||
          html.match(/channel\/(UC[\w-]{22})/);

        if (!match) throw new Error("Не найден ID канала");

        const feed = await fetch(
          "https://www.youtube.com/feeds/videos.xml?channel_id=" + match[1]
        );

        const xml = await feed.text();

        const decode = value => value
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&#39;/g, "'");

        const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

        const videos = entries.slice(0, 6).map(entry => {
          const content = entry[1];
          const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
          const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
          const published = content.match(/<published>(.*?)<\/published>/)?.[1];

          if (!id) return null;

          return {
            title: decode(title || "Новое видео"),
            video: `https://www.youtube.com/watch?v=${id}`,
            image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            published
          };
        }).filter(Boolean);

        return Response.json({ videos });
      } catch (error) {
        return Response.json(
          { videos: [], error: error.message },
          { status: 500 }
        );
      }
    }

    // COMMENTS: получить комментарии
    if (url.pathname === "/api/comments" && request.method === "GET") {
      try {
        const result = await env.MAIXT_COMMENTS.list({
          prefix: "comment:",
          limit: 100
        });

        const comments = await Promise.all(
          result.keys.map(async key => {
            return await env.MAIXT_COMMENTS.get(key.name, "json");
          })
        );

        comments.sort((a, b) =>
          new Date(b.createdAt) - new Date(a.createdAt)
        );

        return Response.json({ comments });
      } catch (error) {
        return Response.json(
          { error: "Не удалось загрузить комментарии" },
          { status: 500 }
        );
      }
    }

    // COMMENTS: отправить комментарий
    if (url.pathname === "/api/comments" && request.method === "POST") {
      try {
        const contentType = request.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
          return Response.json(
            { error: "Неверный формат данных" },
            { status: 415 }
          );
        }

        const body = await request.json();

        const nickname = String(body.nickname || "")
          .replace(/[\u0000-\u001F\u007F]/g, "")
          .trim()
          .slice(0, 24);

        const message = String(body.message || "")
          .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
          .trim()
          .slice(0, 500);

        if (nickname.length < 2 || message.length < 2) {
          return Response.json(
            { error: "Укажи ник и комментарий (минимум 2 символа)" },
            { status: 400 }
          );
        }

        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = "rate:" + ip;

        if (await env.MAIXT_COMMENTS.get(rateKey)) {
          return Response.json(
            { error: "Подожди немного перед следующим комментарием" },
            { status: 429 }
          );
        }

        const comment = {
          nickname,
          message,
          createdAt: new Date().toISOString()
        };

        const key = "comment:" + Date.now() + ":" + crypto.randomUUID();

        await env.MAIXT_COMMENTS.put(key, JSON.stringify(comment));

        await env.MAIXT_COMMENTS.put(rateKey, "1", {
          expirationTtl: 15
        });

        return Response.json({ success: true, comment });

      } catch (error) {
        console.error("COMMENT ERROR:", error);

        return Response.json(
          { error: error.message || "Неизвестная ошибка" },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};
