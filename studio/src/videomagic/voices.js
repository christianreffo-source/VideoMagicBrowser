// VideoMagic — shows the voice catalog in the interface language. Upstream
// labels each voice in its own script, unreadable to most users.
const CODES = {
  中文: "zh", English: "en", Deutsch: "de", Español: "es", Français: "fr", Italiano: "it", Português: "pt",
  한국어: "ko", 日本語: "ja", "Tiếng Việt": "vi", Русский: "ru", ไทย: "th", ภาษาไทย: "th",
};
const NAMES = { zh_f_qinglan: "Qinglan", zh_f_ruoxi: "Ruoxi" };
const KINDS_IT = {
  "Natural female": "femminile naturale", "Natural male": "maschile naturale", "Natural voice": "voce naturale",
  "Warm female": "femminile calda", "Steady male": "maschile decisa",
};

export function voiceLanguageName(language, uiLanguage) {
  const code = CODES[language];
  if (!code || code === uiLanguage) return language;
  try {
    const name = new Intl.DisplayNames([uiLanguage], { type: "language" }).of(code);
    return name.charAt(0).toLocaleUpperCase(uiLanguage) + name.slice(1);
  } catch {
    return language;
  }
}

/** The voice's texts for display; ids and synthesis settings are untouched. */
export function displayVoice(voice, uiLanguage) {
  const language = voiceLanguageName(voice.language, uiLanguage);
  if (uiLanguage === "zh") return { name: voice.name, language, kind: voice.gender, detail: voice.detail };
  const kind = voice.gender === "自然女声" ? "Natural female" : voice.gender;
  const bilingual = `${voiceLanguageName("中文", uiLanguage)} + ${voiceLanguageName("English", uiLanguage)}`;
  const detail = Object.keys(CODES).reduce(
    (text, native) => text.replace(native, voiceLanguageName(native, uiLanguage)),
    voice.detail.replace("自然中英双语", bilingual),
  );
  return { name: NAMES[voice.id] ?? voice.name, language, kind: uiLanguage === "it" ? KINDS_IT[kind] ?? kind : kind, detail };
}

/** Voices that speak the interface language come first. */
export function sortVoices(voices, uiLanguage) {
  const own = (voice) => CODES[voice.language] === uiLanguage;
  return [...voices.filter(own), ...voices.filter((voice) => !own(voice))];
}

export function defaultVoice(voices, uiLanguage) {
  return voices.find((voice) => CODES[voice.language] === uiLanguage)
    ?? voices.find((voice) => voice.language === "English") ?? voices[0];
}
