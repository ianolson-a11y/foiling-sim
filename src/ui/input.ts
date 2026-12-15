import type { BoatInput } from '../sim/physics';

/** Mutable control surface shared by keyboard and touch. Read once per sim tick. */
export interface Controls {
  left: boolean;
  right: boolean;
  fine: boolean;
  sheetIn: boolean;
  sheetOut: boolean;
  rideUp: boolean;
  rideDown: boolean;
  autoTrim: boolean;
}

export function createControls(): Controls {
  return {
    left: false,
    right: false,
    fine: false,
    sheetIn: false,
    sheetOut: false,
    rideUp: false,
    rideDown: false,
    autoTrim: true,
  };
}

export function toBoatInput(c: Controls): BoatInput {
  const steerMag = c.fine ? 0.3 : 1;
  return {
    steer: (c.right ? steerMag : 0) - (c.left ? steerMag : 0),
    sheet: (c.sheetOut ? 1 : 0) - (c.sheetIn ? 1 : 0),
    ride: (c.rideUp ? 1 : 0) - (c.rideDown ? 1 : 0),
    autoTrim: c.autoTrim,
  };
}

export type KeyAction =
  | 'left'
  | 'right'
  | 'fine'
  | 'sheetIn'
  | 'sheetOut'
  | 'rideUp'
  | 'rideDown'
  | 'toggleTrim'
  | 'pause'
  | 'restart'
  | 'zoomIn'
  | 'zoomOut'
  | 'overview'
  | 'debug';

export const KEYMAP: Record<string, KeyAction> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ShiftLeft: 'fine',
  ShiftRight: 'fine',
  ArrowUp: 'sheetIn',
  KeyW: 'sheetIn',
  ArrowDown: 'sheetOut',
  KeyS: 'sheetOut',
  KeyE: 'rideUp',
  KeyQ: 'rideDown',
  KeyT: 'toggleTrim',
  KeyP: 'pause',
  Space: 'pause',
  KeyR: 'restart',
  Equal: 'zoomIn',
  KeyX: 'zoomIn',
  Minus: 'zoomOut',
  KeyZ: 'zoomOut',
  KeyV: 'overview',
  KeyI: 'debug',
};
