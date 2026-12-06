// 효과음. 모두 WebAudio로 합성하므로 불러올 소리 파일이 없다.
// 브라우저가 자동 재생을 막으므로 첫 클릭·키 입력 때 init()으로 시작한다.

const PREFS_KEY = "world-tour:prefs";
export const prefs = (() => {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { /* 처음이거나 깨진 값 */ }
  return {
    muted: !!p.muted,
    music: p.music !== false,
    save() {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify({ muted: this.muted, music: this.music })); } catch { /* 무시 */ }
    },
  };
})();

const VOLUME = 0.5;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const sound = {
  ctx: null, out: null, noiseBuf: null, muted: prefs.muted,

  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      this.ctx = new C();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : VOLUME;
      this.out.connect(this.ctx.destination);
      const n = Math.floor(this.ctx.sampleRate * 1.2);
      this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  },
  get ready() { return !!this.ctx && !this.muted && this.ctx.state === "running"; },

  // ---------- 재료
  tone(type, f0, f1, dur, vol, delay = 0, attack = 0.005) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + dur + 0.02);
  },
  /** 걸러 낸 잡음. kind는 lowpass·highpass·bandpass, f0 → f1로 필터가 움직인다. */
  noise(dur, vol, kind, f0, f1, delay = 0, q = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(), fl = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.9 + Math.random() * 0.2;
    fl.type = kind; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },
  /** 맑은 종소리 한 음 (기본음 + 배음). */
  bell(note, delay = 0, vol = 0.1, dur = 0.5) {
    const f = midi(note);
    this.tone("sine", f, f, dur, vol, delay);
    this.tone("sine", f * 2.01, f * 2.01, dur * 0.5, vol * 0.3, delay);
  },
  /** 나무를 두드리는 짧은 소리. */
  knock(f, delay = 0, vol = 0.2) {
    this.tone("sine", f, f * 0.6, 0.07, vol, delay);
    this.noise(0.03, vol * 0.5, "bandpass", f * 4, f * 3, delay, 3);
  },

  // ---------- 게임 효과음 (화면 연출과 시간을 맞춘다)
  /** 주사위: 컵 안에서 달그락거리다가 판에 떨어진다 (약 0.5초). */
  dice() {
    for (let i = 0; i < 6; i++) this.noise(0.025, 0.18, "bandpass", 2600 + Math.random() * 1600, 2000, i * 0.055 + Math.random() * 0.02, 4);
    this.knock(330, 0.38, 0.22);
    this.knock(280, 0.47, 0.16);
  },
  /** 말이 한 칸 걸을 때마다. 걸음마다 음이 조금씩 바뀐다. */
  step(k) {
    this.knock(k % 2 ? 620 : 540, 0, 0.09);
  },
  /** 세계여행·무인도: 휙 날아간다. */
  fly() {
    this.noise(0.9, 0.12, "bandpass", 400, 2800, 0, 1.5);
    this.tone("sine", 300, 900, 0.8, 0.05, 0.05, 0.2);
  },
  /** 동전 n개가 delay초 뒤부터 gap초 간격으로 떨어진다 (화면의 동전 연출과 맞춤). */
  coins(n, delay, gap) {
    for (let i = 0; i < n; i++) {
      const f = 2100 + (i % 3) * 230;
      this.tone("sine", f, f, 0.12, 0.045, delay + i * gap);
      this.tone("sine", f * 1.5, f * 1.5, 0.08, 0.02, delay + i * gap);
    }
  },
  /** 월급·기금 받기: 밝게 올라가는 세 음. */
  income() {
    [72, 76, 79].forEach((n, i) => this.bell(n + 12, i * 0.07, 0.06, 0.35));
  },
  /** 땅 구입: 도장 쾅 + 두 음 차임. */
  buy() {
    this.tone("sine", 140, 60, 0.18, 0.3);
    this.noise(0.08, 0.2, "lowpass", 1200, 200);
    this.bell(79, 0.12, 0.08);
    this.bell(84, 0.22, 0.08, 0.7);
  },
  /** 건설: 망치질 세 번, 그다음 올라가는 차임. */
  build() {
    [0, 0.13, 0.26].forEach((d, i) => {
      this.tone("triangle", 900 - i * 60, 500, 0.05, 0.12, d);
      this.noise(0.04, 0.12, "highpass", 3000, 3000, d);
    });
    [72, 76, 79, 84].forEach((n, i) => this.bell(n + 12, 0.42 + i * 0.07, 0.05, 0.4));
  },
  /** 매각: 내려가는 두 음. */
  sell() {
    this.tone("triangle", midi(76), midi(76), 0.18, 0.1);
    this.tone("triangle", midi(69), midi(69), 0.3, 0.1, 0.14);
  },
  /** 통행료를 낼 때 칸이 깜빡이는 순간. */
  toll() {
    this.tone("square", midi(67), midi(67), 0.08, 0.035);
    this.tone("square", midi(62), midi(62), 0.14, 0.035, 0.09);
  },
  /** 행운카드: 종이 넘기는 소리 + 반짝임. */
  card() {
    this.noise(0.18, 0.14, "bandpass", 1800, 5200, 0, 0.9);
    [84, 88, 91, 96].forEach((n, i) => this.bell(n, 0.14 + i * 0.05, 0.035, 0.3));
  },
  /** 화면 가운데 소식: good(탈출·면제) / bad(무인도·세무조사) / info. */
  notice(kind) {
    if (kind === "good") [67, 71, 74, 79].forEach((n, i) => this.bell(n + 12, i * 0.08, 0.06, 0.4));
    else if (kind === "bad") {
      this.tone("triangle", midi(67), midi(67), 0.22, 0.1);
      this.tone("triangle", midi(63), midi(63), 0.22, 0.1, 0.18);
      this.tone("triangle", midi(60), midi(58), 0.45, 0.1, 0.36);
    } else this.bell(74, 0, 0.06, 0.4);
  },
  /** 파산: 무너지는 소리. */
  bankrupt() {
    this.tone("sawtooth", 330, 55, 1.0, 0.08);
    this.noise(0.9, 0.18, "lowpass", 1500, 80);
  },
  /** 내 차례가 왔다는 알림 (부드러운 두 음). */
  myTurn() {
    this.bell(76, 0, 0.07, 0.5);
    this.bell(81, 0.12, 0.07, 0.7);
  },
  win() {
    [72, 76, 79, 84, 88].forEach((n, i) => this.bell(n, i * 0.12, 0.09, 0.6));
    this.bell(91, 0.7, 0.08, 1.2);
  },
  lose() {
    [69, 65, 62, 57].forEach((n, i) => this.tone("triangle", midi(n), midi(n), 0.4, 0.1, i * 0.22));
  },

  /** 모든 소리 켜기/끄기를 바꾸고 기억한다. 새 상태(꺼졌으면 true)를 돌려준다. */
  toggleMute() {
    this.muted = !this.muted;
    prefs.muted = this.muted;
    prefs.save();
    if (this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : VOLUME, this.ctx.currentTime, 0.03);
    return this.muted;
  },
};
