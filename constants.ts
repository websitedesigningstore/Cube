// Sensitivity and Thresholds
export const PINCH_THRESHOLD_MM = 0.05; // Normalized distance (approx 5cm relative to frame)
export const RELEASE_THRESHOLD_MM = 0.08;
export const ROTATION_SENSITIVITY = 5.0;
export const MOVEMENT_SENSITIVITY = 8.0; // Multiplier for screen-to-world mapping

// Smoothing (Exponential Moving Average)
// Alpha: 0.0 = no change, 1.0 = instant change
export const SMOOTHING_FACTOR_POSITION = 0.15; 
export const SMOOTHING_FACTOR_SCALE = 0.1;
export const SMOOTHING_FACTOR_ROTATION = 0.1;

// 3D Scene Config
export const CUBE_DEFAULT_SIZE = 1.5;
export const CUBE_MIN_SCALE = 0.5;
export const CUBE_MAX_SCALE = 3.0;
export const CAMERA_Z_POSITION = 5;

// Colors
export const COLOR_CUBE_DEFAULT = 0x6366f1; // Indigo 500
export const COLOR_CUBE_ACTIVE = 0xec4899; // Pink 500
export const COLOR_BG = 0x0f172a; // Slate 900