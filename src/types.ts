// ─── Project ─────────────────────────────────────────────────────────────────

export interface ProjectInfo {
  name: string;
  path: string;
  numItems: number;
  isDirty: boolean;
}

// ─── Composition ──────────────────────────────────────────────────────────────

export interface CompositionSettings {
  name: string;
  width: number;
  height: number;
  pixelAspect?: number;
  frameRate: number;
  duration: number; // seconds
  backgroundColor?: [number, number, number]; // 0–1 range
}

export interface CompositionInfo extends CompositionSettings {
  id: number;
  numLayers: number;
  currentTime: number;
}

// ─── Layer ────────────────────────────────────────────────────────────────────

export type LayerType = 'solid' | 'text' | 'shape' | 'null' | 'footage' | 'adjustment' | 'camera' | 'light';

export interface LayerBaseOptions {
  name?: string;
  startTime?: number;
  duration?: number;
  position?: [number, number] | [number, number, number];
  scale?: [number, number] | [number, number, number];
  rotation?: number;
  opacity?: number;
  solo?: boolean;
  shy?: boolean;
  locked?: boolean;
  parentIndex?: number;
  blendingMode?: string;
}

export interface SolidLayerOptions extends LayerBaseOptions {
  color: [number, number, number]; // 0–1 range
  width?: number;
  height?: number;
}

export interface TextLayerOptions extends LayerBaseOptions {
  text: string;
  fontSize?: number;
  fontFamily?: string;
  fillColor?: [number, number, number];
  strokeColor?: [number, number, number];
  strokeWidth?: number;
  justification?: 'left' | 'center' | 'right';
}

export interface FootageLayerOptions extends LayerBaseOptions {
  footagePath: string;
}

export interface LayerInfo {
  index: number;
  name: string;
  type: LayerType;
  startTime: number;
  inPoint: number;
  outPoint: number;
  enabled: boolean;
  solo: boolean;
  shy: boolean;
  locked: boolean;
  parentIndex: number | null;
}

// ─── Keyframe ─────────────────────────────────────────────────────────────────

export type EasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'hold';

export interface KeyframeInfo {
  index: number;
  time: number;
  value: unknown;
  interpolationType: EasingType;
}

// ─── Render ───────────────────────────────────────────────────────────────────

export interface RenderOptions {
  outputPath: string;
  renderSettings?: string;
  outputModule?: string;
  startTime?: number;
  endTime?: number;
}

export interface RenderQueueItemInfo {
  index: number;
  compName: string;
  outputPath: string;
  status: 'queued' | 'rendering' | 'done' | 'failed' | 'stopped';
}

// ─── Batch ────────────────────────────────────────────────────────────────────

export interface BatchRenderItem {
  compName: string;
  outputPath: string;
  renderSettings?: string;
  outputModule?: string;
}

export interface BatchSettingsItem {
  compName: string;
  settings: Partial<CompositionSettings>;
}

// ─── AE Runner ────────────────────────────────────────────────────────────────

export interface ScriptResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface AERenderOptions {
  projectPath: string;
  compName?: string;
  outputPath?: string;
  renderSettings?: string;
  outputModule?: string;
  startFrame?: number;
  endFrame?: number;
}
