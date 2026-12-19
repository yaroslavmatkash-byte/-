// Показываем только файлы, которые реально есть в assets этого архива.
const photos = [
  {
    "src": "assets/аватарка кринж.png",
    "caption": "Аватарка канала"
  },
  {
    "src": "assets/preview-1.webp",
    "caption": "Превью 1"
  },
  {
    "src": "assets/preview-2.webp",
    "caption": "Превью 2"
  },
  {
    "src": "assets/preview-3.webp",
    "caption": "Превью 3"
  },
  {
    "src": "assets/preview-4.webp",
    "caption": "Превью 4"
  },
  {
    "src": "assets/preview-5.webp",
    "caption": "Превью 5"
  },
  {
    "src": "assets/preview-6.webp",
    "caption": "Превью 6"
  },
  {
    "src": "assets/preview-7.webp",
    "caption": "Превью 7"
  }
];
const grid = document.getElementById('photoGrid');
const lightbox = document.getElementById('photoLightbox');

function closePhoto() {
  if (!lightbox) return;
  lightbox.classList.remove('open');
  lightbox.setAttribute('aria-hidden', 'true');
}
function renderPhotos() {
  if (!grid) return;
  grid.innerHTML = photos.map((photo, index) => `
    <button class="photo-item" type="button" data-index="${index}" aria-label="Открыть: ${photo.caption}">
      <img src="${photo.src}" alt="${photo.caption}" loading="lazy">
    </button>`).join('');
}
grid?.addEventListener('click', event => {
  const item = event.target.closest('.photo-item');
  if (!item) return;
  const photo = photos[Number(item.dataset.index)];
  if (!photo || !lightbox) return;
  const image = document.getElementById('largePhoto');
  const caption = document.getElementById('photoCaption');
  if (image) { image.src = photo.src; image.alt = photo.caption; }
  if (caption) caption.textContent = photo.caption;
  lightbox.classList.add('open');
  lightbox.setAttribute('aria-hidden', 'false');
});
document.getElementById('closePhoto')?.addEventListener('click', closePhoto);
lightbox?.addEventListener('click', event => { if (event.target === lightbox) closePhoto(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closePhoto(); });
renderPhotos();
