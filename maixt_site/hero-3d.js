
import * as THREE from 'three';

const container = document.getElementById('hero3D');
const canvas = document.getElementById('hero3DCanvas');

if (container && canvas) initHero3D();

function initHero3D() {
  let renderer;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
  } catch (error) {
    console.warn('MAIXT 3D:', error);
    return;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  scene.add(new THREE.AmbientLight(0x899cff, 1.5));

  const blueLight = new THREE.PointLight(0x358aff, 100, 18);
  blueLight.position.set(-4, 3, 5);
  scene.add(blueLight);

  const purpleLight = new THREE.PointLight(0xa34bff, 120, 18);
  purpleLight.position.set(4, -2, 4);
  scene.add(purpleLight);

  const whiteLight = new THREE.DirectionalLight(0xffffff, 3);
  whiteLight.position.set(2, 5, 7);
  scene.add(whiteLight);

  const object = new THREE.Group();
  scene.add(object);

  // МЕТАЛЛИЧЕСКАЯ БУКВА М

  const shape = new THREE.Shape();

  shape.moveTo(-2, -2.15);
  shape.lineTo(-2, 2.15);
  shape.lineTo(-1.2, 2.15);
  shape.lineTo(0, 0.15);
  shape.lineTo(1.2, 2.15);
  shape.lineTo(2, 2.15);
  shape.lineTo(2, -2.15);
  shape.lineTo(1.12, -2.15);
  shape.lineTo(1.12, 0.55);
  shape.lineTo(0, -1.05);
  shape.lineTo(-1.12, 0.55);
  shape.lineTo(-1.12, -2.15);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.75,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: 0.13,
    bevelThickness: 0.13
  });

  geometry.center();

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x397dff,
    metalness: 0.72,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.12
  });

  const letter = new THREE.Mesh(geometry, material);
  object.add(letter);

  // ГОЛУБАЯ ОБВИВАЮЩАЯ ЛЕНТА

  const ribbonPoints = [];

  const turns = 2.15;
  const count = 220;

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const angle = t * Math.PI * 2 * turns;

    ribbonPoints.push(new THREE.Vector3(
      Math.cos(angle) * 2.55,
      (t - 0.5) * 5.3,
      Math.sin(angle) * 1.35
    ));
  }

  const ribbonCurve = new THREE.CatmullRomCurve3(ribbonPoints);

  const ribbonGeometry = new THREE.TubeGeometry(
    ribbonCurve,
    320,
    0.065,
    10,
    false
  );

  const ribbonMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x65caff,
    metalness: 0.85,
    roughness: 0.16,
    clearcoat: 1,
    emissive: 0x123bff,
    emissiveIntensity: 0.45
  });

  const ribbon = new THREE.Mesh(
    ribbonGeometry,
    ribbonMaterial
  );

  object.add(ribbon);

  // ФИОЛЕТОВАЯ ДЕКОРАТИВНАЯ ЛИНИЯ

  const secondPoints = [];

  for (let i = 0; i <= 220; i++) {
    const t = i / 220;
    const angle = t * Math.PI * 2 * turns + 0.45;

    secondPoints.push(new THREE.Vector3(
      Math.cos(angle) * 2.58,
      (t - 0.5) * 5.3,
      Math.sin(angle) * 1.38
    ));
  }

  const secondCurve = new THREE.CatmullRomCurve3(secondPoints);

  const secondGeometry = new THREE.TubeGeometry(
    secondCurve,
    320,
    0.018,
    6,
    false
  );

  const secondRibbon = new THREE.Mesh(
    secondGeometry,
    new THREE.MeshBasicMaterial({
      color: 0xb48aff
    })
  );

  object.add(secondRibbon);

  object.rotation.x = -0.08;
  object.rotation.y = -0.25;

  // УПРАВЛЕНИЕ МЫШЬЮ

  const reducedMotion = matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  let pointerX = 0;
  let pointerY = 0;
  let currentX = 0;
  let currentY = 0;

  if (!reducedMotion) {
    container.addEventListener('pointermove', event => {
      const rect = container.getBoundingClientRect();

      pointerX =
        ((event.clientX - rect.left) / rect.width - 0.5) * 0.5;

      pointerY =
        ((event.clientY - rect.top) / rect.height - 0.5) * 0.35;
    });

    container.addEventListener('pointerleave', () => {
      pointerX = 0;
      pointerY = 0;
    });
  }

  // АДАПТАЦИЯ РАЗМЕРА

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;

    if (!width || !height) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);

  // АНИМАЦИЯ

  let animationId;
  let lastTime = 0;

  function animate(time) {
    animationId = requestAnimationFrame(animate);

    const delta = Math.min(
      (time - lastTime) / 1000,
      0.05
    );

    lastTime = time;

    if (!reducedMotion) {
      currentX += (pointerY - currentX) * 2.5 * delta;
      currentY += (pointerX - currentY) * 2.5 * delta;

      object.rotation.x = -0.08 + currentX;

      const targetY = -0.25 + currentY;

      object.rotation.y +=
        (targetY + time * 0.00016 - object.rotation.y) *
        Math.min(delta * 2.5, 1);

      letter.rotation.z = Math.sin(time * 0.0005) * 0.025;
    }

    renderer.render(scene, camera);
  }

  container.classList.add('hero-3d-ready');

  resize();
  animate(0);

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(animationId);
    observer.disconnect();

    geometry.dispose();
    ribbonGeometry.dispose();
    secondGeometry.dispose();

    material.dispose();
    ribbonMaterial.dispose();
    secondRibbon.material.dispose();

    renderer.dispose();
  }, { once: true });
}
