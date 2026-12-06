// 지구한바퀴 규칙 엔진. 화면(DOM)을 쓰지 않으므로 Node에서도 돌릴 수 있다 (tools/check-engine.mjs).
// 사람 1명과 AI 1~5명이 한 브라우저 안에서 플레이한다.
// 화면은 publicState()의 상태와 events(주사위·이동·돈·구입·건설·매각…)를 받아 순서대로 연출한다.

export const START_MONEY = 2_000_000;
export const SALARY = 200_000;
export const FUND_PAY = 150_000;
export const LANDMARK_PRICE = 200_000;
export const LANDMARK_TOLL = 80_000;
export const MAX_PLAYERS = 6;
export const AI_NAMES = ["AI 지니", "AI 로이", "AI 미르", "AI 하루", "AI 누리", "AI 소라"];
const AI_RESERVE = 300_000; // AI가 땅을 사고도 남겨 두려는 현금
const AI_BUILD_RESERVE = 400_000; // 건물을 짓고도 남겨 두려는 현금
export const STAGES = ["villa", "building", "hotel"]; // 도시에 짓는 순서
const STAGE_NAMES = { villa: "별장", building: "빌딩", hotel: "호텔" };
const STAGE_KEYS = { villa: "villas", building: "building", hotel: "hotel" }; // props에 저장하는 이름
// 긴 게임: 내 도시에 다시 올 때마다 한 채씩, 별장 → 빌딩 → 호텔 순서로.
// 일반 게임: 처음 멈추면 땅만 사고, 다시 올 때마다 남은 건물을 원하는 만큼 한꺼번에. (기본값)
// 짧은 게임: 땅을 산 그 자리에서, 그리고 다시 올 때마다 남은 건물을 원하는 만큼 한꺼번에.
export const MODES = { long: "긴 게임", normal: "일반 게임", short: "짧은 게임" };
// 개인전: 각자 플레이. 팀전: 4명이 2:2로, 팀원 땅은 통행료가 없고 한 팀이 모두 파산하면 끝난다.
export const STYLES = { solo: "개인전", team: "팀전" };
const TEAMS = ["A", "B"];
const TEAM_COLORS = { A: ["#c8453c", "#e0973a"], B: ["#3b74c4", "#2a9a9a"] }; // 같은 팀은 비슷한 색
const COLORS = ["#c8453c", "#3b74c4", "#2f9168", "#e0973a", "#8358b8", "#2a9a9a"];
export const DEFAULT_NAME = "플레이어";

const r1000 = (x) => Math.round(x / 1000) * 1000;
const won = (n) => n.toLocaleString("ko-KR") + "원";

/** 이름 뒤에 맞는 조사를 붙인다. pair는 "을/를", "이/가", "으로/로"처럼 받침 있을 때/없을 때 순서. */
export function josa(word, pair) {
  const [withB, withoutB] = pair.split("/");
  word = String(word);
  const ch = word.slice(-1) || " ";
  let b;
  if (ch >= "가" && ch <= "힣") b = (ch.charCodeAt(0) - 0xac00) % 28;
  else if (/\d/.test(ch)) b = { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }[ch] || 0; // 영 일 삼 육 칠 팔
  else return `${word}${withB}(${withoutB})`; // 한글·숫자가 아니면 판단하지 않는다
  if (withoutB === "로" && b === 8) b = 0; // ㄹ 받침 뒤에는 '로'
  return word + (b ? withB : withoutB);
}

// ---------------------------------------------------------------- 보드 정의
const GROUP_COLORS = {
  1: "#9b7b64", 2: "#6aa3c4", 3: "#c27088", 4: "#d39a52",
  5: "#b4553f", 6: "#d4b64e", 7: "#5f9873", 8: "#2f4a7c",
};

function city(name, group, price) {
  return {
    type: "city", name, group, price, color: GROUP_COLORS[group],
    cost: { villa: r1000(price * 0.5), building: r1000(price * 1.5), hotel: r1000(price * 2.5) },
    // 건물은 한 번 멈출 때 하나씩만 지으므로, 늦게 완성되는 빌딩·호텔의 통행료를 크게 잡는다
    toll: { land: r1000(price * 0.2), villa: r1000(price * 0.6), building: r1000(price * 1.5), hotel: r1000(price * 3.0) },
  };
}
const landmark = (name) => ({ type: "landmark", name, price: LANDMARK_PRICE });
const chance = () => ({ type: "chance", name: "행운카드" });

export const BOARD = [
  { type: "start", name: "출발" },
  city("방콕", 1, 50_000), chance(), city("하노이", 1, 50_000), city("마닐라", 1, 60_000),
  landmark("경주"), city("카이로", 2, 80_000), chance(), city("이스탄불", 2, 80_000), city("아테네", 2, 100_000),
  { type: "island", name: "무인도" },
  city("로마", 3, 120_000), chance(), city("바르셀로나", 3, 120_000), city("프라하", 3, 140_000),
  landmark("갈라파고스"), city("암스테르담", 4, 160_000), city("베를린", 4, 160_000), chance(), city("스톡홀름", 4, 180_000),
  { type: "fund_get", name: "여행기금" },
  city("모스크바", 5, 200_000), chance(), city("두바이", 5, 200_000), city("뭄바이", 5, 220_000),
  landmark("마추픽추"), city("시드니", 6, 240_000), city("상파울루", 6, 240_000), chance(), city("산티아고", 6, 260_000),
  { type: "travel", name: "세계여행" },
  city("밴쿠버", 7, 280_000), city("뉴욕", 7, 300_000), chance(), city("런던", 7, 320_000),
  landmark("남극기지"), city("도쿄", 8, 350_000), city("파리", 8, 380_000),
  { type: "fund_pay", name: "기부하기", amount: FUND_PAY }, city("서울", 8, 500_000),
];
if (BOARD.length !== 40) throw new Error("board must have 40 squares");
export const ISLAND_POS = 10;
export const TRAVEL_POS = 30;

