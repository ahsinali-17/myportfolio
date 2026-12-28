import { useEffect, useRef } from "react";

// 2D canvas starfield replacing the React Three Fiber background
// (Phase 2, 2026-12-28). Same look: two layers of teal/orange points
// drifting slowly with pointer parallax. No three.js, so the initial
// bundle drops by roughly 260 kB gzip and low-end GPUs do far less work.
//
// Performance rules kept from the 3D optimization discussion:
// - DPR capped at 1.5 (retina phones would otherwise render 3x pixels)
// - point count scales with screen area, capped, fewer on small screens
// - animation pauses when the tab is hidden
// - prefers-reduced-motion draws one static frame, no animation

const COLORS = [
  { color: "#5eead4", alpha: 0.6, share: 0.62 }, // teal
  { color: "#f6a66d", alpha: 0.4, share: 0.38 }, // orange
];

const InteractiveCanvas = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let width = 0;
    let height = 0;
    let stars = [];
    let raf = 0;
    let running = false;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const buildStars = () => {
      const area = width * height;
      const count = Math.max(120, Math.min(420, Math.round(area / 4500)));
      stars = Array.from({ length: count }, () => {
        const layer = Math.random() < COLORS[0].share ? 0 : 1;
        return {
          x: Math.random(),
          y: Math.random(),
          z: 0.3 + Math.random() * 0.7, // depth: size, speed, parallax
          r: 0.6 + Math.random() * 1.4,
          layer,
          twinkle: Math.random() * Math.PI * 2,
        };
      });
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStars();
      if (reduceMotion) draw(0);
    };

    const draw = (time) => {
      ctx.clearRect(0, 0, width, height);
      // Ease pointer toward target for smooth parallax.
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;

      for (const star of stars) {
        const drift = reduceMotion ? 0 : time * 0.000008 * star.z;
        const x =
          (((star.x + drift) % 1) * width +
            pointer.x * 24 * star.z +
            width) %
          width;
        const y =
          (((star.y + drift * 0.6) % 1) * height +
            pointer.y * 24 * star.z +
            height) %
          height;
        const tw = reduceMotion
          ? 1
          : 0.75 + 0.25 * Math.sin(time * 0.001 + star.twinkle);
        const { color, alpha } = COLORS[star.layer];
        ctx.globalAlpha = alpha * star.z * tw;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, star.r * star.z, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const loop = (time) => {
      draw(time);
      if (running) raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (running || reduceMotion) return;
      running = true;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    const onPointerMove = (event) => {
      pointer.tx = event.clientX / window.innerWidth - 0.5;
      pointer.ty = event.clientY / window.innerHeight - 0.5;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    resize();
    start();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none z-0"
    />
  );
};

export default InteractiveCanvas;
