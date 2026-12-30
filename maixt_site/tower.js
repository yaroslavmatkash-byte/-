
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ==========================================
// MAIXT — SPACE TOWER EXPERIENCE
// ==========================================

const canvas = document.getElementById('towerCanvas');
const intro = document.getElementById('towerIntro');
const loading = document.getElementById('towerLoading');
const back = document.getElementById('towerBack');

if (!canvas) {
  throw new Error('MAIXT: towerCanvas не найден');
}

const body = document.body;

// ==========================================
// НАВИГАЦИЯ
// ==========================================

const destinations = {
  videos: '#videos',
  gallery: '#gallery',
  news: '#news',
  studio: '/studio.html'
};

let tower = null;
let towerLoaded = false;
let moving = false;
let progress = 0;
let destination = null;

let startPosition = new THREE.Vector3();
let endPosition = new THREE.Vector3();

// ==========================================
// THREE.JS
// ==========================================

const scene = new THREE.Scene();

scene.background = new THREE.Color('#02030b');

// Космическая атмосфера
scene.fog = new THREE.FogExp2('#02030b', 0.003);

const camera = new THREE.PerspectiveCamera(
  45,
  1,
  0.1,
  500
);

camera.position.set(0, 2.5, 30);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance'
});

renderer.setPixelRatio(
  Math.min(window.devicePixelRatio || 1, 1.5)
);

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

// ПОЛНОСТЬЮ ОТКЛЮЧАЕМ ТЕНИ
renderer.shadowMap.enabled = false;

// ==========================================
// КОСМИЧЕСКОЕ ОСВЕЩЕНИЕ
// ==========================================

scene.add(
  new THREE.AmbientLight('#a9baff', 1.8)
);

const blueLight = new THREE.DirectionalLight(
  '#719cff',
  3
);

blueLight.position.set(-10, 15, 12);
scene.add(blueLight);

const purpleLight = new THREE.PointLight(
  '#784aff',
  35,
  70
);

purpleLight.position.set(10, 2, -10);
scene.add(purpleLight);

const whiteLight = new THREE.PointLight(
  '#ffffff',
  18,
  60
);

whiteLight.position.set(0, 12, 15);
scene.add(whiteLight);

// ==========================================
// ЗВЁЗДНОЕ ПОЛЕ
// ==========================================

function createStars() {
  const count = 4500;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const radius = 45 + Math.random() * 130;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);

    positions[i * 3] =
      radius * Math.sin(phi) * Math.cos(theta);

    positions[i * 3 + 1] =
      radius * Math.sin(phi) * Math.sin(theta);

    positions[i * 3 + 2] =
      radius * Math.cos(phi);

    const brightness = 0.55 + Math.random() * 0.45;

    colors[i * 3] = brightness * 0.75;
    colors[i * 3 + 1] = brightness * 0.82;
    colors[i * 3 + 2] = brightness;
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3)
  );

  geometry.setAttribute(
    'color',
    new THREE.BufferAttribute(colors, 3)
  );

  const material = new THREE.PointsMaterial({
    size: 0.18,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    sizeAttenuation: true,
    depthWrite: false
  });

  const stars = new THREE.Points(geometry, material);

  scene.add(stars);

  return stars;
}

const stars = createStars();

// Дополнительные крупные звёзды
function createDistantStars() {
  const count = 350;
  const positions = [];

  for (let i = 0; i < count; i++) {
    const radius = 65 + Math.random() * 100;

    positions.push(
      (Math.random() - 0.5) * radius * 2,
      (Math.random() - 0.5) * radius * 2,
      (Math.random() - 0.5) * radius * 2
    );
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  const material = new THREE.PointsMaterial({
    color: '#ffffff',
    size: 0.32,
    transparent: true,
    opacity: 0.75,
    sizeAttenuation: true
  });

  const points = new THREE.Points(geometry, material);

  scene.add(points);

  return points;
}

const distantStars = createDistantStars();

// ==========================================
// ЗАГРУЗКА БАШНИ
// ==========================================

const loader = new GLTFLoader();

function setLoading(message, visible = true) {
  if (!loading) return;

  const label = loading.querySelector('strong');

  if (label) {
    label.textContent = message;
  }

  loading.classList.toggle('active', visible);
}

setLoading('ЗАГРУЖАЕМ КОСМИЧЕСКУЮ БАШНЮ...', true);

loader.load(
  '/assets/pisa-tower.glb',

  (gltf) => {
    tower = gltf.scene;

    const box = new THREE.Box3().setFromObject(tower);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    if (!size.y || !Number.isFinite(size.y)) {
      console.error('MAIXT: неправильные размеры модели');
      tower = null;
      setLoading('ОШИБКА МОДЕЛИ', true);
      return;
    }

    // Центрируем модель
    tower.position.sub(center);

    // Масштабируем
    const scale = 12 / size.y;
    tower.scale.setScalar(scale);

    // Устанавливаем в центр космоса
    tower.position.y = 0;

    // Никаких теней на модели
    tower.traverse((object) => {
      if (!object.isMesh) return;

      object.castShadow = false;
      object.receiveShadow = false;

      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];

      materials.forEach((material) => {
        material.needsUpdate = true;
      });
    });

    scene.add(tower);

    towerLoaded = true;

    setLoading('', false);

    camera.position.set(0, 2.5, 30);
    camera.lookAt(0, 0, 0);

    console.log('MAIXT: космическая башня загружена', size);
  },

  (event) => {
    if (event.total > 0) {
      const percent = Math.round(
        event.loaded / event.total * 100
      );

      setLoading(`ЗАГРУЗКА ${percent}%`);
    }
  },

  (error) => {
    console.error('MAIXT: ошибка загрузки модели', error);

    tower = null;
    towerLoaded = false;

    setLoading('МОДЕЛЬ НЕ ЗАГРУЗИЛАСЬ', true);
  }
);

