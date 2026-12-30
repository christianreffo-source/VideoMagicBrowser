import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircle, DownloadSimple, Trash, WarningCircle, X } from "@phosphor-icons/react";
import { formatStorageBytes } from "../lib/modelCacheInspection.js";
import { cancelDownload, downloadModels, getModelState, modelCatalog, modelSize, refreshModels, removeModel, subscribeModels, webGpuStatus } from "./models.js";
import "./videomagic.css";

function gpuHint(t, gpu) {
  if (gpu === "ready") return t("vmGpuReady");
  const agent = navigator.userAgent;
  const linux = /Linux/.test(agent) && !/Android/.test(agent);
  const hint = /Firefox/.test(agent) ? "vmGpuFirefox" : linux ? "vmGpuLinux" : "vmGpuOther";
  return `${t("vmGpuMissing")} ${t(hint)}`;
}

function ModelRow({ t, model, entry, gpu, catalog }) {
  const status = entry?.status ?? "missing";
  const size = modelSize(model);
  const percent = Math.min(100, Math.floor((entry?.bytes ?? 0) / size * 100));
  const name = t(`vmModel_${model.id}`);
  const busy = status === "downloading" || status === "queued";
  const partial = !busy && status !== "ready" && percent > 0;
  return (
    <li>
      <div>
        <strong>{name}</strong><span>{formatStorageBytes(size)}</span>
        <p>{t(`vmModel_${model.id}_hint`)}{model.needsGpu && gpu !== "ready" ? ` ${t("vmModelNeedsGpu")}` : ""}</p>
        {busy ? <progress max="100" value={percent} aria-label={name} /> : null}
        {status === "failed" ? <p className="vm-model-error" role="alert"><WarningCircle size={14} />{t(entry.error === "space" ? "vmModelNoSpace" : "vmModelFailed")}</p> : null}
      </div>
      {busy ? <button type="button" aria-label={`${t("vmModelCancel")}: ${name}`} onClick={() => cancelDownload(model.id)}><span>{status === "queued" ? t("vmModelQueued") : `${percent}%`}</span><X size={14} /></button>
        : status === "ready" ? <><em><CheckCircle size={16} weight="fill" />{t("vmModelReady")}</em>
          <button type="button" title={t("vmModelRemove")} aria-label={`${t("vmModelRemove")}: ${name}`} onClick={() => removeModel(model, catalog)}><Trash size={15} /></button></>
          : <button type="button" aria-label={`${t(partial ? "vmModelResume" : "vmModelDownload")}: ${name}`} onClick={() => downloadModels([model], catalog)}><DownloadSimple size={15} /><span>{t(partial ? "vmModelResume" : "vmModelDownload")}</span></button>}
    </li>
  );
}

export function ModelManager({ t, language, onClose }) {
  const dialog = useRef(null);
  const [gpu, setGpu] = useState(null);
  const state = useSyncExternalStore(subscribeModels, getModelState);
  const catalog = useMemo(() => modelCatalog({ gpu: Boolean(navigator.gpu), language }), [language]);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    webGpuStatus().then(setGpu);
    refreshModels(catalog);
    return () => element.close();
  }, [catalog]);
  const recommended = catalog.filter((model) => model.recommended && (!model.needsGpu || gpu === "ready"));
  const pending = recommended.filter(({ id }) => !["ready", "queued", "downloading"].includes(state.models[id]?.status));
  const pendingBytes = pending.reduce((sum, model) => sum + modelSize(model) - (state.models[model.id]?.bytes ?? 0), 0);
  const working = recommended.some(({ id }) => ["queued", "downloading"].includes(state.models[id]?.status));
  return (
    <dialog ref={dialog} className="vm-models" aria-labelledby="vm-models-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onKeyDown={(event) => event.stopPropagation()}>
      <header><h2 id="vm-models-title">{t("vmModels")}</h2><button type="button" aria-label={t("close")} onClick={onClose}><X size={18} /></button></header>
      <p>{t("vmModelsIntro")}</p>
      {gpu ? <p className={`vm-gpu is-${gpu}`}>{gpu === "ready" ? <CheckCircle size={16} weight="fill" /> : <WarningCircle size={16} />}<span>{gpuHint(t, gpu)}</span></p> : null}
      <button type="button" className="vm-models-all" disabled={!gpu || !pending.length} onClick={() => downloadModels(pending, catalog)}>
        {pending.length ? <><DownloadSimple size={17} />{t("vmModelsRecommended").replace("{size}", formatStorageBytes(pendingBytes))}</> : t(working ? "vmModelsWorking" : "vmModelsAllReady")}
      </button>
      <ul>{catalog.map((model) => <ModelRow key={model.id} t={t} model={model} entry={state.models[model.id]} gpu={gpu} catalog={catalog} />)}</ul>
      <footer>
        {state.usage != null ? <span>{t("vmModelsUsage").replace("{size}", formatStorageBytes(state.usage))}</span> : null}
        <span>{t(state.persisted ? "vmModelsPersisted" : "vmModelsNotPersisted")}</span>
      </footer>
    </dialog>
  );
}
