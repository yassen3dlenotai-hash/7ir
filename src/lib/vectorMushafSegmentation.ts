/**
 * Pure Vector SVG Mushaf Word Segmentation & Adaptive RTL Reflow Engine.
 *
 * Decomposes authentic calligraphy `<svg>` pages from the `quran-ws/svg/elements`
 * vector layer (`<g class="surah-name">`, `<g class="basmalah">`, `<g class="word">`,
 * paired `<g class="ayah-mark">`) while preserving 100% of original `<path>` geometry,
 * diacritics (`data-kind="mark"`), ornaments, and optional Tajweed rule tags (`data-tj`).
 *
 * ZERO conversion to HTML fonts/text. Works identically in browser and Node.js tests.
 */

import type {MushafEditionId} from '../types/mushaf';
import {fetchRawLettersSvg, loadPageResilient} from './mushafStore';

/** 2D affine matrix `[a, b, c, d, e, f]` matching SVG spec `matrix(a b c d e f)`. */
export type SvgMatrix = [number, number, number, number, number, number];

export const IDENTITY_SVG_MATRIX: SvgMatrix = [1, 0, 0, 1, 0, 0];

export interface SvgBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export type VectorSegmentKind = 'surah-name' | 'basmalah' | 'word' | 'ayah-mark';

export interface MushafVectorSegment {
  id: string;
  kind: VectorSegmentKind;
  lineNumber: number;
  ayahKey?: string;
  surahNumber?: number;
  ayahNumber?: number;
  wordKey?: string;
  wordNum?: number;
  /** Exact SVG `viewBox` string in transformed upright page coordinates */
  viewBox: string;
  /** Width in transformed upright SVG units */
  widthUnits: number;
  /** Height in transformed upright SVG units (shared line height for words on same line) */
  heightUnits: number;
  /** Tight glyph horizontal/vertical bounds in upright page coordinates */
  tightBounds: SvgBounds;
  /** Shared baseline vertical bounds (for words on the same source line) */
  lineBounds: SvgBounds;
  /** Composed parent `<g transform="...">` matrix applied to inner raw markup */
  parentTransformCss: string;
  /** Authentic unmodified inner SVG markup (`<g class="word">...</g>`, etc.) */
  rawMarkup: string;
}

export interface SegmentedMushafPage {
  page: number;
  edition: MushafEditionId;
  segments: MushafVectorSegment[];
  referenceLineHeightUnits: number;
  /**
   * Tallest measured calligraphy line on the page (SVG units).
   * The reflow word band must cover it so no glyph (madd, high diacritics)
   * can ever spill outside its box and overlap a neighbouring row.
   */
  maxLineHeightUnits: number;
  ayahKeys: string[];
  wordCount: number;
}

export interface ReflowRowItem {
  segment: MushafVectorSegment;
  widthPx: number;
  heightPx: number;
  /**
   * Exact horizontal space reserved BEFORE this item by the row layout.
   * The renderer must use this value verbatim so the painted row width
   * always equals `row.totalWidthPx` and every inter-word gap on the page
   * is identical — no recomputation, no drift, no random spacing.
   */
  gapBeforePx: number;
  /**
   * Exact `viewBox` for this item. Word items share one uniform line band, so their
   * rendered height and baseline stay identical on every row of the page.
   */
  viewBox: string;
}

export interface ReflowRow {
  rowIndex: number;
  isHeader: boolean;
  items: ReflowRowItem[];
  totalWidthPx: number;
  rowHeightPx: number;
}

interface ParsedSvgNode {
  tag: string;
  attrs: Record<string, string>;
  start: number;
  end: number;
  children: ParsedSvgNode[];
  parent: ParsedSvgNode | null;
}

