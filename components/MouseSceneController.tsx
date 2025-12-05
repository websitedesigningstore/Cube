import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { PlacedCube } from '../types';

const CUBE_DEFAULT_SIZE = 1;
const COLOR_CUBE_ACTIVE = 0xffffff; // White
const COLOR_BORDER = 0x3b82f6; // Blue
const COLOR_DELETE = 0xff0000; // Red for deletion

export const MouseSceneController: React.FC = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);

    // State
    const placedCubesRef = useRef<PlacedCube[]>([]);
    const placedCubesGroupRef = useRef<THREE.Group | null>(null);
    const previewGroupRef = useRef<THREE.Group | null>(null);
    const highlightMeshRef = useRef<THREE.Mesh | null>(null);

    const anchorPosition = useRef<THREE.Vector3 | null>(null);
    const extrusionNormal = useRef<THREE.Vector3 | null>(null);
    const isDragging = useRef(false);

    const raycaster = useRef(new THREE.Raycaster());
    const mouse = useRef(new THREE.Vector2());

    useEffect(() => {
        if (!containerRef.current || !canvasRef.current) return;

        // --- Init Three.js ---
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x111827); // Dark background
        scene.fog = new THREE.Fog(0x111827, 10, 50);
        sceneRef.current = scene;

        const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.position.set(5, 5, 5);
        camera.lookAt(0, 0, 0);
        cameraRef.current = camera;

        const renderer = new THREE.WebGLRenderer({
            canvas: canvasRef.current,
            alpha: true,
            antialias: true
        });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(window.devicePixelRatio);
        rendererRef.current = renderer;

        // Controls
        const controls = new OrbitControls(camera, canvasRef.current);
        controls.enableDamping = true;
        controls.mouseButtons = {
            LEFT: THREE.MOUSE.ROTATE, // Default rotate
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.PAN
        };
        // We will override LEFT click for interaction, so maybe use RIGHT for rotate?
        // User requested: Right Click + Drag -> Rotate. Left Click -> Extrude.
        controls.mouseButtons = {
            LEFT: null as any, // Disable default left drag
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.ROTATE
        };
        controlsRef.current = controls;

        // Lights
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        scene.add(ambientLight);
        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(5, 10, 7);
        scene.add(dirLight);

        // Groups
        const placedGroup = new THREE.Group();
        scene.add(placedGroup);
        placedCubesGroupRef.current = placedGroup;

        const previewGroup = new THREE.Group();
        scene.add(previewGroup);
        previewGroupRef.current = previewGroup;

        // Grid
        const gridHelper = new THREE.GridHelper(20, 20, 0x444444, 0x222222);
        gridHelper.position.y = -CUBE_DEFAULT_SIZE / 2;
        scene.add(gridHelper);

        // Highlight Plane
        const highlightGeo = new THREE.PlaneGeometry(CUBE_DEFAULT_SIZE, CUBE_DEFAULT_SIZE);
        const highlightMat = new THREE.MeshBasicMaterial({ color: COLOR_BORDER, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
        const highlightMesh = new THREE.Mesh(highlightGeo, highlightMat);
        highlightMesh.visible = false;
        scene.add(highlightMesh);
        highlightMeshRef.current = highlightMesh;

        // Initial Cube
        addCube(new THREE.Vector3(0, 0, 0));

        // --- Animation Loop ---
        const animate = () => {
            requestAnimationFrame(animate);
            controls.update();
            renderer.render(scene, camera);
        };
        animate();

        // --- Resize Handler ---
        const handleResize = () => {
            if (!cameraRef.current || !rendererRef.current) return;
            cameraRef.current.aspect = window.innerWidth / window.innerHeight;
            cameraRef.current.updateProjectionMatrix();
            rendererRef.current.setSize(window.innerWidth, window.innerHeight);
        };
        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            renderer.dispose();
        };
    }, []);

    // --- Helpers ---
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
        placedCubesRef.current.push({
            id: Date.now().toString() + Math.random(),
            position: pos,
            color: COLOR_CUBE_ACTIVE
        });
    };

    // --- Interaction Handlers ---
    const getIntersect = () => {
        if (!sceneRef.current || !cameraRef.current || !placedCubesGroupRef.current) return null;
        raycaster.current.setFromCamera(mouse.current, cameraRef.current);
        const intersects = raycaster.current.intersectObjects(placedCubesGroupRef.current.children, false);
        return intersects.length > 0 ? intersects[0] : null;
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!canvasRef.current) return;

        // Update mouse coordinates
        const rect = canvasRef.current.getBoundingClientRect();
        mouse.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        if (isDragging.current && anchorPosition.current && extrusionNormal.current && previewGroupRef.current) {
            // --- Extrusion Logic ---
            // Project mouse ray to the axis line
            if (!cameraRef.current) return;
            raycaster.current.setFromCamera(mouse.current, cameraRef.current);

            // Create a plane that contains the axis and faces the camera? 
            // Or just find closest point on ray to the axis line.
            // Simpler: Intersect with a plane perpendicular to the camera, passing through anchor?
            // Let's try: Intersect with a plane defined by the anchor and the extrusion axis?

            // Actually, we just need to find how far along the normal we are.
            // Let's intersect with a plane perpendicular to the view, or just a plane defined by the normal?
            // If normal is Y (Up), we want to intersect with a vertical plane? No.

            // Best approach for 3D dragging:
            // 1. Define a plane passing through Anchor, parallel to camera view direction?
            // 2. Or simply: Project mouse ray onto the line defined by Anchor + Normal.

            const ray = raycaster.current.ray;
            const anchor = anchorPosition.current;
            const normal = extrusionNormal.current;

            // Find point on ray closest to the axis line
            // Line 1: ray.origin + t * ray.direction
            // Line 2: anchor + s * normal
            // We want 's'.

            // Vector math to find closest points on two skew lines
            const p1 = ray.origin;
            const d1 = ray.direction;
            const p2 = anchor;
            const d2 = normal;

            // n = d1 x d2
            const n = new THREE.Vector3().crossVectors(d1, d2);
            const n2 = new THREE.Vector3().crossVectors(d2, n);

            // s = dot(p1 - p2, n2) / dot(d1, n2) ?
            // Standard formula for closest point on line 2 to line 1

            // Simplified: Just use a plane interaction if axis is aligned.
            // If axis is Y, intersect with a vertical plane facing camera.

            // Let's use a virtual plane for intersection
            const planeNormal = new THREE.Vector3();
            if (Math.abs(normal.y) > 0.9) {
                // Vertical axis -> Plane facing camera (roughly)
                planeNormal.copy(cameraRef.current.position).sub(anchor).setY(0).normalize();
            } else {
                // Horizontal axis -> Horizontal plane? Or Vertical?
                planeNormal.set(0, 1, 0); // Up plane usually works for horizontal dragging
            }

            const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, anchor);
            const target = new THREE.Vector3();
            ray.intersectPlane(plane, target);

            if (target) {
                // Project target onto the axis
                const v = new THREE.Vector3().subVectors(target, anchor);
                const dist = v.dot(normal); // Distance along normal

                const snapSize = CUBE_DEFAULT_SIZE;
                const count = Math.round(dist / snapSize);

                // Update Preview
                while (previewGroupRef.current.children.length > 0) {
                    previewGroupRef.current.remove(previewGroupRef.current.children[0]);
                }

                // Only extrude if count != 0
                if (count !== 0) {
                    const numCubes = Math.abs(count);
                    const dir = Math.sign(count);

                    for (let i = 1; i <= numCubes; i++) {
                        const pos = anchor.clone().add(normal.clone().multiplyScalar(i * dir * snapSize));

                        const geometry = new THREE.BoxGeometry(snapSize, snapSize, snapSize);
                        const material = new THREE.MeshBasicMaterial({
                            color: COLOR_BORDER,
                            transparent: true,
                            opacity: 0.2
                        });
                        const mesh = new THREE.Mesh(geometry, material);
                        mesh.position.copy(pos);

                        const edges = new THREE.EdgesGeometry(geometry);
                        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: COLOR_BORDER }));
                        mesh.add(line);

                        previewGroupRef.current.add(mesh);
                    }
                }
            }

        } else {
            // --- Hover Logic ---
            const intersect = getIntersect();
            if (intersect && highlightMeshRef.current) {
                highlightMeshRef.current.visible = true;

                const normal = intersect.face?.normal;
                if (normal) {
                    // Transform normal to world space if object is rotated (cubes aren't, but good practice)
                    // intersect.object.getWorldDirection? No, face.normal is local.
                    // Since cubes are axis aligned and not rotated, local normal is fine.

                    const pos = intersect.object.position.clone();
                    const offset = normal.clone().multiplyScalar(CUBE_DEFAULT_SIZE / 2 + 0.01);
                    highlightMeshRef.current.position.copy(pos).add(offset);

                    // Rotate plane
                    if (Math.abs(normal.y) > 0.9) highlightMeshRef.current.rotation.set(-Math.PI / 2, 0, 0);
                    else if (Math.abs(normal.x) > 0.9) highlightMeshRef.current.rotation.set(0, Math.PI / 2, 0);
                    else highlightMeshRef.current.rotation.set(0, 0, 0);
                }
            } else if (highlightMeshRef.current) {
                highlightMeshRef.current.visible = false;
            }
        }
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        if (e.button !== 0) return; // Only Left Click

        const intersect = getIntersect();
        if (intersect && intersect.face) {
            isDragging.current = true;
            controlsRef.current!.enabled = false; // Disable camera controls while dragging

            const normal = intersect.face.normal.clone();
            // Anchor is the center of the clicked block
            anchorPosition.current = intersect.object.position.clone();
            extrusionNormal.current = normal;
        }
    };

    const handleMouseUp = () => {
        if (isDragging.current) {
            isDragging.current = false;
            controlsRef.current!.enabled = true;

            // Commit Preview
            if (previewGroupRef.current && placedCubesGroupRef.current) {
                const cubesToPlace = [...previewGroupRef.current.children];
                cubesToPlace.forEach(child => {
                    const mesh = child as THREE.Mesh;
                    addCube(mesh.position.clone());
                });
                previewGroupRef.current.clear();
            }

            anchorPosition.current = null;
            extrusionNormal.current = null;
        }
    };

    return (
        <div ref={containerRef} className="relative w-full h-full bg-gray-900">
            <canvas
                ref={canvasRef}
                className="block w-full h-full outline-none cursor-crosshair"
                onMouseMove={handleMouseMove}
                onMouseDown={handleMouseDown}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
            />

            <div className="absolute top-4 left-4 bg-slate-800/80 p-4 rounded-lg text-white pointer-events-none select-none">
                <h2 className="font-bold text-lg mb-2">Mouse Mode</h2>
                <ul className="text-sm space-y-1 text-slate-300">
                    <li>🖱️ <span className="text-indigo-400 font-medium">Left Click + Drag</span> to Build</li>
                    <li>🖱️ <span className="text-indigo-400 font-medium">Right Click + Drag</span> to Rotate</li>
                    <li>🖱️ <span className="text-indigo-400 font-medium">Scroll</span> to Zoom</li>
                </ul>
            </div>
        </div>
    );
};
