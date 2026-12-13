import {memo} from 'react';

export type OpticsPatternKind = 'quran' | 'checkerboard' | 'grid' | 'stripes';

interface Props {
  pattern: OpticsPatternKind;
}

/**
 * High-contrast scenes with sharp edges, grids, and typography
 * engineered specifically to demonstrate displacement map refraction and lens distortion.
 */
export const HighContrastOpticsPattern = memo(function HighContrastOpticsPattern({pattern}: Props) {
  switch (pattern) {
    case 'checkerboard':
      return (
        <div className="absolute inset-0 w-full h-full pointer-events-none select-none bg-neutral-950 overflow-hidden">
          <div
            className="w-full h-full opacity-90"
            style={{
              backgroundImage: `
                linear-gradient(45deg, #222 25%, transparent 25%),
                linear-gradient(-45deg, #222 25%, transparent 25%),
                linear-gradient(45deg, transparent 75%, #222 75%),
                linear-gradient(-45deg, transparent 75%, #222 75%)
              `,
              backgroundSize: '24px 24px',
              backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0px',
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-white/20 font-mono text-2xl font-bold tracking-widest uppercase">
              Optical Checkerboard
            </span>
          </div>
        </div>
      );

    case 'grid':
      return (
        <div className="absolute inset-0 w-full h-full pointer-events-none select-none bg-[#0a0a09] overflow-hidden">
          <div
            className="w-full h-full opacity-80"
            style={{
              backgroundImage: `
                radial-gradient(circle at center, transparent 30%, rgba(245, 158, 11, 0.12) 31%, transparent 32%),
                linear-gradient(to right, rgba(255, 255, 255, 0.18) 1px, transparent 1px),
                linear-gradient(to bottom, rgba(255, 255, 255, 0.18) 1px, transparent 1px)
              `,
              backgroundSize: '100% 100%, 20px 20px, 20px 20px',
            }}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <div className="w-24 h-24 rounded-full border border-amber-400/30 flex items-center justify-center">
              <div className="w-12 h-12 rounded-full border border-amber-400/50" />
            </div>
            <span className="text-amber-400/30 font-mono text-xs tracking-wider">
              Snell Refraction Grid
            </span>
          </div>
        </div>
      );

    case 'stripes':
      return (
        <div className="absolute inset-0 w-full h-full pointer-events-none select-none bg-[#0d0d0c] overflow-hidden">
          <div
            className="w-full h-full opacity-85"
            style={{
              backgroundImage: 'repeating-linear-gradient(90deg, #111, #111 12px, #333 12px, #333 24px, #eee 24px, #eee 28px)',
            }}
          />
          <div className="absolute inset-x-0 bottom-4 flex justify-center">
            <span className="bg-black/60 px-3 py-1 rounded-full text-white/40 font-mono text-[11px]">
              High-Contrast Edge Lensing (Barcode)
            </span>
          </div>
        </div>
      );

    case 'quran':
    default:
      return (
        <div className="absolute inset-0 w-full h-full pointer-events-none select-none bg-[#0e0e0c] flex flex-col items-center justify-center p-6 text-center overflow-hidden">
          <div className="w-full max-w-sm space-y-3">
            <div
              className="text-amber-300 font-serif text-xl sm:text-2xl font-bold tracking-wide leading-relaxed"
              style={{fontFamily: 'Amiri Quran, serif', textShadow: '0 0 16px rgba(251, 191, 36, 0.35)'}}
            >
              بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
            </div>
            <div
              className="text-stone-200 text-sm sm:text-base leading-loose font-serif"
              style={{fontFamily: 'Amiri Quran, serif'}}
            >
              ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌۭ وَلَا نَوْمٌۭ ۚ لَّهُۥ مَا فِى ٱلسَّمَـٰوَٰتِ وَمَا فِى ٱلْأَرْضِ
            </div>
            <div className="flex items-center justify-center gap-3 pt-2 text-[11px] font-mono text-amber-400/60">
              <span>◄ آية الكرسي عالية التباين ►</span>
            </div>
          </div>
        </div>
      );
  }
});
