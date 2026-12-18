export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // ===================== YOUTUBE VIDEOS =====================
    if (url.pathname === "/api/youtube-videos") {
      try {
        const videos = await getLatestVideos();
        return Response.json({ videos });
      } catch (error) {
        return Response.json(
          { videos: [], error: error.message },
          { status: 500 }
        );
      }
    }

    // ===================== COMMENTS GET =====================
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

    // ===================== COMMENTS POST =====================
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
          expirationTtl: 60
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

    // ===================== OPINIONS LIST =====================
    if (url.pathname === "/api/opinions" && request.method === "GET") {
      try {
        await processNewVideos(env);

        const list = await env.MAIXT_OPINIONS.list({ prefix: "game:" });
        const games = [];

        for (const key of list.keys) {
          const data = await env.MAIXT_OPINIONS.get(key.name, "json");
          if (data) {
            games.push({
              game: data.game,
              title: data.videoTitle,
              image: data.image,
              published: data.published,
              slug: data.slug
            });
          }
        }

        // Сортируем по дате (новые сверху)
        games.sort((a, b) => new Date(b.published) - new Date(a.published));

        return Response.json({ games });
      } catch (error) {
        console.error("OPINIONS LIST ERROR:", error);
        return Response.json(
          { games: [], error: error.message },
          { status: 500 }
        );
      }
    }

    // ===================== SINGLE OPINION =====================
    if (url.pathname.startsWith("/api/opinions/") && request.method === "GET") {
      try {
        const slug = url.pathname.replace("/api/opinions/", "").toLowerCase();
        const data = await env.MAIXT_OPINIONS.get("game:" + slug, "json");

        if (!data) {
          return Response.json(
            { error: "Мнение не найдено" },
            { status: 404 }
          );
        }

        return Response.json(data);
      } catch (error) {
        return Response.json(
          { error: error.message },
          { status: 500 }
        );
      }
    }

    // ===================== ASSETS =====================
    return env.ASSETS.fetch(request);
  }
};

// ===================== HELPERS =====================

async function getLatestVideos() {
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

  return entries.slice(0, 12).map(entry => {
    const content = entry[1];
    const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
    const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const published = content.match(/<published>(.*?)<\/published>/)?.[1];
    const media = content.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || "";

    if (!id) return null;

    return {
      id,
      title: decode(title || "Новое видео"),
      video: `https://www.youtube.com/watch?v=${id}`,
      image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      published,
      description: decode(media).trim()
    };
  }).filter(Boolean);
}

function extractGameName(title) {
  // Берём первые слова до разделителей
  const clean = title
    .replace(/\[.*?\]|\(.*?\)/g, "")
    .trim();

  // Популярные разделители
  const parts = clean.split(/[-–—|•·:]/);
  let name = parts[0].trim();

  // Если слишком длинное — берём первые 3-4 слова
  const words = name.split(/\s+/);
  if (words.length > 5) {
    name = words.slice(0, 4).join(" ");
  }

  return name || "Неизвестная игра";
}

function makeSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s]/gi, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
}

async function generateOpinion(env, video) {
  const prompt = `Ты — Майкст, русский ютубер, который снимает летсплеи и рассказывает своё честное мнение об играх.

На основе описания видео ниже напиши мнение об игре от первого лица в стиле Майкста.

Правила:
- Пиши живо, по-человечески, с лёгким юмором
- Не выдумывай то, чего нет в описании
- Структура ответа строго в JSON:
{
  "liked": ["что понравилось 1", "что понравилось 2"],
  "disliked": ["что не понравилось 1"],
  "summary": "общее впечатление в 2-4 предложениях"
}

Описание видео:
Название: ${video.title}
Описание: ${video.description.slice(0, 1500)}
`;

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        { role: "system", content: "Ты отвечаешь только валидным JSON без лишнего текста." },
        { role: "user", content: prompt }
      ],
      max_tokens: 800
    });

    let text = response.response || response.result || "";

    // Пытаемся вытащить JSON
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("AI не вернул JSON");

    const parsed = JSON.parse(jsonMatch[0]);

    return {
      liked: Array.isArray(parsed.liked) ? parsed.liked : [],
      disliked: Array.isArray(parsed.disliked) ? parsed.disliked : [],
      summary: parsed.summary || "Мнение пока формируется."
    };
  } catch (err) {
    console.error("AI ERROR:", err);
    return null;
  }
}

async function processNewVideos(env) {
  const videos = await getLatestVideos();

  for (const video of videos) {
    // Пропускаем видео без нормального описания
    if (!video.description || video.description.length < 40) continue;

    const gameName = extractGameName(video.title);
    const slug = makeSlug(gameName);
    const key = "game:" + slug;

    // Уже есть мнение по этой игре?
    const existing = await env.MAIXT_OPINIONS.get(key, "json");

    // Если мнение уже есть и это более старое видео — пропускаем
    if (existing && new Date(existing.published) >= new Date(video.published)) {
      continue;
    }

    // Генерируем мнение
    const opinion = await generateOpinion(env, video);
    if (!opinion) continue;

    const data = {
      game: gameName,
      slug,
      videoTitle: video.title,
      videoUrl: video.video,
      image: video.image,
      published: video.published,
      description: video.description.slice(0, 500),
      liked: opinion.liked,
      disliked: opinion.disliked,
      summary: opinion.summary,
      updatedAt: new Date().toISOString()
    };

    await env.MAIXT_OPINIONS.put(key, JSON.stringify(data));
  }
}
