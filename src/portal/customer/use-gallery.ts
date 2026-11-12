import { useEffect, useRef, useState } from "react";
import { nextPhoto, shouldAdvanceGallery } from "./gallery-state";

export const HOTEL_SLIDE_INTERVAL_MS=3000;
export function useGallery(count: number, identity?: string, intervalMs=HOTEL_SLIDE_INTERVAL_MS) {
  const container = useRef<HTMLElement>(null);
  const [selected, setSelected] = useState(0),
    [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(typeof document==='undefined'||!document.hidden),
    [inView, setInView] = useState(false);
  const [hovering, setHovering] = useState(false),
    [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof matchMedia!=='undefined'&&matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const autoplay = shouldAdvanceGallery({
    count,
    paused,
    reducedMotion,
    visible,
    inView,
    interacting: hovering || focused,
  });
  useEffect(() => {
    setSelected(0);
    setPaused(false);
  }, [identity]);
  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", change);
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", motion);
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.15 },
    );
    if (container.current) observer.observe(container.current);
    return () => {
      document.removeEventListener("visibilitychange", change);
      preference.removeEventListener("change", motion);
      observer.disconnect();
    };
  }, [count>0]);
  useEffect(() => {
    if (!autoplay) return;
    const timer = setTimeout(
      () => setSelected((index) => nextPhoto(index, 1, count)),
      intervalMs,
    );
    return () => clearTimeout(timer);
  }, [autoplay, count, selected, intervalMs]);
  // Load only the next full photograph; thumbnails remain lazy loaded.
  return {
    container,
    selected,
    setSelected,
    paused,
    setPaused,
    autoplay,
    reducedMotion,
    setHovering,
    setFocused,
    step: (direction: number) =>
      setSelected((index) => nextPhoto(index, direction, count)),
  };
}
