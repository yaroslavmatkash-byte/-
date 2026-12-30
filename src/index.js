export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Диагностика подключения — без вывода секретов.
    if (path === "/api/admin/debug-secret" && method === "GET") {
      return Response.json({
        hasPassword: typeof env.ADMIN_PASSWORD === "string" && env.ADMIN_PASSWORD.length > 0,
        passwordLength: typeof env.ADMIN_PASSWORD === "string" ? env.ADMIN_PASSWORD.length : 0,
        hasOpinionsKV: !!env.MAIXT_OPINIONS,
        hasCommentsKV: !!env.MAIXT_COMMENTS,
        hasAssets: !!env.ASSETS
      }, { headers: { "Cache-Control": "no-store" } });
    }

    // Вход в админку.
    if (path === "/api/admin/login" && method === "POST") {
      try {
        if (!env.ADMIN_PASSWORD) {
          return Response.json({ error: "Секрет ADMIN_PASSWORD не подключён к Worker." }, { status: 500 });
        }
        if (!env.MAIXT_OPINIONS) {
          return Response.json({ error: "KV MAIXT_OPINIONS не подключён к Worker." }, { status: 500 });
        }

        const body = await request.json();
        const password = String(body.password || "");
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = "admin-login:" + ip;
        const attempts = await env.MAIXT_OPINIONS.get(rateKey, "json") || { count: 0 };

        if (attempts.count >= 10) {
          return Response.json({ error: "Слишком много попыток. Попробуй позже." }, { status: 429 });
        }

        if (password !== env.ADMIN_PASSWORD) {
          await env.MAIXT_OPINIONS.put(
            rateKey,
            JSON.stringify({ count: attempts.count + 1 }),
            { expirationTtl: 300 }
          );
          return Response.json({ error: "Неверный пароль" }, { status: 401 });
        }

        await env.MAIXT_OPINIONS.delete(rateKey);
        const token = await createSession(env);

        return Response.json({ success: true }, {
          headers: {
            "Set-Cookie": `maixt_admin=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`,
            "Cache-Control": "no-store"
          }
        });
      } catch (error) {
        console.error("ADMIN LOGIN ERROR:", error);
        return Response.json({ error: "Ошибка входа" }, { status: 500 });
      }
    }

    if (path === "/api/admin/logout" && method === "POST") {
      return Response.json({ success: true }, {
        headers: {
          "Set-Cookie": "maixt_admin=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
          "Cache-Control": "no-store"
        }
      });
    }

    // Все остальные административные маршруты требуют действующую сессию.
    if (path.startsWith("/api/admin/")) {
      if (!env.ADMIN_PASSWORD) {
        return Response.json({ error: "Секрет ADMIN_PASSWORD не подключён к Worker." }, { status: 500 });
      }

      if (!env.MAIXT_OPINIONS) {
        return Response.json({ error: "KV MAIXT_OPINIONS не подключён к Worker." }, { status: 500 });
      }

      if (!(await checkSession(request, env))) {
        return Response.json({ error: "Требуется авторизация" }, { status: 401 });
      }

      if (path === "/api/admin/status" && method === "GET") {
        return Response.json(
          { authenticated: true },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      // Список черновиков.
      if (path === "/api/admin/drafts" && method === "GET") {
        const drafts = await getOpinionRecords(env.MAIXT_OPINIONS, "draft:");
        drafts.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        return Response.json({ drafts });
      }

      // Создание нового ручного черновика.
      if (path === "/api/admin/drafts" && method === "POST") {
        try {
          const body = await request.json();
          const draft = normalizeOpinion(body);

          if (!draft.game || !draft.summary) {
            return Response.json(
              { error: "Заполни название игры и общее впечатление." },
              { status: 400 }
            );
          }

          draft.id = crypto.randomUUID();
          draft.slug = makeSlug(draft.game);
          draft.status = "draft";
          draft.source = "manual";
          draft.createdAt = new Date().toISOString();

          await env.MAIXT_OPINIONS.put("draft:" + draft.id, JSON.stringify(draft));

          return Response.json({ success: true, draft });
        } catch (error) {
          return Response.json(
            { error: "Не удалось создать черновик: " + error.message },
            { status: 400 }
          );
        }
      }

      // Редактирование или удаление черновика.
      if (path.startsWith("/api/admin/drafts/")) {
        const id = safePathPart(path, "/api/admin/drafts/");

        if (!id || !isUuid(id)) {
          return Response.json({ error: "Неверный ID" }, { status: 400 });
        }

        const key = "draft:" + id;
        const draft = await env.MAIXT_OPINIONS.get(key, "json");

        if (!draft) {
          return Response.json({ error: "Черновик не найден" }, { status: 404 });
        }

        if (method === "GET") {
          return Response.json(draft);
        }

        if (method === "PUT") {
          try {
            const body = await request.json();
            const updated = {
              ...draft,
              ...normalizeOpinion(body),
              id,
              status: "draft",
              updatedAt: new Date().toISOString()
            };

            await env.MAIXT_OPINIONS.put(key, JSON.stringify(updated));

            return Response.json({ success: true, draft: updated });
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

      // ================= МАЙКСТОГРАМ: ПУБЛИКАЦИИ =================
      if (path === "/api/admin/gram/posts" && method === "GET") {
        if (!env.MAIXT_COMMENTS) return Response.json({ error: "KV MAIXT_COMMENTS не подключён." }, { status: 500 });
        const posts = await getOpinionRecords(env.MAIXT_COMMENTS, "gram:post:");
        posts.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        return Response.json({ posts });
      }

      if (path === "/api/admin/gram/posts" && method === "POST") {
        try {
          if (!env.MAIXT_COMMENTS) return Response.json({ error: "KV MAIXT_COMMENTS не подключён." }, { status: 500 });
          const body = await request.json();
          const caption = String(body.caption || "").trim().slice(0, 2000);
          const photoIds = Array.isArray(body.photoIds) ? [...new Set(body.photoIds.map(x => String(x).slice(0, 80)))] .slice(0, 10) : [];
          if (!caption && !photoIds.length) return Response.json({ error: "Добавь текст или хотя бы одну фотографию." }, { status: 400 });
          const allowedLegacy = new Set(["avatar", "preview-1", "preview-2", "preview-3", "preview-4", "preview-5", "preview-6", "preview-7"]);
          for (const id of photoIds) {
            if (!allowedLegacy.has(id) && !(await env.MAIXT_COMMENTS.get("gram:photo:" + id))) {
              return Response.json({ error: "Одна из выбранных фотографий не найдена." }, { status: 400 });
            }
          }
          const post = { id: crypto.randomUUID(), caption, photoIds, createdAt: new Date().toISOString(), author: "МАЙКСТ" };
          await env.MAIXT_COMMENTS.put("gram:post:" + post.id, JSON.stringify(post));
          return Response.json({ success: true, post });
        } catch (error) {
          console.error("GRAM POST CREATE:", error);
          return Response.json({ error: "Не удалось создать публикацию." }, { status: 500 });
        }
      }

      if (path.startsWith("/api/admin/gram/posts/") && method === "DELETE") {
        const id = safePathPart(path, "/api/admin/gram/posts/");
        if (!id || !isUuid(id)) return Response.json({ error: "Неверный ID публикации." }, { status: 400 });
        const key = "gram:post:" + id;
        if (!(await env.MAIXT_COMMENTS.get(key))) return Response.json({ error: "Публикация не найдена." }, { status: 404 });
        await env.MAIXT_COMMENTS.delete(key);
        for (const prefix of ["gram:post-comment:" + id + ":", "gram:post-vote:" + id + ":"]) {
          let cursor;
          do {
            const page = await env.MAIXT_COMMENTS.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
            await Promise.all(page.keys.map(item => env.MAIXT_COMMENTS.delete(item.name)));
            cursor = page.list_complete ? undefined : page.cursor;
          } while (cursor);
        }
        return Response.json({ success: true });
      }
      // ================= КОНЕЦ ПУБЛИКАЦИЙ =================

      // ================= МАЙКСТОГРАМ: УПРАВЛЕНИЕ ФОТО =================

      // Список фотографий в админке.
      if (path === "/api/admin/gram/photos" && method === "GET") {
        if (!env.MAIXT_COMMENTS) {
          return Response.json({ error: "KV MAIXT_COMMENTS не подключён." }, { status: 500 });
        }

        const photos = await getOpinionRecords(env.MAIXT_COMMENTS, "gram:photo:");
        photos.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

        return Response.json({ photos });
      }

      // Загрузка новой фотографии в GitHub.
      if (path === "/api/admin/gram/upload" && method === "POST") {
        try {
          if (!env.MAIXT_COMMENTS) {
            return Response.json(
              { error: "KV MAIXT_COMMENTS не подключён." },
              { status: 500 }
            );
          }

          if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_BRANCH) {
            return Response.json(
              { error: "Не настроены GitHub Secrets или Variables." },
              { status: 500 }
            );
          }

          const body = await request.json();
          const title = String(body.title || "").trim();
          const description = String(body.description || "").trim();
          const content = String(body.content || "").trim();
          const mime = String(body.mime || "").toLowerCase();

          if (!title || !content) {
            return Response.json(
              { error: "Укажи название и выбери фотографию." },
              { status: 400 }
            );
          }

          if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) {
            return Response.json(
              { error: "Поддерживаются только JPG, PNG и WEBP." },
              { status: 400 }
            );
          }

          if (!/^[A-Za-z0-9+/=]+$/.test(content) || content.length > 5600000) {
            return Response.json(
              { error: "Файл слишком большой или имеет неверный формат." },
              { status: 400 }
            );
          }

          const id = crypto.randomUUID();
          const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
          const filename = `${id}.${extension}`;
          const githubPath = `maixt_site/assets/${filename}`;
          const githubUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${githubPath}`;

          const uploadResponse = await fetch(githubUrl, {
            method: "PUT",
            headers: {
              "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
              "Accept": "application/vnd.github+json",
              "X-GitHub-Api-Version": "2022-11-28",
              "Content-Type": "application/json",
              "User-Agent": "Maixtogram/1.0"
            },
            body: JSON.stringify({
              message: "Добавлена фотография Майкстограма",
              content,
              branch: env.GITHUB_BRANCH
            })
          });

          const uploadText = await uploadResponse.text();
          let uploadResult = {};

          try {
            uploadResult = JSON.parse(uploadText);
          } catch {
            uploadResult = { message: uploadText };
          }

          if (!uploadResponse.ok) {
            console.error("GITHUB UPLOAD ERROR:", uploadResponse.status, uploadText);

            return Response.json({
              error: `GitHub отказал (HTTP ${uploadResponse.status}): ${
                uploadResult.message || "Неизвестная ошибка"
              }`
            }, { status: 502 });
          }

          if (!uploadResult.content?.sha) {
            return Response.json(
              { error: "GitHub не подтвердил сохранение фотографии." },
              { status: 502 }
            );
          }

          const photo = {
            id,
            title,
            description,
            src: `/assets/${filename}`,
            githubPath,
            sha: uploadResult.content.sha,
            createdAt: new Date().toISOString()
          };

          await env.MAIXT_COMMENTS.put(
            "gram:photo:" + id,
            JSON.stringify(photo)
          );

          return Response.json({ success: true, photo });
        } catch (error) {
          console.error("GRAM UPLOAD ERROR:", error);
          return Response.json(
            { error: "Ошибка загрузки: " + error.message },
            { status: 500 }
          );
        }
      }

      // Удаление фотографии из Майкстограма и GitHub.
      if (path.startsWith("/api/admin/gram/photos/") && method === "DELETE") {
        try {
          if (!env.MAIXT_COMMENTS) {
            return Response.json(
              { error: "KV MAIXT_COMMENTS не подключён." },
              { status: 500 }
            );
          }

          if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_BRANCH) {
            return Response.json(
              { error: "Не настроены GitHub Secrets или Variables." },
              { status: 500 }
            );
          }

          const id = safePathPart(path, "/api/admin/gram/photos/");

          if (!id || !isUuid(id)) {
            return Response.json(
              { error: "Неверный ID фотографии." },
              { status: 400 }
            );
          }

          const key = "gram:photo:" + id;
          const photo = await env.MAIXT_COMMENTS.get(key, "json");

          if (!photo) {
            return Response.json(
              { error: "Фотография не найдена." },
              { status: 404 }
            );
          }

          // Поддерживаем записи обоих форматов, созданные предыдущими версиями.
          const githubPath = photo.githubPath || photo.filePath;

          if (githubPath && photo.sha) {
            const githubUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${githubPath
              .split("/")
              .map(encodeURIComponent)
              .join("/")}`;

            const deleteResponse = await fetch(githubUrl, {
              method: "DELETE",
              headers: {
                "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "Content-Type": "application/json",
                "User-Agent": "Maixtogram/1.0"
              },
              body: JSON.stringify({
                message: "Удалена фотография Майкстограма",
                sha: photo.sha,
                branch: env.GITHUB_BRANCH
              })
            });

            if (!deleteResponse.ok) {
              const errorText = await deleteResponse.text();
              console.error("GITHUB DELETE ERROR:", deleteResponse.status, errorText);

              return Response.json({
                error: `GitHub отказал (HTTP ${deleteResponse.status}): ${errorText}`
              }, { status: 502 });
            }
          }

          await env.MAIXT_COMMENTS.delete(key);

          return Response.json({ success: true });
        } catch (error) {
          console.error("GRAM DELETE ERROR:", error);
          return Response.json(
            { error: "Ошибка удаления: " + error.message },
            { status: 500 }
          );
        }
      }

      // ================= КОНЕЦ УПРАВЛЕНИЯ ФОТО =================

      // Список уже опубликованных мнений.
      if (path === "/api/admin/published" && method === "GET") {
        const opinions = await getOpinionRecords(env.MAIXT_OPINIONS, "game:");

        opinions.sort((a, b) =>
          new Date(b.updatedAt || b.published || b.createdAt || 0) -
          new Date(a.updatedAt || a.published || a.createdAt || 0)
        );

        return Response.json({ opinions });
      }

      // Публикация черновика.
      if (path.startsWith("/api/admin/publish/") && method === "POST") {
        const id = safePathPart(path, "/api/admin/publish/");

        if (!id || !isUuid(id)) {
          return Response.json({ error: "Неверный ID" }, { status: 400 });
        }

        const draft = await env.MAIXT_OPINIONS.get("draft:" + id, "json");

        if (!draft) {
          return Response.json({ error: "Черновик не найден" }, { status: 404 });
        }

        if (!String(draft.game || "").trim() || !String(draft.summary || "").trim()) {
          return Response.json(
            { error: "Заполни название игры и общее впечатление." },
            { status: 400 }
          );
        }

        const slug = await uniqueSlug(env.MAIXT_OPINIONS, draft.game);
        const now = new Date().toISOString();
        const published = {
          ...draft,
          slug,
          status: "published",
          published: now,
          updatedAt: now
        };

        await env.MAIXT_OPINIONS.put("game:" + slug, JSON.stringify(published));
        await env.MAIXT_OPINIONS.delete("draft:" + id);

        // Старые автоматические записи могли иметь videoId.
        // Для ручных записей этот ключ не создаём.
        if (draft.videoId) {
          await env.MAIXT_OPINIONS.put("seen:" + draft.videoId, "published");
        }

        return Response.json({ success: true, slug });
      }

      // Редактирование или удаление опубликованного мнения.
      if (path.startsWith("/api/admin/published/")) {
        const slug = safePathPart(path, "/api/admin/published/");

        if (!slug) {
          return Response.json({ error: "Неверный адрес мнения" }, { status: 400 });
        }

        const key = "game:" + slug;
        const opinion = await env.MAIXT_OPINIONS.get(key, "json");

        if (!opinion) {
          return Response.json({ error: "Мнение не найдено" }, { status: 404 });
        }

        if (method === "PUT") {
          try {
            const body = await request.json();
            const updated = {
              ...opinion,
              ...normalizeOpinion(body),
              slug,
              status: "published",
              published: opinion.published || new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };

            await env.MAIXT_OPINIONS.put(key, JSON.stringify(updated));

            return Response.json({ success: true, opinion: updated });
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

      return Response.json(
        { error: "Административный маршрут не найден" },
        { status: 404 }
      );
    }

    // Публичный список опубликованных мнений.
    if (path === "/api/opinions" && method === "GET") {
      try {
        if (!env.MAIXT_OPINIONS) {
          throw new Error("KV MAIXT_OPINIONS не подключён");
        }

        const records = await getOpinionRecords(env.MAIXT_OPINIONS, "game:");

        const games = records
          .filter(data => !data.status || data.status === "published")
          .map(data => ({
            game: data.game || "Без названия",
            title: data.videoTitle || data.title || "",
            image: data.image || "",
            published: data.published || data.updatedAt || data.createdAt || "",
            slug: data.slug || ""
          }));

        games.sort((a, b) => new Date(b.published || 0) - new Date(a.published || 0));

        return Response.json({ games });
      } catch (error) {
        return Response.json({ games: [], error: error.message }, { status: 500 });
      }
    }

    // Полная запись одного мнения.
    if (path.startsWith("/api/opinions/") && method === "GET") {
      try {
        const slug = safePathPart(path, "/api/opinions/");

        if (!slug) {
          return Response.json({ error: "Мнение не найдено" }, { status: 404 });
        }

        const data = await env.MAIXT_OPINIONS.get("game:" + slug, "json");

        if (!data || (data.status && data.status !== "published")) {
          return Response.json({ error: "Мнение не найдено" }, { status: 404 });
        }

        return Response.json(data);
      } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
      }
    }

    // Последние ролики YouTube для главной страницы.
    if (path === "/api/youtube-videos" && method === "GET") {
      try {
        const videos = await getLatestVideos();
        return Response.json({ videos });
      } catch (error) {
        return Response.json({ videos: [], error: error.message }, { status: 500 });
      }
    }

    // Публичный список фотографий Майкстограма.
    if (path === "/api/gram/photos" && method === "GET") {
      try {
        if (!env.MAIXT_COMMENTS) {
          throw new Error("KV MAIXT_COMMENTS не подключён");
        }

        const result = await getOpinionRecords(
          env.MAIXT_COMMENTS,
          "gram:photo:"
        );

        result.sort((a, b) =>
          new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
        );

        return Response.json({ photos: result });
      } catch (error) {
        console.error("GRAM PHOTOS:", error);
        return Response.json({ photos: [] }, { status: 500 });
      }
    }

    // ================= МАЙКСТОГРАМ: ЛЕНТА И КОММЕНТАРИИ =================
    if (path === "/api/gram/posts" && method === "GET") {
      try {
        if (!env.MAIXT_COMMENTS) throw new Error("KV MAIXT_COMMENTS не подключён");
        const posts = await getOpinionRecords(env.MAIXT_COMMENTS, "gram:post:");
        const uploadedPhotos = await getOpinionRecords(env.MAIXT_COMMENTS, "gram:photo:");
        const photoMap = new Map(uploadedPhotos.map(photo => [photo.id, photo]));
        const result = posts.map(post => ({
          ...post,
          photos: (post.photoIds || []).map(id => photoMap.get(id) || ({ id, src: legacyGramPhoto(id) })).filter(photo => photo && photo.src)
        }));
        result.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        return Response.json({ posts: result }, { headers: { "Cache-Control": "no-store" } });
      } catch (error) {
        console.error("GRAM POSTS:", error);
        return Response.json({ posts: [] }, { status: 500 });
      }
    }

    if (path === "/api/gram/post-reactions" && (method === "GET" || method === "POST")) {
      try {
        if (!env.MAIXT_COMMENTS) throw new Error("KV недоступен");
        let postId, visitorId = "";
        if (method === "GET") {
          postId = url.searchParams.get("postId") || "";
          visitorId = String(url.searchParams.get("visitorId") || "");
        }
        else {
          const body = await request.json();
          postId = String(body.postId || "");
          visitorId = String(body.visitorId || "");
        }
        if (!isUuid(postId) || !(await env.MAIXT_COMMENTS.get("gram:post:" + postId))) return Response.json({ error: "Публикация не найдена." }, { status: 404 });
        if (method === "POST" && !/^[a-f0-9-]{36}$/i.test(visitorId)) return Response.json({ error: "Не удалось определить посетителя." }, { status: 400 });
        const prefix = "gram:post-vote:" + postId + ":";
        if (method === "POST") {
          const voteKey = prefix + visitorId;
          const previous = await env.MAIXT_COMMENTS.get(voteKey);
          if (previous === "like") await env.MAIXT_COMMENTS.delete(voteKey);
          else await env.MAIXT_COMMENTS.put(voteKey, "like");
        }
        let cursor, likes = 0, mine = false;
        do {
          const page = await env.MAIXT_COMMENTS.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
          for (const item of page.keys) {
            likes++;
            if (visitorId && item.name === prefix + visitorId) mine = true;
          }
          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);
        return Response.json({ success: true, likes, mine });
      } catch (error) {
        console.error("GRAM POST REACTION:", error);
        return Response.json({ error: "Не удалось сохранить реакцию." }, { status: 500 });
      }
    }

    if (path === "/api/gram/post-comments" && method === "GET") {
      try {
        if (!env.MAIXT_COMMENTS) throw new Error("KV недоступен");
        const postId = url.searchParams.get("postId") || "";
        if (!isUuid(postId) || !(await env.MAIXT_COMMENTS.get("gram:post:" + postId))) return Response.json({ comments: [] });
        const comments = await getOpinionRecords(env.MAIXT_COMMENTS, "gram:post-comment:" + postId + ":");
        comments.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
        return Response.json({ comments: comments.filter(c => !isBadComment(c.message || "") && !containsLink(c.message || "")) });
      } catch (error) {
        return Response.json({ comments: [] }, { status: 500 });
      }
    }

    if (path === "/api/gram/post-comments" && method === "POST") {
      try {
        if (!env.MAIXT_COMMENTS) throw new Error("KV недоступен");
        const body = await request.json();
        const postId = String(body.postId || "");
        const nickname = String(body.nickname || "").trim().slice(0, 24);
        const message = String(body.message || "").trim().slice(0, 500);
        if (!isUuid(postId) || !(await env.MAIXT_COMMENTS.get("gram:post:" + postId))) return Response.json({ error: "Публикация не найдена." }, { status: 404 });
        if (nickname.length < 2 || message.length < 2) return Response.json({ error: "Укажи имя и комментарий." }, { status: 400 });
        if (isImpersonation(normalizeCommentText(nickname))) return Response.json({ error: "Это имя зарезервировано." }, { status: 403 });
        if (isBadComment(message) || containsLink(message)) return Response.json({ error: "Комментарий не прошёл проверку модерации." }, { status: 400 });
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rateKey = "gram:post-rate:" + ip;
        if (await env.MAIXT_COMMENTS.get(rateKey)) return Response.json({ error: "Подожди немного перед следующим комментарием." }, { status: 429 });
        const comment = { id: crypto.randomUUID(), nickname, message, createdAt: new Date().toISOString() };
        await env.MAIXT_COMMENTS.put("gram:post-comment:" + postId + ":" + comment.id, JSON.stringify(comment));
        await env.MAIXT_COMMENTS.put(rateKey, "1", { expirationTtl: 45 });
        return Response.json({ success: true, comment });
      } catch (error) {
        console.error("GRAM POST COMMENT:", error);
        return Response.json({ error: "Не удалось отправить комментарий." }, { status: 500 });
      }
    }

    // ================= КОНЕЦ ЛЕНТЫ =================

    // ================= МАЙКСТОГРАМ: РЕАКЦИИ =================

    const gramPhotoIds = [
      "avatar",
      "preview-1",
      "preview-2",
      "preview-3",
      "preview-4",
      "preview-5",
      "preview-6",
      "preview-7"
    ];

    if (path === "/api/gram/reactions" && method === "GET") {
      try {
        if (!env.MAIXT_COMMENTS) {
          throw new Error("KV MAIXT_COMMENTS не подключён");
        }

        const photoId = url.searchParams.get("photoId");

        if (
          !gramPhotoIds.includes(photoId) &&
          !/^[a-f0-9-]{36}$/i.test(photoId || "")
        ) {
          return Response.json({ error: "Фото не найдено" }, { status: 404 });
        }

        if (
          !gramPhotoIds.includes(photoId) &&
          !(await env.MAIXT_COMMENTS.get("gram:photo:" + photoId))
        ) {
          return Response.json({ error: "Фото не найдено" }, { status: 404 });
        }

        const prefix = "gram:vote:" + photoId + ":";

        let cursor;
        let likes = 0;
        let dislikes = 0;

        do {
          const page = await env.MAIXT_COMMENTS.list({
            prefix,
            limit: 1000,
            ...(cursor ? { cursor } : {})
          });

          for (const key of page.keys) {
            const vote = await env.MAIXT_COMMENTS.get(key.name);

            if (vote === "like") likes++;
            if (vote === "dislike") dislikes++;
          }

          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);

        return Response.json({ likes, dislikes });
      } catch (error) {
        console.error("GRAM REACTIONS ERROR:", error);
        return Response.json(
          { error: "Ошибка загрузки реакций" },
          { status: 500 }
        );
      }
    }

    if (path === "/api/gram/reaction" && method === "POST") {
      try {
        if (!env.MAIXT_COMMENTS) {
          throw new Error("KV MAIXT_COMMENTS не подключён");
        }

        const body = await request.json();
        const photoId = String(body.photoId || "");
        const visitorId = String(body.visitorId || "");
        const reaction = String(body.reaction || "");

        if (
          !gramPhotoIds.includes(photoId) &&
          !/^[a-f0-9-]{36}$/i.test(photoId || "")
        ) {
          return Response.json({ error: "Фото не найдено" }, { status: 404 });
        }

        if (
          !gramPhotoIds.includes(photoId) &&
          !(await env.MAIXT_COMMENTS.get("gram:photo:" + photoId))
        ) {
          return Response.json({ error: "Фото не найдено" }, { status: 404 });
        }

        if (!/^[a-f0-9-]{36}$/i.test(visitorId)) {
          return Response.json(
            { error: "Неверный ID посетителя" },
            { status: 400 }
          );
        }

        if (!["like", "dislike"].includes(reaction)) {
          return Response.json({ error: "Неверная реакция" }, { status: 400 });
        }

        const key = "gram:vote:" + photoId + ":" + visitorId;
        const previous = await env.MAIXT_COMMENTS.get(key);

        if (previous === reaction) {
          await env.MAIXT_COMMENTS.delete(key);
        } else {
          await env.MAIXT_COMMENTS.put(key, reaction);
        }

        const prefix = "gram:vote:" + photoId + ":";
        let cursor;
        let likes = 0;
        let dislikes = 0;

        do {
          const page = await env.MAIXT_COMMENTS.list({
            prefix,
            limit: 1000,
            ...(cursor ? { cursor } : {})
          });

          for (const item of page.keys) {
            const vote = await env.MAIXT_COMMENTS.get(item.name);

            if (vote === "like") likes++;
            if (vote === "dislike") dislikes++;
          }

          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);

        return Response.json({ success: true, likes, dislikes });
      } catch (error) {
        console.error("GRAM VOTE ERROR:", error);
        return Response.json(
          { error: "Не удалось сохранить реакцию" },
          { status: 500 }
        );
      }
    }

    // ================= КОНЕЦ МАЙКСТОГРАМА =================

    // ================= КОММЕНТАРИИ САЙТА =================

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

        const safeComments = comments.filter(comment => {
          if (!comment) return false;

          const nickname = normalizeCommentText(comment.nickname);
          const message = String(comment.message || "");

          return !isBadComment(message) &&
            !isImpersonation(nickname) &&
            !containsLink(message);
        });

        safeComments.sort(
          (a, b) =>
            new Date(b.createdAt) - new Date(a.createdAt)
        );

        return Response.json({
          comments: safeComments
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

        if (isImpersonation(normalizeCommentText(nickname))) {
          return Response.json(
            { error: "Этот ник зарезервирован администрацией сайта" },
            { status: 403 }
          );
        }

        if (isBadComment(message)) {
          return Response.json(
            { error: "Комментарий содержит запрещённые слова" },
            { status: 400 }
          );
        }

        if (containsLink(message)) {
          return Response.json(
            { error: "Ссылки в комментариях запрещены" },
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
        console.error("COMMENT ERROR:", error);

        return Response.json(
          { error: "Не удалось отправить комментарий" },
          { status: 500 }
        );
      }
    }

    // ================= КОНЕЦ КОММЕНТАРИЕВ =================
    // Legacy images bundled with the site, used by older gallery items.
    function legacyGramPhoto(id) {
      const files = {
        avatar: "/assets/аватарка кринж.png",
        "preview-1": "/assets/preview-1.webp",
        "preview-2": "/assets/preview-2.webp",
        "preview-3": "/assets/preview-3.webp",
        "preview-4": "/assets/preview-4.webp",
        "preview-5": "/assets/preview-5.webp",
        "preview-6": "/assets/preview-6.webp",
        "preview-7": "/assets/preview-7.webp"
      };
      return files[id] || "";
    }

    // ================= ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =================

    async function getOpinionRecords(kv, prefix) {
      const records = [];
      let cursor;

      do {
        const page = await kv.list({
          prefix,
          limit: 1000,
          ...(cursor ? { cursor } : {})
        });

        for (const key of page.keys) {
          const value = await kv.get(key.name, "json");
          if (value) records.push(value);
        }

        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);

      return records;
    }

    function normalizeOpinion(body) {
      return {
        game: String(body.game || "").trim().slice(0, 100),
        videoTitle: String(body.videoTitle || "").trim().slice(0, 180),
        videoUrl: safeHttpUrl(body.videoUrl),
        image: safeHttpUrl(body.image),
        liked: cleanList(body.liked, 20),
        disliked: cleanList(body.disliked, 20),
        summary: String(body.summary || "").trim().slice(0, 5000)
      };
    }

    function safeHttpUrl(value) {
      const raw = String(value || "").trim().slice(0, 1000);

      if (!raw) return "";

      try {
        const url = new URL(raw);

        return url.protocol === "https:" || url.protocol === "http:"
          ? url.toString()
          : "";
      } catch {
        return "";
      }
    }

    function cleanList(value, limit = 20) {
      if (Array.isArray(value)) {
        return value
          .map(item => String(item).trim())
          .filter(Boolean)
          .slice(0, limit)
          .map(item => item.slice(0, 500));
      }

      if (typeof value === "string") {
        return value
          .split(/\r?\n/)
          .map(item => item.trim())
          .filter(Boolean)
          .slice(0, limit)
          .map(item => item.slice(0, 500));
      }

      return [];
    }

    function safePathPart(path, prefix) {
      try {
        return decodeURIComponent(path.slice(prefix.length))
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "");
      } catch {
        return "";
      }
    }

    function isUuid(value) {
      return /^[a-f0-9-]{36}$/i.test(value);
    }

    async function uniqueSlug(kv, game) {
      const base = makeSlug(game);
      let slug = base;
      let index = 2;

      while (await kv.get("game:" + slug)) {
        slug = `${base}-${index++}`;
      }

      return slug;
    }

    async function createSession(env) {
      const payload = btoa(JSON.stringify({
        exp: Date.now() + 12 * 60 * 60 * 1000
      }));

      return payload + "." + await sign(payload, env.ADMIN_PASSWORD);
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

    function decodeHtml(text) {
      if (typeof text !== "string") return "";

      return text
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&#(\d+);/g, (_, code) => {
          const n = Number(code);

          try {
            return Number.isInteger(n) && n >= 0 && n <= 0x10FFFF
              ? String.fromCodePoint(n)
              : "";
          } catch {
            return "";
          }
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, code) => {
          const n = parseInt(code, 16);

          try {
            return Number.isInteger(n) && n >= 0 && n <= 0x10FFFF
              ? String.fromCodePoint(n)
              : "";
          } catch {
            return "";
          }
        });
    }

    async function getLatestVideos() {
      const page = await fetch(
        "https://www.youtube.com/@ДаЭтоМайкст",
        { headers: { "User-Agent": "Mozilla/5.0" } }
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
      const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

      const tagText = (content, tag) => {
        const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(
          "<" + escaped + "\\b[^>]*>([\\s\\S]*?)</" + escaped + ">",
          "i"
        );

        const value = content.match(re)?.[1] || "";

        return decodeHtml(
          value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim()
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

    function makeSlug(value) {
      const transliteration = {
        а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo",
        ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
        н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
        ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
        ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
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

    function normalizeCommentText(value) {
      return String(value || "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[^a-zа-я0-9]/gi, "");
    }

    function isImpersonation(nickname) {
      const normalized = String(nickname || "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[^a-zа-я0-9]/gi, "");

      const protectedNames = [
        "майкст",
        "maixt",
        "maikst",
        "maykst",
        "maist",
        "даэто майкст",
        "даэтомайкст",
        "каналмайкста",
        "майкстканал",
        "админ",
        "администратор",
        "admin",
        "administrator",
        "moderator",
        "модератор",
        "официальныймайкст",
        "настоящиймайкст",
        "майкстофициальный",
        "майкстнастоящий"
      ];

      return protectedNames.some(name => {
        const protectedName = name
          .toLowerCase()
          .replace(/ё/g, "е")
          .replace(/[^a-zа-я0-9]/gi, "");

        return normalized === protectedName ||
          normalized.startsWith(protectedName);
      });
    }

    function containsLink(message) {
      return /(https?:\/\/|www\.|t\.me\/|telegram\.me\/|discord\.gg\/|discord\.com\/invite\/)/i.test(message);
    }

    function isBadComment(message) {
      const normalized = normalizeCommentText(message);

      const badWords = [
        // Русский мат
        "хуй", "хуи", "хуя", "хуе", "хуё", "хуев", "хуёв",
        "хуесос", "хуила", "хуеплет", "хуеплёт", "хуемразь",
        "пизда", "пизды", "пиздец", "пиздеть", "пиздеж",
        "пиздёж", "пиздобол", "пиздоболы", "пиздюк",
        "пизданутый", "пизданутая",
        "ебать", "ебаный", "ёбаный", "ебанутый",
        "ебанутая", "еблан", "ебланы", "ебучий",
        "ебучая", "ебучее", "ебучие", "ебало",
        "ебальник", "заебал", "заебала", "заебали",
        "заебись", "наебал", "наебать", "проебал",
        "проебать", "выебон", "выебываться",
        "блять", "блядь", "бля", "блядина",
        "блядский", "блядская", "блядство",
        "сука", "суки", "сукин", "сукины",
        "мудила", "мудак", "мудаки", "мудозвон",
        "долбоеб", "долбоёб", "долбоебка",
        "гандон", "гондон", "мандa", "мандaвошка",
        "залупа", "залупаться", "очко",
        "шлюха", "шлюхи", "проститутка",
        "пидор", "пидорас", "пидорасы",
        "чмо", "говно", "говнюк", "говнючий",
        "дерьмо", "жопа", "жопный",

        // Оскорбления
        "дебил", "дебилка", "дебилы",
        "идиот", "идиоты", "кретин", "кретинка",
        "тупица", "тупой", "тупая", "тупые",
        "даун", "дауны", "имбецил",
        "придурок", "придурки", "урод", "уроды",
        "мразь", "мерзавец", "ничтожество",
        "ублюдок", "выродок", "псих", "конченый",
        "конченая", "отброс", "помойка",
        "лох", "лохи", "лохушка", "лохотрон",
        "клоун", "позорище", "неудачник",
        "слабак", "тварь", "сволочь",
        "скотина", "паразит", "гнида",
        "уродина", "козел", "козёл",
        "ссыкло", "трус", "задрот",

        // Токсичные фразы
        "сдохни", "сдохни уже", "заткнись",
        "закрой рот", "никому не нужен",
        "ты никто", "ты ничто", "иди нафиг",
        "пошел нахуй", "пошёл нахуй",
        "иди нахуй", "иди на хуй",
        "пошел на хуй", "пошёл на хуй",
        "отвали", "вали отсюда",
        "тебя никто не любит",
        "ты позор", "ты мусор",

        // Английский мат
        "fuck", "fucking", "fucker", "motherfucker",
        "shit", "bullshit", "bitch", "bastard",
        "asshole", "dick", "dickhead", "pussy",
        "cunt", "whore", "slut", "damn",
        "motherfucking", "jackass", "dumbass",

        // Английские оскорбления
        "idiot", "moron", "retard", "loser",
        "stupid", "dumb", "scumbag", "trash",
        "garbage", "worthless", "clown",
        "shut up", "kill yourself",

        // Распространённые варианты
        "xуй", "xyй", "пizда", "pizda",
        "ебaть", "eбать", "бл*ть", "бл**ь",
        "х*й", "х**", "п*зда", "п**да",
        "е6ать", "6лять", "су4ка"
      ];

      return badWords.some(word =>
        normalized.includes(normalizeCommentText(word))
      );
    }
  }
};
