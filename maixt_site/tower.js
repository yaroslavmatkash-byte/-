import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const canvas = document.getElementById('towerCanvas');
const intro = document.getElementById('towerIntro');
const loading = document.getElementById('towerLoading');
const back = document.getElementById('towerBack');

if (!canvas) throw new Error('Tower canvas not found');

const scene = new THREE.Scene();
scene.background = new THREE.Color('#080b20');
scene.fog = new THREE.FogExp2('#080b20', 0.012);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
camera.position.set(0, 3, 32);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance'
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

scene.add(new THREE.HemisphereLight('#b9c9ff', '#17102e', 2.2));

const ambient = new THREE.AmbientLight('#aabaff', 0.8);
scene.add(ambient);

const blueLight = new THREE.PointLight('#368aff', 180, 65);
blueLight.position.set(10, 12, 12);
scene.add(blueLight);

const purpleLight = new THREE.PointLight('#a34dff', 220, 65);
purpleLight.position.set(-12, -5, 8);
scene.add(purpleLight);

const whiteLight = new THREE.DirectionalLight('#ffffff', 2.5);
whiteLight.position.set(-8, 15, 10);
scene.add(whiteLight);

// Материалы башни
const stone = new THREE.MeshStandardMaterial({
  color: '#d9d4c8',
  roughness: 0.78,
  metalness: 0.04
});

const stoneDark = new THREE.MeshStandardMaterial({
  color: '#8e91a8',
  roughness: 0.75
});

const windowMaterial = new THREE.MeshStandardMaterial({
  color: '#70baff',
  emissive: '#287dff',
  emissiveIntensity: 2.2,
  roughness: 0.3
});

const trimMaterial = new THREE.MeshStandardMaterial({
  color: '#f0e9dc',
  roughness: 0.5
});

// Вся башня находится в одной группе,
// поэтому наклоняется как единая архитектура.
const tower = new THREE.Group();
tower.rotation.z = -0.105;
tower.position.y = -10.5;
scene.add(tower);

const towerHeight = 21;
const segments = 8;
const bottomRadius = 4.6;
const topRadius = 2.65;

// Основной корпус из сужающихся ярусов
for (let i = 0; i < segments; i++) {
  const y = i * (towerHeight / segments);
  const height = towerHeight / segments + 0.08;

  const r1 = bottomRadius -
    (bottomRadius - topRadius) * (i / segments);

  const r2 = bottomRadius -
    (bottomRadius - topRadius) * ((i + 1) / segments);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(r2, r1, height, 64, 1, false),
    stone
  );

  body.position.y = y + height / 2;
  tower.add(body);

  // Декоративные горизонтальные карнизы
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(r1 + 0.06, 0.13, 8, 64),
    trimMaterial
  );

  ring.rotation.x = Math.PI / 2;
  ring.position.y = y + 0.12;
  tower.add(ring);

  // Арочные этажные колонны
  const count = 18;
  const radius = r1 + 0.12;

  for (let j = 0; j < count; j++) {
    const angle = (j / count) * Math.PI * 2;

    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.12, height * 0.72, 10),
      stoneDark
    );

    column.position.set(
      Math.cos(angle) * radius,
      y + height / 2,
      Math.sin(angle) * radius
    );

    tower.add(column);

    // Светящиеся окна между колоннами
    if (j % 2 === 0) {
      const windowMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, height * 0.35, 0.08),
        windowMaterial
      );

      windowMesh.position.set(
        Math.cos(angle + Math.PI / count) * (radius + 0.015),
        y + height * 0.52,
        Math.sin(angle + Math.PI / count) * (radius + 0.015)
      );

      windowMesh.lookAt(0, windowMesh.position.y, 0);
      tower.add(windowMesh);
    }
  }
}

// Верхняя смотровая часть
const top = new THREE.Mesh(
  new THREE.CylinderGeometry(2.15, 2.65, 1.4, 48),
  stone
);
top.position.y = towerHeight + 0.65;
tower.add(top);

const roof = new THREE.Mesh(
  new THREE.ConeGeometry(2.2, 1.1, 48),
  stoneDark
);
roof.position.y = towerHeight + 1.9;
tower.add(roof);

// Основание
const base = new THREE.Mesh(
  new THREE.CylinderGeometry(5.2, 5.5, 0.8, 64),
  stoneDark
);
base.position.y = 0;
tower.add(base);

// Платформа под башней
const platform = new THREE.Mesh(
  new THREE.CylinderGeometry(12, 13, 0.5, 80),
  new THREE.MeshStandardMaterial({
    color: '#101a3c',
    metalness: 0.45,
    roughness: 0.35
  })
);
platform.position.y = -0.55;
tower.add(platform);

// Частицы вокруг башни
const particleCount = 650;
const positions = new Float32Array(particleCount * 3);

