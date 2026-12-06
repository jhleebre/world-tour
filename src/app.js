import { Game, GameError, DEFAULT_NAME } from "./engine.js";
import { sound } from "./audio/sound.js";
import { music } from "./audio/music.js";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const won = (n) => n.toLocaleString("ko-KR") + "원";
const man = (n) => (n / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "만";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SAVE_KEY = "world-tour:v1";
const AI_THINK = 900; // 화면 연출이 끝난 뒤 AI가 생각하는 시간(ms)
let G = null;      // 규칙 엔진 (이 브라우저 안에서 돈다)
let myId = null;
let S = null;      // 화면에 보이는 상태 (연출을 재생하며 조금씩 바뀜)
let LIVE = null;   // 엔진의 최신 상태
let aiTimer = null;
let lastShownTurn = null; // 내 차례 알림음을 한 번만 내기 위해
let boardBuilt = false;
let lastEid = null;
let playing = false;
const queue = [];
let hoverCell = null;
let pinnedCell = null;
const shownPos = {};

// ---------------------------------------------------------------- 아이콘
const svg = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const ICON = {
  start: svg('<path d="M20 12H5M10 6l-6 6 6 6"/>'),
  island: svg('<path d="M12 21c0-4 .5-7 0-10M12 11c-2-3-6-3.5-8-1.5M12 11c2-3 6-3.5 8-1.5M12 11c-1.5-3-4.5-4.5-7-4M12 11c1.5-3 4.5-4.5 7-4M4 21h16"/>'),
  fund_get: svg('<ellipse cx="12" cy="6.5" rx="7" ry="2.8"/><path d="M5 6.5v5c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-5M5 11.5v5c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-5"/>'),
  travel: svg('<path d="M10.5 13.5 3 11l1.5-1.5 8 .5 4-4c1-1 2.8-1.6 3.5-.9s.1 2.5-.9 3.5l-4 4 .5 8L14 22l-2.5-7.5M7 17l-2 2"/>'),
  chance: svg('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M10 9.5a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2V13M12 16.5h.01"/>'),
  landmark: svg('<path d="M3 9.5 12 4l9 5.5M5 9.5h14M6.5 9.5V18M10 9.5V18M14 9.5V18M17.5 9.5V18M4 18h16M3 21h18"/>'),
  fund_pay: svg('<path d="M12 20s-7-4.3-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.7 12 20 12 20z"/>'),
};

// ---------------------------------------------------------------- 엔진 연결
function act(type, extra = {}) {
  try { G.handle(myId, { type, ...extra }); }
  catch (e) {
    if (e instanceof GameError) return toast(e.message);
    throw e;
  }
  commit();
}
// 엔진이 바뀐 뒤: 저장하고, 화면에 새 상태(와 연출 이벤트)를 넘긴다
function commit() {
  save();
  onState(G.publicState());
}
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch { /* 저장 공간이 없어도 게임은 계속 */ }
}
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const g = Game.fromJSON(JSON.parse(raw));
      if (g.human().name === "나") g.human().name = DEFAULT_NAME; // 예전 기본 이름
      return g;
    }
  } catch (e) { console.warn("저장된 게임을 불러오지 못했습니다.", e); }
  const g = new Game();
  g.join(DEFAULT_NAME);
  g.addAi(); g.addAi();
  return g;
}
// 연출이 다 끝난 뒤 AI 차례이면 잠깐 생각하고 한 번 행동한다 (행동하면 다시 연출 → 다시 여기)
function scheduleAI() {
  clearTimeout(aiTimer);
  if (!G || G.phase !== "playing" || playing) return;
  const cur = G.current();
  if (!cur.ai || cur.bankrupt) return;
  aiTimer = setTimeout(() => {
    if (playing) return;
    try { G.aiAct(); } catch (e) { console.error(e); }
    commit();
  }, AI_THINK);
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 2600);
}

// ---------------------------------------------------------------- 헬퍼
const player = (id) => S && S.players.find((p) => p.id === id);
const me = () => player(myId);
const isMyTurn = () => S && S.phase === "playing" && S.turn === myId;
const isProperty = (sq) => sq.type === "city" || sq.type === "landmark";

function gridPos(i) {
  if (i === 0) return [11, 11];
  if (i < 10) return [11, 11 - i];
  if (i === 10) return [11, 1];
  if (i < 20) return [11 - (i - 10), 1];
  if (i === 20) return [1, 1];
  if (i < 30) return [1, 1 + (i - 20)];
  if (i === 30) return [1, 11];
  return [1 + (i - 30), 11];
}
const sideOf = (i) => (i < 10 ? "b" : i < 20 ? "l" : i < 30 ? "t" : "r");

