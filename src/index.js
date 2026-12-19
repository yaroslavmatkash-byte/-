export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // ================= DEBUG =================
    if (path === "/api/admin/debug-secret" && method === "GET") {
      return Response.json({
        hasPassword: typeof env.ADMIN_PASSWORD === "string" && env.ADMIN_PASSWORD.length > 0,
        passwordLength: typeof env.ADMIN_PASSWORD === "string" ? env.ADMIN_PASSWORD.length : 0,
        hasOpinionsKV: !!env.MAIXT_OPINIONS,
        hasCommentsKV: !!env.MAIXT_COMMENTS,
        hasAI: !!env.AI,
        hasAssets: !!env.ASSETS
      }, { headers: { "Cache-Control": "no-store" } });
    }

    // ================= ADMIN LOGIN =================
    if (path === "/api/admin/login" && method === "POST") {
      try {
        if (typeof env.ADMIN_PASSWORD !== "string" || !env.ADMIN_PASSWORD.length) {
          return Response.json(
            { error: "Секрет ADMIN_PASSWORD не подключён к Worker. Проверь Secrets у Worker yotubemaixt." },
            { status: 500, headers: { "Cache-Control": "no-store" } }
          );
        }
        if (!env.MAIXT_OPINIONS) {
          return Response.json(
            { error: "KV MAIXT_OPINIONS не подключён к Worker." },
            { status: 500, headers: { "Cache-Control": "no-store" } }
          );
        }

        const body = await request.json();
        const password = String(body.password || "");
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = "admin-login:" + ip;
        const attempts = await env.MAIXT_OPINIONS.get(rateKey, "json") || { count: 0 };

        if (attempts.count >= 10) {
          return Response.json(
            { error: "Слишком много попыток. Попробуй позже." },
            { status: 429, headers: { "Cache-Control": "no-store" } }
          );
        }

        if (password !== env.ADMIN_PASSWORD) {
          await env.MAIXT_OPINIONS.put(
            rateKey,
            JSON.stringify({ count: attempts.count + 1 }),
            { expirationTtl: 300 }
          );
          return Response.json(
            { error: "Неверный пароль" },
            { status: 401, headers: { "Cache-Control": "no-store" } }
          );
        }

        await env.MAIXT_OPINIONS.delete(rateKey);
        const token = await createSession(env);

        return Response.json(
          { success: true },
          {
            headers: {
              "Set-Cookie": `maixt_admin=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`,
              "Cache-Control": "no-store"
            }
          }
        );
      } catch (error) {
        console.error("ADMIN LOGIN ERROR:", error);
        return Response.json(
          { error: "Ошибка входа" },
          { status: 500, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    // ================= ADMIN LOGOUT =================
    if (path === "/api/admin/logout" && method === "POST") {
      return Response.json(
        { success: true },
        {
          headers: {
            "Set-Cookie": "maixt_admin=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
            "Cache-Control": "no-store"
          }
        }
      );
    }

    // ================= ADMIN API =================
    if (path.startsWith("/api/admin/")) {
      if (typeof env.ADMIN_PASSWORD !== "string" || !env.ADMIN_PASSWORD.length) {
        return Response.json(
          { error: "Секрет ADMIN_PASSWORD не подключён к Worker." },
          { status: 500, headers: { "Cache-Control": "no-store" } }
        );
      }
      if (!env.MAIXT_OPINIONS) {
        return Response.json(
          { error: "KV MAIXT_OPINIONS не подключён к Worker." },
          { status: 500, headers: { "Cache-Control": "no-store" } }
        );
      }

      const authorized = await checkSession(request, env);
      if (!authorized) {
        return Response.json(
          { error: "Требуется авторизация" },
          { status: 401, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (path === "/api/admin/status" && method === "GET") {
        return Response.json(
          { authenticated: true },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

            // ================= SCAN YOUTUBE =================
      if (path === "/api/admin/scan" && method === "POST") {
        try {
          const results = await scanAndPublishOpinions(env);
          return Response.json({ success: true, results }, {
            headers: { "Cache-Control": "no-store" }
          });
        } catch (error) {
          console.error("SCAN ERROR:", error);
          return Response.json({ error: error.message }, { status: 500 });
        }
      }
      // ================= DRAFT LIST =================
      if (path === "/api/admin/drafts" && method === "GET") {
        try {
          const list = await env.MAIXT_OPINIONS.list({ prefix: "draft:" });
          const drafts = [];
          for (const key of list.keys) {
            const data = await env.MAIXT_OPINIONS.get(key.name, "json");
            if (data) drafts.push(data);
          }
          drafts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          return Response.json({ drafts });
        } catch (error) {
          return Response.json({ error: error.message }, { status: 500 });
        }
      }

      // ================= EDIT / DELETE DRAFT =================
      if (path.startsWith("/api/admin/drafts/")) {
        const id = decodeURIComponent(path.slice("/api/admin/drafts/".length));
        if (!/^[a-f0-9-]{36}$/i.test(id)) {
          return Response.json({ error: "Неверный ID" }, { status: 400 });
        }

        const key = "draft:" + id;
        const draft = await env.MAIXT_OPINIONS.get(key, "json");
        if (!draft) {
          return Response.json({ error: "Черновик не найден" }, { status: 404 });
        }

        if (method === "GET") return Response.json(draft);

        if (method === "PUT") {
          try {
            const body = await request.json();
            draft.game = String(body.game || draft.game).trim().slice(0, 100);
            draft.liked = cleanList(body.liked, 10);
            draft.disliked = cleanList(body.disliked, 10);
            draft.summary = String(body.summary || "").trim().slice(0, 3000);
            await env.MAIXT_OPINIONS.put(key, JSON.stringify(draft));
            return Response.json({ success: true, draft });
          } catch {
            return Response.json({ error: "Ошибка сохранения" }, { status: 400 });
          }
        }

        if (method === "DELETE") {
          await env.MAIXT_OPINIONS.delete(key);
          return Response.json({ success: true });
        }
      }

      // ================= PUBLISH DRAFT =================
      if (path.startsWith("/api/admin/publish/") && method === "POST") {
        const id = decodeURIComponent(path.slice("/api/admin/publish/".length));
        if (!/^[a-f0-9-]{36}$/i.test(id)) {
          return Response.json({ error: "Неверный ID" }, { status: 400 });
        }

        const key = "draft:" + id;
        const draft = await env.MAIXT_OPINIONS.get(key, "json");
        if (!draft) {
          return Response.json({ error: "Черновик не найден" }, { status: 404 });
        }

        const slug = makeSlug(draft.game);
        const published = {
          ...draft,
          slug,
          status: "published",
          updatedAt: new Date().toISOString()
        };

        await env.MAIXT_OPINIONS.put("game:" + slug, JSON.stringify(published));
        await env.MAIXT_OPINIONS.delete(key);
        await env.MAIXT_OPINIONS.put("seen:" + draft.videoId, "published");
        return Response.json({ success: true, slug });
      }

      return Response.json({ error: "Административный маршрут не найден" }, { status: 404 });
    }   
    // ================= PUBLIC OPINIONS =================
    if (path === "/api/opinions" && method === "GET") {
      try {
        const list = await env.MAIXT_OPINIONS.list({ prefix: "game:" });
        const games = [];
        for (const key of list.keys) {
          const data = await env.MAIXT_OPINIONS.get(key.name, "json");
          if (data && (!data.status || data.status === "published")) {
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

    if (path.startsWith("/api/opinions/") && method === "GET") {
      try {
        const slug = decodeURIComponent(path.slice("/api/opinions/".length)).toLowerCase();
        const data = await env.MAIXT_OPINIONS.get("game:" + slug, "json");
        if (!data || (data.status && data.status !== "published")) {
          return Response.json({ error: "Мнение не найдено" }, { status: 404 });
        }
        return Response.json(data);
      } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
      }
    }

    // ================= AI TEST =================
    if (path === "/api/test-ai") {
      try {
        const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
          messages: [{ role: "user", content: "Скажи одним словом: привет" }],
          max_tokens: 20
        });
        return Response.json({ success: true, raw: response });
      } catch (error) {
        return Response.json({ success: false, error: error.message });
      }
    }

    // ================= YOUTUBE =================
    if (path === "/api/youtube-videos") {
      try {
        const videos = await getLatestVideos();
        return Response.json({ videos });
      } catch (error) {
        return Response.json({ videos: [], error: error.message }, { status: 500 });
      }
    }

    // ================= COMMENTS =================
    if (path === "/api/comments" && method === "GET") {
      try {
        const result = await env.MAIXT_COMMENTS.list({ prefix: "comment:", limit: 100 });
        const comments = await Promise.all(
          result.keys.map(key => env.MAIXT_COMMENTS.get(key.name, "json"))
        );
        comments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return Response.json({ comments });
      } catch {
        return Response.json({ error: "Не удалось загрузить комментарии" }, { status: 500 });
      }
    }

    if (path === "/api/comments" && method === "POST") {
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

       // ================= STATIC ASSETS =================
    return env.ASSETS.fetch(request);
  },

  // Автоматическая проверка по расписанию Cloudflare
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      scanAndPublishOpinions(env)
        .then(results => {
          console.log("AUTOMATIC OPINIONS:", JSON.stringify(results));
        })
        .catch(error => {
          console.error("AUTOMATIC OPINIONS ERROR:", error);
        })
    );
  }
};
// ================= AUTOMATIC OPINIONS =================

async function scanAndPublishOpinions(env) {
  if (!env.MAIXT_OPINIONS) {
    throw new Error("KV MAIXT_OPINIONS не подключён");
  }

  if (!env.AI) {
    throw new Error("Workers AI не подключён");
  }

  const results = {
    published: 0,
    skipped: 0,
    alreadySeen: 0,
    noTranscript: 0,
    shortTranscript: 0,
    aiErrors: 0,
    errors: 0
  };

  const videos = await getLatestVideos();

  for (const video of videos) {
    const seen = await env.MAIXT_OPINIONS.get("seen:" + video.id);

    if (seen === "published") {
      results.skipped++;
      results.alreadySeen++;
      continue;
    }

    try {
      const transcript = await getRussianTranscript(video.id);

      if (!transcript) {
        results.skipped++;
        results.noTranscript++;
        continue;
      }

      if (transcript.length < 80) {
        results.skipped++;
        results.shortTranscript++;
        continue;
      }

      const opinion = await generateOpinion(env, video, transcript);

      if (!opinion || !opinion.summary) {
        results.errors++;
        results.aiErrors++;
        continue;
      }

      const game = extractGameName(video.title);
      const slug = makeSlug(game);

      const publishedOpinion = {
        id: crypto.randomUUID(),
        game,
        slug,
        videoId: video.id,
        videoTitle: video.title,
        videoUrl: video.video,
        image: video.image,
        published: video.published,
        liked: opinion.liked,
        disliked: opinion.disliked,
        summary: opinion.summary,
        status: "published",
        createdAt: new Date().toISOString()
      };

      // Сразу публикуем мнение на сайте
      await env.MAIXT_OPINIONS.put(
        "game:" + slug,
        JSON.stringify(publishedOpinion)
      );

      // Помечаем видео, чтобы не обрабатывать его повторно
      await env.MAIXT_OPINIONS.put(
        "seen:" + video.id,
        "published"
      );

      results.published++;

    } catch (error) {
      console.error("AUTOMATIC VIDEO ERROR:", video.id, error);
      results.errors++;
    }
  }

  return results;
}
// ================= SESSION HELPERS =================

async function createSession(env) {
  const payload = btoa(JSON.stringify({
    exp: Date.now() + 12 * 60 * 60 * 1000
  }));
  const signature = await sign(payload, env.ADMIN_PASSWORD);
  return payload + "." + signature;
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  );
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function checkSession(request, env) {
  try {
    if (!env.ADMIN_PASSWORD) return false;
    const cookie = request.headers.get("Cookie") || "";
    const token = cookie.match(/(?:^|;\s*)maixt_admin=([^;]+)/)?.[1];
    if (!token) return false;

    const [payload, signature] = token.split(".");
    if (!payload || !signature) return false;
    const expected = await sign(payload, env.ADMIN_PASSWORD);
    if (signature !== expected) return false;

    const data = JSON.parse(atob(payload));
    return Number(data.exp) > Date.now();
  } catch (error) {
    console.error("SESSION ERROR:", error);
    return false;
  }
}

// ================= YOUTUBE HELPERS =================

async function getLatestVideos() {
  const page = await fetch("https://www.youtube.com/@ДаЭтоМайкст", {
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  if (!page.ok) throw new Error("Не удалось открыть YouTube");

  const html = await page.text();
  const match =
    html.match(/"channelId":"(UC[\w-]{22})"/) ||
    html.match(/channel\/(UC[\w-]{22})/);
  if (!match) throw new Error("Не найден ID канала");

  const feed = await fetch(
    "https://www.youtube.com/feeds/videos.xml?channel_id=" + match[1]
  );
  if (!feed.ok) throw new Error("Не удалось получить ленту YouTube");

  const xml = await feed.text();
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

  return entries.slice(0, 15).map(entry => {
    const content = entry[1];
    const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
    const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const published = content.match(/<published>(.*?)<\/published>/)?.[1];
    if (!id) return null;

    return {
      id,
      title: decodeHtml(title || "Новое видео"),
      video: `https://www.youtube.com/watch?v=${id}`,
      image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      published
    };
  }).filter(Boolean);
}

function extractPlayerResponse(html) {
  const marker = "ytInitialPlayerResponse";
  const position = html.indexOf(marker);
  if (position === -1) return null;

  const start = html.indexOf("{", position);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
async function getRussianTranscript(videoId) {
  try {
    const response = await fetch(
      `https://www.youtube.com/watch?v=${videoId}&hl=ru`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8"
        }
      }
    );

    if (!response.ok) {
      console.error("TRANSCRIPT: YouTube page HTTP", response.status, videoId);
      return null;
    }

    const html = await response.text();
    const player = extractPlayerResponse(html);

    if (!player) {
      console.error("TRANSCRIPT: player response not found", videoId);
      return null;
    }

    const tracks =
      player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];

    if (!tracks.length) {
      console.error("TRANSCRIPT: no caption tracks exposed by YouTube", videoId);
      return null;
    }

    // Приоритет: русский, английский, затем любые доступные субтитры.
    const track =
      tracks.find(item => (item.languageCode || "").toLowerCase().startsWith("ru")) ||
      tracks.find(item => (item.languageCode || "").toLowerCase().startsWith("en")) ||
      tracks[0];

    if (!track?.baseUrl) {
      console.error("TRANSCRIPT: selected track has no baseUrl", videoId);
      return null;
    }

    console.log("TRANSCRIPT: selected track", {
      videoId,
      language: track.languageCode || "unknown",
      kind: track.kind || "manual"
    });

    // Сначала пробуем JSON3.
    const jsonUrl = new URL(track.baseUrl);
    jsonUrl.searchParams.set("fmt", "json3");

    let captionsResponse = await fetch(jsonUrl.toString(), {
      headers: { "User-Agent": "Mozilla/5.0" }
    });

    let transcript = "";

    if (captionsResponse.ok) {
      const raw = await captionsResponse.text();
      try {
        const data = JSON.parse(raw);
        if (Array.isArray(data.events)) {
          transcript = data.events
            .flatMap(event => (event.segs || []).map(segment => segment.utf8 || ""))
            .join(" ");
        }
      } catch {
        // Ответ может оказаться XML — ниже будет резервный разбор.
      }

      if (!transcript) transcript = parseCaptionXml(raw);
    } else {
      console.error("TRANSCRIPT: JSON3 request failed", captionsResponse.status, videoId);

      // Резервно пробуем исходный URL без fmt=json3.
      captionsResponse = await fetch(track.baseUrl, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      if (captionsResponse.ok) {
        transcript = parseCaptionXml(await captionsResponse.text());
      }
    }

    transcript = decodeHtml(transcript)
      .replace(/[\u200b-\u200f\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!transcript) {
      console.error("TRANSCRIPT: empty/unreadable captions", videoId);
      return null;
    }

    console.log("TRANSCRIPT: success", {
      videoId,
      language: track.languageCode || "unknown",
      length: transcript.length
    });

    return transcript;
  } catch (error) {
    console.error("TRANSCRIPT ERROR:", videoId, error);
    return null;
  }
}

function parseCaptionXml(xml) {
  const matches = [
    ...String(xml || "").matchAll(/<(?:text|p)\b[^>]*>([\s\S]*?)<\/(?:text|p)>/g)
  ];

  return matches
    .map(item => decodeHtml(item[1].replace(/<[^>]*>/g, " ")))
    .join(" ");
}

// ================= AI OPINION =================

async function generateOpinion(env, video, transcript) {
  const prompt = `
Ты помогаешь автору YouTube-канала Майкст подготовить черновик мнения об игре.

Ниже находится расшифровка его ролика.
Используй только высказанные в ней мысли автора.
Не придумывай впечатления, игровые особенности или события.
Если автор не высказывал конкретного мнения, не добавляй его.

Верни только JSON:
{
  "liked": ["положительные впечатления, которые реально высказал автор"],
  "disliked": ["негативные впечатления, которые реально высказал автор"],
  "summary": "краткое общее впечатление на основе слов автора"
}

Название ролика: ${video.title}

РАСШИФРОВКА:
${transcript.slice(0, 12000)}
`;

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        { role: "system", content: "Отвечай только валидным JSON. Не выдумывай факты. Пиши на русском." },
        { role: "user", content: prompt }
      ],
      max_tokens: 700
    });

    const resultText =
      response?.response ||
      response?.choices?.[0]?.message?.content ||
      "";
    const match = resultText.match(/\{[\s\S]*\}/);
    if (!match) {
      console.error("AI ERROR: JSON not found in response", video.id);
      return null;
    }

    const parsed = JSON.parse(match[0]);
    return {
      liked: cleanList(parsed.liked, 10),
      disliked: cleanList(parsed.disliked, 10),
      summary: String(parsed.summary || "").trim().slice(0, 3000)
    };
  } catch (error) {
    console.error("AI ERROR:", video.id, error);
    return null;
  }
}

function cleanList(value, limit = 10) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(item => typeof item === "string")
    .map(item => item.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, limit);
}

function decodeHtml(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function extractGameName(title) {
  let name = title
    .replace(/\[.*?\]|\(.*?\)/g, "")
    .replace(/РУССКАЯ ОЗВУЧКА!?|АНИМАЦИЯ|СТРИМ|ГОНЯЮ|ПРОХОЖДЕНИЕ|ХАРДКОР/gi, "")
    .trim();

  name = name.split(/[-–—|•·➜]/)[0].trim();
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length > 5) name = words.slice(0, 4).join(" ");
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
