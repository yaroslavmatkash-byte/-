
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

const photos = [
  { src: "photos/аватарка кринж.png", caption: "Аватарка кринж" },
  { src: "photos/Аватарка Ютуб.png", caption: "Аватарка YouTube" },
  { src: "photos/в этом видео ПНГ.png", caption: "В этом видео" },
  { src: "photos/возможно буду как логотип канала испоользовать.png", caption: "Вариант логотипа" },
  { src: "photos/Глянцевая красная стрелка вправо.png", caption: "Фирменная стрелка" },
  { src: "photos/контробанд полис превью на будующее.png", caption: "Contraband Police" },
  { src: "photos/контробанд полис.png", caption: "Contraband Police" },
  { src: "photos/КРИНЖ канал майкста пнг.png", caption: "Кринж канала" },
  { src: "photos/Кубический мир Minecraft #1.png", caption: "Кубический мир" },
  { src: "photos/лама хоррор.png", caption: "Лама хоррор" },
  { src: "photos/майкст шок голова.png", caption: "Шок Майкста" },
  { src: "photos/микки маус хоррор.png", caption: "Микки Маус хоррор" },
  { src: "photos/Мод на прохождения через стены майнкрафт.png", caption: "Мод Minecraft" },
  { src: "photos/Превью 2 часть куба.png", caption: "Вторая часть куба" },
  { src: "photos/превью по шутеру соседа.png", caption: "Шутер соседа" },
  { src: "photos/Прорыв сквозь кирпичную стену (1).png", caption: "Прорыв сквозь стену" },
  { src: "photos/Пять ночей_ концерт Фредди.png", caption: "Пять ночей с Фредди" },
  { src: "photos/Роблокс превью.png", caption: "Roblox" },
  { src: "photos/Русская озвучка_ Пять ночей с Фредди.png", caption: "Русская озвучка FNAF" },
  { src: "photos/Русская озвучка_ Фредди и Фокси.png", caption: "Фредди и Фокси" },
  { src: "photos/Сейчас продолжим.png", caption: "Сейчас продолжим" },
  { src: "photos/скин сзади.png", caption: "Скин сзади" },
  { src: "photos/Скин спереди.png", caption: "Скин спереди" },
  { src: "photos/скин.png", caption: "Мой скин" },
  { src: "photos/стрим куб.png", caption: "Стрим куб" },
  { src: "photos/стрим табс.png", caption: "Стрим TABS" },
  { src: "photos/Ужас в аквапарке роблокс.png", caption: "Ужас в аквапарке" },
  { src: "photos/фон на рабочий стол мой.png", caption: "Обои рабочего стола" },
  { src: "photos/хоррор превью по падаркам.png", caption: "Хоррор" },
  { src: "photos/Хоррор про деда мороза.png", caption: "Хоррор про Деда Мороза" },
  { src: "photos/ШОК у майкста.png", caption: "ШОК у Майкста" },
  { src: "photos/Шокированный герой Minecraft в голубых кроссовках.png", caption: "Шокированный герой" }
];