const STAGES = ["villa", "building", "hotel"];
const STAGE_NAME = { villa: "별장", building: "빌딩", hotel: "호텔" };
const STAGE_KEY = { villa: "villas", building: "building", hotel: "hotel" };
const nextStage = (pr) => STAGES.find((k) => !pr[STAGE_KEY[k]]);
const MODE_NAME = { long: "긴 게임", normal: "일반 게임", short: "짧은 게임" };
const STYLE_NAME = { solo: "개인전", team: "팀전" };
const STYLE_DESC = {
  solo: "각자 플레이합니다. 마지막 한 명이 남으면 승리.",
  team: "나와 AI 팀원 vs AI 두 명. 팀원 땅은 통행료가 없고, 상대 팀이 모두 파산하면 승리.",
};
const teamTag = (p) => (S.style === "team" && p.team ? `<span class="tag team team-${p.team}">${p.team}팀</span>` : "");
const MODE_DESC = {
  long: "다시 올 때마다 한 채씩, 별장 → 빌딩 → 호텔. 천천히 갈립니다.",
  normal: "처음엔 땅만 사고, 다시 오면 원하는 만큼 한꺼번에 짓습니다.",
  short: "산 자리에서 바로 원하는 만큼 짓습니다. 빠르고 운이 큽니다.",
};
let buildSel = { key: null, on: {} };
let travelPick = null; // 세계여행: 보드에서 고른 목적지 (가운데 '떠나기' 버튼으로 확정)
let menuAsk = null;    // 메뉴에서 확인을 기다리는 항목 (end · resign · lobby)
// 건물 그림: 별장(작은 집) · 빌딩(창이 촘촘한 탑) · 호텔(별이 달린 금빛 건물).
// 색은 CSS 변수(--bd-body, --bd-win, --bd-dark, --bd-accent)로 정한다. 주인 색 띠 위에서는 흰 건물이 된다.
const BUILDING_ART = { v: ["bd-villa", "18 24"], b: ["bd-building", "14 24"], h: ["bd-hotel", "22 24"] };
document.body.insertAdjacentHTML("beforeend", `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <defs><linearGradient id="bd-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" style="stop-color:var(--gold-hi)"/><stop offset="1" style="stop-color:var(--gold-lo)"/></linearGradient></defs>
  <symbol id="bd-villa" viewBox="0 0 18 24"><rect x="11.6" y="8.2" width="2.6" height="5" style="fill:var(--bd-dark)"/><rect x="3" y="14" width="12" height="10" style="fill:var(--bd-body)"/><path d="M.8 15.6 9 8.2l8.2 7.4z" style="fill:var(--bd-dark)"/><rect x="7.4" y="18.2" width="3.2" height="5.8" rx=".7" style="fill:var(--bd-dark)"/><rect x="4.3" y="16.6" width="2" height="2" style="fill:var(--bd-win)"/><rect x="11.7" y="16.6" width="2" height="2" style="fill:var(--bd-win)"/></symbol>
  <symbol id="bd-building" viewBox="0 0 14 24"><path d="M7 .4v3.2" stroke-width="1" style="stroke:var(--bd-dark)"/><rect x="2" y="4" width="10" height="20" style="fill:var(--bd-body)"/><rect x="1.2" y="3.2" width="11.6" height="2.1" rx=".5" style="fill:var(--bd-dark)"/><rect x="3.8" y="6.8" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="8.2" y="6.8" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="3.8" y="9.7" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="8.2" y="9.7" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="3.8" y="12.6" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="8.2" y="12.6" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="3.8" y="15.5" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="8.2" y="15.5" width="2" height="1.8" style="fill:var(--bd-win)"/><rect x="5.3" y="19.2" width="3.4" height="4.8" rx=".5" style="fill:var(--bd-dark)"/></symbol>
  <symbol id="bd-hotel" viewBox="0 0 22 24"><polygon points="11.00,0.10 11.65,1.81 13.47,1.90 12.05,3.04 12.53,4.80 11.00,3.80 9.47,4.80 9.95,3.04 8.53,1.90 10.35,1.81" fill="#ffe7a6" style="stroke:var(--bd-dark)" stroke-width=".5"/><rect x="2.5" y="6.6" width="17" height="17.4" fill="url(#bd-gold)"/><rect x="1.4" y="5.6" width="19.2" height="2.3" rx=".5" style="fill:var(--bd-accent)"/><rect x="4.6" y="9.6" width="2.2" height="2" style="fill:var(--bd-dark)" opacity=".7"/><rect x="9.9" y="9.6" width="2.2" height="2" style="fill:var(--bd-dark)" opacity=".7"/><rect x="15.2" y="9.6" width="2.2" height="2" style="fill:var(--bd-dark)" opacity=".7"/><rect x="4.6" y="12.8" width="2.2" height="2" style="fill:var(--bd-dark)" opacity=".7"/><rect x="9.9" y="12.8" width="2.2" height="2" style="fill:var(--bd-dark)" opacity=".7"/><rect x="15.2" y="12.8" width="2.2" height="2" style="fill:var(--bd-dark)" opacity=".7"/><path d="M5.6 16.4h10.8l1.2 2H4.4z" style="fill:var(--bd-accent)"/><rect x="8.8" y="18.4" width="4.4" height="5.6" rx=".6" style="fill:var(--bd-dark)"/></symbol></svg>`);
const bd = (k) => `<svg class="${k}" viewBox="0 0 ${BUILDING_ART[k][1]}"><use href="#${BUILDING_ART[k][0]}"/></svg>`;
function markers(pr) {
  if (!pr) return "";
  return '<span class="mk">' + (pr.villas ? bd("v") : "") + (pr.building ? bd("b") : "") + (pr.hotel ? bd("h") : "") + "</span>";
}
function currentToll(i) {
  const sq = S.board[i], pr = S.props[i];
  if (!pr) return 0;
  if (sq.type === "landmark") {
    const n = Object.entries(S.props).filter(([k, v]) => v.owner === pr.owner && S.board[k].type === "landmark").length;
    return n * S.rules.landmarkToll;
  }
  const t = sq.toll;
  return t.land + pr.villas * t.villa + pr.building * t.building + pr.hotel * t.hotel;
}
// 땅 칸의 금액 한 줄: 주인이 없으면 구입가, 있으면 지금 멈췄을 때 낼 통행료. 같은 자리, 같은 크기.
function priceOrToll(i) {
  return S.props[i] ? `<div class="pr toll">통행 ${man(currentToll(i))}</div>` : `<div class="pr">${man(S.board[i].price)}</div>`;
}
function holdings(p) {
  let land = 0, bldg = 0;
  const items = [];
  for (const [k, pr] of Object.entries(S.props)) {
    if (pr.owner !== p.id) continue;
    const i = +k, sq = S.board[i];
    land += sq.price;
    if (sq.type === "city") bldg += pr.villas * sq.cost.villa + pr.building * sq.cost.building + pr.hotel * sq.cost.hotel;
    items.push(i);
  }
  items.sort((a, b) => a - b);
  return { cash: p.money, land, bldg, items };
}
function setHTML(el, html, bind) {
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
  if (bind) bind(el);
}

// ---------------------------------------------------------------- 보드
function buildBoard() {
  const board = $("board");
  S.board.forEach((sq, i) => {
    const el = document.createElement("div");
    const [r, c] = gridPos(i);
    el.style.gridRow = r; el.style.gridColumn = c;
    el.id = "cell" + i;
    el.onclick = () => onCellClick(i);
    el.onmouseenter = () => { hoverCell = i; renderInfo(); };
    el.onmouseleave = () => { hoverCell = null; renderInfo(); };
    board.appendChild(el);
  });
  window.addEventListener("resize", layoutTokens);
  boardBuilt = true;
}

