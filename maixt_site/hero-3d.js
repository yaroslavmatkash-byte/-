
import * as THREE from 'three';

// ==========================================
// МАЙКСТ — 3D HERO
// METALLIC M + RED FABRIC
// ==========================================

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

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  // ОСВЕЩЕНИЕ

  scene.add(new THREE.AmbientLight(0x9aafff, 1.5));

  const blueLight = new THREE.PointLight(0x176aff, 100, 20);
  blueLight.position.set(-4, 3, 5);
  scene.add(blueLight);

  const purpleLight = new THREE.PointLight(0x9b38ff, 100, 20);
  purpleLight.position.set(4, -2, 4);
  scene.add(purpleLight);

  const redLight = new THREE.PointLight(0xff1748, 65, 12);
  redLight.position.set(0, 4, 3);
  scene.add(redLight);

  const whiteLight = new THREE.DirectionalLight(0xffffff, 3);
  whiteLight.position.set(2, 5, 8);
  scene.add(whiteLight);

  const object = new THREE.Group();
  scene.add(object);

  // ========================================
  // ОБЪЁМНАЯ БУКВА М
  // ========================================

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

  const letterGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.8,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: 0.12,
    bevelThickness: 0.12,
    curveSegments: 12
  });

  letterGeometry.center();

  const letterMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x246bff,
    metalness: 0.78,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.12
  });

  const letter = new THREE.Mesh(letterGeometry, letterMaterial);
  object.add(letter);

  // ТОНКИЙ КОНТУР

  const edges = new THREE.EdgesGeometry(letterGeometry);

  const outline = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({
      color: 0x72aaff,
      transparent: true,
      opacity: 0.3
    })
  );

  object.add(outline);

  // ========================================
  // КРАСНАЯ ТКАНЬ
  // ========================================

  const segments = 260;
  const widthSegments = 12;
  const turns = 2.05;

  const positions = new Float32Array(
    (segments + 1) * (widthSegments + 1) * 3
  );

  const uvs = new Float32Array(
    (segments + 1) * (widthSegments + 1) * 2
  );

  const indices = [];

  for (let i = 0; i <= segments; i++) {
    for (let j = 0; j <= widthSegments; j++) {
      const index = i * (widthSegments + 1) + j;

      uvs[index * 2] = i / segments;
      uvs[index * 2 + 1] = j / widthSegments;

      if (i < segments && j < widthSegments) {
        const a = index;
        const b = index + widthSegments + 1;

        indices.push(a, b, a + 1);
        indices.push(b, b + 1, a + 1);
      }
    }
  }

  const fabricGeometry = new THREE.BufferGeometry();

  fabricGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3)
  );

  fabricGeometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(uvs, 2)
  );

  fabricGeometry.setIndex(indices);

  const fabricMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xe50932,
    metalness: 0.05,
    roughness: 0.34,
    clearcoat: 0.55,
    side: THREE.DoubleSide,
    emissive: 0x38000a,
    emissiveIntensity: 0.16
  });

  const fabric = new THREE.Mesh(fabricGeometry, fabricMaterial);

  object.add(fabric);

  // Дополнительная светлая кромка ткани

  const seamGeometry = new THREE.BufferGeometry();

  const seamPositions = new Float32Array((segments + 1) * 3);

  seamGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(seamPositions, 3)
  );

  const seam = new THREE.Line(
    seamGeometry,
    new THREE.LineBasicMaterial({
      color: 0xff8294,
      transparent: true,
      opacity: 0.75
    })
  );

  object.add(seam);

  // ========================================
  // ОБНОВЛЕНИЕ ТКАНИ
  // ========================================

  function updateFabric(time) {
    const attribute = fabricGeometry.attributes.position;
    const seamAttribute = seamGeometry.attributes.position;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = t * Math.PI * 2 * turns;

      const x = Math.cos(angle) * 2.2;
      const y = (t - 0.5) * 4.9;
      const z = Math.sin(angle) * 1.15;

      const tangent = new THREE.Vector3(
        -Math.sin(angle) * 2.2 * Math.PI * 2 * turns,
        4.9,
        Math.cos(angle) * 1.15 * Math.PI * 2 * turns
      ).normalize();

      const radial = new THREE.Vector3(
        Math.cos(angle),
        0,
        Math.sin(angle)
      ).normalize();

      const side = new THREE.Vector3()
        .crossVectors(tangent, radial)
        .normalize();

      const flutter =
        Math.sin(time * 2.1 + t * 17) * 0.12 +
        Math.sin(time * 1.3 + t * 29) * 0.055;

      for (let j = 0; j <= widthSegments; j++) {
        const v = j / widthSegments - 0.5;

        const wave = Math.sin(
          time * 2.2 + t * 13 + v * 5
        ) * 0.13;

        const fold = Math.sin(
          time * 3.5 + t * 37 + v * 9
        ) * 0.045;

        const spread = v * 0.95;

        const px = x + side.x * spread + radial.x * (flutter + wave + fold);
        const py = y + side.y * spread + wave * 0.4;
        const pz = z + side.z * spread + radial.z * (flutter + wave + fold);

        const index = (i * (widthSegments + 1) + j) * 3;

        attribute.array[index] = px;
        attribute.array[index + 1] = py;
        attribute.array[index + 2] = pz;

        if (j === widthSegments) {
          seamAttribute.array[i * 3] = px;
          seamAttribute.array[i * 3 + 1] = py;
          seamAttribute.array[i * 3 + 2] = pz;
        }
      }
    }

    attribute.needsUpdate = true;
    seamAttribute.needsUpdate = true;

    fabricGeometry.computeVertexNormals();
    fabricGeometry.computeBoundingSphere();
  }

  // ========================================
  // УПРАВЛЕНИЕ МЫШЬЮ
  // ========================================

  const reducedMotion = window.matchMedia(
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
        ((event.clientX - rect.left) / rect.width - 0.5) * 0.4;

      pointerY =
        ((event.clientY - rect.top) / rect.height - 0.5) * 0.3;
    });

    container.addEventListener('pointerleave', () => {
      pointerX = 0;
      pointerY = 0;
    });
  }

  // ========================================
  // АДАПТИВНОСТЬ
  // ========================================

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;

    if (!width || !height) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height, false);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  // ========================================
  // АНИМАЦИЯ
  // ========================================

  let animationId;
  let lastTime = 0;

  function animate(time) {
    animationId = requestAnimationFrame(animate);

    const delta = Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;

    if (!reducedMotion) {
      currentX += (pointerY - currentX) * delta * 2.5;
      currentY += (pointerX - currentY) * delta * 2.5;

      object.rotation.x = -0.08 + currentX;
      object.rotation.y += delta * 0.13;
      object.rotation.y += (-0.25 + currentY - object.rotation.y) * delta * 0.5;

      letter.rotation.z = Math.sin(time * 0.0005) * 0.018;
    }

    updateFabric(time * 0.001);

    renderer.render(scene, camera);
  }

  container.classList.add('hero-3d-ready');

  resize();
  animate(0);

  // ========================================
  // ОЧИСТКА
  // ========================================

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(animationId);
    resizeObserver.disconnect();

    letterGeometry.dispose();
    edges.dispose();
    fabricGeometry.dispose();
    seamGeometry.dispose();

    letterMaterial.dispose();
    fabricMaterial.dispose();

    renderer.dispose();
  }, { once: true });
}
