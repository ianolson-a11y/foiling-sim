import type { PointerEvent } from 'react';
import type { Controls } from './input';

type HoldKey = 'left' | 'right' | 'sheetIn' | 'sheetOut' | 'rideUp' | 'rideDown';

function Hold({ controls, k, label, className, onPress }: {
  controls: Controls;
  k: HoldKey;
  label: string;
  className?: string;
  onPress?: () => void;
}) {
  const set = (v: boolean) => (e: PointerEvent) => {
    e.preventDefault();
    controls[k] = v;
    if (v) onPress?.();
  };
  return (
    <button
      className={`touch ${className ?? ''}`}
      onPointerDown={set(true)}
      onPointerUp={set(false)}
      onPointerLeave={set(false)}
      onPointerCancel={set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

export function TouchControls({ controls, onToggleTrim, onManual }: {
  controls: Controls;
  onToggleTrim: () => void;
  onManual: () => void;
}) {
  return (
    <div className="touch-layer">
      <div className="touch-group left">
        <Hold controls={controls} k="left" label="◀" className="steer" />
        <Hold controls={controls} k="right" label="▶" className="steer" />
      </div>
      <div className="touch-group right">
        <div className="touch-col">
          <Hold controls={controls} k="sheetIn" label="Sheet in" onPress={onManual} />
          <Hold controls={controls} k="sheetOut" label="Ease" onPress={onManual} />
        </div>
        <div className="touch-col">
          <Hold controls={controls} k="rideUp" label="Ride +" />
          <Hold controls={controls} k="rideDown" label="Ride −" />
        </div>
        <button className="touch small" onPointerDown={(e) => { e.preventDefault(); onToggleTrim(); }}>
          Auto trim
        </button>
      </div>
    </div>
  );
}
