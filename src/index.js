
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
        if (!env.ADMIN_PASSWORD) {
          return Response.json(
            { error: "Секрет ADMIN_PASSWORD не подключён к Worker." },
            { status: 500 }
          );
        }

        if (!env.MAIXT_OPINIONS) {
          return Response.json(
            { error: "KV MAIXT_OPINIONS не подключён к Worker." },
            { status: 500 }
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
            { status: 429 }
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
            { status: 401 }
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
          { status: 500 }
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
      if (!env.ADMIN_PASSWORD) {
        return Response.json(
          { error: "Секрет ADMIN_PASSWORD не подключён к Worker." },
          { status: 500 }
        );
      }

      if (!env.MAIXT_OPINIONS) {
        return Response.json(
          { error: "KV MAIXT_OPINIONS не подключён к Worker." },
          { status: 500 }
        );
      }

      const authorized = await checkSession(request, env);

      if (!authorized) {
        return Response.json(
          { error: "Требуется авторизация" },
          { status: 401 }
        );
      }

      // ================= STATUS =================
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

          return Response.json(
            { success: true, results },
            { headers: { "Cache-Control": "no-store" } }
          );
        } catch (error) {
          console.error("SCAN ERROR:", error);
          return Response.json(
            { error: error.message },
            { status: 500 }
          );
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

          drafts.sort(
            (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
          );

          return Response.json({ drafts });
        } catch (error) {
          return Response.json(
            { error: error.message },
            { status: 500 }
          );
        }
      }

      // ================= EDIT / DELETE DRAFT =================
      if (path.startsWith("/api/admin/drafts/")) {
        let id;

        try {
          id = decodeURIComponent(
            path.slice("/api/admin/drafts/".length)
          );
        } catch {
          return Response.json(
            { error: "Неверный ID" },
            { status: 400 }
          );
        }

        if (!/^[a-f0-9-]{36}$/i.test(id)) {
          return Response.json(
            { error: "Неверный ID" },
            { status: 400 }
          );
        }

        const key = "draft:" + id;
        const draft = await env.MAIXT_OPINIONS.get(key, "json");

        if (!draft) {
          return Response.json(
            { error: "Черновик не найден" },
            { status: 404 }
          );
        }

        if (method === "GET") {
          return Response.json(draft);
        }

        if (method === "PUT") {
          try {
            const body = await request.json();

            draft.game = String(body.game || draft.game)
              .trim()
              .slice(0, 100);

            draft.liked = cleanList(body.liked, 10);
            draft.disliked = cleanList(body.disliked, 10);

            draft.summary = String(body.summary || "")
              .trim()
              .slice(0, 3000);

            await env.MAIXT_OPINIONS.put(
              key,
              JSON.stringify(draft)
            );

            return Response.json({ success: true, draft });
          } catch (error) {
            return Response.json(
              { error: "Ошибка сохранения: " + error.message },
              { status: 400 }
            );
          }
        }

        if (method === "DELETE") {
          await env.MAIXT_OPINIONS.delete(key);

          return Response.json({ success: true });
        }
      }

      // ================= PUBLISH DRAFT =================
      if (
        path.startsWith("/api/admin/publish/") &&
        method === "POST"
      ) {
        let id;

        try {
          id = decodeURIComponent(
            path.slice("/api/admin/publish/".length)
          );
        } catch {
          return Response.json(
            { error: "Неверный ID" },
            { status: 400 }
          );
        }

        if (!/^[a-f0-9-]{36}$/i.test(id)) {
          return Response.json(
            { error: "Неверный ID" },
            { status: 400 }
          );
        }

        const key = "draft:" + id;
        const draft = await env.MAIXT_OPINIONS.get(key, "json");

        if (!draft) {
          return Response.json(
            { error: "Черновик не найден" },
            { status: 404 }
          );
        }

        const slug = makeSlug(draft.game);

        const published = {
          ...draft,
          slug,
          status: "published",
          updatedAt: new Date().toISOString()
        };

        await env.MAIXT_OPINIONS.put(
          "game:" + slug,
          JSON.stringify(published)
        );

        await env.MAIXT_OPINIONS.delete(key);

        await env.MAIXT_OPINIONS.put(
          "seen:" + draft.videoId,
          "published"
        );

        return Response.json({ success: true, slug });
      }

      return Response.json(
        { error: "Административный маршрут не найден" },
        { status: 404 }
      );
    }

    // ================= PUBLIC OPINIONS =================
    if (path === "/api/opinions" && method === "GET") {
      try {
        if (!env.MAIXT_OPINIONS) {
          throw new Error("KV MAIXT_OPINIONS не подключён");
        }

        const list = await env.MAIXT_OPINIONS.list({
          prefix: "game:"
        });

        const games = [];

        for (const key of list.keys) {
          const data = await env.MAIXT_OPINIONS.get(
            key.name,
            "json"
          );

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

        games.sort(
          (a, b) => new Date(b.published) - new Date(a.published)
        );

        return Response.json({ games });
      } catch (error) {
        return Response.json(
          { games: [], error: error.message },
          { status: 500 }
        );
      }
    }

    // ================= SINGLE OPINION =================
    if (
      path.startsWith("/api/opinions/") &&
      method === "GET"
    ) {
      try {
        const slug = decodeURIComponent(
          path.slice("/api/opinions/".length)
        ).toLowerCase();

        const data = await env.MAIXT_OPINIONS.get(
          "game:" + slug,
          "json"
        );

        if (!data || (data.status && data.status !== "published")) {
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

    // ================= AI TEST =================
    if (path === "/api/test-ai" && method === "GET") {
      try {
        if (!env.AI) {
          throw new Error("Workers AI не подключён");
        }

        const response = await env.AI.run(
          "@cf/meta/llama-3.1-8b-instruct-fast",
          {
            messages: [
              {
                role: "user",
                content: "Скажи одним словом: привет"
              }
            ],
            max_tokens: 20
          }
        );

        return Response.json({
          success: true,
          raw: response
        });
      } catch (error) {
        return Response.json(
          { success: false, error: error.message },
          { status: 500 }
        );
      }
    }

    // ================= YOUTUBE =================
    if (path === "/api/youtube-videos" && method === "GET") {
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

    // ================= COMMENTS =================
    if (path === "/api/comments" && method === "GET") {
      try {
        if (!env.MAIXT_COMMENTS) {
          throw new Error("KV MAIXT_COMMENTS не подключён");
        }

        const result = await env.MAIXT_COMMENTS.list({
          prefix: "comment:",
          limit: 100
        });

        const comments = await Promise.all(
          result.keys.map(key =>
            env.MAIXT_COMMENTS.get(key.name, "json")
          )
        );

        comments.sort(
          (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
        );

        return Response.json({
          comments: comments.filter(Boolean)
        });
      } catch (error) {
        return Response.json(
          { error: "Не удалось загрузить комментарии" },
          { status: 500 }
        );
      }
    }

    if (path === "/api/comments" && method === "POST") {
      try {
        if (!env.MAIXT_COMMENTS) {
          throw new Error("KV MAIXT_COMMENTS не подключён");
        }

        const body = await request.json();

        const nickname = String(body.nickname || "")
          .trim()
          .slice(0, 24);

        const message = String(body.message || "")
          .trim()
          .slice(0, 500);

        if (nickname.length < 2 || message.length < 2) {
          return Response.json(
            { error: "Укажи ник и комментарий" },
            { status: 400 }
          );
        }

        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = "rate:" + ip;

        if (await env.MAIXT_COMMENTS.get(rateKey)) {
          return Response.json(
            { error: "Подожди немного" },
            { status: 429 }
          );
        }

        const comment = {
          nickname,
          message,
          createdAt: new Date().toISOString()
        };

        const key = "comment:" + Date.now() + ":" + crypto.randomUUID();

        await env.MAIXT_COMMENTS.put(
          key,
          JSON.stringify(comment)
        );

        await env.MAIXT_COMMENTS.put(
          rateKey,
          "1",
          { expirationTtl: 60 }
        );

        return Response.json({
          success: true,
          comment
        });
      } catch (error) {
        return Response.json(
          { error: error.message },
          { status: 500 }
        );
      }
    }

    // ================= STATIC ASSETS =================
    if (!env.ASSETS) {
      return new Response("ASSETS binding не подключён", {
        status: 500
      });
    }

    return env.ASSETS.fetch(request);
  },

  // ================= AUTOMATIC SCHEDULE =================
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      scanAndPublishOpinions(env)
        .then(results => {
          console.log(
            "AUTOMATIC OPINIONS:",
            JSON.stringify(results)
          );
        })
        .catch(error => {
          console.error(
            "AUTOMATIC OPINIONS ERROR:",
            error
          );
        })
    );
  }
};


// ======================================================
// AUTOMATIC OPINIONS
// ======================================================

async function scanAndPublishOpinions(env) {
  if (!env.MAIXT_OPINIONS) {
    throw new Error("KV MAIXT_OPINIONS не подключён");
  }

  if (!env.AI) {
    throw new Error("Workers AI не подключён");
  }

  const results = {
    published: 0,
    created: 0,
    drafts: 0,
    skipped: 0,
    alreadySeen: 0,
    noDescription: 0,
    aiErrors: 0,
    errors: 0,
    errorDetails: []
  };

  const videos = await getLatestVideos();

  for (const video of videos) {
    try {
      const seen = await env.MAIXT_OPINIONS.get(
        "seen:" + video.id
      );

      if (seen) {
        results.skipped++;
        results.alreadySeen++;
        continue;
      }

      // Получаем английские субтитры.
      const transcript = await getRussianTranscript(video.id);

      // Если субтитров нет — используем описание видео.
      const description = String(video.description || "").trim();
      const sourceText = transcript || description;

      if (sourceText.length < 20) {
        results.skipped++;
        results.noDescription++;
        continue;
      }

      // Генерируем мнение.
      const opinion = await generateOpinion(
        env,
        video,
        sourceText
      );

      if (!opinion || !opinion.summary) {
        throw new Error("ИИ вернул пустое мнение");
      }

      const game = extractGameName(video.title);
      const id = crypto.randomUUID();

      const draft = {
        id,
        game,
        slug: makeSlug(game),
        videoId: video.id,
        videoTitle: video.title,
        videoUrl: video.video,
        image: video.image,
        published: video.published,
        liked: opinion.liked,
        disliked: opinion.disliked,
        summary: opinion.summary,
        source: transcript
          ? "english-subtitles"
          : "youtube-description",
        status: "draft",
        createdAt: new Date().toISOString()
      };

      // Сохраняем черновик.
      await env.MAIXT_OPINIONS.put(
        "draft:" + id,
        JSON.stringify(draft)
      );

      await env.MAIXT_OPINIONS.put(
        "seen:" + video.id,
        "draft"
      );

      results.created++;
      results.drafts++;

    } catch (error) {
      console.error(
        "OPINION GENERATION ERROR:",
        video.id,
        error
      );

      results.errors++;
      results.aiErrors++;

      results.errorDetails.push({
        video: video.title,
        error: String(error.message || error).slice(0, 500)
      });
    }
  }

  return results;
}


// ======================================================
// SESSION HELPERS
// ======================================================

async function createSession(env) {
  const payload = btoa(JSON.stringify({
    exp: Date.now() + 12 * 60 * 60 * 1000
  }));

  const signature = await sign(
    payload,
    env.ADMIN_PASSWORD
  );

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

  return btoa(
    String.fromCharCode(...new Uint8Array(signature))
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function checkSession(request, env) {
  try {
    if (!env.ADMIN_PASSWORD) return false;

    const cookie = request.headers.get("Cookie") || "";
    const token = cookie.match(
      /(?:^|;\s*)maixt_admin=([^;]+)/
    )?.[1];

    if (!token) return false;

    const [payload, signature] = token.split(".");

    if (!payload || !signature) return false;

    const expected = await sign(
      payload,
      env.ADMIN_PASSWORD
    );

    if (signature !== expected) return false;

    const data = JSON.parse(atob(payload));

    return Number(data.exp) > Date.now();
  } catch (error) {
    console.error("SESSION ERROR:", error);
    return false;
  }
}


// ======================================================
// YOUTUBE HELPERS
// ======================================================

async function getLatestVideos() {
  const page = await fetch(
    "https://www.youtube.com/@ДаЭтоМайкст",
    {
      headers: {
        "User-Agent": "Mozilla/5.0"
      }
    }
  );

  if (!page.ok) {
    throw new Error("Не удалось открыть YouTube");
  }

  const html = await page.text();

  const match =
    html.match(/"channelId":"(UC[\w-]{22})"/) ||
    html.match(/channel\/(UC[\w-]{22})/);

  if (!match) {
    throw new Error("Не найден ID канала");
  }

  const feed = await fetch(
    "https://www.youtube.com/feeds/videos.xml?channel_id=" + match[1]
  );

  if (!feed.ok) {
    throw new Error("Не удалось получить ленту YouTube");
  }

  const xml = await feed.text();
  const entries = [
    ...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)
  ];

  const tagText = (content, tag) => {
    const escaped = tag.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );

    const re = new RegExp(
      "<" + escaped + "\\b[^>]*>([\\s\\S]*?)</" + escaped + ">",
      "i"
    );

    const value = content.match(re)?.[1] || "";

    return decodeHtml(
      value
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .trim()
    );
  };

  return entries.slice(0, 15).map(entry => {
    const content = entry[1];
    const id = tagText(content, "yt:videoId");

    if (!id) return null;

    return {
      id,
      title: tagText(content, "title") || "Новое видео",
      description: tagText(content, "media:description"),
      published: tagText(content, "published"),
      video: `https://www.youtube.com/watch?v=${id}`,
      image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    };
  }).filter(Boolean);
}


// ======================================================
// PLAYER RESPONSE
// ======================================================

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
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth++;
    } else if (char === "}") {
      depth--;

      if (depth === 0) {
        try {
          return JSON.parse(
            html.slice(start, i + 1)
          );
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}


// ======================================================
// ENGLISH YOUTUBE SUBTITLES
// ======================================================

async function getRussianTranscript(videoId) {
  try {
    const response = await fetch(
      `https://www.youtube.com/watch?v=${videoId}&hl=en`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "en-US,en;q=0.9"
        }
      }
    );

    if (!response.ok) {
      console.error(
        "TRANSCRIPT: YouTube page HTTP",
        response.status,
        videoId
      );

      return null;
    }

    const html = await response.text();
    const player = extractPlayerResponse(html);

    if (!player) {
      console.error(
        "TRANSCRIPT: player response not found",
        videoId
      );

      return null;
    }

    const tracks =
      player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];

    if (!tracks.length) {
      console.error(
        "TRANSCRIPT: no caption tracks exposed by YouTube",
        videoId
      );

      return null;
    }

    // Выбираем английские субтитры.
    const track = tracks.find(item =>
      (item.languageCode || "")
        .toLowerCase()
        .startsWith("en")
    );

    if (!track) {
      console.log(
        "TRANSCRIPT: English subtitles not found",
        videoId
      );

      return null;
    }

    if (!track.baseUrl) {
      console.error(
        "TRANSCRIPT: selected track has no baseUrl",
        videoId
      );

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

    let captionsResponse = await fetch(
      jsonUrl.toString(),
      {
        headers: {
          "User-Agent": "Mozilla/5.0"
        }
      }
    );

    let transcript = "";

    if (captionsResponse.ok) {
      const raw = await captionsResponse.text();

      try {
        const data = JSON.parse(raw);

        if (Array.isArray(data.events)) {
          transcript = data.events
            .flatMap(event =>
              (event.segs || []).map(segment =>
                segment.utf8 || ""
              )
            )
            .join(" ");
        }
      } catch {
        // Если это не JSON, пробуем XML.
      }

      if (!transcript) {
        transcript = parseCaptionXml(raw);
      }
    } else {
      console.error(
        "TRANSCRIPT: JSON3 request failed",
        captionsResponse.status,
        videoId
      );

      // Резервный запрос без fmt=json3.
      captionsResponse = await fetch(
        track.baseUrl,
        {
          headers: {
            "User-Agent": "Mozilla/5.0"
          }
        }
      );

      if (captionsResponse.ok) {
        transcript = parseCaptionXml(
          await captionsResponse.text()
        );
      }
    }

    transcript = decodeHtml(transcript)
      .replace(/[\u200b-\u200f\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!transcript) {
      console.error(
        "TRANSCRIPT: empty/unreadable captions",
        videoId
      );

      return null;
    }

    console.log("TRANSCRIPT: success", {
      videoId,
      language: track.languageCode || "unknown",
      length: transcript.length
    });

    return transcript;

  } catch (error) {
    console.error(
      "TRANSCRIPT ERROR:",
      videoId,
      error
    );

    return null;
  }
}


// ======================================================
// CAPTION XML PARSER
// ======================================================

function parseCaptionXml(xml) {
  const matches = [
    ...String(xml || "").matchAll(
      /<(?:text|p)\b[^>]*>([\s\S]*?)<\/(?:text|p)>/g
    )
  ];

  return matches
    .map(item =>
      decodeHtml(
        item[1].replace(/<[^>]*>/g, " ")
      )
    )
    .join(" ");
}


// ======================================================
// AI OPINION GENERATOR
// ======================================================

async function generateOpinion(env, video, sourceText) {
  const model = "@cf/meta/llama-3.1-8b-instruct-fast";

  const prompt = `
Ты готовишь материал о видеоигре для сайта YouTube-автора Майкст.

Определи игру по названию и материалу.
Выдели только подтверждённые достоинства и недостатки.
Напиши краткое описание игры на русском языке.

Правила:
- Не выдумывай факты.
- Не приписывай автору личные впечатления.
- Если информации недостаточно, используй пустые массивы.
- Ответ ТОЛЬКО в формате JSON.
- Никакого текста до или после JSON.
- Все строки должны быть корректными JSON-строками.
- Не используй переносы строк внутри строковых значений.

Формат:
{
  "liked": ["достоинство"],
  "disliked": ["недостаток"],
  "summary": "Описание игры"
}

Название видео:
${String(video.title || "").slice(0, 300)}

Материал:
${String(sourceText || "").slice(0, 12000)}
`;

  async function askAI(userPrompt) {
    const response = await env.AI.run(model, {
      messages: [
        {
          role: "system",
          content: "Ты создаёшь JSON для сайта. Отвечай только валидным JSON. Все значения на русском языке."
        },
        {
          role: "user",
          content: userPrompt
        }
      ],
      max_tokens: 1200
    });

    const text = extractAIText(response);

    if (!text) {
      throw new Error(
        "ИИ вернул пустой или неизвестный формат: " +
        JSON.stringify(response).slice(0, 500)
      );
    }

    return text;
  }

  function extractAIText(response) {
    if (typeof response === "string") {
      return response;
    }

    if (!response || typeof response !== "object") {
      return "";
    }

    if (Array.isArray(response)) {
      return response
        .map(extractAIText)
        .filter(Boolean)
        .join("\n");
    }

    const candidates = [
      response.response,
      response.output_text,
      response.text,
      response.content,
      response.choices?.[0]?.message?.content,
      response.choices?.[0]?.text
    ];

    for (const candidate of candidates) {
      if (
        typeof candidate === "string" &&
        candidate.trim()
      ) {
        return candidate;
      }

      if (Array.isArray(candidate)) {
        const text = candidate
          .map(item => {
            if (typeof item === "string") return item;

            return typeof item?.text === "string"
              ? item.text
              : "";
          })
          .filter(Boolean)
          .join("\n");

        if (text) return text;
      }
    }

    return "";
  }

  function parseOpinion(text) {
    let cleaned = String(text || "")
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const start = cleaned.indexOf("{");

    if (start === -1) {
      throw new Error("ИИ не вернул JSON");
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let i = start; i < cleaned.length; i++) {
      const char = cleaned[i];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === '"') {
          inString = false;
        }

        continue;
      }

      if (char === '"') {
        inString = true;
      } else if (char === "{") {
        depth++;
      } else if (char === "}") {
        depth--;

        if (depth === 0) {
          end = i;
          break;
        }
      }
    }

    if (end === -1) {
      throw new Error("ИИ вернул незакрытый JSON");
    }

    let json = cleaned.slice(start, end + 1);

    json = json
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u201C\u201D]/g, '"');

    const parsed = JSON.parse(json);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new Error("Ответ ИИ не является объектом");
    }

    if (
      typeof parsed.summary !== "string" ||
      !parsed.summary.trim()
    ) {
      throw new Error(
        "В ответе ИИ отсутствует описание игры"
      );
    }

    return {
      liked: cleanList(parsed.liked, 10),
      disliked: cleanList(parsed.disliked, 10),
      summary: parsed.summary.trim().slice(0, 3000)
    };
  }

  // Первая попытка.
  const firstResponse = await askAI(prompt);

  try {
    return parseOpinion(firstResponse);
  } catch (firstError) {
    console.warn(
      "AI JSON ERROR, RETRYING:",
      video.id,
      firstError.message
    );

    // Вторая попытка.
    const retryPrompt = `
Исправь следующий ответ в соответствии с форматом JSON.

Верни исключительно валидный JSON.
Не добавляй пояснений, Markdown или текста вокруг JSON.
Обязательно сохрани смысл информации.
Если данных нет, используй пустые массивы.

Формат:
{
  "liked": [],
  "disliked": [],
  "summary": "Описание игры"
}

Ошибочный ответ:
${firstResponse.slice(0, 5000)}
`;

    const secondResponse = await askAI(retryPrompt);

    try {
      return parseOpinion(secondResponse);
    } catch (secondError) {
      throw new Error(
        "ИИ дважды вернул неправильный JSON. Первая ошибка: " +
        firstError.message +
        ". Вторая ошибка: " +
        secondError.message
      );
    }
  }
}


