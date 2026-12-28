import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import InteractiveCanvas from "./InteractiveCanvas";

gsap.registerPlugin(ScrollTrigger);

const DynamicBg = () => {
  const containerRef = useRef(null);

  useGSAP(
    () => {
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (reduceMotion) {
        gsap.set(".dyn-blob-1", {
          x: () => window.innerWidth * 0.1,
          y: () => window.innerHeight * 0.1,
          scale: 1,
          "--blob-color": "#5eead4",
        });
        gsap.set(".dyn-blob-2", {
          x: () => window.innerWidth * 0.6,
          y: () => window.innerHeight * 0.6,
          scale: 1,
          "--blob-color": "#f6a66d",
        });
        return;
      }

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

      const isMainPage = !!document.querySelector("#home");

      function transitionToState(state) {
        gsap.to(".dyn-blob-1", {
          x: () => (window.innerWidth * state.blob1.left) / 100,
          y: () => (window.innerHeight * state.blob1.top) / 100,
          scale: state.blob1.scale,
          "--blob-color": state.blob1.color,
          duration: 2.2,
          ease: "power2.out",
          overwrite: "auto",
        });

        gsap.to(".dyn-blob-2", {
          x: () => (window.innerWidth * state.blob2.left) / 100,
          y: () => (window.innerHeight * state.blob2.top) / 100,
          scale: state.blob2.scale,
          "--blob-color": state.blob2.color,
          duration: 2.2,
          ease: "power2.out",
          overwrite: "auto",
        });
      }

      // Idle Mode animation (pages without sections, e.g. /chat).
      // Each blob reschedules only itself; the old version scheduled
      // both from both onComplete handlers and doubled forever.
      const idleColors = ["#5eead4", "#f6a66d", "#fca5a5", "#86efac"];
      const animateIdleBlob = (selector, minDur, maxDur) => {
        gsap.to(selector, {
          x: () => (window.innerWidth * gsap.utils.random(10, 85)) / 100,
          y: () => (window.innerHeight * gsap.utils.random(10, 85)) / 100,
          scale: gsap.utils.random(0.8, 1.4),
          "--blob-color": gsap.utils.random(idleColors),
          duration: gsap.utils.random(minDur, maxDur),
          ease: "sine.inOut",
          onComplete: () => animateIdleBlob(selector, minDur, maxDur),
        });
      };
      const animateIdle = () => {
        animateIdleBlob(".dyn-blob-1", 3, 8);
        animateIdleBlob(".dyn-blob-2", 8, 12);
      };

      if (!isMainPage) {
        animateIdle();
      } else {
        // Setup triggers for each section on the main page
        sectionStates.forEach((state) => {
          const element = document.querySelector(state.id);
          if (element) {
            ScrollTrigger.create({
              trigger: element,
              start: "top 50%",
              end: "bottom 50%",
              onToggle: (self) => {
                if (self.isActive) {
                  transitionToState(state);
                }
              },
            });
          }
        });

        // Set initial position
        transitionToState(sectionStates[0]);
      }

      // Force recalculation of ScrollTrigger coordinates to account for lazy-loaded pages loading in
      const refreshTimer1 = setTimeout(() => ScrollTrigger.refresh(), 800);
      const refreshTimer2 = setTimeout(() => ScrollTrigger.refresh(), 2500);

      return () => {
        clearTimeout(refreshTimer1);
        clearTimeout(refreshTimer2);
      };
    },
    { scope: containerRef },
  );

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[-20] overflow-hidden pointer-events-none select-none w-screen h-screen"
    >
      {/* Dynamic Blobs: radial gradient instead of a 130-150px blur
          filter, which repainted a huge area on low-end GPUs. */}
      <div
        className="dyn-blob-1 absolute w-[600px] h-[600px] rounded-full opacity-25 will-change-transform left-0 top-0"
        style={{
          "--blob-color": "#5eead4",
          background:
            "radial-gradient(circle, var(--blob-color) 0%, transparent 70%)",
        }}
      ></div>
      <div
        className="dyn-blob-2 absolute w-[700px] h-[700px] rounded-full opacity-20 will-change-transform left-0 top-0"
        style={{
          "--blob-color": "#f6a66d",
          background:
            "radial-gradient(circle, var(--blob-color) 0%, transparent 70%)",
        }}
      ></div>

      {/* Interactive 2D starfield (was React Three Fiber) */}
      <InteractiveCanvas />
    </div>
  );
};

export default DynamicBg;
