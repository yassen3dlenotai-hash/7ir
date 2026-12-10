import {Maximize2, Minimize2, Move, Sparkles, X} from 'lucide-react';
import {memo, useCallback, useEffect, useRef, useState} from 'react';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {ReadingSettings} from '../types/mushaf';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  active: boolean;
  performanceProfile?: 'performance' | 'light';
  onClose: () => void;
  settings: ReadingSettings;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
}

type LensDiameter = 170 | 230 | 290;

/**
 * Interactive Draggable Floating Refraction Lens.
 * Floats freely over the Mushaf page and UI, distorting and magnifying the text
 * underneath in real-time according to Snell's law and displacement maps.
 */
export const DraggableRefractionLens = memo(function DraggableRefractionLens({
  active,
  performanceProfile = 'performance',
  onClose,
  settings,
  onUpdateSettings,
}: Props) {
  const [pos, setPos] = useState<{x: number; y: number}>(() => {
    if (typeof window !== 'undefined') {
      return {
        x: Math.max(20, Math.round(window.innerWidth * 0.5 - 115)),
        y: Math.max(60, Math.round(window.innerHeight * 0.38 - 115)),
      };
    }
    return {x: 100, y: 150};
  });

  const [diameter, setDiameter] = useState<LensDiameter>(230);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{startX: number; startY: number; initX: number; initY: number}>({
    startX: 0,
    startY: 0,
    initX: 0,
    initY: 0,
  });

  // Re-clamp inside viewport on resize
  useEffect(() => {
    if (!active) return;
    const handleResize = () => {
      setPos((p) => ({
        x: Math.max(10, Math.min(window.innerWidth - diameter - 10, p.x)),
        y: Math.max(40, Math.min(window.innerHeight - diameter - 40, p.y)),
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [active, diameter]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: pos.x,
      initY: pos.y,
    };
  }, [pos.x, pos.y]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.startX;
    const dy = e.clientY - dragStartRef.current.startY;
    const maxX = window.innerWidth - diameter - 10;
    const maxY = window.innerHeight - diameter - 20;
    setPos({
      x: Math.max(10, Math.min(maxX, dragStartRef.current.initX + dx)),
      y: Math.max(40, Math.min(maxY, dragStartRef.current.initY + dy)),
    });
  }, [isDragging, diameter]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // release capture
    }
  }, []);

  if (!active) return null;

  const cycleDiameter = () => {
    setDiameter((cur) => (cur === 170 ? 230 : cur === 230 ? 290 : 170));
  };

  const cycleSurface = () => {
    const next: ReadingSettings['surfaceType'] =
      settings.surfaceType === 'squircle'
        ? 'lens'
        : settings.surfaceType === 'lens'
        ? 'lip'
        : settings.surfaceType === 'lip'
        ? 'chamfer'
        : settings.surfaceType === 'chamfer'
        ? 'pill'
        : 'squircle';
    onUpdateSettings({surfaceType: next});
  };

  const radius =
    settings.surfaceType === 'pill' || settings.surfaceType === 'lens'
      ? diameter / 2
      : settings.surfaceType === 'squircle' || settings.surfaceType === 'lip'
      ? Math.round(diameter * 0.32)
      : Math.round(diameter * 0.22);

  return (
    <div
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        width: `${diameter}px`,
        height: `${diameter}px`,
        borderRadius: `${radius}px`,
        willChange: 'transform',
      }}
      className="fixed top-0 left-0 z-[60] select-none touch-none cursor-grab active:cursor-grabbing border lg-rim-edge shadow-2xl transition-shadow duration-150"
    >
      {/* Real-time Snell Refraction & Displacement Layer */}
      <LiquidGlassSurface
        performanceProfile={performanceProfile}
        tier="lens"
        cornerRadius={radius}
        glassThickness={settings.glassThickness * 1.3}
        bezelWidth={settings.bezelWidth}
        specularOpacity={settings.specularOpacity * 1.05}
        specularSaturation={settings.specularSaturation}
        surfaceType={settings.surfaceType}
      />

      {/* Touch/Drag Overlay Header Bar */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="absolute inset-0 z-20 flex flex-col justify-between p-2.5 pointer-events-auto"
      >
        {/* Top Controls Row */}
        <div className="flex items-center justify-between gap-1 pointer-events-auto">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 text-[10.5px] font-semibold text-white/90">
            <Move className="w-3 h-3 text-amber-400" />
            <span>عدسة الانكسار</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cycleSurface}
              title="تغيير الشكل البصري"
              className="p-1 rounded-full bg-black/40 hover:bg-black/60 border border-white/15 text-white/80 hover:text-white transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            </button>
            <button
              type="button"
              onClick={cycleDiameter}
              title="تغيير الحجم"
              className="p-1 rounded-full bg-black/40 hover:bg-black/60 border border-white/15 text-white/80 hover:text-white transition-colors"
            >
              {diameter === 290 ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="إغلاق العدسة"
              className="p-1 rounded-full bg-black/40 hover:bg-red-950/60 border border-white/15 text-white/80 hover:text-red-300 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center crosshair / optical indicator */}
        <div className="flex items-center justify-center opacity-30 pointer-events-none">
          <div className="w-3 h-3 rounded-full border border-amber-400" />
        </div>

        {/* Bottom Specs Badge */}
        <div className="flex items-center justify-between text-[9.5px] font-mono px-2 py-0.5 rounded-full bg-black/45 border border-white/10 text-white/70">
          <span>{settings.surfaceType.toUpperCase()}</span>
          <span>{settings.glassThickness.toFixed(1)}x / {settings.bezelWidth}px</span>
        </div>
      </div>
    </div>
  );
});
