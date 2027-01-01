
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ========================================
// MAIXT — SPACE TOWER 2.0
// ========================================

const canvas = document.getElementById('towerCanvas');
const intro = document.getElementById('towerIntro');
const loading = document.getElementById('towerLoading');
const back = document.getElementById('towerBack');

if (!canvas) {
  console.error('MAIXT: towerCanvas не найден');
} else {
  initTower();
}

function initTower() {
  const body = document.body;

  const destinations = {
    videos: '#videos',
    gallery: '#gallery',
    news: '#news',
    studio: '/studio.html'
  };

  let tower = null;
  let moving = false;
  let progress = 0;
  let destination = null;
  let animationId = 0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#03040d');

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
  camera.position.set(0, 1.5, 30);
  camera.lookAt(0, 0, 0);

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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // ОСВЕЩЕНИЕ

  scene.add(new THREE.HemisphereLight('#dceaff', '#101126', 2));

  const sun = new THREE.DirectionalLight('#fff0d9', 4);
  sun.position.set(-12, 18, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  scene.add(sun);

  const blueLight = new THREE.PointLight('#397bff', 90, 90);
  blueLight.position.set(15, 5, -12);
  scene.add(blueLight);

  const purpleLight = new THREE.PointLight('#8955ff', 65, 75);
  purpleLight.position.set(-14, -5, -15);
  scene.add(purpleLight);

  const frontLight = new THREE.PointLight('#ffffff', 45, 70);
  frontLight.position.set(0, 10, 25);
  scene.add(frontLight);

  // ЗВЁЗДНОЕ ПОЛЕ

  function createStars(count, minRadius, maxRadius, size) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const radius = minRadius + Math.random() * (maxRadius - minRadius);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);

      const brightness = 0.65 + Math.random() * 0.35;
      colors[i * 3] = brightness * 0.75;
      colors[i * 3 + 1] = brightness * 0.82;
      colors[i * 3 + 2] = brightness;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
      depthWrite: false
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    return points;
  }

  const stars = createStars(5000, 45, 170, 0.16);
  const distantStars = createStars(500, 100, 230, 0.3);

  // НЕБОЛЬШАЯ КОСМИЧЕСКАЯ ТУМАННОСТЬ

  const nebulaMaterial = new THREE.MeshBasicMaterial({
    color: '#243c9b',
    transparent: true,
    opacity: 0.10,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  const nebula = new THREE.Mesh(
    new THREE.SphereGeometry(100, 32, 24),
    nebulaMaterial
  );

  nebula.scale.set(1.7, 0.8, 0.45);
  nebula.position.set(-45, 15, -100);
  scene.add(nebula);

  // ЗАГРУЗКА МОДЕЛИ

  function setLoading(message, visible = true) {
    if (!loading) return;

    const label = loading.querySelector('strong');
    if (label) label.textContent = message;

    loading.classList.toggle('active', visible);
  }

  setLoading('ЗАГРУЖАЕМ ПИЗАНСКУЮ БАШНЮ...', true);

  const loader = new GLTFLoader();

  loader.load(
    '/assets/pisa-tower.glb',

    (gltf) => {
      tower = gltf.scene;

      const bounds = new THREE.Box3().setFromObject(tower);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());

      if (!Number.isFinite(size.y) || size.y <= 0) {
        console.error('MAIXT: неверные размеры GLB');
        tower = null;
        setLoading('ОШИБКА МОДЕЛИ БАШНИ', true);
        return;
      }

      tower.position.sub(center);

      const scale = 13 / size.y;
      tower.scale.setScalar(scale);

      tower.position.y = 0;

      tower.traverse((object) => {
        if (!object.isMesh) return;

        object.castShadow = true;
        object.receiveShadow = true;

        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];

        materials.forEach((material) => {
          if (!material) return;

          if (material.isMeshStandardMaterial ||
              material.isMeshPhysicalMaterial) {
            material.envMapIntensity = 1.1;
            material.needsUpdate = true;
          }
        });
      });

      scene.add(tower);

      towerLoaded();
      console.log('MAIXT: башня загружена', size);
    },

    (event) => {
      if (event.total > 0) {
        const percent = Math.round(event.loaded / event.total * 100);
        setLoading(`ЗАГРУЗКА БАШНИ ${percent}%`);
      }
    },

    (error) => {
      console.error('MAIXT: ошибка загрузки GLB', error);
      tower = null;
      setLoading('БАШНЯ НЕ ЗАГРУЗИЛАСЬ', true);
    }
  );

  function towerLoaded() {
    setLoading('', false);
    camera.position.set(0, 1.5, 30);
    camera.lookAt(0, 0, 0);
  }

  // ПЕРЕХОДЫ

  function ease(t) {
    return t < 0.5
      ? 4 * t * t * t
      : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function travel(name) {
    if (moving) return;

    if (!destinations[name]) return;

    destination = name;

    if (name === 'studio') {
      window.location.href = '/studio.html';
      return;
    }

    intro?.classList.add('leaving');
    back?.classList.add('visible');

    if (!tower) {
      finishTravel();
      return;
    }

    moving = true;
    progress = 0;
    setLoading('ПЕРЕМЕЩЕНИЕ...', true);
    body.classList.add('tower-transitioning');
  }

  document.querySelectorAll('.tower-menu [data-floor]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      travel(button.dataset.floor);
    });
  });

  function finishTravel() {
    moving = false;
    setLoading('', false);

    const selector = destinations[destination];
    const section = document.querySelector(selector);

    if (!section) {
      console.error('MAIXT: раздел не найден:', selector);
      returnHome();
      return;
    }

    document.querySelectorAll('.tower-active').forEach((item) => {
      item.classList.remove('tower-active');
    });

    section.classList.add('tower-active');

    body.dataset.floor = destination;
    body.classList.add('tower-section-open');
    body.classList.remove('tower-transitioning');

    canvas.style.filter = 'none';
    canvas.style.transform = 'none';
    canvas.style.opacity = '0';

    destination = null;
  }

  // ВОЗВРАЩЕНИЕ

  function returnHome() {
    if (moving) return;

    body.classList.add('tower-transitioning');

    canvas.style.opacity = '1';
    canvas.style.filter = 'blur(12px)';
    canvas.style.transform = 'scale(1.12) rotate(-3deg)';

    setTimeout(() => {
      document.querySelectorAll('.tower-active').forEach((item) => {
        item.classList.remove('tower-active');
      });

      body.classList.remove('tower-section-open', 'tower-transitioning');
      body.dataset.floor = 'home';

      intro?.classList.remove('leaving');
      back?.classList.remove('visible');

      camera.position.set(0, 1.5, 30);
      camera.lookAt(0, 0, 0);

      canvas.style.filter = 'none';
      canvas.style.transform = 'none';
      canvas.style.opacity = '1';
    }, 420);
  }

  back?.addEventListener('click', returnHome);

  // АНИМАЦИЯ

  const clock = new THREE.Clock();

  function animate() {
    animationId = requestAnimationFrame(animate);

    const delta = Math.min(clock.getDelta(), 0.04);
    const elapsed = clock.elapsedTime;

    stars.rotation.y = elapsed * 0.008;
    stars.rotation.x = Math.sin(elapsed * 0.04) * 0.02;
    distantStars.rotation.y = -elapsed * 0.003;

    if (tower && !moving) {
      tower.rotation.y = Math.sin(elapsed * 0.16) * 0.09;
      tower.position.y = Math.sin(elapsed * 0.55) * 0.18;
    }

    if (moving) {
      progress = Math.min(progress + delta / 1.5, 1);

      const t = ease(progress);
      const spin = t * Math.PI * 3.5;
      const radius = THREE.MathUtils.lerp(30, 11, t);

      camera.position.set(
        Math.sin(spin) * radius,
        THREE.MathUtils.lerp(1.5, 0.5, t) + Math.sin(spin) * 0.8,
        Math.cos(spin) * radius
      );

      camera.lookAt(0, 0, 0);
      camera.rotateZ(Math.sin(t * Math.PI) * 0.45);

      const blur = Math.sin(t * Math.PI) * 7;
      const zoom = 1 + Math.sin(t * Math.PI) * 0.16;

      canvas.style.filter = `blur(${blur}px)`;
      canvas.style.transform = `scale(${zoom})`;

      if (progress >= 1) finishTravel();
    }

    renderer.render(scene, camera);
  }

  // АДАПТИВНОСТЬ

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (!width || !height) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  window.addEventListener('resize', resize);

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(animationId);
    observer.disconnect();
    renderer.dispose();
  }, { once: true });

  resize();
  animate();

  console.log('MAIXT SPACE TOWER 2.0: запущена');
}
