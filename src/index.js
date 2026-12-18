export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // ===================== DEBUG OPINIONS =====================
    if (url.pathname === "/api/opinions" && request.method === "GET") {
      try {
        const videos = await getLatestVideos();

        const debug = {
          videosFound: videos.length,
          videos: videos.map(v => ({
            title: v.title,
            descriptionLength: (v.description || "").length,
            descriptionPreview: (v.description || "").slice(0, 120),
            published: v.published
          })),
          existingOpinions: []
        };

        // Смотрим, что уже есть в KV
        const list = await env.MAIXT_OPINIONS.list({ prefix: "game:" });
        for (const key of list.keys) {
          const data = await env.MAIXT_OPINIONS.get(key.name, "json");
          if (data) {
            debug.existingOpinions.push({
              game: data.game,
              slug: data.slug,
              title: data.videoTitle
            });
          }
        }

        // Пробуем обработать одно видео
        let processResult = null;
        for (const video of videos) {
          if (!video.description || video.description.length < 30) continue;

          const gameName = extractGameName(video.title);
          const slug = makeSlug(gameName);
          const key = "game:" + slug;

          const existing = await env.MAIXT_OPINIONS.get(key, "json");
          if (existing) {
            processResult = { skipped: true, reason: "уже есть", game: gameName };
            break;
          }

          // Пробуем сгенерировать
          const opinion = await generateOpinion(env, video);
          
          if (!opinion) {
            processResult = { error: "AI не смог сгенерировать мнение", game: gameName };
            break;
          }

          const data = {
            game: gameName,
            slug,
            videoTitle: video.title,
            videoUrl: video.video,
            image: video.image,
            published: video.published,
            description: video.description.slice(0, 400),
            liked: opinion.liked,
            disliked: opinion.disliked,
            summary: opinion.summary,
            updatedAt: new Date().toISOString()
          };

          await env.MAIXT_OPINIONS.put(key, JSON.stringify(data));
          processResult = { success: true, game: gameName, slug };
          break;
        }

        debug.processResult = processResult;

        return Response.json(debug, { status: 200 });

      } catch (error) {
        return Response.json({
          error: error.message,
          stack: error.stack
        }, { status: 500 });
      }
    }

    // Остальные эндпоинты оставляем рабочими
    if (url.pathname === "/api/youtube-videos") {
      try {
        const videos = await getLatestVideos();
        return Response.json({ videos });
      } catch (error) {
        return Response.json({ videos: [], error: error.message }, { status: 500 });
      }
    }

    if (url.pathname === "/api/comments" && request.method === "GET") {
      try {
        const result = await env.MAIXT_COMMENTS.list({ prefix: "comment:", limit: 100 });
        const comments = await Promise.all(
          result.keys.map(async key => await env.MAIXT_COMMENTS.get(key.name, "json"))
        );
        comments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return Response.json({ comments });
      } catch (error) {
        return Response.json({ error: "Не удалось загрузить комментарии" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/comments" && request.method === "POST") {
      // оставляем старый код комментариев как был
      try {
        const body = await request.json();
        const nickname = String(body.nickname || "").trim().slice(0, 24);
        const message = String(body.message || "").trim().slice(0, 500);

        if (nickname.length < 2 || message.length < 2) {
          return Response.json({ error: "Укажи ник и комментарий" }, { status: 400 });
        }

        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = "rate:" + ip;
        if (await env.MAIXT_COMMENTS.get(rateKey)) {
          return Response.json({ error: "Подожди немного" }, { status: 429 });
        }

        const comment = { nickname, message, createdAt: new Date().toISOString() };
        const key = "comment:" + Date.now() + ":" + crypto.randomUUID();
        await env.MAIXT_COMMENTS.put(key, JSON.stringify(comment));
        await env.MAIXT_COMMENTS.put(rateKey, "1", { expirationTtl: 60 });

        return Response.json({ success: true, comment });
      } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};

// ===================== HELPERS =====================

async function getLatestVideos() {
  const page = await fetch("https://www.youtube.com/@ДаЭтоМайкст", {
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  const html = await page.text();

  const match =
    html.match(/"channelId":"(UC[\w-]{22})"/) ||
    html.match(/channel\/(UC[\w-]{22})/);

  if (!match) throw new Error("Не найден ID канала");

  const feed = await fetch(
    "https://www.youtube.com/feeds/videos.xml?channel_id=" + match[1]
  );
  const xml = await feed.text();

  const decode = value =>
    (value || "")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#39;/g, "'");

  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

  return entries.slice(0, 10).map(entry => {
    const content = entry[1];
    const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
    const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const published = content.match(/<published>(.*?)<\/published>/)?.[1];
    
    // Пробуем разные варианты описания
    let description =
      content.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ||
      content.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ||
      content.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] ||
      "";

    if (!id) return null;

    return {
      id,
      title: decode(title || "Новое видео"),
      video: `https://www.youtube.com/watch?v=${id}`,
      image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      published,
      description: decode(description).trim()
    };
  }).filter(Boolean);
}

function extractGameName(title) {
  const clean = title.replace(/\[.*?\]|\(.*?\)/g, "").trim();
  const parts = clean.split(/[-–—|•·:]/);
  let name = parts[0].trim();
  const words = name.split(/\s+/);
  if (words.length > 5) name = words.slice(0, 4).join(" ");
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
  const prompt = `Ты — Майкст, русский ютубер. На основе описания видео напиши мнение об игре от первого лица.

Ответь ТОЛЬКО в формате JSON:
{
  "liked": ["что понравилось"],
  "disliked": ["что не понравилось"],
  "summary": "общее впечатление в 2-3 предложениях"
}

Название: ${video.title}
Описание: ${video.description.slice(0, 1200)}`;

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        { role: "system", content: "Отвечай только валидным JSON без лишнего текста." },
        { role: "user", content: prompt }
      ],
      max_tokens: 700
    });

    let text = response.response || "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      liked: Array.isArray(parsed.liked) ? parsed.liked : [],
      disliked: Array.isArray(parsed.disliked) ? parsed.disliked : [],
      summary: parsed.summary || ""
    };
  } catch (err) {
    console.error("AI ERROR:", err);
    return null;
  }
}
