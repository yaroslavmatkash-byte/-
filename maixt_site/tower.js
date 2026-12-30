
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';

// ==========================================
// MAIXT — 3D TOWER NAVIGATION
// ==========================================

const canvas = document.getElementById('towerCanvas');
const intro = document.getElementById('towerIntro');
const loading = document.getElementById('towerLoading');
const back = document.getElementById('towerBack');

if (!canvas) {
  console.error('MAIXT TOWER: canvas #towerCanvas не найден');
}

// Элементы сайта
const body = document.body;

const destinations = {
  videos: '#videos',
  gallery: '#gallery',
  news: '#news'
};

let tower = null;
let moving = false;
let progress = 0;
let destination = null;
let towerLoaded = false;

let startPosition = new THREE.Vector3();
let endPosition = new THREE.Vector3();
let startTarget = new THREE.Vector3();
let endTarget = new THREE.Vector3();

// ==========================================
// LOADING MESSAGE
// ==========================================

function setLoadingMessage(message, visible = true) {
  if (!loading) return;

  const strong = loading.querySelector('strong');

  if (strong) {
    strong.textContent = message;
  }

  loading.classList.toggle('active', visible);
}

// ==========================================
// THREE.JS SCENE
// ==========================================

const scene = new THREE.Scene();

scene.background = new THREE.Color('#080d20');
scene.fog = new THREE.Fog('#080d20', 45, 130);

const camera = new THREE.PerspectiveCamera(
  42,
  1,
  0.1,
  300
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
renderer.toneMappingExposure = 1.15;

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// ==========================================
// LIGHTING
// ==========================================

const ambientLight = new THREE.HemisphereLight(
  '#eaf3ff',
  '#62594d',
  2
);

scene.add(ambientLight);

const sunlight = new THREE.DirectionalLight(
  '#fff0d6',
  3.2
);

sunlight.position.set(-12, 20, 15);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);

scene.add(sunlight);

const fillLight = new THREE.DirectionalLight(
  '#a8c9ff',
  1.1
);

fillLight.position.set(12, 5, -12);
scene.add(fillLight);

// ==========================================
// GROUND
// ==========================================

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(80, 64),
  new THREE.MeshStandardMaterial({
    color: '#b9b1a2',
    roughness: 1
  })
);

ground.rotation.x = -Math.PI / 2;
ground.position.y = -12;
ground.receiveShadow = true;

scene.add(ground);

// ==========================================
// LOAD PISA TOWER
// ==========================================

const loader = new GLTFLoader();

setLoadingMessage('Загружаем башню...', true);

loader.load(
  '/assets/pisa-tower.glb',

  (gltf) => {
    tower = gltf.scene;

    // Находим размеры модели
    const box = new THREE.Box3().setFromObject(tower);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    if (!size.y || !Number.isFinite(size.y)) {
      console.error('MAIXT TOWER: неправильные размеры модели');
      tower = null;
      setLoadingMessage('Не удалось прочитать модель', true);
      return;
    }

    // Переносим модель к центру сцены
    tower.position.sub(center);

    // Масштабируем модель
    const scale = 12 / size.y;
    tower.scale.setScalar(scale);

    // Выравниваем основание
    tower.position.y = 0;

    // Настраиваем материалы и тени
    tower.traverse((object) => {
      if (!object.isMesh) return;

      object.castShadow = true;
      object.receiveShadow = true;

      if (object.material) {
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];

        materials.forEach((material) => {
          material.needsUpdate = true;
        });
      }
    });

    scene.add(tower);

    towerLoaded = true;

    setLoadingMessage('', false);

    camera.position.set(0, 2.5, 30);
    camera.lookAt(0, 0, 0);

    console.log('MAIXT TOWER: башня загружена', {
      height: size.y,
      width: size.x,
      depth: size.z
    });
  },

  (event) => {
    if (event.total > 0) {
      const percent = Math.round(
        (event.loaded / event.total) * 100
      );

      setLoadingMessage(`Загружаем башню... ${percent}%`);
    }
  },

  (error) => {
    console.error(
      'MAIXT TOWER: ошибка загрузки pisa-tower.glb',
      error
    );

    tower = null;
    towerLoaded = false;

    setLoadingMessage('Башня не загрузилась. Разделы всё равно доступны.', true);
  }
);

