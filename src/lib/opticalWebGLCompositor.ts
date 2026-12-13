/**
 * Shared Single-Context WebGL Optical Compositor for Liquid Glass UI.
 *
 * Implements a 9-stage After Effects-inspired compositing pipeline in GLSL ES 1.00:
 *   1. Real Mushaf scene texture capture (cached & dirtied only on scene/offset changes)
 *   2. Exact Rounded-Rectangle SDF geometry + analytical Height/Normal maps (CC Glass)
 *   3. Transform + localized edge-weighted optical magnification (CC Lens)
 *   4. Normal-driven Snell inward refraction + micro-dispersion (Displacement Map)
 *   5. Controlled edge-weighted Gaussian optical softening (Gaussian Blur)
 *   6. Dual Blinn-Phong + Fresnel surface reflections from Normal Map
 *   7. Curved directional edge sheen & slow sweeping highlight (CC Light Sweep)
 *   8. Physical inner rim thickness / ambient occlusion shading
 *   9. Analytical SDF anti-aliased clipping (Track Mattes)
 */

import type {BackdropOffset, BackdropWorldSlot} from '../contexts/MushafBackdropContext';
import {
  getThemeRenderKey,
  mixHexColors,
  type MushafThemeConfig,
} from '../types/mushaf';
import type {LiquidGlassSurfaceType} from './liquidGlass/liquidGlassConfig';
import {getOpticalTierConfig, type OpticalGlassTier} from './opticalGlassMaps';

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 v_uv;

uniform sampler2D u_backdropTex;
uniform sampler2D u_backdropSoftTex;
uniform vec2 u_viewportSize;
uniform vec4 u_boxRect;
uniform float u_radius;
uniform float u_bevel;
uniform float u_refractPx;
uniform float u_magnify;
uniform float u_blurCenter;
uniform float u_blurEdge;
uniform float u_chromatic;
uniform float u_sweepPhase;
uniform float u_isDark;
uniform float u_frostedMix;
uniform float u_thickness;
uniform float u_bezelWidth;
uniform float u_specularOpacity;
uniform float u_specularSaturation;
uniform float u_surfaceType;

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - (b - vec2(r));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec2 sdRoundedBoxGrad(vec2 p, vec2 b, float r) {
  vec2 s = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
  vec2 q = abs(p) - (b - vec2(r));
  if (q.x > 0.0 && q.y > 0.0) {
    float len = max(0.0001, length(q));
    return s * (q / len);
  }
  if (q.x >= q.y) {
    return vec2(s.x, 0.0);
  }
  return vec2(0.0, s.y);
}