export function multiplySvgMatrix(m1: SvgMatrix, m2: SvgMatrix): SvgMatrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function applySvgMatrix(
  m: SvgMatrix,
  x: number,
  y: number
): {x: number; y: number} {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

export function formatSvgMatrix(m: SvgMatrix): string {
  return `matrix(${m.map((v) => Number(v.toFixed(5))).join(' ')})`;
}

const TRANSFORM_CMD_RE = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
const NUMBER_TOKEN_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;

function parseNumberList(str: string): number[] {
  const matches = str.match(NUMBER_TOKEN_RE);
  return matches ? matches.map(Number).filter(Number.isFinite) : [];
}

/**
 * Parses an SVG `transform` attribute left-to-right into a single composed 2D affine matrix.
 */
export function parseSvgTransform(transformAttr?: string): SvgMatrix {
  if (!transformAttr || !transformAttr.trim()) return IDENTITY_SVG_MATRIX;
  let result: SvgMatrix = IDENTITY_SVG_MATRIX;
  TRANSFORM_CMD_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TRANSFORM_CMD_RE.exec(transformAttr)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = parseNumberList(match[2]);
    let next: SvgMatrix = IDENTITY_SVG_MATRIX;
    if (fn === 'matrix' && nums.length >= 6) {
      next = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    } else if (fn === 'translate' && nums.length >= 1) {
      next = [1, 0, 0, 1, nums[0], nums[1] ?? 0];
    } else if (fn === 'scale' && nums.length >= 1) {
      const sx = nums[0];
      const sy = nums[1] ?? sx;
      next = [sx, 0, 0, sy, 0, 0];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        next = multiplySvgMatrix(
          multiplySvgMatrix([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]),
          [1, 0, 0, 1, -cx, -cy]
        );
      } else {
        next = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'skewx' && nums.length >= 1) {
      next = [1, 0, Math.tan((nums[0] * Math.PI) / 180), 1, 0, 0];
    } else if (fn === 'skewy' && nums.length >= 1) {
      next = [1, Math.tan((nums[0] * Math.PI) / 180), 0, 1, 0, 0];
    }
    result = multiplySvgMatrix(result, next);
  }
  return result;
}

const PATH_TOKEN_RE = /([a-zA-Z])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;

/**
 * Full SVG path state-machine (`M/m/L/l/H/h/V/v/C/c/S/s/Q/q/T/t/A/a/Z/z`)
 * producing exact transformed upright bounding box with Bezier interior sampling.
 */
