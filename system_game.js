/* =========================================================================
   パワプロペナント 2026 — UI制御・采配・練習・70人育成・国際大会・オフシーズン
   ========================================================================= */

let G = null; // グローバルゲーム状態
let LANG = "ja";
let FF_TIMER = null;
let CUR_TAB = "cal";
let SAIHAI_SUB = "order";
let SELECTED_ORDER_SLOT = null; // { type:"starter"|"bench", idx, id }
let REC_TAB = "bat";
let REC_SUB = "adv";
let REC_SORT = { col: "war", asc: false };
let DEF_POS_FILTER = "ALL";
let DEF_MIN_INN = 0;

const COND_EMOJI = ["", "😱", "😥", "😐", "😊", "😆"];
const COND_LABEL = ["", "絶不調", "不調", "普通", "好調", "絶好調"];

// 数値→G〜Sランク
function toRank(v) {
  if (v >= 90) return "S"; if (v >= 80) return "A"; if (v >= 70) return "B";
  if (v >= 60) return "C"; if (v >= 50) return "D"; if (v >= 40) return "E";
  if (v >= 30) return "F"; return "G";
}
function rkBadge(v) {
  const r = toRank(v);
  return `<span class="rk rk-${r}">${r}</span>`;
}
function posClass(pos) {
  if (pos === "P") return "pos-P";
  if (pos === "C") return "pos-C";
  if (pos === "DH") return "pos-DH";
  if (["LF","CF","RF"].includes(pos)) return "pos-OF";
  return "pos-IF";
}
function condBadge(p) {
  let html = `<span class="ch-ico ch-${p.cond}" title="${COND_LABEL[p.cond]}">${COND_EMOJI[p.cond]}</span>`;
  if (p.status === "NORI") html += `<span class="st-badge st-nori">🔥ノリノリ</span>`;
  if (p.status === "SLUMP") html += `<span class="st-badge st-slump">🌀スランプ</span>`;
  if (p.status === "FUSHIN") html += `<span class="st-badge st-fushin">📉不振</span>`;
  return html;
}
function tmPlate(tid) {
  const m = TEAMS_META.find(t => t.id === tid);
  return `<span class="tm-plate" style="background:${m.color};color:${m.text};">${m.short}</span>`;
}
function fmtInn(outs) { return `${Math.floor(outs / 3)}.${outs % 3}`; }

// =========================================================================
// 多言語切替（日 / 繁中 / EN）
// =========================================================================
function setLang(l) {
  LANG = l;
  document.querySelectorAll(".lang-btn").forEach(b => b.classList.toggle("active", b.dataset.lang === l));
  const dict = I18N[l] || I18N.ja;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const k = el.getAttribute("data-i18n");
    if (dict[k]) el.textContent = dict[k];
  });
}

// =========================================================================
// 初期セットアップ画面
// =========================================================================
function renderSetup() {
  const makeCard = (m) => `
    <div class="team-pick-card flex between">
      <div>
        ${tmPlate(m.id)} <strong style="font-size:14px;margin-left:4px;">${m.name}</strong>
        <div class="sub-txt" style="margin-top:2px;">🏟️ ${m.stadium} ／ 資金 ${(m.funds).toLocaleString()} P</div>
      </div>
      <button class="pw-btn orange sm" onclick="startNewGame('${m.id}')">この球団で開始</button>
    </div>`;
  document.getElementById("setup-c").innerHTML = TEAMS_META.filter(t => t.lg === "C").map(makeCard).join("");
  document.getElementById("setup-p").innerHTML = TEAMS_META.filter(t => t.lg === "P").map(makeCard).join("");
}

function startNewGame(myTeamId) {
  const players = buildInitialPlayers();
  const teams = {};
  TEAMS_META.forEach(m => {
    const tp = players.filter(p => p.teamId === m.id);
    teams[m.id] = {
      id: m.id, w: 0, l: 0, d: 0, funds: m.funds, recent: [],
      lineup: buildSabermetricLineup(tp),
      rotation6: buildRotation6(tp),
      rotPtr: 0,
      tactics: { atkPlan: "BAL", steal: "MID", bunt: "LOW", pitPlan: "EQ", defSub: "ON", no3Consec: true, rotInterval: 6 },
      trainPlan: "BAL",
      facilities: { training: 1, scout: 1, medical: 1 }
    };
  });

  G = {
    year: 2026,
    myTeam: myTeamId,
    players,
    teams,
    schedule: generateNPBSchedule(2026),
    dayIdx: 0,
    draftPool: generateDraftPool(2026),
    foreignPool: generateForeignPool(2026),
    freeAgents: [],
    hofList: [],
    retiredNums: [],
    news: "📢 2026年ペナント開幕！全試合DH制・支配下70人枠・4年周期国際大会スタート！",
    offStage: 0,
    offData: {}
  };

  document.getElementById("setup-screen").classList.add("hidden");
  document.getElementById("main-screen").classList.remove("hidden");

  // 12球団データプルダウン初期化
  document.getElementById("ros-team-sel").innerHTML = TEAMS_META.map(m => `<option value="${m.id}" ${m.id===myTeamId?"selected":""}>${m.name}</option>`).join("");
  document.getElementById("trade-opp-team").innerHTML = TEAMS_META.filter(m => m.id !== myTeamId).map(m => `<option value="${m.id}">${m.name}</option>`).join("");

  // 開幕前WBCイベント（2026年・4年周期 第1年）
  if (G.year % 4 === 2) {
    showIntlTournament("WBC");
  }

  refreshAllUI();
  switchTab("cal");
}

function resetGame() {
  stopFF();
  if (!confirm("タイトル画面に戻りますか？")) return;
  document.getElementById("main-screen").classList.add("hidden");
  document.getElementById("setup-screen").classList.remove("hidden");
}

// =========================================================================
// タブ切替 ＆ 共通ヘッダー・順位表・戦力診断更新
// =========================================================================
function switchTab(tab) {
  stopFF();
  CUR_TAB = tab;
  ["cal","skip","saihai","train","farm","acquire","offseason","rec","ros"].forEach(t => {
    const sec = document.getElementById(`tab-${t}`);
    if (sec) sec.classList.toggle("hidden", t !== tab);
    const nav = document.getElementById(`nav-${t}`);
    if (nav) nav.classList.toggle("active", t === tab);
  });
  if (tab === "cal") renderCalendar();
  if (tab === "saihai") renderSaihai();
  if (tab === "train") renderTraining();
  if (tab === "farm") renderFarm();
  if (tab === "acquire") renderAcquire();
  if (tab === "rec") renderRecords();
  if (tab === "ros") renderRoster();
  if (tab === "offseason") renderOffseason();
}

function refreshAllUI() {
  const myT = G.teams[G.myTeam];
  const curDay = G.schedule[Math.min(G.dayIdx, G.schedule.length - 1)];
  const shihaikaCnt = G.players.filter(p => p.teamId === G.myTeam && !p.isIkusei).length + 40; // 実人数+二軍枠表現
  const ikuseiCnt = G.players.filter(p => p.teamId === G.myTeam && p.isIkusei).length;

  document.getElementById("hdr-team").innerHTML = tmPlate(G.myTeam);
  document.getElementById("hdr-date").textContent = `${curDay.date} (${curDay.dow})`;
  document.getElementById("hdr-funds").textContent = `💰 ${myT.funds.toLocaleString()} P`;
  document.getElementById("hdr-limit70").textContent = `支配下 ${Math.min(70, shihaikaCnt)}/70・育成 ${ikuseiCnt}`;

  renderStandings();
  renderSideDiagnosis();
  renderIntlCard();
  if (CUR_TAB === "cal") renderCalendar();
}

function renderStandings() {
  const renderLg = (lg, elId) => {
    const list = TEAMS_META.filter(m => m.lg === lg).map(m => {
      const t = G.teams[m.id];
      const pct = (t.w + t.l) > 0 ? t.w / (t.w + t.l) : 0.5;
      return { m, t, pct };
    }).sort((a, b) => b.pct - a.pct || b.t.w - a.t.w);

    const top = list[0];
    document.getElementById(elId).innerHTML = list.map((x, i) => {
      const gb = i === 0 ? "-" : (((top.t.w - x.t.w) + (x.t.l - top.t.l)) / 2).toFixed(1);
      return `<div class="st-row ${x.m.id===G.myTeam?"mine":""}">
        <span><span class="rk-badge ${i===0?"r1":""}">${i+1}</span>${tmPlate(x.m.id)}</span>
        <span>${x.t.w}勝${x.t.l}敗 <small style="color:#64748b;">(${gb})</small></span>
      </div>`;
    }).join("");
  };
  renderLg("C", "st-c");
  renderLg("P", "st-p");
}

// 左下：戦力分析・弱点診断パネル（Sabermetrics連動）
function renderSideDiagnosis() {
  const myBats = G.players.filter(p => p.teamId === G.myTeam && !p.isPit && p.is1Gun);
  const myPits = G.players.filter(p => p.teamId === G.myTeam && p.isPit && p.is1Gun);
  let worstDef = null, bestWar = null;
  myBats.forEach(p => {
    const sb = calcBatterSaber(p);
    if (!worstDef || sb.tzr < worstDef.tzr) worstDef = { name: p.name, pos: p.pos, tzr: sb.tzr };
    if (!bestWar || sb.war > bestWar.war) bestWar = { name: p.name, war: sb.war };
  });
  const avgFip = myPits.reduce((s, p) => s + calcPitcherSaber(p).fip, 0) / Math.max(1, myPits.length);
  document.getElementById("side-diag-body").innerHTML = `
    <div>⭐ チームMVP候補: <strong>${bestWar ? bestWar.name : "-"}</strong> (${bestWar ? bestWar.war.toFixed(1) : "0.0"} WAR)</div>
    <div>🧤 守備改善ポイント: <strong>${worstDef && worstDef.tzr < -1 ? `${worstDef.pos} ${worstDef.name} (${worstDef.tzr.toFixed(1)})` : "良好（破綻なし）"}</strong></div>
    <div>🔥 投手陣平均FIP: <strong>${avgFip > 0 ? avgFip.toFixed(2) : "-.--"}</strong></div>
    <div>🏟️ 設備Lv: 練${G.teams[G.myTeam].facilities.training} / 探${G.teams[G.myTeam].facilities.scout} / 医${G.teams[G.myTeam].facilities.medical}</div>
  `;
}

