import { memo, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { NovaState } from "../types/nova";
import { NovaCoreOrb } from "./NovaCoreOrb";

interface NovaCoreOrb3DProps {
  state: NovaState;
  micLevel: number;
  speechLevel: number;
  accentRgb: [number, number, number];
  paused?: boolean; // Media Focus Mode: stops WebGL animation loop while video plays
  compact?: boolean;
  onOrbClick?: () => void;
}

// Reusable module-scoped math helpers (zero GC inside animation loop)
const _baseColor = new THREE.Color();
const _amberColor = new THREE.Color(0xffb020);
const _mixedColor = new THREE.Color();
const _coreHotColor = new THREE.Color(0xffffff);
const _dummy = new THREE.Object3D();

function detectSoftwareGl(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      1,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.22, "rgba(255,255,255,0.8)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.22)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDialTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.26)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 12]);
    ctx.beginPath();
    ctx.arc(cx, cy, 198, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const major = i % 5 === 0;
      const r1 = major ? 206 : 214;
      const r2 = 224;
      ctx.strokeStyle = major ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.4)";
      ctx.lineWidth = major ? 2.8 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const NovaCoreOrb3D = memo(function NovaCoreOrb3D({
  state,
  micLevel,
  speechLevel,
  accentRgb,
  paused = false,
  compact = false,
  onOrbClick,
}: NovaCoreOrb3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const stateRef = useRef<NovaState>(state);
  const micRef = useRef<number>(micLevel);
  const speechRef = useRef<number>(speechLevel);
  const accentRef = useRef<[number, number, number]>(accentRgb);
  const pausedRef = useRef<boolean>(paused);
  const tiltTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const wakeRenderRef = useRef<(() => void) | null>(null);

  stateRef.current = state;
  micRef.current = micLevel;
  speechRef.current = speechLevel;
  accentRef.current = accentRgb;
  pausedRef.current = paused;

  useEffect(() => {
    if (!paused) {
      wakeRenderRef.current?.();
    }
  }, [paused]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const initialW = Math.max(200, mount.clientWidth || 360);
    const initialH = Math.max(200, mount.clientHeight || 360);
    renderer.setSize(initialW, initialH);

    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.pointerEvents = "none";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initialW / initialH, 0.1, 40);
    camera.position.set(0, 0, 5.15);

    // Studio PBR reflection map so brushed metallic reactor coils look authentic
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Three-point warm/cool lighting rig
    const hemi = new THREE.HemisphereLight(0x88d4ff, 0x0b1622, 0.75);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(3.5, 4, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x00f0ff, 1.25);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);
    const coreLight = new THREE.PointLight(0x00f0ff, 3.2, 8, 1.6);
    scene.add(coreLight);

    const reactorGroup = new THREE.Group();
    scene.add(reactorGroup);

    const glowTex = createGlowTexture();
    const dialTex = createDialTexture();
    dialTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const disposables: Array<{ dispose: () => void }> = [envTex, glowTex, dialTex];

    // 1. Machined dark metallic outer ring chassis (composite metallic housing)
    const housingMat = new THREE.MeshPhysicalMaterial({
      color: 0x162230,
      metalness: 0.92,
      roughness: 0.24,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
    });
    const coilAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.9,
      metalness: 0.45,
      roughness: 0.25,
    });
    const energyRingMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.5,
      metalness: 0.25,
      roughness: 0.18,
      transparent: true,
      opacity: 0.88,
    });
    const midRingMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.25,
      metalness: 0.4,
      roughness: 0.22,
      transparent: true,
      opacity: 0.78,
    });
    const latticeMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.2,
      metalness: 0.1,
      roughness: 0.1,
      transparent: true,
      opacity: 0.96,
    });
    const dialMat = new THREE.MeshBasicMaterial({
      map: dialTex,
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    disposables.push(
      housingMat,
      coilAccentMat,
      energyRingMat,
      midRingMat,
      latticeMat,
      coreMat,
      dialMat
    );

    // Part A: Primary beveled outer torus housing
    const outerHousingGeo = new THREE.TorusGeometry(1.48, 0.045, 16, 72);
    const outerHousing = new THREE.Mesh(outerHousingGeo, housingMat);
    reactorGroup.add(outerHousing);
    disposables.push(outerHousingGeo);

    // Part B: 12 Instanced precision electromagnetic coils mounted radially around the housing
    const coilGeo = new THREE.BoxGeometry(0.11, 0.24, 0.16);
    const coilCount = 12;
    const coils = new THREE.InstancedMesh(coilGeo, housingMat, coilCount);
    const coilStripGeo = new THREE.BoxGeometry(0.055, 0.26, 0.175);
    const coilStrips = new THREE.InstancedMesh(coilStripGeo, coilAccentMat, coilCount);
    for (let i = 0; i < coilCount; i++) {
      const a = (i / coilCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * 1.48, Math.sin(a) * 1.48, 0);
      _dummy.rotation.set(0, 0, a - Math.PI / 2);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      coils.setMatrixAt(i, _dummy.matrix);
      coilStrips.setMatrixAt(i, _dummy.matrix);
    }
    coils.instanceMatrix.needsUpdate = true;
    coilStrips.instanceMatrix.needsUpdate = true;
    coils.computeBoundingSphere();
    coilStrips.computeBoundingSphere();
    reactorGroup.add(coils, coilStrips);
    disposables.push(coilGeo, coilStripGeo);

    // Part C: Engraved holographic degree dial ring
    const dialGeo = new THREE.PlaneGeometry(3.6, 3.6);
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    dialMesh.position.z = -0.18;
    reactorGroup.add(dialMesh);
    disposables.push(dialGeo);

    // Part D: Outer segmented counter-rotating energy arc group
    const outerArcsGroup = new THREE.Group();
    const arcGeo = new THREE.TorusGeometry(1.24, 0.022, 12, 48, Math.PI * 0.42);
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Mesh(arcGeo, energyRingMat);
      seg.rotation.z = (i * Math.PI * 2) / 3;
      outerArcsGroup.add(seg);
    }
    reactorGroup.add(outerArcsGroup);
    disposables.push(arcGeo);

    // Part E: Tilted gyroscope ring 1
    const gyro1Group = new THREE.Group();
    const gyro1Geo = new THREE.TorusGeometry(1.06, 0.018, 12, 64);
    const gyro1 = new THREE.Mesh(gyro1Geo, midRingMat);
    gyro1Group.rotation.x = 0.68;
    gyro1Group.add(gyro1);
    reactorGroup.add(gyro1Group);
    disposables.push(gyro1Geo);

    // Part F: Tilted gyroscope ring 2 (counter-axis)
    const gyro2Group = new THREE.Group();
    const gyro2Geo = new THREE.TorusGeometry(0.89, 0.016, 12, 60);
    const gyro2 = new THREE.Mesh(gyro2Geo, energyRingMat);
    gyro2Group.rotation.y = 0.85;
    gyro2Group.rotation.x = -0.45;
    gyro2Group.add(gyro2);
    reactorGroup.add(gyro2Group);
    disposables.push(gyro2Geo);

    // Part G: Inner precision triangular arc-reactor ring
    const innerTriGroup = new THREE.Group();
    const innerTriGeo = new THREE.TorusGeometry(0.68, 0.024, 8, 3);
    const innerTri = new THREE.Mesh(innerTriGeo, energyRingMat);
    innerTriGroup.add(innerTri);
    reactorGroup.add(innerTriGroup);
    disposables.push(innerTriGeo);

    // Part H: Dynamic wireframe geodesic neural lattice
    const latticeGeo = new THREE.IcosahedronGeometry(0.58, 1);
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    reactorGroup.add(latticeMesh);
    disposables.push(latticeGeo);

    // Part I: Glowing central plasma core + additive radial halo sprite
    const coreGeo = new THREE.IcosahedronGeometry(0.32, 3);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    reactorGroup.add(coreMesh);
    disposables.push(coreGeo);

    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.scale.set(2.8, 2.8, 1);
    reactorGroup.add(haloSprite);
    disposables.push(haloMat);

    // Part J: Floating 3D orbital particle halo
    const particleCount = 180;
    const positions = new Float32Array(particleCount * 3);
    const baseRadii = new Float32Array(particleCount);
    const baseAngles = new Float32Array(particleCount);
    const baseElevations = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      const r = 1.55 + Math.random() * 0.65;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * 1.3;
      baseRadii[i] = r;
      baseAngles[i] = theta;
      baseElevations[i] = phi;
      positions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      positions[i * 3 + 1] = Math.sin(phi) * r;
      positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      map: glowTex,
      color: 0x00f0ff,
      size: 0.085,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const particleCloud = new THREE.Points(particleGeo, particleMat);
    reactorGroup.add(particleCloud);
    disposables.push(particleGeo, particleMat);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Handle context loss gracefully
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    // Mouse / pointer parallax tilt
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      tiltTargetRef.current.x = THREE.MathUtils.clamp(ny * 0.28, -0.32, 0.32);
      tiltTargetRef.current.y = THREE.MathUtils.clamp(nx * 0.34, -0.38, 0.38);
    };
    const onKeyParallax = (e: KeyboardEvent) => {
      if (e.altKey) {
        if (e.key === "ArrowLeft") tiltTargetRef.current.y -= 0.14;
        if (e.key === "ArrowRight") tiltTargetRef.current.y += 0.14;
        if (e.key === "ArrowUp") tiltTargetRef.current.x -= 0.12;
        if (e.key === "ArrowDown") tiltTargetRef.current.x += 0.12;
      }
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("keydown", onKeyParallax);

    // Responsive container resize
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(120, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mount);

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let alive = true;
    let lastTime = performance.now();
    let elapsed = 0;
    let colorMix = 0;
    let smoothExpansion = 0;

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== "function") {
          rafId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (!alive) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            rafId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            rafId = window.setTimeout(cb, 80);
          }
        };
        rafId = window.setTimeout(poll, 5);
      } catch {
        rafId = window.setTimeout(cb, 80);
      }
    }

    function scheduleNext() {
      if (!alive || pausedRef.current) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (!alive || pausedRef.current) return;

      const now = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const curState = stateRef.current;
      const speedMult = prefersReduced
        ? 0.2
        : curState === "thinking"
          ? 2.85
          : curState === "speaking"
            ? 1.65
            : curState === "listening"
              ? 1.35
              : 0.65;
      elapsed += delta * speedMult;

      // Smooth theme + thinking amber tint
      const [ar, ag, ab] = accentRef.current;
      _baseColor.setRGB(ar / 255, ag / 255, ab / 255);
      const targetAmber = curState === "thinking" ? 0.72 : 0;
      colorMix = THREE.MathUtils.damp(colorMix, targetAmber, 5.5, delta);
      _mixedColor.copy(_baseColor).lerp(_amberColor, colorMix);

      coilAccentMat.color.copy(_mixedColor);
      coilAccentMat.emissive.copy(_mixedColor);
      energyRingMat.color.copy(_mixedColor);
      energyRingMat.emissive.copy(_mixedColor);
      midRingMat.color.copy(_baseColor);
      midRingMat.emissive.copy(_baseColor);
      latticeMat.color.copy(_mixedColor);
      dialMat.color.copy(_baseColor);
      haloMat.color.copy(_mixedColor);
      particleMat.color.copy(_mixedColor);
      coreMat.emissive.copy(_mixedColor);
      coreLight.color.copy(_mixedColor);
      rimLight.color.copy(_baseColor);

      // Audio-reactive pulse & expansion
      const targetExpand =
        curState === "listening"
          ? 0.08 + micRef.current * 0.22
          : curState === "speaking"
            ? 0.05 + speechRef.current * 0.16 + Math.sin(elapsed * 9) * 0.04
            : curState === "thinking"
              ? 0.03 + Math.sin(elapsed * 4.5) * 0.025
              : Math.sin(elapsed * 1.4) * 0.018;
      smoothExpansion = THREE.MathUtils.damp(smoothExpansion, targetExpand, 9.5, delta);

      const coreScale = 1 + smoothExpansion * 1.45;
      coreMesh.scale.setScalar(coreScale);
      coreMat.emissiveIntensity =
        curState === "speaking"
          ? 2.2 + speechRef.current * 2.1
          : curState === "listening"
            ? 1.9 + micRef.current * 1.8
            : curState === "thinking"
              ? 2.4 + Math.sin(elapsed * 6) * 0.45
              : 1.65;
      coreMat.color.copy(_coreHotColor);

      haloSprite.scale.setScalar(2.65 + smoothExpansion * 3.1);
      haloMat.opacity =
        curState === "speaking"
          ? 0.68 + speechRef.current * 0.25
          : curState === "listening"
            ? 0.58 + micRef.current * 0.28
            : 0.46;

      // Differential counter-rotations
      outerArcsGroup.rotation.z += delta * 0.45 * speedMult;
      gyro1Group.rotation.z -= delta * 0.72 * speedMult;
      gyro1Group.rotation.y += delta * 0.3 * speedMult;
      gyro2Group.rotation.x += delta * 0.58 * speedMult;
      gyro2Group.rotation.z += delta * 0.4 * speedMult;
      innerTriGroup.rotation.z -= delta * (curState === "thinking" ? 2.4 : 0.85) * speedMult;
      latticeMesh.rotation.y += delta * 0.62 * speedMult;
      latticeMesh.rotation.x -= delta * 0.36 * speedMult;
      latticeMesh.scale.setScalar(1 + smoothExpansion * 0.55);
      dialMesh.rotation.z += delta * 0.08 * speedMult;
      particleCloud.rotation.y += delta * 0.24 * speedMult;
      particleCloud.rotation.x = Math.sin(elapsed * 0.35) * 0.14;
      particleCloud.scale.setScalar(1 + smoothExpansion * 0.65);

      // Mouse / keyboard tilt parallax via exponential damping
      reactorGroup.rotation.x = THREE.MathUtils.damp(
        reactorGroup.rotation.x,
        tiltTargetRef.current.x,
        5,
        delta
      );
      reactorGroup.rotation.y = THREE.MathUtils.damp(
        reactorGroup.rotation.y,
        tiltTargetRef.current.y,
        5,
        delta
      );

      // Render frame
      renderer.render(scene, camera);
      scheduleNext();
    }

    wakeRenderRef.current = () => {
      if (!alive || pausedRef.current) return;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      lastTime = performance.now();
      tick();
    };

    if (!pausedRef.current) {
      tick();
    } else {
      // Draw a single resting frame so it isn't blank while paused
      renderer.render(scene, camera);
    }

    return () => {
      alive = false;
      wakeRenderRef.current = null;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyParallax);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <NovaCoreOrb
        state={state}
        micLevel={micLevel}
        speechLevel={speechLevel}
        accentRgb={accentRgb}
        paused={paused}
        compact={compact}
        onOrbClick={onOrbClick}
      />
    );
  }

  const sizeClass = compact
    ? "h-[240px] w-[240px] sm:h-[290px] sm:w-[290px] lg:h-[320px] lg:w-[320px]"
    : "h-[270px] w-[270px] sm:h-[320px] sm:w-[320px] lg:h-[380px] lg:w-[380px]";

  return (
    <button
      type="button"
      onClick={onOrbClick}
      aria-label={
        state === "listening"
          ? "Pause listening"
          : state === "speaking"
            ? "Interrupt speech"
            : "Resume voice command"
      }
      className={`group relative ${sizeClass} flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)]/60`}
    >
      {/* Isolated WebGL canvas container (zero sibling DOM clutter) */}
      <div
        ref={mountRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      />
    </button>
  );
});
