let enabled = true;

export function setAnnouncements(on: boolean) {
  enabled = on;
  if (!on) stopAnnouncements();
}

function voiceFor(lang: string): SpeechSynthesisVoice | undefined {
  const vs = window.speechSynthesis?.getVoices() ?? [];
  return vs.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ?? vs.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
}

/** Cut off any queued or playing announcement (the player left the train). */
export function stopAnnouncements() {
  generation++;
  active?.pause();
  active = undefined;
  window.speechSynthesis?.cancel();
}

export function announce(zh: string, en: string) {
  const ss = window.speechSynthesis;
  if (!enabled || !ss) return;
  stopAnnouncements();
  const parts: Array<[string, string]> = [
    [zh, 'zh-HK'], [zh, 'zh-CN'],
    [en, 'en-GB'],
  ];
  for (const [text, lang] of parts) {
    if (!text) continue;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const v = lang === 'zh-HK'
      ? ss.getVoices().find(v => /^(zh-HK|yue)/i.test(v.lang)) : voiceFor(lang);
    if (lang === 'zh-HK' && !v) continue;
    if (v) u.voice = v;
    u.rate = lang === 'zh-CN' ? 0.95 : 0.92;
    u.pitch = 1.05;
    u.volume = 0.8;
    ss.speak(u);
  }
}

type Phase = 'next' | 'approach' | 'arrived';
type Stop = { key: string; name: { zh: string; en: string } };
const cache = new Map<string, HTMLAudioElement>();
let active: HTMLAudioElement | undefined;
let generation = 0;

// Each local clip contains Cantonese, Mandarin and English in sequence.
// Retain at most three stations, including in-flight browser preload requests.
function clip(key: string, phase: Phase) {
  if (!/^(XL|CJC|XMK|LSLY|DSK|TYXL)$/.test(key)) return;
  const url = '/audio/line1/' + key + '-' + phase + '.wav';
  let audio = cache.get(url);
  cache.delete(url);
  if (!audio || audio.error) {
    audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;
  }
  cache.set(url, audio);
  if (cache.size > 9) cache.delete(cache.keys().next().value!);
  return audio;
}

export function preloadStop(key: string) {
  if (enabled) for (const phase of ['next','approach','arrived'] as const) clip(key, phase);
}

export function announceStop(stop: Stop, phase: Phase) {
  if (!enabled) return;
  stopAnnouncements();
  const ticket = generation;
  const fallback = () => {
    if (ticket !== generation) return;
    const [zh,en] = { next: ['下一站','Next station'], approach: ['即将到达','Arriving at'], arrived: ['本站','Now at'] }[phase];
    announce(zh + '，' + stop.name.zh, en + ', ' + stop.name.en);
  };
  const audio = clip(stop.key, phase);
  if (!audio) return fallback();
  active = audio;
  audio.currentTime = 0;
  audio.volume = 0.8;
  void audio.play().catch(fallback);
}
