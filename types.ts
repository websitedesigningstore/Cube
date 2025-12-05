export enum GestureType {
  IDLE = 'IDLE',
  GRAB = 'GRAB',
  SCALE = 'SCALE',
  ROTATE = 'ROTATE',
  RELEASE = 'RELEASE',
  TWO_HANDED = 'TWO_HANDED',
}

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface GestureState {
  type: GestureType;
  pinchDistance: number;
  handCenter: Vector3;
  indexTip: Vector3;
}

export interface AppConfig {
  showDebug: boolean;
  smoothingFactor: number;
  sensitivity: number;
}

export interface PlacedCube {
  id: string;
  position: Vector3;
  color: number;
}