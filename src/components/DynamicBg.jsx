import { lazy, Suspense, useEffect, useRef, useState } from "react";
// Lazy: three.js loads after first paint, not in the initial bundle.
const InteractiveCanvas = lazy(() => import("./InteractiveCanvas"));

// Blob movement uses plain IntersectionObserver + CSS transitions.
// The GSAP version only started reacting after navigating to /chat and
// back (a remount); on first load, with lazy sections and the loader,
// its setup never took effect. No animation library in between now:
// section crosses viewport middle -> style change -> CSS transitions it.
const BLOB_TRANSITION =
  "left 2.2s cubic-bezier(0.22, 1, 0.36, 1), top 2.2s cubic-bezier(0.22, 1, 0.36, 1), background-color 2.2s ease, transform 2.2s cubic-bezier(0.22, 1, 0.36, 1)";

const DynamicBg = () => {
  const blob1Ref = useRef(null);
  const blob2Ref = useRef(null);
  // Mount the 3D canvas only after the page has loaded and the browser
  // is idle, so the three.js chunk never competes with the hero image,
  // fonts or first paint on slow connections. Blobs show immediately.
  const [show3D, setShow3D] = useState(false);
  useEffect(() => {
    let idleId;
    let timer;
    const schedule = () => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(() => setShow3D(true), {
          timeout: 2500,
        });
      } else {
        timer = setTimeout(() => setShow3D(true), 1200);
      }
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idleId) window.cancelIdleCallback(idleId);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const blob1 = blob1Ref.current;
    const blob2 = blob2Ref.current;
    if (!blob1 || !blob2) return;

    const applyBlob = (el, { left, top, scale, color }) => {
      el.style.left = `${left}vw`;
      el.style.top = `${top}vh`;
      el.style.transform = `scale(${scale})`;
      el.style.backgroundColor = color;
    };
    const applyState = (state) => {
      applyBlob(blob1, state.blob1);
      applyBlob(blob2, state.blob2);
    };

  // Positions and colors for each section - alternating viewport coordinates for full screen crossover sweep
  const sectionStates = [
    {
      id: "#home",
      blob1: { left: 80, top: 15, scale: 1.0, color: "#5eead4" }, // Right
      blob2: { left: 70, top: 20, scale: 0.9, color: "#f6a66d" }, // Left
    },
    {
      id: "#about",
      blob1: { left: 10, top: 60, scale: 1.2, color: "#945dd6" }, // Left
      blob2: { left: 15, top: 65, scale: 1.1, color: "#5eead4" }, // Right
    },
    {
      id: "#skills",
      blob1: { left: 80, top: 25, scale: 1.1, color: "#ec4899" }, // Right
      blob2: { left: 75, top: 20, scale: 1.2, color: "#f6a66d" }, // Left
    },
    {
      id: "#projects",
      blob1: { left: 10, top: 65, scale: 1.3, color: "#3b82f6" }, // Left
      blob2: { left: 15, top: 60, scale: 1.0, color: "#86efac" }, // Mint Green
    },
    {
      id: "#certificates",
      blob1: { left: 75, top: 20, scale: 1.2, color: "#f59e0b" }, // Right
      blob2: { left: 70, top: 22, scale: 1.1, color: "#ec4899" }, // Magenta
    },
    {
      id: "#experience",
      blob1: { left: 10, top: 65, scale: 1.2, color: "#8b5cf6" }, // Left
      blob2: { left: 15, top: 60, scale: 1.3, color: "#3b82f6" }, // Vibrant Blue
    },
    {
      id: "#contact",
      blob1: { left: 80, top: 25, scale: 1.4, color: "#f6a66d" }, // Right
      blob2: { left: 85, top: 20, scale: 0.9, color: "#fca5a5" }, // Rose Red
    },
  ];


    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) {
      blob1.style.transition = "none";
      blob2.style.transition = "none";
      applyState(sectionStates[0]);
      return;
    }

    const isMainPage = !!document.querySelector("#home");
    const timers = [];
    let observer;
    let onScroll;

    if (!isMainPage) {
      // Idle drift on pages without sections (e.g. /chat). Each blob
      // reschedules only itself.
      const idleColors = ["#5eead4", "#f6a66d", "#fca5a5", "#86efac"];
      const random = (min, max) => min + Math.random() * (max - min);
      const drift = (el, minDur, maxDur) => {
        const duration = random(minDur, maxDur);
        el.style.transitionDuration = `${duration}s`;
        applyBlob(el, {
          left: random(10, 85),
          top: random(10, 85),
          scale: random(0.8, 1.4),
          color: idleColors[Math.floor(Math.random() * idleColors.length)],
        });
        timers.push(setTimeout(() => drift(el, minDur, maxDur), duration * 1000));
      };
      drift(blob1, 3, 8);
      drift(blob2, 8, 12);
    } else {
      applyState(sectionStates[0]);
      const stateById = new Map(sectionStates.map((st) => [st.id, st]));
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const state = stateById.get(`#${entry.target.id}`);
              if (state) applyState(state);
            }
          }
        },
        { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
      );
      sectionStates.forEach((state) => {
        const element = document.querySelector(state.id);
        if (element) observer.observe(element);
      });

      // Scroll fallback: whichever section contains the viewport
      // middle wins. Belt and braces alongside the observer, in case
      // smooth-scroll/lazy layout ever stops observer entries firing
      // on first load.
      let currentId = "#home";
      let ticking = false;
      const checkSection = () => {
        ticking = false;
        const middle = window.innerHeight / 2;
        for (const state of sectionStates) {
          const element = document.querySelector(state.id);
          if (!element) continue;
          const rect = element.getBoundingClientRect();
          if (rect.top <= middle && rect.bottom >= middle) {
            if (state.id !== currentId) {
              currentId = state.id;
              applyState(state);
            }
            break;
          }
        }
      };
      onScroll = () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(checkSection);
        }
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      // Sections lazy-load and grow; re-check once they have settled.
      timers.push(setTimeout(checkSection, 1500));
      timers.push(setTimeout(checkSection, 3500));
    }

    return () => {
      observer?.disconnect();
      if (onScroll) window.removeEventListener("scroll", onScroll);
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[-20] overflow-hidden pointer-events-none select-none w-screen h-screen">
      {/* Dynamic Blobs */}
      <div
        ref={blob1Ref}
        className="absolute w-[350px] h-[350px] rounded-full bg-[var(--color-primary)] opacity-20 blur-[130px] will-change-transform left-0 top-0"
        style={{ transition: BLOB_TRANSITION }}
      ></div>
      <div
        ref={blob2Ref}
        className="absolute w-[400px] h-[400px] rounded-full bg-[var(--color-secondary)] opacity-15 blur-[150px] will-change-transform left-0 top-0"
        style={{ transition: BLOB_TRANSITION }}
      ></div>

      {/* Interactive 3D Particles (lazy, delayed mount) */}
      {show3D && (
        <Suspense fallback={null}>
          <InteractiveCanvas />
        </Suspense>
      )}
    </div>
  );
};

export default DynamicBg;
