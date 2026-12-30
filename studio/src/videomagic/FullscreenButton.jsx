import { useSyncExternalStore } from "react";
import { CornersIn, CornersOut } from "@phosphor-icons/react";
import "./videomagic.css";

const EVENTS = ["fullscreenchange", "webkitfullscreenchange"];
const subscribe = (listener) => {
  EVENTS.forEach((name) => document.addEventListener(name, listener));
  return () => EVENTS.forEach((name) => document.removeEventListener(name, listener));
};
const current = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

/** Hides the phone's browser bars. The whole page goes full screen, so menus keep working. */
export function FullscreenButton({ t, notify }) {
  const active = Boolean(useSyncExternalStore(subscribe, current));
  const page = document.documentElement;
  const enter = page.requestFullscreen ?? page.webkitRequestFullscreen;
  // Opened from the home screen there are no browser bars to hide.
  if (!enter && (navigator.standalone || window.matchMedia("(display-mode: standalone)").matches)) return null;
  const toggle = async () => {
    try {
      if (active) await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
      else if (enter) await enter.call(page, { navigationUI: "hide" });
      else notify(t("vmFullscreenIphone"));
    } catch {
      notify(t("vmFullscreenFailed"));
    }
  };
  const label = t(active ? "vmFullscreenExit" : "vmFullscreenEnter");
  return <button type="button" className="vm-fullscreen" aria-label={label} title={label} onClick={toggle}>{active ? <CornersIn size={19} /> : <CornersOut size={19} />}</button>;
}
