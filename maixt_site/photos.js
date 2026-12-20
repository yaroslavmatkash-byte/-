
// ==========================================
// МАЙКСТОГРАМ — АВТОМАТИЧЕСКАЯ ГАЛЕРЕЯ
// ==========================================

// Старые фотографии — сохраняем!
const defaultPhotos = [
  {
    id: "avatar",
    src: "assets/аватарка кринж.png",
    title: "Аватарка канала",
    description: "Знакомство с Майкстом."
  },
  {
    id: "preview-1",
    src: "assets/preview-1.webp",
    title: "Превью №1",
    description: "Один из моментов канала."
  },
  {
    id: "preview-2",
    src: "assets/preview-2.webp",
    title: "Превью №2",
    description: "Ещё один момент из игр."
  },
  {
    id: "preview-3",
    src: "assets/preview-3.webp",
    title: "Превью №3",
    description: "Из архива Майкста."
  },
  {
    id: "preview-4",
    src: "assets/preview-4.webp",
    title: "Превью №4",
    description: "Кадры с канала."
  },
  {
    id: "preview-5",
    src: "assets/preview-5.webp",
    title: "Превью №5",
    description: "Ещё немного игрового хаоса."
  },
  {
    id: "preview-6",
    src: "assets/preview-6.webp",
    title: "Превью №6",
    description: "Из коллекции Майкста."
  },
  {
    id: "preview-7",
    src: "assets/preview-7.webp",
    title: "Превью №7",
    description: "Ещё одна публикация."
  }
];

// Все фотографии
let photos = [...defaultPhotos];

const grid = document.getElementById("photoGrid");
const lightbox = document.getElementById("photoLightbox");
const largePhoto = document.getElementById("largePhoto");

const reactions = {};

// ID посетителя
const visitorId = (() => {
  let id = localStorage.getItem("maixtogram_visitor");

  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("maixtogram_visitor", id);
  }

  return id;
})();

// ==========================================
// ЗАГРУЗКА НОВЫХ ФОТОГРАФИЙ
// ==========================================

async function loadUploadedPhotos() {
  try {
    const response = await fetch("/api/gram/photos");

    if (!response.ok) {
      throw new Error("Не удалось получить фотографии");
    }

    const data = await response.json();

    if (!Array.isArray(data.photos)) {
      throw new Error("Неверный формат ответа сервера");
    }

    // Сначала новые фотографии
    const uploadedPhotos = data.photos
      .filter(photo =>
        photo &&
        typeof photo.id === "string" &&
        typeof photo.src === "string" &&
        photo.id.trim() &&
        photo.src.trim()
      )
      .map(photo => ({
        id: photo.id,
        src: photo.src,
        title: photo.title || "Фото Майкста",
        description: photo.description || ""
      }));

    // Убираем дубликаты и сохраняем старые фотографии
    const existingIds = new Set(defaultPhotos.map(p => p.id));

    const newPhotos = uploadedPhotos.filter(photo => {
      if (existingIds.has(photo.id)) return false;

      existingIds.add(photo.id);
      return true;
    });

    photos = [...newPhotos, ...defaultPhotos];

    console.log("Майкстограм: фотографии загружены!", photos);

  } catch (error) {
    console.error("Ошибка загрузки фотографий:", error);

    // Даже при ошибке старые фотографии останутся
    photos = [...defaultPhotos];
  }

  renderPhotos();
}

// ==========================================
// СОЗДАНИЕ ФОТОГАЛЕРЕИ
// ==========================================