function renderIntlCard() {
  const mod = G.year % 4;
  const map = {
    2: { nm: "WBC (3月開幕前)", desc: "世界一決定戦・トップ代表召集" },
    3: { nm: "アジアプロ野球CS (11月)", desc: "U-24若手主体の国際強化大会" },
    0: { nm: "夏季オリンピック (7-8月中断)", desc: "2021年方式・約3週間リーグ中断" },
    1: { nm: "WBSC プレミア12 (11月)", desc: "世界ランキング上位12カ国決戦" }
  };
  const info = map[mod];
  document.getElementById("right-intl-box").innerHTML = `
    <div style="font-weight:900;color:#1e3a8a;">${G.year}年：${info.nm}</div>
    <div style="font-size:11px;color:#475569;margin-top:2px;">${info.desc}</div>
  `;
}

// =========================================================================
// 日程カレンダー ＆ 早送り
// =========================================================================
function renderCalendar() {
  const seasonOver = G.dayIdx >= G.schedule.length;
  document.getElementById("btn-to-skip").classList.toggle("hidden", seasonOver);
  document.getElementById("btn-go-offseason").classList.toggle("hidden", !seasonOver);
  document.getElementById("news-ticker").textContent = G.news;

  const myT = G.teams[G.myTeam];
  document.getElementById("hud-recent").innerHTML = `<strong>最近5戦：</strong> ${myT.recent.length ? myT.recent.join(" ") : "開幕前"}`;
  const noriCnt = G.players.filter(p => p.teamId === G.myTeam && p.status === "NORI").length;
  const slumpCnt = G.players.filter(p => p.teamId === G.myTeam && (p.status === "SLUMP" || p.status === "FUSHIN")).length;
  document.getElementById("hud-ranks").innerHTML = `<strong>戦績：</strong> ${myT.w}勝 ${myT.l}敗 ${myT.d}分`;
  document.getElementById("hud-alerts").innerHTML = `<strong>状態速報：</strong> 🔥ノリノリ ${noriCnt}名 ／ 🌀スランプ・不振 ${slumpCnt}名`;

  const grid = document.getElementById("cal-grid");
  let html = "";
  for (let offset = 0; offset < 3; offset++) {
    const idx = G.dayIdx + offset;
    if (idx >= G.schedule.length) {
      html += `<div class="cal-col"><div class="cal-date-hdr">全日程終了</div><div class="cal-off">🏆<div style="font-size:13px;">オフシーズンへ</div></div></div>`;
      continue;
    }
    const day = G.schedule[idx];
    html += `<div class="cal-col ${offset===0?"today":""}"><div class="cal-date-hdr">${day.date} (${day.dow})</div>`;
    if (day.isOff) {
      const lbl = day.event === "OLYMPIC" ? "🏅 五輪開催" : day.event === "OLY_BREAK" ? "🏅 五輪中断" : day.event === "ALLSTAR" ? "⭐ 球宴" : "移動日";
      html += `<div class="cal-off">${lbl}</div>`;
    } else {
      html += `<div class="cal-cards">` + day.games.map(g => {
        const isMine = (g.a === G.myTeam || g.h === G.myTeam);
        const aM = TEAMS_META.find(t => t.id === g.a);
        const hM = TEAMS_META.find(t => t.id === g.h);
        return `<div class="match-tile ${isMine?"mine":""}">
          <div class="tile-teams">
            <span style="background:${aM.color};color:${aM.text};border-radius:3px;">${aM.short}</span>
            <span style="background:${hM.color};color:${hM.text};border-radius:3px;">${hM.short}</span>
          </div>
          <div class="tile-info">${g.played ? `<span class="tile-score">${g.aR} - ${g.hR}</span>` : g.stadium.slice(0, 7)}</div>
        </div>`;
      }).join("") + `</div>`;
    }
    html += `</div>`;
  }
  grid.innerHTML = html;
}

function advanceOneDay(forcedSpId = null) {
  if (G.dayIdx >= G.schedule.length) { stopFF(); return null; }
  const day = G.schedule[G.dayIdx];
  let myBox = null;

  if (day.event === "OLYMPIC") {
    showIntlTournament("OLYMPIC");
  }

  if (!day.isOff) {
    day.games.forEach(g => {
      if (!g.played) {
        const isMine = (g.a === G.myTeam || g.h === G.myTeam);
        const box = simulateGame(g, G, isMine ? forcedSpId : null);
        if (isMine) myBox = { game: g, box };
      }
    });
  }
  advanceDailyUpdates(G, day.isOff);
  G.dayIdx++;
  refreshAllUI();
  return myBox;
}

function startFF(days) {
  stopFF();
  let left = days;
  document.getElementById("ff-banner").classList.remove("hidden");
  document.getElementById("btn-ff-stop").classList.remove("hidden");
  FF_TIMER = setInterval(() => {
    if (left <= 0 || G.dayIdx >= G.schedule.length) { stopFF(); return; }
    advanceOneDay();
    left--;
  }, 45);
}

function stopFF() {
  if (FF_TIMER) { clearInterval(FF_TIMER); FF_TIMER = null; }
  document.getElementById("ff-banner").classList.add("hidden");
  document.getElementById("btn-ff-stop").classList.add("hidden");
}

// =========================================================================
// 単場スキップ（試合前確認＆Box Score）
// =========================================================================
function openSkipSetup() {
  if (G.dayIdx >= G.schedule.length) return;
  const day = G.schedule[G.dayIdx];
  if (day.isOff) { advanceOneDay(); return; }
  const myGame = day.games.find(g => g.a === G.myTeam || g.h === G.myTeam);
  if (!myGame) { advanceOneDay(); return; }

  switchTab("skip");
  document.getElementById("skip-setup-box").classList.remove("hidden");
  document.getElementById("skip-result-box").classList.add("hidden");

  const aM = TEAMS_META.find(t => t.id === myGame.a);
  const hM = TEAMS_META.find(t => t.id === myGame.h);
  document.getElementById("skip-title").textContent = `${aM.name} vs ${hM.name}`;
  document.getElementById("skip-sub").textContent = `📅 ${day.date} (${day.dow}) ／ 🏟️ ${myGame.stadium}（DH制）`;

  // スタメン表示
  const myLineup = G.teams[G.myTeam].lineup;
  document.getElementById("skip-order-table").innerHTML = `<table><thead><tr><th>順</th><th>守</th><th>選手名</th><th>調</th><th>打率</th><th>本</th></tr></thead><tbody>` +
    myLineup.map((s, i) => {
      const p = G.players.find(x => x.id === s.id);
      const avg = p.stats.ab > 0 ? (p.stats.h / p.stats.ab).toFixed(3).replace(/^0/,"") : ".---";
      return `<tr><td>${i+1}</td><td><span class="pos-tag ${posClass(s.pos)}">${s.pos}</span></td><td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td><td>${condBadge(p)}</td><td>${avg}</td><td>${p.stats.hr}</td></tr>`;
    }).join("") + `</tbody></table>`;

  // 先発選択（6人ローテ順をデフォルト）
  const myT = G.teams[G.myTeam];
  const spList = G.players.filter(p => p.teamId === G.myTeam && p.isPit && p.is1Gun && !p.isIkusei && p.role === "SP");
  const recSpId = myT.rotation6[myT.rotPtr % myT.rotation6.length];
  document.getElementById("skip-sp-sel").innerHTML = spList.map(p => `<option value="${p.id}" ${p.id===recSpId?"selected":""}>${p.name} (中${p.restDays}日 / 残スタ${Math.round(p.curStam)})</option>`).join("");
  updateSpWarn();

  document.getElementById("skip-pit-table").innerHTML = `<table><thead><tr><th>役</th><th>投手名</th><th>調</th><th>中</th><th>残スタミナ</th></tr></thead><tbody>` +
    G.players.filter(p => p.teamId === G.myTeam && p.isPit && p.is1Gun && !p.isIkusei).map(p => {
      const pct = Math.round((p.curStam / p.stam) * 100);
      const col = pct > 65 ? "#22c55e" : pct > 35 ? "#f59e0b" : "#ef4444";
      return `<tr><td>${p.role}</td><td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td><td>${condBadge(p)}</td><td>${p.restDays}日</td><td><div class="stam-bar"><div class="stam-in" style="width:${pct}%;background:${col};"></div></div>${pct}%</td></tr>`;
    }).join("") + `</tbody></table>`;
}

function updateSpWarn() {
  const sp = G.players.find(x => x.id === document.getElementById("skip-sp-sel").value);
  if (!sp) return;
  const warn = sp.restDays < 5 ? `<span style="color:#dc2626;">⚠️ 中${sp.restDays}日の連投登板（スタミナ不足警告）</span>` : `<span style="color:#16a34a;">✅ 中${sp.restDays}日・万全の先発間隔</span>`;
  document.getElementById("skip-sp-warn").innerHTML = warn;
}

function runSkipMatch() {
  const spId = document.getElementById("skip-sp-sel").value;
  const res = advanceOneDay(spId);
  if (!res) { switchTab("cal"); return; }

  document.getElementById("skip-setup-box").classList.add("hidden");
  document.getElementById("skip-result-box").classList.remove("hidden");

  const { game, box } = res;
  const aM = TEAMS_META.find(t => t.id === game.a);
  const hM = TEAMS_META.find(t => t.id === game.h);
  document.getElementById("res-title").textContent = `試合結果：${aM.short} ${box.aR} - ${box.hR} ${hM.short}`;

  const innCnt = Math.max(box.aLine.length, box.hLine.length);
  let ls = `<table><thead><tr><th>球団</th>`;
  for (let i = 1; i <= innCnt; i++) ls += `<th>${i}</th>`;
  ls += `<th>計</th><th>安</th><th>失</th></tr></thead><tbody>`;
  ls += `<tr><td>${tmPlate(game.a)}</td>` + box.aLine.map(x => `<td>${x}</td>`).join("") + `<td><strong>${box.aR}</strong></td><td>${box.aH}</td><td>${box.aE}</td></tr>`;
  ls += `<tr><td>${tmPlate(game.h)}</td>` + box.hLine.map(x => `<td>${x}</td>`).join("") + `<td><strong>${box.hR}</strong></td><td>${box.hH}</td><td>${box.hE}</td></tr></tbody></table>`;
  document.getElementById("res-linescore").innerHTML = ls;
  document.getElementById("res-meta").innerHTML = `🏟️ ${game.stadium} ／ 💣 本塁打：${box.hrLog.length ? box.hrLog.join("、") : "なし"}`;

  const mkBatTbl = (arr) => `<table><thead><tr><th>守</th><th>選手名</th><th>打数</th><th>安打</th><th>本</th><th>打点</th><th>四球</th><th>三振</th></tr></thead><tbody>` +
    arr.map(r => `<tr><td>${r.pos}</td><td class="p-link" onclick="openPlayerModal('${r.id}')">${r.name}</td><td>${r.ab}</td><td>${r.h}</td><td>${r.hr}</td><td>${r.rbi}</td><td>${r.bb}</td><td>${r.so}</td></tr>`).join("") + `</tbody></table>`;
  const mkPitTbl = (arr) => `<table><thead><tr><th>決</th><th>投手名</th><th>投球回</th><th>球数</th><th>被安</th><th>奪三</th><th>与四</th><th>自責</th></tr></thead><tbody>` +
    arr.map(r => `<tr><td><strong>${r.dec}</strong></td><td class="p-link" onclick="openPlayerModal('${r.id}')">${r.name}</td><td>${fmtInn(r.outs)}</td><td>${r.pitches}</td><td>${r.h}</td><td>${r.so}</td><td>${r.bb}</td><td>${r.er}</td></tr>`).join("") + `</tbody></table>`;

  document.getElementById("res-a-bat-h").textContent = `${aM.short} 打撃成績`;
  document.getElementById("res-a-bat").innerHTML = mkBatTbl(box.aBat);
  document.getElementById("res-a-pit-h").textContent = `${aM.short} 投手成績`;
  document.getElementById("res-a-pit").innerHTML = mkPitTbl(box.aPit);
  document.getElementById("res-h-bat-h").textContent = `${hM.short} 打撃成績`;
  document.getElementById("res-h-bat").innerHTML = mkBatTbl(box.hBat);
  document.getElementById("res-h-pit-h").textContent = `${hM.short} 投手成績`;
  document.getElementById("res-h-pit").innerHTML = mkPitTbl(box.hPit);
}

