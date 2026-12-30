
const cards = window.MAIXT_CONTENT || [];

const gallery = document.getElementById('galleryGrid');
const videos = document.getElementById('videoGrid');
const videoStatus = document.getElementById('videoStatus');
const lightbox = document.getElementById('lightbox');
const lightboxImage = document.getElementById('lightboxImage');
const lightboxTitle = document.getElementById('lightboxTitle');

// Запрос с ограничением времени ожидания
async function fetchWithTimeout(url, options = {}, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

// Защита текста от HTML-вставок
function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

// Создание карточки
function cardMarkup(item, index, isVideo = false) {
  const title = escapeHTML(item.title || 'Новое видео');
  const image = escapeHTML(item.image || '');
  const video = escapeHTML(item.video || '#');

  const img = `<img src="${image}" alt="${title}" loading="lazy">`;

  if (isVideo) {
    return `
      <article class="thumb-card video-card">
        <a class="thumb-button" href="${video}" target="_blank"
           rel="noopener" aria-label="Смотреть: ${title}">
          ${img}
          <span class="play">▶</span>
        </a>
        <div class="thumb-meta">
          <h3>${title}</h3>
          <span>СМОТРЕТЬ НА YOUTUBE ↗</span>
        </div>
      </article>
    `;
  }

  return `
    <article class="thumb-card">
      <button class="thumb-button" type="button"
              data-image="${image}" data-title="${title}">
        ${img}
      </button>
      <div class="thumb-meta">
        <h3>${title}</h3>
        <span>ПРЕВЬЮ МАЙКСТА</span>
      </div>
    </article>
  `;
}

// Галерея
if (gallery) {
  gallery.innerHTML = cards.map((x, i) => cardMarkup(x, i)).join('');
}

// Видео
if (videos) {
  videos.innerHTML = '';
}

async function loadLatestVideos() {
  if (!videoStatus || !videos) return;

  videoStatus.textContent = 'Загружаю видео...';

  try {
    const response = await fetchWithTimeout(
      '/api/youtube-videos',
      { cache: 'no-store' },
      12000
    );

    if (!response.ok) {
      throw new Error('Ошибка сервера: ' + response.status);
    }

    const data = await response.json();

    if (!Array.isArray(data.videos) || data.videos.length === 0) {
      videoStatus.textContent =
        'Пока не удалось найти опубликованные видео. Загляни на YouTube!';
      return;
    }

    videos.innerHTML = data.videos
      .map((item, i) => cardMarkup(item, i, true))
      .join('');

    videoStatus.textContent =
      'Видео автоматически загружаются с YouTube · обновление примерно раз в 5 минут';

  } catch (error) {
    console.error('Ошибка загрузки видео:', error);

    videoStatus.textContent =
      error.name === 'AbortError'
        ? 'Сервер долго отвечает. Попробуй обновить страницу.'
        : 'Не удалось загрузить видео. Попробуй обновить страницу.';
  }
}

loadLatestVideos();

// Лайтбокс
if (gallery && lightbox && lightboxImage && lightboxTitle) {
  gallery.addEventListener('click', e => {
    const b = e.target.closest('[data-image]');
    if (!b) return;

    lightboxImage.src = b.dataset.image;
    lightboxImage.alt = b.dataset.title;
    lightboxTitle.textContent = b.dataset.title;

    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
  });
}

function closeLightbox() {
  if (!lightbox) return;

  lightbox.classList.remove('open');
  lightbox.setAttribute('aria-hidden', 'true');
}

document.getElementById('lightboxClose')
  ?.addEventListener('click', closeLightbox);

lightbox?.addEventListener('click', e => {
  if (e.target === lightbox) closeLightbox();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeLightbox();
});

// Мобильное меню
document.getElementById('menuToggle')
  ?.addEventListener('click', () => {
    document.getElementById('nav')?.classList.toggle('open');
  });

document.querySelectorAll('#nav a').forEach(a => {
  a.addEventListener('click', () => {
    document.getElementById('nav')?.classList.remove('open');
  });
});
