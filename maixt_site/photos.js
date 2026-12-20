
const photos = [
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

const grid = document.getElementById("photoGrid");
const lightbox = document.getElementById("photoLightbox");
const largePhoto = document.getElementById("largePhoto");

const visitorId = (() => {
  let id = localStorage.getItem("maixtogram_visitor");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("maixtogram_visitor", id);
  }
  return id;
})();

const reactions = {};

function renderPhotos() {
  if (!grid) return;

  grid.innerHTML = photos.map(photo => `
    <article class="gram-post">
      <img
        class="gram-photo"
        src="${photo.src}"
        alt="${photo.title}"
        loading="lazy"
        data-photo="${photo.id}"
      >

      <div class="gram-post-info">
        <h3>${photo.title}</h3>
        <p>${photo.description}</p>

        <div class="gram-actions">
          <button data-reaction="like" data-id="${photo.id}">
            ❤️ <span id="likes-${photo.id}">0</span>
          </button>

          <button data-reaction="dislike" data-id="${photo.id}">
            👎 <span id="dislikes-${photo.id}">0</span>
          </button>
        </div>
      </div>
    </article>
  `).join("");

  loadReactions();
}

async function loadReactions() {
  for (const photo of photos) {
    try {
      const response = await fetch(
        `/api/gram/reactions?photoId=${encodeURIComponent(photo.id)}`
      );

      if (!response.ok) continue;

      const data = await response.json();

      document.getElementById(`likes-${photo.id}`).textContent =
        data.likes ?? 0;

      document.getElementById(`dislikes-${photo.id}`).textContent =
        data.dislikes ?? 0;

      reactions[photo.id] = data;
    } catch (error) {
      console.error("Не удалось загрузить реакции:", error);
    }
  }
}

grid?.addEventListener("click", async event => {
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

  const button = event.target.closest("button[data-reaction]");
  if (!button) return;

  const photoId = button.dataset.id;
  const reaction = button.dataset.reaction;

  button.disabled = true;

  try {
    const response = await fetch("/api/gram/reaction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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

    document.getElementById(`likes-${photoId}`).textContent =
      data.likes ?? 0;

    document.getElementById(`dislikes-${photoId}`).textContent =
      data.dislikes ?? 0;

  } catch (error) {
    alert("Реакции пока не подключены. Следующий шаг — настройка Worker.");
    console.error(error);
  } finally {
    button.disabled = false;
  }
});

function closePhoto() {
  if (!lightbox) return;

  lightbox.classList.remove("open");
  lightbox.setAttribute("aria-hidden", "true");
  if (largePhoto) largePhoto.src = "";
}

document.getElementById("closePhoto")?.addEventListener("click", closePhoto);

lightbox?.addEventListener("click", event => {
  if (event.target === lightbox) closePhoto();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closePhoto();
});

renderPhotos();
