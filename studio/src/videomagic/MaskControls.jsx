import { useRef, useState } from "react";
import { UploadSimple } from "@phosphor-icons/react";
import { getCaptionFontsForLanguage } from "../lib/captionFonts.js";
import { curveMiddle, MASK_SHAPES, maskPoints, outlinePath, readSilhouette } from "./masks.js";
import "./videomagic.css";

/** Box size (% of the frame) that shows a shape at its own proportions. */
function boxFor(aspect, frameAspect) {
  const height = Math.min(80, (90 * frameAspect) / aspect);
  return { width: (height * aspect) / frameAspect, height };
}

/** Extra mask types for the Mask tab. `getFrameAspect` is width / height. */
export function MaskTypeButtons({ t, mask, onChange, getFrameAspect }) {
  const start = (type, extra) => onChange({ ...mask, type, ...extra });
  return [
    ["path", "vmMaskFree", () => start("path", mask.points ? {} : { points: MASK_SHAPES[0].points, centerX: 50, centerY: 50, ...boxFor(MASK_SHAPES[0].aspect, getFrameAspect()) })],
    ["text", "vmMaskText", () => start("text", mask.text ? {} : { text: t("vmMaskTextSample"), centerX: 50, centerY: 50, width: 90, height: 70 })],
    ["image", "vmMaskImage", () => start("image")],
  ].map(([id, label, choose]) => (
    <button type="button" key={id} className={mask.type === id ? "is-active" : ""} onClick={choose}>{t(label)}</button>
  ));
}

export function MaskOptions({ t, mask, onChange, getFrameAspect }) {
  const input = useRef(null);
  const [error, setError] = useState("");
  if (mask.type === "path") {
    const points = maskPoints(mask);
    const smooth = points.some((point) => !point.c);
    return (
      <div className="vm-mask-options">
        <span>{t("vmMaskShapes")}</span>
        <div className="vm-mask-shapes">
          {MASK_SHAPES.map((shape) => (
            <button key={shape.id} type="button" aria-label={t(`vmShape_${shape.id}`)} title={t(`vmShape_${shape.id}`)}
              onClick={() => onChange({ ...mask, points: shape.points, ...boxFor(shape.aspect, getFrameAspect()) })}>
              <svg viewBox="-6 -6 112 112" aria-hidden="true"><path d={outlinePath(shape.points, 100, 100)} /></svg>
            </button>
          ))}
        </div>
        <button type="button" className="vm-mask-wide" onClick={() => onChange({ ...mask, points: points.map(({ x, y }) => (smooth ? { x, y, c: true } : { x, y })) })}>
          {t(smooth ? "vmMaskMakeCorners" : "vmMaskMakeSmooth")}
        </button>
        <p>{t("vmMaskFreeHint")}</p>
      </div>
    );
  }
  if (mask.type === "text") {
    return (
      <div className="vm-mask-options">
        <label>{t("vmMaskTextLabel")}
          <textarea rows={2} maxLength={120} value={mask.text || ""} onChange={(event) => onChange({ ...mask, text: event.target.value })} />
        </label>
        <label>{t("vmMaskFont")}
          <select value={mask.fontId || "default"} onChange={(event) => onChange({ ...mask, fontId: event.target.value })}>
            {getCaptionFontsForLanguage("en").map((font) => <option key={font.id} value={font.id}>{font.id === "default" ? t("vmMaskFontDefault") : font.label}</option>)}
          </select>
        </label>
        <p>{t("vmMaskTextHint")}</p>
      </div>
    );
  }
  if (mask.type !== "image") return null;
  return (
    <div className="vm-mask-options">
      <button type="button" className="vm-mask-wide" onClick={() => input.current?.click()}><UploadSimple size={15} />{t(mask.image ? "vmMaskReplaceImage" : "vmMaskChooseImage")}</button>
      <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={async (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        try {
          const { image, aspect } = await readSilhouette(file);
          setError("");
          onChange({ ...mask, image, ...boxFor(aspect, getFrameAspect()) });
        } catch (reason) {
          console.warn("Mask image could not be read", reason);
          setError(t("vmMaskImageFailed"));
        }
      }} />
      <p role="status">{error || t("vmMaskImageHint")}</p>
    </div>
  );
}

/** Draggable points, drawn inside the mask box on the preview. */
export function MaskPointEditor({ t, mask, onChange, rotation = 0 }) {
  const box = useRef(null);
  const points = maskPoints(mask);
  const place = (list) => onChange({ ...mask, points: list });
  const clamp = (value) => Math.max(-0.5, Math.min(1.5, value));

  function drag(event, list, index) {
    event.preventDefault();
    event.stopPropagation();
    const { clientX, clientY } = event;
    const width = Math.max(1, box.current.clientWidth);
    const height = Math.max(1, box.current.clientHeight);
    const angle = (-rotation * Math.PI) / 180;
    const from = list[index];
    const move = (next) => {
      const dx = next.clientX - clientX;
      const dy = next.clientY - clientY;
      place(list.map((point, i) => (i !== index ? point : {
        ...point,
        x: clamp(from.x + (dx * Math.cos(angle) - dy * Math.sin(angle)) / width),
        y: clamp(from.y + (dx * Math.sin(angle) + dy * Math.cos(angle)) / height),
      })));
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }
  const remove = (index) => { if (points.length > 3) place(points.filter((_, i) => i !== index)); };
  const toggle = (index) => place(points.map((point, i) => (i !== index ? point : point.c ? { x: point.x, y: point.y } : { ...point, c: true })));
  const nudge = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };
  const position = ({ x, y }) => ({ left: `${x * 100}%`, top: `${y * 100}%` });

  return (
    <div className="vm-mask-points" ref={box}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d={outlinePath(points)} vectorEffect="non-scaling-stroke" /></svg>
      {points.map((_, index) => {
        const middle = curveMiddle(points, index);
        return <button key={`add-${index}`} type="button" className="is-add" style={position(middle)} aria-label={t("vmMaskAddPoint")} onPointerDown={(event) => {
          const list = [...points.slice(0, index + 1), { ...middle, ...(points[index].c && points[(index + 1) % points.length].c ? { c: true } : {}) }, ...points.slice(index + 1)];
          place(list);
          drag(event, list, index + 1);
        }} />;
      })}
      {points.map((point, index) => (
        <button key={`point-${index}`} type="button" className={point.c ? "is-corner" : ""} style={position(point)} aria-label={`${t("vmMaskPoint")} ${index + 1}`}
          onPointerDown={(event) => {
            if (!event.altKey) return drag(event, points, index);
            event.preventDefault(); event.stopPropagation();
            return toggle(index);
          }}
          onDoubleClick={(event) => { event.stopPropagation(); remove(index); }}
          onKeyDown={(event) => {
            const step = nudge[event.key];
            if (!step && !["Delete", "Backspace", "Enter"].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            if (event.key === "Enter") toggle(index);
            else if (step) place(points.map((item, i) => (i === index ? { ...item, x: clamp(item.x + step[0]), y: clamp(item.y + step[1]) } : item)));
            else remove(index);
          }} />
      ))}
    </div>
  );
}
