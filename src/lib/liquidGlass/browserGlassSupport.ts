/**
 * Browser Capability Detection for Liquid Glass Rendering.
 *
 * Per the kube.io SVG backdrop-filter technical findings:
 * - CSS `backdrop-filter: url(#svg-filter)` with `<feDisplacementMap>` is currently supported
 *   for DOM backdrops primarily in Chromium desktop engines (Chrome, Edge, Electron).
 * - Android WebViews, older Android Chromium builds, Safari, and Firefox either lack SVG
 *   backdrop-filter support or risk rendering blank/clipped layers when combining `feImage`
 *   with hardware-accelerated transforms.
 * - Therefore we detect actual engine & SVG primitive capabilities and safely route to:
 *   1. Native SVG `<feDisplacementMap>` + `<feBlend>` `backdrop-filter` (Desktop Chromium)
 *   2. WebGL Snell Scene Compositor + CSS Blur & Specular Fallback (Android / Safari / Firefox)
 */

export interface LiquidGlassCapabilities {
  /** Native CSS `backdrop-filter: url(#filterId)` with SVG <feImage> + <feDisplacementMap> */
  svgBackdropFilter: boolean;
  /** Standard CSS `backdrop-filter: blur(...)` support */
  cssBackdropBlur: boolean;
  /** WebGL availability for real-time Snell Scene Compositor fallback */
  webglCompositor: boolean;
  /** Detected browser family */
  engine: 'chromium-desktop' | 'chromium-android' | 'webkit' | 'gecko' | 'other';
}

let cachedCaps: LiquidGlassCapabilities | null = null;

function testWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl', {alpha: true}) ||
      canvas.getContext('experimental-webgl', {alpha: true});
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function getLiquidGlassCapabilities(): LiquidGlassCapabilities {
  if (cachedCaps) return cachedCaps;

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    cachedCaps = {
      svgBackdropFilter: false,
      cssBackdropBlur: false,
      webglCompositor: false,
      engine: 'other',
    };
    return cachedCaps;
  }

  const ua = navigator.userAgent || '';
  const isAndroid = /\bAndroid\b/i.test(ua);
  const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const isSafariOnly = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR/i.test(ua);
  const isChromium = /Chrome|Chromium|Edg|OPR/i.test(ua) && !isFirefox && !isSafariOnly;
  const isAndroidWebView = isAndroid && /\bwv\b|Version\/\d+/i.test(ua);

  let engine: LiquidGlassCapabilities['engine'] = 'other';
  if (isChromium && !isAndroid && !isIOS) {
    engine = 'chromium-desktop';
  } else if (isChromium && isAndroid) {
    engine = 'chromium-android';
  } else if (isSafariOnly || isIOS) {
    engine = 'webkit';
  } else if (isFirefox) {
    engine = 'gecko';
  }

  const supportsCssBlur =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    (CSS.supports('backdrop-filter', 'blur(2px)') ||
      CSS.supports('-webkit-backdrop-filter', 'blur(2px)'));

  const supportsBackdropUrlSyntax =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    (CSS.supports('backdrop-filter', 'url(#lg-probe)') ||
      CSS.supports('-webkit-backdrop-filter', 'url(#lg-probe)'));

  const hasSvgPrimitives =
    typeof SVGFEDisplacementMapElement !== 'undefined' &&
    typeof SVGFEBlendElement !== 'undefined' &&
    typeof SVGFEImageElement !== 'undefined';

  // Only enable direct `backdrop-filter: url(#filter)` when Chromium desktop OR modern non-WebView Chrome,
  // AND syntax + SVG displacement/blend primitives are verified present.
  // For Android WebViews, Safari, and Firefox we safely use the compatible WebGL / Blur + Specular fallback.
  const svgBackdropFilter = Boolean(
    supportsBackdropUrlSyntax &&
      hasSvgPrimitives &&
      isChromium &&
      !isAndroidWebView &&
      !isAndroid
  );

  cachedCaps = {
    svgBackdropFilter,
    cssBackdropBlur: supportsCssBlur,
    webglCompositor: testWebGLSupport(),
    engine,
  };

  return cachedCaps;
}

export function resetLiquidGlassCapabilitiesCache(): void {
  cachedCaps = null;
}
