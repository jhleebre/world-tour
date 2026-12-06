// 배경음악. WebAudio로 합성해 미리 예약하며 재생한다 (소리 파일 없음).
// 지구를 빙글빙글 도는 느낌의 경쾌하고 우아한 왈츠: G장조, 3/4박자, 4분음표 = 160.
// 32마디 반복: 주제(A) 8마디 → 전개(B) 8마디 → 한 옥타브 위 주제(A') → 마무리(B').
// 첫 박의 낮은 베이스, 마디 내내 근음을 활로 끄는 첼로, 둘째·셋째 박의 가벼운 "짝-짝" 화음,
// 오르골·첼레스타 같은 맑은 멜로디.
// 판이 길게 이어지므로 귀가 피곤하지 않게 효과음보다 작게 깐다. sound.out을 거치므로 '소리 끔'도 적용된다.
import { sound, prefs } from "./sound.js";

const STEPS = 6; // 한 마디의 8분음표 수 (3/4박자)
const BPM = 160; // 4분음표 기준
const EIGHTH = 60 / BPM / 2;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// 화음: 베이스 근음, 둘째·셋째 박에 치는 세 음 (MIDI)
const G = { root: 43, tones: [59, 62, 67] };
const Em = { root: 40, tones: [59, 64, 67] };
const Am = { root: 45, tones: [60, 64, 69] };
const C = { root: 48, tones: [60, 64, 67] };
const D7 = { root: 38, tones: [60, 62, 66] };
const A_CHORDS = [G, Em, Am, D7, G, C, D7, G];
const B_CHORDS = [C, G, D7, G, Em, Am, D7, G];

// 멜로디: 마디마다 [시작 위치, 음, 길이] (8분음표 단위, 한 마디 = 6)
const A_MELODY = [
  [[0, 74, 2], [2, 79, 2], [4, 83, 2]], // 레 솔 시 — 올라가며 문을 연다
  [[0, 83, 4], [4, 81, 1], [5, 79, 1]],
  [[0, 81, 2], [2, 84, 2], [4, 88, 2]],
  [[0, 86, 4], [4, 84, 2]],
  [[0, 83, 2], [2, 79, 2], [4, 74, 2]],
  [[0, 76, 2], [2, 79, 2], [4, 84, 2]],
  [[0, 83, 2], [2, 81, 2], [4, 78, 2]],
  [[0, 79, 6]],
];
const B_MELODY = [
  [[0, 88, 3], [3, 86, 1], [4, 84, 1], [5, 83, 1]],
  [[0, 83, 2], [2, 81, 1], [3, 79, 1], [4, 74, 2]],
  [[0, 78, 1], [1, 79, 1], [2, 81, 2], [4, 84, 2]],
  [[0, 83, 4], [4, 79, 2]],
  [[0, 79, 1], [1, 81, 1], [2, 83, 2], [4, 88, 2]],
  [[0, 88, 3], [3, 86, 1], [4, 84, 2]],
  [[0, 84, 2], [2, 83, 2], [4, 81, 2]],
  [[0, 79, 6]],
];
// 마무리(B'): 끝 두 마디만 바꿔 처음으로 자연스럽게 돌아간다
const B_END = [
  ...B_MELODY.slice(0, 6),
  [[0, 81, 2], [2, 78, 2], [4, 81, 2]],
  [[0, 79, 4], [4, 74, 2]], // 레로 끝나 다시 '레 솔 시'로 이어진다
];
const up = (bars) => bars.map((bar) => bar.map(([s, n, l]) => [s, n + 12, l]));

// 마디 목록: 화음, 멜로디, 멜로디 음량 (한 옥타브 위는 조금 작게)
const BARS = [
  ...A_CHORDS.map((ch, i) => ({ ch, mel: A_MELODY[i], vol: 1 })),
  ...B_CHORDS.map((ch, i) => ({ ch, mel: B_MELODY[i], vol: 1 })),
  ...A_CHORDS.map((ch, i) => ({ ch, mel: up(A_MELODY)[i], vol: 0.7 })),
  ...B_CHORDS.map((ch, i) => ({ ch, mel: B_END[i], vol: 1 })),
];

// 첼로: 마디마다 근음을 3박 내내 끈다. 앞 음과 가장 가까운 옥타브(솔2~라3)를 골라
// 뛰지 않고 부드럽게 이어지게 한다 (예: 솔-미-라-레-솔-도-레-솔).
const CELLO_LOW = 43, CELLO_HIGH = 57;
{
  let prev = 50;
  for (const bar of BARS) {
    const pc = bar.ch.root % 12;
    const options = [];
    for (let n = CELLO_LOW; n <= CELLO_HIGH; n++) if (n % 12 === pc) options.push(n);
    bar.cello = options.reduce((a, b) => (Math.abs(b - prev) < Math.abs(a - prev) ? b : a));
    prev = bar.cello;
  }
}