function renderCell(i) {
  const sq = S.board[i], el = $("cell" + i), pr = S.props[i];
  const owner = pr && player(pr.owner);
  const corner = i % 10 === 0;
  let cls = "cell " + (corner ? "corner" : "side-" + sideOf(i) + " " + sq.type);
  let html;
  if (sq.type === "city") {
    // 띠는 주인이 없으면 무채색, 주인이 생기면 주인 색. 건물은 띠 위에 올려 본문 높이가 늘 같도록 한다
    html = `<div class="band">${markers(pr)}</div><div class="body">${flagSvg(sq.name)}<div class="nm">${esc(sq.name)}</div>` +
      priceOrToll(i) + "</div>";
  } else if (corner) {
    html = `<div class="body"><div class="ic">${ICON[sq.type]}</div><div class="nm">${esc(sq.name)}</div></div>`;
  } else {
    // 도시 칸과 같은 세 줄(그림·이름·금액)로 맞춘다. 금액이 없는 칸은 빈 줄로 자리만 차지한다.
    const sub = sq.type === "landmark" ? priceOrToll(i) : `<div class="pr">${sq.type === "fund_pay" ? man(sq.amount) : "&nbsp;"}</div>`;
    html = (sq.type === "landmark" ? '<div class="band"></div>' : "") +
      `<div class="body"><div class="ic">${ICON[sq.type]}</div><div class="nm">${esc(sq.name)}</div>` + sub + "</div>";
  }
  if (owner) cls += " owned";
  if (!playing && isMyTurn() && S.step === "travel" && i !== 30) cls += " selectable";
  if (pinnedCell === i) cls += " pinned";
  if (travelPick === i) cls += " picked";
  el.className = cls;
  el.style.setProperty("--g", sq.color || "transparent");
  el.style.setProperty("--oc", owner ? owner.color : "transparent");
  setHTML(el, html);
}

// 받침이 없거나 ㄹ 받침이면 '로', 그 밖의 받침이면 '으로'
function takesRo(word) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  if (c < 0 || c > 11171) return true;
  const b = c % 28;
  return b === 0 || b === 8;
}
function pickTravel(i) {
  travelPick = i;
  pinnedCell = i !== null && isProperty(S.board[i]) ? i : null; // 고른 도시의 가격표를 보여 준다
  for (let k = 0; k < 40; k++) renderCell(k);
  renderCenter();
  renderInfo();
}
function onCellClick(i) {
  if (!playing && isMyTurn() && S.step === "travel") {
    if (i === 30) return toast("세계여행 칸으로는 갈 수 없습니다.");
    pickTravel(i);
    return;
  }
  pinnedCell = pinnedCell === i || !isProperty(S.board[i]) ? null : i;
  for (let k = 0; k < 40; k++) renderCell(k);
  renderInfo();
}

// ---------------------------------------------------------------- 말 이동
function layoutTokens() {
  if (!S || !boardBuilt) return;
  const layer = $("tokens");
  const alive = S.players.filter((p) => !p.bankrupt);
  for (const el of [...layer.children]) if (!alive.some((p) => p.id === el.dataset.id)) el.remove();
  const groups = {};
  alive.forEach((p) => (groups[shownPos[p.id]] ||= []).push(p));
  for (const [pos, ps] of Object.entries(groups)) {
    const cell = $("cell" + pos);
    const w = cell.offsetWidth, h = cell.offsetHeight;
    const n = ps.length, i = +pos;
    // 말은 칸 이름을 가리지 않도록 바깥쪽 가장자리에 줄지어 놓는다
    const side = i % 10 === 0 ? "c" : sideOf(i);
    const vertical = side === "l" || side === "r";
    const per = n <= 3 ? n : Math.ceil(n / 2);
    const cols = vertical ? Math.ceil(n / per) : per, rows = vertical ? per : Math.ceil(n / per);
    const t = Math.min(Math.min(w, h) * 0.27, (w * 0.86) / (cols + (cols - 1) * 0.2), (h * 0.86) / (rows + (rows - 1) * 0.2));
    const gap = t * 0.2;
    const gw = cols * t + (cols - 1) * gap, gh = rows * t + (rows - 1) * gap;
    const pad = t * 0.25;
    const ox = side === "l" ? pad : side === "r" ? w - gw - pad : (w - gw) / 2;
    const oy = side === "b" ? h - gh - pad : side === "t" ? pad : side === "c" ? h - gh - pad * 2 : (h - gh) / 2;
    ps.forEach((p, k) => {
      let el = layer.querySelector(`[data-id="${p.id}"]`);
      if (!el) {
        el = document.createElement("div");
        el.className = "pawn";
        el.dataset.id = p.id;
        el.innerHTML = '<div class="pi"></div>';
        layer.appendChild(el);
      }
      const x = cell.offsetLeft + ox + (k % cols) * (t + gap);
      const y = cell.offsetTop + oy + Math.floor(k / cols) * (t + gap);
      el.style.setProperty("--c", p.color);
      el.style.setProperty("--t", t + "px");
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.title = p.name;
      el.classList.toggle("active", p.id === S.turn && S.phase === "playing");
    });
  }
}

// ---------------------------------------------------------------- 연출 타임라인
// 서버가 보낸 이벤트(주사위·이동·돈·구입·건설·매각…)를 한 번에 하나씩 순서대로 재생한다.
// 재생하는 동안에는 S(화면에 보이는 상태)를 이벤트대로 조금씩 바꾸고, 다 끝나면 최신 상태 LIVE로 맞춘다.
const clone = (o) => JSON.parse(JSON.stringify(o));
const REASON = { toll: "통행료", buy: "구입", build: "건설", salary: "월급", fund: "여행기금", sell: "매각", card: "보너스" };

function onState(data) {
  LIVE = data;
  myId = data.meId;
  const evs = data.events || [];
  const maxId = evs.length ? evs[evs.length - 1].id : 0;
  if (lastEid === null || maxId < lastEid) lastEid = maxId; // 첫 접속 또는 서버 재시작: 지난 일은 재생하지 않음
  const fresh = evs.filter((e) => e.id > lastEid);
  lastEid = Math.max(lastEid, maxId);
  const canAnimate = S && boardBuilt && S.phase === "playing" && data.phase !== "lobby";
  if (canAnimate) queue.push(...fresh);
  if (playing) return;
  if (queue.length) runQueue();
  else sync();
}

function sync() {
  S = clone(LIVE);
  if (!(S.phase === "playing" && S.turn === myId && S.step === "travel")) travelPick = null;
  for (const p of S.players) shownPos[p.id] = p.pos;
  render();
  if (S.phase === "playing" && S.turn === myId && lastShownTurn !== myId && lastShownTurn !== null) sound.myTurn();
  lastShownTurn = S.phase === "playing" ? S.turn : null;
  syncMusic();
  scheduleAI();
}
function syncMusic() {
  if (S && S.phase === "playing" && !document.hidden) music.start();
  else music.stop();
}

async function runQueue() {
  playing = true;
  renderCenter();
  for (let i = 0; i < 40; i++) renderCell(i);
  while (queue.length) {
    const e = queue.shift();
    // 창이 가려져 있었거나 밀린 이벤트가 많으면 연출 없이 빠르게 반영
    const sp = document.hidden || queue.length > 30 ? 0 : 1;
    try { await playEvent(e, sp); } catch (err) { console.error(err); }
  }
  playing = false;
  sync();
}