// =========================================================================
// 監督采配（原版2カラム打順変更・6人ローテ・勝利の方程式・戦術方針）
// =========================================================================
function setSaihaiSub(sub) {
  SAIHAI_SUB = sub;
  ["order","pit","tactic"].forEach(s => {
    document.getElementById(`sh-panel-${s}`).classList.toggle("hidden", s !== sub);
    const btn = document.getElementById(`sh-tab-${s}`);
    btn.className = `pw-btn ${s===sub?"gold":"sec"} sm`;
  });
  renderSaihai();
}

function renderSaihai() {
  const myT = G.teams[G.myTeam];
  const myPlayers = G.players.filter(p => p.teamId === G.myTeam && p.is1Gun && !p.isIkusei);

  if (SAIHAI_SUB === "order") {
    const starterIds = new Set(myT.lineup.map(x => x.id));
    document.getElementById("saihai-starters").innerHTML = myT.lineup.map((slot, idx) => {
      const p = G.players.find(x => x.id === slot.id);
      const isSel = SELECTED_ORDER_SLOT && SELECTED_ORDER_SLOT.type === "starter" && SELECTED_ORDER_SLOT.idx === idx;
      const ef = getEffectiveFielding(p, slot.pos);
      const avg = p.stats.ab > 0 ? (p.stats.h / p.stats.ab).toFixed(3).replace(/^0/,"") : ".---";
      return `<div class="order-row ${isSel?"selected":""}" onclick="clickOrderSlot('starter', ${idx}, '${p.id}')">
        <div class="flex">
          <span class="ord-num">${idx+1}</span>
          <select class="pw-sel sm" onclick="event.stopPropagation()" onchange="changeSlotPos(${idx}, this.value)">
            ${ALL_POS_LIST.map(pos => `<option value="${pos}" ${pos===slot.pos?"selected":""}>${pos}</option>`).join("")}
          </select>
          <strong class="p-link" onclick="event.stopPropagation();openPlayerModal('${p.id}')">${p.name}</strong>
          ${condBadge(p)}
          ${slot.pos!=="DH" && ef.apt==="G" ? `<span class="st-badge st-fushin">適性G!</span>` : ""}
        </div>
        <div class="flex">
          <span class="ord-stats-mini">弾${p.tr} ${rkBadge(p.mt)}${rkBadge(p.pw)}${rkBadge(p.sp)}${rkBadge(p.fld)} | ${avg} ${p.stats.hr}本</span>
          <button class="pw-btn ${p.locked?"gold":"sec"} sm" onclick="event.stopPropagation();toggleLock('${p.id}')">${p.locked?"🔒":"🔓"}</button>
        </div>
      </div>`;
    }).join("");

    const bench = myPlayers.filter(p => !p.isPit && !starterIds.has(p.id));
    document.getElementById("saihai-bench").innerHTML = bench.map((p, idx) => {
      const isSel = SELECTED_ORDER_SLOT && SELECTED_ORDER_SLOT.type === "bench" && SELECTED_ORDER_SLOT.id === p.id;
      return `<div class="order-row ${isSel?"selected":""}" onclick="clickOrderSlot('bench', ${idx}, '${p.id}')">
        <div class="flex">
          <span class="pos-tag ${posClass(p.pos)}">${p.pos}</span>
          <strong class="p-link" onclick="event.stopPropagation();openPlayerModal('${p.id}')">${p.name}</strong>
          ${condBadge(p)}
        </div>
        <div class="flex">
          <select class="pw-sel sm" onclick="event.stopPropagation()" onchange="setBenchRole('${p.id}', this.value)">
            <option value="NONE" ${p.benchRole==="NONE"?"selected":""}>控え</option>
            <option value="PH" ${p.benchRole==="PH"?"selected":""}>代打の切り札</option>
            <option value="PR" ${p.benchRole==="PR"?"selected":""}>代走要員</option>
            <option value="DEF" ${p.benchRole==="DEF"?"selected":""}>守備固め</option>
          </select>
          <span class="ord-stats-mini">${rkBadge(p.mt)}${rkBadge(p.pw)}${rkBadge(p.sp)}</span>
        </div>
      </div>`;
    }).join("") || `<div class="pad-md sub-txt">控え野手がいません（二軍から昇格してください）。</div>`;
  } else if (SAIHAI_SUB === "pit") {
    document.getElementById("chk-no-3consec").checked = myT.tactics.no3Consec;
    document.getElementById("rot-interval-sel").value = String(myT.tactics.rotInterval);

    document.getElementById("saihai-rot-list").innerHTML = `<table><thead><tr><th>番手</th><th>投手名</th><th>調</th><th>最速</th><th>制球</th><th>スタ</th><th>中</th></tr></thead><tbody>` +
      myT.rotation6.map((pid, i) => {
        const p = G.players.find(x => x.id === pid);
        if (!p) return "";
        return `<tr><td><strong>${i+1}番手</strong></td><td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td><td>${condBadge(p)}</td><td>${p.vel}</td><td>${rkBadge(p.ctrl)}${p.ctrl}</td><td>${rkBadge(p.stam)}${p.stam}</td><td>${p.restDays}日</td></tr>`;
      }).join("") + `</tbody></table>`;

    const rps = myPlayers.filter(p => p.isPit && p.role !== "SP");
    document.getElementById("saihai-bullpen-list").innerHTML = `<table><thead><tr><th>投手名</th><th>調</th><th>役割（勝利の方程式）</th><th>最速</th><th>残スタ</th></tr></thead><tbody>` +
      rps.map(p => `<tr>
        <td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td>
        <td>${condBadge(p)}</td>
        <td><select class="pw-sel sm" onchange="setPitRole('${p.id}', this.value)">
          <option value="CL" ${p.role==="CL"?"selected":""}>守護神（抑え）</option>
          <option value="SU" ${p.role==="SU"?"selected":""}>勝利の方程式（7-8回）</option>
          <option value="MR" ${p.role==="MR"?"selected":""}>ビハインド・中継ぎ</option>
        </select></td>
        <td>${p.vel}</td><td>${Math.round(p.curStam)}/${p.stam}</td>
      </tr>`).join("") + `</tbody></table>`;
  } else {
    document.getElementById("tac-atk-plan").value = myT.tactics.atkPlan;
    document.getElementById("tac-steal").value = myT.tactics.steal;
    document.getElementById("tac-bunt").value = myT.tactics.bunt;
    document.getElementById("tac-pit-plan").value = myT.tactics.pitPlan;
    document.getElementById("tac-defsub").value = myT.tactics.defSub;
  }
}

function clickOrderSlot(type, idx, id) {
  const p = G.players.find(x => x.id === id);
  document.getElementById("order-compare-bar").innerHTML = `
    <strong>選択中：${p.name}</strong> (${p.pos} / ${p.bt}) ${condBadge(p)} ｜
    ミート:${rkBadge(p.mt)}${p.mt} パワー:${rkBadge(p.pw)}${p.pw} 走力:${rkBadge(p.sp)}${p.sp} 守備:${rkBadge(p.fld)}${p.fld} 捕球:${rkBadge(p.err)}${p.err} ｜
    特能: ${p.toku.join("・") || "なし"}`;

  if (!SELECTED_ORDER_SLOT) {
    SELECTED_ORDER_SLOT = { type, idx, id };
    renderSaihai();
    return;
  }
  const prev = SELECTED_ORDER_SLOT;
  const myT = G.teams[G.myTeam];
  if (prev.type === "starter" && type === "starter") {
    const tmp = myT.lineup[prev.idx];
    myT.lineup[prev.idx] = myT.lineup[idx];
    myT.lineup[idx] = tmp;
  } else if (prev.type === "starter" && type === "bench") {
    myT.lineup[prev.idx].id = id;
  } else if (prev.type === "bench" && type === "starter") {
    myT.lineup[idx].id = prev.id;
  }
  SELECTED_ORDER_SLOT = null;
  renderSaihai();
}

function changeSlotPos(idx, newPos) {
  G.teams[G.myTeam].lineup[idx].pos = newPos;
  renderSaihai();
}
function toggleLock(pid) {
  const p = G.players.find(x => x.id === pid);
  if (p) p.locked = !p.locked;
  renderSaihai();
}
function setBenchRole(pid, role) {
  const p = G.players.find(x => x.id === pid);
  if (p) p.benchRole = role;
}
function setPitRole(pid, role) {
  const p = G.players.find(x => x.id === pid);
  if (p) p.role = role;
}
function autoOptimizeLineup() {
  const myT = G.teams[G.myTeam];
  const tp = G.players.filter(p => p.teamId === G.myTeam);
  myT.lineup = buildSabermetricLineup(tp, myT.lineup);
  renderSaihai();
}
function saveSaihaiTactics() {
  const t = G.teams[G.myTeam].tactics;
  t.atkPlan = document.getElementById("tac-atk-plan").value;
  t.steal = document.getElementById("tac-steal").value;
  t.bunt = document.getElementById("tac-bunt").value;
  t.pitPlan = document.getElementById("tac-pit-plan").value;
  t.defSub = document.getElementById("tac-defsub").value;
  t.no3Consec = document.getElementById("chk-no-3consec").checked;
  t.rotInterval = Number(document.getElementById("rot-interval-sel").value);
}

