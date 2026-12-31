import { useRef } from "react";
import { ClockCounterClockwise, Heart, ImageSquare, TextT, Trash } from "@phosphor-icons/react";
import { getCaptionFontsForLanguage } from "../lib/captionFonts.js";
import { VISUAL_CLIP_ANIMATION_OPTIONS } from "../lib/visualClipAnimations.js";
import { resolveVisualOverlayTransform } from "../lib/visualOverlayTimeline.js";
import { GRAPHIC_SHAPES, placeAt, readLogo, TEXT_STYLES } from "./graphics.js";
import { outlinePath } from "./masks.js";
import "./videomagic.css";

const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

function Slider({ label, value, min = 0, max, step = 1, output, onChange }) {
  return <label className="vm-g-slider"><span>{label}</span><b>{output ?? value}</b><input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}
const Color = ({ label, value, onChange }) => <label className="vm-g-color"><span>{label}</span><input type="color" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
const Check = ({ label, checked, onChange }) => <label className="vm-g-check"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
function Seconds({ label, value, min = 0, onChange }) {
  return <label className="vm-g-seconds"><span>{label}</span><input type="number" inputMode="decimal" min={min} step="0.1" value={Math.round(value * 100) / 100} onChange={(event) => { const next = event.target.valueAsNumber; if (Number.isFinite(next) && next >= min) onChange(next); }} /></label>;
}

function Look({ t, graphic, edit }) {
  if (graphic.kind === "text") return <>
    <textarea rows={2} maxLength={300} aria-label={t("vmMaskTextLabel")} value={graphic.text} onChange={(event) => edit({ text: event.target.value })} />
    <div className="vm-g-row">{Object.keys(TEXT_STYLES).map((id) => <button key={id} type="button" onClick={() => edit(TEXT_STYLES[id])}>{t(`vmTextStyle_${id}`)}</button>)}</div>
    <label className="vm-g-field"><span>{t("vmMaskFont")}</span><select value={graphic.fontId} onChange={(event) => edit({ fontId: event.target.value })}>
      {getCaptionFontsForLanguage("en").map((font) => <option key={font.id} value={font.id}>{font.id === "default" ? t("vmMaskFontDefault") : font.label}</option>)}
    </select></label>
    {graphic.text.includes("\n") ? <div className="vm-g-row">{["left", "center", "right"].map((id) => <button key={id} type="button" aria-pressed={graphic.align === id} className={graphic.align === id ? "is-active" : ""} onClick={() => edit({ align: id })}>{t(`vmAlign_${id}`)}</button>)}</div> : null}
    <Color label={t("vmGraphicColor")} value={graphic.color} onChange={(color) => edit({ color })} />
    <Slider label={t("vmGraphicBand")} value={Math.round(graphic.box * 100)} max={100} step={5} output={`${Math.round(graphic.box * 100)}%`} onChange={(value) => edit({ box: value / 100 })} />
    {graphic.box ? <Color label={t("vmGraphicBandColor")} value={graphic.boxColor} onChange={(boxColor) => edit({ boxColor })} /> : null}
  </>;
  if (graphic.kind === "shape") return <>
    <div className="vm-mask-shapes">{GRAPHIC_SHAPES.map((shape) => (
      <button key={shape.id} type="button" className={graphic.shape === shape.id ? "is-active" : ""} aria-pressed={graphic.shape === shape.id} aria-label={t(`vmShape_${shape.id}`)} title={t(`vmShape_${shape.id}`)} onClick={() => edit({ shape: shape.id })}>
        <svg viewBox="-6 -6 112 112" aria-hidden="true">{shape.circle ? <circle cx="50" cy="50" r="50" /> : <path d={outlinePath(shape.points, 100, 100)} />}</svg>
      </button>
    ))}</div>
    <Color label={t("vmGraphicColor")} value={graphic.color} onChange={(color) => edit({ color })} />
    <Check label={t("vmGraphicHollow")} checked={graphic.hollow} onChange={(hollow) => edit({ hollow })} />
  </>;
  return <>
    <div className="vm-g-row">{["original", "cutout", "silhouette"].map((mode) => <button key={mode} type="button" aria-pressed={graphic.mode === mode} className={graphic.mode === mode ? "is-active" : ""} onClick={() => edit({ mode })}>{t(`vmLogo_${mode}`)}</button>)}</div>
    {graphic.mode !== "original" ? <p>{t(`vmLogo_${graphic.mode}_hint`)}</p> : null}
    {graphic.mode === "silhouette" ? <Color label={t("vmGraphicColor")} value={graphic.color} onChange={(color) => edit({ color })} /> : null}
  </>;
}