const CARDS = [
  ["복권 당첨! 20만원을 받습니다.", "gain", 200_000],
  ["장학금 10만원을 받습니다.", "gain", 100_000],
  ["주식 배당금 15만원을 받습니다.", "gain", 150_000],
  ["노벨상 수상! 상금 30만원을 받습니다.", "gain", 300_000],
  ["과속 운전 벌금 5만원 (여행기금 적립)", "fine", 50_000],
  ["병원비 10만원 (여행기금 적립)", "fine", 100_000],
  ["해외 유학비 15만원 (여행기금 적립)", "fine", 150_000],
  ["정기 종합소득세: 보유한 건물 건설비의 20%를 은행에 납부합니다.", "bldgtax", 0.2],
  ["건물 수리비: 보유한 건물 건설비의 10%를 은행에 납부합니다.", "bldgtax", 0.1],
  ["방범비: 보유한 건물 건설비의 5%를 은행에 납부합니다.", "bldgtax", 0.05],
  ["재산세: 보유한 땅값의 10% (여행기금 적립)", "landtax", 0.1],
  ["세무조사! 총자산 1위가 부동산(땅·건물) 가치의 20%를 여행기금에 냅니다.", "audit", 0.2],
  ["세무조사! 총자산 1위가 부동산(땅·건물) 가치의 20%를 여행기금에 냅니다.", "audit", 0.2],
  ["고속도로를 타고 출발지로 이동합니다.", "goto", 0],
  ["세계여행 칸으로 이동합니다.", "goto", TRAVEL_POS],
  ["여행기금 칸으로 이동합니다.", "goto", 20],
  ["서울 관광! 서울로 이동합니다.", "goto", 39],
  ["태풍을 만나 무인도로 떠내려갑니다.", "island", 0],
  ["길을 잘못 들었습니다. 뒤로 3칸 이동.", "back", 3],
  ["가장 가까운 명소로 이동합니다.", "landmark", 0],
  ["무인도 탈출권! 무인도에 갇히면 자동으로 사용됩니다.", "escape", 0],
  ["통행료 반값 쿠폰! 보관했다가 원할 때 통행료를 절반만 냅니다.", "discount", 0],
  ["프리패스! 보관했다가 원할 때 통행료 한 번을 면제받습니다.", "free", 0],
  ["프리패스! 보관했다가 원할 때 통행료 한 번을 면제받습니다.", "free", 0],
  ["생일 축하! 모든 플레이어에게 5만원씩 받습니다.", "birthday", 50_000],
  ["한턱 내기! 모든 플레이어에게 3만원씩 줍니다.", "treat", 30_000],
];

// ---------------------------------------------------------------- 게임 로직
export class GameError extends Error {}

const SAVED = ["players", "eid", "mode", "style", "nextId", "phase", "props", "turn", "step", "pending", "dice",
  "rollSeq", "logs", "logSeq", "fund", "deck", "lastCard", "notice", "noticeSeq", "events", "extraRoll", "round",
  "ranking", "teamRanking", "bankruptCount"];