function playEvent(e, sp) {
  const wait = (ms) => (sp ? sleep(ms) : Promise.resolve());
  switch (e.t) {
    case "dice":
      S.dice = e.d;
      if (S.turn !== e.pid) { S.turn = e.pid; renderCenter(); renderSide(); layoutTokens(); }
      renderDice(sp > 0);
      if (sp) sound.dice();
      return wait(650);
    case "move":
      return animateMove(e, sp);
    case "money":
      return animateMoney(e, sp);
    case "buy": {
      S.props[e.pos] = { owner: e.pid, villas: 0, building: 0, hotel: 0 };
      renderCell(e.pos);
      renderSide();
      if (sp) { cellFx(e.pos, "buy", "구입 완료", "pos"); sound.buy(); }
      return wait(900);
    }
    case "build": {
      const pr = S.props[e.pos];
      if (pr) { pr.villas += e.villas; pr.building += e.building; pr.hotel += e.hotel; }
      renderCell(e.pos);
      renderSide();
      if (sp) {
        popMarkers(e.pos, e);
        sound.build();
        const names = [e.villas && "별장", e.building && "빌딩", e.hotel && "호텔"].filter(Boolean).join(" · ");
        cellFx(e.pos, "build", names + " 완공", "pos");
      }
      return wait(950);
    }
    case "sell": {
      const pr = S.props[e.pos];
      const label = { hotel: "호텔", building: "빌딩", villas: "별장", land: "땅" }[e.kind];
      if (sp) { cellFx(e.pos, "sell", label + " 매각", "neg"); sound.sell(); }
      if (pr) { if (e.kind === "land") delete S.props[e.pos]; else pr[e.kind] -= 1; }
      renderCell(e.pos);
      renderSide();
      return wait(750);
    }
    case "bankrupt": {
      const p = player(e.pid);
      if (sp) e.lost.forEach((i) => cellFx(i, "sell", "", "neg"));
      if (sp && p) floatAt(cardPoint(e.pid), `${p.name} 파산`, "neg");
      if (sp) sound.bankrupt();
      if (p) { p.bankrupt = true; p.money = 0; }
      e.lost.forEach((i) => delete S.props[i]);
      for (let i = 0; i < 40; i++) renderCell(i);
      renderSide();
      layoutTokens();
      return wait(1300);
    }
    case "card":
      if (sp) { showCard(e); sound.card(); }
      return wait(2300);
    case "notice":
      if (sp) { showNotice(e); sound.notice(e.kind); }
      return wait(1100);
  }
  return Promise.resolve();
}

// ---------- 말 이동: 한 칸씩 통통 걸어가거나, 무인도·세계여행은 날아서
const pawnEl = (id) => $("tokens").querySelector(`[data-id="${id}"]`);

async function animateMove(e, sp) {
  const p = player(e.pid);
  const finish = () => { shownPos[e.pid] = e.to; if (p) p.pos = e.to; layoutTokens(); };
  if (!sp || !p) return finish();
  shownPos[e.pid] = e.frm;
  layoutTokens();
  const el = pawnEl(e.pid);
  if (e.mode === "fly" || e.steps === 0) {
    if (el) el.classList.add("fly");
    sound.fly();
    finish();
    await sleep(1050);
    if (el) el.classList.remove("fly");
    return;
  }
  const dt = Math.max(80, Math.min(170, 1800 / e.steps));
  if (el) { el.style.setProperty("--dt", dt * 0.85 + "ms"); el.classList.add("walking"); }
  for (let k = 0; k < e.steps; k++) {
    shownPos[e.pid] = (shownPos[e.pid] + e.dir + 40) % 40;
    layoutTokens();
    sound.step(k);
    if (el) el.firstChild.animate(
      [{ transform: "translateY(0) scale(1)" }, { transform: "translateY(-55%) scale(1.1)" }, { transform: "translateY(0) scale(1)" }],
      { duration: dt * 0.95, easing: "ease-out" });
    await sleep(dt);
  }
  if (el) el.classList.remove("walking");
  finish();
  await sleep(200);
}

// ---------- 돈 이동: 동전이 실제로 날아가고, 금액이 떠오르고, 잔액이 굴러감
const centerOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
function cardPoint(id) {
  const c = document.querySelector(`.pc[data-id="${id}"] .cash`);
  return centerOf(c || $("dice"));
}
function sidePoint(side) {
  if (side === "bank") return centerOf($("dice"));
  if (side === "fund") return centerOf($("fund"));
  const pw = pawnEl(side);
  return pw ? centerOf(pw) : cardPoint(side);
}

async function animateMoney(e, sp) {
  const isPlayer = (x) => x !== "bank" && x !== "fund";
  const before = {};
  for (const x of [e.frm, e.to]) if (isPlayer(x) && player(x)) before[x] = player(x).money;
  const apply = () => {
    for (const [x, sign] of [[e.frm, -1], [e.to, 1]]) {
      if (x === "fund") S.fund += sign * e.amount;
      else if (isPlayer(x) && player(x)) player(x).money += sign * e.amount;
    }
  };
  if (!sp) { apply(); renderSide(); return; }

  let from = sidePoint(e.frm), to = sidePoint(e.to);
  if (e.pos != null && (e.reason === "buy" || e.reason === "build")) to = centerOf($("cell" + e.pos));
  if (e.pos != null && e.reason === "sell") from = centerOf($("cell" + e.pos));
  if (e.reason === "toll" && e.pos != null) { cellFx(e.pos, "toll", "", ""); sound.toll(); }
  const label = REASON[e.reason] ? REASON[e.reason] + " " : "";

  if (isPlayer(e.frm)) floatAt(from, `${label}−${won(e.amount)}`, "neg");
  const n = Math.max(3, Math.min(10, Math.round(Math.log10(e.amount / 10000) * 3) + 3));
  sound.coins(n, 0.66, 0.065); // 동전이 도착하는 때에 맞춰 짤랑
  if (e.to === myId && (e.reason === "salary" || e.reason === "fund" || e.reason === "card")) sound.income();
  await sleep(flyCoins(from, to, n));
  if (isPlayer(e.to)) floatAt(to, `${isPlayer(e.frm) ? "" : label}+${won(e.amount)}`, "pos");

  apply();
  renderSide();
  for (const x of Object.keys(before)) tweenCash(x, before[x], player(x).money);
  if (e.frm === "fund" || e.to === "fund") pulse($("fund"), "pulse");
  await sleep(500);
}