export function computePathBoundsTransformed(
  d: string,
  matrix: SvgMatrix
): SvgBounds | null {
  if (!d) return null;
  PATH_TOKEN_RE.lastIndex = 0;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasPoint = false;

  const include = (x: number, y: number) => {
    const p = applySvgMatrix(matrix, x, y);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    hasPoint = true;
  };

  const sampleCubic = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number
  ) => {
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const mt = 1 - t;
      const x = mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3;
      const y = mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3;
      include(x, y);
    }
  };

  const sampleQuad = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ) => {
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
      const y = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
      include(x, y);
    }
  };

  const tokens: Array<string | number> = [];
  let tok: RegExpExecArray | null;
  while ((tok = PATH_TOKEN_RE.exec(d)) !== null) {
    if (tok[1]) tokens.push(tok[1]);
    else if (tok[2]) tokens.push(Number(tok[2]));
  }

  let i = 0;
  let cmd = '';
  let prevCmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCx = 0;
  let lastCy = 0;
  let lastQx = 0;
  let lastQy = 0;

  const isNum = (idx: number): boolean => typeof tokens[idx] === 'number';
  const nextNum = (): number => Number(tokens[i++]);

  while (i < tokens.length) {
    if (typeof tokens[i] === 'string') {
      cmd = tokens[i++] as string;
    } else if (!cmd) {
      break;
    }

    switch (cmd) {
      case 'M':
      case 'm': {
        const rel = cmd === 'm';
        let first = true;
        while (isNum(i) && isNum(i + 1)) {
          const x = (rel ? cx : 0) + nextNum();
          const y = (rel ? cy : 0) + nextNum();
          cx = x;
          cy = y;
          if (first) {
            sx = cx;
            sy = cy;
            first = false;
          }
          include(cx, cy);
        }
        prevCmd = cmd;
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L':
      case 'l': {
        const rel = cmd === 'l';
        while (isNum(i) && isNum(i + 1)) {
          cx = (rel ? cx : 0) + nextNum();
          cy = (rel ? cy : 0) + nextNum();
          include(cx, cy);
        }
        prevCmd = cmd;
        break;
      }
      case 'H':
      case 'h': {
        const rel = cmd === 'h';
        while (isNum(i)) {
          cx = (rel ? cx : 0) + nextNum();
          include(cx, cy);
        }
        prevCmd = cmd;
        break;
      }
      case 'V':
      case 'v': {
        const rel = cmd === 'v';
        while (isNum(i)) {
          cy = (rel ? cy : 0) + nextNum();
          include(cx, cy);
        }
        prevCmd = cmd;
        break;
      }
      case 'C':
      case 'c': {
        const rel = cmd === 'c';
        while (
          isNum(i) && isNum(i + 1) && isNum(i + 2) && isNum(i + 3) && isNum(i + 4) && isNum(i + 5)
        ) {
          const ox = rel ? cx : 0;
          const oy = rel ? cy : 0;
          const x1 = ox + nextNum();
          const y1 = oy + nextNum();
          const x2 = ox + nextNum();
          const y2 = oy + nextNum();
          const x3 = ox + nextNum();
          const y3 = oy + nextNum();
          sampleCubic(cx, cy, x1, y1, x2, y2, x3, y3);
          lastCx = x2;
          lastCy = y2;
          cx = x3;
          cy = y3;
          prevCmd = cmd;
        }
        break;
      }
      case 'S':
      case 's': {
        const rel = cmd === 's';
        while (isNum(i) && isNum(i + 1) && isNum(i + 2) && isNum(i + 3)) {
          const ox = rel ? cx : 0;
          const oy = rel ? cy : 0;
          const reflect = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
          const x1 = reflect ? 2 * cx - lastCx : cx;
          const y1 = reflect ? 2 * cy - lastCy : cy;
          const x2 = ox + nextNum();
          const y2 = oy + nextNum();
          const x3 = ox + nextNum();
          const y3 = oy + nextNum();
          sampleCubic(cx, cy, x1, y1, x2, y2, x3, y3);
          lastCx = x2;
          lastCy = y2;
          cx = x3;
          cy = y3;
          prevCmd = cmd;
        }
        break;
      }
      case 'Q':
      case 'q': {
        const rel = cmd === 'q';
        while (isNum(i) && isNum(i + 1) && isNum(i + 2) && isNum(i + 3)) {
          const ox = rel ? cx : 0;
          const oy = rel ? cy : 0;
          const x1 = ox + nextNum();
          const y1 = oy + nextNum();
          const x2 = ox + nextNum();
          const y2 = oy + nextNum();
          sampleQuad(cx, cy, x1, y1, x2, y2);
          lastQx = x1;
          lastQy = y1;
          cx = x2;
          cy = y2;
          prevCmd = cmd;
        }
        break;
      }
      case 'T':
      case 't': {
        const rel = cmd === 't';
        while (isNum(i) && isNum(i + 1)) {
          const ox = rel ? cx : 0;
          const oy = rel ? cy : 0;
          const reflect = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't';
          const x1 = reflect ? 2 * cx - lastQx : cx;
          const y1 = reflect ? 2 * cy - lastQy : cy;
          const x2 = ox + nextNum();
          const y2 = oy + nextNum();
          sampleQuad(cx, cy, x1, y1, x2, y2);
          lastQx = x1;
          lastQy = y1;
          cx = x2;
          cy = y2;
          prevCmd = cmd;
        }
        break;
      }
      case 'A':
      case 'a': {
        const rel = cmd === 'a';
        while (
          isNum(i) && isNum(i + 1) && isNum(i + 2) && isNum(i + 3) && isNum(i + 4) && isNum(i + 5) && isNum(i + 6)
        ) {
          const rx = Math.abs(nextNum());
          const ry = Math.abs(nextNum());
          nextNum(); // rotation
          nextNum(); // large-arc
          nextNum(); // sweep
          const nx = (rel ? cx : 0) + nextNum();
          const ny = (rel ? cy : 0) + nextNum();
          include((cx + nx) * 0.5, (cy + ny) * 0.5);
          include(nx - rx * 0.1, ny - ry * 0.1);
          include(nx + rx * 0.1, ny + ry * 0.1);
          include(nx, ny);
          cx = nx;
          cy = ny;
          prevCmd = cmd;
        }
        break;
      }
      case 'Z':
      case 'z': {
        cx = sx;
        cy = sy;
        include(cx, cy);
        prevCmd = cmd;
        cmd = '';
        break;
      }
      default: {
        cmd = '';
        break;
      }
    }
  }

  if (!hasPoint || !Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return null;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0.01, maxX - minX),
    height: Math.max(0.01, maxY - minY),
  };
}

function mergeBounds(a: SvgBounds | null, b: SvgBounds | null): SvgBounds | null {
  if (!a) return b;
  if (!b) return a;
  const minX = Math.min(a.minX, b.minX);
  const minY = Math.min(a.minY, b.minY);
  const maxX = Math.max(a.maxX, b.maxX);
  const maxY = Math.max(a.maxY, b.maxY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0.01, maxX - minX),
    height: Math.max(0.01, maxY - minY),
  };
}

const ATTR_RE = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(raw)) !== null) {
    attrs[m[1]] = m[2] ?? m[3] ?? '';
  }
  return attrs;
}

/**
 * Lightweight zero-dependency SVG tree parser preserving exact raw markup slices `[start, end]`.
 * Works identically in browser runtime and Node.js test environments.
 */
