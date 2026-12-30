
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const canvas = document.getElementById('towerCanvas');
const intro = document.getElementById('towerIntro');
const loading = document.getElementById('towerLoading');
const back = document.getElementById('towerBack');

if (!canvas) throw new Error('Tower canvas not found');

const scene = new THREE.Scene();
scene.background = new THREE.Color('#080b20');
scene.fog = new THREE.FogExp2('#080b20', 0.025);

const camera = new THREE.PerspectiveCamera(
  65, canvas.clientWidth / canvas.clientHeight, 0.1, 150
);

camera.position.set(0, 0, 22);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
renderer.setSize(canvas.clientWidth, canvas.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

scene.add(new THREE.AmbientLight('#a5aaff', 1.8));

const blueLight = new THREE.PointLight('#368aff', 100, 45);
blueLight.position.set(5, 8, 4);
scene.add(blueLight);

const purpleLight = new THREE.PointLight('#9b55ff', 120, 45);
purpleLight.position.set(-5, -8, 4);
scene.add(purpleLight);

// Материалы
const structureMaterial = new THREE.MeshStandardMaterial({
  color: '#151b48',
  metalness: 0.85,
  roughness: 0.28
});

const blueMaterial = new THREE.MeshBasicMaterial({
  color: '#368aff'
});

const purpleMaterial = new THREE.MeshBasicMaterial({
  color: '#a16bff'
});

// Башня
const tower = new THREE.Group();
scene.add(tower);

const building = new THREE.Mesh(
  new THREE.CylinderGeometry(5, 5, 30, 48, 1, true),
  new THREE.MeshStandardMaterial({
    color: '#101735',
    metalness: .8,
    roughness: .35,
    side: THREE.DoubleSide
  })
);

tower.add(building);

// Вертикальные элементы конструкции
for (let i = 0; i < 16; i++) {
  const angle = i / 16 * Math.PI * 2;

  const pillar = new THREE.Mesh(
    new THREE.BoxGeometry(.12, 30, .12),
    blueMaterial
  );

  pillar.position.set(
    Math.cos(angle) * 5,
    0,
    Math.sin(angle) * 5
  );

  tower.add(pillar);
}

// Этажи
for (let i = -5; i <= 5; i++) {
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(5.2, 5.2, .22, 48),
    structureMaterial
  );

  floor.position.y = i * 2.7;
  tower.add(floor);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(5.25, .055, 8, 64),
    i % 2 === 0 ? blueMaterial : purpleMaterial
  );

  ring.rotation.x = Math.PI / 2;
  ring.position.y = i * 2.7;
  tower.add(ring);
}

// Светящиеся окна
for (let i = 0; i < 180; i++) {
  const angle = Math.random() * Math.PI * 2;
  const y = Math.random() * 28 - 14;

  const windowMesh = new THREE.Mesh(
    new THREE.BoxGeometry(.35, .55, .08),
    Math.random() > .5 ? blueMaterial : purpleMaterial
  );

  windowMesh.position.set(
    Math.cos(angle) * 5.04,
    y,
    Math.sin(angle) * 5.04
  );

  windowMesh.lookAt(0, y, 0);
  tower.add(windowMesh);
}

// Центральная световая колонна
const core = new THREE.Mesh(
  new THREE.CylinderGeometry(.35, .35, 30, 24),
  new THREE.MeshBasicMaterial({
    color: '#478cff',
    transparent: true,
    opacity: .5
  })
);

tower.add(core);

// Частицы
const particleGeometry = new THREE.BufferGeometry();
const particlePositions = [];

for (let i = 0; i < 700; i++) {
  particlePositions.push(
    (Math.random() - .5) * 35,
    (Math.random() - .5) * 35,
    (Math.random() - .5) * 35
  );
}

particleGeometry.setAttribute(
  'position',
  new THREE.Float32BufferAttribute(particlePositions, 3)
);

const particles = new THREE.Points(
  particleGeometry,
  new THREE.PointsMaterial({
    color: '#8b8bff',
    size: .045,
    transparent: true,
    opacity: .7
  })
);

scene.add(particles);

// Анимация камеры
let moving = false;
let progress = 0;
let startPosition = new THREE.Vector3();
let endPosition = new THREE.Vector3();
let startRotation = 0;
let endRotation = 0;
let destination = null;

const destinations = {
  videos: { selector: '#videos', y: 7 },
  gallery: { selector: '#gallery', y: 2 },
  studio: { url: '/studio.html', y: -3 },
  news: { selector: '#news', y: -8 }
};

function easeInOut(t) {
  return t < .5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function travel(name) {
  if (moving) return;

  const target = destinations[name];
  if (!target) return;

  destination = target;
  moving = true;
  progress = 0;

  startPosition.copy(camera.position);
  endPosition.set(
    4 * Math.cos(Math.PI * 2),
    target.y,
    4 * Math.sin(Math.PI * 2) + 1
  );

  startRotation = camera.rotation.y;
  endRotation = Math.PI * 2.5;

  intro.classList.add('leaving');
  loading.classList.add('active');

  setTimeout(() => {
    back.classList.add('visible');
  }, 1000);
}

document.querySelectorAll('[data-floor]').forEach(button => {
  button.addEventListener('click', () => {
    travel(button.dataset.floor);
  });
});

back.addEventListener('click', () => {
  location.hash = 'home';
  location.reload();
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), .05);

  tower.rotation.y += delta * .045;
  particles.rotation.y += delta * .012;

  if (moving) {
    progress = Math.min(progress + delta / 3.2, 1);

    const t = easeInOut(progress);

    camera.position.lerpVectors(startPosition, endPosition, t);

    camera.rotation.y =
      startRotation + (endRotation - startRotation) * t;

    camera.lookAt(
      Math.sin(t * Math.PI * 5) * 1.5,
      camera.position.y,
      0
    );

    if (progress >= 1) {
      moving = false;

      loading.classList.remove('active');

      if (destination.url) {
        window.location.href = destination.url;
      } else {
        document.querySelector(destination.selector)
          ?.scrollIntoView({ behavior: 'smooth' });
      }

      canvas.style.opacity = '0';
    }
  }

  renderer.render(scene, camera);
}

animate();

window.addEventListener('resize', () => {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height);
});
