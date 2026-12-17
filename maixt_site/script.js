const cards = window.MAIXT_CONTENT || [];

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

const gallery = document.getElementById('galleryGrid');
const videos = document.getElementById('videoGrid');
const videoStatus = document.getElementById('videoStatus');
const lightbox = document.getElementById('lightbox');
const lightboxImage = document.getElementById('lightboxImage');
const lightboxTitle = document.getElementById('lightboxTitle');

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

function cardMarkup(item, index, isVideo=false) {
  const title = escapeHTML(item.title || 'Новое видео');
  const image = escapeHTML(item.image || '');
  const video = escapeHTML(item.video || '#');
  const img = `<img src="${image}" alt="${title}" loading="lazy">`;
  if (isVideo) {
    return `<article class="thumb-card video-card"><a class="thumb-button" href="${video}" target="_blank" rel="noopener" aria-label="Смотреть: ${title}">${img}<span class="play">▶</span></a><div class="thumb-meta"><h3>${title}</h3><span>СМОТРЕТЬ НА YOUTUBE ↗</span></div></article>`;
  }
  return `<article class="thumb-card"><button class="thumb-button" type="button" data-image="${image}" data-title="${title}">${img}</button><div class="thumb-meta"><h3>${title}</h3><span>ПРЕВЬЮ МАЙКСТА</span></div></article>`;
}

gallery.innerHTML = cards.map((x,i)=>cardMarkup(x,i,false)).join('');
videos.innerHTML = '';

async function loadLatestVideos() {
  if (!videoStatus) return;
  try {
    const response = await fetchWithTimeout('/api/youtube-videos', {
  cache: 'no-store'
}, 12000);
    if (!response.ok) throw new Error('YouTube feed unavailable');
    const data = await response.json();
    if (!Array.isArray(data.videos) || data.videos.length === 0) {
      videoStatus.textContent = 'Пока не удалось найти опубликованные видео. Загляни на YouTube!';
      return;
    }
    videos.innerHTML = data.videos.map((item,i)=>cardMarkup(item,i,true)).join('');
    videoStatus.textContent = 'Видео автоматически загружаются с YouTube · обновление примерно раз в 5 минут';
  } catch (error) {
    videoStatus.textContent = 'Не удалось обновить ленту автоматически. Ниже показаны сохранённые видео.';
  }
}
loadLatestVideos();

gallery.addEventListener('click', e => {
  const b=e.target.closest('[data-image]'); if(!b)return;
  lightboxImage.src=b.dataset.image; lightboxImage.alt=b.dataset.title; lightboxTitle.textContent=b.dataset.title;
  lightbox.classList.add('open'); lightbox.setAttribute('aria-hidden','false');
});
function closeLightbox(){lightbox.classList.remove('open');lightbox.setAttribute('aria-hidden','true');}
document.getElementById('lightboxClose').addEventListener('click',closeLightbox);
lightbox.addEventListener('click',e=>{if(e.target===lightbox)closeLightbox();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeLightbox();});
document.getElementById('menuToggle').addEventListener('click',()=>document.getElementById('nav').classList.toggle('open'));
document.querySelectorAll('#nav a').forEach(a=>a.addEventListener('click',()=>document.getElementById('nav').classList.remove('open')));

const commentForm = document.getElementById('commentForm');
const formNote = commentForm.querySelector('.form-note');
const submitButton = commentForm.querySelector('button[type="submit"]');

commentForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const nickname = document.getElementById('nickname').value.trim();
  const message = document.getElementById('commentText').value.trim();

  if (nickname.length < 2 || message.length < 2) {
    formNote.textContent = 'Укажи ник и комментарий (минимум 2 символа).';
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = 'ОТПРАВЛЯЕМ...';
  formNote.textContent = 'Отправляем твой комментарий...';

  try {
    const response = await fetch('/api/comments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ nickname, message })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Не удалось отправить комментарий');
    }

    commentForm.reset();
    formNote.textContent = '✓ Комментарий успешно отправлен!';
    
    // Обновляем список комментариев, если он поддерживает это событие
    window.dispatchEvent(new Event('comments-updated'));

  } catch (error) {
    formNote.textContent = 'Ошибка: ' + error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'ОТПРАВИТЬ КОММЕНТАРИЙ ↗';
  }
});

const commentsHistory = document.getElementById('commentsHistory');

async function loadCommentsHistory() {
  if (!commentsHistory) return;

  commentsHistory.innerHTML = '<p>Загружаю комментарии...</p>';

  try {
    const response = await fetch('/api/comments', {
      cache: 'no-store'
    });

    if (!response.ok) throw new Error('Ошибка загрузки');

    const data = await response.json();
    const comments = Array.isArray(data.comments) ? data.comments : [];

    if (comments.length === 0) {
      commentsHistory.innerHTML = '<p>Пока комментариев нет. Будь первым!</p>';
      return;
    }

    commentsHistory.innerHTML = comments.map(comment => {
      const nickname = escapeHTML(comment.nickname || 'Аноним');
      const message = escapeHTML(comment.message || '');
      const date = new Date(comment.createdAt);

      const formattedDate = Number.isNaN(date.getTime())
        ? ''
        : date.toLocaleString('ru-RU', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          });

      return `
        <article class="opinion-card">
          <h3>${nickname}</h3>
          <p>${message}</p>
          <span class="opinion-number">${formattedDate}</span>
        </article>
      `;
    }).join('');

  } catch (error) {
    commentsHistory.innerHTML =
      '<p>Не удалось загрузить комментарии. Попробуй обновить страницу.</p>';
  }
}

loadCommentsHistory();

window.addEventListener('comments-updated', loadCommentsHistory);

