// VideoMagic — says what to do when the graphics card drops out mid-avatar.
import { isAvatarDeviceLoss } from "../lib/avatarRecovery.js";

export function avatarFailureText(t, error, phase, agent = globalThis.navigator?.userAgent ?? "") {
  const message = error?.message || String(error);
  if (!isAvatarDeviceLoss(error)) return message;
  const firefoxLinux = /Firefox/.test(agent) && /Linux/.test(agent);
  return [t("vmAvatarGpuLost"), firefoxLinux ? t("vmAvatarGpuFirefox") : "", `${t("vmAvatarGpuDetails")}: ${[phase, message].filter(Boolean).join(" · ")}`]
    .filter(Boolean).join(" ");
}