function renderPhotos() {
  if (!grid) return;

  grid.replaceChildren();

  photos.forEach(photo => {
    const article = document.createElement("article");
    article.className = "gram-post";

    const image = document.createElement("img");
    image.className = "gram-photo";
    image.src = photo.src;
    image.alt = photo.title;
    image.loading = "lazy";
    image.dataset.photo = photo.id;

    const info = document.createElement("div");
    info.className = "gram-post-info";

    const heading = document.createElement("h3");
    heading.textContent = photo.title;

    const description = document.createElement("p");
    description.textContent = photo.description;

    const actions = document.createElement("div");
    actions.className = "gram-actions";

    const likeButton = document.createElement("button");
    likeButton.type = "button";
    likeButton.dataset.reaction = "like";
    likeButton.dataset.id = photo.id;
    likeButton.innerHTML = `❤️ <span id="likes-${photo.id}">0</span>`;

    const dislikeButton = document.createElement("button");
    dislikeButton.type = "button";
    dislikeButton.dataset.reaction = "dislike";
    dislikeButton.dataset.id = photo.id;
    dislikeButton.innerHTML = `👎 <span id="dislikes-${photo.id}">0</span>`;

    actions.append(likeButton, dislikeButton);
    info.append(heading, description, actions);
    article.append(image, info);

    grid.append(article);
  });

  loadReactions();
}

// ==========================================
// ЗАГРУЗКА ЛАЙКОВ И ДИЗЛАЙКОВ
// ==========================================

async function loadReactions() {
  await Promise.all(photos.map(async photo => {
    try {
      const response = await fetch(
        `/api/gram/reactions?photoId=${encodeURIComponent(photo.id)}`
      );

      if (!response.ok) return;

      const data = await response.json();

      const likes = document.getElementById(`likes-${photo.id}`);
      const dislikes = document.getElementById(`dislikes-${photo.id}`);

      if (likes) likes.textContent = data.likes ?? 0;
      if (dislikes) dislikes.textContent = data.dislikes ?? 0;

      reactions[photo.id] = data;

    } catch (error) {
      console.error("Ошибка загрузки реакций:", error);
    }
  }));
}

// ==========================================
// КЛИКИ ПО ГАЛЕРЕЕ
// ==========================================

grid?.addEventListener("click", async event => {

  // Открытие фотографии
  const image = event.target.closest(".gram-photo");

  if (image) {
    const photo = photos.find(p => p.id === image.dataset.photo);

    if (!photo || !lightbox || !largePhoto) return;

    largePhoto.src = photo.src;
    largePhoto.alt = photo.title;

    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");

    return;
  }

  // Лайки и дизлайки
  const button = event.target.closest("button[data-reaction]");

  if (!button) return;

  const photoId = button.dataset.id;
  const reaction = button.dataset.reaction;

  if (!photos.some(p => p.id === photoId)) return;

  button.disabled = true;

  try {
    const response = await fetch("/api/gram/reaction", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        photoId,
        reaction,
        visitorId
      })
    });

    if (!response.ok) {
      throw new Error("Ошибка сохранения реакции");
    }

    const data = await response.json();

    const likes = document.getElementById(`likes-${photoId}`);
    const dislikes = document.getElementById(`dislikes-${photoId}`);

    if (likes) likes.textContent = data.likes ?? 0;
    if (dislikes) dislikes.textContent = data.dislikes ?? 0;

    reactions[photoId] = data;

  } catch (error) {
    console.error(error);
    alert("Не удалось сохранить реакцию. Попробуй позже.");

  } finally {
    button.disabled = false;
  }
});

// ==========================================
// ЗАКРЫТИЕ ПРОСМОТРА ФОТОГРАФИЙ
// ==========================================

function closePhoto() {
  if (!lightbox) return;

  lightbox.classList.remove("open");
  lightbox.setAttribute("aria-hidden", "true");

  if (largePhoto) {
    largePhoto.src = "";
  }
}

document
  .getElementById("closePhoto")
  ?.addEventListener("click", closePhoto);

lightbox?.addEventListener("click", event => {
  if (event.target === lightbox) {
    closePhoto();
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closePhoto();
  }
});

// ==========================================
// ЗАПУСК МАЙКСТОГРАМА
// ==========================================

loadUploadedPhotos();
