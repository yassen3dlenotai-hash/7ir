import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import zlib from 'node:zlib';
import express, {type NextFunction, type Request, type Response} from 'express';
import {createServer as createViteServer} from 'vite';
import {WebSocketServer, WebSocket} from 'ws';
import {
  ensureQuranAsrLoaded,
  getQuranAsrStatus,
  int16BufferToFloat32,
  StreamingQuranAsrSession,
  subscribeQuranAsrLoadProgress,
  transcribeQuranAudioWindow,
} from './server/quranTrackerAsr.ts';
import {
  applyTajweedToLetterSvg,
  extractWordsFromLetterSvg,
  type PageWordIndexEntry,
  type TajweedAnnotationsDataset,
} from './src/lib/tajweedSvgColorizer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const MAX_WS_BINARY_BYTES = 256 * 1024;
const MAX_HTTP_PCM_BYTES = 1024 * 1024;

function gzipMiddleware(req: Request, res: Response, next: NextFunction) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (
    req.method !== 'GET' ||
    !acceptEncoding.includes('gzip') ||
    req.path.startsWith('/api/') ||
    req.path.startsWith('/ws/')
  ) {
    next();
    return;
  }

  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  let decided = false;
  let gzip: zlib.Gzip | null = null;

  const decide = () => {
    if (decided) return;
    decided = true;
    if (res.statusCode !== 200 || res.getHeader('content-encoding')) return;
    const ct = String(res.getHeader('content-type') || '');
    if (!/^(text\/|application\/(javascript|json|xml)|image\/svg\+xml)/i.test(ct)) {
      return;
    }
    const rawLen = Number(res.getHeader('content-length') || 0);
    if (rawLen > 0 && rawLen < 1024) return;

    res.removeHeader('content-length');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');

    const stream = zlib.createGzip({level: 4});
    stream.on('data', (chunk: Buffer) => {
      origWrite(chunk);
    });
    stream.on('end', () => {
      origEnd();
    });
    gzip = stream;
  };

  res.writeHead = function (
    statusCode: number,
    reasonOrHeaders?: string | http.OutgoingHttpHeaders | http.OutgoingHttpHeader[],
    maybeHeaders?: http.OutgoingHttpHeaders | http.OutgoingHttpHeader[]
  ) {
    res.statusCode = statusCode;
    const headersArg =
      typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null
        ? reasonOrHeaders
        : typeof maybeHeaders === 'object' && maybeHeaders !== null
          ? maybeHeaders
          : null;
    if (headersArg && !Array.isArray(headersArg)) {
      for (const [k, v] of Object.entries(headersArg)) {
        if (v !== undefined) {
          res.setHeader(k, v);
        }
      }
    }
    decide();
    if (typeof reasonOrHeaders === 'string') {
      return origWriteHead(statusCode, reasonOrHeaders);
    }
    return origWriteHead(statusCode);
  } as typeof res.writeHead;

  res.write = function (
    chunk: unknown,
    encodingOrCb?: BufferEncoding | ((error: Error | null | undefined) => void),
    cb?: (error: Error | null | undefined) => void
  ) {
    decide();
    if (gzip) {
      if (typeof encodingOrCb === 'function') {
        return gzip.write(chunk as Uint8Array, encodingOrCb);
      }
      if (encodingOrCb) {
        return gzip.write(chunk as Uint8Array, encodingOrCb, cb);
      }
      return gzip.write(chunk as Uint8Array);
    }
    return origWrite(chunk as Uint8Array, encodingOrCb as BufferEncoding, cb);
  } as typeof res.write;

  res.end = function (
    chunk?: unknown,
    encodingOrCb?: BufferEncoding | (() => void),
    cb?: () => void
  ) {
    decide();
    if (gzip) {
      if (typeof chunk === 'function') {
        gzip.end(chunk as () => void);
        return res;
      }
      if (chunk !== undefined) {
        if (typeof encodingOrCb === 'function') {
          gzip.end(chunk as Uint8Array, encodingOrCb);
        } else if (encodingOrCb) {
          gzip.end(chunk as Uint8Array, encodingOrCb, cb);
        } else {
          gzip.end(chunk as Uint8Array);
        }
      } else {
        gzip.end();
      }
      return res;
    }
    if (typeof chunk === 'function') {
      return origEnd(chunk);
    }
    return origEnd(chunk as Uint8Array, encodingOrCb as BufferEncoding, cb);
  } as typeof res.end;

  next();
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json({limit: '2mb'}));
  app.use(gzipMiddleware);

  app.get('/api/recitation-track/status', (_req, res) => {
    res.json(getQuranAsrStatus());
  });

  app.post('/api/recitation-track/warmup', (_req, res) => {
    void ensureQuranAsrLoaded().catch(() => {});
    res.json(getQuranAsrStatus());
  });

  app.post('/api/recitation-track', async (req, res) => {
    try {
      const pcmBase64 = typeof req.body?.pcmInt16Base64 === 'string' ? req.body.pcmInt16Base64 : '';
      if (!pcmBase64 || pcmBase64.length > MAX_HTTP_PCM_BYTES * 1.4) {
        res.status(400).json({error: 'Invalid or oversized PCM audio payload.'});
        return;
      }
      const rawBuf = Buffer.from(pcmBase64, 'base64');
      if (rawBuf.byteLength < 640 || rawBuf.byteLength > MAX_HTTP_PCM_BYTES) {
        res.status(400).json({error: 'Audio payload out of allowed size bounds.'});
        return;
      }

      const samples = int16BufferToFloat32(rawBuf);
      const result = await transcribeQuranAudioWindow(samples);
      res.json({
        transcript: result.transcript,
        latencyMs: result.latencyMs,
        vad: result.vad,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Recitation transcription failed.',
      });
    }
  });

  const maknoonSvgCache = new Map<number, string>();
  const MAX_MAKNOON_CACHE = 40;

  app.get('/api/mushaf/maknoon/:page', async (req, res) => {
    const pageNum = Number.parseInt(String(req.params.page || ''), 10);
    if (!Number.isFinite(pageNum) || pageNum < 1 || pageNum > 604) {
      res.status(400).json({error: 'Invalid Mushaf page number (1..604).'});
      return;
    }

    const hit = maknoonSvgCache.get(pageNum);
    if (hit) {
      maknoonSvgCache.delete(pageNum);
      maknoonSvgCache.set(pageNum, hit);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=2592000');
      res.send(hit);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const upstream = await fetch(`https://maknoon.com/quran/hafs/${pageNum}.svgz`, {
        signal: controller.signal,
        headers: {
          Accept: 'image/svg+xml,application/xml,text/plain,*/*',
          'Accept-Encoding': 'gzip, deflate, identity',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({error: `Maknoon upstream HTTP ${upstream.status}`});
        return;
      }

      const rawBuf = Buffer.from(await upstream.arrayBuffer());
      let svgText: string;
      if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
        svgText = zlib.gunzipSync(rawBuf).toString('utf8');
      } else {
        svgText = rawBuf.toString('utf8');
      }

      if (!svgText.includes('<svg')) {
        res.status(502).json({error: 'Invalid SVG payload received from Maknoon.'});
        return;
      }

      maknoonSvgCache.set(pageNum, svgText);
      if (maknoonSvgCache.size > MAX_MAKNOON_CACHE) {
        const oldest = maknoonSvgCache.keys().next().value;
        if (oldest !== undefined) maknoonSvgCache.delete(oldest);
      }

      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=2592000');
      res.send(svgText);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch Maknoon page.',
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  const madinahTajweedSvgCache = new Map<number, string>();
  const wordIndexJsonCache = new Map<number, PageWordIndexEntry[]>();
  const MAX_TAJWEED_SVG_CACHE = 40;
  const MAX_WORD_INDEX_CACHE = 60;
  let annotationsPromise: Promise<TajweedAnnotationsDataset> | null = null;

  const loadTajweedAnnotations = (): Promise<TajweedAnnotationsDataset> => {
    if (!annotationsPromise) {
      annotationsPromise = (async () => {
        try {
          const jsonPath = path.resolve(
            process.cwd(),
            'node_modules/@quran.ws/tajwid-annotations/uthmani-hafs.json'
          );
          const raw = await fs.promises.readFile(jsonPath, 'utf8');
          return JSON.parse(raw) as TajweedAnnotationsDataset;
        } catch {
          const resp = await fetch(
            'https://unpkg.com/@quran.ws/tajwid-annotations@0.1.0/uthmani-hafs.json'
          );
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return (await resp.json()) as TajweedAnnotationsDataset;
        }
      })().catch((err) => {
        annotationsPromise = null;
        throw err;
      });
    }
    return annotationsPromise;
  };

  const fetchWordIndexForPage = async (
    pageNum: number,
    signal: AbortSignal
  ): Promise<PageWordIndexEntry[]> => {
    const cached = wordIndexJsonCache.get(pageNum);
    if (cached) {
      wordIndexJsonCache.delete(pageNum);
      wordIndexJsonCache.set(pageNum, cached);
      return cached;
    }
    const code = String(pageNum).padStart(3, '0');
    const resp = await fetch(
      `https://cdn.quran.ws/svg/elements/v2.0.0/words/index/by-page/${code}.json`,
      {signal}
    );
    if (!resp.ok) return [];
    const parsed = (await resp.json()) as {words?: PageWordIndexEntry[]};
    const words = Array.isArray(parsed.words) ? parsed.words : [];
    wordIndexJsonCache.set(pageNum, words);
    if (wordIndexJsonCache.size > MAX_WORD_INDEX_CACHE) {
      const oldest = wordIndexJsonCache.keys().next().value;
      if (oldest !== undefined) wordIndexJsonCache.delete(oldest);
    }
    return words;
  };

  app.get('/api/mushaf/madinah-tajweed/:page', async (req, res) => {
    const pageNum = Number.parseInt(String(req.params.page || ''), 10);
    if (!Number.isFinite(pageNum) || pageNum < 1 || pageNum > 604) {
      res.status(400).json({error: 'Invalid Mushaf page number (1..604).'});
      return;
    }

    const hit = madinahTajweedSvgCache.get(pageNum);
    if (hit) {
      madinahTajweedSvgCache.delete(pageNum);
      madinahTajweedSvgCache.set(pageNum, hit);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=2592000');
      res.send(hit);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    try {
      const code = String(pageNum).padStart(3, '0');
      const [upstream, annotations] = await Promise.all([
        fetch(`https://cdn.quran.ws/svg/elements/v2.0.0/letters/pages/${code}.svg`, {
          signal: controller.signal,
          headers: {Accept: 'image/svg+xml,application/xml,text/plain,*/*'},
        }),
        loadTajweedAnnotations(),
      ]);

      if (!upstream.ok) {
        res
          .status(upstream.status)
          .json({error: `Tajweed SVG upstream HTTP ${upstream.status}`});
        return;
      }

      const rawSvg = await upstream.text();
      if (!rawSvg.includes('<svg')) {
        res.status(502).json({error: 'Invalid SVG payload received for Tajweed Mushaf.'});
        return;
      }

      const pageWords = extractWordsFromLetterSvg(rawSvg);
      const contextPromises: Array<Promise<PageWordIndexEntry[]>> = [];

      if (pageWords.length > 0) {
        const firstWord = pageWords[0];
        if (firstWord.wordNum > 1 && pageNum > 1) {
          contextPromises.push(
            fetchWordIndexForPage(pageNum - 1, controller.signal)
              .then((list) => list.filter((w) => w.ayah_key === firstWord.ayahKey))
              .catch(() => [])
          );
        }
        const lastWord = pageWords[pageWords.length - 1];
        if (pageNum < 604 && !rawSvg.includes(`data-ayah-key="${lastWord.ayahKey}"`)) {
          contextPromises.push(
            fetchWordIndexForPage(pageNum + 1, controller.signal)
              .then((list) => list.filter((w) => w.ayah_key === lastWord.ayahKey))
              .catch(() => [])
          );
        }
      }

      const extraChunks = contextPromises.length > 0 ? await Promise.all(contextPromises) : [];
      const extraContextWords = extraChunks.flat();
      const tajweedSvg = applyTajweedToLetterSvg(rawSvg, annotations, extraContextWords);

      madinahTajweedSvgCache.set(pageNum, tajweedSvg);
      if (madinahTajweedSvgCache.size > MAX_TAJWEED_SVG_CACHE) {
        const oldest = madinahTajweedSvgCache.keys().next().value;
        if (oldest !== undefined) madinahTajweedSvgCache.delete(oldest);
      }

      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=2592000');
      res.send(tajweedSvg);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to build Madinah Tajweed SVG page.',
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'نقطة نهاية API غير موجودة.'});
  });

  const wss = new WebSocketServer({
    server,
    path: '/ws/recitation-track',
    maxPayload: MAX_WS_BINARY_BYTES,
  });

  wss.on('connection', (ws: WebSocket) => {
    const sendJson = (payload: unknown) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const status = getQuranAsrStatus();
    sendJson({
      type: 'status',
      seq: 0,
      ready: status.ready,
      loading: status.loading,
      progress: status.progress,
      loadedBytes: status.loadedBytes,
      totalBytes: status.totalBytes,
    });

    const unsubProgress = subscribeQuranAsrLoadProgress((prog) => {
      sendJson({
        type: 'status',
        seq: 0,
        ready: prog.ready,
        loading: prog.loading,
        progress: prog.progress,
        loadedBytes: prog.loadedBytes,
        totalBytes: prog.totalBytes,
      });
    });

    if (!status.ready && !status.loading) {
      void ensureQuranAsrLoaded()
        .then(() => {
          sendJson({type: 'status', seq: 0, ready: true, loading: false, progress: 100});
        })
        .catch((err) => {
          sendJson({
            type: 'error',
            seq: 0,
            error: err instanceof Error ? err.message : 'Model load failed',
          });
        });
    }

    const session = new StreamingQuranAsrSession((event) => {
      sendJson(event);
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.byteLength > MAX_WS_BINARY_BYTES) return;
        session.pushInt16Pcm(buf);
        return;
      }

      try {
        const msg = JSON.parse(data.toString('utf8')) as {type?: string};
        if (msg.type === 'reset') {
          session.reset();
        } else if (msg.type === 'flush') {
          session.flushNow();
        } else if (msg.type === 'warmup') {
          void ensureQuranAsrLoaded().catch(() => {});
        }
      } catch {
        // Ignore malformed text control messages
      }
    });

    ws.on('close', () => {
      unsubProgress();
      session.close();
    });

    ws.on('error', () => {
      unsubProgress();
      session.close();
    });
  });

  let warmupVite: Awaited<ReturnType<typeof createViteServer>> | null = null;
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false, watch: null},
      appType: 'spa',
    });
    warmupVite = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Boslah Mushaf server listening on http://0.0.0.0:${PORT}`);
    if (warmupVite) {
      void Promise.all([
        warmupVite.warmupRequest('/src/main.tsx').catch(() => {}),
        warmupVite.warmupRequest('/src/App.tsx').catch(() => {}),
        warmupVite.warmupRequest('/src/index.css').catch(() => {}),
      ]);
    }
  });
}

void startServer();
