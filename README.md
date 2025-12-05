# Hand Gesture Cube Demo (BoxelXR Style)

A 3D voxel building application inspired by BoxelXR, featuring Hand Tracking, Mouse Interaction, and WebXR AR modes.

## Features

### 1. Hand Gesture Mode (Default)
-   **Build**: Pinch and Pull to extrude blocks.
-   **Delete**: Pinch and Push to remove blocks.
-   **Visuals**: White blocks with Blue edges.
-   **Powered by**: MediaPipe Hands.

### 2. Mouse Mode
-   **Build**: Left-Click + Drag Out.
-   **Delete**: Left-Click + Drag In.
-   **Look**: Right-Click + Drag.
-   **Zoom**: Scroll.

### 3. WebXR AR Mode (Mobile)
-   **Place**: Tap to place the grid on a real-world surface.
-   **Interact**: Touch & Drag to build/delete (same as Mouse Mode).
-   **Requirements**: Android phone with Chrome.

## Switching Modes

The app currently defaults to **AR Mode**. To switch modes, edit `App.tsx`:

1.  **Open `App.tsx`**.
2.  **Uncomment the mode you want** and comment out the others:

```tsx
// import { SceneController } from './components/SceneController'; // Hand Gesture
// import { MouseSceneController } from './components/MouseSceneController'; // Mouse
import { ARSceneController } from './components/ARSceneController'; // AR (Current)

function App() {
  return (
    <main className="w-screen h-screen flex flex-col">
      <ARSceneController /> 
      {/* <SceneController /> */}
      {/* <MouseSceneController /> */}
    </main>
  );
}
```

## Getting Started

1.  **Install Dependencies**:
    ```bash
    npm install
    ```

2.  **Run Locally**:
    ```bash
    npm run dev
    ```
    Open `http://localhost:3000` in your browser.

## Deployment

This project is ready for deployment on **Vercel** or **GitHub Pages**.
**Note**: HTTPS is required for Camera and WebXR features.

## Tech Stack
-   React + Vite
-   Three.js (@react-three/fiber)
-   MediaPipe Hands
-   WebXR