// ==========================================
// ПЕРЕХОДЫ
// ==========================================

function easeInOut(t) {
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function travel(name) {
  if (moving) return;

  const target = destinations[name];

  if (!target) return;

  destination = name;

  // Если модели нет — всё равно открываем раздел
  if (!towerLoaded || !tower) {
    finishTravel();
    return;
  }

  moving = true;
  progress = 0;

  startPosition.copy(camera.position);

  // Камера резко приближается к башне
  endPosition.set(0, 0.5, 9);

  intro?.classList.add('leaving');

  body.classList.add('tower-transitioning');

  back?.classList.add('visible');

  setLoading('ПЕРЕХОД НА СЛЕДУЮЩИЙ ЭТАЖ...', true);
}

// ==========================================
// КНОПКИ ЭТАЖЕЙ
// ==========================================

document.querySelectorAll('.tower-menu [data-floor]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();

    travel(button.dataset.floor);
  });
});

// ==========================================
// ЗАВЕРШЕНИЕ ПЕРЕХОДА
// ==========================================

function finishTravel() {
  moving = false;

  setLoading('', false);

  if (destination === 'studio') {
    window.location.href = '/studio.html';
    return;
  }

  const selector = destinations[destination];
  const section = selector
    ? document.querySelector(selector)
    : null;

  if (section) {
    document.querySelectorAll('.tower-active').forEach((element) => {
      element.classList.remove('tower-active');
    });

    section.classList.add('tower-active');

    body.dataset.floor = destination;

    body.classList.add('tower-section-open');

    canvas.style.opacity = '0';
    canvas.style.pointerEvents = 'none';

    back?.classList.add('visible');
  } else {
    console.error('MAIXT: раздел не найден', selector);
    returnHome();
  }

  body.classList.remove('tower-transitioning');

  canvas.style.filter = 'none';
  canvas.style.transform = 'none';

  camera.rotation.set(0, 0, 0);
  camera.position.set(0, 2.5, 30);
  camera.lookAt(0, 0, 0);

  destination = null;
}

// ==========================================
// ВОЗВРАЩЕНИЕ НА ГЛАВНУЮ
// ==========================================

function returnHome() {
  if (moving) return;

  const activeSection = document.querySelector('.tower-active');

  if (!activeSection) {
    body.dataset.floor = 'home';
    back?.classList.remove('visible');
    return;
  }

  // Короткий эффект вращения при возвращении
  body.classList.add('tower-transitioning');

  canvas.style.opacity = '1';
  canvas.style.pointerEvents = 'auto';

  canvas.style.filter = 'blur(10px)';
  canvas.style.transform = 'scale(1.08)';

  setTimeout(() => {
    document.querySelectorAll('.tower-active').forEach((element) => {
      element.classList.remove('tower-active');
    });

    body.classList.remove(
      'tower-section-open',
      'tower-transitioning'
    );

    body.dataset.floor = 'home';

    intro?.classList.remove('leaving');

    back?.classList.remove('visible');

    camera.position.set(0, 2.5, 30);
    camera.rotation.set(0, 0, 0);
    camera.lookAt(0, 0, 0);

    canvas.style.filter = 'none';
    canvas.style.transform = 'none';

  }, 420);
}

back?.addEventListener('click', returnHome);

// ==========================================
// АНИМАЦИЯ
// ==========================================

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.04);
  const elapsed = clock.elapsedTime;

  // Медленно вращаем звёздное поле
  stars.rotation.y = elapsed * 0.008;
  stars.rotation.x = Math.sin(elapsed * 0.04) * 0.025;

  distantStars.rotation.y = -elapsed * 0.004;

  // Башня свободно парит в космосе
  if (tower && !moving) {
    tower.rotation.y = Math.sin(elapsed * 0.15) * 0.08;

    tower.position.y =
      Math.sin(elapsed * 0.65) * 0.28;
  }

  // ========================================
  // КРУТЯЩИЙСЯ ПЕРЕХОД С MOTION BLUR
  // ========================================

  if (moving) {
    progress = Math.min(
      progress + delta / 1.35,
      1
    );

    const t = easeInOut(progress);

    // Приближение камеры
    camera.position.lerpVectors(
      startPosition,
      endPosition,
      t
    );

    // Вращение вокруг башни
    const rotation = t * Math.PI * 4.5;

    const orbitRadius = THREE.MathUtils.lerp(
      30,
      9,
      t
    );

    camera.position.x =
      Math.sin(rotation) * orbitRadius;

    camera.position.z =
      Math.cos(rotation) * orbitRadius;

    camera.position.y =
      THREE.MathUtils.lerp(
        2.5,
        0.5,
        t
      ) + Math.sin(rotation * 0.5) * 1.4;

    camera.lookAt(0, 0, 0);

    // Вращение самого изображения
    camera.rotateZ(
      Math.sin(t * Math.PI) * 0.65
    );

    // Размытие движения
    const blur = Math.sin(t * Math.PI) * 9;

    canvas.style.filter = `blur(${blur}px)`;

    // Лёгкое увеличение изображения
    const zoom = 1 + Math.sin(t * Math.PI) * 0.12;

    canvas.style.transform = `scale(${zoom})`;

    // Вспышка в середине перехода
    if (progress >= 1) {
      finishTravel();
    }
  }

  renderer.render(scene, camera);
}

// ==========================================
// RESIZE
// ==========================================

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  if (!width || !height) return;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height, false);
}

window.addEventListener('resize', resize);

resize();
animate();

console.log('MAIXT SPACE TOWER: система запущена');