function flyCoins(from, to, n) {
  const fx = $("fx");
  const dx = to.x - from.x, dy = to.y - from.y;
  const lift = -Math.min(140, 40 + Math.hypot(dx, dy) * 0.25);
  const dur = 720, gap = 65;
  for (let i = 0; i < n; i++) {
    const c = document.createElement("div");
    c.className = "coin";
    fx.appendChild(c);
    const j = (Math.random() - 0.5) * 22;
    c.animate([
      { transform: `translate(${from.x}px, ${from.y}px) scale(.4)`, opacity: 0 },
      { offset: 0.12, transform: `translate(${from.x + j}px, ${from.y - 12}px) scale(1)`, opacity: 1 },
      { offset: 0.55, transform: `translate(${from.x + dx * 0.5 + j}px, ${from.y + dy * 0.5 + lift}px) scale(1.12)`, opacity: 1 },
      { transform: `translate(${to.x}px, ${to.y}px) scale(.7)`, opacity: 0.9 },
    ], { duration: dur, delay: i * gap, easing: "cubic-bezier(.4,0,.3,1)", fill: "both" }).onfinish = () => c.remove();
  }
  return dur + (n - 1) * gap;
}

function floatAt(pt, text, tone) {
  const f = document.createElement("div");
  f.className = "float " + tone;
  f.textContent = text;
  // 화면 가장자리에서 잘리지 않도록 안쪽으로 당김
  f.style.left = Math.min(Math.max(pt.x, 110), innerWidth - 110) + "px";
  f.style.top = Math.min(Math.max(pt.y, 70), innerHeight - 20) + "px";
  $("fx").appendChild(f);
  setTimeout(() => f.remove(), 1700);
}

function tweenCash(id, from, to) {
  const el = document.querySelector(`.pc[data-id="${id}"] .cash`);
  if (!el || from === to) return;
  pulse(el.closest(".pc"), to < from ? "hit-neg" : "hit-pos");
  const t0 = performance.now(), D = 650;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / D);
    const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (el.firstChild) el.firstChild.textContent = v.toLocaleString("ko-KR");
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function pulse(el, cls) {
  if (!el) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 900);
}

// ---------- 칸 효과: 구입(소유자 색 물결), 건설(금빛), 매각(흔들림), 통행료(소유자 색 깜빡임)
function cellFx(pos, kind, label, tone) {
  const cell = $("cell" + pos);
  if (!cell) return;
  pulse(cell, "fx-" + kind);
  const c = centerOf(cell);
  if (kind !== "toll") {
    const r = cell.getBoundingClientRect();
    const ring = document.createElement("div");
    ring.className = "ring ring-" + kind;
    const size = Math.max(r.width, r.height);
    Object.assign(ring.style, { left: c.x - size / 2 + "px", top: c.y - size / 2 + "px", width: size + "px", height: size + "px" });
    ring.style.setProperty("--rc", getComputedStyle(cell).getPropertyValue("--oc").trim() || "#c6a26a");
    $("fx").appendChild(ring);
    setTimeout(() => ring.remove(), 1000);
  }
  if (label) floatAt({ x: c.x, y: c.y - 10 }, label, tone);
}

function popMarkers(pos, e) {
  const cell = $("cell" + pos);
  const pick = (sel, n) => (n ? [...cell.querySelectorAll(sel)].slice(-n) : []);
  const fresh = [...pick(".mk .v", e.villas), ...pick(".mk .b", e.building), ...pick(".mk .h", e.hotel)];
  fresh.forEach((m, k) => { m.style.animationDelay = k * 120 + "ms"; m.classList.add("pop"); });
}

// ---------------------------------------------------------------- 주사위
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function renderDice(rolled) {
  ["die1", "die2"].forEach((id, k) => {
    const el = $(id), n = S.dice[k];
    setHTML(el, Array.from({ length: 9 }, (_, j) => `<div class="pip${PIPS[n].includes(j) ? " on" : ""}"></div>`).join(""));
    if (rolled) { el.classList.remove("roll"); void el.offsetWidth; el.classList.add("roll"); }
  });
}

// ---------------------------------------------------------------- 렌더
function render() {
  if (!S) return;
  if (S.phase === "lobby") return renderLobby();
  $("lobby").classList.add("hidden");
  $("game").classList.remove("hidden");
  if (!boardBuilt) buildBoard();
  for (let i = 0; i < 40; i++) renderCell(i);
  renderDice(false);
  layoutTokens();
  renderCenter();
  renderInfo();
  renderSide();
  renderLog();
  renderMenu();
  renderOverlay();
}

function renderLobby() {
  $("game").classList.add("hidden");
  $("overlay").classList.add("hidden");
  $("lobby").classList.remove("hidden");
  const team = S.style === "team";
  if (document.activeElement !== $("nameInput")) $("nameInput").value = me() ? me().name : "";
  setHTML($("lobbyPlayers"), S.players.map((p) => {
    const tag = p.ai ? "AI" : "YOU";
    const remove = p.ai && !team && S.players.length > 2 ? `<button class="rm-ai" data-rm="${p.id}" title="AI 빼기">✕</button>` : "";
    const tb = team && p.team ? `<button class="team-btn team-${p.team}" data-team="${p.id}" title="눌러서 팀 바꾸기">${p.team}팀</button>` : "";
    return `<li><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${tb}
      <span class="tag${p.ai ? " ai" : ""}">${tag}</span>${remove}</li>`;
  }).join(""), (el) => {
    el.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => act("remove_ai", { id: b.dataset.rm })));
    el.querySelectorAll("[data-team]").forEach((b) => (b.onclick = () => act("team", { id: b.dataset.team })));
  });
  setHTML($("stylePick"), Object.entries(STYLE_DESC).map(([k, d]) =>
    `<button class="mode${S.style === k ? " on" : ""}" data-style="${k}"><b>${STYLE_NAME[k]}</b><small>${d}</small></button>`).join(""),
    (el) => el.querySelectorAll("[data-style]").forEach((b) => (b.onclick = () => S.style !== b.dataset.style && act("style", { style: b.dataset.style }))));
  setHTML($("modePick"), Object.entries(MODE_DESC).map(([k, d]) =>
    `<button class="mode${S.mode === k ? " on" : ""}" data-mode="${k}"><b>${MODE_NAME[k]}</b><small>${d}</small></button>`).join(""),
    (el) => el.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => S.mode !== b.dataset.mode && act("mode", { mode: b.dataset.mode }))));
  const teamsReady = S.players.length === 4 && ["A", "B"].every((t) => S.players.filter((p) => p.team === t).length === 2);
  $("addAiBtn").classList.toggle("hidden", team || S.players.length >= 6);
  $("startBtn").disabled = S.players.length < 2 || (team && !teamsReady);
  $("waitMsg").textContent = team
    ? (teamsReady ? "나와 같은 색 계열이 우리 팀입니다. 팀 이름을 눌러 팀을 바꿀 수 있습니다." : "팀 이름을 눌러 2:2로 맞춰 주세요")
    : `나와 AI ${S.players.length - 1}명 · AI는 최대 5명까지`;
}

