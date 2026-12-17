
const photos = [
  { src: "assets/аватарка кринж.png", caption: "Аватарка кринж" },
  { src: "assets/Аватарка Ютуб.png", caption: "Аватарка YouTube" },
  { src: "assets/в этом видео ПНГ.png", caption: "В этом видео" },
  { src: "assets/возможно буду как логотип канала испоользовать.png", caption: "Логотип" },
  { src: "assets/Глянцевая красная стрелка вправо.png", caption: "Фирменная стрелка" },
  { src: "assets/контробанд полис превью на будующее.png", caption: "Contraband Police" },
  { src: "assets/контробанд полис.png", caption: "Contraband Police" },
  { src: "assets/КРИНЖ канал майкста пнг.png", caption: "Кринж канала" },
  { src: "assets/Кубический мир Minecraft #1.png", caption: "Кубический мир" },
  { src: "assets/лама хоррор.png", caption: "Лама хоррор" },
  { src: "assets/майкст шок голова.png", caption: "Шок Майкста" },
  { src: "assets/микки маус хоррор.png", caption: "Микки Маус хоррор" },
  { src: "assets/Мод на прохождения через стены майнкрафт.png", caption: "Мод Minecraft" },
  { src: "assets/Превью 2 часть куба.png", caption: "Вторая часть куба" },
  { src: "assets/превью по шутеру соседа.png", caption: "Шутер соседа" },
  { src: "assets/Прорыв сквозь кирпичную стену (1).png", caption: "Прорыв сквозь стену" },
  { src: "assets/Пять ночей_ концерт Фредди.png", caption: "Пять ночей с Фредди" },
  { src: "assets/Роблокс превью.png", caption: "Roblox" },
  { src: "assets/Русская озвучка_ Пять ночей с Фредди.png", caption: "Русская озвучка FNAF" },
  { src: "assets/Русская озвучка_ Фредди и Фокси.png", caption: "Фредди и Фокси" },
  { src: "assets/Сейчас продолжим.png", caption: "Сейчас продолжим" },
  { src: "assets/скин сзади.png", caption: "Скин сзади" },
  { src: "assets/Скин спереди.png", caption: "Скин спереди" },
  { src: "assets/скин.png", caption: "Мой скин" },
  { src: "assets/стрим куб.png", caption: "Стрим куб" },
  { src: "assets/стрим табс.png", caption: "Стрим TABS" },
  { src: "assets/Ужас в аквапарке роблокс.png", caption: "Ужас в аквапарке" },
  { src: "assets/фон на рабочий стол мой.png", caption: "Мои обои" },
  { src: "assets/хоррор превью по падаркам.png", caption: "Хоррор" },
  { src: "assets/Хоррор про деда мороза.png", caption: "Дед Мороз" },
  { src: "assets/ШОК у майкста.png", caption: "ШОК у Майкста" },
  { src: "assets/Шокированный герой Minecraft в голубых кроссовках.png", caption: "Шокированный герой" }
];

const grid = document.getElementById('photoGrid');
const lightbox = document.getElementById('photoLightbox');

function escapePhotoText(text = '') {
  return String(text).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[ch]);
}

function renderPhotos() {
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
  document.getElementById('photoCaption').textContent = photo.caption;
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
