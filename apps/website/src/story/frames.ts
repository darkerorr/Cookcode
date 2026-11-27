/**
 * Video frame cache + canvas scrubbing.
 * The clip has very few keyframes, so it is never seeked live: it plays once,
 * every frame is cached as a JPEG blob, and the canvas draws cached frames by
 * scroll position.
 */
const FPS = 24;

export interface FrameScrubber {
  /** Index of the frame currently drawn (-1 before the first draw). */
  readonly shown: number;
  readonly count: number;
  setWant(i: number): void;
  resize(): void;
  destroy(): void;
}

export function createScrubber(video: HTMLVideoElement, canvas: HTMLCanvasElement, onFailure: () => void): FrameScrubber {
  const ctx = canvas.getContext('2d');
  let NF = 2;
  let frames: Array<Blob | undefined> = [];
  let cached = 0;
  let want = 0;
  let shown = -1;
  let busy = false;
  let destroyed = false;
  const grab = document.createElement('canvas');
  grab.width = 1600;
  grab.height = 900;
  const gctx = grab.getContext('2d');

  const store = (i: number, quality: number) =>
    new Promise<void>(resolve => {
      if (!gctx || frames[i]) return resolve();
      try {
        gctx.drawImage(video, 0, 0, grab.width, grab.height);
        grab.toBlob(
          blob => {
            if (blob && !frames[i]) {
              frames[i] = blob;
              cached++;
            }
            resolve();
          },
          'image/jpeg',
          quality,
        );
      } catch {
        // tainted canvas (CORS) or decode failure: keep the still images instead
        onFailure();
        resolve();
      }
    });

  const nearest = (target: number): number => {
    for (let k = 0; k < NF; k++) {
      if (frames[target - k]) return target - k;
      if (frames[target + k]) return target + k;
    }
    return -1;
  };

  const resize = () => {
    const r = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(canvas.clientWidth * r));
    const h = Math.max(1, Math.round(canvas.clientHeight * r));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      shown = -1; // force a redraw at the new backing-store size
      void drawWant();
    }
  };

  async function drawWant(): Promise<void> {
    if (busy || destroyed || !ctx) return;
    const i = nearest(want);
    if (i < 0 || i === shown) return;
    busy = true;
    try {
      const bmp = await createImageBitmap(frames[i]!);
      const cw = canvas.width;
      const ch = canvas.height;
      const s = Math.max(cw / bmp.width, ch / bmp.height);
      const dw = bmp.width * s;
      const dh = bmp.height * s;
      ctx.drawImage(bmp, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
      bmp.close();
      shown = i;
    } finally {
      busy = false;
    }
    if (nearest(want) !== shown) void drawWant();
  }

  const start = async () => {
    if (destroyed) return;
    NF = Math.max(2, Math.round(video.duration * FPS));
    frames = new Array(NF);
    // Frame 0 first: playback callbacks can skip it and the hero hand-off depends on it.
    await store(0, 0.9);
    void drawWant();
    if ('requestVideoFrameCallback' in video) {
      const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
        if (destroyed) return;
        const i = Math.min(NF - 1, Math.round(meta.mediaTime * FPS));
        if (i > 0 && !frames[i])
          void store(i, 0.86).then(() => {
            if (i === want) void drawWant();
          });
        if (!video.ended) video.requestVideoFrameCallback(onFrame);
      };
      video.requestVideoFrameCallback(onFrame);
      video.play().catch(() => stepThrough());
    } else {
      stepThrough();
    }
  };

  // Fallback without rVFC: seek frame by frame.
  const stepThrough = () => {
    let i = 0;
    const next = () => {
      if (destroyed || i >= NF) return;
      video.currentTime = Math.min(i / FPS, video.duration - 0.01);
    };
    video.addEventListener('seeked', async function onSeeked() {
      await store(i, 0.86);
      if (i === want) void drawWant();
      i++;
      if (i < NF) next();
      else video.removeEventListener('seeked', onSeeked);
    });
    next();
  };

  if (video.readyState >= 2) void start();
  else video.addEventListener('loadeddata', () => void start(), { once: true });
  video.addEventListener('error', onFailure, { once: true });
  resize();

  return {
    get shown() {
      return shown;
    },
    get count() {
      return NF;
    },
    setWant(i: number) {
      want = Math.max(0, Math.min(NF - 1, i));
      void drawWant();
    },
    resize,
    destroy() {
      destroyed = true;
      video.pause();
    },
  };
}