export class Game {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.players = [];
    this.eid = 0; // 새 게임을 시작해도 계속 증가 (화면이 새 이벤트만 재생하도록)
    this.mode = "normal";
    this.style = "solo";
    this.nextId = 1;
    this.resetToLobby();
  }

  // ---------- 저장/불러오기 (localStorage)
  toJSON() {
    const o = {};
    for (const k of SAVED) o[k] = this[k];
    return o;
  }
  static fromJSON(o, rng) {
    const g = new Game(rng);
    for (const k of SAVED) if (k in o) g[k] = o[k];
    if (!g.human()) throw new Error("저장된 게임에 사람 플레이어가 없습니다.");
    return g;
  }

  // ---------- 공통
  randint(a, b) {
    return a + Math.floor(this.rng() * (b - a + 1));
  }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  resetToLobby() {
    this.phase = "lobby";
    this.props = {};
    this.turn = 0;
    this.step = null;
    this.pending = null;
    this.dice = [1, 1];
    this.rollSeq = 0;
    this.logs = [];
    this.logSeq = 0;
    this.fund = 0;
    this.deck = [];
    this.lastCard = null;
    this.notice = null;
    this.noticeSeq = 0;
    this.events = [];
    this.extraRoll = false;
    this.round = 1;
    this.ranking = null;
    this.teamRanking = null;
    this.bankruptCount = 0;
    for (const p of this.players) this.initPlayer(p);
  }

  initPlayer(p) {
    Object.assign(p, { money: START_MONEY, pos: 0, island: 0, escape: 0, discount: 0, free: 0,
      travel: false, bankrupt: false, bankruptOrder: 0 });
  }

  ev(t, kw) {
    this.eid += 1;
    this.events.push({ ...kw, id: this.eid, t });
    if (this.events.length > 300) this.events = this.events.slice(-300);
  }

  announce(p, text, kind) {
    this.noticeSeq += 1;
    this.notice = { seq: this.noticeSeq, player: p.id, text, kind };
    this.ev("notice", { pid: p.id, text, kind });
  }

  log(msg) {
    this.logSeq += 1;
    this.logs.push({ seq: this.logSeq, msg });
    if (this.logs.length > 80) this.logs = this.logs.slice(-80);
  }

  human() {
    return this.players.find((q) => !q.ai) || null;
  }
  byId(pid) {
    return this.players.find((p) => p.id === pid) || null;
  }
  current() {
    return this.players[this.turn];
  }
  alive() {
    return this.players.filter((p) => !p.bankrupt);
  }
  ownedEntries(p) {
    return Object.entries(this.props).filter(([, pr]) => pr.owner === p.id).map(([k, pr]) => [+k, pr]);
  }

  /** 보유한 건물들의 건설비 합계. */
  buildingValue(p) {
    let total = 0;
    for (const [pos, pr] of this.ownedEntries(p)) {
      if (BOARD[pos].type !== "city") continue;
      const c = BOARD[pos].cost;
      total += pr.villas * c.villa + pr.building * c.building + pr.hotel * c.hotel;
    }
    return total;
  }
  /** 보유한 땅(도시·명소)의 구입가 합계. */
  landValue(p) {
    return this.ownedEntries(p).reduce((t, [pos]) => t + BOARD[pos].price, 0);
  }
  assets(p) {
    return p.money + this.landValue(p) + this.buildingValue(p);
  }

  // ---------- 플레이어
  join(name) {
    if (this.human()) return this.human();
    const p = this.addPlayer(cleanName(name), false);
    this.log(`${p.name} 님이 입장했습니다.`);
    return p;
  }

  addPlayer(name, ai) {
    if (this.players.length >= MAX_PLAYERS) throw new GameError(`최대 ${MAX_PLAYERS}명까지 참가할 수 있습니다.`);
    const used = new Set(this.players.map((q) => q.color));
    const color = COLORS.find((c) => !used.has(c));
    const p = { id: "p" + this.nextId++, name, color, ai, team: null };
    this.initPlayer(p);
    this.players.push(p);
    this.arrangeTeams();
    return p;
  }

  addAi() {
    const used = new Set(this.players.map((q) => q.name));
    const name = AI_NAMES.find((n) => !used.has(n));
    if (!name) throw new GameError("더 이상 AI를 추가할 수 없습니다.");
    this.addPlayer(name, true);
  }

  // ---------- 팀
  /** 팀전이면 4명(나 + AI 3명)으로 맞추고 팀이 없는 사람을 인원이 적은 팀에 넣는다. 개인전이면 팀을 지운다. */
  arrangeTeams() {
    if (this.style !== "team") {
      for (const p of this.players) p.team = null;
      return;
    }
    for (const p of this.players) {
      if (!TEAMS.includes(p.team)) {
        p.team = TEAMS.reduce((a, b) => (this.teamSize(b) < this.teamSize(a) ? b : a));
      }
    }
    this.recolor();
  }
  teamSize(t) {
    return this.players.filter((q) => q.team === t).length;
  }

  /** 팀전: 같은 팀은 같은 계열 색. 한 팀에 3명 이상이면 남는 사람은 쓰지 않는 색을 받는다. */
  recolor() {
    const taken = new Set();
    for (const t of TEAMS) {
      this.players.filter((q) => q.team === t).slice(0, 2).forEach((p, k) => {
        p.color = TEAM_COLORS[t][k];
        taken.add(p.id);
      });
    }
    const usedColors = new Set(this.players.filter((q) => taken.has(q.id)).map((q) => q.color));
    const spare = COLORS.filter((c) => !usedColors.has(c));
    for (const p of this.players) if (!taken.has(p.id)) p.color = spare.shift();
  }

  teamsReady() {
    return this.players.length === 4 && TEAMS.every((t) => this.teamSize(t) === 2);
  }
  teammates(p, q) {
    return this.style === "team" && p !== q && p.team === q.team;
  }
  /** 아직 살아 있는 편의 수 (개인전은 사람 수, 팀전은 팀 수). */
  sidesAlive() {
    const alive = this.alive();
    return this.style === "team" ? new Set(alive.map((p) => p.team)).size : alive.length;
  }

  // ---------- 사람의 행동 처리
  handle(pid, a) {
    const p = this.byId(pid);
    if (!p || p.ai) throw new GameError("플레이어가 아닙니다.");
    const t = a.type;
    const lobbyOnly = ["rename", "add_ai", "remove_ai", "mode", "style", "team", "start"];
    if (lobbyOnly.includes(t) && this.phase !== "lobby") throw new GameError("대기실에서만 바꿀 수 있습니다.");
    if (t === "rename") {
      p.name = cleanName(a.name);
      return;
    }
    if (t === "add_ai") {
      if (this.style === "team") throw new GameError("팀전은 4명으로 정해져 있습니다.");
      this.addAi();
      return;
    }
    if (t === "remove_ai") {
      const target = this.byId(a.id);
      if (!target || !target.ai) throw new GameError("AI 플레이어만 뺄 수 있습니다.");
      if (this.style === "team") throw new GameError("팀전은 4명으로 정해져 있습니다.");
      if (this.players.length <= 2) throw new GameError("AI가 한 명 이상 있어야 합니다.");
      this.players = this.players.filter((q) => q !== target);
      return;
    }
    if (t === "mode") {
      if (!(a.mode in MODES)) throw new GameError("알 수 없는 게임 방식입니다.");
      this.mode = a.mode;
      return;
    }
    if (t === "style") {
      if (!(a.style in STYLES)) throw new GameError("알 수 없는 대전 방식입니다.");
      this.style = a.style;
      if (this.style === "team") {
        // 팀전은 4명: 나 + AI 3명. 나와 첫 AI가 한 팀이 되도록 팀을 새로 짠다.
        while (this.players.length > 4) this.players.pop();
        while (this.players.length < 4) this.addAi();
        const others = this.players.filter((q) => q.ai);
        p.team = "A";
        others.forEach((q, k) => (q.team = k === 0 ? "A" : "B"));
      }
      this.arrangeTeams();
      return;
    }
    if (t === "team") {
      if (this.style !== "team") throw new GameError("팀전에서만 팀을 바꿀 수 있습니다.");
      const target = this.byId(a.id);
      if (!target) throw new GameError("없는 플레이어입니다.");
      target.team = target.team === "A" ? "B" : "A";
      this.recolor();
      return;
    }
    if (t === "start") {
      if (this.players.length < 2) throw new GameError("AI가 한 명 이상 있어야 합니다.");
      if (this.style === "team" && !this.teamsReady()) throw new GameError("팀전은 4명이 2:2로 나뉘어야 합니다.");
      this.start();
      return;
    }
    if (t === "lobby") {
      // 새 게임: 진행 중이면 그대로 접고, 같은 설정으로 대기실에 돌아간다
      this.resetToLobby();
      return;
    }
    if (this.phase !== "playing") throw new GameError("게임이 진행 중이 아닙니다.");
    if (t === "end") {
      this.log("게임을 종료했습니다. 총자산으로 순위를 정합니다.");
      this.finish();
      return;
    }
    if (t === "resign") {
      if (p.bankrupt) return;
      this.log(`${p.name} 님이 기권했습니다.`);
      const wasCurrent = this.current() === p;
      this.goBankrupt(p);
      if (wasCurrent && this.phase === "playing") this.nextTurn();
      return;
    }
    if (this.current() !== p) throw new GameError("내 차례가 아닙니다.");
    this.playerAction(p, a);
  }

  playerAction(p, a) {
    const t = a.type;
    if (t === "roll" && (this.step === "roll" || this.step === "island")) {
      this.actRoll(p);
    } else if (t === "buy" && this.step === "buy") {
      const pos = this.pending.pos;
      const sq = BOARD[pos];
      if (p.money < sq.price) throw new GameError("돈이 부족합니다.");
      this.transfer(p, "bank", sq.price, "buy", pos);
      this.props[pos] = { owner: p.id, villas: 0, building: 0, hotel: 0 };
      this.ev("buy", { pid: p.id, pos });
      this.log(`${p.name} 님이 ${josa(sq.name, "을/를")} ${won(sq.price)}에 샀습니다.`);
      this.clearPending();
      if (this.mode === "short" && sq.type === "city" && this.canBuild(pos, p)) {
        this.step = "build"; // 짧은 게임: 산 자리에서 바로 짓는다
        this.pending = { pos };
      } else {
        this.after();
      }
    } else if (t === "build" && this.step === "build") {
      this.actBuild(p, a);
    } else if (t === "skip" && (this.step === "buy" || this.step === "build")) {
      this.clearPending();
      this.after();
    } else if (t === "travel" && this.step === "travel") {
      this.actTravel(p, a.dest);
    } else if (t === "toll" && this.step === "toll") {
      this.actToll(p, a.use === "free" || a.use === "half" ? a.use : null);
    } else {
      throw new GameError("지금은 할 수 없는 행동입니다.");
    }
  }

  // ---------- AI
  /** 지금 차례가 AI이면 한 번 행동한다. 행동했으면 true. */
  aiAct() {
    if (this.phase !== "playing" || !this.players.length) return false;
    const p = this.current();
    if (!p.ai || p.bankrupt) return false;
    if (this.step === "roll" || this.step === "island") {
      this.actRoll(p);
    } else if (this.step === "buy") {
      const sq = BOARD[this.pending.pos];
      this.playerAction(p, { type: p.money - sq.price >= AI_RESERVE ? "buy" : "skip" });
    } else if (this.step === "build") {
      this.playerAction(p, this.aiBuildChoice(p));
    } else if (this.step === "travel") {
      this.actTravel(p, this.aiTravelDest(p));
    } else if (this.step === "toll") {
      this.actToll(p, this.tollChoice(p));
    } else {
      return false;
    }
    return true;
  }

  /** 현금을 넉넉히 남기는 범위에서 짓는다. 일반·짧은 게임에서는 비싼 건물(호텔)부터 되는 만큼. */
  aiBuildChoice(p) {
    const pos = this.pending.pos;
    const c = BOARD[pos].cost;
    let budget = p.money - AI_BUILD_RESERVE;
    const stages = [];
    for (const stage of [...this.buildable(pos)].sort((a, b) => c[b] - c[a])) {
      if (c[stage] <= budget) {
        stages.push(stage);
        budget -= c[stage];
      }
    }
    return stages.length ? { type: "build", stages } : { type: "skip" };
  }

  /** 세계여행: 살 수 있는 가장 비싼 빈 땅 → 건물을 올릴 내 도시 → 출발(월급). */
  aiTravelDest(p) {
    const spare = p.money - AI_RESERVE;
    const best = (list) => list.reduce((a, b) => (BOARD[b].price > BOARD[a].price ? b : a));
    const free = BOARD.map((sq, i) => i).filter((i) => {
      const sq = BOARD[i];
      return (sq.type === "city" || sq.type === "landmark") && !(i in this.props) && sq.price <= spare;
    });
    if (free.length) return best(free);
    const mine = this.ownedEntries(p).map(([i]) => i).filter((i) => BOARD[i].type === "city" && this.canBuild(i, p));
    if (mine.length) return best(mine);
    return 0;
  }

  clearPending() {
    this.step = null;
    this.pending = null;
  }

  // ---------- 진행
  start() {
    if (this.style === "team") {
      // 차례는 두 팀이 번갈아 (사람 팀부터, 사람이 맨 앞)
      const host = this.human();
      const first = [host, ...this.players.filter((q) => q.team === host.team && q !== host)];
      const second = this.players.filter((q) => q.team !== host.team);
      this.players = [first[0], second[0], first[1], second[1]];
    }
    for (const p of this.players) this.initPlayer(p);
    this.phase = "playing";
    this.props = {};
    this.fund = 0;
    this.round = 1;
    this.deck = [];
    this.logs = [];
    this.log(`${MODES[this.mode]} · ${STYLES[this.style]} 시작! 각자 ${won(START_MONEY)}을 받았습니다.`);
    this.turn = 0;
    this.beginTurn();
  }

  beginTurn() {
    const p = this.current();
    this.extraRoll = false;
    this.pending = null;
    if (p.travel) {
      this.step = "travel";
      this.log(`${p.name} 님 차례 — 세계여행! 갈 곳을 보드에서 고르세요.`);
    } else if (p.island > 0) {
      if (p.escape > 0) {
        p.escape -= 1;
        p.island = 0;
        this.step = "roll";
        this.log(`${p.name} 님이 무인도 탈출권을 사용했습니다!`);
        this.announce(p, "무인도 탈출권 사용 · 이번 차례는 정상 이동", "good");
      } else {
        this.step = "island";
        this.log(`${p.name} 님 차례 — 무인도 (더블이 나오면 탈출, 남은 기회 ${p.island}번)`);
      }
    } else {
      this.step = "roll";
    }
  }

  nextTurn() {
    if (this.phase !== "playing") return;
    const n = this.players.length;
    let i = this.turn;
    for (let k = 0; k < n; k++) {
      i = (i + 1) % n;
      if (!this.players[i].bankrupt) break;
    }
    if (i <= this.turn) this.round += 1;
    this.turn = i;
    this.beginTurn();
  }

  /** 칸 처리가 끝난 뒤: 더블이면 한 번 더, 아니면 다음 사람. */
  after() {
    if (this.phase !== "playing") return;
    const p = this.current();
    if (!p.bankrupt && this.extraRoll && p.island === 0 && !p.travel) {
      this.step = "roll";
      this.pending = null;
      this.log(`더블! ${p.name} 님이 한 번 더 굴립니다.`);
    } else {
      this.nextTurn();
    }
  }

  actRoll(p) {
    const d1 = this.randint(1, 6), d2 = this.randint(1, 6);
    this.dice = [d1, d2];
    this.rollSeq += 1;
    this.ev("dice", { pid: p.id, d: [d1, d2] });
    const dbl = d1 === d2;
    this.log(`${p.name} 님이 주사위를 굴렸습니다: ${d1} + ${d2} = ${d1 + d2}${dbl ? " (더블!)" : ""}`);
    this.step = null;
    if (p.island > 0) {
      this.extraRoll = false;
      const attempt = 4 - p.island;
      if (dbl) {
        p.island = 0;
        this.log(`${p.name} 님이 무인도를 탈출했습니다!`);
        this.announce(p, `더블! 무인도 탈출 성공 (${attempt}/3번째 시도)`, "good");
      } else {
        // 실패하면 이번 차례는 무인도에서 그대로 끝. 세 번 모두 실패하면 다음 차례부터 평소처럼 굴려 이동.
        p.island -= 1;
        if (p.island > 0) {
          this.log(`탈출 실패. 남은 기회 ${p.island}번.`);
          this.announce(p, `무인도 탈출 실패 (${attempt}/3) · 다음 차례에 다시 도전`, "bad");
        } else {
          this.log(`${p.name} 님이 무인도에서 3턴을 모두 보냈습니다. 다음 차례부터 자유롭게 이동합니다.`);
          this.announce(p, "탈출 실패 (3/3) · 무인도 생활 끝, 다음 차례부터 이동", "info");
        }
        this.after();
        return;
      }
      this.move(p, d1 + d2);
      if (!this.resolve(p)) this.after();
      return;
    }
    this.extraRoll = dbl; // 더블이면 몇 번이든 한 번 더 굴린다
    this.move(p, d1 + d2);
    if (!this.resolve(p)) this.after();
  }

  /** a.stages의 건물을 짓는다. 긴 게임은 다음 단계 한 채만, 일반·짧은 게임은 남은 건물 중 원하는 만큼. */
  actBuild(p, a) {
    const pos = this.pending.pos;
    const sq = BOARD[pos], pr = this.props[pos];
    const allowed = this.buildable(pos);
    let stages = "stages" in a ? a.stages : allowed.slice(0, 1); // 긴 게임은 고를 것 없이 다음 단계
    if (!Array.isArray(stages) || !stages.length || new Set(stages).size !== stages.length ||
        stages.some((s) => !allowed.includes(s)) || (this.mode === "long" && stages.length > 1)) {
      throw new GameError("그 건물은 지금 지을 수 없습니다.");
    }
    stages = STAGES.filter((s) => stages.includes(s)); // 별장 → 빌딩 → 호텔 순서로 기록
    const cost = stages.reduce((t, s) => t + sq.cost[s], 0);
    if (cost > p.money) throw new GameError("돈이 부족합니다.");
    this.transfer(p, "bank", cost, "build", pos);
    for (const s of stages) pr[STAGE_KEYS[s]] += 1;
    this.ev("build", { pid: p.id, pos, villas: +stages.includes("villa"),
      building: +stages.includes("building"), hotel: +stages.includes("hotel") });
    const names = stages.map((s) => STAGE_NAMES[s]).join(", ");
    this.log(`${p.name} 님이 ${sq.name}에 ${josa(names, "을/를")} 지었습니다. (${won(cost)})`);
    this.clearPending();
    this.after();
  }

  actTravel(p, dest) {
    dest = Number(dest);
    if (!Number.isInteger(dest)) throw new GameError("목적지를 고르세요.");
    if (dest < 0 || dest >= 40 || dest === TRAVEL_POS) throw new GameError("그곳으로는 갈 수 없습니다.");
    p.travel = false;
    this.step = null;
    this.extraRoll = false;
    this.log(`${p.name} 님이 ${josa(BOARD[dest].name, "으로/로")} 여행을 떠납니다.`);
    this.moveTo(p, dest, "fly");
    if (!this.resolve(p)) this.after();
  }

  // ---------- 이동/칸 처리
  paySalary(p) {
    this.transfer("bank", p, SALARY, "salary");
    this.log(`${p.name} 님이 출발지를 지나 월급 ${won(SALARY)}을 받았습니다.`);
  }

  /** 말을 옮기고, 화면에서 한 칸씩 걸어가는(또는 날아가는) 연출 이벤트를 남긴다. */
  stepTo(p, dest, steps, dir = 1, mode = "walk") {
    this.ev("move", { pid: p.id, frm: p.pos, to: dest, steps, dir, mode });
    p.pos = dest;
  }

  move(p, steps) {
    const next = p.pos + steps;
    this.stepTo(p, next % 40, steps);
    if (next >= 40) this.paySalary(p);
  }

  moveTo(p, dest, mode = "walk") {
    const steps = ((dest - p.pos) % 40 + 40) % 40 || 40;
    const passed = dest <= p.pos;
    this.stepTo(p, dest, steps, 1, mode);
    if (passed) this.paySalary(p);
  }

  sendIsland(p) {
    if (p.pos !== ISLAND_POS) this.stepTo(p, ISLAND_POS, 0, 1, "fly");
    this.extraRoll = false;
    if (p.escape > 0) {
      p.escape -= 1;
      this.log(`${p.name} 님이 무인도 탈출권을 사용해 바로 빠져나왔습니다!`);
      this.announce(p, "무인도 탈출권 사용 · 바로 빠져나왔습니다", "good");
      return;
    }
    p.island = 3;
    this.announce(p, "무인도에 갇혔습니다 · 다음 차례부터 3번까지 더블에 도전", "bad");
  }

  toll(pos) {
    const sq = BOARD[pos], pr = this.props[pos];
    if (sq.type === "landmark") {
      const n = Object.entries(this.props).filter(([i, q]) => q.owner === pr.owner && BOARD[i].type === "landmark").length;
      return LANDMARK_TOLL * n;
    }
    const t = sq.toll;
    return t.land + pr.villas * t.villa + pr.building * t.building + pr.hotel * t.hotel;
  }

  /** 지금 지을 수 있는 건물 종류. 긴 게임은 다음 단계 하나, 일반·짧은 게임은 아직 없는 것 모두. */
  buildable(pos) {
    const pr = this.props[pos];
    const left = STAGES.filter((s) => !pr[STAGE_KEYS[s]]);
    return this.mode === "long" ? left.slice(0, 1) : left;
  }

  canBuild(pos, p) {
    const c = BOARD[pos].cost;
    return this.buildable(pos).some((s) => p.money >= c[s]);
  }

  /** 현재 칸의 효과를 처리. 플레이어의 선택을 기다려야 하면 true. */
  resolve(p) {
    const pos = p.pos;
    const sq = BOARD[pos];
    const t = sq.type;
    if (t === "city" || t === "landmark") {
      const pr = this.props[pos];
      if (!pr) {
        if (p.money >= sq.price) {
          this.step = "buy";
          this.pending = { pos };
          return true;
        }
        this.log(`${josa(sq.name, "을/를")} 살 돈이 부족합니다.`);
        return false;
      }
      if (pr.owner === p.id) {
        if (t === "city" && this.canBuild(pos, p)) {
          this.step = "build";
          this.pending = { pos };
          return true;
        }
        return false;
      }
      const owner = this.byId(pr.owner);
      if (this.teammates(p, owner)) {
        this.log(`${josa(sq.name, "은/는")} 팀원 ${owner.name} 님의 땅이라 통행료가 없습니다.`);
        return false;
      }
      const fee = this.toll(pos);
      if (fee > 0 && (p.free || p.discount)) {
        // 프리패스·반값 쿠폰은 보관했다가 쓸지 말지 고른다
        this.step = "toll";
        this.pending = { pos, fee };
        return true;
      }
      this.payToll(p, pos, fee);
      return false;
    }
    if (t === "chance") return this.draw(p);
    if (t === "island") {
      this.log(`${p.name} 님이 무인도에 갇혔습니다!`);
      this.sendIsland(p);
    } else if (t === "fund_pay") {
      this.log(`${p.name} 님이 여행기금에 ${won(FUND_PAY)}을 기부합니다.`);
      this.pay(p, FUND_PAY, "fund");
    } else if (t === "fund_get") {
      const amt = this.fund;
      if (amt) this.transfer("fund", p, amt, "fund");
      this.log(`${p.name} 님이 여행기금 ${won(amt)}을 모두 받았습니다!`);
    } else if (t === "travel") {
      p.travel = true;
      this.extraRoll = false;
      this.log(`${p.name} 님이 세계여행 칸에 도착! 다음 차례에 원하는 곳으로 갑니다.`);
    }
    return false;
  }

  /** 통행료를 낸다. use: null(그대로), "free"(프리패스로 면제), "half"(반값 쿠폰). */
  payToll(p, pos, fee, use = null) {
    const sq = BOARD[pos], owner = this.byId(this.props[pos].owner);
    if (use === "free") {
      p.free -= 1;
      this.log(`${p.name} 님이 프리패스로 ${sq.name} 통행료 ${won(fee)}을 면제받았습니다!`);
      this.announce(p, `프리패스 사용 · 통행료 ${won(fee)} 면제`, "good");
      return;
    }
    if (use === "half") {
      p.discount -= 1;
      fee = Math.floor(fee / 2);
      this.log(`${p.name} 님이 통행료 반값 쿠폰을 사용했습니다.`);
    }
    this.log(`${p.name} 님이 ${owner.name} 님에게 ${sq.name} 통행료 ${won(fee)}을 냅니다.`);
    this.pay(p, fee, owner, "toll", pos);
  }

  actToll(p, use) {
    if (use === "free" && !p.free) throw new GameError("프리패스가 없습니다.");
    if (use === "half" && !p.discount) throw new GameError("반값 쿠폰이 없습니다.");
    const { pos, fee } = this.pending;
    this.clearPending();
    this.payToll(p, pos, fee, use);
    this.after();
  }

  /** AI의 쿠폰 사용 판단: 현금을 크게 깎거나 매각을 부를 통행료에만 쓴다. */
  tollChoice(p) {
    const fee = this.pending.fee;
    const big = fee > p.money || fee >= Math.max(300_000, p.money * 0.3);
    if (!big) return null;
    if (p.free && (fee >= 300_000 || !p.discount || Math.floor(fee / 2) > p.money)) return "free";
    return p.discount ? "half" : "free";
  }

  draw(p) {
    if (!this.deck.length) this.deck = this.shuffle([...CARDS.keys()]);
    const [text, kind, v] = CARDS[this.deck.pop()];
    this.lastCard = { text, seq: this.rollSeq, player: p.id };
    this.ev("card", { pid: p.id, text });
    this.log(`${p.name} 님의 행운카드: ${text}`);
    if (kind === "gain") {
      this.transfer("bank", p, v, "card");
    } else if (kind === "fine") {
      this.pay(p, v, "fund");
    } else if (kind === "bldgtax") {
      const amt = r1000(this.buildingValue(p) * v);
      if (amt) {
        this.log(`납부액 ${won(amt)}`);
        this.pay(p, amt, "bank");
      }
    } else if (kind === "landtax") {
      const amt = r1000(this.landValue(p) * v);
      if (amt) {
        this.log(`납부액 ${won(amt)}`);
        this.pay(p, amt, "fund");
      }
    } else if (kind === "audit") {
      const top = this.alive().reduce((a, b) => (this.assets(b) > this.assets(a) ? b : a));
      const amt = r1000((this.landValue(top) + this.buildingValue(top)) * v);
      if (amt) {
        this.log(`세무조사 대상: 총자산 1위 ${top.name} 님 · 추징금 ${won(amt)}`);
        this.announce(top, `세무조사 · 추징금 ${won(amt)}`, "bad");
        this.pay(top, amt, "fund");
      }
    } else if (kind === "goto") {
      this.moveTo(p, v);
      return this.resolve(p);
    } else if (kind === "island") {
      this.sendIsland(p);
    } else if (kind === "back") {
      this.stepTo(p, (p.pos - v + 40) % 40, v, -1);
      return this.resolve(p);
    } else if (kind === "landmark") {
      const pos = p.pos;
      for (let k = 1; k <= 40; k++) {
        if (BOARD[(pos + k) % 40].type === "landmark") {
          this.moveTo(p, (pos + k) % 40);
          break;
        }
      }
      return this.resolve(p);
    } else if (kind === "escape") {
      p.escape += 1;
    } else if (kind === "discount") {
      p.discount += 1;
    } else if (kind === "free") {
      p.free += 1;
    } else if (kind === "birthday") {
      for (const o of this.alive()) if (o !== p) this.pay(o, v, p);
    } else if (kind === "treat") {
      for (const o of this.alive()) if (o !== p && !p.bankrupt) this.pay(p, v, o);
    }
    return false;
  }

  // ---------- 돈
  /** 돈을 옮긴다. frm/to는 플레이어, "bank"(은행), "fund"(여행기금) 중 하나. */
  transfer(frm, to, amount, reason, pos = null) {
    if (amount <= 0) return;
    for (const [side, sign] of [[frm, -1], [to, 1]]) {
      if (side === "fund") this.fund += sign * amount;
      else if (typeof side === "object") side.money += sign * amount;
    }
    const tag = (x) => (typeof x === "object" ? x.id : x);
    this.ev("money", { frm: tag(frm), to: tag(to), amount, reason, pos });
  }

  pay(p, amount, to, reason = "pay", pos = null) {
    to = to || "bank";
    if (p.money < amount) this.liquidate(p, amount);
    if (p.money >= amount) {
      this.transfer(p, to, amount, reason, pos);
      return true;
    }
    this.transfer(p, to, p.money, reason, pos);
    this.goBankrupt(p);
    return false;
  }

  liquidate(p, need) {
    const units = [];
    for (const [pos, pr] of this.ownedEntries(p)) {
      const sq = BOARD[pos];
      if (sq.type === "city") {
        const c = sq.cost;
        for (let k = 0; k < pr.hotel; k++) units.push([0, Math.floor(c.hotel / 2), pos, "hotel"]);
        for (let k = 0; k < pr.building; k++) units.push([0, Math.floor(c.building / 2), pos, "building"]);
        for (let k = 0; k < pr.villas; k++) units.push([0, Math.floor(c.villa / 2), pos, "villas"]);
      }
      units.push([1, Math.floor(sq.price / 2), pos, "land"]);
    }
    // 건물 먼저, 그다음 땅. 같은 종류 안에서는 싼 것부터 판다.
    units.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0));
    const label = { hotel: "호텔", building: "빌딩", villas: "별장", land: "땅" };
    for (const [, value, pos, kind] of units) {
      if (p.money >= need) break;
      if (kind === "land") delete this.props[pos];
      else this.props[pos][kind] -= 1;
      this.ev("sell", { pid: p.id, pos, kind });
      this.transfer("bank", p, value, "sell", pos);
      this.log(`${p.name} 님이 돈이 모자라 ${BOARD[pos].name} ${josa(label[kind], "을/를")} ${won(value)}에 팔았습니다.`);
    }
  }

  goBankrupt(p) {
    if (p.bankrupt) return;
    p.bankrupt = true;
    this.bankruptCount += 1;
    p.bankruptOrder = this.bankruptCount;
    p.money = 0;
    p.island = 0;
    p.travel = false;
    const lost = this.ownedEntries(p).map(([pos]) => pos);
    for (const pos of lost) delete this.props[pos];
    this.ev("bankrupt", { pid: p.id, lost });
    this.log(`${p.name} 님이 파산했습니다!`);
    if (this.current() === p) {
      this.extraRoll = false;
      this.pending = null;
    }
    // 개인전에서 내가 파산하면 더 할 수 있는 일이 없으므로 바로 끝낸다.
    // 팀전은 AI 팀원이 남아 있으면 계속 지켜본다.
    if (this.sidesAlive() <= 1 || (!p.ai && this.style !== "team")) this.finish();
  }

  finish() {
    this.phase = "ended";
    this.step = null;
    this.pending = null;
    const ranked = [...this.players].sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return a.bankrupt ? b.bankruptOrder - a.bankruptOrder : this.assets(b) - this.assets(a);
    });
    this.ranking = ranked.map((q) => ({ id: q.id, name: q.name, assets: this.assets(q), bankrupt: q.bankrupt }));
    if (this.style !== "team") {
      this.log(`게임 종료! 우승: ${ranked[0].name} 님`);
      return;
    }
    // 팀전: 살아남은 팀이 먼저, 그다음 팀원 총자산 합계 순 (파산한 팀원은 0)
    const teams = TEAMS.map((t) => {
      const members = this.players.filter((q) => q.team === t);
      return {
        team: t, name: `${t}팀`, alive: members.some((q) => !q.bankrupt),
        assets: members.filter((q) => !q.bankrupt).reduce((s, q) => s + this.assets(q), 0),
        members: [...members].sort((a, b) => (a.bankrupt - b.bankrupt) || this.assets(b) - this.assets(a)).map((q) => q.id),
      };
    });
    teams.sort((a, b) => (b.alive - a.alive) || b.assets - a.assets);
    this.teamRanking = teams;
    const names = teams[0].members.map((i) => this.byId(i).name).join(", ");
    this.log(`게임 종료! 우승: ${teams[0].name} (${names})`);
  }

  // ---------- 화면에 넘기는 상태
  publicState() {
    const players = this.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, money: p.money, pos: p.pos, island: p.island, escape: p.escape,
      discount: p.discount, free: p.free, travel: p.travel, bankrupt: p.bankrupt, team: p.team, ai: p.ai,
      assets: this.assets(p),
    }));
    const cur = this.phase === "playing" && this.players.length ? this.players[this.turn].id : null;
    return structuredClone({
      phase: this.phase, players, meId: this.human()?.id ?? null,
      props: this.props, turn: cur, step: this.step, pending: this.pending,
      dice: this.dice, rollSeq: this.rollSeq, log: this.logs,
      fund: this.fund, lastCard: this.lastCard, notice: this.notice, round: this.round,
      events: this.events, ranking: this.ranking, board: BOARD, mode: this.mode,
      style: this.style, teamRanking: this.teamRanking,
      rules: { salary: SALARY, startMoney: START_MONEY, landmarkToll: LANDMARK_TOLL },
    });
  }
}

function cleanName(name) {
  return String(name || "").trim().slice(0, 12) || DEFAULT_NAME;
}
