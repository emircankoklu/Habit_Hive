import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ExerciseBodyRegion } from './exerciseInfo';

const HIGHLIGHT_COLOR = 0xff3030;

function createHighlightMesh(
  region: ExerciseBodyRegion,
  bbox: THREE.Box3
): THREE.Mesh {
  const centerX = (bbox.min.x + bbox.max.x) / 2;
  const minY = bbox.min.y;
  const height = bbox.max.y - bbox.min.y;
  const width = bbox.max.x - bbox.min.x;
  const y = (ratio: number) => minY + height * ratio;
  const x = (ratio: number) => centerX + width * ratio;
  let geometry: THREE.BufferGeometry;
  let position = new THREE.Vector3(centerX, y(0.72), 0);
  let scale = new THREE.Vector3(1, 1, 1);

  if (region === 'arms') {
    geometry = new THREE.CapsuleGeometry(0.055 * width, 0.32 * height, 8, 16);
    position = new THREE.Vector3(x(0.33), y(0.72), 0);
    scale.set(1, 1, 1);
  } else if (region === 'shoulders') {
    geometry = new THREE.SphereGeometry(1, 24, 16);
    position.set(centerX, y(0.86), 0);
    scale.set(0.48 * width, 0.075 * height, 0.16 * width);
  } else if (region === 'neck') {
    geometry = new THREE.CapsuleGeometry(0.055 * width, 0.08 * height, 8, 16);
    position.set(centerX, y(0.91), 0);
  } else if (region === 'chest' || region === 'upper-back' || region === 'core') {
    geometry = new THREE.SphereGeometry(1, 24, 16);
    position.set(centerX, y(0.72), 0);
    scale.set(0.33 * width, 0.23 * height, 0.16 * width);
  } else if (region === 'hips') {
    geometry = new THREE.SphereGeometry(1, 24, 16);
    position.set(centerX, y(0.56), 0);
    scale.set(0.34 * width, 0.14 * height, 0.17 * width);
  } else if (region === 'thighs') {
    geometry = new THREE.CapsuleGeometry(0.07 * width, 0.28 * height, 8, 16);
    position.set(x(0.15), y(0.38), 0);
  } else if (region === 'calves') {
    geometry = new THREE.CapsuleGeometry(0.055 * width, 0.28 * height, 8, 16);
    position.set(x(0.15), y(0.17), 0);
  } else {
    geometry = new THREE.SphereGeometry(1, 24, 16);
  }

  const material = new THREE.MeshPhysicalMaterial({
    color: HIGHLIGHT_COLOR,
    transparent: true,
    opacity: 0.48,
    roughness: 0.45,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.scale.copy(scale);
  mesh.renderOrder = 5;
  mesh.name = region;
  return mesh;
}

function createMirrorHighlight(
  region: ExerciseBodyRegion,
  bbox: THREE.Box3
): THREE.Mesh {
  const mesh = createHighlightMesh(region, bbox);
  const centerX = (bbox.min.x + bbox.max.x) / 2;
  mesh.position.x = centerX - (mesh.position.x - centerX);
  return mesh;
}

export function Exercise3DHuman({ regions }: { regions: ExerciseBodyRegion[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const regionMeshesRef = useRef<Map<ExerciseBodyRegion, THREE.Mesh[]>>(new Map());
  const regionsRef = useRef(regions);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    regionsRef.current = regions;
  }, [regions]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let animationFrame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f4ee);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 1.1, 3.3);

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
    } catch {
      setStatus('error');
      return;
    }

    controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.2;
    controls.maxDistance = 5.2;
    controls.minPolarAngle = Math.PI * 0.27;
    controls.maxPolarAngle = Math.PI * 0.72;
    controls.target.set(0, 1.05, 0);
    controls.update();
    canvas.style.touchAction = 'none';

    scene.add(new THREE.HemisphereLight(0xffffff, 0x5a735f, 2.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3);
    keyLight.position.set(2.5, 4, 3);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xffd9a0, 1.4);
    rimLight.position.set(-3, 2, -2);
    scene.add(rimLight);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer?.setSize(width, height, false);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    resize();

    const loader = new GLTFLoader();
    loader.load(
      '/models/CesiumMan.glb',
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        scene.add(model);
        model.updateMatrixWorld(true);
        const bbox = new THREE.Box3().setFromObject(model);
        const regionMeshes = new Map<ExerciseBodyRegion, THREE.Mesh[]>();
        const regionGroup = new THREE.Group();
        const regionIds: ExerciseBodyRegion[] = [
          'neck',
          'shoulders',
          'arms',
          'chest',
          'upper-back',
          'core',
          'hips',
          'thighs',
          'calves',
        ];
        for (const region of regionIds) {
          const meshes = [createHighlightMesh(region, bbox)];
          if (region === 'arms' || region === 'thighs' || region === 'calves') {
            meshes.push(createMirrorHighlight(region, bbox));
          }
          regionMeshes.set(region, meshes);
          const active = new Set(regionsRef.current);
          meshes.forEach((mesh) => {
            mesh.visible = active.has(region);
            regionGroup.add(mesh);
          });
        }
        regionMeshesRef.current = regionMeshes;
        scene.add(regionGroup);
        setStatus('ready');
      },
      undefined,
      () => {
        if (!disposed) setStatus('error');
      }
    );

    const animate = () => {
      animationFrame = requestAnimationFrame(animate);
      controls?.update();
      renderer?.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls?.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer?.dispose();
      regionMeshesRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const active = new Set(regions);
    regionsRef.current = regions;
    regionMeshesRef.current.forEach((meshes, region) => {
      meshes.forEach((mesh) => {
        mesh.visible = active.has(region);
      });
    });
  }, [regions]);

  return (
    <div className="exercise-3d-human">
      <canvas ref={canvasRef} aria-label="Döndürülebilir 3D insan modeli" />
      {status === 'loading' && <span className="exercise-3d-human__status">3D model yükleniyor…</span>}
      {status === 'error' && <span className="exercise-3d-human__status">3D model yüklenemedi.</span>}
      {status === 'ready' && (
        <span className="exercise-3d-human__hint">Sürükle: sağa/sola döndür · Pinch: yaklaştır</span>
      )}
    </div>
  );
}