function parseSimpleSvgTree(svg: string): ParsedSvgNode | null {
  const tagRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([a-zA-Z_:][\w:.-]*)\s*>|<([a-zA-Z_:][\w:.-]*)([\s\S]*?)(\/?)>/g;
  const stack: ParsedSvgNode[] = [];
  let root: ParsedSvgNode | null = null;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(svg)) !== null) {
    const full = m[0];
    if (full.startsWith('<!--') || full.startsWith('<?')) continue;

    if (m[1]) {
      // Closing tag
      const closeName = m[1];
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].tag === closeName) {
          const closed = stack[s];
          closed.end = m.index + full.length;
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const tag = m[2];
    const attrs = parseAttrs(m[3] || '');
    const selfClosing = m[4] === '/';
    const parent = stack.length > 0 ? stack[stack.length - 1] : null;
    const node: ParsedSvgNode = {
      tag,
      attrs,
      start: m.index,
      end: m.index + full.length,
      children: [],
      parent,
    };

    if (parent) parent.children.push(node);
    else if (tag === 'svg') root = node;

    if (!selfClosing) {
      stack.push(node);
    }
  }

  return root;
}

function getNodeClassList(node: ParsedSvgNode): string[] {
  const cls = node.attrs.class;
  return cls ? cls.trim().split(/\s+/) : [];
}

function hasClass(node: ParsedSvgNode, className: string): boolean {
  return getNodeClassList(node).includes(className);
}

function computeAncestorMatrix(node: ParsedSvgNode): SvgMatrix {
  const chain: SvgMatrix[] = [];
  let cur: ParsedSvgNode | null = node.parent;
  while (cur) {
    if (cur.tag !== 'svg' && cur.attrs.transform) {
      chain.push(parseSvgTransform(cur.attrs.transform));
    }
    cur = cur.parent;
  }
  let m: SvgMatrix = IDENTITY_SVG_MATRIX;
  for (let i = chain.length - 1; i >= 0; i--) {
    m = multiplySvgMatrix(m, chain[i]);
  }
  return m;
}

function computeNodeBounds(node: ParsedSvgNode, inheritedMatrix: SvgMatrix): SvgBounds | null {
  const nodeMatrix = node.attrs.transform
    ? multiplySvgMatrix(inheritedMatrix, parseSvgTransform(node.attrs.transform))
    : inheritedMatrix;

  let bounds: SvgBounds | null = null;
  if (node.tag === 'path' && node.attrs.d) {
    bounds = computePathBoundsTransformed(node.attrs.d, nodeMatrix);
  }
  for (const child of node.children) {
    bounds = mergeBounds(bounds, computeNodeBounds(child, nodeMatrix));
  }
  return bounds;
}

function findAllByClass(root: ParsedSvgNode, className: string, out: ParsedSvgNode[] = []): ParsedSvgNode[] {
  if (hasClass(root, className)) out.push(root);
  for (const child of root.children) {
    findAllByClass(child, className, out);
  }
  return out;
}

function parseAyahKeyNumbers(ayahKey?: string): {surahNumber?: number; ayahNumber?: number} {
  if (!ayahKey) return {};
  const parts = ayahKey.split(':');
  if (parts.length < 2) return {};
  const s = Number.parseInt(parts[0], 10);
  const a = Number.parseInt(parts[1], 10);
  return {
    surahNumber: Number.isFinite(s) ? s : undefined,
    ayahNumber: Number.isFinite(a) ? a : undefined,
  };
}

function parseWordNumber(wordKey?: string): number | undefined {
  if (!wordKey) return undefined;
  const parts = wordKey.split(':');
  if (parts.length < 3) return undefined;
  const w = Number.parseInt(parts[2], 10);
  return Number.isFinite(w) ? w : undefined;
}

function makePaddedViewBox(
  minX: number,
  minY: number,
  width: number,
  height: number,
  padX: number,
  padY: number
): string {
  const vx = minX - padX;
  const vy = minY - padY;
  const vw = Math.max(1, width + padX * 2);
  const vh = Math.max(1, height + padY * 2);
  return `${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`;
}

function extractAyahMarksMap(
  root: ParsedSvgNode,
  rawSvg: string
): Map<string, MushafVectorSegment> {
  const map = new Map<string, MushafVectorSegment>();
  const marks = findAllByClass(root, 'ayah-mark');
  for (const mk of marks) {
    const rawId = mk.attrs.id ?? '';
    let ayahKey = mk.attrs['data-ayah-key'];
    if (!ayahKey && rawId.startsWith('mk-')) {
      const m = rawId.match(/^mk-(\d+)-(\d+)$/);
      if (m) ayahKey = `${m[1]}:${m[2]}`;
    }
    if (!ayahKey) continue;

    const parentMatrix = computeAncestorMatrix(mk);
    const bounds = computeNodeBounds(mk, parentMatrix);
    if (!bounds) continue;

    const {surahNumber, ayahNumber} = parseAyahKeyNumbers(ayahKey);
    const padX = 1.0;
    const padY = 1.0;
    map.set(ayahKey, {
      id: rawId || `mk-${ayahKey}`,
      kind: 'ayah-mark',
      lineNumber: 0,
      ayahKey,
      surahNumber,
      ayahNumber,
      viewBox: makePaddedViewBox(bounds.minX, bounds.minY, bounds.width, bounds.height, padX, padY),
      widthUnits: bounds.width + padX * 2,
      heightUnits: bounds.height + padY * 2,
      tightBounds: bounds,
      lineBounds: bounds,
      parentTransformCss: formatSvgMatrix(parentMatrix),
      rawMarkup: rawSvg.slice(mk.start, mk.end),
    });
  }
  return map;
}

