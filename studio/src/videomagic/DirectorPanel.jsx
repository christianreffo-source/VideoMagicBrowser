import { Check, CircleNotch, FilmSlate, Play } from "@phosphor-icons/react";
import { DIRECTOR_PACES, DIRECTOR_ZOOMS } from "./directorPlan.js";
import "./videomagic.css";

const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

function Choice({ label, value, options, disabled, onChange }) {
  return (
    <fieldset disabled={disabled}><legend>{label}</legend>
      <div>{options.map(([id, text]) => <button type="button" key={id} aria-pressed={value === id} className={value === id ? "is-active" : ""} onClick={() => onChange(id)}>{text}</button>)}</div>
    </fieldset>
  );
}

export function DirectorPanel({ t, tool, onUpload }) {
  const { settings, change, job, draft, stale, error } = tool;
  const kept = draft?.shots.filter(({ enabled }) => enabled) ?? [];
  const before = draft?.analyses.reduce((sum, { duration }) => sum + duration, 0) ?? 0;
  const after = kept.reduce((sum, { start, end }) => sum + end - start, 0);
  const people = draft?.shots.some((shot) => shot.people);
  const notice = tool.locked ? "vmDirectorLocked" : !tool.hasVideo ? "vmDirectorNoVideo" : !tool.clipCount ? "vmDirectorUnsupported" : "";
  return (
    <section className="vm-director" aria-label={t("vmDirector")}>
      <p>{t("vmDirectorIntro")}</p>
      <Choice label={t("vmDirectorPace")} value={settings.pace} disabled={job.running} options={Object.keys(DIRECTOR_PACES).map((id) => [id, t(`vmPace_${id}`)])} onChange={(pace) => change({ pace })} />
      <Choice label={t("vmDirectorZoom")} value={settings.zoom} disabled={job.running} options={Object.keys(DIRECTOR_ZOOMS).map((id) => [id, t(`vmZoom_${id}`)])} onChange={(zoom) => change({ zoom })} />
      <label className="vm-director-row">{t("vmDirectorLength")}
        <select value={settings.target} disabled={job.running} onChange={(event) => change({ target: Number(event.target.value) })}>
          {[0, 15, 30, 60, 90].map((seconds) => <option key={seconds} value={seconds}>{seconds ? t("vmDirectorBest").replace("{n}", seconds) : t("vmDirectorAll")}</option>)}
        </select>
      </label>
      {[["cutPauses", "vmDirectorPauses"], ["cutStill", "vmDirectorStill"]].map(([key, label]) => (
        <label key={key} className="vm-director-check"><input type="checkbox" checked={settings[key]} disabled={job.running} onChange={(event) => change({ [key]: event.target.checked })} />{t(label)}</label>
      ))}
      {notice ? <p className="vm-director-notice">{t(notice)}</p> : null}
      {!tool.hasVideo ? <button type="button" className="panel-secondary" onClick={onUpload}>{t("importVideo")}</button> : null}
      <button type="button" className={job.running || draft ? "panel-secondary" : "panel-primary"} disabled={!job.running && Boolean(notice)} onClick={job.running ? tool.cancel : tool.run}>
        {job.running ? <CircleNotch size={16} className="pause-spinner" /> : <FilmSlate size={16} />} {t(job.running ? "vmDirectorCancel" : "vmDirectorRun")}
      </button>
      {job.running ? <div role="status"><span>{t("vmDirectorWorking").replace("{n}", Math.round(job.progress * 100))}</span><progress max="1" value={job.progress} /></div> : null}
      {error ? <p className="vm-director-notice" role="alert">{t(error)}</p> : null}
      {draft && stale ? <p className="vm-director-notice" role="status">{t("vmDirectorStale")}</p> : null}
      {draft && !stale ? <>
        <strong aria-live="polite">{t("vmDirectorSummary").replace("{shots}", kept.length).replace("{before}", clock(before)).replace("{after}", clock(after))}</strong>
        {!people ? <p>{t("vmDirectorNoPeople")}</p> : null}
        {draft.analyses.some(({ speechFailed }) => speechFailed) ? <p className="vm-director-notice">{t("vmDirectorNoSpeech")}</p> : null}
        {tool.skipped ? <p>{t("vmDirectorSkipped").replace("{n}", tool.skipped)}</p> : null}
        <button type="button" className="panel-primary" disabled={!kept.length || tool.locked} onClick={tool.apply}><Check size={16} />{t("vmDirectorApply")}</button>
        <ol>{draft.shots.map((shot) => {
          const at = clock(tool.startOf(shot.clipId) + shot.start);
          return (
            <li key={shot.id} className={shot.enabled ? "" : "is-off"}>
              <input type="checkbox" checked={shot.enabled} aria-label={`${t("vmDirectorKeep")} ${at}`} onChange={(event) => tool.editShot(shot.id, { enabled: event.target.checked })} />
              <button type="button" aria-label={`${t("vmDirectorShow")} ${at}`} onClick={() => tool.show(shot)}><Play size={12} weight="fill" />{at}</button>
              <span>{(shot.end - shot.start).toFixed(1)} s</span>
              <select aria-label={`${t("vmDirectorFraming")} ${at}`} value={shot.framing} disabled={!shot.people || settings.zoom === "none"} onChange={(event) => tool.editShot(shot.id, { framing: event.target.value })}>
                {["wide", "medium", "close", "gesture"].map((id) => <option key={id} value={id}>{t(`vmFraming_${id}`)}</option>)}
              </select>
            </li>
          );
        })}</ol>
      </> : null}
    </section>
  );
}
