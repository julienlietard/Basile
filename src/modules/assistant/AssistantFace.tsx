import { useEffect, useState, type RefObject } from "react";
import { cn } from "@/core/utils/cn";

export type FaceMood = "idle" | "happy" | "attentive";

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Blinks now and then, at an irregular, human pace (sometimes twice). */
function useBlink(enabled: boolean): boolean {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          setClosed(true);
          window.setTimeout(() => setClosed(false), 130);
          if (Math.random() < 0.2) {
            window.setTimeout(() => setClosed(true), 260);
            window.setTimeout(() => setClosed(false), 390);
          }
          schedule();
        },
        2600 + Math.random() * 4200,
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [enabled]);
  return closed;
}

/** Where the eyes look: a small offset toward the pointer, smoothed by the CSS transition. */
function useGaze(anchor: RefObject<HTMLElement | null>, enabled: boolean) {
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = anchor.current?.getBoundingClientRect();
        if (!box) return;
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height / 2);
        const distance = Math.hypot(dx, dy) || 1;
        const pull = Math.min(1, distance / 260);
        setGaze({ x: (dx / distance) * 1.7 * pull, y: (dy / distance) * 1.3 * pull });
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [anchor, enabled]);
  return gaze;
}

/**
 * Basile's face: two capsule eyes, a soft smile and a basil leaf (the name means basil).
 * Purely decorative; whoever uses it labels the control around it.
 */
export function AssistantFace({
  anchor,
  mood = "idle",
  size = 34,
}: {
  /** Element whose centre the eyes measure the pointer from. */
  anchor: RefObject<HTMLElement | null>;
  mood?: FaceMood;
  size?: number;
}) {
  const [animated] = useState(() => !prefersReducedMotion());
  const blinking = useBlink(animated);
  const gaze = useGaze(anchor, animated);
  const look = mood === "attentive" ? { x: 0, y: -1.4 } : gaze;
  const eyeScale = blinking ? 0.1 : mood === "happy" ? 0.62 : 1;

  return (
    <svg
      aria-hidden
      viewBox="0 0 40 40"
      width={size}
      height={size}
      className={cn(
        "overflow-visible",
        animated && "animate-[bn-breathe_5.2s_ease-in-out_infinite]",
      )}
    >
      {/* Basil leaf, tilted on the top right. */}
      <path
        d="M27.6 7.4c2.9-3.6 7.3-4.3 9.4-3.9.4 2.2-.6 6.5-4.4 9-2.4 1.6-5 1.5-6.2.9-.5-1.4-.4-3.8 1.2-6Z"
        className="fill-basil"
        style={{
          transformOrigin: "27px 12px",
          transform: mood === "happy" ? "rotate(-12deg)" : "rotate(0deg)",
          transition: "transform 520ms var(--bn-spring)",
        }}
      />
      <path
        d="M26.7 12.6c2.3-2.4 5-4.4 7.8-6"
        className="stroke-bg"
        strokeWidth={0.9}
        strokeLinecap="round"
        fill="none"
      />
      <g
        style={{
          transform: `translate(${look.x}px, ${look.y}px)`,
          transition: "transform 420ms var(--bn-ease)",
        }}
      >
        {[14.2, 25.8].map((cx) => (
          <rect
            key={cx}
            x={cx - 1.9}
            y={14.4}
            width={3.8}
            height={8.2}
            rx={1.9}
            className="fill-fg"
            style={{
              transformBox: "fill-box",
              transformOrigin: "center",
              transform: `scaleY(${eyeScale})`,
              transition: `transform ${blinking ? 70 : 220}ms var(--bn-ease)`,
            }}
          />
        ))}
      </g>
      <path
        d="M15.2 27.4c2.9 2.6 6.7 2.6 9.6 0"
        className="stroke-fg"
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
        style={{
          transformBox: "fill-box",
          transformOrigin: "center top",
          transform: mood === "happy" ? "scale(1.18, 1.35)" : "scale(1)",
          transition: "transform 420ms var(--bn-spring)",
        }}
      />
    </svg>
  );
}
