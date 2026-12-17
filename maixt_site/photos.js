
const photos = [
  // Добавляй сюда новые фотографии
  // { src: "photos/photo1.jpg", caption: "Первое фото" },
];

const grid = document.getElementById('photoGrid');
const lightbox = document.getElementById('photoLightbox');

function escapePhotoText(text = '') {
  return String(text).replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

function renderPhotos() {
  if (!photos.length) {
    grid.innerHTML = '<p class="muted">Фотографии скоро появятся!</p>';
    return;
  }

  grid.innerHTML = photos.map((photo, index) => `
    <button class="photo-item" data-index="${index}">
      <img src="${escapePhotoText(photo.src)}"
           alt="${escapePhotoText(photo.caption)}"
           loading="lazy">
    </button>
  `).join('');
}

grid.addEventListener('click', event => {
  const item = event.target.closest('.photo-item');
  if (!item) return;

  const photo = photos[Number(item.dataset.index)];
  document.getElementById('largePhoto').src = photo.src;
  document.getElementById('photoCaption').textContent =
    photo.caption || '';

  lightbox.classList.add('open');
});

function closePhoto() {
  lightbox.classList.remove('open');
}

document.getElementById('closePhoto').addEventListener('click', closePhoto);

lightbox.addEventListener('click', event => {
  if (event.target === lightbox) closePhoto();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closePhoto();
});

renderPhotos();
