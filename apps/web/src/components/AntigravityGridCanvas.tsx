"use client";

import { useEffect, useRef, useState } from "react";

interface LatticeNode {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  isSubstation: boolean;
}

interface RipplePing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface NodeSprites {
  standard: HTMLCanvasElement;
  energized: HTMLCanvasElement;
  substation: HTMLCanvasElement;
  size: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function makeSprite(
  size: number,
  dpr: number,
  coreColor: string,
  haloRgba: string,
  coreRadius: number,
): HTMLCanvasElement {
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.round(size * dpr);
  offscreen.height = Math.round(size * dpr);
  const ctx = offscreen.getContext("2d");
  if (ctx === null) {
    return offscreen;
  }

  ctx.scale(dpr, dpr);
  const center = size / 2;
  const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
  grad.addColorStop(0, haloRgba);
  grad.addColorStop(0.45, haloRgba.replace(/[\d.]+\)$/, "0.16)"));
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(center, center, center, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(center, center, coreRadius, 0, Math.PI * 2);
  ctx.fill();

  return offscreen;
}

function buildSprites(dpr: number): NodeSprites {
  const size = 26;
  return {
    standard: makeSprite(size, dpr, "rgba(236, 230, 218, 0.42)", "rgba(169, 182, 200, 0.12)", 1.35),
    energized: makeSprite(size, dpr, "#D6B977", "rgba(214, 185, 119, 0.5)", 2.2),
    substation: makeSprite(size, dpr, "rgba(156, 196, 142, 0.75)", "rgba(156, 196, 142, 0.3)", 2.3),
    size,
  };
}

function buildLattice(width: number, height: number): {
  nodes: LatticeNode[];
  cols: number;
  rows: number;
} {
  const spacing = 72;
  const cols = Math.max(5, Math.floor(width / spacing) + 2);
  const rows = Math.max(4, Math.floor(height / spacing) + 2);
  const startX = (width - (cols - 1) * spacing) / 2;
  const startY = (height - (rows - 1) * spacing) / 2;

  const nodes: LatticeNode[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const homeX = startX + c * spacing;
      const homeY = startY + r * spacing;
      nodes.push({
        homeX,
        homeY,
        x: homeX,
        y: homeY,
        vx: 0,
        vy: 0,
        phase: (r * 0.55 + c * 0.33) % (Math.PI * 2),
        isSubstation: r % 3 === 1 && c % 4 === 2,
      });
    }
  }

  return { nodes, cols, rows };
}

export interface AntigravityGridCanvasProps {
  mode?: "hero" | "backdrop";
  showControls?: boolean;
}

