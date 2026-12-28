import { useEffect, useMemo, useRef, useState, Suspense } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, CanvasTexture } from "three";

// Pure mathematical sphere distribution helper to avoid external module ESM import quirks
const generateInSphere = (count, radius) => {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * 2.0 * Math.PI;
    const phi = Math.acos(2.0 * v - 1.0);
    const r = radius * Math.cbrt(Math.random());
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  return positions;
};

// Round soft sprite so points render as circles, not squares.
const makeCircleTexture = () => {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(
    size / 2, size / 2, 0,
    size / 2, size / 2, size / 2,
  );
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.9)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
};

function ParticleStars({ color1 = "#5eead4", color2 = "#f6a66d" }) {
  const circleTexture = useMemo(makeCircleTexture, []);
  useEffect(() => () => circleTexture.dispose(), [circleTexture]);
  const ref1 = useRef();
  const ref2 = useRef();

  // Same counts as before on desktop; fewer points on small screens
  // where the GPU is weaker and the difference is not visible.
  const smallScreen =
    typeof window !== "undefined" && window.innerWidth < 768;
  const [sphere1] = useState(() =>
    generateInSphere(smallScreen ? 450 : 800, 1.3),
  );
  const [sphere2] = useState(() =>
    generateInSphere(smallScreen ? 300 : 500, 1.8),
  );

  useFrame((state) => {
    const time = state.clock.getElapsedTime();
    const pointerX = state.pointer.x;
    const pointerY = state.pointer.y;

    // Slow automatic rotation combined with pointer reactive rotation (parallax effect)
    if (ref1.current) {
      ref1.current.rotation.y = time * 0.03 + pointerX * 0.15;
      ref1.current.rotation.x = time * 0.02 - pointerY * 0.15;
    }

    if (ref2.current) {
      ref2.current.rotation.y = -time * 0.05 + pointerX * 0.25;
      ref2.current.rotation.x = -time * 0.03 - pointerY * 0.25;
    }
  });

  // Plain three.js points; drei is not needed for two point clouds and
  // pulled a large dependency tree into the bundle.
  const geometry1 = useMemo(() => {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(sphere1, 3));
    return geo;
  }, [sphere1]);
  const geometry2 = useMemo(() => {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(sphere2, 3));
    return geo;
  }, [sphere2]);
  useEffect(
    () => () => {
      geometry1.dispose();
      geometry2.dispose();
    },
    [geometry1, geometry2],
  );

  return (
    <group>
      {/* Primary particles (Teal) */}
      <points ref={ref1} geometry={geometry1} frustumCulled={false}>
        <pointsMaterial
          transparent
          map={circleTexture}
          alphaTest={0.01}
          color={color1}
          size={0.015}
          sizeAttenuation={true}
          depthWrite={false}
          opacity={0.6}
        />
      </points>
      {/* Secondary particles (Orange) */}
      <points ref={ref2} geometry={geometry2} frustumCulled={false}>
        <pointsMaterial
          transparent
          map={circleTexture}
          alphaTest={0.01}
          color={color2}
          size={0.02}
          sizeAttenuation={true}
          depthWrite={false}
          opacity={0.4}
        />
      </points>
    </group>
  );
}

const InteractiveCanvas = () => {
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const [tabVisible, setTabVisible] = useState(!document.hidden);

  useEffect(() => {
    const onVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () =>
      document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  if (reduceMotion) {
    return null;
  }

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-none z-0">
      <Canvas
        camera={{ position: [0, 0, 1] }}
        // DPR cap: retina phones would otherwise render 3x pixels.
        dpr={[1, 1.5]}
        // Pause rendering entirely while the tab is hidden.
        frameloop={tabVisible ? "always" : "never"}
        gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
        }}
      >
        <Suspense fallback={null}>
          <ParticleStars />
        </Suspense>
      </Canvas>
    </div>
  );
};

export default InteractiveCanvas;
