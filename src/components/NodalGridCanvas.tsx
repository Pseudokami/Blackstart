"use client";

import { useEffect, useId, useRef, useState } from "react";

interface GridNode {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  isHub: boolean;
}

interface NodeSpriteSet {
  nominal: HTMLCanvasElement;
  energized: HTMLCanvasElement;
  hub: HTMLCanvasElement;
  spriteSize: number;
}

function createNodeSprite(
  size: number,
  dpr: number,
  coreColor: string,
  haloColor: string,
  coreRadius: number,
): HTMLCanvasElement {
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.round(size * dpr);
  offscreen.height = Math.round(size * dpr);
  const octx = offscreen.getContext("2d");
  if (octx === null) {
    return offscreen;
  }

  octx.scale(dpr, dpr);
  const center = size / 2;
  const gradient = octx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, haloColor);
  gradient.addColorStop(0.45, haloColor.replace(/[\d.]+\)$/, "0.22)"));
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");

  octx.fillStyle = gradient;
  octx.beginPath();
  octx.arc(center, center, center, 0, Math.PI * 2);
  octx.fill();

  octx.fillStyle = coreColor;
  octx.beginPath();
  octx.arc(center, center, coreRadius, 0, Math.PI * 2);
  octx.fill();

  return offscreen;
}

function buildSpriteSet(dpr: number): NodeSpriteSet {
  const spriteSize = 28;
  return {
    nominal: createNodeSprite(spriteSize, dpr, "#38bdf8", "rgba(56, 189, 248, 0.45)", 2.2),
    energized: createNodeSprite(spriteSize, dpr, "#f59e0b", "rgba(245, 158, 11, 0.72)", 3.0),
    hub: createNodeSprite(spriteSize, dpr, "#10b981", "rgba(16, 185, 129, 0.65)", 3.5),
    spriteSize,
  };
}

function buildGridNodes(width: number, height: number): {
  nodes: GridNode[];
  cols: number;
  rows: number;
} {
  const spacing = 46;
  const cols = Math.max(4, Math.floor((width - 32) / spacing) + 1);
  const rows = Math.max(3, Math.floor((height - 32) / spacing) + 1);
  const offsetX = (width - (cols - 1) * spacing) / 2;
  const offsetY = (height - (rows - 1) * spacing) / 2;

  const nodes: GridNode[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const homeX = offsetX + c * spacing;
      const homeY = offsetY + r * spacing;
      const isHub = (r === 1 || r === rows - 2) && (c % 5 === 2);
      nodes.push({
        homeX,
        homeY,
        x: homeX,
        y: homeY,
        vx: 0,
        vy: 0,
        phase: (r * 0.65 + c * 0.4) % (Math.PI * 2),
        isHub,
      });
    }
  }

  return { nodes, cols, rows };
}