function Editor({ t, tool, segment, currentTime, videoDuration, frameAspect, changeEffects, changeTransform, seekTo, remove }) {
  const graphic = segment.vmGraphic;
  const edit = (patch) => tool.edit(segment, patch);
  const local = Math.max(0, Math.min(segment.duration, currentTime - segment.start));
  const here = currentTime >= segment.start - 0.01 && currentTime <= segment.start + segment.duration + 0.01;
  const now = resolveVisualOverlayTransform(segment, local);
  const points = (segment.keyframes ?? []).filter((frame) => Number.isFinite(frame.opacity));
  const setOpacity = (value) => changeEffects(points.length ? { propertyKeyframe: { time: local, key: "opacity", value } } : { baseTransform: { opacity: value } });
  const addPoint = () => {
    // Start from the beginning, so the change is gradual and not a jump.
    if (!points.length && local > 0.05) changeEffects({ propertyKeyframe: { time: 0, key: "opacity", value: segment.baseTransform.opacity } });
    changeEffects({ propertyKeyframe: { time: local, key: "opacity", value: now.opacity } });
  };
  const phase = (key) => {
    const value = segment.animation?.[key] ?? { id: "none", duration: 0.4 };
    const set = (patch) => changeEffects({ animation: { ...segment.animation, [key]: { ...value, ...patch } } });
    return <div className="vm-g-pair" key={key}>
      <label className="vm-g-field"><span>{t(key === "in" ? "vmGraphicIn" : "vmGraphicOut")}</span><select value={value.id} onChange={(event) => set({ id: event.target.value })}>{VISUAL_CLIP_ANIMATION_OPTIONS.map((option) => <option key={option.id} value={option.id}>{t(option.labelKey)}</option>)}</select></label>
      {value.id !== "none" ? <Seconds label={t("vmGraphicSeconds")} min={0.1} value={value.duration} onChange={(duration) => set({ duration })} /> : null}
    </div>;
  };
  return (
    <div className="vm-g-editor">
      <Look t={t} graphic={graphic} edit={edit} />
      <Slider label={t("vmGraphicOutline")} value={graphic.outline} max={12} onChange={(outline) => edit({ outline })} />
      {graphic.outline && !graphic.hollow ? <Color label={t("vmGraphicOutlineColor")} value={graphic.outlineColor} onChange={(outlineColor) => edit({ outlineColor })} /> : null}
      <Check label={t("vmGraphicShadow")} checked={graphic.shadow} onChange={(shadow) => edit({ shadow })} />

      <h4>{t("vmGraphicPlace")}</h4>
      <div className="vm-g-place">
        <div role="group" aria-label={t("vmGraphicPlace")}>{[-1, 0, 1].flatMap((row) => [-1, 0, 1].map((column) => (
          <button key={`${row}${column}`} type="button" aria-label={`${t(`vmRow_${row}`)} ${t(`vmColumn_${column}`)}`} onClick={() => changeTransform({ ...now, ...placeAt(segment, now.scale, frameAspect, column, row) })} />
        )))}</div>
        <div>
          <Slider label={t("vmGraphicSize")} min={5} max={150} value={Math.round(now.scale * 100)} output={`${Math.round(now.scale * 100)}%`} onChange={(value) => changeTransform({ ...now, scale: value / 100 })} />
          <Slider label={t("vmGraphicRotation")} min={-180} max={180} value={Math.round(now.rotation)} output={`${Math.round(now.rotation)}°`} onChange={(rotation) => changeTransform({ ...now, rotation })} />
        </div>
      </div>

      <h4>{t("vmGraphicTime")}</h4>
      <div className="vm-g-pair">
        <Seconds label={t("vmGraphicFrom")} value={segment.start} onChange={(start) => changeEffects({ timing: { start } })} />
        <Seconds label={t("vmGraphicTo")} min={segment.start + 0.2} value={segment.start + segment.duration} onChange={(end) => changeEffects({ timing: { duration: end - segment.start } })} />
        <button type="button" disabled={!videoDuration} onClick={() => changeEffects({ timing: { start: 0, duration: videoDuration } })}>{t("vmGraphicWhole")}</button>
      </div>
      {["in", "out"].map(phase)}

      <h4>{t("vmGraphicOpacity")}</h4>
      <Slider label={t("vmGraphicVisible")} max={100} value={Math.round(now.opacity * 100)} output={`${Math.round(now.opacity * 100)}%`} onChange={(value) => setOpacity(value / 100)} />
      <div className="vm-g-row"><button type="button" disabled={!here} onClick={addPoint}>{t("vmGraphicPoint")}</button></div>
      {points.length ? <ul className="vm-g-points">{points.map((frame) => (
        <li key={frame.time}><button type="button" onClick={() => seekTo(segment.start + frame.time)}>{clock(segment.start + frame.time)} · {Math.round(frame.opacity * 100)}%</button>
          <button type="button" aria-label={`${t("vmGraphicRemovePoint")} ${clock(segment.start + frame.time)}`} onClick={() => changeEffects({ removePropertyKeyframe: { time: frame.time, key: "opacity" } })}><Trash size={14} /></button></li>
      ))}</ul> : null}
      <p>{t(here ? "vmGraphicPointHint" : "vmGraphicPointAway")}</p>
      <button type="button" className="panel-secondary is-danger" onClick={remove}><Trash size={15} />{t("vmGraphicDelete")}</button>
    </div>
  );
}