export function AntigravityGridCanvas({
  mode = "backdrop",
  showControls = true,
}: AntigravityGridCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isUserPaused, setIsUserPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const userPausedRef = useRef(false);
  useEffect(() => {
    userPausedRef.current = isUserPaused;
  }, [isUserPaused]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (container === null || canvas === null) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let isReduced = motionQuery.matches;

    let width = Math.max(320, container.clientWidth);
    let height = Math.max(240, container.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let lattice = buildLattice(width, height);
    let sprites = buildSprites(dpr);
    const ripples: RipplePing[] = [];

    // Raw and exponentially smoothed pointer position, frame-rate independent
    let rawPointerX = width * 0.5;
    let rawPointerY = height * 0.45;
    let smoothPointerX = width * 0.5;
    let smoothPointerY = height * 0.45;
    let pointerVelX = 0;
    let pointerVelY = 0;
    let pointerEnergy = 0;
    let pointerInside = false;

    let isViewportVisible = true;
    let isTabVisible = document.visibilityState === "visible";
    let rafId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect.width));
      height = Math.max(240, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      lattice = buildLattice(width, height);
      sprites = buildSprites(dpr);
    };

    const draw = (staticFallback: boolean) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Ambient base glow
      const baseGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.35,
        30,
        width * 0.5,
        height * 0.45,
        Math.max(width, height) * 0.8,
      );
      baseGlow.addColorStop(
        0,
        mode === "hero" ? "rgba(214, 185, 119, 0.06)" : "rgba(169, 182, 200, 0.04)",
      );
      baseGlow.addColorStop(1, "rgba(24, 25, 28, 0)");
      ctx.fillStyle = baseGlow;
      ctx.fillRect(0, 0, width, height);

      // Soft cursor aura (kept faint so it never competes with text)
      if (!staticFallback && pointerEnergy > 0.01) {
        const cursorAura = ctx.createRadialGradient(
          smoothPointerX,
          smoothPointerY,
          0,
          smoothPointerX,
          smoothPointerY,
          230,
        );
        cursorAura.addColorStop(0, `rgba(214, 185, 119, ${(0.07 * pointerEnergy).toFixed(3)})`);
        cursorAura.addColorStop(0.5, `rgba(169, 182, 200, ${(0.03 * pointerEnergy).toFixed(3)})`);
        cursorAura.addColorStop(1, "rgba(24, 25, 28, 0)");
        ctx.fillStyle = cursorAura;
        ctx.fillRect(0, 0, width, height);
      }

      const { nodes, cols, rows } = lattice;
      const influenceRadius = 230;
      ctx.lineWidth = 0.75;

      const drawEdge = (a: LatticeNode, b: LatticeNode) => {
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const dist = pointerEnergy > 0.01 ? Math.hypot(midX - smoothPointerX, midY - smoothPointerY) : Infinity;

        let stroke = staticFallback ? "rgba(214, 185, 119, 0.12)" : "rgba(236, 230, 218, 0.07)";
        if (!staticFallback && dist < influenceRadius) {
          const falloff = smoothstep(influenceRadius, 0, dist) * pointerEnergy;
          const alpha = (0.07 + falloff * 0.33).toFixed(3);
          stroke = `rgba(214, 185, 119, ${alpha})`;
        }

        ctx.strokeStyle = stroke;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      };

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const idx = r * cols + c;
          const node = nodes[idx];
          if (node === undefined) {
            continue;
          }
          if (c + 1 < cols) {
            const right = nodes[idx + 1];
            if (right !== undefined) {
              drawEdge(node, right);
            }
          }
          if (r + 1 < rows) {
            const down = nodes[idx + cols];
            if (down !== undefined) {
              drawEdge(node, down);
            }
          }
        }
      }

      for (let i = 0; i < ripples.length; i += 1) {
        const ping = ripples[i];
        if (ping === undefined) {
          continue;
        }
        ctx.strokeStyle = `rgba(214, 185, 119, ${(ping.alpha * 0.5).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ping.x, ping.y, ping.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      const half = sprites.size / 2;
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (node === undefined) {
          continue;
        }
        const dist =
          pointerEnergy > 0.01 ? Math.hypot(node.x - smoothPointerX, node.y - smoothPointerY) : Infinity;
        const energized = !staticFallback && dist < influenceRadius * 0.85 && pointerEnergy > 0.2;
        const sprite = node.isSubstation
          ? sprites.substation
          : energized
            ? sprites.energized
            : sprites.standard;

        ctx.drawImage(sprite, node.x - half, node.y - half, sprites.size, sprites.size);
      }

      ctx.restore();
    };

    const step = (dt: number) => {
      elapsed += dt;

      // Exponential smoothing of pointer coordinates & energy (frame-rate independent)
      const pointerFollow = 1 - Math.exp(-14 * dt);
      const prevSmoothX = smoothPointerX;
      const prevSmoothY = smoothPointerY;

      smoothPointerX += (rawPointerX - smoothPointerX) * pointerFollow;
      smoothPointerY += (rawPointerY - smoothPointerY) * pointerFollow;

      const instVelX = (smoothPointerX - prevSmoothX) / dt;
      const instVelY = (smoothPointerY - prevSmoothY) / dt;
      const velBlend = 1 - Math.exp(-10 * dt);
      pointerVelX += (instVelX - pointerVelX) * velBlend;
      pointerVelY += (instVelY - pointerVelY) * velBlend;

      const targetEnergy = pointerInside ? 1 : 0;
      const energyRate = pointerInside ? 12 : 4.5;
      pointerEnergy += (targetEnergy - pointerEnergy) * (1 - Math.exp(-energyRate * dt));

      const { nodes } = lattice;
      const influenceRadius = 230;
      const springStiffness = 28;
      const springDamping = Math.exp(-6.8 * dt);

      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (node === undefined) {
          continue;
        }

        // Gentle traveling harmonic wave drift when idle
        const wave = Math.sin(elapsed * 0.4 + node.phase);
        const waveOrtho = Math.cos(elapsed * 0.35 + node.phase * 1.15);
        let targetX = node.homeX + wave * 1.2;
        let targetY = node.homeY + waveOrtho * 1.2;

        if (pointerEnergy > 0.005) {
          const dx = node.homeX - smoothPointerX;
          const dy = node.homeY - smoothPointerY;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.001 && dist < influenceRadius) {
            const falloff = smoothstep(influenceRadius, 0, dist) * pointerEnergy;
            const radialPush = falloff * 16;
            // Subtle velocity-coupled wake drag capped for smoothness
            const wakeX = Math.max(-8, Math.min(8, pointerVelX * 0.008)) * falloff;
            const wakeY = Math.max(-8, Math.min(8, pointerVelY * 0.008)) * falloff;
            targetX += (dx / dist) * radialPush + wakeX;
            targetY += (dy / dist) * radialPush + wakeY;
          }
        }

        for (let r = 0; r < ripples.length; r += 1) {
          const ping = ripples[r];
          if (ping === undefined) {
            continue;
          }
          const dx = node.homeX - ping.x;
          const dy = node.homeY - ping.y;
          const dist = Math.hypot(dx, dy);
          const ringDelta = Math.abs(dist - ping.radius);
          if (dist > 0.001 && ringDelta < 48) {
            const impulse = smoothstep(48, 0, ringDelta) * 9 * ping.alpha;
            targetX += (dx / dist) * impulse;
            targetY += (dy / dist) * impulse;
          }
        }

        const accelX = (targetX - node.x) * springStiffness;
        const accelY = (targetY - node.y) * springStiffness;
        node.vx = (node.vx + accelX * dt) * springDamping;
        node.vy = (node.vy + accelY * dt) * springDamping;
        node.x += node.vx * dt * 60 * 0.16 + node.vx * dt;
        node.y += node.vy * dt * 60 * 0.16 + node.vy * dt;
      }

      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const ping = ripples[i];
        if (ping === undefined) {
          continue;
        }
        ping.radius += 200 * dt;
        ping.alpha = Math.max(0, 1 - ping.radius / ping.maxRadius);
        if (ping.radius >= ping.maxRadius) {
          ripples.splice(i, 1);
        }
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const syncLoopState = () => {
      if (isReduced) {
        stopLoop();
        for (const node of lattice.nodes) {
          node.x = node.homeX;
          node.y = node.homeY;
          node.vx = 0;
          node.vy = 0;
        }
        draw(true);
        return;
      }

      const active = isViewportVisible && isTabVisible && !userPausedRef.current;
      if (!active) {
        stopLoop();
        draw(false);
        return;
      }

      if (rafId === null) {
        lastTime = performance.now();
        const frame = (now: number) => {
          const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.033);
          lastTime = now;
          step(dt);
          draw(false);
          if (!isReduced && isViewportVisible && isTabVisible && !userPausedRef.current) {
            rafId = requestAnimationFrame(frame);
          } else {
            rafId = null;
          }
        };
        rafId = requestAnimationFrame(frame);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const relX = event.clientX - rect.left;
      const relY = event.clientY - rect.top;
      if (relX >= -40 && relX <= rect.width + 40 && relY >= -40 && relY <= rect.height + 40) {
        rawPointerX = relX;
        rawPointerY = relY;
        pointerInside = true;
      } else {
        pointerInside = false;
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (isReduced || userPausedRef.current) {
        return;
      }
      const rect = container.getBoundingClientRect();
      const relX = event.clientX - rect.left;
      const relY = event.clientY - rect.top;
      if (relX >= 0 && relX <= rect.width && relY >= 0 && relY <= rect.height) {
        ripples.push({ x: relX, y: relY, radius: 4, maxRadius: 220, alpha: 0.6 });
      }
    };

    const onVisibility = () => {
      isTabVisible = document.visibilityState === "visible";
      syncLoopState();
    };

    const onMotionChange = (event: MediaQueryListEvent) => {
      isReduced = event.matches;
      setReducedMotion(isReduced);
      syncLoopState();
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry !== undefined) {
          isViewportVisible = entry.isIntersecting;
          syncLoopState();
        }
      },
      { threshold: 0.01 },
    );

    const resizeObserver = new ResizeObserver(() => {
      resize();
      draw(isReduced);
    });

    const initReducedTimer = window.setTimeout(() => {
      setReducedMotion(isReduced);
    }, 0);

    resize();
    intersectionObserver.observe(container);
    resizeObserver.observe(container);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    motionQuery.addEventListener("change", onMotionChange);
    syncLoopState();

    return () => {
      window.clearTimeout(initReducedTimer);
      stopLoop();
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, [isUserPaused, mode]);

  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0 overflow-hidden">
      <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
      {showControls && !reducedMotion && (
        <div className="pointer-events-auto absolute top-4 right-4 z-20">
          <button
            type="button"
            onClick={() => setIsUserPaused((prev) => !prev)}
            className="border border-[rgba(236,230,218,0.2)] bg-surface px-3 py-1.5 text-xs text-accent transition-colors hover:border-accent/50 hover:bg-surface-elevated"
          >
            {isUserPaused ? "Resume background" : "Pause background"}
          </button>
        </div>
      )}
    </div>
  );
}
