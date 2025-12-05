import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { Hands, Results } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';
import {
  PINCH_THRESHOLD_MM,
  MOVEMENT_SENSITIVITY,
  SMOOTHING_FACTOR_POSITION,
  SMOOTHING_FACTOR_SCALE,
  SMOOTHING_FACTOR_ROTATION,
  COLOR_CUBE_DEFAULT,
  COLOR_CUBE_ACTIVE,
  CUBE_DEFAULT_SIZE,
  CAMERA_Z_POSITION,
  ROTATION_SENSITIVITY
} from '../constants';
import { calculateDistance, calculateMidpoint, normalizeLandmark, lerpVector3, lerp } from '../utils/mathUtils';
import { GestureType, Vector3, PlacedCube } from '../types';
import GestureInfo from './GestureInfo';

const SceneController: React.FC = () => {
  // DOM Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Logic Refs (Three.js)
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cubeRef = useRef<THREE.Mesh | null>(null);
  const particleSystemRef = useRef<THREE.Points | null>(null);
  const animationFrameId = useRef<number>(0);

  // Hand Visuals Refs
  const hand1MeshRef = useRef<THREE.Mesh | null>(null);
  const hand2MeshRef = useRef<THREE.Mesh | null>(null);

  // Smoothing & State Refs (Mutable for high-freq updates)
  const targetPosition = useRef<Vector3>({ x: 0, y: 0, z: 0 });
  const currentPosition = useRef<Vector3>({ x: 0, y: 0, z: 0 });
  const targetScale = useRef<number>(1);
  const currentScale = useRef<number>(1);
  const targetRotation = useRef<Vector3>({ x: 0, y: 0, z: 0 });
  const currentRotation = useRef<Vector3>({ x: 0, y: 0, z: 0 });

  // Drawing State
  const placedCubesRef = useRef<PlacedCube[]>([]);
  const placedCubesGroupRef = useRef<THREE.Group | null>(null);
  const previewGroupRef = useRef<THREE.Group | null>(null);
  const cursorMeshRef = useRef<THREE.Group | null>(null);
  const highlightMeshRef = useRef<THREE.Mesh | null>(null);
  const anchorPosition = useRef<Vector3 | null>(null);
  const extrusionNormal = useRef<Vector3 | null>(null);
  const lastGesture = useRef<GestureType>(GestureType.IDLE);

  const raycaster = useRef(new THREE.Raycaster());

  // Ref for the gesture logic in the render loop to avoid stale closures
  const activeGestureRef = useRef<GestureType>(GestureType.IDLE);
  // State for the UI to trigger re-renders
  const [activeGesture, setActiveGesture] = useState<GestureType>(GestureType.IDLE);

  // Interaction State
  const initialPinchDistance = useRef<number | null>(null);
  const initialScale = useRef<number>(1);
  const initialDualHandDistance = useRef<number | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // --- Three.js Initialization ---
  const initThreeJS = useCallback(() => {
    if (!containerRef.current || !canvasRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    // Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
    camera.position.z = CAMERA_Z_POSITION;
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      alpha: true,
      antialias: true
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    rendererRef.current = renderer;

    // Lights
    const ambientLight = new THREE.AmbientLight(0x404040, 2);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
    directionalLight.position.set(2, 2, 5);
    scene.add(directionalLight);

    // Cube
    // Helper to create cube with border
    const createCubeWithBorder = (size: number, color: number, opacity: number = 1.0) => {
      const group = new THREE.Group();

      const geometry = new THREE.BoxGeometry(size, size, size);
      const material = new THREE.MeshStandardMaterial({
        color: color,
        roughness: 0.3,
        metalness: 0.7,
        transparent: opacity < 1.0,
        opacity: opacity
      });
      const mesh = new THREE.Mesh(geometry, material);
      group.add(mesh);

      const edges = new THREE.EdgesGeometry(geometry);
      const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000 }));
      group.add(line);

      return { group, mesh, material };
    };

    // Main Cube
    const { group: cubeGroup, mesh: cubeMesh } = createCubeWithBorder(CUBE_DEFAULT_SIZE, COLOR_CUBE_DEFAULT);
    cubeRef.current = cubeMesh;
    scene.add(cubeGroup);

    // Placed Cubes Group
    const placedGroup = new THREE.Group();
    scene.add(placedGroup);
    placedCubesGroupRef.current = placedGroup;

    // Preview Group
    const previewGroup = new THREE.Group();
    scene.add(previewGroup);
    previewGroupRef.current = previewGroup;

    // Grid Helper
    const gridHelper = new THREE.GridHelper(20, 20, 0x444444, 0x222222);
    gridHelper.position.y = -CUBE_DEFAULT_SIZE / 2;
    scene.add(gridHelper);

    // Cursor (Ghost Box)
    const { group: cursorGroup } = createCubeWithBorder(CUBE_DEFAULT_SIZE, 0xffffff, 0.3);
    scene.add(cursorGroup);
    cursorMeshRef.current = cursorGroup;
    cursorGroup.visible = false;

    // Particles (Visual Aid)
    const particlesGeometry = new THREE.BufferGeometry();
    const count = 50;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) {
      positions[i] = (Math.random() - 0.5) * 10;
    }
    particlesGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particlesMaterial = new THREE.PointsMaterial({ color: 0x88ccff, size: 0.05 });
    const particles = new THREE.Points(particlesGeometry, particlesMaterial);
    scene.add(particles);
    particleSystemRef.current = particles;

    // Hand Visual Markers (Cursors)
    const sphereGeo = new THREE.SphereGeometry(0.15, 16, 16);
    const hand1Mat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.5 }); // Emerald
    const hand2Mat = new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.5 }); // Pink

    const h1 = new THREE.Mesh(sphereGeo, hand1Mat);
    const h2 = new THREE.Mesh(sphereGeo, hand2Mat);

    // Hide initially
    h1.visible = false;
    h2.visible = false;

    scene.add(h1);
    scene.add(h2);

    hand1MeshRef.current = h1;
    hand2MeshRef.current = h2;

  }, []);

  // --- Render Loop (Decoupled from MediaPipe) ---
  const renderLoop = useCallback(() => {
    // Safety check: if components are unmounted, stop.
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;

    const gesture = activeGestureRef.current;

    // Apply Smoothing (EMA)
    currentPosition.current = lerpVector3(currentPosition.current, targetPosition.current, SMOOTHING_FACTOR_POSITION);
    currentScale.current = lerp(currentScale.current, targetScale.current, SMOOTHING_FACTOR_SCALE);
    currentRotation.current = lerpVector3(currentRotation.current, targetRotation.current, SMOOTHING_FACTOR_ROTATION);

    if (cubeRef.current) {
      // Update Three.js Object
      cubeRef.current.position.set(currentPosition.current.x, currentPosition.current.y, currentPosition.current.z);
      cubeRef.current.scale.set(currentScale.current, currentScale.current, currentScale.current);

      // Rotation Logic
      if (gesture === GestureType.IDLE) {
        // Auto rotate if idle
        cubeRef.current.rotation.x += 0.005;
        cubeRef.current.rotation.y += 0.005;
        // Sync current rotation state so it doesn't snap when we start interacting
        currentRotation.current = {
          x: cubeRef.current.rotation.x,
          y: cubeRef.current.rotation.y,
          z: cubeRef.current.rotation.z
        };
        targetRotation.current = currentRotation.current;
      } else {
        // Controlled rotation
        cubeRef.current.rotation.x = currentRotation.current.x;
        cubeRef.current.rotation.y = currentRotation.current.y;
        cubeRef.current.rotation.z = currentRotation.current.z;
      }

      // Interactive Material Color
      const material = cubeRef.current.material as THREE.MeshStandardMaterial;
      if (gesture === GestureType.GRAB || gesture === GestureType.TWO_HANDED) {
        material.color.setHex(COLOR_CUBE_ACTIVE);
        material.emissive.setHex(0x220011);
      } else if (gesture === GestureType.SCALE) {
        material.color.setHex(0x3b82f6); // Blue
        material.emissive.setHex(0x001122);
      } else {
        material.color.setHex(COLOR_CUBE_DEFAULT);
        material.emissive.setHex(0x000000);
      }

      // --- Extrusion Logic ---
      const snapSize = CUBE_DEFAULT_SIZE * currentScale.current;

      // Snap current position to grid
      const currentSnapped = {
        x: Math.round(currentPosition.current.x / snapSize) * snapSize,
        y: Math.round(currentPosition.current.y / snapSize) * snapSize,
        z: Math.round(currentPosition.current.z / snapSize) * snapSize
      };

      // Update Cursor Visibility & Position
      if (cursorMeshRef.current) {
        if (gesture === GestureType.IDLE || gesture === GestureType.RELEASE) {
          cursorMeshRef.current.visible = true;
          cursorMeshRef.current.position.set(currentSnapped.x, currentSnapped.y, currentSnapped.z);
          cursorMeshRef.current.rotation.set(currentRotation.current.x, currentRotation.current.y, currentRotation.current.z);
          cursorMeshRef.current.scale.set(currentScale.current, currentScale.current, currentScale.current);
        } else {
          cursorMeshRef.current.visible = false;
        }
      }

      // 1. Gesture Started (Grab Start)
      if (gesture === GestureType.GRAB && lastGesture.current !== GestureType.GRAB) {
        // Set anchor to current snapped position
        anchorPosition.current = currentSnapped;
      }

      // 2. Gesture Active (Dragging)
      if (gesture === GestureType.GRAB && anchorPosition.current && previewGroupRef.current) {

        const diff = {
          x: currentSnapped.x - anchorPosition.current.x,
          y: currentSnapped.y - anchorPosition.current.y,
          z: currentSnapped.z - anchorPosition.current.z
        };

        // Determine dominant axis
        const absX = Math.abs(diff.x);
        const absY = Math.abs(diff.y);
        const absZ = Math.abs(diff.z);

        let axis: 'x' | 'y' | 'z' = 'x';
        let maxVal = absX;
        if (absY > maxVal) { axis = 'y'; maxVal = absY; }
        if (absZ > maxVal) { axis = 'z'; maxVal = absZ; }

        // Calculate number of cubes
        const count = Math.round(maxVal / snapSize);
        const step = diff[axis] > 0 ? snapSize : -snapSize;

        // Update Preview
        // Clear previous preview children
        while (previewGroupRef.current.children.length > 0) {
          previewGroupRef.current.remove(previewGroupRef.current.children[0]);
        }

        // Generate new preview cubes
        for (let i = 0; i <= count; i++) {
          const pos = { ...anchorPosition.current };
          pos[axis] += i * step;

          const geometry = new THREE.BoxGeometry(snapSize, snapSize, snapSize);
          const material = new THREE.MeshStandardMaterial({
            color: 0x3b82f6, // Blue preview
            roughness: 0.3,
            metalness: 0.7,
            transparent: true,
            opacity: 0.5
          });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.position.set(pos.x, pos.y, pos.z);
          mesh.rotation.set(currentRotation.current.x, currentRotation.current.y, currentRotation.current.z);

          // Add border to preview too
          const edges = new THREE.EdgesGeometry(geometry);
          const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5 }));
          mesh.add(line);

          previewGroupRef.current.add(mesh);
        }
      }

      // 3. Gesture Ended (Release)
      if (gesture !== GestureType.GRAB && lastGesture.current === GestureType.GRAB) {
        if (previewGroupRef.current && placedCubesGroupRef.current) {
          // Clone preview cubes to placed group
          const cubesToPlace = [...previewGroupRef.current.children];
          cubesToPlace.forEach(child => {
            const mesh = child as THREE.Mesh;
            const newMesh = mesh.clone();
            // Make solid
            const mat = newMesh.material as THREE.MeshStandardMaterial;
            mat.color.setHex(COLOR_CUBE_ACTIVE);
            mat.opacity = 1.0;
            mat.transparent = false;

            // Ensure border is also solid
            const border = newMesh.children[0] as THREE.LineSegments;
            if (border) {
              (border.material as THREE.LineBasicMaterial).opacity = 1.0;
              (border.material as THREE.LineBasicMaterial).transparent = false;
            }

            placedCubesGroupRef.current?.add(newMesh);

            placedCubesRef.current.push({
              id: Date.now() + Math.random().toString(),
              position: newMesh.position,
              color: COLOR_CUBE_ACTIVE
            });
          });

          // Clear preview
          previewGroupRef.current.clear();
        }
        anchorPosition.current = null;
      }

      lastGesture.current = gesture;
    }

    // Parallax Effect on Particles
    if (particleSystemRef.current) {
      particleSystemRef.current.rotation.y = -currentPosition.current.x * 0.1;
      particleSystemRef.current.rotation.x = currentPosition.current.y * 0.1;
    }

    rendererRef.current.render(sceneRef.current, cameraRef.current);
    animationFrameId.current = requestAnimationFrame(renderLoop);
  }, []);

  // --- MediaPipe Callback ---
  const onResults = useCallback((results: Results) => {
    setIsLoading(false);

    // Reset Hand Visuals (hide by default, show if found)
    if (hand1MeshRef.current) hand1MeshRef.current.visible = false;
    if (hand2MeshRef.current) hand2MeshRef.current.visible = false;

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      if (activeGestureRef.current !== GestureType.IDLE) {
        activeGestureRef.current = GestureType.IDLE;
        setActiveGesture(GestureType.IDLE);
      }
      return;
    }

    // Process all detected hands
    const handsData = results.multiHandLandmarks.map((landmarks, index) => {
      // Key Landmarks
      const thumbTip = landmarks[4];
      const indexTip = landmarks[8];
      const middleTip = landmarks[12];

      // Convert to World Space
      const worldIndex = normalizeLandmark(indexTip, MOVEMENT_SENSITIVITY);
      const worldThumb = normalizeLandmark(thumbTip, MOVEMENT_SENSITIVITY);

      // Calculations
      const pinchDist = calculateDistance(thumbTip, indexTip);
      const middleDist = calculateDistance(thumbTip, middleTip);

      // Pinch Center
      const pinchCenter = {
        x: (worldIndex.x + worldThumb.x) / 2,
        y: (worldIndex.y + worldThumb.y) / 2,
        z: (worldIndex.z + worldThumb.z) / 2,
      };

      // Determine Individual Gesture
      let localGesture = GestureType.IDLE;
      if (pinchDist < PINCH_THRESHOLD_MM) {
        localGesture = GestureType.GRAB;
      } else if (pinchDist < PINCH_THRESHOLD_MM * 3 && middleDist > PINCH_THRESHOLD_MM * 2) {
        localGesture = GestureType.SCALE;
      } else if (middleDist < PINCH_THRESHOLD_MM * 2 && pinchDist > PINCH_THRESHOLD_MM) {
        localGesture = GestureType.ROTATE;
      } else {
        localGesture = GestureType.RELEASE;
      }

      return {
        index,
        gesture: localGesture,
        position: pinchCenter,
        worldIndex,
        pinchDist
      };
    });

    // Update Visual Cursors
    handsData.forEach((hand, i) => {
      const mesh = i === 0 ? hand1MeshRef.current : hand2MeshRef.current;
      if (mesh) {
        mesh.position.set(hand.position.x, hand.position.y, hand.position.z);
        mesh.visible = true;
        (mesh.material as THREE.MeshBasicMaterial).opacity = hand.gesture === GestureType.GRAB ? 1.0 : 0.3;
      }
    });

    // --- Interaction Logic ---

    const grabbingHands = handsData.filter(h => h.gesture === GestureType.GRAB);
    let newGlobalGesture = GestureType.IDLE;

    // Case 1: Two-Handed Control (Cooperative Grab)
    if (grabbingHands.length === 2) {
      newGlobalGesture = GestureType.TWO_HANDED;

      const h1 = grabbingHands[0];
      const h2 = grabbingHands[1];

      // Position: Average of both hands
      targetPosition.current = calculateMidpoint(h1.position, h2.position);

      // Scale: Based on distance between hands
      const handDistance = calculateDistance(h1.position, h2.position);

      if (initialDualHandDistance.current === null) {
        initialDualHandDistance.current = handDistance;
        initialScale.current = currentScale.current;
      } else {
        // Calculate scale ratio
        const scaleFactor = handDistance / initialDualHandDistance.current;
        const newScale = initialScale.current * scaleFactor;
        targetScale.current = Math.max(0.5, Math.min(newScale, 4.0));
      }

      // Reset single hand pinch reference
      initialPinchDistance.current = null;
    }
    // Case 2: Single Hand Control
    else if (handsData.length > 0) {
      // Prioritize: Grab > Scale > Rotate
      const grabber = handsData.find(h => h.gesture === GestureType.GRAB);
      const scaler = handsData.find(h => h.gesture === GestureType.SCALE);
      const rotator = handsData.find(h => h.gesture === GestureType.ROTATE);

      if (grabber) {
        newGlobalGesture = GestureType.GRAB;
        targetPosition.current = grabber.position;

        // Reset scale/rotate refs
        initialPinchDistance.current = null;
        initialDualHandDistance.current = null;
      }
      else if (scaler) {
        newGlobalGesture = GestureType.SCALE;

        if (initialPinchDistance.current === null) {
          initialPinchDistance.current = scaler.pinchDist;
          initialScale.current = currentScale.current;
        } else {
          const delta = scaler.pinchDist - initialPinchDistance.current;
          const newScale = initialScale.current + (delta * 5);
          targetScale.current = Math.max(0.5, Math.min(newScale, 3.0));
        }
        initialDualHandDistance.current = null;
      }
      else if (rotator) {
        newGlobalGesture = GestureType.ROTATE;
        targetRotation.current = {
          x: rotator.worldIndex.y * ROTATION_SENSITIVITY,
          y: rotator.worldIndex.x * ROTATION_SENSITIVITY,
          z: 0
        };
        initialPinchDistance.current = null;
        initialDualHandDistance.current = null;
      }
      else {
        newGlobalGesture = GestureType.RELEASE;
        initialPinchDistance.current = null;
        initialDualHandDistance.current = null;
      }
    }

    // Update Refs and State
    if (activeGestureRef.current !== newGlobalGesture) {
      activeGestureRef.current = newGlobalGesture;
      setActiveGesture(newGlobalGesture);
    }

  }, []);

  // --- Setup Effects ---

  useEffect(() => {
    initThreeJS();
    // Start Render Loop immediately
    animationFrameId.current = requestAnimationFrame(renderLoop);

    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;
      rendererRef.current.setSize(width, height);
      cameraRef.current.aspect = width / height;
      cameraRef.current.updateProjectionMatrix();
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId.current);
    };
  }, [initThreeJS, renderLoop]);

  useEffect(() => {
    if (!videoRef.current) return;

    const hands = new Hands({
      locateFile: (file) => {
        // Explicit version matching the importmap to avoid mismatches
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`;
      },
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    hands.onResults(onResults);

    const camera = new Camera(videoRef.current, {
      onFrame: async () => {
        if (videoRef.current) {
          try {
            await hands.send({ image: videoRef.current });
          } catch (e) {
            console.error("MediaPipe Error:", e);
          }
        }
      },
      width: 640,
      height: 480,
    });

    camera.start().catch(err => {
      console.error("Camera access error:", err);
      setIsLoading(false); // Stop loading spinner so they can see if something else is wrong
    });

    return () => {
      camera.stop();
      hands.close();
    };
  }, [onResults]);


  return (
    <div ref={containerRef} className="relative w-full h-full bg-slate-900 overflow-hidden">
      {/* Hidden Video Input */}
      <video
        ref={videoRef}
        className="absolute top-0 left-0 w-32 h-24 object-cover opacity-0 pointer-events-none"
        playsInline
      />

      {/* Main Output Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full outline-none" />

      {/* UI Overlay */}
      <GestureInfo currentGesture={activeGesture} />

      {/* Loading State */}
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 z-50">
          <div className="text-center">
            <div className="w-16 h-16 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <h3 className="text-xl text-white font-semibold">Initializing Vision Engine...</h3>
            <p className="text-slate-400 mt-2">Please allow camera access.</p>
          </div>
        </div>
      )}

      {/* Debug/Self-View (Mirrored) */}
      <div className="absolute bottom-4 right-4 w-48 h-36 bg-black rounded-lg overflow-hidden border-2 border-slate-700 shadow-lg">
        <p className="absolute top-2 left-2 text-xs text-white/50 z-10">Input Feed</p>
        <style>{`
            video {
                display: block !important;
                position: absolute !important;
                bottom: 1rem !important;
                right: 1rem !important;
                top: auto !important;
                left: auto !important;
                width: 12rem !important;
                height: 9rem !important;
                opacity: 0.8 !important;
                border-radius: 0.5rem;
                transform: scaleX(-1);
                z-index: 40;
            }
         `}</style>
      </div>
    </div>
  );
};

export default SceneController;