// =========================================================================
// 独立「練習設定 ＆ 球団設備投資」
// =========================================================================
function renderTraining() {
  const myT = G.teams[G.myTeam];
  document.getElementById("team-train-plan").value = myT.trainPlan;

  const facDefs = [
    { key: "training", title: "🏋️ 練習設備", desc: "全選手の練習成長速度UP" },
    { key: "scout",    title: "🔭 スカウト網", desc: "ドラフト調査率＆新外国人品質UP" },
    { key: "medical",  title: "🏥 メディカル班", desc: "疲労回復加速＆スランプ・不振抑止" }
  ];
  document.getElementById("facility-cards").innerHTML = facDefs.map(f => {
    const lv = myT.facilities[f.key];
    const cost = lv * 35000;
    return `<div class="fac-card">
      <div class="flex between"><strong>${f.title}</strong><span class="pill-blue">Lv.${lv} / 5</span></div>
      <div class="sub-txt" style="margin:4px 0 8px;">${f.desc}</div>
      <button class="pw-btn green sm" ${lv>=5?"disabled":""} onclick="upgradeFacility('${f.key}')">${lv>=5?"MAX達成":`強化 (${cost.toLocaleString()} P)`}</button>
    </div>`;
  }).join("");

  const list = G.players.filter(p => p.teamId === G.myTeam);
  document.getElementById("train-player-body").innerHTML = list.map(p => {
    const opts = p.isPit
      ? [["AUTO","おまかせ"],["vel","球速アップ"],["ctrl","コントロール"],["stam","スタミナ"]]
      : [["AUTO","おまかせ"],["mt","ミート"],["pw","パワー"],["sp","走力"],["fld","守備力"],["err","捕球"]];
    return `<tr>
      <td><button class="pw-btn ${p.isFocus?"gold":"sec"} sm" onclick="toggleFocusTrain('${p.id}')">${p.isFocus?"★":"☆"}</button></td>
      <td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name} ${p.isIkusei?"<small>(育)</small>":""}</td>
      <td><span class="pos-tag ${posClass(p.pos)}">${p.pos}</span></td>
      <td>${p.age}</td><td>${p.gType}</td><td>${condBadge(p)}</td>
      <td><select class="pw-sel sm" onchange="setTrainMenu('${p.id}', this.value)">${opts.map(o => `<option value="${o[0]}" ${p.trainMenu===o[0]?"selected":""}>${o[1]}</option>`).join("")}</select></td>
      <td><div class="stam-bar"><div class="stam-in" style="width:${Math.min(100,Math.round(p.trainProg))}%;background:#3b82f6;"></div></div>${Math.round(p.trainProg)}%</td>
    </tr>`;
  }).join("");
}

function saveTeamTrainPlan() { G.teams[G.myTeam].trainPlan = document.getElementById("team-train-plan").value; }
function setTrainMenu(pid, val) { const p = G.players.find(x => x.id === pid); if (p) p.trainMenu = val; }
function toggleFocusTrain(pid) {
  const p = G.players.find(x => x.id === pid);
  if (!p) return;
  if (!p.isFocus && G.players.filter(x => x.teamId === G.myTeam && x.isFocus).length >= 3) {
    alert("重点強化枠（★）は最大3名までです。");
    return;
  }
  p.isFocus = !p.isFocus;
  renderTraining();
}
function upgradeFacility(key) {
  const myT = G.teams[G.myTeam];
  const cost = myT.facilities[key] * 35000;
  if (myT.funds < cost) { alert("資金(P)が不足しています。"); return; }
  myT.funds -= cost;
  myT.facilities[key]++;
  refreshAllUI();
  renderTraining();
}

// =========================================================================
// 一二軍入替 ＆ 支配下70人枠・育成登録（7月31日期限）
// =========================================================================
function isPastJuly31() {
  const day = G.schedule[Math.min(G.dayIdx, G.schedule.length - 1)];
  const m = Number(day.date.split("/")[1]);
  return m >= 8;
}

function renderFarm() {
  const allMy = G.players.filter(p => p.teamId === G.myTeam);
  const g1 = allMy.filter(p => p.is1Gun && !p.isIkusei);
  const g2 = allMy.filter(p => !p.is1Gun && !p.isIkusei);
  const iku = allMy.filter(p => p.isIkusei);
  const past = isPastJuly31();

  document.getElementById("farm-quota-bar").textContent = `一軍登録：${g1.length}/31名 ｜ 支配下計：${g1.length + g2.length + 40}/70名 ｜ 育成枠：${iku.length}名`;
  document.getElementById("farm-deadline-badge").textContent = past ? "⛔ 支配下登録期限(7/31)終了" : "✅ 支配下登録可能（〜7/31）";

  const mkRow = (p, btnHtml) => `<tr><td>${p.num}</td><td><span class="pos-tag ${posClass(p.pos)}">${p.pos}</span></td><td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td><td>${condBadge(p)}</td><td>${btnHtml}</td></tr>`;
  document.getElementById("tbl-1gun").innerHTML = `<thead><tr><th>番</th><th>守</th><th>選手名</th><th>調</th><th>操作</th></tr></thead><tbody>` +
    g1.map(p => mkRow(p, `<button class="pw-btn sec sm" onclick="moveSquad('${p.id}', false)">抹消 ➔</button>`)).join("") + `</tbody>`;
  document.getElementById("tbl-2gun").innerHTML = `<thead><tr><th>番</th><th>守</th><th>選手名</th><th>調</th><th>操作</th></tr></thead><tbody>` +
    g2.map(p => mkRow(p, `<button class="pw-btn blue sm" onclick="moveSquad('${p.id}', true)">⬅ 昇格</button>`)).join("") + `</tbody>`;
  document.getElementById("tbl-ikusei").innerHTML = `<thead><tr><th>3桁番</th><th>守</th><th>選手名</th><th>調</th><th>支配下登録 (500 P)</th></tr></thead><tbody>` +
    iku.map(p => mkRow(p, `<button class="pw-btn green sm" ${past?"disabled":""} onclick="promoteIkusei('${p.id}')">⬆ 支配下登録</button>`)).join("") + `</tbody>`;
}

function moveSquad(pid, to1Gun) {
  const p = G.players.find(x => x.id === pid);
  if (!p) return;
  if (to1Gun && G.players.filter(x => x.teamId === G.myTeam && x.is1Gun && !x.isIkusei).length >= 31) {
    alert("一軍登録上限（31名）に達しています。先に誰かを抹消してください。");
    return;
  }
  p.is1Gun = to1Gun;
  const myT = G.teams[G.myTeam];
  const tp = G.players.filter(x => x.teamId === G.myTeam);
  myT.lineup = buildSabermetricLineup(tp, myT.lineup);
  myT.rotation6 = buildRotation6(tp);
  renderFarm();
}

function promoteIkusei(pid) {
  if (isPastJuly31()) { alert("7月31日の支配下登録期限を過ぎています。"); return; }
  const p = G.players.find(x => x.id === pid);
  const myT = G.teams[G.myTeam];
  if (!p || myT.funds < 500) return;
  myT.funds -= 500;
  p.isIkusei = false;
  p.num = String(60 + Math.floor(Math.random() * 35));
  G.news = `🎉 育成の${p.name}が支配下選手登録（背番号${p.num}）を勝ち取りました！`;
  refreshAllUI();
  renderFarm();
}

// =========================================================================
// 新戦力・補強（ドラフト調査・新外国人・自由契約・トレード）
// =========================================================================
function setAcqTab(sub) {
  ["draft","foreign","fa","trade"].forEach(s => {
    document.getElementById(`acq-panel-${s}`).classList.toggle("hidden", s !== sub);
    document.getElementById(`acq-sub-${s}`).className = `pw-btn ${s===sub?"gold":"sec"} sm`;
  });
  renderAcquire();
}

function renderAcquire() {
  const past = isPastJuly31();
  // ドラフト調査
  document.getElementById("draft-status-bar").textContent = `スカウト網Lv.${G.teams[G.myTeam].facilities.scout}：事前調査を行うと隠し能力と「2026入団拒否条件」が判明します（調査費 1,000 P）。`;
  document.getElementById("draft-list-body").innerHTML = G.draftPool.map(d => {
    const rev = d.scoutPct >= 60;
    const evalTxt = rev ? (d.isPit ? `最速${d.vel} / 制${toRank(d.ctrl)} / ス${toRank(d.stam)}` : `ミ${toRank(d.mt)} / パ${toRank(d.pw)} / 走${toRank(d.sp)}`) : `評価 ${d.tier} (?)`;
    const refTxt = d.scoutPct >= 80 ? `<strong style="color:${d.refuse==="なし"?"#16a34a":"#dc2626"};">${d.refuse}</strong>` : "未判明";
    return `<tr><td><strong>${d.name}</strong></td><td>${d.cat}</td><td>${d.pos}</td><td>${d.age}</td><td>${d.scoutPct}%</td><td>${evalTxt}</td><td>${refTxt}</td>
      <td><button class="pw-btn blue sm" ${d.scoutPct>=100?"disabled":""} onclick="scoutDraft('${d.id}')">調査</button></td></tr>`;
  }).join("");

  // 新外国人
  document.getElementById("foreign-list-body").innerHTML = G.foreignPool.map(f => `<tr>
    <td><strong>${f.name}</strong></td><td>${f.pos}</td><td>${f.bt}</td><td>${f.age}</td>
    <td>${f.isPit ? `最速${f.vel} 制${f.ctrl}` : `ミ${f.mt} パ${f.pw}`}</td>
    <td>${f.toku.join("・")}</td><td>${f.cost.toLocaleString()}</td>
    <td><button class="pw-btn green sm" ${past?"disabled":""} onclick="signForeign('${f.id}')">獲得</button></td></tr>`).join("");

  // 自由契約
  document.getElementById("fa-list-body").innerHTML = G.freeAgents.map(p => `<tr>
    <td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td><td>${p.pos}</td><td>${p.bt}</td><td>${p.age}</td>
    <td>${p.isPit ? `最速${p.vel} 制${p.ctrl}` : `ミ${p.mt} パ${p.pw}`}</td><td>${p.toku.join("・")}</td><td>${p.salary.toLocaleString()}</td>
    <td><button class="pw-btn green sm" ${past?"disabled":""} onclick="signFA('${p.id}')">獲得</button></td></tr>`).join("") || `<tr><td colspan="8" style="text-align:center;">現在、自由契約選手はいません（オフシーズンの戦力外通告で追加されます）。</td></tr>`;

  renderTradePlayers();
}