function renderCenter() {
  $("roundInfo").textContent = (S.phase === "playing" ? `ROUND ${S.round}` : "GAME OVER") + " · " + MODE_NAME[S.mode] +
    (S.style === "team" ? " · 팀전" : "");
  const cur = player(S.turn);
  setHTML($("turnInfo"), cur
    ? `<span class="dot" style="background:${cur.color}"></span>${isMyTurn() ? "<b>나의 차례</b>" : `<span><b>${esc(cur.name)}</b>${cur.ai ? "의 차례" : "님의 차례"}</span>`}`
    : "");

  let html = "";
  if (S.phase === "playing" && isMyTurn() && !playing) {
    const p = me();
    if (S.step === "roll") html = `<button class="btn gold" data-act="roll">주사위 굴리기</button>`;
    else if (S.step === "island") {
      const tried = 3 - p.island;
      const pips = [0, 1, 2].map((k) => `<i class="${k < tried ? "used" : k === tried ? "now" : ""}"></i>`).join("");
      html = `<div class="island-try"><span class="pips">${pips}</span>무인도 탈출 시도 ${tried + 1}/3 · 더블이면 탈출</div>
        <button class="btn gold" data-act="roll">주사위 굴리기</button>`;
    }
    else if (S.step === "travel") {
      if (travelPick === null) html = `<div class="hint">보드에서 떠날 곳을 고르세요</div>`;
      else {
        const nm = S.board[travelPick].name;
        html = `<div class="row"><button class="btn gold" data-act="travel">${esc(nm)}${takesRo(nm) ? "로" : "으로"} 떠나기</button>
          <button class="btn ghost" data-act="travel:cancel">다시 고르기</button></div>
          <div class="hint">다른 칸을 눌러 목적지를 바꿀 수 있습니다</div>`;
      }
    }
    else if (S.step === "buy") {
      const sq = S.board[S.pending.pos];
      html = `<div class="row"><button class="btn gold" data-act="buy" ${p.money < sq.price ? "disabled" : ""}>${esc(sq.name)} 구입 · ${man(sq.price)}</button>
        <button class="btn ghost" data-act="skip">패스</button></div>`;
    } else if (S.step === "build" && S.mode !== "long") {
      // 일반·짧은 게임: 남은 건물을 골라 한꺼번에 짓는다
      const pos = S.pending.pos, sq = S.board[pos], pr = S.props[pos];
      const key = pos + ":" + S.rollSeq + ":" + STAGES.map((k) => pr[STAGE_KEY[k]]).join("");
      if (buildSel.key !== key) buildSel = { key, on: {} };
      const left = STAGES.filter((k) => !pr[STAGE_KEY[k]]);
      const chosen = left.filter((k) => buildSel.on[k]);
      const sum = chosen.reduce((t, k) => t + sq.cost[k], 0);
      const gain = chosen.reduce((t, k) => t + sq.toll[k], 0);
      html = `<div class="opts">${left.map((k) => `<button class="opt${buildSel.on[k] ? " on" : ""}" data-opt="${k}">${STAGE_NAME[k]}<small>${man(sq.cost[k])}</small></button>`).join("")}</div>
        <div class="sum${sum > p.money ? " over" : ""}">합계 ${won(sum)} · 통행료 ${man(currentToll(pos))} → ${man(currentToll(pos) + gain)} · 보유 ${won(p.money)}</div>
        <div class="row"><button class="btn gold" data-act="build" ${!sum || sum > p.money ? "disabled" : ""}>${esc(sq.name)}에 건설</button>
        <button class="btn ghost" data-act="skip">패스</button></div>`;
    } else if (S.step === "build") {
      const pos = S.pending.pos, sq = S.board[pos], stage = nextStage(S.props[pos]);
      const steps = STAGES.map((k) => `<span class="${S.props[pos][k === "villa" ? "villas" : k] ? "done" : k === stage ? "now" : ""}">${STAGE_NAME[k]}</span>`).join("<i>›</i>");
      html = `<div class="stages">${steps}</div>
        <div class="sum">통행료 ${man(currentToll(pos))} → ${man(currentToll(pos) + sq.toll[stage])} · 보유 ${won(p.money)}</div>
        <div class="row"><button class="btn gold" data-act="build" ${sq.cost[stage] > p.money ? "disabled" : ""}>${STAGE_NAME[stage]} 짓기 · ${man(sq.cost[stage])}</button>
        <button class="btn ghost" data-act="skip">패스</button></div>`;
    } else if (S.step === "toll") {
      const { pos, fee } = S.pending, owner = player(S.props[pos].owner);
      html = `<div class="sum${fee > p.money ? " over" : ""}">${esc(owner ? owner.name : "")}님의 ${esc(S.board[pos].name)} 통행료 <b>${won(fee)}</b> · 보유 ${won(p.money)}</div>
        <div class="row">${p.free ? `<button class="btn gold" data-act="toll:free">프리패스 사용 · 면제 (${p.free}장)</button>` : ""}
        ${p.discount ? `<button class="btn gold" data-act="toll:half">반값 쿠폰 · ${man(Math.floor(fee / 2))} (${p.discount}장)</button>` : ""}
        <button class="btn ghost" data-act="toll:pay">그냥 내기</button></div>`;
    }
  }
  setHTML($("actions"), html, (a) => {
    a.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => onAction(b.dataset.act)));
    a.querySelectorAll("[data-opt]").forEach((b) => (b.onclick = () => { buildSel.on[b.dataset.opt] = !buildSel.on[b.dataset.opt]; renderCenter(); }));
  });
}
function onAction(t) {
  if (t === "travel") return act("travel", { dest: travelPick });
  if (t === "travel:cancel") return pickTravel(null);
  if (t === "build" && S.mode !== "long") return act("build", { stages: STAGES.filter((k) => buildSel.on[k]) });
  if (t.startsWith("toll:")) return act("toll", { use: t.slice(5) });
  act(t);
}

