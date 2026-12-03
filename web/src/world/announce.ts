/**
 * Station announcements through the browser's speech synthesis (zh-CN then English, like Guangzhou
 * Metro's bilingual broadcasts). Silently does nothing where speech synthesis or voices are missing.
 */
let enabled = true;

export function setAnnouncements(on: boolean) {
  enabled = on;
  if (!on) window.speechSynthesis?.cancel();
}

function voiceFor(lang: string): SpeechSynthesisVoice | undefined {
  const vs = window.speechSynthesis?.getVoices() ?? [];
  return vs.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ?? vs.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
}

/** Cut off any queued or playing announcement (the player left the train). */
export function stopAnnouncements() {
  window.speechSynthesis?.cancel();
}

export function announce(zh: string, en: string) {
  const ss = window.speechSynthesis;
  if (!enabled || !ss) return;
  ss.cancel();
  const parts: Array<[string, string]> = [
    [zh, 'zh-CN'],
    [en, 'en-GB'],
  ];
  for (const [text, lang] of parts) {
    if (!text) continue;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const v = voiceFor(lang);
    if (v) u.voice = v;
    u.rate = lang === 'zh-CN' ? 0.95 : 0.92;
    u.pitch = 1.05;
    u.volume = 0.8;
    ss.speak(u);
  }
}
