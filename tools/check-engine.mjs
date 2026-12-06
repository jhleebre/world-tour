// 규칙 엔진 확인: 여러 설정으로 게임을 끝까지 돌려 보며 예외·불변식 위반이 없는지 본다.
// 실행: node tools/check-engine.mjs (npm test), 또는 로컬 서버에서 tools/check-engine.html 열기
import { Game, GameError, BOARD, josa } from "../src/engine.js";

function rng(seed) {
  // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let failures = 0;
const check = (cond, msg) => {
  if (!cond) { failures++; console.error("FAIL:", msg); }
};

// 사람 차례는 간단한 규칙으로 대신 둔다 (사지 않으면 너무 빨리 끝나므로 되도록 산다)
function humanMove(g, me, r) {
  const a = (type, extra = {}) => g.handle(me.id, { type, ...extra });
  switch (g.step) {
    case "roll": case "island": return a("roll");
    case "buy": return a(r() < 0.8 ? "buy" : "skip");
    case "build": return g.mode !== "long" ? a("build", { stages: [g.buildable(g.pending.pos)[0]] }) : a("build");
    case "travel": return a("travel", { dest: Math.floor(r() * 30) });
    case "toll": return a("toll", { use: me.free ? "free" : me.discount ? "half" : "pay" });
  }
  throw new Error("unknown step " + g.step);
}

function invariants(g, label) {
  for (const p of g.players) {
    check(p.money >= 0, `${label}: ${p.name} money ${p.money} < 0`);
    check(p.pos >= 0 && p.pos < 40, `${label}: bad pos ${p.pos}`);
    if (p.bankrupt) check(!g.ownedEntries(p).length, `${label}: bankrupt ${p.name} still owns land`);
  }
  check(g.fund >= 0, `${label}: fund < 0`);
  for (const [pos, pr] of Object.entries(g.props)) {
    check(["city", "landmark"].includes(BOARD[pos].type), `${label}: prop on non-property ${pos}`);
    check(pr.villas <= 1 && pr.building <= 1 && pr.hotel <= 1, `${label}: too many buildings at ${pos}`);
  }
  if (g.phase === "playing") check(!g.current().bankrupt, `${label}: bankrupt player's turn`);
}

const stats = {};
let seed = 1;
for (const style of ["solo", "team"]) {
  for (const mode of ["long", "normal", "short"]) {
    for (const nAi of style === "team" ? [3] : [1, 2, 5]) {
      const key = `${style}/${mode}/${nAi}AI`;
      stats[key] = { games: 0, actions: 0, ended: 0, humanWins: 0 };
      for (let k = 0; k < 60; k++) {
        const r = rng(seed++);
        let g = new Game(r);
        const me = g.join("테스터");
        g.handle(me.id, { type: "mode", mode });
        if (style === "team") g.handle(me.id, { type: "style", style: "team" });
        else for (let i = 0; i < nAi; i++) g.handle(me.id, { type: "add_ai" });
        if (style === "solo" && nAi === 0) continue;
        g.handle(me.id, { type: "start" });
        check(g.players.length === nAi + 1, `${key}: player count ${g.players.length}`);
        let n = 0;
        while (g.phase === "playing" && n < 6000) {
          const cur = g.current(), was = g.step;
          if (cur.ai) check(g.aiAct(), `${key}: AI did nothing at step ${g.step}`);
          else humanMove(g, g.byId(me.id), r);
          // 일반 게임은 땅을 산 자리에서 바로 짓지 않는다
          if (mode === "normal" && was === "buy") check(g.step !== "build", `${key}: built right after buying`);
          invariants(g, key);
          n++;
          if (n % 500 === 0) {
            // 저장/불러오기 왕복
            const copy = Game.fromJSON(JSON.parse(JSON.stringify(g)), r);
            check(JSON.stringify(copy.publicState()) === JSON.stringify(g.publicState()), `${key}: save round-trip differs`);
            g = copy;
          }
        }
        if (g.phase === "playing") g.handle(me.id, { type: "end" });
        check(g.phase === "ended" && g.ranking.length === nAi + 1, `${key}: not ended properly`);
        const s = stats[key];
        s.games++; s.actions += n; if (n < 6000) s.ended++;
        const winner = style === "team" ? g.teamRanking[0].members.includes(me.id) : g.ranking[0].id === me.id;
        if (winner) s.humanWins++;
      }
    }
  }
}

// 행동 검증
{
  const g = new Game(rng(99));
  check(g.mode === "normal", "default mode should be 일반 게임");
  const me = g.join("나");
  let threw = false;
  try { g.handle(me.id, { type: "start" }); } catch (e) { threw = e instanceof GameError; }
  check(threw, "start with no AI should fail");
  g.handle(me.id, { type: "add_ai" });
  g.handle(me.id, { type: "start" });
  threw = false;
  try { g.handle(me.id, { type: "buy" }); } catch (e) { threw = e instanceof GameError; }
  check(threw, "buy at roll step should fail");
  g.handle(me.id, { type: "resign" });
  check(g.phase === "ended", "solo resign should end the game");
}
check(josa("서울", "으로/로") === "서울로" && josa("방콕", "으로/로") === "방콕으로" && josa("파리", "을/를") === "파리를", "josa");

for (const [k, s] of Object.entries(stats)) {
  console.log(`${k.padEnd(18)} games ${s.games}  ended ${s.ended}  avg actions ${Math.round(s.actions / s.games)}  human wins ${s.humanWins}`);
}
if (failures) {
  console.error(`\n${failures} check(s) failed`);
  if (typeof process !== "undefined") process.exit(1);
}
console.log("\nall checks passed");