// ==========================================
// ANIMATION HELPERS
// ==========================================

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// ==========================================
// OPEN SECTION
// ==========================================

function openSection(name) {
  const selector = destinations[name];

  if (!selector) return;

  const section = document.querySelector(selector);

  if (!section) {
    console.error(
      `MAIXT TOWER: раздел ${selector} не найден`
    );
    return;
  }

  // Убираем предыдущий активный раздел
  document.querySelectorAll('.tower-active').forEach((element) => {
    element.classList.remove('tower-active');
  });

  // Открываем нужный раздел
  section.classList.add('tower-active');

  // Обновляем состояние сайта
  body.dataset.floor = name;

  body.classList.add('tower-section-open');
  body.classList.remove('tower-transitioning');

  // Скрываем 3D-сцену
  canvas.style.opacity = '0';
  canvas.style.pointerEvents = 'none';

  intro?.classList.add('leaving');

  back?.classList.add('visible');

  setLoadingMessage('', false);
}

// ==========================================
// START TRAVEL
// ==========================================

function travel(name) {
  if (moving) return;

  if (!destinations[name]) return;

  destination = name;

  // Если модель не загрузилась — открываем раздел напрямую
  if (!towerLoaded || !tower) {
    console.warn(
      'MAIXT TOWER: модель не загружена, открываем раздел без анимации'
    );

    openSection(name);
    return;
  }

  moving = true;
  progress = 0;

  startPosition.copy(camera.position);
  startTarget.set(0, 0, 0);

  // Траектория камеры
  const direction = new THREE.Vector3(
    Math.sin(0.7),
    0.15,
    Math.cos(0.7)
  ).normalize();

  endPosition.copy(direction.multiplyScalar(10));
  endPosition.y += 1.5;

  endTarget.set(0, 0, 0);

  intro?.classList.add('leaving');

  setLoadingMessage('Переходим на следующий этаж...', true);

  body.classList.add('tower-transitioning');

  back?.classList.add('visible');
}

// ==========================================
// BUTTONS
// ==========================================

document.querySelectorAll('.tower-menu [data-floor]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();

    const floor = button.dataset.floor;

    travel(floor);
  });
});

// ==========================================
// FINISH TRAVEL
// ==========================================

function finishTravel() {
  moving = false;

  if (destination) {
    openSection(destination);
  }

  destination = null;
}

// ==========================================
// RETURN HOME
// ==========================================

function returnHome() {
  moving = false;
  progress = 0;
  destination = null;

  body.classList.remove(
    'tower-section-open',
    'tower-transitioning'
  );

  body.dataset.floor = 'home';

  // Скрываем все открытые разделы
  document.querySelectorAll('.tower-active').forEach((element) => {
    element.classList.remove('tower-active');
  });

  // Возвращаем башню
  canvas.style.opacity = '1';
  canvas.style.pointerEvents = 'auto';

  intro?.classList.remove('leaving');

  setLoadingMessage('', false);

  back?.classList.remove('visible');

  // Возвращаем камеру
  camera.position.set(0, 2.5, 30);
  camera.lookAt(0, 0, 0);
}

back?.addEventListener('click', returnHome);

// ==========================================
// ANIMATION LOOP
// ==========================================

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.04);
  const elapsed = clock.elapsedTime;

  // Лёгкое движение башни
  if (tower && !moving) {
    tower.rotation.y = Math.sin(elapsed * 0.12) * 0.045;
  }

  // Перемещение камеры
  if (moving) {
    progress = Math.min(
      progress + delta / 3.5,
      1
    );

    const t = smooth(progress);

    camera.position.lerpVectors(
      startPosition,
      endPosition,
      t
    );

    const target = new THREE.Vector3().lerpVectors(
      startTarget,
      endTarget,
      t
    );

    // Небольшой облет башни
    const orbit = Math.sin(t * Math.PI) * 1.1;

    camera.position.x += orbit;

    camera.lookAt(target);

    if (progress >= 1) {
      finishTravel();
    }
  }

  renderer.render(scene, camera);
}

// ==========================================
// RESPONSIVE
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

console.log('MAIXT TOWER: система навигации запущена');
