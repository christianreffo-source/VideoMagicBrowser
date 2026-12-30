import assert from "node:assert/strict";
import test from "node:test";
import { defaultVoice, displayVoice, sortVoices, voiceLanguageName } from "./voices.js";

const voice = (id, name, language, gender, detail) => ({ id, name, language, gender, detail });
const VOICES = [
  voice("zh_f_qinglan", "晴岚", "中文", "自然女声", "Hojo TTS Light 80M · 自然中英双语"),
  voice("af_heart", "Heart", "English", "Warm female", "Kokoro 82M · q8"),
  voice("it", "Riccardo", "Italiano", "Natural male", "Piper ONNX · Italiano · x_low"),
  voice("ko", "Minseo", "한국어", "Natural male", "MMS VITS ONNX · 한국어"),
  voice("ja", "Hikari", "日本語", "Natural female", "Supertonic 3 ONNX · 日本語"),
];

test("no East Asian script reaches an Italian or English interface", () => {
  for (const ui of ["it", "en"]) {
    for (const item of VOICES) assert.doesNotMatch(Object.values(displayVoice(item, ui)).join(" "), /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/);
  }
  assert.equal(voiceLanguageName("한국어", "it"), "Coreano");
  assert.equal(displayVoice(VOICES[0], "zh").name, "晴岚");
});

test("the interface language decides the default voice and the order", () => {
  assert.equal(defaultVoice(VOICES, "it").id, "it");
  assert.equal(defaultVoice(VOICES, "id").id, "af_heart");
  assert.deepEqual(sortVoices(VOICES, "it").map((item) => item.id), ["it", "zh_f_qinglan", "af_heart", "ko", "ja"]);
});
