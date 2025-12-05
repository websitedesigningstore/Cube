import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ARButton } from 'three/examples/jsm/webxr/ARButton';
import { PlacedCube } from '../types';

const CUBE_DEFAULT_SIZE = 0.05; // 5cm cubes for AR
const COLOR_CUBE_ACTIVE = 0xffffff;
const COLOR_BORDER = 0x3b82f6;
const COLOR_DELETE = 0xff0000;

export const ARSceneController: React.FC = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isARSupported, setIsARSupported] = useState(false);
    const [statusText, setStatusText] = useState("Initializing AR...");

    // Three.js Refs
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const reticleRef = useRef<THREE.Mesh | null>(null);
    const worldGroupRef = useRef<THREE.Group | null>(null); // The root of our placed content

    // State Refs
    const isPlacedRef = useRef(false);
    const hitTestSourceRef = useRef<XRHitTestSource | null>(null);
    const hitTestSourceRequestedRef = useRef(false);

    // Building State
    const placedCubesRef = useRef<PlacedCube[]>([]);
    const placedCubesGroupRef = useRef<THREE.Group | null>(null);
    const previewGroupRef = useRef<THREE.Group | null>(null);
    const highlightMeshRef = useRef<THREE.Mesh | null>(null);

    const anchorPosition = useRef<THREE.Vector3 | null>(null);
    const extrusionNormal = useRef<THREE.Vector3 | null>(null);
    const isDragging = useRef(false);

    const raycaster = useRef(new THREE.Raycaster());
    const touchPos = useRef(new THREE.Vector2());

    useEffect(() => {
        if (!containerRef.current) return;

        // 1. Setup Scene
        const scene = new THREE.Scene();
        sceneRef.current = scene;

        const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);
        cameraRef.current = camera;

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.xr.enabled = true;
        containerRef.current.appendChild(renderer.domElement);
        rendererRef.current = renderer;

        // 2. Lights
        const light = new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1);
        light.position.set(0.5, 1, 0.25);
        scene.add(light);

        // 3. World Group (Everything we build goes here)
        const worldGroup = new THREE.Group();
        worldGroup.visible = false; // Hidden until placed
        scene.add(worldGroup);
        worldGroupRef.current = worldGroup;

        // 4. Reticle (For placement)
        const reticle = new THREE.Mesh(
            new THREE.RingGeometry(0.15, 0.2, 32).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        reticle.matrixAutoUpdate = false;
        reticle.visible = false;
        scene.add(reticle);
        reticleRef.current = reticle;

        // 5. Building Groups (Inside World Group)
        const placedGroup = new THREE.Group();
        worldGroup.add(placedGroup);
        placedCubesGroupRef.current = placedGroup;

        const previewGroup = new THREE.Group();
        worldGroup.add(previewGroup);
        previewGroupRef.current = previewGroup;

        const highlightGeo = new THREE.PlaneGeometry(CUBE_DEFAULT_SIZE, CUBE_DEFAULT_SIZE);
        const highlightMat = new THREE.MeshBasicMaterial({ color: COLOR_BORDER, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
        const highlightMesh = new THREE.Mesh(highlightGeo, highlightMat);
        highlightMesh.visible = false;
        worldGroup.add(highlightMesh);
        highlightMeshRef.current = highlightMesh;

        // 6. AR Button
        if ('xr' in navigator) {
            // @ts-ignore - navigator.xr types might be missing
            navigator.xr.isSessionSupported('immersive-ar').then((supported: boolean) => {
                setIsARSupported(supported);
                if (supported) {
                    setStatusText("AR Supported. Click 'Start AR' below.");
                    const button = ARButton.createButton(renderer, {
                        requiredFeatures: ['hit-test'],
                        optionalFeatures: ['dom-overlay'],
                        domOverlay: { root: document.body }
                    });
                    document.body.appendChild(button);
                } else {
                    setStatusText("WebXR AR not supported on this device.");
                }
            });
        } else {
            setStatusText("WebXR not available.");
        }

        // 7. Render Loop
        renderer.setAnimationLoop((timestamp, frame) => {
            if (frame) {
                const referenceSpace = renderer.xr.getReferenceSpace();
                const session = renderer.xr.getSession();

                if (hitTestSourceRequestedRef.current === false && session && referenceSpace) {
                    session.requestReferenceSpace('viewer').then((referenceSpace) => {
                        session.requestHitTestSource({ space: referenceSpace }).then((source) => {
                            hitTestSourceRef.current = source;
                        });
                    });
                    session.addEventListener('end', () => {
                        hitTestSourceRequestedRef.current = false;
                        hitTestSourceRef.current = null;
                    });
                    hitTestSourceRequestedRef.current = true;
                }

                if (hitTestSourceRef.current && referenceSpace) {
                    const hitTestResults = frame.getHitTestResults(hitTestSourceRef.current);
                    if (hitTestResults.length > 0) {
                        const hit = hitTestResults[0];
                        const pose = hit.getPose(referenceSpace);

                        if (pose && reticleRef.current) {
                            reticleRef.current.visible = true;
                            reticleRef.current.matrix.fromArray(pose.transform.matrix);
                        }
                    } else {
                        if (reticleRef.current) reticleRef.current.visible = false;
                    }
                }
            }

            renderer.render(scene, camera);
        });

        // 8. Interaction Listeners (Touch)
        // We attach these to the window/body because in AR dom-overlay, the canvas might be behind?
        // Actually, with domOverlay: { root: document.body }, the standard DOM events should work.

        const handleTouchStart = (e: TouchEvent) => {
            if (!isPlacedRef.current) {
                // Placement Logic
                if (reticleRef.current && reticleRef.current.visible && worldGroupRef.current) {
                    // Place world at reticle position
                    const position = new THREE.Vector3();
                    const quaternion = new THREE.Quaternion();
                    const scale = new THREE.Vector3();
                    reticleRef.current.matrix.decompose(position, quaternion, scale);

                    // Apply Offset (Slightly upper)
                    position.y += 0.2;

                    worldGroupRef.current.position.copy(position);
                    worldGroupRef.current.quaternion.copy(quaternion);
                    worldGroupRef.current.visible = true;

                    isPlacedRef.current = true;
                    reticleRef.current.visible = false; // Hide reticle after placement

                    // Add initial cube
                    addCube(new THREE.Vector3(0, 0, 0));
                }
            } else {
                // Building Logic
                if (e.touches.length > 0) {
                    updateTouchPos(e.touches[0]);
                    handleInteractionStart();
                }
            }
        };

        const handleTouchMove = (e: TouchEvent) => {
            if (isPlacedRef.current && e.touches.length > 0) {
                updateTouchPos(e.touches[0]);
                handleInteractionMove();
            }
        };

        const handleTouchEnd = () => {
            if (isPlacedRef.current) {
                handleInteractionEnd();
            }
        };

        window.addEventListener('touchstart', handleTouchStart);
        window.addEventListener('touchmove', handleTouchMove);
        window.addEventListener('touchend', handleTouchEnd);

        return () => {
            window.removeEventListener('touchstart', handleTouchStart);
            window.removeEventListener('touchmove', handleTouchMove);
            window.removeEventListener('touchend', handleTouchEnd);
            renderer.setAnimationLoop(null);
            // Clean up AR button if needed, but it's usually appended to body
        };
    }, []);

    // --- Helpers ---
    const updateTouchPos = (touch: Touch) => {
        touchPos.current.x = (touch.clientX / window.innerWidth) * 2 - 1;
        touchPos.current.y = -(touch.clientY / window.innerHeight) * 2 + 1;
    };

    const addCube = (pos: THREE.Vector3) => {
        if (!placedCubesGroupRef.current) return;

        const geometry = new THREE.BoxGeometry(CUBE_DEFAULT_SIZE, CUBE_DEFAULT_SIZE, CUBE_DEFAULT_SIZE);
        const material = new THREE.MeshStandardMaterial({
            color: COLOR_CUBE_ACTIVE,
            roughness: 0.1,
            metalness: 0.1
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.copy(pos);

        const edges = new THREE.EdgesGeometry(geometry);
        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: COLOR_BORDER, linewidth: 2 }));
        mesh.add(line);

        placedCubesGroupRef.current.add(mesh);
    };

    const getIntersect = () => {
        if (!worldGroupRef.current || !cameraRef.current || !placedCubesGroupRef.current) return null;

        // Raycast needs to account for World Group transformation
        // Raycaster works in World Space.
        // Our cubes are children of WorldGroup.
        // So their world positions are correct.

        raycaster.current.setFromCamera(touchPos.current, cameraRef.current);
        const intersects = raycaster.current.intersectObjects(placedCubesGroupRef.current.children, false);
        return intersects.length > 0 ? intersects[0] : null;
    };

    const handleInteractionStart = () => {
        const intersect = getIntersect();
        if (intersect && intersect.face) {
            isDragging.current = true;

            // Anchor is the center of the clicked block (in local space of WorldGroup? No, intersect.object.position is local to parent)
            // We need to work in the local space of the WorldGroup for building logic

            anchorPosition.current = intersect.object.position.clone();
            extrusionNormal.current = intersect.face.normal.clone();
        }
    };

    const handleInteractionMove = () => {
        if (isDragging.current && anchorPosition.current && extrusionNormal.current && previewGroupRef.current && cameraRef.current && worldGroupRef.current) {
            // --- Extrusion Logic (Adapted for AR) ---
            // We need to raycast against a virtual plane in World Space

            raycaster.current.setFromCamera(touchPos.current, cameraRef.current);
            const ray = raycaster.current.ray;

            // Transform Anchor/Normal to World Space for calculation
            const anchorWorld = anchorPosition.current.clone().applyMatrix4(worldGroupRef.current.matrixWorld);
            const normalWorld = extrusionNormal.current.clone().transformDirection(worldGroupRef.current.matrixWorld);

            // Create plane for dragging
            const planeNormal = new THREE.Vector3();
            // Heuristic: Plane facing camera roughly
            planeNormal.copy(cameraRef.current.position).sub(anchorWorld).normalize();

            const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, anchorWorld);
            const target = new THREE.Vector3();
            ray.intersectPlane(plane, target);

            if (target) {
                // Project target back to Local Space (Axis Line)
                // Vector from AnchorWorld to Target
                const v = new THREE.Vector3().subVectors(target, anchorWorld);
                const dist = v.dot(normalWorld); // Distance along normal

                const snapSize = CUBE_DEFAULT_SIZE;
                const count = Math.round(dist / snapSize);

                // Update Preview
                while (previewGroupRef.current.children.length > 0) {
                    previewGroupRef.current.remove(previewGroupRef.current.children[0]);
                }

                // Reset highlights
                if (placedCubesGroupRef.current) {
                    placedCubesGroupRef.current.children.forEach((child: any) => {
                        if (child.userData.originalMaterial) {
                            child.material = child.userData.originalMaterial;
                            delete child.userData.originalMaterial;
                        }
                    });
                }

                if (count > 0) {
                    // Add Mode
                    for (let i = 1; i <= count; i++) {
                        const pos = anchorPosition.current.clone().add(extrusionNormal.current.clone().multiplyScalar(i * snapSize));

                        const geometry = new THREE.BoxGeometry(snapSize, snapSize, snapSize);
                        const material = new THREE.MeshBasicMaterial({ color: COLOR_BORDER, transparent: true, opacity: 0.2 });
                        const mesh = new THREE.Mesh(geometry, material);
                        mesh.position.copy(pos);
                        const edges = new THREE.EdgesGeometry(geometry);
                        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: COLOR_BORDER }));
                        mesh.add(line);
                        previewGroupRef.current.add(mesh);
                    }
                } else if (count <= 0) {
                    // Delete Mode
                    const numCubesToDelete = Math.abs(count) + 1;
                    for (let i = 0; i < numCubesToDelete; i++) {
                        const targetPos = anchorPosition.current.clone().sub(extrusionNormal.current.clone().multiplyScalar(i * snapSize));
                        const block = placedCubesGroupRef.current?.children.find(child =>
                            child.position.distanceTo(targetPos) < snapSize * 0.5
                        ) as THREE.Mesh;

                        if (block && !block.userData.originalMaterial) {
                            block.userData.originalMaterial = block.material;
                            block.material = new THREE.MeshStandardMaterial({
                                color: COLOR_DELETE, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.8
                            });
                        }
                    }
                }
            }
        } else {
            // Hover Logic (Optional for Touch, but good for feedback if dragging finger)
            // ...
        }
    };

    const handleInteractionEnd = () => {
        if (isDragging.current) {
            isDragging.current = false;

            if (previewGroupRef.current && placedCubesGroupRef.current) {
                if (previewGroupRef.current.children.length > 0) {
                    // Add
                    const cubesToPlace = [...previewGroupRef.current.children];
                    cubesToPlace.forEach(child => {
                        const mesh = child as THREE.Mesh;
                        addCube(mesh.position.clone());
                    });
                    previewGroupRef.current.clear();
                } else {
                    // Delete
                    const blocksToRemove: THREE.Object3D[] = [];
                    placedCubesGroupRef.current.children.forEach((child: any) => {
                        if (child.userData.originalMaterial) {
                            blocksToRemove.push(child);
                        }
                    });
                    blocksToRemove.forEach(block => placedCubesGroupRef.current?.remove(block));
                }
            }
            anchorPosition.current = null;
            extrusionNormal.current = null;
        }
    };

    return (
        <div ref={containerRef} className="relative w-full h-full bg-slate-900">
            {!isARSupported && (
                <div className="absolute inset-0 flex items-center justify-center text-white text-center p-4">
                    <div>
                        <h2 className="text-xl font-bold mb-2">AR Not Available</h2>
                        <p>{statusText}</p>
                        <p className="text-sm text-slate-400 mt-4">Try opening this on an Android phone with Chrome.</p>
                    </div>
                </div>
            )}
            <div className="absolute top-4 left-4 text-white bg-black/50 p-2 rounded pointer-events-none">
                <p>1. Find floor (Reticle)</p>
                <p>2. Tap to Place</p>
                <p>3. Drag to Build/Delete</p>
            </div>
        </div>
    );
};
