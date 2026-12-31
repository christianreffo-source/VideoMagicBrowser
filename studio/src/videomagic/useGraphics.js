import { useEffect, useRef } from "react";
import { createVisualOverlaySegment } from "../lib/visualOverlayTimeline.js";
import { graphicSpan, keepScale, newGraphic, placeAt, renderGraphic, stayInside } from "./graphics.js";

const nameOf = (graphic, t) => (graphic.kind === "text" ? graphic.text.replace(/\s+/g, " ").trim().slice(0, 40) || t("vmGraphicText") : t(graphic.kind === "logo" ? "vmGraphicLogo" : `vmShape_${graphic.shape}`));
const START = { text: { scale: 0.7, column: 0, row: 1 }, logo: { scale: 0.22, column: 1, row: -1 }, shape: { scale: 0.35, column: 0, row: 0 } };

/** Creates and edits titles, logos and shapes on the overlay track. */
export function useGraphics({ overlays, setOverlays, select, frameAspect, currentTime, videoDuration, locked, notify, keepUrl, seekTo, t }) {
  const timers = useRef(new Map());
  const latest = useRef(null);
  useEffect(() => { latest.current = { overlays, frameAspect }; });
  useEffect(() => { const pending = timers.current; return () => pending.forEach(clearTimeout); }, []);

  const picture = async (graphic) => {
    const result = await renderGraphic(graphic);
    const src = URL.createObjectURL(result.blob);
    keepUrl(src);
    return { ...result, src };
  };
  const add = async (kind, value) => {
    if (locked) return notify(t("effectClipLocked"));
    const graphic = newGraphic[kind](value);
    try {
      const drawn = await picture(graphic);
      const { scale, column, row } = START[kind];
      const { start, duration } = graphicSpan(currentTime, videoDuration);
      const layer = Math.max(0, ...latest.current.overlays.map((item) => item.layer || 1)) + 1;
      const segment = {
        ...createVisualOverlaySegment({ id: `graphic-${crypto.randomUUID()}`, type: "image", name: nameOf(graphic, t), ...drawn }, start, {
          duration, layer,
          baseTransform: { ...placeAt(drawn, scale, frameAspect, column, row), scale },
          animation: { in: { id: "fade", duration: 0.4 }, out: { id: "fade", duration: 0.4 } },
        }),
        vmGraphic: graphic,
      };
      setOverlays((items) => [...items, segment]);
      select(segment.id);
      seekTo(start + Math.min(duration / 2, 0.5)); // Past the fade-in, where it can be seen.
    } catch (error) {
      console.warn("Graphic failed", error);
      notify(t("vmGraphicFailed"));
    }
  };
  /** The recipe changes at once; the picture follows shortly after typing stops. */
  const edit = (segment, patch) => {
    if (locked) return;
    const graphic = { ...segment.vmGraphic, ...patch };
    setOverlays((items) => items.map((item) => (item.id === segment.id ? { ...item, vmGraphic: graphic, name: nameOf(graphic, t) } : item)));
    clearTimeout(timers.current.get(segment.id));
    timers.current.set(segment.id, setTimeout(async () => {
      try {
        const drawn = await picture(graphic);
        setOverlays((items) => items.map((item) => {
          if (item.id !== segment.id || JSON.stringify(item.vmGraphic) !== JSON.stringify(graphic)) return item;
          const scale = keepScale(item, drawn, item.baseTransform.scale, latest.current.frameAspect);
          return { ...item, ...drawn, ...(item.keyframes?.some((frame) => Number.isFinite(frame.scale)) ? {} : { baseTransform: { ...item.baseTransform, scale, ...stayInside(item, drawn, item.baseTransform, scale, latest.current.frameAspect) } }) };
        }));
      } catch (error) {
        console.warn("Graphic failed", error);
        notify(t("vmGraphicFailed"));
      }
    }, graphic.kind === "text" && "text" in patch ? 250 : 60));
  };
  return { items: overlays.filter(({ vmGraphic }) => vmGraphic).sort((a, b) => a.start - b.start), add, edit, locked, select };
}