for (let i = 0; i < particleCount; i++) {
  const radius = 12 + Math.random() * 22;
  const angle = Math.random() * Math.PI * 2;

  positions[i * 3] = Math.cos(angle) * radius;
  positions[i * 3 + 1] = Math.random() * 35 - 12;
  positions[i * 3 + 2] = Math.sin(angle) * radius;
}

const particleGeometry = new THREE.BufferGeometry();
particleGeometry.setAttribute(
  'position',
  new THREE.BufferAttribute(positions, 3)
);

const particles = new THREE.Points(
  particleGeometry,
  new THREE.PointsMaterial({
    color: '#8c9dff',
    size: 0.075,
    transparent: true,
    opacity: 0.75
  })
);

scene.add(particles);

// Состояние камеры
let moving = false;
let progress = 0;
let destination = null;
let startPosition = new THREE.Vector3();
let endPosition = new THREE.Vector3();
let startTarget = new THREE.Vector3();
let endTarget = new THREE.Vector3();
let lastTime = 0;

const destinations = {
  videos: {
    selector: '#videos',
    position: new THREE.Vector3(12, 7, 17),
    target: new THREE.Vector3(0, 7, 0)
  },

  gallery: {
    selector: '#gallery',
    position: new THREE.Vector3(-15, 3, 13),
    target: new THREE.Vector3(0, 4, 0)
  },

  news: {
    selector: '#news',
    position: new THREE.Vector3(14, -5, 15),
    target: new THREE.Vector3(0, -4, 0)
  },

  studio: {
    url: '/studio.html',
    position: new THREE.Vector3(-13, 10, 15),
    target: new THREE.Vector3(0, 10, 0)
  }
};

function smoothStep(value) {
  return value * value * (3 - 2 * value);
}

function travel(name) {
  if (moving || !destinations[name]) return;

  destination = destinations[name];
  moving = true;
  progress = 0;

  startPosition.copy(camera.position);
  endPosition.copy(destination.position);

  startTarget.set(0, 4, 0);
  endTarget.copy(destination.target);

  intro?.classList.add('leaving');
  loading?.classList.add('active');
  back?.classList.remove('visible');

  document.body.classList.add('tower-travelling');
}

function returnHome() {
  if (moving) return;

  moving = true;
  progress = 0;
  destination = null;

  startPosition.copy(camera.position);
  endPosition.set(0, 3, 32);

  startTarget.set(0, 4, 0);
  endTarget.set(0, 4, 0);

  document.body.dataset.floor = 'home';
  document.body.classList.add('tower-travelling');

  back?.classList.remove('visible');
  loading?.classList.remove('active');
}

document.querySelectorAll('[data-floor]').forEach(button => {
  button.addEventListener('click', () => {
    travel(button.dataset.floor);
  });
});

back?.addEventListener('click', returnHome);

// Размеры
function resize() {
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height, false);
}

window.addEventListener('resize', resize);
resize();
document.querySelectorAll('#nav a').forEach(link => {
  const href = link.getAttribute('href');

  const floors = {
    '#gallery': 'gallery',
    '#videos': 'videos',
    '#news': 'news'
  };

  if (floors[href]) {
    link.addEventListener('click', event => {
      event.preventDefault();
      travel(floors[href]);
    });
  }

  if (href === '#home') {
    link.addEventListener('click', event => {
      event.preventDefault();
      returnHome();
    });
  }
});
// Анимация
function animate(time = 0) {
  requestAnimationFrame(animate);

  const delta = Math.min((time - lastTime) / 1000 || 0, 0.05);
  lastTime = time;

  tower.rotation.y += delta * 0.035;
  particles.rotation.y += delta * 0.009;

  if (moving) {
    progress = Math.min(progress + delta / 3.4, 1);

    const eased = smoothStep(progress);

    camera.position.lerpVectors(
      startPosition,
      endPosition,
      eased
    );

    const target = new THREE.Vector3().lerpVectors(
      startTarget,
      endTarget,
      eased
    );

    camera.lookAt(target);

    // Небольшой кинематографический наклон во время облёта
    camera.rotation.z = Math.sin(progress * Math.PI) * 0.055;

    if (progress >= 1) {
      moving = false;
      camera.rotation.z = 0;

      loading?.classList.remove('active');
      document.body.classList.remove('tower-travelling');

      if (destination?.url) {
        window.location.href = destination.url;
        return;
      }

      if (destination?.selector) {
        document.body.dataset.floor =
          destination.selector.replace('#', '');

        back?.classList.add('visible');
      } else {
        intro?.classList.remove('leaving');
        document.body.dataset.floor = 'home';
      }
    }
  } else {
    camera.lookAt(0, 4, 0);
  }

  renderer.render(scene, camera);
}

document.body.dataset.floor = 'home';
animate();
