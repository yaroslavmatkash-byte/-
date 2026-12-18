export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // ===================== OPINIONS =====================
    if (url.pathname === "/api/opinions" && request.method === "GET") {
      try {
        // Сначала пробуем обработать новые видео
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

        games.sort((a, b) => new Date(b.published) - new Date(a.published));

        return Response.json({ games });
      } catch (error) {
        return Response.json({ games: [], error: error.message }, { status: 500 });
      }
    }

    // Одно мнение
    if (url.pathname.startsWith("/api/opinions/") && request.method === "GET") {
      try {
        const slug = decodeURIComponent(url.pathname.replace("/api/opinions/", "")).toLowerCase();
        const data = await env.MAIXT_OPINIONS.get("game:" + slug, "json");

        if (!data) {
          return Response.json({ error: "Мнение не найдено" }, { status: 404 });
        }

        return Response.json(data);
      } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
      }
    }

    // ===================== YOUTUBE =====================
    if (url.pathname === "/api/youtube-videos") {
      try {
        const videos = await getLatestVideos();
        return Response.json({ videos });
      } catch (error) {
        return Response.json({ videos: [], error: error.message }, { status: 500 });
      }
    }

    // ===================== COMMENTS =====================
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

  return entries.slice(0, 12).map(entry => {
    const content = entry[1];
    const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
    const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const published = content.match(/<published>(.*?)<\/published>/)?.[1];

    let description =
      content.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ||
      content.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ||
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
  const parts = clean.split(/[-–—|•·➜🢀]/);
  let name = parts[0].trim();

  // Убираем лишние слова типа "РУССКАЯ ОЗВУЧКА", "СТРИМ" и т.д.
  name = name
    .replace(/РУССКАЯ ОЗВУЧКА|РУССКАЯ ОЗВУЧКА!|АНИМАЦИЯ|СТРИМ|ГОНЯЮ|ПРОХОЖДЕНИЕ/gi, "")
    .trim();

  const words = name.split(/\s+/).filter(Boolean);
  if (words.length > 5) name = words.slice(0, 4).join(" ");
  if (words.length === 0) name = title.split(/\s+/).slice(0, 3).join(" ");

  return name || "Неизвестная игра";
}

function makeSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s]/gi, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60) || "unknown";
}

async function generateOpinion(env, video) {
  const prompt = `Ты — Майкст, русский ютубер, который снимает летсплеи.

На основе описания видео ниже напиши короткое мнение об игре от первого лица.

Ответь СТРОГО в формате JSON (без пояснений, без markdown):
{
  "liked": ["что понравилось 1", "что понравилось 2"],
  "disliked": ["что не понравилось"],
  "summary": "общее впечатление в 2-3 предложениях"
}

Название видео: ${video.title}
Описание: ${video.description.slice(0, 1000)}`;

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        {
          role: "system",
          content: "Ты отвечаешь только валидным JSON. Никакого текста до или после JSON."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      max_tokens: 600,
      temperature: 0.6
    });

    let text = "";
    if (typeof response === "string") {
      text = response;
    } else if (response.response) {
      text = response.response;
    } else if (response.result?.response) {
      text = response.result.response;
    } else {
      text = JSON.stringify(response);
    }

    // Ищем JSON в ответе
    const jsonMatch = text.match(/\{[\s\S]*?\}/);
    if (!jsonMatch) {
      console.log("AI raw response:", text);
      return null;
    }

    const parsed = JSON.parse(jsonMatch[0]);

    return {
      liked: Array.isArray(parsed.liked) ? parsed.liked.slice(0, 4) : ["Понравилось общее настроение"],
      disliked: Array.isArray(parsed.disliked) ? parsed.disliked.slice(0, 3) : [],
      summary: parsed.summary || "Интересный ролик, стоит посмотреть."
    };
  } catch (err) {
    console.error("AI ERROR:", err.message || err);
    return null;
  }
}

async function processNewVideos(env) {
  const videos = await getLatestVideos();
  let processed = 0;

  for (const video of videos) {
    if (processed >= 3) break; // за один раз обрабатываем максимум 3

    if (!video.description || video.description.length < 40) continue;

    const gameName = extractGameName(video.title);
    const slug = makeSlug(gameName);
    if (!slug) continue;

    const key = "game:" + slug;
    const existing = await env.MAIXT_OPINIONS.get(key, "json");

    // Если мнение уже есть и оно новее или такое же — пропускаем
    if (existing && new Date(existing.published) >= new Date(video.published)) {
      continue;
    }

    const opinion = await generateOpinion(env, video);
    if (!opinion) continue;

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
    processed++;
  }
}