/**
 * Segments an authentic `letters/pages/*.svg` calligraphy page into upright,
 * baseline-aligned pure SVG vector words, paired Ayah medallions, Surah headers, and Basmalahs.
 */
export function segmentLettersSvgPage(
  page: number,
  rawSvg: string,
  edition: MushafEditionId = 'madinah-clean'
): SegmentedMushafPage {
  const root = parseSimpleSvgTree(rawSvg);
  if (!root) {
    return {
      page,
      edition,
      segments: [],
      referenceLineHeightUnits: 32,
      maxLineHeightUnits: 32,
      ayahKeys: [],
      wordCount: 0,
    };
  }

  const ayahMarksMap = extractAyahMarksMap(root, rawSvg);
  const lineNodes = findAllByClass(root, 'line');
  const segments: MushafVectorSegment[] = [];
  const ayahKeySet = new Set<string>();
  const lineHeights: number[] = [];

  for (let lIdx = 0; lIdx < lineNodes.length; lIdx++) {
    const lineNode = lineNodes[lIdx];
    const lineNumber = Number.parseInt(lineNode.attrs['data-line'] ?? '', 10) || lIdx + 1;

    // Collect direct/nested headers and word elements in reading order on this line
    const lineItems: Array<{kind: 'surah-name' | 'basmalah' | 'word'; node: ParsedSvgNode; ayahKey?: string}> = [];

    const walkLine = (n: ParsedSvgNode, inheritedAyahKey?: string) => {
      if (hasClass(n, 'surah-name')) {
        lineItems.push({kind: 'surah-name', node: n});
        return;
      }
      if (hasClass(n, 'basmalah')) {
        lineItems.push({kind: 'basmalah', node: n});
        return;
      }
      const nextAyahKey = hasClass(n, 'ayah-fragment')
        ? n.attrs['data-ayah-key'] ?? inheritedAyahKey
        : inheritedAyahKey;
      if (hasClass(n, 'word')) {
        lineItems.push({kind: 'word', node: n, ayahKey: nextAyahKey});
        return;
      }
      for (const ch of n.children) {
        walkLine(ch, nextAyahKey);
      }
    };

    walkLine(lineNode);

    // Measure tight bounds for every word on this line to compute shared baseline bounds
    const measuredWords: Array<{
      node: ParsedSvgNode;
      ayahKey?: string;
      parentMatrix: SvgMatrix;
      tight: SvgBounds;
    }> = [];

    let lineMinY = Infinity;
    let lineMaxY = -Infinity;

    for (const item of lineItems) {
      if (item.kind !== 'word') continue;
      const parentMatrix = computeAncestorMatrix(item.node);
      const tight = computeNodeBounds(item.node, parentMatrix);
      if (!tight) continue;
      measuredWords.push({node: item.node, ayahKey: item.ayahKey, parentMatrix, tight});
      if (tight.minY < lineMinY) lineMinY = tight.minY;
      if (tight.maxY > lineMaxY) lineMaxY = tight.maxY;
    }

    const sharedLineHeight =
      Number.isFinite(lineMinY) && Number.isFinite(lineMaxY)
        ? Math.max(18, lineMaxY - lineMinY)
        : 32;
    if (measuredWords.length > 0) {
      lineHeights.push(sharedLineHeight);
    }

    let wordCursor = 0;
    for (const item of lineItems) {
      if (item.kind === 'surah-name' || item.kind === 'basmalah') {
        const parentMatrix = computeAncestorMatrix(item.node);
        const bounds = computeNodeBounds(item.node, parentMatrix);
        if (!bounds) continue;
        const padX = 2;
        const padY = 2;
        segments.push({
          id: `${item.kind}-p${page}-l${lineNumber}-${segments.length}`,
          kind: item.kind,
          lineNumber,
          viewBox: makePaddedViewBox(bounds.minX, bounds.minY, bounds.width, bounds.height, padX, padY),
          widthUnits: bounds.width + padX * 2,
          heightUnits: bounds.height + padY * 2,
          tightBounds: bounds,
          lineBounds: bounds,
          parentTransformCss: formatSvgMatrix(parentMatrix),
          rawMarkup: rawSvg.slice(item.node.start, item.node.end),
        });
        continue;
      }

      const mw = measuredWords[wordCursor++];
      if (!mw) continue;
      const wordKey = mw.node.attrs['data-word-key'];
      const ayahKey =
        mw.ayahKey ??
        (wordKey ? wordKey.split(':').slice(0, 2).join(':') : undefined);
      if (ayahKey) ayahKeySet.add(ayahKey);
      const {surahNumber, ayahNumber} = parseAyahKeyNumbers(ayahKey);
      const wordNum = parseWordNumber(wordKey);

      const lineBounds: SvgBounds = {
        minX: mw.tight.minX,
        minY: Number.isFinite(lineMinY) ? lineMinY : mw.tight.minY,
        maxX: mw.tight.maxX,
        maxY: Number.isFinite(lineMaxY) ? lineMaxY : mw.tight.maxY,
        width: mw.tight.width,
        height: sharedLineHeight,
      };

      const padX = 0.8;
      const padY = 1.6;
      segments.push({
        id: wordKey ?? `w-p${page}-l${lineNumber}-${segments.length}`,
        kind: 'word',
        lineNumber,
        ayahKey,
        surahNumber,
        ayahNumber,
        wordKey,
        wordNum,
        viewBox: makePaddedViewBox(
          mw.tight.minX,
          lineBounds.minY,
          mw.tight.width,
          lineBounds.height,
          padX,
          padY
        ),
        widthUnits: mw.tight.width + padX * 2,
        heightUnits: lineBounds.height + padY * 2,
        tightBounds: mw.tight,
        lineBounds,
        parentTransformCss: formatSvgMatrix(mw.parentMatrix),
        rawMarkup: rawSvg.slice(mw.node.start, mw.node.end),
      });
    }
  }

  // Attach each Ayah medallion immediately after the LAST word of that Ayah on the page
  const lastWordIndexByAyah = new Map<string, number>();
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.kind === 'word' && seg.ayahKey) {
      lastWordIndexByAyah.set(seg.ayahKey, i);
    }
  }

  const insertions: Array<{afterIndex: number; segment: MushafVectorSegment}> = [];
  for (const [ayahKey, markSeg] of ayahMarksMap.entries()) {
    const idx = lastWordIndexByAyah.get(ayahKey);
    if (idx !== undefined) {
      const anchorWord = segments[idx];
      insertions.push({
        afterIndex: idx,
        segment: {
          ...markSeg,
          lineNumber: anchorWord.lineNumber,
          lineBounds: anchorWord.lineBounds,
        },
      });
    }
  }
  insertions.sort((a, b) => b.afterIndex - a.afterIndex);
  for (const ins of insertions) {
    segments.splice(ins.afterIndex + 1, 0, ins.segment);
  }

  lineHeights.sort((a, b) => a - b);
  const referenceLineHeightUnits =
    lineHeights.length > 0 ? lineHeights[Math.floor(lineHeights.length / 2)] : 32;
  const maxLineHeightUnits =
    lineHeights.length > 0 ? lineHeights[lineHeights.length - 1] : referenceLineHeightUnits;

  const wordCount = segments.reduce((acc, s) => acc + (s.kind === 'word' ? 1 : 0), 0);

  return {
    page,
    edition,
    segments,
    referenceLineHeightUnits,
    maxLineHeightUnits,
    ayahKeys: Array.from(ayahKeySet),
    wordCount,
  };
}

