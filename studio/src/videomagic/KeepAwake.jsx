import { useEffect, useSyncExternalStore } from "react";
import { getModelState, subscribeModels } from "./models.js";
import "./mobile.css";

const downloading = () => Object.values(getModelState().models).some(({ status }) => status === "downloading");

/** Keeps the phone's screen on during long jobs: a locked phone pauses them. */
export function KeepAwake({ busy }) {
  const active = useSyncExternalStore(subscribeModels, downloading) || busy;
  useEffect(() => {
    if (!active || !navigator.wakeLock) return undefined;
    let lock = null;
    let ended = false;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock.request("screen").catch(() => null);
      if (ended) next?.release().catch(() => {});
      else lock = next;
    };
    request();
    // The browser drops the lock whenever the page is hidden.
    document.addEventListener("visibilitychange", request);
    return () => { ended = true; document.removeEventListener("visibilitychange", request); lock?.release().catch(() => {}); };
  }, [active]);
  return null;
}
