import {memo, useRef, useState, type ReactNode} from 'react';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {LiquidGlassSurfaceType} from '../lib/liquidGlass/liquidGlassConfig';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface GlassSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
  performanceProfile?: PerformanceProfile;
  thickness?: number;
  bezelWidth?: number;
  specularOpacity?: number;
}

/**
 * Functional interactive Slider built with real Liquid Glass refraction and specular reflections.
 * Uses `backdropMode="dom"` so it refracts the track and underlying UI cleanly.
 */
export const LiquidGlassSlider = memo(function LiquidGlassSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  performanceProfile = 'performance',
  thickness = 1.2,
  bezelWidth = 22,
  specularOpacity = 0.9,
}: GlassSliderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  const handlePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const clientX = e.clientX;
    const rawRatio = (clientX - rect.left) / rect.width;
    const clampedRatio = Math.max(0, Math.min(1, rawRatio));
    const rawVal = min + clampedRatio * (max - min);
    const stepped = Math.round(rawVal / step) * step;
    onChange(Math.max(min, Math.min(max, Number(stepped.toFixed(2)))));
  };

  return (
    <div className="space-y-1.5 select-none">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span style={{color: LIQUID_GLASS.textPrimary}}>{label}</span>
        <span className="font-mono text-[11px] tabular-nums" style={{color: LIQUID_GLASS.textMuted}}>
          {value}{unit}
        </span>
      </div>

      <div
        ref={trackRef}
        onPointerDown={(e) => {
          setIsDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          handlePointer(e);
        }}
        onPointerMove={(e) => {
          if (isDragging) handlePointer(e);
        }}
        onPointerUp={(e) => {
          setIsDragging(false);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // pointer capture released
          }
        }}
        className="relative h-8 w-full rounded-full cursor-ew-resize flex items-center px-1 border overflow-hidden"
        style={{
          borderColor: LIQUID_GLASS.borderHairline,
          backgroundColor: 'rgba(255, 255, 255, 0.04)',
        }}
      >
        {/* Optical Glass Track Bed */}
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="control"
          cornerRadius="pill"
          backdropMode="dom"
          glassThickness={thickness * 0.75}
          bezelWidth={bezelWidth * 0.7}
          specularOpacity={specularOpacity * 0.75}
          surfaceType="squircle"
        />

        {/* Progress fill */}
        <div
          className="absolute left-1 top-1 bottom-1 rounded-full transition-all duration-75 pointer-events-none"
          style={{
            width: `calc(${pct}% - 4px)`,
            background: 'linear-gradient(90deg, rgba(255,255,255,0.06), rgba(217,119,6,0.32))',
          }}
        />

        {/* Draggable Refractive Glass Thumb */}
        <div
          className="absolute top-1 bottom-1 w-8 rounded-full border lg-rim-edge transition-transform duration-75 pointer-events-none flex items-center justify-center shadow-lg"
          style={{
            left: `calc(${pct}% - ${pct * 0.28}px)`,
            transform: isDragging ? 'scale(1.1)' : 'scale(1)',
            borderColor: 'rgba(255, 255, 255, 0.36)',
          }}
        >
          <LiquidGlassSurface
            performanceProfile={performanceProfile}
            tier="button"
            cornerRadius="pill"
            backdropMode="dom"
            glassThickness={thickness * 1.25}
            bezelWidth={bezelWidth}
            specularOpacity={specularOpacity}
            surfaceType="lens"
          />
          <div
            className="relative z-10 w-2 h-2 rounded-full"
            style={{
              backgroundColor: isDragging ? '#f59e0b' : 'rgba(255, 255, 255, 0.92)',
              boxShadow: '0 0 6px rgba(245, 158, 11, 0.55)',
            }}
          />
        </div>
      </div>
    </div>
  );
});

interface GlassSwitchProps {
  label?: string;
  ariaLabel?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  performanceProfile?: PerformanceProfile;
  thickness?: number;
  bezelWidth?: number;
  specularOpacity?: number;
  subtitle?: string;
}

/**
 * Functional Apple-style Switch built with Lip-profile Liquid Glass refraction.
 */
export const LiquidGlassSwitch = memo(function LiquidGlassSwitch({
  label,
  ariaLabel,
  checked,
  onChange,
  performanceProfile = 'performance',
  thickness = 1.2,
  bezelWidth = 22,
  specularOpacity = 0.9,
  subtitle,
}: GlassSwitchProps) {
  const switchButton = (
    <button
      type="button"
      role="switch"
      aria-label={ariaLabel || label || 'مفتاح زجاجي'}
      aria-checked={checked}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className="relative w-12 h-7 rounded-full border p-0.5 overflow-hidden shrink-0 transition-colors duration-200 cursor-pointer"
      style={{
        borderColor: checked ? 'rgba(217, 119, 6, 0.55)' : LIQUID_GLASS.borderHairline,
        backgroundColor: checked ? 'rgba(217, 119, 6, 0.24)' : 'rgba(255, 255, 255, 0.04)',
      }}
    >
      <LiquidGlassSurface
        performanceProfile={performanceProfile}
        tier="control"
        cornerRadius="pill"
        backdropMode="dom"
        glassThickness={thickness}
        bezelWidth={bezelWidth * 0.8}
        specularOpacity={specularOpacity}
        surfaceType="squircle"
      />

      {/* Gliding Tactile Lip Glass Thumb */}
      <div
        className="relative z-10 w-5 h-5 rounded-full border transition-transform duration-200 shadow-md flex items-center justify-center overflow-hidden"
        style={{
          transform: checked ? 'translateX(20px)' : 'translateX(0px)',
          borderColor: 'rgba(255, 255, 255, 0.42)',
          backgroundColor: checked ? 'rgba(255, 255, 255, 0.30)' : 'rgba(255, 255, 255, 0.16)',
        }}
      >
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="control"
          cornerRadius="pill"
          backdropMode="dom"
          glassThickness={thickness * 1.2}
          bezelWidth={bezelWidth * 0.5}
          specularOpacity={specularOpacity}
          surfaceType="lip"
        />
      </div>
    </button>
  );

  if (!label) {
    return switchButton;
  }

  return (
    <div
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-3 py-2 px-3 rounded-[16px] cursor-pointer lg-hover-surface border transition-colors select-none"
      style={{borderColor: LIQUID_GLASS.borderHairline}}
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold" style={{color: LIQUID_GLASS.textPrimary}}>
          {label}
        </div>
        {subtitle && (
          <div className="text-[10.5px]" style={{color: LIQUID_GLASS.textMuted}}>
            {subtitle}
          </div>
        )}
      </div>

      {switchButton}
    </div>
  );
});

interface GlassButtonProps {
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
  performanceProfile?: PerformanceProfile;
  surfaceType?: LiquidGlassSurfaceType;
}

export const LiquidGlassButton = memo(function LiquidGlassButton({
  children,
  onClick,
  active = false,
  className = '',
  performanceProfile = 'performance',
  surfaceType = 'squircle',
}: GlassButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden px-3.5 py-2 rounded-[14px] border text-xs font-semibold transition-all duration-150 active:scale-95 ${
        active ? 'liquid-glass-pill-active' : 'lg-hover-surface'
      } ${className}`}
      style={{
        color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textSecondary,
        borderColor: active ? LIQUID_GLASS.accent : LIQUID_GLASS.borderHairline,
      }}
    >
      <LiquidGlassSurface
        performanceProfile={performanceProfile}
        tier="button"
        cornerRadius={14}
        backdropMode="dom"
        surfaceType={surfaceType}
      />
      <span className="relative z-10">{children}</span>
    </button>
  );
});
