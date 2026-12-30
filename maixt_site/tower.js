
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';

const canvas = document.getElementById('towerCanvas');
const intro = document.getElementById('towerIntro');
const loading = document.getElementById('towerLoading');
const back = document.getElementById('towerBack');

if (!canvas) throw new Error('Tower canvas not found');

const scene = new THREE.Scene();
scene.background = new THREE.Color('#10141b');
scene.fog = new THREE.Fog('#10141b', 35, 100);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
camera.position.set(0, 3, 32);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance'
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Естественное освещение
scene.add(new THREE.HemisphereLight('#eaf3ff', '#62594d', 2));

const sunlight = new THREE.DirectionalLight('#fff0d6', 3.2);
sunlight.position.set(-12, 20, 15);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
scene.add(sunlight);

const fillLight = new THREE.DirectionalLight('#a8c9ff', 1.1);
fillLight.position.set(12, 5, -12);
scene.add(fillLight);

// Земля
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

// Модель башни
let tower = null;
let towerCenter = new THREE.Vector3();
let towerHeight = 1.9;
let towerRadius = 0.5;

const loader = new GLTFLoader();

loader.load(
  '/assets/pisa-tower.glb',

  (gltf) => {
    tower = gltf.scene;

    const box = new THREE.Box3().setFromObject(tower);
    const size = box.getSize(new THREE.Vector3());

    towerCenter = box.getCenter(new THREE.Vector3());
    towerHeight = size.y;
    towerRadius = Math.max(size.x, size.z) / 2;

    // Переносим основание модели в начало координат
    tower.position.sub(towerCenter);
    tower.position.y += size.y / 2;

    // Масштаб под сцену
    const scale = 12 / size.y;
    tower.scale.setScalar(scale);

    tower.position.y = 0;

    tower.traverse((object) => {
      if (!object.isMesh) return;

      object.castShadow = true;
      object.receiveShadow = true;

      if (object.material) {
        object.material.needsUpdate = true;
      }
    });

    scene.add(tower);

    // Башня должна занимать большую часть экрана
    camera.position.set(0, 2.5, 30);
    camera.lookAt(0, 0, 0);

    console.log('Пизанская башня загружена', {
      height: size.y,
      width: size.x,
      depth: size.z
    });
  },

  (progress) => {
    if (progress.total) {
      console.log(
        'Загрузка башни:',
        Math.round(progress.loaded / progress.total * 100) + '%'
      );
    }
  },

  (error) => {
    console.error('Ошибка загрузки pisa-tower.glb:', error);
    if (loading) {
      loading.classList.add('active');
      loading.querySelector('strong').textContent =
        'Не удалось загрузить башню';
    }
  }
);

// Плавность анимации
function smooth(t) {
  return t * t * (3 - 2 * t);
}

let moving = false;
let progress = 0;
let startPosition = new THREE.Vector3();
let endPosition = new THREE.Vector3();
let startTarget = new THREE.Vector3();
let endTarget = new THREE.Vector3();
let destination = null;

const destinations = {
  videos: '#videos',
  gallery: '#gallery',
  news: '#news',
  studio: '/studio.html'
};

function travel(name) {
  if (moving || !tower) return;

  destination = destinations[name];
  if (!destination) return;

  moving = true;
  progress = 0;

  startPosition.copy(camera.position);
  startTarget.set(0, 0, 0);

  // Кинематографическое приближение
  const direction = new THREE.Vector3(
    Math.sin(0.7),
    0.15,
    Math.cos(0.7)
  ).normalize();

  endPosition.copy(direction.multiplyScalar(10));
  endPosition.y += 1.5;

  endTarget.set(0, 0, 0);

  intro?.classList.add('leaving');
  loading?.classList.add('active');
  document.body.classList.add('tower-transitioning');

  back?.classList.add('visible');
}

document.querySelectorAll('[data-floor]').forEach(button => {
  button.addEventListener('click', () => {
    travel(button.dataset.floor);
  });
});

// Завершение путешествия
function finishTravel() {
  moving = false;

  loading?.classList.remove('active');

  if (destination === '/studio.html') {
    window.location.href = destination;
    return;
  }

  const section = document.querySelector(destination);

  if (section) {
    document.querySelectorAll('.tower-active')
      .forEach(el => el.classList.remove('tower-active'));

    section.classList.add('tower-active');
    document.body.classList.add('tower-section-open');
  }

  document.body.classList.remove('tower-transitioning');
  canvas.style.opacity = '0';
  canvas.style.pointerEvents = 'none';
}

back?.addEventListener('click', () => {
  document.body.classList.remove(
    'tower-section-open',
    'tower-transitioning'
  );

  document.querySelectorAll('.tower-active')
    .forEach(el => el.classList.remove('tower-active'));

  canvas.style.opacity = '1';
  canvas.style.pointerEvents = 'auto';

  intro?.classList.remove('leaving');
  loading?.classList.remove('active');
  back.classList.remove('visible');

  camera.position.set(0, 2.5, 30);
  camera.lookAt(0, 0, 0);

  moving = false;
  destination = null;
});

// Анимация
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.04);
  const elapsed = clock.elapsedTime;

  if (tower && !moving) {
    tower.rotation.y = Math.sin(elapsed * 0.12) * 0.045;
  }

  if (moving) {
    progress = Math.min(progress + delta / 3.5, 1);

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

    // Камера немного облетает башню
    const orbit = Math.sin(t * Math.PI) * 1.1;
    camera.position.x += orbit;

    camera.lookAt(target);

    if (progress >= 1) {
      finishTravel();
    }
  }

  renderer.render(scene, camera);
}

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
