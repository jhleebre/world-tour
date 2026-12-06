// 배경음악. WebAudio로 합성해 미리 예약하며 재생한다 (소리 파일 없음).
// 여행 느낌의 느긋한 보사노바풍 16마디 반복: F장조, 96bpm.
// 앞 8마디는 길게 부르는 주제, 뒤 8마디는 조금 더 움직이는 변주.
// 베이스, 기타처럼 뜯는 화음, 휘파람 같은 멜로디, 셰이커·림·작은 킥.
// 판이 길게 이어지므로 귀가 피곤하지 않게 효과음보다 작게 깐다. sound.out을 거치므로 '소리 끔'도 적용된다.
import { sound, prefs } from "./sound.js";

const STEPS = 16; // 한 마디의 16분음표 수
const BPM = 96;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// 마디마다 화음 하나: 베이스 근음과 화음을 이루는 네 음 (MIDI)
const CHORDS = [
  { root: 41, tones: [57, 60, 64, 65] }, // Fmaj7
  { root: 38, tones: [57, 60, 62, 65] }, // Dm7
  { root: 43, tones: [58, 62, 65, 67] }, // Gm7
  { root: 36, tones: [58, 60, 64, 67] }, // C7
  { root: 45, tones: [57, 60, 64, 67] }, // Am7
  { root: 38, tones: [57, 60, 62, 65] }, // Dm7
  { root: 43, tones: [58, 62, 65, 67] }, // Gm7
  { root: 36, tones: [58, 60, 65, 67] }, // C7sus4
];
const BARS = [...CHORDS, ...CHORDS];

// 멜로디: 마디마다 [시작 위치, 음, 길이] (16분음표 단위)
const MELODY = [
  // 주제
  [[0, 72, 4], [4, 76, 4], [8, 79, 6], [14, 77, 2]],
  [[0, 77, 8], [8, 74, 4], [12, 72, 4]],
  [[0, 70, 4], [4, 74, 4], [8, 77, 4], [12, 79, 4]],
  [[0, 76, 12], [12, 72, 4]],
  [[0, 76, 4], [4, 79, 4], [8, 84, 6], [14, 81, 2]],
  [[0, 81, 4], [4, 77, 4], [8, 74, 8]],
  [[0, 74, 2], [2, 77, 2], [4, 79, 4], [8, 82, 4], [12, 81, 4]],
  [[0, 79, 12], [12, 76, 4]],
  // 변주
  [[0, 84, 2], [2, 81, 2], [4, 79, 2], [6, 76, 2], [8, 77, 4], [12, 79, 4]],
  [[0, 81, 6], [6, 79, 2], [8, 77, 2], [10, 74, 2], [12, 72, 4]],
  [[0, 70, 2], [2, 74, 2], [4, 77, 2], [6, 82, 2], [8, 81, 4], [12, 79, 4]],
  [[0, 76, 4], [4, 79, 4], [8, 82, 4], [12, 84, 4]],
  [[0, 84, 6], [6, 83, 2], [8, 81, 4], [12, 79, 4]],
  [[0, 77, 2], [2, 81, 2], [4, 84, 4], [8, 81, 4], [12, 77, 4]],
  [[0, 79, 4], [4, 77, 4], [8, 74, 4], [12, 70, 4]],
  [[0, 72, 8], [8, 76, 4], [12, 79, 4]],
];
// 보사노바 베이스: 근음 – 5도 – 5도 – 근음 (위치, 근음에서 몇 반음, 길이)
const BASS = [[0, 0, 6], [6, 7, 2], [8, 7, 6], [14, 0, 2]];
// 기타 화음: 8분음표마다 한 음씩 뜯되 마디 끝은 비워 숨을 쉰다
const PLUCK = [0, 2, 1, 3, 2, 1, 3];
// 림 소리 자리 (보사노바 리듬을 단순하게)
const RIM = new Set([3, 6, 10, 12]);

export const music = {
  enabled: prefs.music,
  playing: false,
  step: 0, // 반복 안의 위치 (16분음표)
  nextT: 0, // 다음 음의 오디오 시각
  timer: null,
  bus: null, soft: null,

  setup() {
    const ctx = sound.ctx;
    if (!ctx || this.bus) return !!this.bus;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(sound.out);
    this.soft = ctx.createBiquadFilter(); // 기타 화음을 둥글게
    this.soft.type = "lowpass";
    this.soft.frequency.value = 1800;
    this.soft.connect(this.bus);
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
    this.bus.gain.setTargetAtTime(0.6, ctx.currentTime, 0.4); // 천천히 들어온다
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
      this.nextT += 60 / BPM / 4;
      this.step = (this.step + 1) % (BARS.length * STEPS);
    }
  },

  playStep(i, t) {
    const bar = Math.floor(i / STEPS), s = i % STEPS, ch = BARS[bar], six = 60 / BPM / 4;
    for (const [st, off, len] of BASS) {
      if (st === s) this.note("triangle", midi(ch.root + off), t, six * len * 0.9, 0.17, this.bus);
    }
    if (s % 2 === 0 && s < 14) {
      this.note("triangle", midi(ch.tones[PLUCK[s / 2]]), t, six * 3, 0.045, this.soft, false, true);
    }
    for (const [st, n, len] of MELODY[bar]) {
      if (st !== s) continue;
      const dur = six * len * 0.92;
      this.note("sine", midi(n), t, dur, 0.07, this.bus, true);
      this.note("triangle", midi(n), t, dur, 0.012, this.bus); // 휘파람에 살짝 결을 더한다
    }
    if (s % 2 === 0) this.shaker(t, s % 4 === 2 ? 0.035 : 0.018);
    if (RIM.has(s)) this.rim(t);
    if (s === 0 || s === 8) this.kick(t);
  },

  note(type, f, t, dur, vol, dest, vibrato = false, pluck = false) {
    const ctx = sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (vibrato && dur > 0.25) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 5;
      lg.gain.value = f * 0.007;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t + 0.15);
      lfo.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    if (pluck) {
      g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
      g.gain.setValueAtTime(vol, t + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  shaker(t, vol) {
    const ctx = sound.ctx, s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = sound.noiseBuf;
    hp.type = "highpass";
    hp.frequency.value = 6000;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    s.connect(hp).connect(g).connect(this.bus);
    s.start(t, Math.random()); s.stop(t + 0.09);
  },
  rim(t) {
    const ctx = sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(1700, t);
    g.gain.setValueAtTime(0.035, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    o.connect(g).connect(this.bus);
    o.start(t); o.stop(t + 0.04);
  },
  kick(t) {
    const ctx = sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(this.bus);
    o.start(t); o.stop(t + 0.18);
  },
};