export function GraphicsPanel({ t, tool, selected, ...editor }) {
  const input = useRef(null);
  const { items, add, locked, select } = tool;
  const current = selected?.vmGraphic ? selected : null;
  const upload = async (file) => {
    if (!file) return;
    const image = await readLogo(file).catch(() => null);
    add("logo", image ?? "data:,");
  };
  return (
    <section className="tool-panel vm-graphics" aria-label={t("graphics")}>
      <div className="vm-g-add">
        <button type="button" disabled={locked} onClick={() => add("text", t("vmGraphicSample"))}><TextT size={22} /><span>{t("vmGraphicText")}</span></button>
        <button type="button" disabled={locked} onClick={() => input.current.click()}><ImageSquare size={22} /><span>{t("vmGraphicLogo")}</span></button>
        <button type="button" disabled={locked} onClick={() => add("shape")}><Heart size={22} /><span>{t("vmGraphicShape")}</span></button>
        <input ref={input} type="file" accept="image/*,.svg" hidden onChange={(event) => { upload(event.target.files?.[0]); event.target.value = ""; }} />
      </div>
      {locked ? <p>{t("effectClipLocked")}</p> : null}
      {items.length ? <ul className="vm-g-list">{items.map((item) => (
        <li key={item.id}><button type="button" aria-pressed={item.id === current?.id} className={item.id === current?.id ? "is-active" : ""} onClick={() => { select(item.id); editor.seekTo(item.start + Math.min(item.duration / 2, 0.6)); }}>
          <img src={item.src} alt="" /><span>{item.name}</span><small><ClockCounterClockwise size={12} />{clock(item.start)} – {clock(item.start + item.duration)}</small>
        </button></li>
      ))}</ul> : <p>{t("vmGraphicIntro")}</p>}
      {current && !locked ? <Editor key={current.id} t={t} tool={tool} segment={current} {...editor} /> : null}
    </section>
  );
}