function renderInfo() {
  if (!S || S.phase === "lobby") return;
  const pendingPos = S.pending && isMyTurn() ? S.pending.pos : null;
  const i = hoverCell ?? pendingPos ?? pinnedCell;
  if (i !== null && i !== undefined && isProperty(S.board[i])) return setHTML($("info"), deed(i));
  setHTML($("info"), `<div class="news">${S.log.slice(-3).map((l) => `<div>${esc(l.msg)}</div>`).join("")}</div>`);
}
function deed(i) {
  const sq = S.board[i], pr = S.props[i], owner = pr && player(pr.owner);
  const foot = `<div class="foot"><span>${owner ? `소유 <b style="color:${owner.color}">${esc(owner.name)}</b>` : "주인 없음"}</span>
    <span>${owner ? `통행료 <b>${won(currentToll(i))}</b>` : `가격 <b>${won(sq.price)}</b>`}</span></div>`;
  if (sq.type === "landmark") {
    return `<div class="deed"><div class="deed-h lm"><span class="n">${esc(sq.name)}</span><span>명소</span></div>
      <table><tr><td>토지 가격</td><td>${won(sq.price)}</td></tr>
      <tr><td>통행료</td><td>보유 명소 1곳당 ${won(S.rules.landmarkToll)}</td></tr></table>${foot}</div>`;
  }
  const t = sq.toll, c = sq.cost;
  const row = (label, cost, toll, have) => `<tr style="${have ? "font-weight:600" : ""}"><td>${label}</td><td>${won(cost)}</td><td>${toll}</td></tr>`;
  return `<div class="deed" style="--g:${sq.color}"><div class="deed-h" style="--oc:${owner ? owner.color : "transparent"}"><span class="n">${esc(sq.name)}</span>${markers(pr)}</div>
    <table><tr><th>구분</th><th>가격</th><th>통행료</th></tr>
    ${row("토지", sq.price, won(t.land), !!pr)}
    ${row("별장", c.villa, "+" + won(t.villa), pr && pr.villas)}
    ${row("빌딩", c.building, "+" + won(t.building), pr && pr.building)}
    ${row("호텔", c.hotel, "+" + won(t.hotel), pr && pr.hotel)}</table>${foot}</div>`;
}

function showCard(e) {
  const who = player(e.pid);
  const cm = $("cardModal");
  cm.innerHTML = `<div class="card"><div class="eyebrow">FORTUNE</div><div class="who">${who ? esc(who.name) + "님의 행운카드" : "행운카드"}</div>
    <div class="txt">${esc(e.text)}</div></div>`;
  cm.classList.remove("hidden");
  clearTimeout(showCard._t);
  showCard._t = setTimeout(() => cm.classList.add("hidden"), 2600);
}
function showNotice(e) {
  const who = player(e.pid);
  const el = $("notice");
  el.className = "notice-" + e.kind;
  el.innerHTML = (who ? `<span class="dot" style="background:${who.color}"></span><b>${esc(who.id === myId ? "나" : who.name)}</b>` : "") + esc(e.text);
  el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
  clearTimeout(showNotice._t);
  showNotice._t = setTimeout(() => el.classList.add("hidden"), 3200);
}
$("cardModal").onclick = () => $("cardModal").classList.add("hidden");

// ---------------------------------------------------------------- 사이드: 자산
function renderSide() {
  const data = S.players.map((p) => ({ p, h: holdings(p) }));
  const maxTotal = Math.max(1, ...data.map(({ h }) => h.cash + h.land + h.bldg));
  const pct = (v) => (v / maxTotal * 100).toFixed(2) + "%";
  const html = data.map(({ p, h }) => {
    const total = h.cash + h.land + h.bldg;
    const chips = h.items.map((i) => {
      const sq = S.board[i], pr = S.props[i];
      const mk = sq.type === "city" && (pr.villas || pr.building || pr.hotel) ? markers(pr) : "";
      return `<span class="chip" title="${esc(sq.name)} · 통행료 ${won(currentToll(i))}">${esc(sq.name)}${mk}</span>`;
    }).join("");
    const status = [];
    if (p.island) status.push(`무인도 · 탈출 기회 ${p.island}번`);
    if (p.travel) status.push("여행 대기");
    if (p.escape) status.push(`탈출권 ${p.escape}`);
    if (p.free) status.push(`프리패스 ${p.free}`);
    if (p.discount) status.push(`반값 쿠폰 ${p.discount}`);
    const tags = teamTag(p) + (p.ai ? '<span class="tag ai">AI</span>' : "") + (p.id === myId ? '<span class="tag">YOU</span>' : "");
    return `<div class="pc${p.id === S.turn ? " turn" : ""}${p.bankrupt ? " bankrupt" : ""}" data-id="${p.id}" style="--c:${p.color}">
      <div class="top"><span class="dot"></span>${esc(p.name)}<span class="right">${tags}</span></div>
      ${p.bankrupt ? '<div class="nums"><span class="total">파산</span></div>' : `
      <div class="nums"><span class="cash">${p.money.toLocaleString("ko-KR")}<small>원</small></span><span class="total">총자산 <b>${man(total)}</b></span></div>
      <div class="bar" title="현금 ${won(h.cash)} · 토지 ${won(h.land)} · 건물 ${won(h.bldg)}">
        <span class="cash" style="width:${pct(h.cash)}"></span><span class="land" style="width:${pct(h.land)}"></span><span class="bldg" style="width:${pct(h.bldg)}"></span></div>
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      ${status.length ? `<div class="status">${status.map((s) => `<span>${s}</span>`).join("")}</div>` : ""}`}
    </div>`;
  }).join("");
  let teams = "";
  if (S.style === "team") {
    // 팀 총자산 대결 막대: 두 팀의 몫을 한 줄에 맞대어 보여 준다
    const sum = (t) => data.filter(({ p }) => p.team === t && !p.bankrupt).reduce((v, { h }) => v + h.cash + h.land + h.bldg, 0);
    const a = sum("A"), b = sum("B"), share = a + b ? a / (a + b) * 100 : 50;
    teams = `<div class="teams"><div class="tl"><b class="team-A">A팀</b> ${man(a)}<span>${man(b)} <b class="team-B">B팀</b></span></div>
      <div class="tbar"><span class="team-A" style="width:${share.toFixed(2)}%"></span><span class="team-B"></span></div></div>`;
  }
  setHTML($("players"), teams + html);
  setHTML($("fund"), `<span>여행기금</span><b>${won(S.fund)}</b>`);
}

// ---------------------------------------------------------------- 기록 / 메뉴
function renderLog() {
  if ($("logDrawer").classList.contains("hidden")) return;
  const log = $("log");
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  setHTML(log, S.log.map((l) => `<div>${esc(l.msg)}</div>`).join(""));
  if (atBottom) log.scrollTop = log.scrollHeight;
}
$("logBtn").onclick = () => {
  $("logDrawer").classList.toggle("hidden");
  renderLog();
  $("log").scrollTop = $("log").scrollHeight;
};
$("logClose").onclick = () => $("logDrawer").classList.add("hidden");

