import { useState } from "react";
import { InstagramLogo } from "@phosphor-icons/react";
import { activeInstagramFormat, INSTAGRAM_FORMATS, INSTAGRAM_SETTINGS } from "./instagram.js";
import "./videomagic.css";

export function InstagramCard({ t, ratio, settings, update, onFrameCanvas }) {
  const [framing, setFraming] = useState("blur");
  const active = activeInstagramFormat(settings, ratio.id);
  return (
    <section className="vm-instagram" aria-label={t("vmInstagramTitle")}>
      <strong><InstagramLogo size={16} weight="duotone" />{t("vmInstagramTitle")}</strong>
      <div className="vm-instagram-formats">
        {INSTAGRAM_FORMATS.map((format) => (
          <button key={format.id} type="button" aria-pressed={active === format} className={active === format ? "is-active" : ""} onClick={() => {
            update(INSTAGRAM_SETTINGS);
            onFrameCanvas(format.ratioId, framing);
          }}>
            <span>{t(format.labelKey)}</span><small>{format.ratioId} · {format.width}×{format.height}</small>
          </button>
        ))}
      </div>
      <div className="vm-instagram-framing">
        {[["blur", "vmFramingBlur"], ["crop", "vmFramingCrop"]].map(([id, label]) => (
          <label key={id}><input type="radio" name="vm-framing" checked={framing === id} onChange={() => {
            setFraming(id);
            if (active) onFrameCanvas(active.ratioId, id);
          }} />{t(label)}</label>
        ))}
      </div>
      <p>{t("vmInstagramHint")}</p>
    </section>
  );
}

export function MasterAudioToggles({ t, settings, update }) {
  return (
    <div className="vm-master-audio">
      {[["normalizeLoudness", "vmNormalize"], ["duckMusic", "vmDuck"]].map(([key, label]) => (
        <label key={key}><input type="checkbox" checked={settings[key] === true} onChange={(event) => update({ [key]: event.target.checked })} />{t(label)}</label>
      ))}
      <p>{t("vmMasterHint")}</p>
    </div>
  );
}
