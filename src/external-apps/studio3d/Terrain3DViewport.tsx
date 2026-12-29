import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Grid,
  Layers,
  Mountain,
  RotateCcw,
  Trees,
} from 'lucide-react';
import {
  getElevationAtCoords,
  type CustomTerrainSlope,
} from '../../utils/demTerrainViewshed';
import type { PlantationFeature } from '../../types';

export type TerrainShadingMode = 'topographic' | 'botanical' | 'wireframe';
export type CameraPresetId = 'orbit' | 'top_dem' | 'low_ridge' | 'side_slope';

interface Terrain3DViewportProps {
  center: [number, number];
  baseElevationM: number;
  verticalExaggeration: number;
  onChangeVerticalExaggeration: (v: number) => void;
  slopes: CustomTerrainSlope[];
  plantationFeatures: PlantationFeature[];
  isKa?: boolean;
}

const WORLD_SPAN_M = 340;
const TERRAIN_SEGMENTS = 96;

// Reusable math objects outside render/build loops (zero GC churn)
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Terrain3DViewport: React.FC<Terrain3DViewportProps> = ({
  center,
  baseElevationM,
  verticalExaggeration,
  onChangeVerticalExaggeration,
  slopes,
  plantationFeatures,
  isKa = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [shadingMode, setShadingMode] = useState<TerrainShadingMode>('topographic');
  const [showTrees, setShowTrees] = useState(true);
  const [showContours, setShowContours] = useState(true);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('orbit');
  const [isDockOpen, setIsDockOpen] = useState(true);
  const [elevationStats, setElevationStats] = useState({ minM: baseElevationM, maxM: baseElevationM, reliefM: 0 });

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    dynamicGroup: THREE.Group;
    requestRender: () => void;
    transitionCamera: (preset: CameraPresetId) => void;
  } | null>(null);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(360, container.clientHeight);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color('#0c1714');
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2('#0c1714', 0.0017);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 1600);
    camera.position.set(165, 118, 175);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Procedural Studio Environment Map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    // Balanced outdoor agricultural lighting rig (warm sun key + cool sky/ground fill + rim)
    const hemiLight = new THREE.HemisphereLight('#bfe2ff', '#283d2c', 0.9);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff2d6', 2.0);
    sunLight.position.set(140, 190, 95);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.left = -200;
      sunLight.shadow.camera.right = 200;
      sunLight.shadow.camera.top = 200;
      sunLight.shadow.camera.bottom = -200;
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = 520;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.04;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#7dd3fc', 0.55);
    rimLight.position.set(-150, 80, -130);
    scene.add(rimLight);

    // Extended subtle outer horizon plane so terrain never floats abruptly in a void
    const horizonGeo = new THREE.CircleGeometry(750, 48);
    horizonGeo.rotateX(-Math.PI / 2);
    const horizonMat = new THREE.MeshStandardMaterial({
      color: '#10211a',
      roughness: 0.96,
      metalness: 0.02,
    });
    const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
    horizonMesh.position.y = -28;
    horizonMesh.receiveShadow = true;
    scene.add(horizonMesh);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 40;
    controls.maxDistance = 480;
    controls.target.set(0, 8, 0);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let isTransitioning = false;
    let lastTimestamp = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame((now) => {
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;

        if (isTransitioning) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, 7, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, 7, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, 7, dt);
          if (
            camera.position.distanceTo(_targetCamPos) < 0.6 &&
            controls.target.distanceTo(_targetLookAt) < 0.4
          ) {
            camera.position.copy(_targetCamPos);
            controls.target.copy(_targetLookAt);
            isTransitioning = false;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const transitionCamera = (preset: CameraPresetId) => {
      if (preset === 'orbit') {
        _targetCamPos.set(165, 118, 175);
        _targetLookAt.set(0, 8, 0);
      } else if (preset === 'top_dem') {
        _targetCamPos.set(0, 290, 22);
        _targetLookAt.set(0, 4, 0);
      } else if (preset === 'low_ridge') {
        _targetCamPos.set(140, 42, 110);
        _targetLookAt.set(0, 14, 0);
      } else {
        _targetCamPos.set(220, 62, 0);
        _targetLookAt.set(0, 10, 0);
      }
      isTransitioning = true;
      lastTimestamp = performance.now();
      requestRender();
    };

    controls.addEventListener('start', () => {
      isTransitioning = false;
    });
    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver(() => {
      if (!mountRef.current) return;
      const w = Math.max(320, mountRef.current.clientWidth);
      const h = Math.max(360, mountRef.current.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    sceneRefs.current = {
      scene,
      camera,
      renderer,
      controls,
      dynamicGroup,
      requestRender,
      transitionCamera,
    };

    requestRender();

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      dynamicGroup.traverse(obj => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else if (mat) mat.dispose();
      });
      horizonGeo.dispose();
      horizonMat.dispose();
      envRT.dispose();
      renderer.dispose();
      sceneRefs.current = null;
    };
  }, []);

  // Rebuild terrain mesh, contour lines, peak survey beacons, and grounded orchard canopy whenever relief/slopes change
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const { dynamicGroup, requestRender } = refs;

    // Cleanly dispose previous dynamic meshes
    while (dynamicGroup.children.length > 0) {
      const child = dynamicGroup.children[0];
      dynamicGroup.remove(child);
      child.traverse(obj => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else if (mat) mat.dispose();
      });
    }

    const baseLat = center[0] || 41.9023;
    const baseLng = center[1] || 44.5;
    const mPerDegLat = 111111;
    const mPerDegLng = 111111 * Math.cos((baseLat * Math.PI) / 180);

    const sampleGroundY = (worldX: number, worldZ: number): number => {
      const lat = baseLat - worldZ / mPerDegLat;
      const lng = baseLng + worldX / mPerDegLng;
      const elev = getElevationAtCoords(lat, lng, baseLat, baseLng, baseElevationM, slopes);
      return (elev - baseElevationM) * verticalExaggeration;
    };

    // 1. Displaced 3D Terrain DEM Mesh
    const geo = new THREE.PlaneGeometry(WORLD_SPAN_M, WORLD_SPAN_M, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);

    let minElevM = Infinity;
    let maxElevM = -Infinity;
    const rawElevs = new Float32Array(posAttr.count);

    for (let i = 0; i < posAttr.count; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i);
      const lat = baseLat - wz / mPerDegLat;
      const lng = baseLng + wx / mPerDegLng;
      const elevM = getElevationAtCoords(lat, lng, baseLat, baseLng, baseElevationM, slopes);
      rawElevs[i] = elevM;
      if (elevM < minElevM) minElevM = elevM;
      if (elevM > maxElevM) maxElevM = elevM;
      posAttr.setY(i, (elevM - baseElevationM) * verticalExaggeration);
    }

    const spanM = Math.max(1, maxElevM - minElevM);
    for (let i = 0; i < posAttr.count; i++) {
      const rel = (rawElevs[i] - minElevM) / spanM;
      const contourBand = showContours && Math.abs(((rawElevs[i] % 4) + 4) % 4) < 0.24;

      if (shadingMode === 'botanical') {
        // Deep soil valley -> rich agricultural emerald -> sun-kissed highland meadow
        _tmpColor.setHSL(0.32 - rel * 0.08, 0.42 + rel * 0.12, 0.2 + rel * 0.22);
      } else {
        // Hypsometric agricultural topographic gradient (low basin -> green terrace -> amber ridge -> limestone crest)
        if (rel < 0.35) {
          _tmpColor.setRGB(0.12 + rel * 0.35, 0.36 + rel * 0.55, 0.25 + rel * 0.12);
        } else if (rel < 0.72) {
          const t = (rel - 0.35) / 0.37;
          _tmpColor.setRGB(0.24 + t * 0.48, 0.55 + t * 0.08, 0.29 - t * 0.12);
        } else {
          const t = (rel - 0.72) / 0.28;
          _tmpColor.setRGB(0.72 + t * 0.18, 0.63 + t * 0.18, 0.17 + t * 0.48);
        }
      }

      if (contourBand && shadingMode !== 'wireframe') {
        _tmpColor.multiplyScalar(0.78);
      }
      colors[i * 3] = _tmpColor.r;
      colors[i * 3 + 1] = _tmpColor.g;
      colors[i * 3 + 2] = _tmpColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: shadingMode === 'wireframe' ? 0.5 : 0.86,
      metalness: 0.04,
      wireframe: shadingMode === 'wireframe',
      flatShading: false,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    dynamicGroup.add(terrainMesh);

    // Subtle elevation reference grid slightly below zero datum
    const gridHelper = new THREE.GridHelper(WORLD_SPAN_M, 18, '#1f4d3a', '#163529');
    gridHelper.position.y = (minElevM - baseElevationM) * verticalExaggeration - 2;
    dynamicGroup.add(gridHelper);

    // 2. Sculpted Slope Peak Survey Beacons (Composite 3-part markers sitting flush on terrain)
    const poleGeo = new THREE.CylinderGeometry(0.45, 0.65, 10, 10);
    const ringGeo = new THREE.TorusGeometry(2.2, 0.35, 8, 20);
    ringGeo.rotateX(Math.PI / 2);
    const capGeo = new THREE.ConeGeometry(1.8, 3.2, 12);

    slopes
      .filter(s => s.enabled)
      .forEach(slope => {
        const wx = (slope.centerLng - baseLng) * mPerDegLng;
        const wz = -(slope.centerLat - baseLat) * mPerDegLat;
        if (Math.abs(wx) > WORLD_SPAN_M * 0.5 || Math.abs(wz) > WORLD_SPAN_M * 0.5) return;

        const gy = sampleGroundY(wx, wz);
        const isCut = slope.peakHeightM < 0;
        const accentHex = isCut ? '#f43f5e' : '#10b981';

        const beacon = new THREE.Group();
        beacon.position.set(wx, gy, wz);

        const poleMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.3, metalness: 0.75 });
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 5;
        beacon.add(pole);

        const ringMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35, metalness: 0.4 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.4;
        beacon.add(ring);

        const capMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4, metalness: 0.25 });
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.y = 11.4;
        if (isCut) cap.rotation.x = Math.PI;
        beacon.add(cap);

        dynamicGroup.add(beacon);
      });

    // 3. Plantation Polygon Boundaries Draped onto Sculpted 3D Relief
    plantationFeatures
      .filter(f => (f.type === 'area' || f.type === 'boundary') && Array.isArray((f as any).geometry))
      .slice(0, 24)
      .forEach(feat => {
        const coords = (feat as any).geometry as [number, number][];
        if (!Array.isArray(coords) || coords.length < 3) return;
        const pts: THREE.Vector3[] = [];
        coords.forEach(pt => {
          if (!Array.isArray(pt) || pt.length < 2) return;
          const wx = (pt[1] - baseLng) * mPerDegLng;
          const wz = -(pt[0] - baseLat) * mPerDegLat;
          if (Math.abs(wx) <= WORLD_SPAN_M * 0.52 && Math.abs(wz) <= WORLD_SPAN_M * 0.52) {
            pts.push(new THREE.Vector3(wx, sampleGroundY(wx, wz) + 0.9, wz));
          }
        });
        if (pts.length >= 3) {
          pts.push(pts[0].clone());
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const lineMat = new THREE.LineBasicMaterial({
            color: feat.type === 'boundary' ? '#38bdf8' : '#34d399',
          });
          dynamicGroup.add(new THREE.Line(lineGeo, lineMat));
        }
      });

    // 4. Instanced Composite Plantation Trees Seated Flush on Sculpted Terrain
    if (showTrees && shadingMode !== 'wireframe') {
      const treePositions: { x: number; y: number; z: number; scale: number; hueShift: number }[] = [];
      for (let gx = -110; gx <= 110; gx += 18) {
        for (let gz = -100; gz <= 100; gz += 15) {
          const jitterX = Math.sin(gx * 0.37 + gz * 0.21) * 2.4;
          const jitterZ = Math.cos(gx * 0.19 - gz * 0.33) * 2.4;
          const x = gx + jitterX;
          const z = gz + jitterZ;
          const y = sampleGroundY(x, z);
          const scale = 0.86 + ((Math.sin(x * 0.13 + z * 0.17) + 1) * 0.15);
          const hueShift = (Math.cos(x * 0.09 - z * 0.11)) * 0.025;
          treePositions.push({ x, y, z, scale, hueShift });
        }
      }

      const count = treePositions.length;
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.4, 7);
      trunkGeo.translate(0, 1.2, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92, metalness: 0.02 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);

      const lowerCanopyGeo = new THREE.DodecahedronGeometry(1.75, 1);
      lowerCanopyGeo.scale(1.1, 0.85, 1.1);
      lowerCanopyGeo.translate(0, 3.1, 0);
      const upperCanopyGeo = new THREE.DodecahedronGeometry(1.15, 1);
      upperCanopyGeo.translate(0.15, 4.35, -0.1);

      const canopyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.02 });
      const lowerInst = new THREE.InstancedMesh(lowerCanopyGeo, canopyMat, count);
      const upperInst = new THREE.InstancedMesh(upperCanopyGeo, canopyMat, count);

      treePositions.forEach((tp, idx) => {
        _dummyPos.set(tp.x, tp.y, tp.z);
        _dummyQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (idx * 1.37) % (Math.PI * 2));
        _dummyScale.set(tp.scale, tp.scale, tp.scale);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        trunkInst.setMatrixAt(idx, _dummyMatrix);
        lowerInst.setMatrixAt(idx, _dummyMatrix);
        upperInst.setMatrixAt(idx, _dummyMatrix);

        _tmpColor.setHSL(0.35 + tp.hueShift, 0.48, 0.28 + (idx % 4) * 0.025);
        lowerInst.setColorAt(idx, _tmpColor);
        _tmpColor.setHSL(0.34 + tp.hueShift, 0.52, 0.35 + (idx % 3) * 0.025);
        upperInst.setColorAt(idx, _tmpColor);
      });

      trunkInst.instanceMatrix.needsUpdate = true;
      lowerInst.instanceMatrix.needsUpdate = true;
      upperInst.instanceMatrix.needsUpdate = true;
      if (lowerInst.instanceColor) lowerInst.instanceColor.needsUpdate = true;
      if (upperInst.instanceColor) upperInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      lowerInst.computeBoundingSphere();
      upperInst.computeBoundingSphere();

      dynamicGroup.add(trunkInst, lowerInst, upperInst);
    }

    setElevationStats({
      minM: Math.round(minElevM * 10) / 10,
      maxM: Math.round(maxElevM * 10) / 10,
      reliefM: Math.round((maxElevM - minElevM) * 10) / 10,
    });

    requestRender();
  }, [center, baseElevationM, verticalExaggeration, slopes, plantationFeatures, shadingMode, showTrees, showContours]);

  const handleSelectPreset = (preset: CameraPresetId) => {
    setActivePreset(preset);
    sceneRefs.current?.transitionCamera(preset);
  };

  return (
    <div className="relative w-full h-[640px] sm:h-[700px] rounded-2xl border border-slate-800 bg-[#0c1714] overflow-hidden select-none">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Elevation Readout (solid rgba surface, zero backdrop-filter over WebGL) */}
      <div className="absolute top-3 left-3 pointer-events-none px-3.5 py-2 rounded-xl bg-[#0e1d17]/92 border border-emerald-900/70 text-xs flex items-center gap-3">
        <Mountain className="w-4 h-4 text-emerald-400 shrink-0" />
        <div className="flex items-center gap-3 font-mono tabular-nums text-slate-200">
          <span>
            <span className="text-slate-400">MIN</span> {elevationStats.minM}m
          </span>
          <span>
            <span className="text-slate-400">MAX</span> {elevationStats.maxM}m
          </span>
          <span className="text-emerald-400 font-bold">
            Δ {elevationStats.reliefM}m
          </span>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Center Viewport Occlusion) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(920px,95%)] flex flex-col items-center gap-1.5 z-10">
        <button
          type="button"
          onClick={() => setIsDockOpen(o => !o)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0e1d17]/95 border border-emerald-900/70 text-[11px] font-semibold text-slate-200 hover:border-emerald-500 cursor-pointer"
        >
          {isDockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{isDockOpen ? (isKa ? 'პანელის ჩაკეცვა' : 'Hide Controls') : (isKa ? '3D კონტროლი' : 'Show Controls')}</span>
        </button>

        {isDockOpen && (
          <div className="w-full px-3.5 py-2.5 rounded-2xl bg-[#0e1d17]/95 border border-emerald-900/70 shadow-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            {/* Shading Mode */}
            <div className="flex items-center gap-1 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
              {([
                { id: 'topographic', label: isKa ? 'რელიეფი' : 'Topo', icon: Layers },
                { id: 'botanical', label: isKa ? 'ბოტანიკური' : 'Botanical', icon: Trees },
                { id: 'wireframe', label: isKa ? 'ბადე' : 'Mesh', icon: Grid },
              ] as const).map(m => {
                const Icon = m.icon;
                const active = shadingMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setShadingMode(m.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Vertical Exaggeration Slider */}
            <div className="flex items-center gap-2 min-w-[165px]">
              <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                {isKa ? 'მასშტაბი Z' : 'Z Scale'}
              </span>
              <input
                type="range"
                min={0.5}
                max={3}
                step={0.1}
                value={verticalExaggeration}
                onChange={e => onChangeVerticalExaggeration(Number(e.target.value))}
                className="w-24 accent-emerald-500 cursor-pointer"
              />
              <span className="font-mono text-[11px] text-emerald-300 tabular-nums w-8">
                {verticalExaggeration.toFixed(1)}x
              </span>
            </div>

            {/* Toggles */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowTrees(v => !v)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  showTrees
                    ? 'bg-emerald-950 border-emerald-500/60 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {isKa ? 'ნარგავები' : 'Orchard'}
              </button>
              <button
                type="button"
                onClick={() => setShowContours(v => !v)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  showContours
                    ? 'bg-emerald-950 border-emerald-500/60 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {isKa ? 'იზოხაზები' : 'Contours'}
              </button>
            </div>

            {/* Camera View Presets */}
            <div className="flex items-center gap-1">
              {([
                { id: 'orbit', label: isKa ? '3D' : '3D' },
                { id: 'top_dem', label: isKa ? 'ზემოდან' : 'Top' },
                { id: 'low_ridge', label: isKa ? 'ქედი' : 'Ridge' },
                { id: 'side_slope', label: isKa ? 'პროფილი' : 'Side' },
              ] as const).map(cam => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleSelectPreset(cam.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    activePreset === cam.id
                      ? 'bg-slate-800 border-emerald-500 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cam.id === 'orbit' ? <RotateCcw className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{cam.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