// 되돌릴 수 없는 메뉴 항목은 브라우저 팝업 대신 메뉴 안에서 한 번 더 묻는다
const MENU_ASK = {
  end: ["게임을 끝내고 총자산으로 순위를 정할까요?", "게임 종료"],
  resign: [null, "기권"],
  lobby: ["지금 게임을 접고 새 게임 설정으로 갈까요?", "새 게임 설정"],
};
function renderMenu() {
  if (menuAsk && S.phase !== "playing") menuAsk = null; // 그사이 게임이 끝났으면 물을 것이 없다
  let html = "";
  if (menuAsk) {
    const [q, yes] = MENU_ASK[menuAsk];
    const text = q || (S.style === "team" ? "정말 기권할까요? 모든 땅을 잃고, 팀원 AI가 혼자 계속합니다." : "정말 기권할까요? 게임이 끝납니다.");
    html = `<div class="ask"><p>${text}</p><div class="ask-btns">
      <button class="${menuAsk === "resign" ? "danger" : "yes"}" data-yes="${menuAsk}">${yes}</button><button data-no>취소</button></div></div>`;
  } else if (S.phase === "playing") {
    html += `<button data-h="end">게임 종료 · 순위 결정</button>`;
    if (me() && !me().bankrupt) html += `<button class="danger" data-h="resign">기권</button>`;
    html += `<button data-h="lobby">새 게임 설정</button>`;
  } else if (S.phase === "ended") {
    html += `<button data-h="result">결과 보기</button><button data-h="lobby">새 게임 설정</button>`;
  }
  setHTML($("menu"), html, (m) => m.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    if (b.dataset.yes) { const h = b.dataset.yes; closeMenu(); return act(h); }
    if ("no" in b.dataset) { menuAsk = null; return renderMenu(); }
    const h = b.dataset.h;
    if (h === "result") { closeMenu(); delete $("overlay").dataset.closed; return renderOverlay(); }
    if (S.phase === "playing") { menuAsk = h; return renderMenu(); }
    closeMenu();
    act(h);
  })));
}
function closeMenu() {
  $("menu").classList.add("hidden");
  if (menuAsk) { menuAsk = null; renderMenu(); }
}
$("menuBtn").onclick = (e) => {
  e.stopPropagation();
  if ($("menu").classList.contains("hidden")) $("menu").classList.remove("hidden");
  else closeMenu();
};
// 메뉴 안을 누르면 내용이 바뀌어 누른 단추가 사라질 수 있으므로, 눌린 순간의 경로로 판단한다
document.addEventListener("click", (e) => { if (!e.composedPath().includes($("menu"))) closeMenu(); });

function renderOverlay() {
  const ov = $("overlay");
  if (S.phase !== "ended" || !S.ranking) { ov.classList.add("hidden"); return; }
  const row = (r, k) => {
    const p = player(r.id);
    return `<li><span class="rk">${k + 1}</span><span class="dot" style="background:${p ? p.color : "#888"}"></span>${esc(r.name)}
      <span class="amt">${r.bankrupt ? "파산" : won(r.assets)}</span></li>`;
  };
  const byId = Object.fromEntries(S.ranking.map((r) => [r.id, r]));
  const list = S.teamRanking
    ? S.teamRanking.map((t, k) => `<li class="team-row"><span class="rk">${k + 1}</span><b class="team-${t.team}">${t.name}</b>
        <span class="amt">${t.alive ? won(t.assets) : "전원 파산"}</span></li>
        <li class="members">${t.members.map((id) => { const r = byId[id], p = player(id);
          return `<span><span class="dot" style="background:${p ? p.color : "#888"}"></span>${esc(r.name)} ${r.bankrupt ? "파산" : man(r.assets)}</span>`; }).join("")}</li>`).join("")
    : S.ranking.map(row).join("");
  let title;
  if (S.teamRanking) {
    const mine = S.teamRanking[0].members.includes(myId);
    title = `${S.teamRanking[0].name} 승리${mine ? " · 우리 팀이 이겼습니다!" : ""}`;
  } else {
    const rank = S.ranking.findIndex((r) => r.id === myId) + 1;
    title = rank === 1 ? "우승!" : `${rank}위로 마쳤습니다`;
  }
  const html = `<div class="result"><div class="eyebrow">FINAL STANDINGS</div><h2>${title}</h2><ol>${list}</ol>
    <div class="row"><button class="btn gold" id="toLobby">새 게임</button><button class="btn ghost" id="closeOv">보드 보기</button></div></div>`;
  if (ov._html !== html) {
    ov._html = html;
    delete ov.dataset.closed;
    const iWon = S.teamRanking ? S.teamRanking[0].members.includes(myId) : S.ranking[0].id === myId;
    if (iWon) sound.win(); else sound.lose();
    ov.innerHTML = html;
    $("toLobby").onclick = () => act("lobby");
    $("closeOv").onclick = () => { ov.dataset.closed = 1; ov.classList.add("hidden"); };
  }
  ov.classList.toggle("hidden", !!ov.dataset.closed);
}

// ---------------------------------------------------------------- 소리
function renderSoundBtns() {
  $("musicBtn").textContent = music.enabled ? "음악 켬" : "음악 끔";
  $("muteBtn").textContent = sound.muted ? "소리 끔" : "소리 켬";
  $("musicBtn").classList.toggle("off", !music.enabled);
  $("muteBtn").classList.toggle("off", sound.muted);
}
function toggleMusic() { sound.init(); music.toggle(S && S.phase === "playing"); renderSoundBtns(); }
function toggleMute() { sound.init(); sound.toggleMute(); renderSoundBtns(); }
$("musicBtn").onclick = toggleMusic;
$("muteBtn").onclick = toggleMute;
// 브라우저는 첫 클릭·키 입력 전에는 소리를 막는다
const unlock = () => { sound.init(); syncMusic(); };
document.addEventListener("pointerdown", unlock, true);
document.addEventListener("keydown", (e) => {
  unlock();
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "KeyN") toggleMusic();
  else if (e.code === "KeyM") toggleMute();
}, true);
// 창을 가리면 음악을 멈추고, 돌아오면 다시 튼다
document.addEventListener("visibilitychange", syncMusic);
renderSoundBtns();

// ---------------------------------------------------------------- 시작
$("nameInput").oninput = () => {
  G.handle(myId, { type: "rename", name: $("nameInput").value });
  save();
  LIVE = G.publicState();
  S.players = LIVE.players;
  setHTML($("lobbyPlayers"), ""); // 목록만 다시 그린다 (입력 중인 칸은 건드리지 않음)
  renderLobby();
};
$("startBtn").onclick = () => act("start");
$("addAiBtn").onclick = () => act("add_ai");
G = load();
commit();
