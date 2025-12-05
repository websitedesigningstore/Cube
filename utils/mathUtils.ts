import { Vector3, HandLandmark } from '../types';

export const calculateDistance = (p1: HandLandmark | Vector3, p2: HandLandmark | Vector3): number => {
  const dx = p1.x - p2.x;
  const dy = p1.y - p2.y;
  const dz = p1.z - p2.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

export const calculateMidpoint = (p1: Vector3, p2: Vector3): Vector3 => {
  return {
    x: (p1.x + p2.x) / 2,
    y: (p1.y + p2.y) / 2,
    z: (p1.z + p2.z) / 2,
  };
};

export const lerp = (start: number, end: number, factor: number): number => {
  return start + (end - start) * factor;
};

export const lerpVector3 = (start: Vector3, end: Vector3, factor: number): Vector3 => {
  return {
    x: lerp(start.x, end.x, factor),
    y: lerp(start.y, end.y, factor),
    z: lerp(start.z, end.z, factor),
  };
};

export const mapRange = (value: number, inMin: number, inMax: number, outMin: number, outMax: number): number => {
  return ((value - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
};

export const normalizeLandmark = (landmark: HandLandmark, sensitivity: number): Vector3 => {
  // MediaPipe returns x,y in [0,1]. z is relative depth.
  // We center it (0.5 becomes 0) and flip Y because 3D world Y is up, screen Y is down.
  return {
    x: -(landmark.x - 0.5) * sensitivity, // Flipped X for mirror effect
    y: -(landmark.y - 0.5) * sensitivity,
    z: -landmark.z * sensitivity, // Z needs calibration based on usage
  };
};