function scoutDraft(id) {
  const d = G.draftPool.find(x => x.id === id);
  const myT = G.teams[G.myTeam];
  if (!d || myT.funds < 1000) return;
  myT.funds -= 1000;
  d.scoutPct = Math.min(100, d.scoutPct + 30 + myT.facilities.scout * 8);
  refreshAllUI();
  renderAcquire();
}

function scoutForeigners() {
  const myT = G.teams[G.myTeam];
  if (myT.funds < 5000) { alert("資金が不足しています。"); return; }
  myT.funds -= 5000;
  G.foreignPool = generateForeignPool(G.year + Math.floor(Math.random() * 100));
  refreshAllUI();
  renderAcquire();
}

function signForeign(fid) {
  if (isPastJuly31()) return;
  const idx = G.foreignPool.findIndex(x => x.id === fid);
  if (idx < 0) return;
  const f = G.foreignPool[idx];
  const myT = G.teams[G.myTeam];
  if (myT.funds < f.cost) { alert("資金が不足しています。"); return; }
  myT.funds -= f.cost;
  const np = f.isPit
    ? mkPit(G.myTeam, 97, f.name, f.stam >= 65 ? "SP" : "SU", f.bt, f.age, f.vel, f.ctrl, f.stam, null, f.toku, f.cost)
    : mkBat(G.myTeam, 98, f.name, f.pos, {}, f.bt, f.age, 3, f.mt, f.pw, f.sp, 68, f.fld, 58, f.toku, f.cost);
  G.players.push(np);
  G.foreignPool.splice(idx, 1);
  G.news = `✈️ 新外国人 ${np.name} を獲得しました！`;
  refreshAllUI();
  renderAcquire();
}

function signFA(pid) {
  const idx = G.freeAgents.findIndex(x => x.id === pid);
  if (idx < 0) return;
  const p = G.freeAgents[idx];
  p.teamId = G.myTeam; p.is1Gun = false;
  G.players.push(p);
  G.freeAgents.splice(idx, 1);
  refreshAllUI();
  renderAcquire();
}

function renderTradePlayers() {
  const oppTid = document.getElementById("trade-opp-team").value;
  const oppList = G.players.filter(p => p.teamId === oppTid && !p.isIkusei);
  const myList = G.players.filter(p => p.teamId === G.myTeam && !p.isIkusei);
  document.getElementById("trade-opp-player").innerHTML = oppList.map(p => `<option value="${p.id}">${p.pos} ${p.name} (${p.age}歳)</option>`).join("");
  document.getElementById("trade-my-player").innerHTML = myList.map(p => `<option value="${p.id}">${p.pos} ${p.name} (${p.age}歳)</option>`).join("");
  updateTradeProb();
}

function updateTradeProb() {
  const op = G.players.find(x => x.id === document.getElementById("trade-opp-player").value);
  const mp = G.players.find(x => x.id === document.getElementById("trade-my-player").value);
  const cash = Number(document.getElementById("trade-cash").value) || 0;
  if (!op || !mp) return;
  const val = p => (p.isPit ? (p.vel + p.ctrl + p.stam) : (p.mt + p.pw + p.sp + p.fld)) - (p.age - 25) * 3;
  const diff = (val(mp) + cash / 500) - val(op);
  const prob = Math.min(95, Math.max(5, Math.round(50 + diff * 1.4)));
  document.getElementById("trade-prob-box").innerHTML = `トレード成立見込み：<strong>${prob}%</strong>`;
}

function executeTrade() {
  if (isPastJuly31()) { alert("7月31日のトレード期限を過ぎています。"); return; }
  const op = G.players.find(x => x.id === document.getElementById("trade-opp-player").value);
  const mp = G.players.find(x => x.id === document.getElementById("trade-my-player").value);
  const cash = Number(document.getElementById("trade-cash").value) || 0;
  if (!op || !mp || G.teams[G.myTeam].funds < cash) return;
  const val = p => (p.isPit ? (p.vel + p.ctrl + p.stam) : (p.mt + p.pw + p.sp + p.fld)) - (p.age - 25) * 3;
  const prob = Math.min(95, Math.max(5, Math.round(50 + ((val(mp) + cash / 500) - val(op)) * 1.4)));
  if (Math.random() * 100 < prob) {
    G.teams[G.myTeam].funds -= cash;
    const oppTid = op.teamId;
    op.teamId = G.myTeam; mp.teamId = oppTid;
    op.is1Gun = true; mp.is1Gun = true;
    G.news = `🔄 電撃トレード成立！${mp.name} ⇔ ${op.name}`;
    alert(`トレード成立！${op.name} が入団しました。`);
    refreshAllUI();
    renderAcquire();
  } else {
    alert("相手球団からトレードを断られました。");
  }
}

// =========================================================================
// 記録室（打撃・投手・守備指標[TZR/POS Adj/Def/FRM/BLK]・リアルWAR・名球会）
// =========================================================================
function setRecTab(t) {
  REC_TAB = t;
  ["bat","pit","def","hof"].forEach(k => document.getElementById(`rec-tab-${k}`).className = `pw-btn ${k===t?"gold":"sec"} sm`);
  document.getElementById("rec-sub-btns").classList.toggle("hidden", t === "def" || t === "hof");
  document.getElementById("def-filter-ui").classList.toggle("hidden", t !== "def");
  REC_SORT = { col: t === "def" ? "def" : "war", asc: false };
  renderRecords();
}
function setRecSub(s) {
  REC_SUB = s;
  document.getElementById("rec-sub-basic").className = `pw-btn ${s==="basic"?"blue":"sec"} sm`;
  document.getElementById("rec-sub-adv").className = `pw-btn ${s==="adv"?"blue":"sec"} sm`;
  renderRecords();
}
function setMinInn(v) {
  DEF_MIN_INN = Number(v);
  document.getElementById("min-inn-slider").value = v;
  document.getElementById("min-inn-val").textContent = `${v} +`;
  renderRecords();
}
function sortRec(col) {
  if (REC_SORT.col === col) REC_SORT.asc = !REC_SORT.asc;
  else { REC_SORT.col = col; REC_SORT.asc = false; }
  renderRecords();
}

