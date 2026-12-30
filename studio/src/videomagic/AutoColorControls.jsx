import { useState } from "react";
import { MagicWand } from "@phosphor-icons/react";
import { EditorRange } from "../components/EditorRange.jsx";
import { gradeFromStats, measureFrames, sampleSource } from "./autoColor.js";
import "./videomagic.css";

/** One-click correction. `onApply(partialGrade)` receives editable slider values. */
export function AutoColorControls({ t, getSource, onApply, onApplyAll }) {
  const [strength, setStrength] = useState(100);
  const [stats, setStats] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(task) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (error) {
      console.warn("Automatic color analysis failed", error);
      setMessage(t("vmAutoColorFailed"));
    } finally {
      setBusy(false);
    }
  }
  const correct = () => run(async () => {
    const measured = measureFrames(await sampleSource(getSource()));
    if (!measured) throw new Error("No visible pixels");
    setStats(measured);
    onApply(gradeFromStats(measured, strength / 100));
  });
  const correctAll = () => run(async () => {
    const count = await onApplyAll(strength / 100);
    setStats(null);
    if (count) setMessage(t("vmAutoColorDone").replace("{count}", count));
    else throw new Error("No clip could be analyzed");
  });

  return (
    <div className="vm-auto-color">
      <div className="vm-auto-actions">
        <button type="button" className="vm-primary" disabled={busy} onClick={correct}>
          <MagicWand size={15} weight="duotone" />{t(busy ? "vmAutoColorBusy" : "vmAutoColor")}
        </button>
        {onApplyAll ? <button type="button" disabled={busy} onClick={correctAll}>{t("vmAutoColorAll")}</button> : null}
      </div>
      <div className="slider-field compact-slider">
        <div><label>{t("vmAutoStrength")}</label><span>{strength}%</span></div>
        <EditorRange aria-label={t("vmAutoStrength")} min="0" max="100" value={strength} onChange={(event) => {
          const next = Number(event.target.value);
          setStrength(next);
          if (stats) onApply(gradeFromStats(stats, next / 100));
        }} />
      </div>
      <p role="status">{message || t("vmAutoColorHint")}</p>
    </div>
  );
}
