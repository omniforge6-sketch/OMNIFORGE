"use client";

import { useEffect, useRef, useState } from "react";
import { Box, ImageOff, Loader2, RotateCcw, RotateCw } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";

interface Product3DViewerProps {
  url: string;
  format?: "glb" | "gltf" | "obj" | "image3d" | "";
  alt?: string;
  className?: string;
}

function detectFormat(
  url: string,
  explicit?: "glb" | "gltf" | "obj" | "image3d" | ""
): "glb" | "gltf" | "obj" | "image3d" {
  if (explicit === "glb" || explicit === "gltf" || explicit === "obj") {
    return explicit;
  }
  const cleanPath = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return url.split("?")[0]?.split("#")[0]?.toLowerCase() || "";
    }
  })();
  if (cleanPath.endsWith(".glb")) return "glb";
  if (cleanPath.endsWith(".gltf")) return "gltf";
  if (cleanPath.endsWith(".obj")) return "obj";
  return "image3d";
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const withGeo = obj as THREE.Object3D & { geometry?: THREE.BufferGeometry };
    if (withGeo.geometry && typeof withGeo.geometry.dispose === "function") {
      withGeo.geometry.dispose();
    }
    const withMat = obj as THREE.Object3D & {
      material?: THREE.Material | THREE.Material[];
    };
    const disposeMaterial = (mat?: THREE.Material | null) => {
      if (!mat) return;
      for (const val of Object.values(mat)) {
        if (val && typeof val === "object" && (val as THREE.Texture).isTexture) {
          (val as THREE.Texture).dispose();
        }
      }
      mat.dispose();
    };
    if (Array.isArray(withMat.material)) {
      withMat.material.forEach((m) => disposeMaterial(m));
    } else if (withMat.material) {
      disposeMaterial(withMat.material);
    }
  });
}