function renderRecords() {
  const lgF = document.getElementById("rec-lg-filter").value;
  const filterTeam = (tid) => {
    if (lgF === "ALL") return true;
    if (lgF === "MINE") return tid === G.myTeam;
    return TEAMS_META.find(m => m.id === tid).lg === lgF;
  };

  const thead = document.getElementById("rec-thead");
  const tbody = document.getElementById("rec-tbody");

  if (REC_TAB === "bat") {
    const rows = G.players.filter(p => !p.isPit && filterTeam(p.teamId) && p.stats.pa > 0).map(p => ({ p, s: p.stats, sb: calcBatterSaber(p) }));
    rows.sort((a, b) => {
      const gv = (x, c) => (c in x.s) ? x.s[c] : (x.sb[c] || 0);
      return REC_SORT.asc ? gv(a, REC_SORT.col) - gv(b, REC_SORT.col) : gv(b, REC_SORT.col) - gv(a, REC_SORT.col);
    });
    if (REC_SUB === "basic") {
      thead.innerHTML = `<tr><th>球団</th><th>選手名</th><th onclick="sortRec('pa')">打席</th><th onclick="sortRec('avg')">打率</th><th onclick="sortRec('h')">安打</th><th onclick="sortRec('hr')">本塁打</th><th onclick="sortRec('rbi')">打点</th><th onclick="sortRec('sb')">盗塁</th><th onclick="sortRec('bb')">四球</th><th onclick="sortRec('ops')">OPS</th></tr>`;
      tbody.innerHTML = rows.slice(0, 60).map(x => `<tr><td>${tmPlate(x.p.teamId)}</td><td class="p-link" onclick="openPlayerModal('${x.p.id}')">${x.p.name}</td><td>${x.s.pa}</td><td><strong>${x.sb.avg.toFixed(3).replace(/^0/,"")}</strong></td><td>${x.s.h}</td><td>${x.s.hr}</td><td>${x.s.rbi}</td><td>${x.s.sb}</td><td>${x.s.bb}</td><td>${x.sb.ops.toFixed(3)}</td></tr>`).join("");
    } else {
      thead.innerHTML = `<tr><th>球団</th><th>選手名</th><th onclick="sortRec('pa')">打席</th><th onclick="sortRec('woba')">wOBA</th><th onclick="sortRec('wRCplus')">wRC+</th><th onclick="sortRec('wRAA')">wRAA</th><th onclick="sortRec('bsr')">BsR</th><th onclick="sortRec('def')">Def(TZR+POS)</th><th onclick="sortRec('war')">WAR</th></tr>`;
      tbody.innerHTML = rows.slice(0, 60).map(x => `<tr><td>${tmPlate(x.p.teamId)}</td><td class="p-link" onclick="openPlayerModal('${x.p.id}')">${x.p.name}</td><td>${x.s.pa}</td><td>${x.sb.woba.toFixed(3)}</td><td><strong>${x.sb.wRCplus}</strong></td><td>${x.sb.wRAA.toFixed(1)}</td><td>${x.sb.bsr.toFixed(1)}</td><td style="color:${x.sb.def<0?"#dc2626":"#16a34a"};font-weight:900;">${x.sb.def.toFixed(1)}</td><td><strong style="color:#1d4ed8;">${x.sb.war.toFixed(2)}</strong></td></tr>`).join("");
    }
  } else if (REC_TAB === "pit") {
    const rows = G.players.filter(p => p.isPit && filterTeam(p.teamId) && p.stats.outs > 0).map(p => ({ p, s: p.stats, sb: calcPitcherSaber(p) }));
    rows.sort((a, b) => {
      const gv = (x, c) => (c in x.s) ? x.s[c] : (x.sb[c] || 0);
      return REC_SORT.asc ? gv(a, REC_SORT.col) - gv(b, REC_SORT.col) : gv(b, REC_SORT.col) - gv(a, REC_SORT.col);
    });
    if (REC_SUB === "basic") {
      thead.innerHTML = `<tr><th>球団</th><th>投手名</th><th onclick="sortRec('pg')">登板</th><th onclick="sortRec('w')">勝</th><th onclick="sortRec('l')">敗</th><th onclick="sortRec('sv')">S</th><th onclick="sortRec('outs')">投球回</th><th onclick="sortRec('era')">防御率</th><th onclick="sortRec('soa')">奪三振</th><th onclick="sortRec('whip')">WHIP</th></tr>`;
      tbody.innerHTML = rows.slice(0, 60).map(x => `<tr><td>${tmPlate(x.p.teamId)}</td><td class="p-link" onclick="openPlayerModal('${x.p.id}')">${x.p.name}</td><td>${x.s.pg}</td><td>${x.s.w}</td><td>${x.s.l}</td><td>${x.s.sv}</td><td>${fmtInn(x.s.outs)}</td><td><strong>${x.sb.era.toFixed(2)}</strong></td><td>${x.s.soa}</td><td>${x.sb.whip.toFixed(2)}</td></tr>`).join("");
    } else {
      thead.innerHTML = `<tr><th>球団</th><th>投手名</th><th onclick="sortRec('outs')">投球回</th><th onclick="sortRec('era')">ERA</th><th onclick="sortRec('fip')">FIP</th><th onclick="sortRec('k9')">K/9</th><th onclick="sortRec('bb9')">BB/9</th><th onclick="sortRec('war')">fWAR</th></tr>`;
      tbody.innerHTML = rows.slice(0, 60).map(x => `<tr><td>${tmPlate(x.p.teamId)}</td><td class="p-link" onclick="openPlayerModal('${x.p.id}')">${x.p.name}</td><td>${fmtInn(x.s.outs)}</td><td>${x.sb.era.toFixed(2)}</td><td><strong>${x.sb.fip.toFixed(2)}</strong></td><td>${x.sb.k9.toFixed(2)}</td><td>${x.sb.bb9.toFixed(2)}</td><td><strong style="color:#1d4ed8;">${x.sb.war.toFixed(2)}</strong></td></tr>`).join("");
    }
  } else if (REC_TAB === "def") {
    // 守備位置フィルターボタン
    document.getElementById("def-pos-pills").innerHTML = ["ALL", ...ALL_POS_LIST].map(pos =>
      `<button class="pos-pill ${DEF_POS_FILTER===pos?"active":""}" onclick="DEF_POS_FILTER='${pos}';renderRecords()">${pos}</button>`
    ).join("");
    const q = (document.getElementById("def-search").value || "").trim();
    const rows = [];
    G.players.filter(p => !p.isPit && filterTeam(p.teamId)).forEach(p => {
      if (q && !p.name.includes(q)) return;
      Object.keys(p.stats.defByPos).forEach(pos => {
        if (DEF_POS_FILTER !== "ALL" && DEF_POS_FILTER !== pos) return;
        const d = p.stats.defByPos[pos];
        if (d.inn < DEF_MIN_INN || d.inn === 0) return;
        const tzr = pos === "DH" ? 0 : (d.rngR + d.errR + d.dpr + d.arm + d.frm + d.blk);
        const posAdj = (POS_ADJ_1350[pos] || 0) * (d.inn / 1350);
        const def = tzr + posAdj;
        rows.push({ p, pos, d, tzr, posAdj, def });
      });
    });
    rows.sort((a, b) => (b[REC_SORT.col] || 0) - (a[REC_SORT.col] || 0));
    thead.innerHTML = `<tr><th>球団</th><th>選手名</th><th>守</th><th onclick="sortRec('inn')">Inn</th><th>RngR</th><th>ErrR</th><th>DPR</th><th>ARM</th><th>FRM</th><th>BLK</th><th onclick="sortRec('tzr')">TZR</th><th onclick="sortRec('posAdj')">POS Adj</th><th onclick="sortRec('def')">Def(総合)</th></tr>`;
    tbody.innerHTML = rows.slice(0, 80).map(r => `<tr>
      <td>${tmPlate(r.p.teamId)}</td><td class="p-link" onclick="openPlayerModal('${r.p.id}')">${r.p.name}</td><td><span class="pos-tag ${posClass(r.pos)}">${r.pos}</span></td>
      <td>${r.d.inn}</td><td>${r.d.rngR.toFixed(1)}</td><td>${r.d.errR.toFixed(1)}</td><td>${r.d.dpr.toFixed(1)}</td><td>${r.d.arm.toFixed(1)}</td><td>${r.d.frm.toFixed(1)}</td><td>${r.d.blk.toFixed(1)}</td>
      <td><strong>${r.tzr.toFixed(1)}</strong></td><td style="color:${r.posAdj<0?"#dc2626":"#16a34a"};">${r.posAdj.toFixed(1)}</td>
      <td style="color:${r.def<0?"#dc2626":"#16a34a"};font-weight:900;">${r.def.toFixed(1)}</td></tr>`).join("");
  } else {
    // 通算・名球会
    thead.innerHTML = `<tr><th>球団</th><th>選手名</th><th>通算安打</th><th>通算本塁打</th><th>通算勝利</th><th>通算セーブ</th><th>通算WAR</th><th>殿堂・称号</th></tr>`;
    const all = [...G.players, ...G.hofList].sort((a, b) => (b.career.war + (b.isPit ? calcPitcherSaber(b).war : calcBatterSaber(b).war)) - (a.career.war + (a.isPit ? calcPitcherSaber(a).war : calcBatterSaber(a).war)));
    tbody.innerHTML = all.slice(0, 40).map(p => {
      const curWar = p.isPit ? calcPitcherSaber(p).war : calcBatterSaber(p).war;
      const totH = p.career.h + p.stats.h, totHR = p.career.hr + p.stats.hr, totW = p.career.w + p.stats.w, totSV = p.career.sv + p.stats.sv;
      const hof = (totH >= 2000 || totW >= 200 || totSV >= 250) ? "🏛️ 名球会資格" : (p.career.awards.length ? p.career.awards.join("・") : "-");
      return `<tr><td>${tmPlate(p.teamId)}</td><td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}</td><td>${totH}</td><td>${totHR}</td><td>${totW}</td><td>${totSV}</td><td><strong>${(p.career.war + curWar).toFixed(1)}</strong></td><td>${hof}</td></tr>`;
    }).join("");
  }
}