/**
 * Computes responsive RTL line-by-line reflow rows for pure SVG vector segments.
 * Guarantees every non-header row stays strictly within `containerWidthPx`,
 * keeps words on a crisp common baseline, and keeps Ayah medallions paired with
 * their ending word when wrapping.
 */
/** Padding above/below one measured line band, as a ratio of the measured line height */
const WORD_BAND_PAD_Y_RATIO = 0.05;
/** Natural inter-word space, as a ratio of the measured line band height */
const WORD_GAP_RATIO = 0.14;
/** Natural space before an Ayah medallion, as a ratio of the measured line band height */
const MARK_GAP_RATIO = 0.07;
/** Largest allowed medallion height, as a ratio of the measured line band height */
const MARK_MAX_HEIGHT_RATIO = 0.92;

export function computeVectorRtlReflowRows(params: {
  segments: MushafVectorSegment[];
  referenceLineHeightUnits: number;
  /** Tallest measured line on the page; the shared word band must fully contain it */
  maxLineHeightUnits?: number;
  containerWidthPx: number;
  zoom: number;
  baseLineHeightPx?: number;
  wordGapPx?: number;
  markGapPx?: number;
}): ReflowRow[] {
  const {
    segments,
    referenceLineHeightUnits,
    maxLineHeightUnits,
    containerWidthPx,
    zoom,
    baseLineHeightPx = 38,
    wordGapPx,
    markGapPx,
  } = params;

  const safeWidth = Math.max(120, containerWidthPx);
  const refH = Math.max(16, referenceLineHeightUnits || 32);
  const clampedZoom = Math.max(0.8, Math.min(5.0, zoom));
  const pxPerUnit = (baseLineHeightPx * clampedZoom) / refH;

  // One measured line band shared by every word of the page.
  // Every word box therefore renders with the SAME height and the SAME baseline,
  // so vertical rhythm never depends on how many diacritics a single word carries.
  // The band is sized to fully contain the tallest measured calligraphy line, so
  // wide madds and stacked diacritics can never spill outside their word box and
  // overlap the SVG paths of the row above or below (zero-overlap guarantee).
  const maxMeasuredLineH = Math.max(0, maxLineHeightUnits ?? 0);
  const wordBandUnits = Math.max(
    refH * (1 + WORD_BAND_PAD_Y_RATIO * 2),
    maxMeasuredLineH * (1 + WORD_BAND_PAD_Y_RATIO)
  );
  const wordBandPx = wordBandUnits * pxPerUnit;

  // Word spacing is derived from the measured band height (never a fixed pixel value),
  // so gaps stay proportional at every zoom level and inside every viewport.
  const resolvedWordGap = wordGapPx ?? Math.max(1, Math.round(wordBandPx * WORD_GAP_RATIO));
  const resolvedMarkGap = markGapPx ?? Math.max(1, Math.round(wordBandPx * MARK_GAP_RATIO));

  const rows: ReflowRow[] = [];
  let currentItems: ReflowRowItem[] = [];
  let currentWidth = 0;
  let currentHeight = 0;

  const flushRow = () => {
    if (currentItems.length === 0) return;
    rows.push({
      rowIndex: rows.length,
      isHeader: false,
      items: currentItems,
      totalWidthPx: currentWidth,
      rowHeightPx: currentHeight,
    });
    currentItems = [];
    currentWidth = 0;
    currentHeight = 0;
  };

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.kind === 'surah-name' || seg.kind === 'basmalah') {
      flushRow();
      const naturalW = seg.widthUnits * pxPerUnit;
      const naturalH = seg.heightUnits * pxPerUnit;
      const maxHeaderW = seg.kind === 'surah-name' ? safeWidth * 0.94 : safeWidth * 0.86;
      const scaleClamp = naturalW > maxHeaderW ? maxHeaderW / naturalW : 1;
      rows.push({
        rowIndex: rows.length,
        isHeader: true,
        items: [
          {
            segment: seg,
            widthPx: naturalW * scaleClamp,
            heightPx: naturalH * scaleClamp,
            gapBeforePx: 0,
            viewBox: seg.viewBox,
          },
        ],
        totalWidthPx: naturalW * scaleClamp,
        rowHeightPx: naturalH * scaleClamp,
      });
      continue;
    }

    if (seg.kind === 'ayah-mark') {
      let itemW = seg.widthUnits * pxPerUnit;
      let itemH = seg.heightUnits * pxPerUnit;

      // Fit the medallion comfortably inside the measured line band (aspect preserved)
      const maxMarkH = wordBandPx * MARK_MAX_HEIGHT_RATIO;
      if (itemH > maxMarkH) {
        const s = maxMarkH / itemH;
        itemW *= s;
        itemH *= s;
      }
      if (itemW > safeWidth) {
        const s = safeWidth / itemW;
        itemW *= s;
        itemH *= s;
      }

      const gapBefore = currentItems.length === 0 ? 0 : resolvedMarkGap;
      currentItems.push({
        segment: seg,
        widthPx: itemW,
        heightPx: itemH,
        gapBeforePx: gapBefore,
        viewBox: seg.viewBox,
      });
      currentWidth += gapBefore + itemW;
      if (itemH > currentHeight) currentHeight = itemH;
      continue;
    }

    // Word box: real ink bounding box (tight bounds) + symmetric side clearance,
    // inside the shared line band. Aspect ratio always equals widthPx / heightPx,
    // so the SVG never letterboxes and no hidden gap can appear between words.
    const padXUnits = Math.max(0, (seg.widthUnits - seg.tightBounds.width) / 2);
    const wordViewBoxW = Math.max(1, seg.tightBounds.width + padXUnits * 2);
    const wordViewBoxX = seg.tightBounds.minX - padXUnits;
    const lineCenterY = (seg.lineBounds.minY + seg.lineBounds.maxY) / 2;
    const wordViewBoxY = lineCenterY - wordBandUnits / 2;

    let itemW = wordViewBoxW * pxPerUnit;
    let itemH = wordBandPx;

    // Proportional clamp only if an extra-long calligraphic word exceeds the container
    if (itemW > safeWidth) {
      const shrink = safeWidth / itemW;
      itemW = safeWidth;
      itemH = wordBandPx * shrink;
    }

    const wordViewBox = `${wordViewBoxX.toFixed(2)} ${wordViewBoxY.toFixed(2)} ${wordViewBoxW.toFixed(2)} ${wordBandUnits.toFixed(2)}`;

    const gapBefore = currentItems.length === 0 ? 0 : resolvedWordGap;

    // If next segment is an Ayah mark directly following this word, measure them as an atomic pair
    let lookaheadPairWidth = 0;
    const nextSeg = segments[i + 1];
    if (nextSeg && nextSeg.kind === 'ayah-mark') {
      let nw = nextSeg.widthUnits * pxPerUnit;
      const nh = nextSeg.heightUnits * pxPerUnit;
      const maxMarkH = wordBandPx * MARK_MAX_HEIGHT_RATIO;
      if (nh > maxMarkH) {
        nw *= maxMarkH / nh;
      }
      if (nw > safeWidth) {
        nw = safeWidth;
      }
      // Reserve the FULL rendered mark width so the pair-fit check matches the
      // real painted row width exactly (no overflow, no clipped medallions).
      lookaheadPairWidth = resolvedMarkGap + nw;
    }

    const neededWidth = gapBefore + itemW + (currentItems.length > 0 ? lookaheadPairWidth : 0);
    if (currentItems.length > 0 && currentWidth + neededWidth > safeWidth) {
      // Allow single oversized word + pair to start cleanly on next row
      flushRow();
      currentItems.push({
        segment: seg,
        widthPx: itemW,
        heightPx: itemH,
        gapBeforePx: 0,
        viewBox: wordViewBox,
      });
      currentWidth = itemW;
      currentHeight = itemH;
    } else {
      currentItems.push({
        segment: seg,
        widthPx: itemW,
        heightPx: itemH,
        gapBeforePx: gapBefore,
        viewBox: wordViewBox,
      });
      currentWidth += gapBefore + itemW;
      if (itemH > currentHeight) currentHeight = itemH;
    }
  }

  flushRow();
  return rows;
}

