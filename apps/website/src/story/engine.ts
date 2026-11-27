import { createScrubber, type FrameScrubber } from './frames';

/** Scroll-story controller: one rAF loop drives every layer. */
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function startStory(root: HTMLElement): () => void {
  const one = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const all = <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel));

  const cams = all('.cam');
  const plate = one<HTMLImageElement>('.plate');
  const camF = one('.camF');
  const canvas = one<HTMLCanvasElement>('#cv');
  const video = one<HTMLVideoElement>('#push');
  const fog = one('.fog');
  const L0 = one('.L0');
  const L1 = one('.L1');
  const L2 = one('.L2');
  const L3 = one('.L3');
  const L4 = one('.L4');
  const heroCopy = one('.hero-copy');
  const heroLine = one('.hero-line');
  const h1 = one('.hero-copy h1');
  const hud = one('.hud');
  const cap = one('.caption');
  const hint = one('.hint');
  const rocks = all('.rock');
  const vWords = all('.L2 h2 .w');
  const vSide = all('.L2 .chip, .L2 p');
  const aWords = all('.acct .w');
  const hots = all('.hot');
  const cred = one('.cred');
  const card = one('.carbon');
  const num = one('.carbon .num b');
  const spark = one<SVGPolylineElement>('.carbon polyline');
  const rows = all('.feats li');
  const progBar = one('.prog i');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  let failed = false;
  const scrub: FrameScrubber = createScrubber(video, canvas, () => {
    failed = true;
  });
  const sparkLen = spark.getTotalLength();
  spark.style.strokeDasharray = String(sparkLen);

  // Hero layout: the island's fern tips sit on the lower half of the headline letters.
  const layoutHero = () => {
    const W = innerWidth;
    const H = innerHeight;
    if (W <= 820) {
      heroCopy.style.top = '';
      h1.style.fontSize = '';
      return;
    }
    const bw = W * 1.06;
    const bh = H * 1.12;
    const k = Math.max(bw / 1600, bh / 900);
    const fernTop = -0.09 * H + (bh - 900 * k) / 2 + 245 * k + 0.06 * H;
    let fs = Math.min(104, 72 * k);
    h1.style.fontSize = `${fs}px`;
    const lw = heroLine.scrollWidth;
    if (lw > W * 0.86) {
      fs *= (W * 0.86) / lw;
      h1.style.fontSize = `${fs}px`;
    }
    heroCopy.style.top = `${fernTop + 0.5 * fs - heroCopy.offsetHeight}px`;
  };

  const show = (el: HTMLElement, amount: number) => {
    el.style.visibility = amount <= 0 ? 'hidden' : '';
  };

  let sp = 0;
  let sx = 0;
  let sy = 0;
  let mx = 0;
  let my = 0;
  let last = performance.now();
  let raf = 0;

  const onPointer = (e: PointerEvent) => {
    mx = e.clientX / innerWidth - 0.5;
    my = e.clientY / innerHeight - 0.5;
  };

  const frame = (now: number) => {
    const dt = Math.min(64, now - last);
    last = now;
    const rect = root.getBoundingClientRect();
    const p = clamp(-rect.top / (root.offsetHeight - innerHeight));
    sp += (p - sp) * (1 - Math.pow(0.86, dt / 16.7));
    if (Math.abs(p - sp) < 0.0002) sp = p;
    const still = reduced.matches;
    sx += ((still ? 0 : mx) - sx) * 0.06;
    sy += ((still ? 0 : my) - sy) * 0.06;

    // video scrub
    const vp = ease(seg(sp, 0.05, 0.7));
    scrub.setWant(Math.round(vp * (scrub.count - 1)));

    // camera
    const camT = `translate3d(${-sx * 18}px, ${-sy * 12 + (1 - vp) * innerHeight * 0.06}px, 0) scale(${1 + 0.02 * (1 - vp)})`;
    for (const c of cams) c.style.transform = camT;

    // hand-off: high-res still -> identical frame 0 -> scrubbed video
    const shown = scrub.shown;
    const ho = failed ? 0 : shown < 0 ? 0 : shown === 0 ? seg(sp, 0.06, 0.105) : 1;
    plate.style.opacity = String(1 - ho);
    camF.style.opacity = String(1 - ho);
    show(plate, 1 - ho);
    camF.style.visibility = 1 - ho <= 0 ? 'hidden' : 'visible';

    // hero copy
    const h = seg(sp, 0.02, 0.1);
    heroCopy.style.transform = `translate3d(${-sx * 10}px, ${-h * 80 - sy * 6}px, 0) scale(${1 + h * 0.12})`;
    heroCopy.style.filter = `blur(${h * 14}px)`;
    heroCopy.style.opacity = String(1 - h);
    hud.style.transform = `translate3d(${sx * 26}px, ${sy * 18 - h * 40}px, 0)`;
    hud.style.opacity = String(1 - seg(sp, 0.02, 0.08));
    const ch = 1 - seg(sp, 0.01, 0.05);
    cap.style.opacity = String(ch);
    hint.style.opacity = String(ch);
    show(L0, 1 - h);
    show(L1, 1 - h);

    // floating rocks fly past the camera
    const fp = seg(sp, 0.02, 0.2);
    const fe = fp * fp;
    for (const r of rocks) {
      const x = Number(r.dataset.x);
      const y = Number(r.dataset.y);
      const d = Number(r.dataset.d);
      r.style.transform = `translate3d(${x * fp * 70 + sx * -24 * d}vw, ${y * fp * 60 + sy * -16 * d}vh, 0) scale(${1 + fe * 1.6 * d})`;
      r.style.filter = `blur(${fe * 5 * d}px)`;
      show(r, 1 - fp);
    }

    // fog bank rolls in from the left
    const fg = ease(seg(sp, 0.38, 0.47));
    fog.style.opacity = String(fg);
    fog.style.transform = `translate3d(${(fg - 1) * 18 + sx * -10}vw, ${sy * -6}px, 0)`;
    show(fog, fg);

    // vision
    const vIn = seg(sp, 0.16, 0.27);
    const vOut = seg(sp, 0.34, 0.42);
    vWords.forEach((w, i) => {
      const k = clamp(vIn * 1.6 - i * 0.08);
      w.style.transform = `translate3d(0, ${(1 - k) * 30 - vOut * 60}px, 0)`;
      w.style.filter = `blur(${(1 - k) * 12 + vOut * 14}px)`;
      w.style.opacity = String(k * (1 - vOut));
    });
    const side = clamp(vIn * 2 - 0.6) * (1 - vOut);
    for (const el of vSide) {
      el.style.opacity = String(side);
      el.style.transform = `translateY(${-vOut * 50}px)`;
    }
    show(L2, vIn * (1 - vOut));

    // discovery paragraph + hotspots
    const aIn = seg(sp, 0.45, 0.55);
    const aOut = seg(sp, 0.63, 0.68);
    aWords.forEach((w, i) => {
      const k = clamp(aIn * 2.2 - (i / aWords.length) * 1.2);
      w.style.opacity = String((0.15 + 0.85 * k) * (1 - aOut));
      w.style.filter = `blur(${(1 - k) * 6 + aOut * 10}px)`;
    });
    hots.forEach((el, i) => {
      const k = seg(sp, 0.49 + i * 0.02, 0.53 + i * 0.02);
      el.style.transform = `translate3d(${sx * -30}px, ${sy * -20}px, 0) scale(${k * (1 - aOut)})`;
    });
    show(L3, aIn * (1 - aOut));

    // station
    const sIn = seg(sp, 0.72, 0.82);
    cred.style.opacity = String(sIn);
    cred.style.transform = `translateY(${(1 - sIn) * 30}px)`;
    cred.style.filter = `blur(${(1 - sIn) * 8}px)`;
    const cIn = ease(seg(sp, 0.74, 0.86));
    card.style.opacity = String(cIn);
    card.style.transform = `translate3d(${sx * -14}px, ${(1 - cIn) * 60 + sy * -10}px, 0) rotateY(${sx * 8}deg) rotateX(${-sy * 8}deg)`;
    num.textContent = String(Math.round(16 * seg(sp, 0.76, 0.9)));
    spark.style.strokeDashoffset = String(sparkLen * (1 - seg(sp, 0.77, 0.92)));
    rows.forEach((r, i) => {
      const k = ease(seg(sp, 0.76 + i * 0.025, 0.82 + i * 0.025));
      r.style.opacity = String(k);
      r.style.transform = `translateX(${(1 - k) * 40}px)`;
    });
    show(L4, Math.max(sIn, cIn));

    progBar.style.transform = `scaleX(${sp})`;
    raf = requestAnimationFrame(frame);
  };

  const onResize = () => {
    layoutHero();
    scrub.resize();
  };
  layoutHero();
  void document.fonts.ready.then(layoutHero);
  addEventListener('resize', onResize);
  addEventListener('pointermove', onPointer, { passive: true });
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    removeEventListener('pointermove', onPointer);
    scrub.destroy();
  };
}