function downloadDefenseCSV() {
  let csv = "Team,Player,Pos,Inn,TZR,POS_Adj,Def\n";
  G.players.filter(p => !p.isPit).forEach(p => {
    Object.keys(p.stats.defByPos).forEach(pos => {
      const d = p.stats.defByPos[pos];
      if (d.inn <= 0) return;
      const tzr = pos === "DH" ? 0 : (d.rngR + d.errR + d.dpr + d.arm + d.frm + d.blk);
      const posAdj = (POS_ADJ_1350[pos] || 0) * (d.inn / 1350);
      csv += `${p.teamId},${p.name},${pos},${d.inn},${tzr.toFixed(1)},${posAdj.toFixed(1)},${(tzr+posAdj).toFixed(1)}\n`;
    });
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `npb_defense_${G.year}.csv`;
  a.click();
}

// =========================================================================
// 12球団データ名鑑
// =========================================================================
function renderRoster() {
  const tid = document.getElementById("ros-team-sel").value;
  const list = G.players.filter(p => p.teamId === tid);
  document.getElementById("ros-bat-body").innerHTML = list.filter(p => !p.isPit).map(p => `<tr>
    <td>${p.num}</td><td><span class="pos-tag ${posClass(p.pos)}">${p.pos}</span></td>
    <td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}${p.isIkusei?"<small>(育)</small>":""}</td>
    <td>${condBadge(p)}</td><td>${p.bt}</td><td>${p.age}</td><td>${p.tr}</td>
    <td>${rkBadge(p.mt)}${p.mt}</td><td>${rkBadge(p.pw)}${p.pw}</td><td>${rkBadge(p.sp)}${p.sp}</td>
    <td>${rkBadge(p.arm)}${p.arm}</td><td>${rkBadge(p.fld)}${p.fld}</td><td>${rkBadge(p.err)}${p.err}</td>
    <td>${p.toku.slice(0,3).map(t => `<span class="toku-cell toku-${(TOKU_INFO[t]||{type:"blue"}).type}">${t}</span>`).join("")}</td></tr>`).join("");

  document.getElementById("ros-pit-body").innerHTML = list.filter(p => p.isPit).map(p => `<tr>
    <td>${p.num}</td><td>${p.role}</td>
    <td class="p-link" onclick="openPlayerModal('${p.id}')">${p.name}${p.isIkusei?"<small>(育)</small>":""}</td>
    <td>${condBadge(p)}</td><td>${p.bt}</td><td>${p.age}</td><td><strong>${p.vel}km</strong></td>
    <td>${rkBadge(p.ctrl)}${p.ctrl}</td><td>${rkBadge(p.stam)}${p.stam}</td>
    <td>${p.pitches.map(pt => `${pt.name}(${pt.lv})`).join("・")}</td>
    <td>${p.toku.slice(0,3).map(t => `<span class="toku-cell toku-${(TOKU_INFO[t]||{type:"blue"}).type}">${t}</span>`).join("")}</td></tr>`).join("");
}

// =========================================================================
// パワプロ2026 原版左右分割 選手能力確認モーダル（球種％は今季成績のみ表示）
// =========================================================================
function openPlayerModal(pid, tab = "main") {
  const p = G.players.find(x => x.id === pid) || G.hofList.find(x => x.id === pid) || G.freeAgents.find(x => x.id === pid);
  if (!p) return;
  const tm = TEAMS_META.find(m => m.id === p.teamId);

  const barRow = (lbl, v) => {
    const col = v >= 80 ? "#e11d48" : v >= 60 ? "#f97316" : v >= 45 ? "#eab308" : "#3b82f6";
    return `<div class="stat-bar-row"><span>${lbl}</span>${rkBadge(v)}<span>${v}</span><div class="meter-bg"><div class="meter-fill" style="width:${Math.min(100,v)}%;background:${col};"></div></div></div>`;
  };

  let bodyHtml = "";
  if (tab === "main") {
    if (!p.isPit) {
      // 守備適性ダイヤモンド図
      const dPos = ["CF","LF","RF","SS","2B","3B","1B","C"].map(pos => {
        const apt = (p.posApt && p.posApt[pos]) || (p.pos === pos ? "◎" : null);
        const cls = p.pos === pos ? "main" : apt ? "sub" : "";
        return `<div class="d-pos dp-${pos} ${cls}">${pos}${apt ? `:${apt}` : ""}</div>`;
      }).join("");

      bodyHtml = `<div class="prof-split">
        <div>
          <div class="diamond-box">${dPos}</div>
          <div class="stat-bar-row"><span>弾道</span><strong style="color:#ea580c;font-size:15px;">▲ ${p.tr}</strong><span></span><span class="sub-txt">成長型：${p.gType}</span></div>
          ${barRow("ミート", p.mt)}${barRow("パワー", p.pw)}${barRow("走力", p.sp)}
          ${barRow("肩力", p.arm)}${barRow("守備力", p.fld)}${barRow("捕球", p.err)}
        </div>
        <div>
          <h3 class="sec-title">特殊能力（クリックで効果表示）</h3>
          <div class="toku-grid-4">
            ${p.toku.map(t => `<div class="toku-cell toku-${(TOKU_INFO[t]||{type:"blue"}).type}" onclick="showTokuTip('${t}')">${t}</div>`).join("") || "<span class='sub-txt'>特殊能力なし</span>"}
          </div>
          <div id="toku-tip-box" class="toku-tip-box">特殊能力をクリックすると詳細な発動条件と効果が表示されます。</div>
        </div>
      </div>`;
    } else {
      // 投手：プロスピ式球種羅盤（能力画面では投球割合％を非表示！）
      const pitchCards = p.pitches.map(pt => {
        const dots = Array.from({ length: 7 }, (_, i) => `<span class="lv-dot ${i < pt.lv ? "on" : ""}"></span>`).join("");
        return `<div class="pitch-row-card">
          <span><strong>${pt.name}</strong> <span class="lv-dots">${dots}</span></span>
          <span>球威 ${rkBadge(pt.vel)} ／ 制球 ${rkBadge(pt.ctrl)}</span>
        </div>`;
      }).join("");

      bodyHtml = `<div class="prof-split">
        <div>
          <div class="stat-bar-row"><span>最高球速</span><strong style="color:#dc2626;font-size:15px;">${p.vel}</strong><span>km/h</span><span class="sub-txt">役割：${p.role}</span></div>
          ${barRow("コントロール", p.ctrl)}${barRow("スタミナ", p.stam)}
          <div class="compass-box">
            <div style="font-size:11.5px;font-weight:900;color:#fde047;margin-bottom:4px;">⚾ プロスピ式 独立球種パラメータ（割合は成績で変動）</div>
            ${pitchCards}
          </div>
        </div>
        <div>
          <h3 class="sec-title">投手特殊能力（クリックで効果表示）</h3>
          <div class="toku-grid-4">
            ${p.toku.map(t => `<div class="toku-cell toku-${(TOKU_INFO[t]||{type:"blue"}).type}" onclick="showTokuTip('${t}')">${t}</div>`).join("") || "<span class='sub-txt'>特殊能力なし</span>"}
          </div>
          <div id="toku-tip-box" class="toku-tip-box">特殊能力をクリックすると詳細な発動条件と効果が表示されます。</div>
        </div>
      </div>`;
    }
  } else {
    // 今季成績タブ（投手はここで動的浮動した球種別投球割合％・被打率を表示！）
    if (!p.isPit) {
      const sb = calcBatterSaber(p);
      bodyHtml = `<div class="pad-md">
        <h3 class="sec-title">今季打撃・セイバーメトリクス成績</h3>
        <div class="table-wrap"><table><thead><tr><th>試合</th><th>打席</th><th>打率</th><th>本塁打</th><th>打点</th><th>盗塁</th><th>OPS</th><th>wRC+</th><th>Def</th><th>WAR</th></tr></thead>
        <tbody><tr><td>${p.stats.g}</td><td>${p.stats.pa}</td><td>${sb.avg.toFixed(3)}</td><td>${p.stats.hr}</td><td>${p.stats.rbi}</td><td>${p.stats.sb}</td><td>${sb.ops.toFixed(3)}</td><td>${sb.wRCplus}</td><td>${sb.def.toFixed(1)}</td><td><strong>${sb.war.toFixed(2)}</strong></td></tr></tbody></table></div>
      </div>`;
    } else {
      const sb = calcPitcherSaber(p);
      const totP = Object.values(p.stats.pitchLog).reduce((s, x) => s + x.n, 0);
      const pitchStatRows = Object.keys(p.stats.pitchLog).map(nm => {
        const lg = p.stats.pitchLog[nm];
        const pct = totP > 0 ? ((lg.n / totP) * 100).toFixed(1) : "0.0";
        const baa = lg.ab > 0 ? (lg.h / lg.ab).toFixed(3).replace(/^0/,"") : ".---";
        return `<tr><td><strong>${nm}</strong></td><td>${lg.n}球</td><td><strong>${pct}%</strong></td><td>${baa}</td><td>${lg.whiff}</td></tr>`;
      }).join("") || `<tr><td colspan="5">まだ今季の投球データがありません。</td></tr>`;

      bodyHtml = `<div class="pad-md">
        <h3 class="sec-title">今季投手・fWAR成績</h3>
        <div class="table-wrap" style="margin-bottom:10px;"><table><thead><tr><th>登板</th><th>勝</th><th>敗</th><th>S</th><th>投球回</th><th>防御率</th><th>FIP</th><th>奪三振</th><th>fWAR</th></tr></thead>
        <tbody><tr><td>${p.stats.pg}</td><td>${p.stats.w}</td><td>${p.stats.l}</td><td>${p.stats.sv}</td><td>${fmtInn(p.stats.outs)}</td><td>${sb.era.toFixed(2)}</td><td>${sb.fip.toFixed(2)}</td><td>${p.stats.soa}</td><td><strong>${sb.war.toFixed(2)}</strong></td></tr></tbody></table></div>
        <h3 class="sec-title">📊 球種別 動的投球割合（％）・被打率（今季実測）</h3>
        <div class="table-wrap"><table><thead><tr><th>球種</th><th>投球数</th><th>投球割合(%)</th><th>被打率</th><th>奪三振</th></tr></thead><tbody>${pitchStatRows}</tbody></table></div>
      </div>`;
    }
  }

  document.getElementById("player-modal-body").innerHTML = `
    <div class="prof-banner" style="background:linear-gradient(90deg, ${tm.color}, #1e293b);">
      <div class="flex">
        <span class="pos-tag ${posClass(p.pos)}">${p.pos}</span>
        <span style="font-size:18px;font-weight:900;">#${p.num}</span>
        <span class="prof-name-lg">${p.name}</span>
        ${condBadge(p)}
      </div>
      <div class="flex">
        <span class="pill-white">${p.bt} / ${p.age}歳 / ${p.salary.toLocaleString()} P</span>
        <button class="pw-btn red sm" onclick="closePlayerModal()">✖ 閉じる</button>
      </div>
    </div>
    <div class="prof-tabs">
      <button class="prof-tab ${tab==="main"?"active":""}" onclick="openPlayerModal('${p.id}','main')">選手能力・適性・特能</button>
      <button class="prof-tab ${tab==="stats"?"active":""}" onclick="openPlayerModal('${p.id}','stats')">今季成績・WAR・球種割合</button>
    </div>
    ${bodyHtml}
  `;
  document.getElementById("player-modal").classList.remove("hidden");
}

function showTokuTip(name) {
  const info = TOKU_INFO[name];
  document.getElementById("toku-tip-box").innerHTML = info ? `<strong>【${name}】</strong> ${info.desc}` : name;
}
function closePlayerModal() { document.getElementById("player-modal").classList.add("hidden"); }

// =========================================================================
// 4年周期 国際大会（WBC / 亜冠賽APBC / 五輪 / プレミア12）
// =========================================================================
function showIntlTournament(code) {
  const titles = {
    WBC: `🌏 ${G.year} WORLD BASEBALL CLASSIC（WBC）`,
    APBC: `🌏 ${G.year} アジアプロ野球チャンピオンシップ（U-24）`,
    OLYMPIC: `🏅 ${G.year} 夏季オリンピック 野球競技`,
    PREMIER12: `🌏 ${G.year} WBSC プレミア12`
  };
  const pool = G.players.filter(p => !p.isIkusei && (code !== "APBC" || p.age <= 24));
  const reps = pool.sort((a, b) => (b.isPit ? b.vel + b.ctrl : b.mt + b.pw) - (a.isPit ? a.vel + a.ctrl : a.mt + a.pw)).slice(0, 14);
  const myReps = reps.filter(p => p.teamId === G.myTeam);
  const won = Math.random() < 0.72;

  myReps.forEach(p => { if (!p.isPit) p.mt = Math.min(99, p.mt + 1); else p.ctrl = Math.min(99, p.ctrl + 1); });

  document.getElementById("intl-modal-body").innerHTML = `
    <div class="card-hdr"><h2>${titles[code]}</h2><button class="pw-btn red sm" onclick="closeIntlModal()">閉じる</button></div>
    <div class="pad-md">
      <div class="info-strip">${won ? "🏆 侍ジャパンが世界一（金メダル）に輝きました！選出選手に成長ボーナス！" : "🥈 侍ジャパンは決勝トーナメントで惜敗（準優勝）。"}</div>
      <h3 class="sec-title">侍ジャパン 主力選出メンバー（自球団から ${myReps.length} 名選出）</h3>
      <div class="flex" style="margin-top:6px;">${reps.map(p => `<span class="pill-blue">${tmPlate(p.teamId)} ${p.name}</span>`).join("")}</div>
    </div>`;
  document.getElementById("intl-modal").classList.remove("hidden");
}
function closeIntlModal() { document.getElementById("intl-modal").classList.add("hidden"); }

// =========================================================================
// オフシーズン全9段階ウィザード（自球団のみ操作・他11球団CPU自動処理・2028年FA補償新制）
// =========================================================================
const OFF_STAGES = [
  "1. CS・日本シリーズ", "2. 年間表彰式", "3. ドラフト会議",
  "4. 国際大会", "5. 契約更改・戦力外", "6. 現役ドラフト",
  "7. FA・人的補償", "8. 冬盟・自由契約", "9. 春季キャンプ・新年度へ"
];

function renderOffseason() {
  document.getElementById("off-stepper").innerHTML = OFF_STAGES.map((s, i) =>
    `<span class="off-step ${i < G.offStage ? "done" : i === G.offStage ? "active" : ""}">${s}</span>`
  ).join("");

  const body = document.getElementById("off-stage-body");
  const nxtBtn = document.getElementById("off-next-btn");
  nxtBtn.textContent = G.offStage === 8 ? `⚾ ${G.year + 1}年シーズン開幕へ ➔` : "次の段階へ進む ➔";

  if (G.offStage === 0) {
    // CS・日本シリーズ自動結果
    const cTop = TEAMS_META.filter(m => m.lg === "C").sort((a, b) => G.teams[b.id].w - G.teams[a.id].w)[0];
    const pTop = TEAMS_META.filter(m => m.lg === "P").sort((a, b) => G.teams[b.id].w - G.teams[a.id].w)[0];
    const champ = Math.random() < 0.5 ? cTop : pTop;
    G.offData.champ = champ;
    if (champ.id === G.myTeam) G.teams[G.myTeam].funds += 150000;
    body.innerHTML = `<div class="meta-box">
      <h3>🏆 ${G.year}年 クライマックスシリーズ ＆ SMBC日本シリーズ結果</h3>
      <p>セ・リーグ代表：${tmPlate(cTop.id)} ${cTop.name} ／ パ・リーグ代表：${tmPlate(pTop.id)} ${pTop.name}</p>
      <p style="font-size:16px;font-weight:900;color:#ca8a04;margin-top:6px;">👑 日本一：${champ.name}！（優勝賞金 150,000 P）</p>
    </div>`;
  } else if (G.offStage === 1) {
    // 年間表彰式（WAR基準）
    const bestB = G.players.filter(p => !p.isPit).sort((a, b) => calcBatterSaber(b).war - calcBatterSaber(a).war)[0];
    const bestP = G.players.filter(p => p.isPit).sort((a, b) => calcPitcherSaber(b).war - calcPitcherSaber(a).war)[0];
    if (bestB) bestB.career.awards.push(`${G.year}MVP`);
    if (bestP) bestP.career.awards.push(`${G.year}沢村賞`);
    body.innerHTML = `<div class="meta-box">
      <h3>🏅 ${G.year}年 NPBアワード（WAR・守備指標選出）</h3>
      <p>🏆 最優秀選手（MVP）：${tmPlate(bestB.teamId)} <strong>${bestB.name}</strong>（WAR ${calcBatterSaber(bestB).war.toFixed(2)}）</p>
      <p>🔥 沢村栄治賞：${tmPlate(bestP.teamId)} <strong>${bestP.name}</strong>（fWAR ${calcPitcherSaber(bestP).war.toFixed(2)}）</p>
    </div>`;
  } else if (G.offStage === 2) {
    // ドラフト会議（自球団指名＋他11球団CPU）
    body.innerHTML = `<div class="info-strip">自球団のドラフト指名を選択してください（他11球団はCPUが自動指名します）。2026入団拒否条件にご注意！</div>
      <div class="table-wrap"><table><thead><tr><th>候補名</th><th>区分</th><th>守</th><th>評価</th><th>拒否条件</th><th>指名</th></tr></thead><tbody>` +
      G.draftPool.slice(0, 12).map(d => `<tr>
        <td><strong>${d.name}</strong></td><td>${d.cat}</td><td>${d.pos}</td><td>${d.tier}</td><td>${d.refuse}</td>
        <td><button class="pw-btn orange sm" onclick="draftPick('${d.id}', false)">本指名</button>
        <button class="pw-btn green sm" onclick="draftPick('${d.id}', true)">育成指名</button></td></tr>`).join("") + `</tbody></table></div>`;
  } else if (G.offStage === 3) {
    const mod = G.year % 4;
    if (mod === 3) showIntlTournament("APBC");
    if (mod === 1) showIntlTournament("PREMIER12");
    body.innerHTML = `<div class="meta-box">${mod === 3 ? "🌏 アジアプロ野球チャンピオンシップ（U-24）開催完了！" : mod === 1 ? "🌏 WBSC プレミア12 開催完了！" : "今オフの国際大会はありません（WBC／五輪はシーズン中・開幕前に実施）。"}</div>`;
  } else if (G.offStage === 4) {
    // 自球団のみの契約更改・戦力外通告
    const myList = G.players.filter(p => p.teamId === G.myTeam && !p.isIkusei);
    body.innerHTML = `<div class="info-strip">自球団の契約更改・戦力外通告（他11球団はCPUが自動処理し、自由契約市場へ放出します）。</div>
      <div class="table-wrap"><table><thead><tr><th>選手名</th><th>守</th><th>年齢</th><th>現在年俸</th><th>操作（戦力外 / 育成再契約）</th></tr></thead><tbody>` +
      myList.map(p => `<tr><td>${p.name}</td><td>${p.pos}</td><td>${p.age}</td><td>${p.salary.toLocaleString()} P</td>
        <td><button class="pw-btn red sm" onclick="releasePlayer('${p.id}')">戦力外通告</button>
        <button class="pw-btn sec sm" onclick="demoteToIkusei('${p.id}')">育成再契約</button></td></tr>`).join("") + `</tbody></table></div>`;
  } else if (G.offStage === 5) {
    body.innerHTML = `<div class="meta-box"><h3>🔄 現役ドラフト（12月）</h3><p>全12球団が二軍・控え支配下選手を1名ずつ提出し、自動交換が完了しました。</p></div>`;
  } else if (G.offStage === 6) {
    const protectLimit = G.year >= 2028 ? 30 : 28;
    body.innerHTML = `<div class="meta-box">
      <h3>💼 FA宣言 ＆ 人的補償制度（現在ルール：プロテクト ${protectLimit}人制）</h3>
      ${G.year >= 2028 ? `<p style="color:#16a34a;font-weight:900;">✅ 2028年新労使協定適用中：プロテクト枠が28人➔30人に拡大＆入団2年未満の新人自動保護！</p>` : `<p>2026〜2027年現行制：A/Bランク獲得時は28人プロテクトリスト提出が必要です。</p>`}
      <p style="margin-top:6px;">今オフの他球団FA・ポスティング動向をCPUが自動処理しました。</p>
    </div>`;
  } else if (G.offStage === 7) {
    body.innerHTML = `<div class="meta-box"><h3>🌴 ウインターリーグ派遣</h3><p>自球団の若手重点強化選手（★）を冬季リーグへ派遣し、基礎能力が+2成長しました！</p></div>`;
    G.players.filter(p => p.teamId === G.myTeam && p.isFocus).forEach(p => {
      if (!p.isPit) { p.mt = Math.min(99, p.mt + 2); p.pw = Math.min(99, p.pw + 2); }
      else { p.ctrl = Math.min(99, p.ctrl + 2); }
    });
  } else {
    body.innerHTML = `<div class="meta-box"><h3>🌸 春季キャンプ完了</h3><p>全選手の加齢・平滑衰退曲線処理および通算記録の保存が完了しました。${G.year + 1}年シーズンへ進みましょう！</p></div>`;
  }
}

function draftPick(did, isIkusei) {
  const idx = G.draftPool.findIndex(x => x.id === did);
  if (idx < 0) return;
  const d = G.draftPool[idx];
  if (!isIkusei && d.refuse.includes("在京") && !["G","S","DB","M","L"].includes(G.myTeam)) {
    alert(`⚠️ ${d.name}は「${d.refuse}」のため入団を拒否しました！`);
    G.draftPool.splice(idx, 1);
    renderOffseason();
    return;
  }
  const num = isIkusei ? (125 + Math.floor(Math.random() * 20)) : (40 + Math.floor(Math.random() * 25));
  const np = d.isPit
    ? mkPit(G.myTeam, num, d.name, d.stam >= 65 ? "SP" : "MR", "右右", d.age, d.vel, d.ctrl, d.stam, null, [], isIkusei ? 400 : 1200, { isIkusei, is1Gun: false, gType: d.gType })
    : mkBat(G.myTeam, num, d.name, d.pos, {}, "右右", d.age, 2, d.mt, d.pw, d.sp, 65, d.fld, 58, [], isIkusei ? 400 : 1200, { isIkusei, is1Gun: false, gType: d.gType });
  G.players.push(np);
  G.draftPool.splice(idx, 1);
  alert(`🎉 ${np.name} を${isIkusei?"育成":""}指名・獲得しました！`);
  renderOffseason();
}

function releasePlayer(pid) {
  const idx = G.players.findIndex(x => x.id === pid);
  if (idx < 0) return;
  const p = G.players.splice(idx, 1)[0];
  G.freeAgents.push(p);
  renderOffseason();
}

function demoteToIkusei(pid) {
  const p = G.players.find(x => x.id === pid);
  if (!p) return;
  p.isIkusei = true; p.is1Gun = false; p.num = String(140 + Math.floor(Math.random() * 50));
  renderOffseason();
}

function nextOffseasonStage() {
  if (G.offStage < 8) {
    G.offStage++;
    renderOffseason();
  } else {
    // 新年度開始（通算加算・加齢平滑衰退・日程再生成）
    G.year++;
    G.players.forEach(p => {
      const war = p.isPit ? calcPitcherSaber(p).war : calcBatterSaber(p).war;
      p.career.h += p.stats.h; p.career.hr += p.stats.hr; p.career.rbi += p.stats.rbi;
      p.career.w += p.stats.w; p.career.sv += p.stats.sv; p.career.soa += p.stats.soa;
      p.career.war += war;
      p.stats = makeEmptySeasonStats();
      p.age++;
      p.faYears++;
      // 平滑衰退曲線（成長型によりピーク年齢が異なる）
      const peak = p.gType === "超晩成" ? 36 : p.gType === "晩成" ? 33 : p.gType === "普通" ? 31 : 28;
      if (p.age > peak) {
        if (!p.isPit) { p.sp = Math.max(25, p.sp - 2); p.fld = Math.max(30, p.fld - 1); }
        else { p.vel = Math.max(134, p.vel - 1); p.stam = Math.max(30, p.stam - 2); }
      }
    });
    TEAMS_META.forEach(m => {
      const t = G.teams[m.id];
      t.w = 0; t.l = 0; t.d = 0; t.recent = []; t.rotPtr = 0;
      t.funds += 80000;
      const tp = G.players.filter(p => p.teamId === m.id);
      t.lineup = buildSabermetricLineup(tp, t.lineup);
      t.rotation6 = buildRotation6(tp);
    });
    G.schedule = generateNPBSchedule(G.year);
    G.dayIdx = 0;
    G.offStage = 0;
    G.draftPool = generateDraftPool(G.year);
    G.foreignPool = generateForeignPool(G.year);
    G.news = `⚾ ${G.year}年ペナント開幕！新たな143試合が始まります！`;
    if (G.year % 4 === 2) showIntlTournament("WBC");
    refreshAllUI();
    switchTab("cal");
  }
}

// 起動
window.addEventListener("DOMContentLoaded", () => {
  renderSetup();
  setLang("ja");
});
