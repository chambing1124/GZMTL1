/**
 * Small synthesized sound cues (no audio assets needed): door-closing beeps, arrival chime,
 * and a low rolling hum for the ride. Created lazily after the first user gesture.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.35;
}

function beep(c: AudioContext, t: number, freq: number, dur: number, gain = 0.25, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.setValueAtTime(gain, t + dur - 0.02);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** 'close': rapid warning beeps while doors close; 'arrive': two-tone station chime. */
export function chime(kind: 'close' | 'arrive' | 'open') {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + 0.02;
  if (kind === 'close') for (let i = 0; i < 8; i++) beep(c, t + i * 0.24, 1250, 0.14, 0.12, 'square');
  else if (kind === 'arrive') {
    beep(c, t, 784, 0.45, 0.2);
    beep(c, t + 0.48, 659, 0.7, 0.2);
  } else beep(c, t, 988, 0.25, 0.15);
}

/** Continuous train rolling noise; returns a setter for speed 0..1 and a stop function. */
export function rollingHum(): { set: (speed: number, tunnel: boolean) => void; stop: () => void } {
  const c = ac();
  if (!c) return { set: () => {}, stop: () => {} };
  const len = c.sampleRate * 2;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown noise
    d[i] = last * 3.5;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 300;
  const g = c.createGain();
  g.gain.value = 0;
  const motor = c.createOscillator();
  motor.type = 'sawtooth';
  const mg = c.createGain();
  mg.gain.value = 0;
  const mlp = c.createBiquadFilter();
  mlp.type = 'lowpass';
  mlp.frequency.value = 500;
  src.connect(lp).connect(g).connect(master!);
  motor.connect(mlp).connect(mg).connect(master!);
  src.start();
  motor.start();
  return {
    set: (speed, tunnel) => {
      const now = c.currentTime;
      g.gain.setTargetAtTime(0.05 + speed * (tunnel ? 0.55 : 0.3), now, 0.3);
      lp.frequency.setTargetAtTime(220 + speed * (tunnel ? 900 : 600), now, 0.3);
      // traction inverter whine rises with speed (the familiar metro "song")
      motor.frequency.setTargetAtTime(60 + speed * 520, now, 0.4);
      mg.gain.setTargetAtTime(speed > 0.02 && speed < 0.98 ? 0.018 : 0.004, now, 0.5);
    },
    stop: () => {
      const now = c.currentTime;
      g.gain.setTargetAtTime(0, now, 0.2);
      mg.gain.setTargetAtTime(0, now, 0.2);
      setTimeout(() => {
        try {
          src.stop();
          motor.stop();
        } catch {
          /* already stopped */
        }
      }, 800);
    },
  };
}