vec3 sampleBlurredScene(vec2 uv, float blurPx) {
  vec2 pxToUv = 1.0 / max(vec2(1.0), u_viewportSize);
  vec2 safeUv = clamp(uv, vec2(0.001), vec2(0.999));

  if (blurPx <= 0.12) {
    return texture2D(u_backdropTex, safeUv).rgb;
  }

  // Smooth 3x3 tent-Gaussian for tiny subpixel optical softening (< 0.9px) -> 0 ring echoes
  if (blurPx < 0.9) {
    vec2 s = pxToUv * (blurPx * 0.72);
    vec3 c = texture2D(u_backdropTex, safeUv).rgb * 0.25;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2( s.x,  0.0), vec2(0.001), vec2(0.999))).rgb * 0.125;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2(-s.x,  0.0), vec2(0.001), vec2(0.999))).rgb * 0.125;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2( 0.0,  s.y), vec2(0.001), vec2(0.999))).rgb * 0.125;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2( 0.0, -s.y), vec2(0.001), vec2(0.999))).rgb * 0.125;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2( s.x,  s.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2(-s.x,  s.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2( s.x, -s.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
    c += texture2D(u_backdropTex, clamp(safeUv + vec2(-s.x, -s.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
    return c;
  }

  // Fast 9-tap circular Gaussian kernel -> silky edge blur at ~3x lower GPU cost
  vec2 stepUv = pxToUv * (blurPx * 0.65);
  vec3 c = texture2D(u_backdropTex, safeUv).rgb * 0.25;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2( stepUv.x,  0.0), vec2(0.001), vec2(0.999))).rgb * 0.125;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2(-stepUv.x,  0.0), vec2(0.001), vec2(0.999))).rgb * 0.125;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2( 0.0,  stepUv.y), vec2(0.001), vec2(0.999))).rgb * 0.125;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2( 0.0, -stepUv.y), vec2(0.001), vec2(0.999))).rgb * 0.125;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2( stepUv.x,  stepUv.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2(-stepUv.x,  stepUv.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2( stepUv.x, -stepUv.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
  c += texture2D(u_backdropTex, clamp(safeUv + vec2(-stepUv.x, -stepUv.y), vec2(0.001), vec2(0.999))).rgb * 0.0625;
  return c;
}

vec4 probeRimChroma(vec2 edgePx, vec2 outwardDir, float gapPx) {
  vec2 probeUv = clamp(
    (edgePx + outwardDir * gapPx) / max(vec2(1.0), u_viewportSize),
    vec2(0.002),
    vec2(0.998)
  );
  vec3 rgb = texture2D(u_backdropSoftTex, probeUv).rgb;
  float maxC = max(rgb.r, max(rgb.g, rgb.b));
  float minC = min(rgb.r, min(rgb.g, rgb.b));
  float chroma = maxC - minC;
  float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
  // Respond smoothly to surrounding chromatic elements (including pastel blues/lavenders/greens/golds)
  // while leaving neutral gray/black/white parchment crystal-clear.
  float weight = smoothstep(0.06, 0.34, chroma) * smoothstep(0.03, 0.16, lum);
  vec3 pureHue = (rgb - vec3(minC)) / max(0.06, chroma);
  vec3 vividTint = mix(rgb, clamp(pureHue * 0.90 + vec3(0.10), 0.0, 1.0), 0.72);
  return vec4(vividTint, weight);
}

void main() {
  vec2 boxSize = max(vec2(1.0), u_boxRect.zw);
  vec2 localPx = v_uv * boxSize;
  vec2 halfSize = boxSize * 0.5;
  vec2 p = localPx - halfSize;
  vec2 normPos = p / max(vec2(1.0), halfSize);

  float radius = min(min(halfSize.x, halfSize.y), max(1.0, u_radius));
  if (u_surfaceType > 0.5 && u_surfaceType < 1.5) {
    // Pill / Capsule: exact circular ends
    radius = min(halfSize.x, halfSize.y);
  }

  float sd = sdRoundedBox(p, halfSize, radius);

  // Stage 8: Analytical Track Matte anti-aliased isolation
  float matte = 1.0 - smoothstep(-0.75, 0.75, sd);
  if (matte <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 grad2D = sdRoundedBoxGrad(p, halfSize, radius);
  float inwardDist = max(0.0, -sd);
  float bevel = max(4.0, u_bevel * (u_bezelWidth / 26.0));
  // x: 0 at outer rim -> 1 at flat center plateau
  float x = clamp(inwardDist / bevel, 0.0, 1.0);
  float t = 1.0 - x;

  // Mathematical Surface Cross-Section Profiles & Analytical Derivatives:
  // 0 = Convex Squircle, 1 = Pill, 2 = Lens Dome, 3 = Chamfer, 4 = Lip (Switch)
  float heightY = 1.0;
  float slope = 0.0;

  if (u_surfaceType > 3.5) {
    // Lip profile: y = (1-(1-x)^4)^(1/4) - 0.35 * x * (1-x)^2
    float u = 1.0 - x;
    float u3 = u * u * u;
    float u4 = u3 * u;
    float baseY = pow(max(0.0, 1.0 - u4), 0.25);
    heightY = max(0.0, baseY - 0.35 * x * u * u);
    float baseSlope = (x >= 0.999) ? 0.0 : (u3 / pow(max(0.0001, 1.0 - u4), 0.75));
    float dipSlope = 0.35 * u * (1.0 - 3.0 * x);
    slope = (x >= 0.999) ? 0.0 : clamp(baseSlope - dipSlope, -2.5, 10.0);
  } else if (u_surfaceType > 2.5) {
    // Chamfer Bevel: linear 45-degree facet cut
    heightY = x;
    slope = (x > 0.001 && x < 0.999) ? 1.0 : 0.0;
  } else if (u_surfaceType > 1.5) {
    // Spherical Dome Lens: y = sqrt(1 - (1 - x)^2)
    float u = 1.0 - x;
    heightY = sqrt(max(0.0, 1.0 - u * u));
    slope = (x >= 0.999) ? 0.0 : min(10.0, u / sqrt(max(0.0001, 1.0 - u * u)));
  } else {
    // Apple Convex Squircle (used for both 'squircle' & 'pill'):
    // y = (1 - (1 - x)^4)^(1/4), dy/dx -> 0 smoothly at plateau (zero internal seam)
    float u = 1.0 - x;
    float u3 = u * u * u;
    float u4 = u3 * u;
    heightY = pow(max(0.0, 1.0 - u4), 0.25);
    slope = (x >= 0.999) ? 0.0 : min(10.0, u3 / pow(max(0.0001, 1.0 - u4), 0.75));
  }

  float tCurve = clamp(1.0 - heightY, 0.0, 1.0);
  float safeTCurve = max(0.0001, tCurve);
  float safeT = max(0.0001, t);

  // Analytical 3D Surface Normal matching specularHighlight.ts
  float slopeNorm = sqrt(1.0 + slope * slope);
  vec3 N = normalize(vec3((-slope * grad2D.x) / slopeNorm, (-slope * grad2D.y) / slopeNorm, 1.0 / slopeNorm));

  // Stage 3: Scale-Invariant Convex Center Magnification (CC Lens)
  float radialSq = clamp(dot(normPos, normPos), 0.0, 1.0);
  float lensZoom = u_magnify * (u_surfaceType > 1.5 && u_surfaceType < 2.5 ? 0.75 + 0.65 * radialSq : 0.35 + 0.45 * radialSq);
  vec2 screenPx = u_boxRect.xy + localPx;
  vec2 boxCenter = u_boxRect.xy + halfSize;
  vec2 lensOffset = -(screenPx - boxCenter) * (lensZoom / (1.0 + lensZoom));

  // Stage 4: Exact Snell's Law Inward Refraction (n1 = 1.0 air -> n2 = 1.5 glass)
  float theta1 = atan(abs(slope));
  float sinTheta2 = clamp((1.0 / 1.5) * sin(theta1), 0.0, 0.9999);
  float theta2 = asin(sinTheta2);
  float delta = max(0.0, theta1 - theta2);
  float snellMag = min(bevel * 0.85, u_refractPx * u_thickness * tan(delta));
  float signSlope = slope >= 0.0 ? 1.0 : -0.7;
  vec2 refractOffset = -grad2D * (snellMag * signSlope);

  vec2 sampleScreenPx = screenPx + lensOffset + refractOffset;
  vec2 baseUv = sampleScreenPx / max(vec2(1.0), u_viewportSize);

  // Stage 5: Controlled Optical Softening
  float edgeBlurPx = mix(u_blurCenter * (1.0 - u_frostedMix), u_blurEdge, pow(safeTCurve, 1.1));
  vec3 refractedBg = sampleBlurredScene(baseUv, min(1.85, edgeBlurPx));

  if (u_frostedMix > 0.01) {
    vec3 softBg = texture2D(u_backdropSoftTex, clamp(baseUv, vec2(0.002), vec2(0.998))).rgb;
    float softBlend = mix(0.92, 0.42, pow(safeTCurve, 0.9));
    refractedBg = mix(refractedBg, softBg, softBlend * u_frostedMix);
  }

  // Neutral Clear Glass vs Silky Frosted Sheet contrast balance
  vec3 neutralTint = u_isDark > 0.5 ? vec3(0.068, 0.064, 0.058) : vec3(0.992, 0.985, 0.964);
  float pillWash = u_isDark > 0.5 ? 0.08 : 0.05;
  float sheetCenterWash = u_isDark > 0.5 ? 0.64 : 0.60;
  float sheetEdgeWash = u_isDark > 0.5 ? 0.22 : 0.18;
  float sheetWash = mix(sheetCenterWash, sheetEdgeWash, pow(safeTCurve, 0.9) * 0.85);
  float baseWash = mix(pillWash, sheetWash, u_frostedMix);
  vec3 glassColor = mix(refractedBg, neutralTint, baseWash);

  // Stage 6: Subtle Internal Depth Shading along curved edge (no heavy dark banding)
  float bevelMidMask = pow(safeTCurve, 1.2) * (1.0 - smoothstep(0.88, 1.0, tCurve) * 0.45);
  float dirDepthBias = 0.64 + 0.36 * max(0.0, dot(grad2D, normalize(vec2(0.32, 0.95))));
  float innerRimShadow = bevelMidMask * dirDepthBias * (u_isDark > 0.5 ? 0.17 : 0.09) * clamp(u_thickness, 0.5, 1.6);
  glassColor *= (1.0 - innerRimShadow);

  // Stage 7: Independent Non-Uniform Directional Specular Highlight
  vec3 L1 = normalize(vec3(-0.42, -0.78, 0.46));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H1 = normalize(L1 + V);

  vec3 L2 = normalize(vec3(0.40, 0.80, 0.44));
  vec3 H2 = normalize(L2 + V);

  float outerMask = x < 0.72 ? pow(max(0.0, 1.0 - x / 0.72), 2.8) : 0.0;
  float specPrimary = pow(max(0.0001, dot(N, H1)), 26.0) * outerMask;
  float specCounter = pow(max(0.0001, dot(N, H2)), 22.0) * outerMask * 0.45;
  float angularMod = 0.55 + 0.45 * max(0.0, -grad2D.x * 0.62 - grad2D.y * 0.78);
  float fresnel = pow(max(0.0, 1.0 - N.z), 3.4) * 0.36 * angularMod * outerMask;

  float maxHalf = max(1.0, max(halfSize.x, halfSize.y));
  float sweepCoord = dot(p / maxHalf, vec2(0.86, 0.51));
  float sweepPos = sin(u_sweepPhase) * 0.72;
  float sweepDelta = (sweepCoord - sweepPos) * 2.4;
  float sweepWave = exp(-(sweepDelta * sweepDelta));
  float microLip = smoothstep(max(0.0, 2.0), 0.0, inwardDist);
  float topLeftArc = smoothstep(-0.22, -0.94, dot(grad2D, normalize(vec2(-0.62, -0.78))));
  float bottomRightArc = smoothstep(0.22, 0.94, dot(grad2D, normalize(vec2(0.55, 0.84))));
  float sweepEnergy = microLip * (topLeftArc * (0.24 + 0.42 * sweepWave) + bottomRightArc * (0.14 + 0.22 * (1.0 - sweepWave)));

  float specGain = (u_isDark > 0.5 ? 0.62 : 0.52) * u_specularOpacity;
  float lightEnergy = (specPrimary * 1.0 + specCounter + fresnel) * specGain + sweepEnergy * specGain * 0.55;

  vec3 baseSpec = u_isDark > 0.5 ? vec3(0.98, 0.97, 0.94) : vec3(1.0, 0.998, 0.99);
  vec3 warmSpec = u_isDark > 0.5 ? vec3(1.0, 0.91, 0.72) : vec3(0.98, 0.90, 0.64);
  vec3 specularColor = mix(baseSpec, warmSpec, clamp(u_specularSaturation, 0.0, 1.0));

  // Color-Reactive Proximity Rim Lighting: samples pre-blurred backdrop outside each edge along grad2D
  // so distinct surrounding colors adapt different edges smoothly without filling the interior.
  vec2 outerEdgePx = screenPx + grad2D * inwardDist;
  vec4 nearProbe = probeRimChroma(outerEdgePx, grad2D, 7.0);
  vec4 farProbe = probeRimChroma(outerEdgePx, grad2D, 28.0);
  float chromaSum = nearProbe.a * 1.0 + farProbe.a * 0.48;
  vec3 reactiveRimColor = chromaSum > 0.001
    ? (nearProbe.rgb * nearProbe.a * 1.0 + farProbe.rgb * farProbe.a * 0.48) / chromaSum
    : specularColor;
  float proximityEnergy = clamp(
    max(nearProbe.a, farProbe.a * 0.56) * 0.86 + chromaSum * 0.14,
    0.0,
    1.0
  );
  float reactiveBand = clamp(outerMask * (0.36 + 0.64 * pow(max(0.0, 1.0 - N.z), 2.0)) + microLip * 0.58, 0.0, 1.0);
  vec3 rimSpecularTint = mix(specularColor, reactiveRimColor, proximityEnergy * 0.82);
  vec3 reactiveRimGlow = reactiveRimColor * proximityEnergy * reactiveBand * (u_isDark > 0.5 ? 0.56 : 0.40);

  vec3 finalRgb = clamp(glassColor + rimSpecularTint * lightEnergy + reactiveRimGlow, 0.0, 1.0);

  gl_FragColor = vec4(finalRgb * matte, matte);
}
`;

export interface RenderGlassSurfaceParams {
  targetCanvas: HTMLCanvasElement;
  dpr: number;
  box: {left: number; top: number; width: number; height: number};
  cornerRadius: number;
  tier: OpticalGlassTier;
  isDark: boolean;
  sweepPhase: number;
  thickness?: number;
  bezelWidth?: number;
  specularOpacity?: number;
  specularSaturation?: number;
  surfaceType?: LiquidGlassSurfaceType;
}

export interface SyncSceneParams {
  viewport: {width: number; height: number};
  theme: MushafThemeConfig;
  slots: BackdropWorldSlot[];
  snapshots: Record<string, string>;
  offset: BackdropOffset;
  onAsyncImageReady: () => void;
}

const MAX_DECODED_IMAGES = 16;

class OpticalWebGLCompositor {
  private glCanvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private backdropTex: WebGLTexture | null = null;
  private backdropSoftTex: WebGLTexture | null = null;
  private sceneCanvas: HTMLCanvasElement | null = null;
  private sceneCtx: CanvasRenderingContext2D | null = null;
  private midCanvas: HTMLCanvasElement | null = null;
  private midCtx: CanvasRenderingContext2D | null = null;
  private softCanvas: HTMLCanvasElement | null = null;
  private softCtx: CanvasRenderingContext2D | null = null;
  private initialized = false;
  private supported = false;
  private lastSceneSignature = '';
  private decodedCount = 0;
  private viewportCssW = 390;
  private viewportCssH = 844;

  private uniforms: {
    backdropTex: WebGLUniformLocation | null;
    backdropSoftTex: WebGLUniformLocation | null;
    viewportSize: WebGLUniformLocation | null;
    boxRect: WebGLUniformLocation | null;
    radius: WebGLUniformLocation | null;
    bevel: WebGLUniformLocation | null;
    refractPx: WebGLUniformLocation | null;
    magnify: WebGLUniformLocation | null;
    blurCenter: WebGLUniformLocation | null;
    blurEdge: WebGLUniformLocation | null;
    chromatic: WebGLUniformLocation | null;
    sweepPhase: WebGLUniformLocation | null;
    isDark: WebGLUniformLocation | null;
    frostedMix: WebGLUniformLocation | null;
    thickness: WebGLUniformLocation | null;
    bezelWidth: WebGLUniformLocation | null;
    specularOpacity: WebGLUniformLocation | null;
    specularSaturation: WebGLUniformLocation | null;
    surfaceType: WebGLUniformLocation | null;
  } | null = null;

  private imageCache = new Map<string, HTMLImageElement>();
  private targetCtxCache = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

  private ensureInit(): boolean {
    if (this.initialized) {
      if (this.supported && this.gl && this.gl.isContextLost()) {
        this.initialized = false;
        this.supported = false;
        this.gl = null;
        this.glCanvas = null;
        this.lastSceneSignature = '';
      } else {
        return this.supported;
      }
    }
    this.initialized = true;

    if (typeof document === 'undefined') {
      this.supported = false;
      return false;
    }

    try {
      const glCanvas = document.createElement('canvas');
      glCanvas.width = 64;
      glCanvas.height = 64;
      glCanvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.initialized = false;
        this.supported = false;
        this.lastSceneSignature = '';
      });
      glCanvas.addEventListener('webglcontextrestored', () => {
        this.initialized = false;
        this.lastSceneSignature = '';
      });
      const opts: WebGLContextAttributes = {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
      };
      const gl =
        (glCanvas.getContext('webgl2', opts) as WebGLRenderingContext | null) ??
        (glCanvas.getContext('webgl', opts) as WebGLRenderingContext | null);

      if (!gl || gl.isContextLost()) {
        this.supported = false;
        return false;
      }

      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) {
        this.supported = false;
        return false;
      }

      const prog = gl.createProgram();
      if (!prog) {
        this.supported = false;
        return false;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        this.supported = false;
        return false;
      }

      gl.useProgram(prog);

      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const softTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, softTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const sceneCanvas = document.createElement('canvas');
      sceneCanvas.width = 64;
      sceneCanvas.height = 64;
      const sceneCtx = sceneCanvas.getContext('2d', {alpha: false});

      const midCanvas = document.createElement('canvas');
      midCanvas.width = 32;
      midCanvas.height = 32;
      const midCtx = midCanvas.getContext('2d', {alpha: false});

      const softCanvas = document.createElement('canvas');
      softCanvas.width = 16;
      softCanvas.height = 16;
      const softCtx = softCanvas.getContext('2d', {alpha: false});

      if (!sceneCtx || !midCtx || !softCtx || !tex || !softTex) {
        this.supported = false;
        return false;
      }

      this.glCanvas = glCanvas;
      this.gl = gl;
      this.program = prog;
      this.backdropTex = tex;
      this.backdropSoftTex = softTex;
      this.sceneCanvas = sceneCanvas;
      this.sceneCtx = sceneCtx;
      this.midCanvas = midCanvas;
      this.midCtx = midCtx;
      this.softCanvas = softCanvas;
      this.softCtx = softCtx;

      this.uniforms = {
        backdropTex: gl.getUniformLocation(prog, 'u_backdropTex'),
        backdropSoftTex: gl.getUniformLocation(prog, 'u_backdropSoftTex'),
        viewportSize: gl.getUniformLocation(prog, 'u_viewportSize'),
        boxRect: gl.getUniformLocation(prog, 'u_boxRect'),
        radius: gl.getUniformLocation(prog, 'u_radius'),
        bevel: gl.getUniformLocation(prog, 'u_bevel'),
        refractPx: gl.getUniformLocation(prog, 'u_refractPx'),
        magnify: gl.getUniformLocation(prog, 'u_magnify'),
        blurCenter: gl.getUniformLocation(prog, 'u_blurCenter'),
        blurEdge: gl.getUniformLocation(prog, 'u_blurEdge'),
        chromatic: gl.getUniformLocation(prog, 'u_chromatic'),
        sweepPhase: gl.getUniformLocation(prog, 'u_sweepPhase'),
        isDark: gl.getUniformLocation(prog, 'u_isDark'),
        frostedMix: gl.getUniformLocation(prog, 'u_frostedMix'),
        thickness: gl.getUniformLocation(prog, 'u_thickness'),
        bezelWidth: gl.getUniformLocation(prog, 'u_bezelWidth'),
        specularOpacity: gl.getUniformLocation(prog, 'u_specularOpacity'),
        specularSaturation: gl.getUniformLocation(prog, 'u_specularSaturation'),
        surfaceType: gl.getUniformLocation(prog, 'u_surfaceType'),
      };

      this.supported = true;
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  private compileShader(
    gl: WebGLRenderingContext,
    type: number,
    src: string
  ): WebGLShader | null {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  public isSupported(): boolean {
    return this.ensureInit();
  }

  private getOrLoadImage(url: string, onReady: () => void): HTMLImageElement | null {
    const existing = this.imageCache.get(url);
    if (existing) {
      this.imageCache.delete(url);
      this.imageCache.set(url, existing);
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.decodedCount += 1;
      onReady();
    };
    img.src = url;

    this.imageCache.set(url, img);
    if (this.imageCache.size > MAX_DECODED_IMAGES) {
      const oldestKey = this.imageCache.keys().next().value;
      if (oldestKey) this.imageCache.delete(oldestKey);
    }

    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  /**
   * Re-renders & uploads the offscreen viewport backdrop ONLY when scene geometry,
   * active Mushaf snapshots, theme, or scroll/pan offset actually changes.
   */
  public syncSceneTexture(params: SyncSceneParams): boolean {
    if (
      !this.ensureInit() ||
      !this.gl ||
      !this.sceneCanvas ||
      !this.sceneCtx ||
      !this.midCanvas ||
      !this.midCtx ||
      !this.softCanvas ||
      !this.softCtx ||
      !this.backdropTex ||
      !this.backdropSoftTex
    ) {
      return false;
    }

    const vw = Math.max(64, Math.round(params.viewport.width));
    const vh = Math.max(64, Math.round(params.viewport.height));
    const ox = Math.round(params.offset.x * 2) / 2;
    const oy = Math.round(params.offset.y * 2) / 2;

    const themeKey = getThemeRenderKey(params.theme);
    const slotSig = params.slots
      .map((s) => {
        const edition = s.payload.edition ?? 'madinah-clean';
        const snapUrl = params.snapshots[`${edition}:${s.page}:${themeKey}`] ?? '';
        return `${s.key}:${edition}:${Math.round(s.x)}:${Math.round(s.y)}:${Math.round(s.width)}:${Math.round(s.height)}:${snapUrl.slice(-16)}`;
      })
      .join('|');

    const sig = `${themeKey}:${vw}x${vh}:${ox},${oy}:${this.decodedCount}:${slotSig}`;
    if (sig === this.lastSceneSignature) {
      return false;
    }
    this.lastSceneSignature = sig;
    this.viewportCssW = vw;
    this.viewportCssH = vh;

    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const sceneScale = Math.min(1.75, Math.max(1.0, deviceDpr));
    const scW = Math.min(2048, Math.max(64, Math.round(vw * sceneScale)));
    const scH = Math.min(2048, Math.max(64, Math.round(vh * sceneScale)));
    if (this.sceneCanvas.width !== scW || this.sceneCanvas.height !== scH) {
      this.sceneCanvas.width = scW;
      this.sceneCanvas.height = scH;
    }

    const ctx = this.sceneCtx;
    ctx.setTransform(scW / vw, 0, 0, scH / vh, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = params.theme.bg;
    ctx.fillRect(0, 0, vw, vh);

    if (params.theme.isDark) {
      const rg = ctx.createRadialGradient(
        vw * 0.5,
        vh * 0.42,
        0,
        vw * 0.5,
        vh * 0.42,
        Math.max(vw, vh) * 0.65
      );
      rg.addColorStop(0, mixHexColors(params.theme.bg, '#FFFFFF', 0.04));
      rg.addColorStop(0.58, params.theme.bg);
      rg.addColorStop(1, mixHexColors(params.theme.bg, '#000000', 0.25));
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, vw, vh);
    } else {
      const lg = ctx.createLinearGradient(0, 0, 0, vh);
      lg.addColorStop(0, mixHexColors(params.theme.bg, '#FFFFFF', 0.24));
      lg.addColorStop(1, mixHexColors(params.theme.bg, '#000000', 0.04));
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, vw, vh);
    }

    for (const slot of params.slots) {
      const sx = slot.x + ox;
      const sy = slot.y + oy;
      if (sx + slot.width < -20 || sy + slot.height < -20 || sx > vw + 20 || sy > vh + 20) {
        continue;
      }

      if (slot.key.startsWith('spread-')) {
        ctx.fillStyle = params.theme.surface;
        ctx.fillRect(sx - 6, sy - 16, slot.width + 12, slot.height + 32);
      }

      const edition = slot.payload.edition ?? 'madinah-clean';
      const snapUrl = params.snapshots[`${edition}:${slot.page}:${themeKey}`];
      if (!snapUrl) continue;
      const img = this.getOrLoadImage(snapUrl, params.onAsyncImageReady);
      if (!img) continue;

      // Preserve aspect ratio cleanly ("xMidYMid meet") matching <svg> layout
      const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const slotRatio = slot.width / Math.max(1, slot.height);
      let drawW = slot.width;
      let drawH = slot.height;
      let drawX = sx;
      let drawY = sy;

      if (imgRatio > slotRatio) {
        drawH = slot.width / imgRatio;
        drawY = sy + (slot.height - drawH) / 2;
      } else {
        drawW = slot.height * imgRatio;
        drawX = sx + (slot.width - drawW) / 2;
      }

      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    }

    // Build silky-smooth artifact-free mip-pyramid blur texture for large frosted sheets
    const mw = Math.max(32, Math.round(vw / 4));
    const mh = Math.max(32, Math.round(vh / 4));
    if (this.midCanvas.width !== mw || this.midCanvas.height !== mh) {
      this.midCanvas.width = mw;
      this.midCanvas.height = mh;
    }
    const sw = Math.max(16, Math.round(vw / 8));
    const sh = Math.max(16, Math.round(vh / 8));
    if (this.softCanvas.width !== sw || this.softCanvas.height !== sh) {
      this.softCanvas.width = sw;
      this.softCanvas.height = sh;
    }

    const mCtx = this.midCtx;
    const sCtx = this.softCtx;
    mCtx.imageSmoothingEnabled = true;
    mCtx.imageSmoothingQuality = 'medium';
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'medium';

    // Pure bilinear mip-pyramid downsample -> upsample avoids blocking CPU blur filters
    mCtx.drawImage(this.sceneCanvas, 0, 0, mw, mh);
    sCtx.drawImage(this.midCanvas, 0, 0, sw, sh);
    mCtx.drawImage(this.softCanvas, 0, 0, mw, mh);

    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sceneCanvas);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.backdropSoftTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.midCanvas);

    return true;
  }

  public renderSurfaceToCanvas(params: RenderGlassSurfaceParams): boolean {
    if (
      !this.ensureInit() ||
      !this.gl ||
      !this.glCanvas ||
      !this.program ||
      !this.uniforms ||
      !this.backdropTex ||
      !this.backdropSoftTex
    ) {
      return false;
    }

    const w = Math.max(16, params.box.width);
    const h = Math.max(16, params.box.height);
    const scale = Math.max(0.35, Math.min(1.8, params.dpr * 0.65));
    const pxW = Math.max(16, Math.round(w * scale));
    const pxH = Math.max(16, Math.round(h * scale));

    // Grow-only bucketed WebGL backbuffer: eliminates costly GPU texture/backbuffer reallocations
    // when different glass pills/sheets render on the same frame.
    const bucketW = Math.ceil(pxW / 64) * 64;
    const bucketH = Math.ceil(pxH / 64) * 64;
    if (bucketW > this.glCanvas.width || bucketH > this.glCanvas.height) {
      this.glCanvas.width = Math.max(this.glCanvas.width, bucketW);
      this.glCanvas.height = Math.max(this.glCanvas.height, bucketH);
    }

    if (params.targetCanvas.width !== pxW || params.targetCanvas.height !== pxH) {
      params.targetCanvas.width = pxW;
      params.targetCanvas.height = pxH;
    }

    const cfg = getOpticalTierConfig(params.tier, w, h);
    const bevel = Math.max(
      cfg.minBevelPx,
      Math.min(cfg.maxBevelPx, Math.min(w, h) * cfg.bevelRatio)
    );

    const vw = Math.max(64, this.viewportCssW);
    const vh = Math.max(64, this.viewportCssH);

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, pxW, pxH);
    gl.scissor(0, 0, pxW, pxH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
    gl.uniform1i(this.uniforms.backdropTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.backdropSoftTex);
    gl.uniform1i(this.uniforms.backdropSoftTex, 1);

    gl.uniform2f(this.uniforms.viewportSize, vw, vh);
    gl.uniform4f(this.uniforms.boxRect, params.box.left, params.box.top, w, h);
    gl.uniform1f(this.uniforms.radius, params.cornerRadius);
    gl.uniform1f(this.uniforms.bevel, bevel);
    gl.uniform1f(this.uniforms.refractPx, cfg.refractPx);
    gl.uniform1f(this.uniforms.magnify, cfg.magnify);
    gl.uniform1f(this.uniforms.blurCenter, cfg.blurCenterPx);
    gl.uniform1f(this.uniforms.blurEdge, cfg.blurEdgePx);
    gl.uniform1f(this.uniforms.chromatic, cfg.chromaticPx);
    gl.uniform1f(this.uniforms.sweepPhase, params.sweepPhase);
    gl.uniform1f(this.uniforms.isDark, params.isDark ? 1.0 : 0.0);
    gl.uniform1f(this.uniforms.frostedMix, cfg.frostedMix);
    gl.uniform1f(this.uniforms.thickness, params.thickness ?? 1.2);
    gl.uniform1f(this.uniforms.bezelWidth, params.bezelWidth ?? 26);
    gl.uniform1f(this.uniforms.specularOpacity, params.specularOpacity ?? 0.85);
    gl.uniform1f(this.uniforms.specularSaturation, params.specularSaturation ?? 0.35);
    const stVal =
      params.surfaceType === 'lip'
        ? 4.0
        : params.surfaceType === 'chamfer'
        ? 3.0
        : params.surfaceType === 'lens'
        ? 2.0
        : params.surfaceType === 'pill'
        ? 1.0
        : 0.0;
    gl.uniform1f(this.uniforms.surfaceType, stVal);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    let targetCtx = this.targetCtxCache.get(params.targetCanvas);
    if (!targetCtx) {
      const created = params.targetCanvas.getContext('2d');
      if (!created) return false;
      this.targetCtxCache.set(params.targetCanvas, created);
      targetCtx = created;
    }
    const srcY = Math.max(0, this.glCanvas.height - pxH);
    targetCtx.clearRect(0, 0, pxW, pxH);
    targetCtx.drawImage(this.glCanvas, 0, srcY, pxW, pxH, 0, 0, pxW, pxH);
    return true;
  }
}

export const sharedOpticalCompositor = new OpticalWebGLCompositor();
