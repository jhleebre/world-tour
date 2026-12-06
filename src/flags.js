// 도시 칸에 넣는 국기. 이모지 국기는 Windows에서 글자로 보이므로 작은 SVG로 직접 그린다.
// 모든 국기는 30×20(3:2) 좌표로 단순화해서 그린다.
const FLAGS = (() => {
  const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  const hs = (...cs) => cs.map((c, k) => r(0, (20 / cs.length) * k, 30, 20 / cs.length + 0.01, c)).join("");
  const vs = (...cs) => cs.map((c, k) => r((30 / cs.length) * k, 0, 30 / cs.length + 0.01, 20, c)).join("");
  const star = (cx, cy, R, c = "#fff", rot = -90) => {
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const a = ((rot + k * 36) * Math.PI) / 180, d = k % 2 ? R * 0.4 : R;
      pts.push((cx + d * Math.cos(a)).toFixed(2) + "," + (cy + d * Math.sin(a)).toFixed(2));
    }
    return `<polygon points="${pts.join(" ")}" fill="${c}"/>`;
  };
  const jack =
    r(0, 0, 30, 20, "#012169") +
    '<path d="M0,0 30,20M30,0 0,20" stroke="#fff" stroke-width="4"/>' +
    '<path d="M0,0 30,20M30,0 0,20" stroke="#C8102E" stroke-width="1.4"/>' +
    '<path d="M15,0V20M0,10H30" stroke="#fff" stroke-width="6.5"/>' +
    '<path d="M15,0V20M0,10H30" stroke="#C8102E" stroke-width="4"/>';
  // 태극기 괘: 막대 셋(true=이어진 막대, false=끊긴 막대)
  const gwae = (cx, cy, rot, bars) =>
    `<g transform="translate(${cx} ${cy}) rotate(${rot})" fill="#000">` +
    bars.map((solid, k) => {
      const y = (k - 1) * 1.15 - 0.3;
      return solid ? r(-2, y, 4, 0.6, "#000") : r(-2, y, 1.75, 0.6, "#000") + r(0.25, y, 1.75, 0.6, "#000");
    }).join("") + "</g>";

  return {
    th: hs("#A51931", "#F4F5F8", "#2D2A4A", "#2D2A4A", "#F4F5F8", "#A51931"),
    vn: r(0, 0, 30, 20, "#DA251D") + star(15, 10, 6, "#FFCD00"),
    ph: hs("#0038A8", "#CE1126") + '<polygon points="0,0 17.3,10 0,20" fill="#fff"/>' +
      '<circle cx="6" cy="10" r="2.2" fill="#FCD116"/>' + star(1.8, 2.6, 1, "#FCD116") + star(1.8, 17.4, 1, "#FCD116") + star(14.2, 10, 1, "#FCD116"),
    eg: hs("#CE1126", "#fff", "#000") + '<path d="M15,7.6 16.4,9 16,12 15,12.6 14,12 13.6,9Z" fill="#C09300"/>',
    tr: r(0, 0, 30, 20, "#E30A17") + '<circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.3" cy="10" r="4" fill="#E30A17"/>' +
      star(17.2, 10, 2.3, "#fff", 180),
    gr: Array.from({ length: 9 }, (_, k) => r(0, (20 / 9) * k, 30, 20 / 9 + 0.01, k % 2 ? "#fff" : "#0D5EAF")).join("") +
      r(0, 0, 11.11, 11.11, "#0D5EAF") + r(4.44, 0, 2.22, 11.11, "#fff") + r(0, 4.44, 11.11, 2.22, "#fff"),
    it: vs("#009246", "#fff", "#CE2B37"),
    es: r(0, 0, 30, 20, "#AA151B") + r(0, 5, 30, 10, "#F1BF00"),
    cz: hs("#fff", "#D7141A") + '<polygon points="0,0 15,10 0,20" fill="#11457E"/>',
    nl: hs("#AE1C28", "#fff", "#21468B"),
    de: hs("#000", "#DD0000", "#FFCE00"),
    se: r(0, 0, 30, 20, "#006AA7") + r(9.4, 0, 3.2, 20, "#FECC02") + r(0, 8.4, 30, 3.2, "#FECC02"),
    ru: hs("#fff", "#0039A6", "#D52B1E"),
    ae: hs("#00843D", "#fff", "#000") + r(0, 0, 7.5, 20, "#EF3340"),
    in: hs("#FF9933", "#fff", "#138808") + '<circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" stroke-width=".55"/><circle cx="15" cy="10" r=".6" fill="#000080"/>',
    au: r(0, 0, 30, 20, "#012169") + `<svg x="0" y="0" width="15" height="10" viewBox="0 0 30 20">${jack}</svg>` +
      star(7.5, 15, 2.4) + star(22.5, 16.3, 1.3) + star(22.5, 3.8, 1.3) + star(18.3, 8.3, 1.3) + star(26.5, 7.3, 1.3) + star(24.4, 11, 0.7),
    br: r(0, 0, 30, 20, "#009C3B") + '<polygon points="15,2.5 27.5,10 15,17.5 2.5,10" fill="#FFDF00"/>' +
      '<circle cx="15" cy="10" r="4.6" fill="#002776"/><path d="M10.6,9.1 Q15,7.4 19.5,11" fill="none" stroke="#fff" stroke-width=".8"/>',
    cl: hs("#fff", "#D52B1E") + r(0, 0, 10, 10, "#0039A6") + star(5, 5, 2.6),
    ca: vs("#D80621", "#fff", "#fff", "#D80621") +
      '<polygon fill="#D80621" points="15,3 16.3,5.6 17.8,5 17.2,8.4 19.8,6.6 20.4,8 22.4,7.6 21.6,10 22.6,10.6 19.2,13.4 19.6,14.6 15.6,14 15.6,17 14.4,17 14.4,14 10.4,14.6 10.8,13.4 7.4,10.6 8.4,10 7.6,7.6 9.6,8 10.2,6.6 12.8,8.4 12.2,5 13.7,5.6"/>',
    us: Array.from({ length: 13 }, (_, k) => r(0, (20 / 13) * k, 30, 20 / 13 + 0.01, k % 2 ? "#fff" : "#B22234")).join("") +
      r(0, 0, 12, 10.77, "#3C3B6E") +
      Array.from({ length: 20 }, (_, k) => `<circle cx="${1.5 + (k % 5) * 2.25}" cy="${1.6 + Math.floor(k / 5) * 2.5}" r=".45" fill="#fff"/>`).join(""),
    gb: jack,
    jp: r(0, 0, 30, 20, "#fff") + '<circle cx="15" cy="10" r="6" fill="#BC002D"/>',
    fr: vs("#0055A4", "#fff", "#EF4135"),
    kr: r(0, 0, 30, 20, "#fff") +
      '<g transform="rotate(33.7 15 10)"><circle cx="15" cy="10" r="5" fill="#0047A0"/>' +
      '<path d="M10,10 A5,5 0 0 1 20,10 A2.5,2.5 0 0 0 15,10 A2.5,2.5 0 0 1 10,10Z" fill="#CD2E3A"/></g>' +
      gwae(7.5, 5, -56.3, [true, true, true]) + gwae(22.5, 15, -56.3, [false, false, false]) +
      gwae(22.5, 5, 56.3, [false, true, false]) + gwae(7.5, 15, 56.3, [true, false, true]),
  };
})();

const FLAG_OF = {
  방콕: "th", 하노이: "vn", 마닐라: "ph", 카이로: "eg", 이스탄불: "tr", 아테네: "gr",
  로마: "it", 바르셀로나: "es", 프라하: "cz", 암스테르담: "nl", 베를린: "de", 스톡홀름: "se",
  모스크바: "ru", 두바이: "ae", 뭄바이: "in", 시드니: "au", 상파울루: "br", 산티아고: "cl",
  밴쿠버: "ca", 뉴욕: "us", 런던: "gb", 도쿄: "jp", 파리: "fr", 서울: "kr",
};

function flagSvg(cityName) {
  const code = FLAG_OF[cityName];
  return code ? `<svg class="flag" viewBox="0 0 30 20" aria-hidden="true">${FLAGS[code]}</svg>` : "";
}
