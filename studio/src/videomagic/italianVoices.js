// VideoMagic — more Italian voices for text to speech: two Piper voices the
// bundled runtime does not list, and the ten Supertonic 3 speakers, whose
// multilingual model upstream only used for Japanese.
const PIPER_REVISION = "840e38a7e26d813bd6221b78cfbaefa3585b3f71";
const SERENA_REVISION = "b35e8d70c72a6e090b48d2886a80bce91d8a9593";
export const SUPERTONIC_REPOSITORY = "Supertone/supertonic-3";
export const SUPERTONIC_REVISION = "3cadd1ee6394adea1bd021217a0e650ede09a323";

const hub = (repository, revision, path) => `https://huggingface.co/${repository}/resolve/${revision}/${path}`;

/** Path inside a Piper repository, plus where each file is downloaded from. */
export const EXTRA_PIPER_VOICES = {
  "it_IT-paola-medium": { path: "it/it_IT/paola/medium/it_IT-paola-medium.onnx", repository: "diffusionstudio/piper-voices", revision: PIPER_REVISION, size: 63_511_038, configSize: 7_099 },
  "it_IT-serena-medium": { path: "it/it_IT/serena/medium/it_IT-serena-medium.onnx", repository: "rhasspy/piper-voices", revision: SERENA_REVISION, size: 63_516_051, configSize: 5_254 },
};
export const extraPiperUrl = ({ repository, revision, path }, suffix = "") => hub(repository, revision, `${path}${suffix}`);

const SPEAKERS = [
  ["F1", "Giulia", 292_046], ["F2", "Chiara", 292_423], ["F3", "Elena", 290_794], ["F4", "Sofia", 291_808], ["F5", "Marta", 291_479],
  ["M1", "Marco", 291_748], ["M2", "Luca", 292_055], ["M3", "Andrea", 290_198], ["M4", "Matteo", 291_522], ["M5", "Davide", 291_469],
];
export const SUPERTONIC_STYLES = SPEAKERS.map(([style, , size]) => ({ path: `voice_styles/${style}.json`, size }));
export const supertonicStyleUrl = (style) => hub(SUPERTONIC_REPOSITORY, SUPERTONIC_REVISION, `voice_styles/${style}.json`);

export function voiceAvatar(name, female) {
  const [from, to] = female ? ["#7a4fd6", "#e0689c"] : ["#1f6f9c", "#2fb5a0"];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h64v64H0z"/><text x="32" y="43" font-family="sans-serif" font-size="31" font-weight="700" text-anchor="middle" fill="#fff">${name[0]}</text></svg>`)}`;
}
const voice = (id, name, female, engine, detail, extra) => ({
  id, name, engine, language: "Italiano", detail, gender: female ? "Natural female" : "Natural male", badge: "ONNX",
  avatarUrl: voiceAvatar(name, female), sampleUrl: `/assets/voice-samples/${id}.mp3`, ...extra,
});

export const ITALIAN_VOICES = [
  voice("it_IT-paola-medium", "Paola", true, "piper", "Piper ONNX · Italiano"),
  voice("it_IT-serena-medium", "Serena", true, "piper", "Piper ONNX · Italiano"),
  ...SPEAKERS.map(([style, name]) => voice(`it_IT-supertonic-${style.toLowerCase()}`, name, style[0] === "F", "supertonic", "Supertonic 3 ONNX · Italiano", { supertonicStyle: style, supertonicLanguage: "it" })),
];
