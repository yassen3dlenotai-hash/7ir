import {CheckCircle2, Globe2, Sparkles, X} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {
  EARTH_COUNTRIES,
  WORLD_LANDMASSES,
  latLonToVector3Coords,
  type EarthCountryOption,
  type EarthRegion,
} from '../data/earthCountries';
import {getAppStrings, type AppLanguage} from '../lib/i18n';
import {IOS_SCRIM_TRANSITION} from '../lib/iosMotion';
import {LIQUID_GLASS} from '../lib/liquidGlass';
import type {PerformanceProfile} from '../lib/performanceProfile';
import {LiquidGlassSurface} from './LiquidGlassSurface';

interface Props {
  initialLanguage: AppLanguage;
  performanceProfile: PerformanceProfile;
  onConfirm: (selectedLang: AppLanguage, countryCode: string) => void;
  onDismiss?: () => void;
}

const REGION_ORDER: EarthRegion[] = ['middle-east', 'europe', 'asia', 'english'];

const BIOME_COLORS: Record<string, string> = {
  temperate: '#3d6e54',
  arid: '#8f7d57',
  tropical: '#2d6a4f',
  boreal: '#46685b',
  polar: '#cad6df',
};

function createProceduralEarthTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0, '#10243d');
    oceanGrad.addColorStop(0.5, '#0b1c30');
    oceanGrad.addColorStop(1, '#0d2038');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 197, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * height;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    for (let lon = -150; lon <= 150; lon += 30) {
      const x = ((lon + 180) / 360) * width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    for (const landmass of WORLD_LANDMASSES) {
      if (landmass.coords.length < 3) continue;
      ctx.beginPath();
      landmass.coords.forEach(([lat, lon], idx) => {
        const x = ((lon + 180) / 360) * width;
        const y = ((90 - lat) / 180) * height;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = BIOME_COLORS[landmass.biome] ?? '#3d6e54';
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function resolveDefaultCountryForLanguage(lang: AppLanguage): EarthCountryOption {
  return EARTH_COUNTRIES.find((c) => c.language === lang) ?? EARTH_COUNTRIES[0];
}

export function OnboardingStepOne({
  initialLanguage,
  performanceProfile,
  onConfirm,
  onDismiss,
}: Props) {
  const [step, setStep] = useState<number>(1); // Step 1: Welcome Intro for all devices; Step 2: Globe/Language
  const [selectedCountry, setSelectedCountry] = useState<EarthCountryOption>(() =>
    resolveDefaultCountryForLanguage(initialLanguage)
  );
  const [activeRegion, setActiveRegion] = useState<EarthRegion>(() => selectedCountry.region);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedCodeRef = useRef<string>(selectedCountry.code);
  selectedCodeRef.current = selectedCountry.code;

  const previewStrings = useMemo(
    () => getAppStrings(selectedCountry.language),
    [selectedCountry.language]
  );

  const use3DGlobe = performanceProfile === 'performance' && !webglFailed;

  const countriesByRegion = useMemo(
    () => EARTH_COUNTRIES.filter((c) => c.region === activeRegion),
    [activeRegion]
  );

  // Interactive 3D Three.js Earth Globe for strong/performance tier on Step 2
  useEffect(() => {
    if (step !== 2 || !use3DGlobe) return;
    const mount = containerRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(240, mount.clientWidth || 320);
    const height = Math.max(240, mount.clientHeight || 320);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.z = 2.8;

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xfff3d6, 2.2);
    dirLight.position.set(5, 3, 5);
    scene.add(dirLight);

    const globeGeo = new THREE.SphereGeometry(1, 64, 64);
    const earthTex = createProceduralEarthTexture();
    const globeMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.72,
      metalness: 0.1,
    });
    const globeMesh = new THREE.Mesh(globeGeo, globeMat);
    scene.add(globeMesh);

    const atmoGeo = new THREE.SphereGeometry(1.03, 64, 64);
    const atmoMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    scene.add(atmoMesh);

    const pinMeshes: Array<{
      code: string;
      mesh: THREE.Mesh;
      lat: number;
      lon: number;
    }> = [];

    const pinGeo = new THREE.SphereGeometry(0.035, 16, 16);
    for (const c of EARTH_COUNTRIES) {
      const pos = latLonToVector3Coords(c.lat, c.lon, 1.02);
      const isSelected = c.code === selectedCodeRef.current;
      const pinMat = new THREE.MeshStandardMaterial({
        color: isSelected ? 0xfbbf24 : 0x94a3b8,
        emissive: isSelected ? 0xd97706 : 0x334155,
        roughness: 0.3,
      });
      const pinMesh = new THREE.Mesh(pinGeo, pinMat);
      pinMesh.position.set(pos[0], pos[1], pos[2]);
      globeMesh.add(pinMesh);
      pinMeshes.push({code: c.code, mesh: pinMesh, lat: c.lat, lon: c.lon});
    }

    let isDragging = false;
    let prevMouseX = 0;
    let prevMouseY = 0;
    const domEl = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
      domEl.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevMouseX;
      const dy = e.clientY - prevMouseY;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;

      globeMesh.rotation.y += dx * 0.007;
      globeMesh.rotation.x = Math.max(-1.1, Math.min(1.1, globeMesh.rotation.x + dy * 0.007));
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        domEl.releasePointerCapture(e.pointerId);
      } catch {}
    };

    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!mount || !renderer) return;
      const w = mount.clientWidth || 320;
      const h = mount.clientHeight || 260;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isDragging) {
        globeMesh.rotation.y += 0.0012;
      }

      for (const p of pinMeshes) {
        const isSel = p.code === selectedCodeRef.current;
        const mat = p.mesh.material as THREE.MeshStandardMaterial;
        mat.color.set(isSel ? 0xfbbf24 : 0x94a3b8);
        mat.emissive.set(isSel ? 0xd97706 : 0x1e293b);
        p.mesh.scale.setScalar(isSel ? 1.55 : 1.0);
      }

      renderer?.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', handleResize);

      earthTex.dispose();
      globeGeo.dispose();
      globeMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      pinGeo.dispose();
      pinMeshes.forEach((p) => (p.mesh.material as THREE.Material).dispose());
      renderer?.dispose();
    };
  }, [step, use3DGlobe]);

  const isRtl = previewStrings.dir === 'rtl';

  return (
    <motion.div
      dir={previewStrings.dir}
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      transition={IOS_SCRIM_TRANSITION}
      style={{color: LIQUID_GLASS.textPrimary}}
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-2xl"
    >
      <div className="liquid-glass-sheet lg-rim-edge relative w-full max-w-2xl max-h-[92dvh] rounded-[30px] border overflow-hidden flex flex-col shadow-2xl">
        <LiquidGlassSurface
          performanceProfile={performanceProfile}
          tier="frosted"
          cornerRadius={30}
          active={true}
        />

        {/* Header */}
        <div
          className="relative z-10 flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b"
          style={{borderColor: LIQUID_GLASS.divider}}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              {step === 1 ? <Sparkles className="w-4.5 h-4.5" /> : <Globe2 className="w-4.5 h-4.5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {step === 1
                  ? 'مرحباً بك في مصحف بوصلة الرقمي'
                  : use3DGlobe
                  ? previewStrings.onboarding.globeTitle
                  : previewStrings.onboarding.lightRegionTitle}
              </h2>
              <p className="text-[11px] truncate" style={{color: LIQUID_GLASS.textMuted}}>
                {step === 1
                  ? 'تلاوة وتصفح قرآني أصيل بتصميم زجاجي متفاعل'
                  : use3DGlobe
                  ? previewStrings.onboarding.globeSubtitle
                  : previewStrings.onboarding.lightRegionSubtitle}
              </p>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={previewStrings.settings.closeAria}
              className="liquid-glass-interactive w-9 h-9 rounded-full flex items-center justify-center opacity-75 hover:opacity-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="relative z-10 flex-1 overflow-y-auto liquid-glass-scroll px-5 py-4 space-y-4">
          {step === 1 ? (
            <div className="space-y-4 py-6 text-center">
              <div className="w-20 h-20 mx-auto rounded-full bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shadow-xl">
                <Globe2 className="w-10 h-10 animate-pulse" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h3 className="text-base sm:text-lg font-bold">تجربة قرآنية متكاملة بأسلوب Liquid Glass</h3>
                <p className="text-xs leading-relaxed" style={{color: LIQUID_GLASS.textMuted}}>
                  استمتع بالمصحف الشريف برواية حفص وتصفح سلس بالوضع الأفقي والرأسي مع التحقق الصوتي الفوري.
                </p>
              </div>
            </div>
          ) : (
            <>
              {use3DGlobe && (
                <div className="space-y-1.5">
                  <div
                    ref={containerRef}
                    className="w-full h-[220px] sm:h-[260px] rounded-2xl border overflow-hidden cursor-grab active:cursor-grabbing touch-none"
                    style={{
                      borderColor: LIQUID_GLASS.divider,
                      background:
                        'radial-gradient(circle at center, rgba(30, 58, 138, 0.25), rgba(2, 6, 23, 0.6))',
                    }}
                  />
                  <p
                    className="text-[11px] text-center"
                    style={{color: LIQUID_GLASS.textMuted}}
                  >
                    {previewStrings.onboarding.dragHint}
                  </p>
                </div>
              )}

              {webglFailed && performanceProfile === 'performance' && (
                <p className="text-[11px] text-amber-300/90 text-center">
                  {previewStrings.onboarding.webglFallbackNote}
                </p>
              )}

              {/* Region Tabs */}
              <div className="liquid-glass-nested p-1 rounded-2xl border grid grid-cols-2 sm:grid-cols-4 gap-1">
                {REGION_ORDER.map((reg) => {
                  const active = activeRegion === reg;
                  return (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setActiveRegion(reg)}
                      style={{
                        color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textMuted,
                      }}
                      className={`liquid-glass-interactive py-2 px-2 rounded-xl border text-[11px] font-semibold truncate ${
                        active ? 'liquid-glass-pill-active' : 'border-transparent'
                      }`}
                    >
                      {previewStrings.onboarding.regions[reg]}
                    </button>
                  );
                })}
              </div>

              {/* Country Pills */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {countriesByRegion.map((country) => {
                  const active = selectedCountry.code === country.code;
                  const countryLabel = isRtl ? country.nameAr : country.nameNative;
                  return (
                    <button
                      key={country.code}
                      type="button"
                      onClick={() => setSelectedCountry(country)}
                      style={{
                        color: active ? LIQUID_GLASS.textPrimary : LIQUID_GLASS.textSecondary,
                        borderColor: active ? LIQUID_GLASS.accent : LIQUID_GLASS.divider,
                      }}
                      className={`liquid-glass-interactive px-3 py-2.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                        active ? 'liquid-glass-pill-active' : 'liquid-glass-nested'
                      }`}
                    >
                      <span className="truncate">{countryLabel}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {/* Summary card */}
              <div
                className="liquid-glass-nested rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{borderColor: LIQUID_GLASS.divider}}
              >
                <div>
                  <span style={{color: LIQUID_GLASS.textMuted}}>
                    {previewStrings.onboarding.selectedCountryLabel}:{' '}
                  </span>
                  <span className="font-bold">
                    {isRtl ? selectedCountry.nameAr : selectedCountry.nameNative}
                  </span>
                </div>
                <div>
                  <span style={{color: LIQUID_GLASS.textMuted}}>
                    {previewStrings.onboarding.selectedLanguageLabel}:{' '}
                  </span>
                  <span className="font-bold text-amber-300">{previewStrings.nativeName}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Confirm */}
        <div
          className="relative z-10 px-5 py-3.5 border-t flex items-center justify-between gap-2"
          style={{borderColor: LIQUID_GLASS.divider}}
        >
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              style={{color: LIQUID_GLASS.textSecondary}}
              className="liquid-glass-interactive px-4 py-2.5 rounded-full border text-xs font-semibold"
            >
              السابق
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {onDismiss && step === 1 && (
              <button
                type="button"
                onClick={onDismiss}
                style={{color: LIQUID_GLASS.textSecondary}}
                className="liquid-glass-interactive px-4 py-2.5 rounded-full border text-xs font-semibold"
              >
                {previewStrings.onboarding.backBtn}
              </button>
            )}

            {step === 1 ? (
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{color: LIQUID_GLASS.textPrimary}}
                className="liquid-glass-pill-active liquid-glass-interactive px-6 py-2.5 rounded-full border text-xs font-bold flex items-center gap-1.5"
              >
                <span>متابعة لاختيار اللغة والدولة</span>
                <CheckCircle2 className="w-4 h-4 text-amber-400" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onConfirm(selectedCountry.language, selectedCountry.code)}
                style={{color: LIQUID_GLASS.textPrimary}}
                className="liquid-glass-pill-active liquid-glass-interactive px-6 py-2.5 rounded-full border text-xs font-bold flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 text-amber-400" />
                <span>{previewStrings.onboarding.confirmBtn}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