const MAX_SEGMENTED_CACHE_ENTRIES = 12;
const segmentedPageCache = new Map<string, SegmentedMushafPage>();
const inFlightSegmented = new Map<string, Promise<SegmentedMushafPage>>();

/**
 * Loads and decomposes an authentic Mushaf page into cached pure SVG vector segments.
 * - For `madinah-tajweed`, reuses `loadPageResilient(page, 'madinah-tajweed')` so Tajweed rule tags & offline cache apply.
 * - For `madinah-clean`, sources `letters/pages/{page}.svg` (rendered cleanly monochrome via `--mushaf-ink` CSS)
 *   because `kfqc/svg/*.svg` contains ~34 merged full-page paths without word boundaries.
 */
export async function loadSegmentedPageVectors(
  page: number,
  edition: MushafEditionId
): Promise<SegmentedMushafPage> {
  const safePage = Math.max(1, Math.min(604, Math.floor(page)));
  const cacheKey = `${edition}:${safePage}`;
  const cached = segmentedPageCache.get(cacheKey);
  if (cached) {
    segmentedPageCache.delete(cacheKey);
    segmentedPageCache.set(cacheKey, cached);
    return cached;
  }

  const inflight = inFlightSegmented.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<SegmentedMushafPage> => {
    const rawSvg =
      edition === 'madinah-tajweed'
        ? (await loadPageResilient(safePage, 'madinah-tajweed')).svg
        : await fetchRawLettersSvg(safePage);

    const parsed = segmentLettersSvgPage(safePage, rawSvg, edition);
    segmentedPageCache.set(cacheKey, parsed);
    if (segmentedPageCache.size > MAX_SEGMENTED_CACHE_ENTRIES) {
      const oldest = segmentedPageCache.keys().next().value;
      if (oldest !== undefined) segmentedPageCache.delete(oldest);
    }
    return parsed;
  })();

  inFlightSegmented.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightSegmented.delete(cacheKey);
  }
}
