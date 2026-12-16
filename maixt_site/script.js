const cards = window.MAIXT_CONTENT || [];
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
const fallbackVideos = cards.filter(x=>x.video);
videos.innerHTML = fallbackVideos.map((x,i)=>cardMarkup(x,i,true)).join('');

async function loadLatestVideos() {
  if (!videoStatus) return;
  try {
    const response = await fetch('/.netlify/functions/youtube-videos', { cache: 'no-store' });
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
document.getElementById('commentForm').addEventListener('submit',e=>{
  e.preventDefault();
  const nick=document.getElementById('nickname').value.trim();
  const msg=document.getElementById('commentText').value.trim();
  const subject=encodeURIComponent('Майкстомальный коммент от '+nick);
  const body=encodeURIComponent('Ник: '+nick+'\n\nКомментарий:\n'+msg);
  window.location.href='mailto:?subject='+subject+'&body='+body;
});
