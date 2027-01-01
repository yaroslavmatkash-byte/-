
// ==========================================
// МАЙКСТ — ОСНОВНОЙ СКРИПТ
// ==========================================

const cards = window.MAIXT_CONTENT || [];

const gallery = document.getElementById('galleryGrid');
const videos = document.getElementById('videoGrid');
const videoStatus = document.getElementById('videoStatus');

const lightbox = document.getElementById('lightbox');
const lightboxImage = document.getElementById('lightboxImage');
const lightboxTitle = document.getElementById('lightboxTitle');

// ==========================================
// ЗАПРОСЫ
// ==========================================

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

// ==========================================
// БЕЗОПАСНОСТЬ
// ==========================================

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

function safeUrl(value, fallback = '#') {
  try {
    const url = new URL(String(value || ''), location.origin);

    return ['http:', 'https:'].includes(url.protocol)
      ? url.href
      : fallback;
  } catch {
    return fallback;
  }
}

// ==========================================
// ФИЛЬТРАЦИЯ YOUTUBE
// ==========================================

function isExcludedVideo(item) {
  const type = String(
    item.type || item.videoType || item.kind || ''
  ).toLowerCase();

  const url = String(
    item.video || item.url || item.link || ''
  ).toLowerCase();

  const liveStatus = String(
    item.liveBroadcastContent ||
    item.live_broadcast_content || ''
  ).toLowerCase();

  const isShort =
    item.isShort === true ||
    item.is_short === true ||
    item.short === true ||
    type.includes('short') ||
    url.includes('/shorts/');

  const isLive =
    item.isLive === true ||
    item.isLiveStream === true ||
    item.is_live === true ||
    item.is_live_stream === true ||
    item.live === true ||
    type.includes('live') ||
    type.includes('stream') ||
    liveStatus === 'live' ||
    liveStatus === 'upcoming' ||
    item.isArchivedLive === true;

  return isShort || isLive;
}

// ==========================================
// СОЗДАНИЕ КАРТОЧЕК
// ==========================================

function cardMarkup(item, index, isVideo = false) {
  const title = escapeHTML(item.title || 'Новое видео');
  const image = escapeHTML(safeUrl(item.image, ''));
  const video = escapeHTML(
    safeUrl(item.video || item.url || '#')
  );

  const img = image
    ? `<img src="${image}" alt="${title}" loading="lazy">`
    : '';

  if (isVideo) {
    return `
      <article class="thumb-card video-card">
        <a class="thumb-button"
           href="${video}"
           target="_blank"
           rel="noopener noreferrer"
           aria-label="Смотреть: ${title}">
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
      <button class="thumb-button"
              type="button"
              data-image="${image}"
              data-title="${title}">
        ${img}
      </button>

      <div class="thumb-meta">
        <h3>${title}</h3>
        <span>ПРЕВЬЮ МАЙКСТА</span>
      </div>
    </article>
  `;
}

// ==========================================
// ГАЛЕРЕЯ
// ==========================================

if (gallery) {
  gallery.innerHTML = cards
    .map((item, index) => cardMarkup(item, index))
    .join('');
}

// ==========================================
// ЗАГРУЗКА ВИДЕО
// ==========================================

async function loadLatestVideos() {
  if (!videoStatus || !videos) return;

  videoStatus.textContent = '✨ Загружаю свежие видео...';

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

    if (!Array.isArray(data.videos)) {
      throw new Error('Некорректный ответ API');
    }

    const regularVideos = data.videos.filter(
      item => !isExcludedVideo(item)
    );

    if (regularVideos.length === 0) {
      videos.innerHTML = '';

      videoStatus.textContent =
        '🎮 Пока нет обычных роликов. Загляни немного позже!';

      return;
    }

    videos.innerHTML = regularVideos
      .map((item, index) => cardMarkup(item, index, true))
      .join('');

    videoStatus.textContent =
      '💙 Здесь только обычные видео с канала МАЙКСТ!';

  } catch (error) {
    console.error('Ошибка загрузки видео:', error);

    videoStatus.textContent =
      error.name === 'AbortError'
        ? 'Сервер долго отвечает. Попробуй обновить страницу.'
        : 'Не удалось загрузить видео. Попробуй обновить страницу.';
  }
}

loadLatestVideos();

// ==========================================
// ЛАЙТБОКС
// ==========================================

if (gallery && lightbox && lightboxImage && lightboxTitle) {
  gallery.addEventListener('click', event => {
    const button = event.target.closest('[data-image]');

    if (!button || !button.dataset.image) return;

    lightboxImage.src = button.dataset.image;
    lightboxImage.alt = button.dataset.title || '';
    lightboxTitle.textContent = button.dataset.title || '';

    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');

    document.body.classList.add('lightbox-active');
  });
}

function closeLightbox() {
  if (!lightbox) return;

  lightbox.classList.remove('open');
  lightbox.setAttribute('aria-hidden', 'true');

  document.body.classList.remove('lightbox-active');
}

document.getElementById('lightboxClose')
  ?.addEventListener('click', closeLightbox);

lightbox?.addEventListener('click', event => {
  if (event.target === lightbox) closeLightbox();
});

// ==========================================
// МОБИЛЬНОЕ МЕНЮ
// ==========================================

const menuToggle = document.getElementById('menuToggle');
const nav = document.getElementById('nav');

menuToggle?.addEventListener('click', () => {
  const isOpen = nav?.classList.toggle('open') || false;

  menuToggle.setAttribute('aria-expanded', String(isOpen));
});

document.querySelectorAll('#nav a').forEach(link => {
  link.addEventListener('click', () => {
    nav?.classList.remove('open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  });
});

// ==========================================
// ГЛОБАЛЬНАЯ КЛАВИША ESC
// ==========================================

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeLightbox();

    nav?.classList.remove('open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  }
});

console.log('МАЙКСТ: основной скрипт запущен');
