import assert from "node:assert/strict";
import test from "node:test";
import { avatarFailureText } from "./avatarFailure.js";

test("a lost GPU gets advice for the browser, other errors stay as they are", () => {
  const t = (key) => key;
  const linux = "Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0";
  const lost = new Error("WebGPU device lost (out of memory)");
  assert.equal(avatarFailureText(t, lost, "step 3", linux), "vmAvatarGpuLost vmAvatarGpuFirefox vmAvatarGpuDetails: step 3 · WebGPU device lost (out of memory)");
  assert.ok(!avatarFailureText(t, lost, "", "Chrome/150 Linux").includes("Firefox"));
  assert.equal(avatarFailureText(t, new Error("Empty avatar audio"), "x", linux), "Empty avatar audio");
});