export function NodalGridCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const titleId = useId();

  const [isUserPaused, setIsUserPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [telemetryMode, setTelemetryMode] = useState<"active" | "paused" | "static">(
    "active",
  );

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
    let reducedMotion = motionQuery.matches;
    setPrefersReducedMotion(reducedMotion);

    let width = Math.max(320, container.clientWidth);
    let height = Math.max(240, container.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let grid = buildGridNodes(width, height);
    let sprites = buildSpriteSet(dpr);

    let pointerX = -9999;
    let pointerY = -9999;
    let pointerActive = false;

    let isVisibleInViewport = true;
    let isTabVisible = document.visibilityState === "visible";
    let rafId: number | null = null;
    let lastTimestamp = performance.now();
    let elapsedTime = 0;

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect.width));
      height = Math.max(240, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      grid = buildGridNodes(width, height);
      sprites = buildSpriteSet(dpr);
    };

    const drawGridFrame = (staticMode: boolean) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Background radial depth
      ctx.fillStyle = "#06090f";
      ctx.fillRect(0, 0, width, height);

      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      bgGrad.addColorStop(0, "rgba(14, 116, 144, 0.14)");
      bgGrad.addColorStop(1, "rgba(6, 9, 15, 0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const { nodes, cols, rows } = grid;
      const interactionRadius = 155;

      // Draw orthogonal feeder schematic edges
      ctx.lineWidth = staticMode ? 1.1 : 1;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const idx = r * cols + c;
          const node = nodes[idx];
          if (node === undefined) {
            continue;
          }

          const dxP = node.x - pointerX;
          const dyP = node.y - pointerY;
          const distP = Math.hypot(dxP, dyP);
          const nearPointer = !staticMode && pointerActive && distP < interactionRadius;

          if (c + 1 < cols) {
            const right = nodes[idx + 1];
            if (right !== undefined) {
              ctx.strokeStyle = nearPointer
                ? "rgba(245, 158, 11, 0.42)"
                : staticMode
                  ? "rgba(56, 189, 248, 0.24)"
                  : "rgba(56, 189, 248, 0.14)";
              ctx.beginPath();
              ctx.moveTo(node.x, node.y);
              ctx.lineTo(right.x, right.y);
              ctx.stroke();
            }
          }

          if (r + 1 < rows) {
            const below = nodes[idx + cols];
            if (below !== undefined) {
              ctx.strokeStyle = nearPointer
                ? "rgba(245, 158, 11, 0.36)"
                : staticMode
                  ? "rgba(56, 189, 248, 0.22)"
                  : "rgba(56, 189, 248, 0.12)";
              ctx.beginPath();
              ctx.moveTo(node.x, node.y);
              ctx.lineTo(below.x, below.y);
              ctx.stroke();
            }
          }
        }
      }

      // Blit cached offscreen node sprites
      const halfSprite = sprites.spriteSize / 2;
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (node === undefined) {
          continue;
        }
        const distP = Math.hypot(node.x - pointerX, node.y - pointerY);
        const isEnergized = !staticMode && pointerActive && distP < interactionRadius;
        const sprite = node.isHub
          ? sprites.hub
          : isEnergized
            ? sprites.energized
            : sprites.nominal;

        ctx.drawImage(
          sprite,
          node.x - halfSprite,
          node.y - halfSprite,
          sprites.spriteSize,
          sprites.spriteSize,
        );
      }

      ctx.restore();
    };

    const stepSimulation = (deltaSeconds: number) => {
      elapsedTime += deltaSeconds;
      const { nodes } = grid;
      const influenceRadius = 155;
      const stiffness = 18;
      const damping = 0.84;

      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (node === undefined) {
          continue;
        }

        const driftX = Math.sin(elapsedTime * 1.1 + node.phase) * 2.2;
        const driftY = Math.cos(elapsedTime * 0.95 + node.phase) * 2.2;
        let targetX = node.homeX + driftX;
        let targetY = node.homeY + driftY;

        if (pointerActive) {
          const dx = node.homeX - pointerX;
          const dy = node.homeY - pointerY;
          const distance = Math.hypot(dx, dy);
          if (distance > 0.001 && distance < influenceRadius) {
            const force = (1 - distance / influenceRadius) * 22;
            targetX += (dx / distance) * force;
            targetY += (dy / distance) * force;
          }
        }

        node.vx = (node.vx + (targetX - node.x) * stiffness * deltaSeconds) * damping;
        node.vy = (node.vy + (targetY - node.y) * stiffness * deltaSeconds) * damping;
        node.x += node.vx;
        node.y += node.vy;
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const updateLifecycle = () => {
      if (reducedMotion) {
        stopLoop();
        for (const node of grid.nodes) {
          node.x = node.homeX;
          node.y = node.homeY;
          node.vx = 0;
          node.vy = 0;
        }
        drawGridFrame(true);
        setTelemetryMode("static");
        return;
      }

      const shouldRun = isVisibleInViewport && isTabVisible && !userPausedRef.current;
      if (!shouldRun) {
        stopLoop();
        drawGridFrame(false);
        setTelemetryMode("paused");
        return;
      }

      setTelemetryMode("active");
      if (rafId === null) {
        lastTimestamp = performance.now();
        const tick = (now: number) => {
          const rawDelta = (now - lastTimestamp) / 1000;
          const clampedDelta = Math.min(Math.max(rawDelta, 0.001), 0.05);
          lastTimestamp = now;

          stepSimulation(clampedDelta);
          drawGridFrame(false);

          if (!reducedMotion && isVisibleInViewport && isTabVisible && !userPausedRef.current) {
            rafId = requestAnimationFrame(tick);
          } else {
            rafId = null;
          }
        };
        rafId = requestAnimationFrame(tick);
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = event.clientX - rect.left;
      pointerY = event.clientY - rect.top;
      pointerActive = true;
    };

    const handlePointerLeave = () => {
      pointerActive = false;
      pointerX = -9999;
      pointerY = -9999;
    };

    const handleVisibilityChange = () => {
      isTabVisible = document.visibilityState === "visible";
      updateLifecycle();
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      setPrefersReducedMotion(reducedMotion);
      updateLifecycle();
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry !== undefined) {
          isVisibleInViewport = entry.isIntersecting;
          updateLifecycle();
        }
      },
      { threshold: 0.05 },
    );

    const resizeObserver = new ResizeObserver(() => {
      resizeCanvas();
      drawGridFrame(reducedMotion);
    });

    resizeCanvas();
    intersectionObserver.observe(container);
    resizeObserver.observe(container);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    motionQuery.addEventListener("change", handleMotionChange);

    updateLifecycle();

    return () => {
      stopLoop();
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery.removeEventListener("change", handleMotionChange);
    };
  }, [isUserPaused]);

  const toggleLabel = isUserPaused ? "Resume grid" : "Pause grid";

  return (
    <section
      aria-labelledby={titleId}
      className="relative overflow-hidden rounded-xl border border-border-grid bg-obsidian shadow-2xl"
    >
      <div ref={containerRef} className="relative h-72 w-full sm:h-80">
        <canvas
          ref={canvasRef}
          aria-label="Interactive rural electric cooperative nodal feeder topology mesh"
          className="block h-full w-full cursor-crosshair"
        />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/45 to-transparent" />

        <div className="absolute inset-x-0 bottom-0 flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-end sm:p-6">
          <div className="max-w-2xl">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-grid-cyan/30 bg-surface/90 px-3 py-1 font-mono text-xs text-grid-cyan">
              <span
                className="telemetry-pulse inline-block h-2 w-2 rounded-full bg-nominal"
                aria-hidden="true"
              />
              <span>AIR-GAPPED OT READ-ONLY TOPOLOGY</span>
            </div>
            <h2
              id={titleId}
              className="text-xl font-semibold tracking-tight text-text-primary sm:text-2xl"
            >
              BLACKSTART Rural Distribution Telemetry Mesh
            </h2>
            <p className="mt-1 text-sm text-text-muted">
              Passive High-DPI feeder observability across rural Electric Cooperatives. Zero SCADA
              breaker actuation paths.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-md border border-border-grid bg-surface/90 px-2.5 py-1.5 font-mono text-xs text-text-muted">
              {telemetryMode === "static"
                ? "STATIC SCHEMATIC (REDUCED MOTION)"
                : telemetryMode === "paused"
                  ? "MESH PAUSED"
                  : "MESH LIVE (60FPS CAP)"}
            </span>
            {!prefersReducedMotion && (
              <button
                type="button"
                onClick={() => setIsUserPaused((prev) => !prev)}
                className="rounded-md border border-grid-cyan/50 bg-surface-elevated px-3.5 py-1.5 font-mono text-xs font-medium text-grid-cyan transition-colors hover:bg-grid-cyan/15"
              >
                {toggleLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