// ======================================================
// HTML DECODER — ОБЪЯВЛЕН ОТДЕЛЬНО
// ======================================================

function decodeHtml(text) {
  if (typeof text !== "string") {
    return "";
  }

  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => {
      const number = Number(code);

      try {
        return Number.isInteger(number) &&
          number >= 0 &&
          number <= 0x10FFFF
          ? String.fromCodePoint(number)
          : "";
      } catch {
        return "";
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => {
      const number = parseInt(code, 16);

      try {
        return Number.isInteger(number) &&
          number >= 0 &&
          number <= 0x10FFFF
          ? String.fromCodePoint(number)
          : "";
      } catch {
        return "";
      }
    });
}


// ======================================================
// LIST CLEANER
// ======================================================

function cleanList(value, limit = 10) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(item => typeof item === "string")
    .map(item => item.trim())
    .filter(Boolean)
    .slice(0, limit)
    .map(item => item.slice(0, 300));
}


// ======================================================
// GAME NAME EXTRACTOR
// ======================================================

function extractGameName(title) {
  let game = String(title || "").trim();

  game = game
    .replace(/^[➡️🎮🔥😱😂]+/u, "")
    .replace(/^\s*[\[\(].*?[\]\)]\s*/g, "")
    .replace(/\s*[|｜]\s*.*$/g, "")
    .replace(/\s*#\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!game) {
    return "Неизвестная игра";
  }

  return game.slice(0, 100);
}


// ======================================================
// SLUG GENERATOR
// ======================================================

function makeSlug(value) {
  const transliteration = {
    а: "a", б: "b", в: "v", г: "g", д: "d",
    е: "e", ё: "yo", ж: "zh", з: "z", и: "i",
    й: "y", к: "k", л: "l", м: "m", н: "n",
    о: "o", п: "p", р: "r", с: "s", т: "t",
    у: "u", ф: "f", х: "h", ц: "ts", ч: "ch",
    ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "",
    э: "e", ю: "yu", я: "ya"
  };

  const slug = String(value || "")
    .toLowerCase()
    .split("")
    .map(char => transliteration[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return slug || "game-" + crypto.randomUUID().slice(0, 8);
}
