"use client";

import { useRef, useState } from "react";
import { SundayMessage } from "@/components/sunday-message";

type Thumb = { id: number; x: number; y: number; dx: number; dy: number; spin: number; size: number; delay: number };

let nextId = 0;

/** One 👍 flying out from where the card was tapped, then fading; removed when done. */
function FlyingThumb({ t, onDone }: { t: Thumb; onDone: (id: number) => void }) {
  return (
    <span
      aria-hidden
      ref={(el) => {
        if (!el || el.dataset.started) return;
        el.dataset.started = "1";
        el.animate(
          [
            { transform: "translate(-50%, -50%) scale(0.4) rotate(0deg)", opacity: 0 },
            { transform: "translate(-50%, -50%) scale(1) rotate(0deg)", opacity: 1, offset: 0.15 },
            { transform: `translate(calc(-50% + ${t.dx}px), calc(-50% + ${t.dy}px)) scale(0.9) rotate(${t.spin}deg)`, opacity: 0 },
          ],
          { duration: 900, delay: t.delay, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "both" },
        ).onfinish = () => onDone(t.id);
      }}
      className="pointer-events-none absolute z-20 select-none"
      style={{ left: t.x, top: t.y, fontSize: t.size }}
    >
      👍
    </span>
  );
}

/**
 * The home page's countdown card while it says thank you (after an EM / CM Sunday service they
 * served at). Tapping it makes the card shake (and the phone buzz, where it can) and shoots out
 * little thumbs up.
 */
export function ThanksCard(props: Omit<React.ComponentProps<typeof SundayMessage>, "set">) {
  const card = useRef<HTMLButtonElement>(null);
  const [thumbs, setThumbs] = useState<Thumb[]>([]);

  const celebrate = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = card.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    // From where it was tapped; a keyboard press (no position) uses the middle.
    const x = e.clientX ? e.clientX - box.left : box.width / 2;
    const y = e.clientY ? e.clientY - box.top : box.height / 2;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!calm) {
      el.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-6px) rotate(-1deg)" },
          { transform: "translateX(6px) rotate(1deg)" },
          { transform: "translateX(-5px) rotate(-0.5deg)" },
          { transform: "translateX(5px) rotate(0.5deg)" },
          { transform: "translateX(-2px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 450, easing: "ease-in-out" },
      );
    }
    navigator.vibrate?.(80);
    const burst: Thumb[] = Array.from({ length: 12 }, (_, i) => {
      // Mostly upwards, fanned out to either side.
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2;
      const distance = (calm ? 50 : 90) + Math.random() * (calm ? 40 : 90);
      return {
        id: nextId++,
        x,
        y,
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance,
        spin: (Math.random() - 0.5) * 80,
        size: 16 + Math.random() * 12,
        delay: i * 25,
      };
    });
    setThumbs((ts) => [...ts, ...burst]);
  };

  return (
    <section aria-label="Countdown" className="relative">
      <button
        ref={card}
        type="button"
        onClick={celebrate}
        title="Tap for a thumbs up"
        className="block w-full cursor-pointer rounded-xl bg-ink p-6 text-left text-ink-foreground"
      >
        {/* One of several, picked at random per visit from the ones that suit them. */}
        <span role="status" className="block">
          <SundayMessage set="thanks" {...props} />
        </span>
      </button>
      {thumbs.map((t) => (
        <FlyingThumb key={t.id} t={t} onDone={(id) => setThumbs((ts) => ts.filter((x) => x.id !== id))} />
      ))}
    </section>
  );
}