export function Product3DViewer({
  url,
  format,
  alt = "3D Product Preview",
  className = "",
}: Product3DViewerProps) {
  const resolvedFormat = detectFormat(url, format);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [autoRotate, setAutoRotate] = useState(() => {
    if (typeof window !== "undefined") {
      return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return true;
  });
  const [loading, setLoading] = useState(Boolean(url) && resolvedFormat !== "image3d");
  const [error, setError] = useState("");
  const [imgFailed, setImgFailed] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    setImgFailed(false);
  }, [url]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    if (resolvedFormat === "image3d" || !url) {
      setLoading(false);
      setError("");
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let animationFrameId = 0;

    setLoading(true);
    setError("");

    const width = container.clientWidth || 500;
    const height = container.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B0C10");

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 200);
    camera.position.set(2.4, 1.7, 2.9);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setError("WebGL is unavailable in this browser.");
      setLoading(false);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (!cancelled) {
        setError("3D WebGL context was interrupted. Click Retry to reload.");
        setLoading(false);
      }
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    const ambient = new THREE.AmbientLight(0xffffff, 1.1);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);

    const violetRim = new THREE.DirectionalLight(0x8b5cf6, 1.9);
    violetRim.position.set(-4, 3, -3);
    scene.add(violetRim);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    fillLight.position.set(0, -3, 4);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(6, 18, 0x7c3aed, 0x1f2430);
    grid.position.y = -1.05;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.8;
    controls.minDistance = 1.1;
    controls.maxDistance = 10;
    controlsRef.current = controls;

    function centerAndFitObject(object: THREE.Object3D) {
      const box = new THREE.Box3().setFromObject(object);
      if (box.isEmpty()) {
        scene.add(object);
        return;
      }
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 2.0 / maxDim;
      object.scale.setScalar(scale);

      box.setFromObject(object);
      box.getCenter(center);
      object.position.sub(center);

      box.setFromObject(object);
      if (!box.isEmpty()) {
        grid.position.y = box.min.y - 0.05;
      }
      scene.add(object);
    }

    if (resolvedFormat === "obj") {
      const objLoader = new OBJLoader();
      objLoader.setCrossOrigin("anonymous");
      objLoader.load(
        url,
        (obj) => {
          if (cancelled) {
            disposeObject3D(obj);
            return;
          }
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              if (!mesh.material) {
                mesh.material = new THREE.MeshStandardMaterial({
                  color: 0xd1d5db,
                  metalness: 0.4,
                  roughness: 0.35,
                });
              }
            }
          });
          centerAndFitObject(obj);
          setLoading(false);
        },
        undefined,
        () => {
          if (!cancelled) {
            setError("Unable to load OBJ 3D model from this URL.");
            setLoading(false);
          }
        }
      );
    } else {
      const gltfLoader = new GLTFLoader();
      gltfLoader.setCrossOrigin("anonymous");
      gltfLoader.load(
        url,
        (gltf) => {
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          centerAndFitObject(gltf.scene);
          setLoading(false);
        },
        undefined,
        () => {
          if (!cancelled) {
            setError("Unable to load GLB/GLTF 3D model from this URL.");
            setLoading(false);
          }
        }
      );
    }

    const syncRendererSize = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        syncRendererSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    resizeObserver.observe(container);

    const handleWindowResize = () => {
      syncRendererSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", handleWindowResize);

    const animate = () => {
      if (cancelled) return;
      animationFrameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      window.removeEventListener("resize", handleWindowResize);
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      disposeObject3D(scene);
      renderer.forceContextLoss();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [url, resolvedFormat, retryToken]);

  if (resolvedFormat === "image3d") {
    const updateTilt = (clientX: number, clientY: number, el: HTMLDivElement) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (clientX - rect.left) / rect.width - 0.5;
      const py = (clientY - rect.top) / rect.height - 0.5;
      setTilt({ rx: -py * 16, ry: px * 16 });
    };

    return (
      <div
        onPointerMove={(e) => updateTilt(e.clientX, e.clientY, e.currentTarget)}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
        onPointerCancel={() => setTilt({ rx: 0, ry: 0 })}
        className={`relative overflow-hidden rounded-2xl border border-violet-500/30 bg-[#0B0C10] flex items-center justify-center p-3 sm:p-4 touch-pan-y ${className}`}
        style={{ perspective: "1000px" }}
      >
        {imgFailed || !url ? (
          <div className="flex flex-col items-center gap-2 text-xs text-gray-400">
            <ImageOff className="w-7 h-7 text-gray-500" aria-hidden="true" />
            <span>3D preview image unavailable</span>
          </div>
        ) : (
          <img
            src={url}
            alt={alt}
            onError={() => setImgFailed(true)}
            style={{
              transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.03)`,
              transition: "transform 150ms ease-out",
            }}
            className="max-h-full max-w-full object-contain rounded-xl shadow-[0_20px_50px_rgba(124,58,237,0.25)]"
          />
        )}
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-violet-500/40 px-3 py-1 text-[10px] font-mono text-violet-200">
          <Box className="w-3 h-3 text-violet-400" aria-hidden="true" />
          3D Tilt Preview
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-violet-500/30 bg-[#0B0C10] ${className}`}
    >
      <div
        ref={containerRef}
        className="w-full h-full min-h-[220px] sm:min-h-[280px] touch-none"
      />

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B0C10]/85 text-xs text-gray-300">
          <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
          <span>Loading interactive 3D model...</span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#0B0C10]/95 p-6 text-center text-xs text-rose-300">
          <Box className="w-7 h-7 text-rose-400" aria-hidden="true" />
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRetryToken((t) => t + 1)}
            className="px-3.5 py-1.5 rounded-xl border border-violet-500/50 bg-violet-600/20 hover:bg-violet-600/35 text-xs font-medium text-white transition cursor-pointer"
          >
            Retry 3D Load
          </button>
        </div>
      )}

      {!error && (
        <>
          <div className="absolute left-2.5 top-2.5 sm:left-3 sm:top-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-violet-500/40 px-2.5 sm:px-3 py-1 text-[10px] font-mono text-violet-200 pointer-events-none">
            <Box className="w-3 h-3 text-violet-400 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Drag to Rotate · Scroll or Pinch to Zoom</span>
            <span className="sm:hidden">Drag · Pinch 3D</span>
          </div>

          <div className="absolute right-2.5 bottom-2.5 sm:right-3 sm:bottom-3 flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={autoRotate}
              onClick={() => setAutoRotate((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-md transition cursor-pointer ${
                autoRotate
                  ? "border-violet-500 bg-violet-600/30 text-white"
                  : "border-white/15 bg-black/70 text-gray-300"
              }`}
            >
              <RotateCw className="w-3 h-3" aria-hidden="true" />
              {autoRotate ? "Auto-Spin On" : "Auto-Spin Off"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (cameraRef.current && controlsRef.current) {
                  cameraRef.current.position.set(2.4, 1.7, 2.9);
                  controlsRef.current.target.set(0, 0, 0);
                  controlsRef.current.update();
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/70 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-gray-200 backdrop-blur-md transition cursor-pointer"
              aria-label="Reset 3D camera view"
              title="Reset 3D camera"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset
            </button>
          </div>
        </>
      )}
    </div>
  );
}
