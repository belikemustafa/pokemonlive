// Three.js r170 3D specimen stage: shifted principal-point camera, Draco/Meshopt GLB loader,
// drag/pinch/inertia/idle physics, Day/Dusk lighting, and spring transition choreography.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const LIGHTS = {
  day:  { env: 0.95, key: 1.6, rim: 0.5, keyColor: new THREE.Color(0xfff4e2), exposure: 1.05 },
  dusk: { env: 0.28, key: 2.6, rim: 1.9, keyColor: new THREE.Color(0xffc98a), exposure: 1.0 },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const inCubic = (t) => t * t * t;
const outCubic = (t) => 1 - Math.pow(1 - t, 3);
const outBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

export function createViewer({ hero, canvas, stage, loaderEl, reducedMotion, onZoomChange }) {
  const DUR = reducedMotion ? 1 : 780;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.95;

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  const keyLight = new THREE.DirectionalLight(0xfff4e2, 1.6);
  keyLight.position.set(2.5, 4, 5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xbfd8ff, 0.5);
  rimLight.position.set(-4, 2, -3);
  scene.add(rimLight);

  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const rigs = new Map();

  let activeKey = '';
  let isDusk = false;
  let isFocus = false;
  let selectSeq = 0;

  let W = 1, H = 1;
  let measuredOnce = false;
  const goal = { cx: 0, cy: 0, px: 200, sw: 500 };
  const view = { cx: 0, cy: 0, px: 200, sw: 500 };

  let zoom = 1;
  let zoomGoal = 1;
  let velX = 0;
  let velY = 0;
  let yawQueue = 0;
  let homing = false;
  let lastTouch = -1e9;
  let anim = null;

  const axisY = new THREE.Vector3(0, 1, 0);
  const axisX = new THREE.Vector3(1, 0, 0);
  const qTmpY = new THREE.Quaternion();
  const qTmpX = new THREE.Quaternion();

  function getActiveRig() {
    return rigs.get(activeKey) || null;
  }

  function getRig(specimen, shiny) {
    const key = `${specimen.id}:${shiny ? 's' : 'r'}`;
    if (rigs.has(key)) return rigs.get(key);

    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    const holder = new THREE.Group();
    pivot.add(spin);
    spin.add(holder);
    pivot.visible = false;
    scene.add(pivot);

    const home = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(specimen.pitch ?? 0.08, specimen.yaw ?? 0.35, 0, 'YXZ')
    );
    spin.quaternion.copy(home);

    const rig = {
      key,
      specimen,
      shiny,
      pivot,
      spin,
      holder,
      home,
      loaded: false,
      failed: false,
      promise: null,
      phase: (specimen.dex % 17) * 0.4,
    };
    rigs.set(key, rig);
    return rig;
  }

  function loadRig(rig) {
    if (rig.promise) return rig.promise;
    const url = rig.shiny ? rig.specimen.shinyModel : rig.specimen.model;
    rig.promise = new Promise((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          const wrap = new THREE.Group();
          if (rig.specimen.modelRotX) model.rotation.x += rig.specimen.modelRotX;
          if (rig.specimen.modelRotY) model.rotation.y += rig.specimen.modelRotY;
          wrap.add(model);
          wrap.updateMatrixWorld(true);

          const box = new THREE.Box3().setFromObject(wrap);
          const center = new THREE.Vector3();
          const sphere = new THREE.Sphere();
          box.getCenter(center);
          box.getBoundingSphere(sphere);

          const radius = Math.max(sphere.radius, 0.001);
          wrap.position.sub(center);
          rig.holder.scale.setScalar(1 / radius);

          model.traverse((obj) => {
            if (!obj.isMesh) return;
            obj.frustumCulled = false;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (!m) continue;
              if (m.map) m.map.anisotropy = maxAniso;
              if (m.emissiveMap) m.emissiveMap.anisotropy = maxAniso;
              if ('envMapIntensity' in m) m.envMapIntensity = 1.0;
            }
          });

          rig.holder.add(wrap);
          rig.loaded = true;
          resolve(rig);
        },
        undefined,
        (err) => {
          console.warn('Failed to load 3D model:', url, err);
          rig.failed = true;
          resolve(rig);
        }
      );
    });
    return rig.promise;
  }

  function measure() {
    const h = hero.getBoundingClientRect();
    const s = (isFocus ? hero : stage).getBoundingClientRect();
    if (!h.width || !h.height || !s.width || !s.height) return;
    W = h.width;
    H = h.height;
    goal.cx = s.left - h.left + s.width / 2;
    goal.cy = s.top - h.top + s.height * (isFocus ? 0.5 : 0.42);
    goal.px = Math.min(s.width * 0.5, s.height * 0.6) * 0.96;
    goal.sw = s.width;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    if (!measuredOnce) {
      Object.assign(view, goal);
      measuredOnce = true;
    }
  }

  function touched() {
    lastTouch = performance.now();
    homing = false;
    hero.classList.add('touched');
  }

  function turnBy(rig, dx, dy) {
    if (!rig) return;
    qTmpY.setFromAxisAngle(axisY, dx);
    qTmpX.setFromAxisAngle(axisX, dy);
    rig.spin.quaternion.premultiply(qTmpY);
    rig.spin.quaternion.premultiply(qTmpX);
    rig.spin.quaternion.normalize();
  }

  function setZoom(z) {
    zoomGoal = clamp(z, 0.55, 3.4);
    onZoomChange?.(zoomGoal);
  }

  function resetView() {
    homing = true;
    velX = 0;
    velY = 0;
    yawQueue = 0;
    setZoom(1);
  }

  function queueTurn(rad) {
    touched();
    yawQueue += rad;
  }

  function setDusk(flag) {
    isDusk = flag;
  }

  function setFocus(flag) {
    isFocus = flag;
    measure();
  }

  async function showSpecimen(specimen, shiny, dir = 1, warmNext = null) {
    const seq = ++selectSeq;
    const prevRig = getActiveRig();
    const nextRig = getRig(specimen, shiny);
    if (prevRig === nextRig && nextRig.loaded) return;

    stage.classList.add('switching');
    stage.classList.remove('failed');
    velX = 0;
    velY = 0;
    yawQueue = 0;
    setZoom(1);

    const now = performance.now();
    anim = {
      fromRig: prevRig && prevRig !== nextRig ? prevRig : null,
      toRig: null,
      dir: dir || 1,
      t0: now,
      t1: 0,
    };

    if (!nextRig.loaded && !nextRig.failed) {
      loaderEl.classList.add('show');
      await loadRig(nextRig);
      if (seq !== selectSeq) return;
      loaderEl.classList.remove('show');
    }

    if (seq !== selectSeq) return;
    activeKey = nextRig.key;

    if (nextRig.failed) {
      stage.classList.add('failed');
      stage.classList.remove('switching');
      if (anim && anim.fromRig) anim.fromRig.pivot.visible = false;
      anim = null;
      return;
    }

    nextRig.spin.quaternion.copy(nextRig.home);
    nextRig.pivot.visible = true;
    anim.toRig = nextRig;
    anim.t1 = performance.now();
    stage.classList.remove('switching');

    if (warmNext && warmNext !== specimen) {
      loadRig(getRig(warmNext, false));
    }
  }

  /* Pointer drag, pinch, wheel, double-click, stage keyboard */
  const pointers = new Map();
  let dragging = false;
  let lastX = 0, lastY = 0;
  let pinchDist = 0;

  const getPinchDistance = () => {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    touched();
    yawQueue = 0;
    if (pointers.size === 1) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      velX = 0;
      velY = 0;
      stage.classList.add('dragging');
    } else if (pointers.size === 2) {
      dragging = false;
      stage.classList.remove('dragging');
      pinchDist = getPinchDistance();
    }
  });

  stage.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const d = getPinchDistance();
      if (pinchDist > 0 && d > 0) setZoom(zoomGoal * (d / pinchDist));
      pinchDist = d;
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const k = Math.PI / Math.max(260, view.px * 1.6);
    velX = dx * k;
    velY = dy * k;
    turnBy(getActiveRig(), velX, velY);
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (pointers.size === 0) {
      dragging = false;
      stage.classList.remove('dragging');
    } else if (pointers.size === 1) {
      const pt = Array.from(pointers.values())[0];
      dragging = true;
      lastX = pt.x;
      lastY = pt.y;
    }
  };
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    touched();
    setZoom(zoomGoal * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
  }, { passive: false });

  stage.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    resetView();
  });

  stage.addEventListener('keydown', (e) => {
    const rig = getActiveRig();
    if (e.key === 'ArrowLeft')  { e.preventDefault(); touched(); turnBy(rig, -0.18, 0); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); touched(); turnBy(rig, 0.18, 0); }
    else if (e.key === 'ArrowUp')    { e.preventDefault(); touched(); turnBy(rig, 0, -0.18); }
    else if (e.key === 'ArrowDown')  { e.preventDefault(); touched(); turnBy(rig, 0, 0.18); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); touched(); setZoom(zoomGoal * 1.2); }
    else if (e.key === '-') { e.preventDefault(); touched(); setZoom(zoomGoal / 1.2); }
    else if (e.key === '0') { e.preventDefault(); resetView(); }
  });

  const ro = new ResizeObserver(measure);
  ro.observe(hero);
  ro.observe(stage);
  window.addEventListener('orientationchange', () => setTimeout(measure, 120));

  /* Main animation loop */
  let prevTime = performance.now();

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min((now - prevTime) / 1000, 0.05);
    prevTime = now;

    const ease = (rate) => 1 - Math.exp(-dt * rate);

    const ev = ease(7);
    view.cx += (goal.cx - view.cx) * ev;
    view.cy += (goal.cy - view.cy) * ev;
    view.px += (goal.px - view.px) * ev;
    view.sw += (goal.sw - view.sw) * ev;

    zoom += (zoomGoal - zoom) * ease(6);

    const targetL = isDusk ? LIGHTS.dusk : LIGHTS.day;
    const el = ease(4);
    scene.environmentIntensity += (targetL.env - scene.environmentIntensity) * el;
    keyLight.intensity += (targetL.key - keyLight.intensity) * el;
    rimLight.intensity += (targetL.rim - rimLight.intensity) * el;
    keyLight.color.lerp(targetL.keyColor, el);
    renderer.toneMappingExposure += (targetL.exposure - renderer.toneMappingExposure) * el;

    const activeRig = getActiveRig();
    if (activeRig && activeRig.loaded) {
      if (!dragging && (Math.abs(velX) > 1e-5 || Math.abs(velY) > 1e-5)) {
        turnBy(activeRig, velX, velY);
        const decay = Math.exp(-dt * 4.5);
        velX *= decay;
        velY *= decay;
        if (Math.abs(velX) < 1e-5) velX = 0;
        if (Math.abs(velY) < 1e-5) velY = 0;
      }

      if (Math.abs(yawQueue) > 1e-4) {
        const step = yawQueue * ease(4.2);
        yawQueue -= step;
        turnBy(activeRig, step, 0);
        if (Math.abs(yawQueue) < 1e-4) yawQueue = 0;
      }

      if (homing) {
        activeRig.spin.quaternion.slerp(activeRig.home, ease(6));
        if (activeRig.spin.quaternion.angleTo(activeRig.home) < 0.002) {
          activeRig.spin.quaternion.copy(activeRig.home);
          homing = false;
        }
      }
    }

    const s = now / 1000;
    const idle = reducedMotion ? 0 : clamp((now - lastTouch - 1800) / 1500, 0, 1);
    const slide = (goal.sw * 0.95) / Math.max(view.px, 1);

    for (const rig of rigs.values()) {
      if (!rig.pivot.visible) continue;

      let k = 1;
      let x = 0;
      let twist = 0;

      if (anim) {
        if (rig === anim.fromRig) {
          const t = clamp((now - anim.t0) / (DUR * 0.6), 0, 1);
          const e = inCubic(t);
          k = Math.max(0.0001, 1 - e);
          x = -anim.dir * e * slide;
          twist = -anim.dir * e * 1.4;
          if (t >= 1) {
            rig.pivot.visible = false;
            anim.fromRig = null;
          }
        } else if (rig === anim.toRig) {
          const t = clamp((now - anim.t1) / DUR, 0, 1);
          const e = outCubic(t);
          k = Math.max(0.0001, outBack(t)) * (0.25 + 0.75 * e);
          x = anim.dir * (1 - e) * slide;
          twist = anim.dir * (1 - e) * 1.6;
          if (t >= 1 && !anim.fromRig) anim = null;
        }
      }

      const bob = reducedMotion ? 0 : Math.sin(s * 1.3 + rig.phase) * 0.028;
      const swayX = Math.sin(s * 0.9) * 0.03 * idle;
      const swayY = Math.sin(s * 0.55) * 0.16 * idle;

      rig.pivot.scale.setScalar(k);
      rig.pivot.position.set(x, bob, 0);
      rig.pivot.rotation.set(swayX, twist + swayY, 0);
    }

    const fovRad = THREE.MathUtils.degToRad(26 / 2);
    camera.position.z = H / (2 * Math.tan(fovRad) * Math.max(view.px, 1) * zoom);
    camera.setViewOffset(W, H, W / 2 - view.cx, H / 2 - view.cy, W, H);
    camera.updateProjectionMatrix();

    renderer.render(scene, camera);
  }

  measure();
  requestAnimationFrame(tick);

  return {
    showSpecimen,
    setZoom,
    getZoomGoal: () => zoomGoal,
    resetView,
    queueTurn,
    touched,
    setDusk,
    setFocus,
    measure,
  };
}