export const music = {
  enabled: prefs.music,
  playing: false,
  step: 0, // 반복 안의 위치 (8분음표)
  nextT: 0, // 다음 음의 오디오 시각
  timer: null,
  bus: null, soft: null, celloTone: null,

  setup() {
    const ctx = sound.ctx;
    if (!ctx || this.bus) return !!this.bus;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(sound.out);
    this.soft = ctx.createBiquadFilter(); // 반주 화음을 둥글게
    this.soft.type = "lowpass";
    this.soft.frequency.value = 2000;
    this.soft.connect(this.bus);
    this.celloTone = ctx.createBiquadFilter(); // 톱니파의 거친 배음을 깎아 활로 켜는 소리처럼
    this.celloTone.type = "lowpass";
    this.celloTone.frequency.value = 950;
    this.celloTone.Q.value = 0.8;
    this.celloTone.connect(this.bus);
    return true;
  },

  /** restart: 새 게임이면 처음부터, 아니면 이어서. */
  start(restart = false) {
    if (restart) this.step = 0;
    if (!this.enabled || this.playing || !this.setup()) return;
    const ctx = sound.ctx;
    this.playing = true;
    this.nextT = ctx.currentTime + 0.1;
    this.bus.gain.cancelScheduledValues(ctx.currentTime);
    this.bus.gain.setTargetAtTime(0.85, ctx.currentTime, 0.4); // 천천히 들어온다 (효과음보다는 작게)
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
  },

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    const ctx = sound.ctx;
    this.bus.gain.cancelScheduledValues(ctx.currentTime);
    this.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
  },

  /** 음악 켜기/끄기를 바꾸고 기억한다. 새 상태(켜졌으면 true)를 돌려준다. */
  toggle(shouldPlay) {
    this.enabled = !this.enabled;
    prefs.music = this.enabled;
    prefs.save();
    if (!this.enabled) this.stop();
    else if (shouldPlay) this.start();
    return this.enabled;
  },

  // 앞질러 예약하기: 앞으로 0.15초 안에 시작하는 음을 모두 예약한다
  schedule() {
    const ctx = sound.ctx;
    if (!this.playing) return;
    // 창이 가려져 오래 멈췄다면 밀린 음을 한꺼번에 내지 않고 건너뛴다
    if (this.nextT < ctx.currentTime - 0.2) this.nextT = ctx.currentTime + 0.02;
    while (this.nextT < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextT);
      this.nextT += EIGHTH;
      this.step = (this.step + 1) % (BARS.length * STEPS);
    }
  },

  playStep(i, t) {
    const b = Math.floor(i / STEPS), s = i % STEPS, { ch, mel, vol, cello } = BARS[b];
    // 첼로: 첫 박에 활을 대어 마디 끝까지 끌고, 다음 마디와 살짝 겹치며 넘어간다
    if (s === 0) this.cello(midi(cello), t, EIGHTH * STEPS, 0.03);
    // 첫 박: 낮은 베이스. 한 마디 걸러 5도를 짚어 단조롭지 않게
    if (s === 0) {
      const bass = b % 2 ? ch.root + 7 - (ch.root + 7 > 50 ? 12 : 0) : ch.root;
      this.pluck("triangle", midi(bass), t, 0.55, 0.2, this.bus);
      this.pluck("sine", midi(bass + 12), t, 0.3, 0.04, this.bus);
    }
    // 둘째·셋째 박: 가벼운 "짝-짝" 화음
    if (s === 2 || s === 4) {
      for (const n of ch.tones) this.pluck("triangle", midi(n), t, 0.22, s === 2 ? 0.035 : 0.028, this.soft);
    }
    // 멜로디: 오르골·첼레스타 같은 종소리 + 길게 끄는 음을 받쳐 주는 부드러운 피리 소리
    for (const [st, n, len] of mel) {
      if (st !== s) continue;
      const dur = EIGHTH * len;
      this.celesta(midi(n), t, Math.max(0.5, dur * 1.3), 0.075 * vol);
      if (len >= 3) this.flute(midi(n), t, dur * 0.95, 0.022 * vol);
    }
  },

  /** 뜯는 소리: 바로 올라가서 서서히 사라진다. */
  pluck(type, f, t, dur, vol, dest) {
    const ctx = sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  /** 첼로: 살짝 어긋난 톱니파 두 개를 부드럽게 걸러, 천천히 올라와 떨림을 주며 끈다. */
  cello(f, t, dur, vol) {
    const ctx = sound.ctx, g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    const end = t + dur + 0.18; // 다음 음과 살짝 겹치는 여운 (레가토)
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.16); // 활을 대는 느린 시작
    g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.85); // 마디 끝으로 갈수록 조금 잦아든다
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    lfo.frequency.value = 5.2;
    lg.gain.value = f * 0.004;
    lfo.connect(lg);
    for (const cents of [-5, 5]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f, t);
      o.detune.value = cents;
      lg.connect(o.frequency);
      o.connect(g);
      o.start(t);
      o.stop(end + 0.02);
    }
    g.connect(this.celloTone);
    lfo.start(t + 0.25);
    lfo.stop(end + 0.02);
  },
  /** 첼레스타: 맑은 기본음에 짧게 사라지는 높은 배음을 얹는다. */
  celesta(f, t, dur, vol) {
    this.pluck("sine", f, t, dur, vol, this.bus);
    this.pluck("sine", f * 2, t, dur * 0.4, vol * 0.35, this.bus);
    this.pluck("sine", f * 4.02, t, 0.12, vol * 0.12, this.bus);
  },
  /** 길게 끄는 음을 받쳐 주는 부드러운 소리 (살짝 떨림). */
  flute(f, t, dur, vol) {
    const ctx = sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(f, t);
    lfo.frequency.value = 5;
    lg.gain.value = f * 0.006;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus);
    o.start(t); lfo.start(t + 0.1);
    o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  },
};
