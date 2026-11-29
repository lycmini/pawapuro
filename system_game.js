// =========================================================================
// 1. UI ヘルパー & ゲーム状態
// =========================================================================
function rkL(v) {
  if (v >= 90) return 'S'; if (v >= 80) return 'A'; if (v >= 70) return 'B';
  if (v >= 60) return 'C'; if (v >= 50) return 'D'; if (v >= 40) return 'E';
  if (v >= 25) return 'F'; return 'G';
}
function rkHTML(v) { const r = rkL(v); return `<span class="rk rk-${r}">${r}</span>${Math.round(v)}`; }
function rkMini(v) { const r = rkL(v); return `<span class="rk rk-${r}" style="width:16px;font-size:10px;margin-right:1px;">${r}</span>`; }
function fmtP(p) { return `${p.toLocaleString()} P (${(p / 10000).toFixed(2)}億円)`; }
function stamHTML(cur, max) {
  const pct = Math.max(0, Math.min(100, Math.round((cur / max) * 100)));
  const c = pct >= 85 ? '#22c55e' : pct >= 55 ? '#eab308' : '#ef4444';
  return `<span class="stam-bar"><span class="stam-in" style="width:${pct}%;background:${c};"></span></span>${Math.round(cur)}/${Math.round(max)}`;
}
function tokuBadge(code) {
  const t = TOKU[code];
  if (!t) return '';
  return `<span class="toku-cell toku-${t.type}" title="${t.desc}" onmouseover="showTokuTip('${code}')" onclick="showTokuTip('${code}')">${t.name}</span>`;
}
function showTokuTip(code) {
  const el = document.getElementById('modal-toku-tip');
  if (el && TOKU[code]) el.innerHTML = `<strong>【${TOKU[code].name}】</strong> ${TOKU[code].desc}`;
}
function pLink(p, tid) {
  return `<span class="p-link" onclick="openPlayerModal('${tid}','${p.id}')">${p.name}</span>`;
}

let state = {
  teams: [], userTeamId: '', calendar: [], dayIdx: 0,
  userLineupIds: [],
  saihai: { atkPlan: 'BAL', pitPlan: 'EQ' },
  draftPool: [], draftRound: 1, foreignPool: [], faPool: [],
  recTab: 'bat', recSub: 'basic', sortCol: 'avg', sortAsc: false,
  defPos: 'ALL', defMinInn: 0,
  ffTimer: null, ffRemaining: 0
};

function getTeam(id) { return state.teams.find(t => t.id === id); }
function setNews(msg) { document.getElementById('news-ticker').innerHTML = `📢 ${msg}`; }

// =========================================================================
// 2. セットアップ & ナビゲーション
// =========================================================================
function initSetup() {
  const teams = build12Teams();
  const mkCard = t => {
    const ace = t.players.find(p => p.isPitcher);
    const slug = t.players.filter(p => !p.isPitcher).sort((a,b) => b.pow - a.pow)[0];
    return `<div class="sub-box" style="border-left:5px solid ${t.color};">
      <div class="flex between">
        <strong>${t.name}</strong>
        <button class="pw-btn sm" onclick="startGame('${t.id}')">この球団で開始</button>
      </div>
      <div style="font-size:11.5px; color:#94a3b8; margin-top:4px;">
        主砲:${slug.name}(パ${slug.pow}) ｜ 柱:${ace.name}(${ace.vel}km) ｜ 資金:${fmtP(t.funds)}
      </div>
    </div>`;
  };
  document.getElementById('setup-c').innerHTML = teams.filter(t => t.lg === 'C').map(mkCard).join('');
  document.getElementById('setup-p').innerHTML = teams.filter(t => t.lg === 'P').map(mkCard).join('');
}

function startGame(teamId) {
  state.teams = build12Teams();
  state.userTeamId = teamId;
  state.calendar = generate143Schedule(state.teams);
  state.dayIdx = 0;
  state.saihai = { atkPlan: 'BAL', pitPlan: 'EQ' };
  state.draftPool = generateDraftClass();
  state.draftRound = 1;
  state.foreignPool = generateForeignPool();
  state.faPool = generateFAPool();

  const myT = getTeam(teamId);
  state.userLineupIds = myT.players.filter(p => !p.isPitcher).slice(0, 9).map(p => p.id);

  document.getElementById('ros-team-sel').innerHTML = state.teams.map(t => `<option value="${t.id}" ${t.id===teamId?'selected':''}>${t.name}</option>`).join('');
  document.getElementById('trade-opp-team').innerHTML = state.teams.filter(t => t.id !== teamId).map(t => `<option value="${t.id}">${t.name}</option>`).join('');

  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('main-screen').classList.remove('hidden');
  switchTab('cal');
}

function resetGame() {
  stopFF();
  if (confirm('タイトル画面に戻りますか？（現在のシーズンはリセットされます）')) {
    document.getElementById('main-screen').classList.add('hidden');
    document.getElementById('setup-screen').classList.remove('hidden');
  }
}

function switchTab(tab) {
  stopFF();
  ['cal','skip','saihai','acquire','rec','ros'].forEach(t => {
    document.getElementById(`tab-${t}`).classList.add('hidden');
    const b = document.getElementById(`nav-${t}`);
    if (b) b.className = (t === tab) ? 'pw-btn gold' : 'pw-btn sec';
  });
  document.getElementById(`tab-${tab}`).classList.remove('hidden');
  updateHeader();
  if (tab === 'cal') renderCalendar();
  if (tab === 'saihai') renderSaihai();
  if (tab === 'acquire') { setAcqTab('draft'); }
  if (tab === 'rec') renderRecords();
  if (tab === 'ros') renderRoster();
}

function updateHeader() {
  const t = getTeam(state.userTeamId);
  const gp = t.w + t.l + t.d;
  const day = state.calendar[Math.min(state.dayIdx, state.calendar.length - 1)];
  document.getElementById('hdr-team').innerHTML = `<span class="tm-plate" style="background:${t.color};">${t.abbr}</span> <strong>${t.w}勝${t.l}敗${t.d}分</strong>`;
  document.getElementById('hdr-date').innerText = state.dayIdx >= state.calendar.length ? `全日程終了 (${gp}/143)` : `${day.dateLabel} (${gp}/143試合)`;
  document.getElementById('hdr-funds').innerHTML = `💰 ${fmtP(t.funds)}`;
}

// =========================================================================
// 3. 日程推進 & 早送り (カレンダーUI)
// =========================================================================
function advanceOneDay(customOrder = null, customSpId = null) {
  if (state.dayIdx >= state.calendar.length) return null;
  const day = state.calendar[state.dayIdx];
  let userBox = null;
  if (!day.isOffDay) {
    day.matches.forEach(m => {
      const isMe = (m.home === state.userTeamId || m.away === state.userTeamId);
      const res = simulateFullGame(m, isMe ? customOrder : null, isMe ? customSpId : null);
      if (isMe) userBox = res;
    });
  }
  dailyMaintenance();
  state.dayIdx++;
  return userBox;
}

function startFF(days) {
  if (state.dayIdx >= state.calendar.length) return;
  stopFF();
  state.ffRemaining = days;
  document.getElementById('btn-ff-stop').classList.remove('hidden');
  document.getElementById('ff-banner').classList.remove('hidden');
  const ms = days > 30 ? 40 : 140;
  state.ffTimer = setInterval(() => {
    if (state.ffRemaining <= 0 || state.dayIdx >= state.calendar.length) {
      stopFF();
      if (state.dayIdx >= state.calendar.length) setNews('🏆 143試合の全日程が終了しました！「記録室」や「新戦力(ドラフト)」を確認してください。');
      renderCalendar(); updateHeader(); return;
    }
    advanceOneDay(); state.ffRemaining--;
    renderCalendar(); updateHeader();
  }, ms);
}

function stopFF() {
  if (state.ffTimer) { clearInterval(state.ffTimer); state.ffTimer = null; }
  document.getElementById('btn-ff-stop').classList.add('hidden');
  document.getElementById('ff-banner').classList.add('hidden');
}

function renderCalendar() {
  const isEnd = state.dayIdx >= state.calendar.length;
  const today = state.calendar[state.dayIdx];
  const btn = document.getElementById('btn-to-skip');
  btn.disabled = isEnd || (today && today.isOffDay);
  btn.innerText = isEnd ? '全日程終了' : (today.isOffDay ? '本日は移動日' : '⚾ 本日の試合へ（スキップ）');

  const base = Math.max(0, Math.min(state.dayIdx - 1, state.calendar.length - 3));
  const idxs = [base, base + 1, base + 2].filter(i => i >= 0 && i < state.calendar.length);

  document.getElementById('cal-grid').innerHTML = idxs.map(i => {
    const d = state.calendar[i];
    const isToday = (i === state.dayIdx);
    const inter = (!d.isOffDay && d.matches[0]?.inter) ? ' [交流戦]' : '';
    const body = d.isOffDay ? `<div class="cal-off">移動日</div>` : `<div class="cal-cards">${d.matches.map(m => {
      const h = getTeam(m.home), a = getTeam(m.away);
      const mine = (m.home === state.userTeamId || m.away === state.userTeamId);
      return `<div class="match-tile ${mine?'mine':''}">
        <div class="tile-teams">
          <span style="background:${a.color};border-radius:3px;">${a.abbr}</span>
          <span style="background:${h.color};border-radius:3px;">${h.abbr}</span>
        </div>
        <div class="tile-info">${m.played ? `<span class="tile-score">${m.as} - ${m.hs}</span>` : h.park}</div>
      </div>`;
    }).join('')}</div>`;
    return `<div class="cal-col ${isToday?'today':''}"><div class="cal-date-hdr">${d.dateLabel}${inter}</div>${body}</div>`;
  }).join('');

  const renderSt = (lg, id) => {
    const list = state.teams.filter(t => t.lg === lg).sort((a,b) => (b.w/(b.w+b.l||1)) - (a.w/(a.w+a.l||1)));
    const top = list[0];
    document.getElementById(id).innerHTML = list.map((t, i) => {
      const gb = i === 0 ? '-' : (((top.w - t.w) + (t.l - top.l)) / 2).toFixed(1);
      return `<div class="lg-row ${t.id===state.userTeamId?'mine':''}">
        <div><span class="rank-num ${i===0?'r1':''}">${i+1}</span><span class="tm-plate" style="background:${t.color};min-width:38px;">${t.abbr}</span></div>
        <span style="color:#475569;font-size:10.5px;">${t.w}-${t.l}</span>
        <span>${gb}</span>
      </div>`;
    }).join('');
  };
  renderSt('C', 'st-c'); renderSt('P', 'st-p');
}

// =========================================================================
// 4. 単場スキップ & 詳細 Box Score
// =========================================================================
function openSkipSetup() {
  stopFF();
  const day = state.calendar[state.dayIdx];
  if (!day || day.isOffDay) return;
  const m = day.matches.find(x => x.home === state.userTeamId || x.away === state.userTeamId);
  if (!m) return;

  switchTab('skip');
  document.getElementById('skip-setup-box').classList.remove('hidden');
  document.getElementById('skip-result-box').classList.add('hidden');
  const h = getTeam(m.home), a = getTeam(m.away), useDH = (h.lg === 'P');
  document.getElementById('skip-title').innerText = `${day.dateLabel} ｜ ${a.name} vs ${h.name}`;
  document.getElementById('skip-sub').innerText = `球場：${h.park} ｜ ${useDH ? 'DH制あり' : 'DH制なし（9番は投手）'}`;

  renderSkipOrder(useDH);
  const myT = getTeam(state.userTeamId);
  const pits = myT.players.filter(p => p.isPitcher);
  const best = pickAutoSP(myT);
  document.getElementById('skip-sp-sel').innerHTML = pits.map(p => `<option value="${p.id}" ${p.id===best.id?'selected':''}>[${p.role}] ${p.name} (残${Math.round(p.curStam/p.stam*100)}%)</option>`).join('');
  updateSpWarn();
  document.getElementById('skip-pit-table').innerHTML = `<table><thead><tr><th>役</th><th>投手</th><th>最速</th><th>制球</th><th>残スタミナ</th></tr></thead><tbody>${pits.map(p => `<tr><td>${p.role}</td><td>${pLink(p,myT.id)}</td><td>${p.vel}km</td><td>${rkHTML(p.ctrl)}</td><td>${stamHTML(p.curStam,p.stam)}</td></tr>`).join('')}</tbody></table>`;
}

function renderSkipOrder(useDH) {
  const t = getTeam(state.userTeamId), bats = t.players.filter(p => !p.isPitcher);
  const slots = useDH ? 9 : 8;
  let html = `<table><thead><tr><th>番</th><th>選手</th><th>弾</th><th>ミ</th><th>パ</th><th>走</th><th>順</th></tr></thead><tbody>`;
  for (let i = 0; i < slots; i++) {
    const p = t.players.find(x => x.id === state.userLineupIds[i]) || bats[i];
    const opts = bats.map(b => `<option value="${b.id}" ${b.id===p.id?'selected':''}>${b.name}(${b.pos})</option>`).join('');
    html += `<tr><td>${i+1}</td><td><select class="pw-sel" onchange="chOrder(${i},this.value,${useDH})">${opts}</select></td><td>${p.traj}</td><td>${rkHTML(p.con)}</td><td>${rkHTML(p.pow)}</td><td>${rkHTML(p.spd)}</td><td>${i>0?`<button class="pw-btn sec sm" onclick="swOrder(${i},${i-1},${useDH})">↑</button>`:''}${i<slots-1?`<button class="pw-btn sec sm" onclick="swOrder(${i},${i+1},${useDH})">↓</button>`:''}</td></tr>`;
  }
  if (!useDH) html += `<tr><td>9</td><td colspan="6" style="color:#94a3b8;">先発投手</td></tr>`;
  document.getElementById('skip-order-table').innerHTML = html + `</tbody></table>`;
}
function chOrder(i, id, dh) { const ex = state.userLineupIds.indexOf(id); if (ex !== -1) state.userLineupIds[ex] = state.userLineupIds[i]; state.userLineupIds[i] = id; renderSkipOrder(dh); }
function swOrder(a, b, dh) { [state.userLineupIds[a], state.userLineupIds[b]] = [state.userLineupIds[b], state.userLineupIds[a]]; renderSkipOrder(dh); }
function updateSpWarn() {
  const p = getTeam(state.userTeamId).players.find(x => x.id === document.getElementById('skip-sp-sel').value);
  const pct = Math.round(p.curStam / p.stam * 100);
  document.getElementById('skip-sp-warn').innerHTML = pct < 75 ? `<span style="color:#f87171;font-weight:bold;">⚠️ 疲労残存（残${pct}%）：強行登板すると球威・制球が大きく低下します！</span>` : `<span style="color:#4ade80;">✅ コンディション良好（残${pct}%）</span>`;
}

function runSkipMatch() {
  const spId = document.getElementById('skip-sp-sel').value;
  const box = advanceOneDay(state.userLineupIds, spId);
  updateHeader();
  if (!box) { switchTab('cal'); return; }

  document.getElementById('skip-setup-box').classList.add('hidden');
  document.getElementById('skip-result-box').classList.remove('hidden');
  document.getElementById('res-title').innerText = `🏁 試合結果：${box.away.team.name} ${box.totalA} - ${box.totalH} ${box.home.team.name}`;
  const n = box.scoresA.length;
  let ls = `<table><thead><tr><th>チーム</th>${Array.from({length:n},(_,i)=>`<th>${i+1}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr></thead><tbody>`;
  ls += `<tr><td><strong>${box.away.team.name}</strong></td>${box.scoresA.map(s=>`<td>${s}</td>`).join('')}<td style="color:#fde047;font-weight:900;">${box.totalA}</td><td>${box.away.hits}</td><td>${box.away.errs}</td></tr>`;
  ls += `<tr><td><strong>${box.home.team.name}</strong></td>${box.scoresH.map(s=>`<td>${s}</td>`).join('')}<td style="color:#fde047;font-weight:900;">${box.totalH}</td><td>${box.home.hits}</td><td>${box.home.errs}</td></tr></tbody></table>`;
  document.getElementById('res-linescore').innerHTML = ls;
  document.getElementById('res-meta').innerHTML = `<strong>[勝]</strong> ${box.winP?box.winP.name:'-'} ｜ <strong>[敗]</strong> ${box.loseP?box.loseP.name:'-'} ｜ <strong>[S]</strong> ${box.saveP?box.saveP.name:'-'}<br><strong>[本塁打]</strong> ${box.hrLogs.length?box.hrLogs.join('、'):'なし'}${box.home.team.id===state.userTeamId?`<br><span style="color:#4ade80;">💰 主催試合チケット収入：+${box.gateP.toLocaleString()} P</span>`:''}`;

  const mkBat = s => `<table><thead><tr><th>選手</th><th>守</th><th>打数</th><th>安打</th><th>打点</th><th>本</th><th>四球</th><th>三振</th></tr></thead><tbody>${Array.from(s.batBox.values()).map(v=>`<tr><td>${pLink(v.p,s.team.id)}</td><td>${v.p.pos}</td><td>${v.ab}</td><td style="color:${v.h?'#4ade80':''};">${v.h}</td><td>${v.rbi}</td><td style="color:${v.hr?'#fde047':''};">${v.hr}</td><td>${v.bb}</td><td>${v.so}</td></tr>`).join('')}</tbody></table>`;
  const mkPit = s => `<table><thead><tr><th>投手</th><th>回</th><th>球数</th><th>安</th><th>本</th><th>振</th><th>四</th><th>自責</th><th>残スタミナ</th></tr></thead><tbody>${Array.from(s.pitBox.values()).map(v=>`<tr><td>${pLink(v.p,s.team.id)}</td><td>${Math.floor(v.outs/3)}.${v.outs%3}</td><td style="color:#38bdf8;font-weight:bold;">${v.pitches}</td><td>${v.h}</td><td>${v.hr}</td><td style="color:#4ade80;">${v.so}</td><td>${v.bb}</td><td>${v.er}</td><td>${stamHTML(v.p.curStam,v.p.stam)}</td></tr>`).join('')}</tbody></table>`;
  document.getElementById('res-a-bat-h').innerText = `${box.away.team.abbr} 打撃成績`; document.getElementById('res-a-bat').innerHTML = mkBat(box.away);
  document.getElementById('res-a-pit-h').innerText = `${box.away.team.abbr} 投手成績`; document.getElementById('res-a-pit').innerHTML = mkPit(box.away);
  document.getElementById('res-h-bat-h').innerText = `${box.home.team.abbr} 打撃成績`; document.getElementById('res-h-bat').innerHTML = mkBat(box.home);
  document.getElementById('res-h-pit-h').innerText = `${box.home.team.abbr} 投手成績`; document.getElementById('res-h-pit').innerHTML = mkPit(box.home);
}

// =========================================================================
// 5. 采配室 (チーム方針・基本打順・投手役割変更)
// =========================================================================
function saveSaihaiPlans() {
  state.saihai.atkPlan = document.getElementById('atk-plan-sel').value;
  state.saihai.pitPlan = document.getElementById('pit-plan-sel').value;
  setNews(`🧢 監督采配を更新しました（攻撃:${state.saihai.atkPlan} / 投手:${state.saihai.pitPlan}）`);
}

function renderSaihai() {
  document.getElementById('atk-plan-sel').value = state.saihai.atkPlan;
  document.getElementById('pit-plan-sel').value = state.saihai.pitPlan;
  const t = getTeam(state.userTeamId), bats = t.players.filter(p => !p.isPitcher);
  document.getElementById('saihai-order-body').innerHTML = state.userLineupIds.map((id, i) => {
    const p = t.players.find(x => x.id === id) || bats[i];
    const opts = bats.map(b => `<option value="${b.id}" ${b.id===p.id?'selected':''}>${b.name}(${b.pos})</option>`).join('');
    return `<tr><td><strong>${i+1}番</strong></td><td><select class="pw-sel" onchange="shChOrder(${i},this.value)">${opts}</select></td><td>${p.pos}</td><td>${p.traj}</td><td>${rkHTML(p.con)}</td><td>${rkHTML(p.pow)}</td><td>${rkHTML(p.spd)}</td><td>${i>0?`<button class="pw-btn sec sm" onclick="shSwap(${i},${i-1})">↑</button>`:''}${i<8?`<button class="pw-btn sec sm" onclick="shSwap(${i},${i+1})">↓</button>`:''}</td></tr>`;
  }).join('');

  document.getElementById('saihai-pit-body').innerHTML = t.players.filter(p => p.isPitcher).map(p => `<tr>
    <td><strong>${p.role}</strong></td><td>${pLink(p,t.id)}</td><td>${p.vel}km</td><td>${rkHTML(p.ctrl)}</td><td>${stamHTML(p.curStam,p.stam)}</td>
    <td><select class="pw-sel" onchange="changePitRole('${p.id}',this.value)"><option value="SP" ${p.role==='SP'?'selected':''}>先発(SP)</option><option value="RP" ${p.role==='RP'?'selected':''}>中継ぎ(RP)</option><option value="CP" ${p.role==='CP'?'selected':''}>抑え(CP)</option></select></td>
  </tr>`).join('');
}
function shChOrder(i, id) { const ex = state.userLineupIds.indexOf(id); if (ex !== -1) state.userLineupIds[ex] = state.userLineupIds[i]; state.userLineupIds[i] = id; renderSaihai(); }
function shSwap(a, b) { [state.userLineupIds[a], state.userLineupIds[b]] = [state.userLineupIds[b], state.userLineupIds[a]]; renderSaihai(); }
function changePitRole(pid, role) { const p = getTeam(state.userTeamId).players.find(x => x.id === pid); if (p) { p.role = role; renderSaihai(); } }

// =========================================================================
// 6. 新戦力補強 (ドラフト調査＆2026入団拒否・新外国人・自由契約・トレード)
// =========================================================================
function setAcqTab(sub) {
  ['draft','foreign','fa','trade'].forEach(k => {
    document.getElementById(`acq-panel-${k}`).classList.toggle('hidden', k !== sub);
    document.getElementById(`acq-sub-${k}`).className = k === sub ? 'pw-btn gold sm' : 'pw-btn sec sm';
  });
  if (sub === 'draft') renderDraft();
  if (sub === 'foreign') renderForeigners();
  if (sub === 'fa') renderFA();
  if (sub === 'trade') renderTradePlayers();
}

function renderDraft() {
  const myT = getTeam(state.userTeamId);
  document.getElementById('draft-status-bar').innerHTML = `
    <span>現在の指名巡：<strong>第${state.draftRound}巡目</strong>（最大3名まで指名可能 ／ 調査費：1回 1,000 P）</span>
    <span style="color:#fde047; font-size:12px;">※調査率100%で正確な能力と「入団拒否条件」が判明します</span>`;
  document.getElementById('draft-list-body').innerHTML = state.draftPool.map(d => {
    const p = d.player;
    const info = d.scouted === 0 ? '未調査（能力不明）'
      : d.scouted < 100 ? (p.isPitcher ? `最速${p.vel-3}〜${p.vel+2}km / 制球${rkL(p.ctrl)}前後` : `ミ${rkL(p.con)}前後 / パ${rkL(p.pow)}前後 / 走${rkL(p.spd)}前後`)
      : (p.isPitcher ? `${p.vel}km / 制${rkHTML(p.ctrl)} / ス${rkHTML(p.stam)} ${p.abs.map(tokuBadge).join('')}` : `弾${p.traj} ミ${rkHTML(p.con)} パ${rkHTML(p.pow)} 走${rkHTML(p.spd)} 守${rkHTML(p.fld)} ${p.abs.map(tokuBadge).join('')}`);
    const refText = d.scouted < 100 ? '<span style="color:#94a3b8;">??? (調査不足)</span>' : (d.refuse === 'なし' ? '<span style="color:#4ade80;">なし</span>' : `<span style="color:#f87171;font-weight:bold;">⚠️ ${d.refuse}</span>`);
    return `<tr>
      <td><strong>${p.name}</strong></td><td>${d.cat}</td><td>${p.pos}</td><td>${p.age}歳</td><td>${d.scouted}%</td>
      <td style="text-align:left;">${info}</td><td>${refText}</td>
      <td>${d.drafted ? '<span style="color:#94a3b8;">指名済</span>' : `
        ${d.scouted < 100 ? `<button class="pw-btn sm" onclick="scoutDraft('${d.id}')">調査(1000P)</button>` : ''}
        <button class="pw-btn green sm" ${state.draftRound > 3 ? 'disabled' : ''} onclick="draftPlayer('${d.id}')">${state.draftRound}位指名</button>`}
      </td>
    </tr>`;
  }).join('');
}

function scoutDraft(did) {
  const t = getTeam(state.userTeamId), d = state.draftPool.find(x => x.id === did);
  if (t.funds < 1000) return alert('資金が不足しています！');
  t.funds -= 1000; d.scouted = Math.min(100, d.scouted + 50);
  updateHeader(); renderDraft();
}

function draftPlayer(did) {
  const t = getTeam(state.userTeamId), d = state.draftPool.find(x => x.id === did);
  if (!d || d.drafted || state.draftRound > 3) return;
  // 2026新要素：入団拒否チェック
  const refused = (d.refuse === '1位指名以外は拒否' && state.draftRound > 1)
    || (d.refuse === 'セ・リーグ希望' && t.lg !== 'C')
    || (d.refuse === 'パ・リーグ希望' && t.lg !== 'P');
  d.drafted = true;
  if (refused) {
    alert(`⚠️ 入団拒否！${d.player.name} は「${d.refuse}」を理由に入団を拒否しました！`);
    setNews(`⚠️ ドラフト${state.draftRound}位指名の ${d.player.name} が入団拒否（理由：${d.refuse}）`);
  } else {
    t.players.push(d.player);
    alert(`🎉 ドラフト${state.draftRound}位で ${d.player.name} の入団が決定しました！`);
    setNews(`🎓 ドラフト${state.draftRound}位で ${d.player.name}(${d.player.pos}) が入団！`);
    state.draftRound++;
  }
  renderDraft();
}

function scoutForeigners() {
  const t = getTeam(state.userTeamId);
  if (t.funds < 5000) return alert('発掘費 5,000 P が不足しています！');
  t.funds -= 5000; state.foreignPool = generateForeignPool();
  updateHeader(); renderForeigners();
}
function renderForeigners() {
  document.getElementById('foreign-list-body').innerHTML = state.foreignPool.map(f => {
    const p = f.player;
    const sum = p.isPitcher ? `${p.vel}km / 制${rkHTML(p.ctrl)} / ス${rkHTML(p.stam)}` : `弾${p.traj} ミ${rkHTML(p.con)} パ${rkHTML(p.pow)} 走${rkHTML(p.spd)}`;
    return `<tr><td><strong>${p.name}</strong></td><td>${p.isPitcher?p.role:p.pos}</td><td>${p.hand}</td><td>${p.age}歳</td><td>${sum}</td><td>${p.abs.map(tokuBadge).join('')}</td><td style="color:#fde047;">${f.cost.toLocaleString()} P</td><td>${f.signed?'獲得済':`<button class="pw-btn green sm" onclick="signPool('foreign','${f.id}')">契約する</button>`}</td></tr>`;
  }).join('');
}
function renderFA() {
  document.getElementById('fa-list-body').innerHTML = state.faPool.map(f => {
    const p = f.player;
    const sum = p.isPitcher ? `${p.vel}km / 制${rkHTML(p.ctrl)} / ス${rkHTML(p.stam)}` : `弾${p.traj} ミ${rkHTML(p.con)} パ${rkHTML(p.pow)} 守${rkHTML(p.fld)}`;
    return `<tr><td><strong>${p.name}</strong></td><td>${p.isPitcher?p.role:p.pos}</td><td>${p.hand}</td><td>${p.age}歳</td><td>${sum}</td><td>${p.abs.map(tokuBadge).join('')}</td><td style="color:#fde047;">${f.cost.toLocaleString()} P</td><td>${f.signed?'獲得済':`<button class="pw-btn green sm" onclick="signPool('fa','${f.id}')">獲得する</button>`}</td></tr>`;
  }).join('');
}
function signPool(kind, id) {
  const t = getTeam(state.userTeamId);
  const pool = kind === 'foreign' ? state.foreignPool : state.faPool;
  const item = pool.find(x => x.id === id);
  if (!item || item.signed) return;
  if (t.funds < item.cost) return alert(`資金が不足しています（必要：${item.cost.toLocaleString()} P）`);
  t.funds -= item.cost; item.signed = true; t.players.push(item.player);
  updateHeader(); setNews(`🤝 ${item.player.name}(${item.player.pos}) を ${item.cost.toLocaleString()} P で獲得しました！`);
  kind === 'foreign' ? renderForeigners() : renderFA();
}

function playerVal(p) {
  const ageFac = Math.max(0.55, 1.25 - (p.age - 22) * 0.035);
  const base = p.isPitcher ? (p.vel - 135) * 2 + p.ctrl + p.stam + p.pitches[0].pow : (p.con + p.pow + p.spd + p.fld) * 0.85;
  return Math.round(base * ageFac);
}
function renderTradePlayers() {
  const oppT = getTeam(document.getElementById('trade-opp-team').value);
  const myT = getTeam(state.userTeamId);
  document.getElementById('trade-opp-player').innerHTML = oppT.players.map(p => `<option value="${p.id}">[${p.isPitcher?p.role:p.pos}] ${p.name} (${p.age}歳 / 評価:${playerVal(p)})</option>`).join('');
  document.getElementById('trade-my-player').innerHTML = myT.players.map(p => `<option value="${p.id}">[${p.isPitcher?p.role:p.pos}] ${p.name} (${p.age}歳 / 評価:${playerVal(p)})</option>`).join('');
  updateTradeProb();
}
function calcTradeProb() {
  const oppT = getTeam(document.getElementById('trade-opp-team').value), myT = getTeam(state.userTeamId);
  const oppP = oppT.players.find(x => x.id === document.getElementById('trade-opp-player').value);
  const myP = myT.players.find(x => x.id === document.getElementById('trade-my-player').value);
  const cash = Math.max(0, parseInt(document.getElementById('trade-cash').value) || 0);
  const offer = playerVal(myP) + cash / 250;
  const req = playerVal(oppP) * 1.05;
  return { prob: Math.min(95, Math.max(5, Math.round((offer / req) * 65))), oppT, myT, oppP, myP, cash };
}
function updateTradeProb() {
  const r = calcTradeProb();
  document.getElementById('trade-prob-box').innerHTML = `トレード成立予測確率：<strong style="font-size:16px; color:${r.prob>=60?'#4ade80':'#fde047'};">${r.prob}%</strong>（放出評価＋金銭 vs 相手希望選手評価）`;
}
function executeTrade() {
  const r = calcTradeProb();
  if (r.cash > r.myT.funds) return alert('追加金銭が所持資金を超えています！');
  if (Math.random() * 100 < r.prob) {
    r.myT.funds -= r.cash; r.oppT.funds += r.cash;
    r.myT.players = r.myT.players.filter(x => x.id !== r.myP.id);
    r.oppT.players = r.oppT.players.filter(x => x.id !== r.oppP.id);
    r.myT.players.push(r.oppP); r.oppT.players.push(r.myP);
    state.userLineupIds = r.myT.players.filter(p => !p.isPitcher).slice(0, 9).map(p => p.id);
    alert(`🎉 トレード成立！${r.oppP.name} を獲得しました！`);
    setNews(`🔄 トレード成立：${r.myP.name} ⇄ ${r.oppP.name}（${r.oppT.abbr}）`);
    updateHeader(); renderTradePlayers();
  } else {
    alert(`❌ 交渉決裂：${r.oppT.name} にトレードを断られました。条件を見直してください。`);
  }
}

// =========================================================================
// 7. 記録室 (打撃・投手・守備指標 [TZR/POS Adj/RngR/DPR/ARM/ErrR/FRM/BLK] & CSV)
// =========================================================================
const POS_MAP = { ALL:'ALL', C:'捕', '1B':'一', '2B':'二', '3B':'三', SS:'遊', LF:'左', CF:'中', RF:'右', DH:'DH' };
const POS_REV = { '捕':'C','一':'1B','二':'2B','三':'3B','遊':'SS','左':'LF','中':'CF','右':'RF','DH':'DH','外':'OF','内':'IF','投':'P' };
const POS_ADJ_143 = { '捕':12.5, '遊':7.5, '二':2.5, '三':2.5, '中':2.5, '左':-7.5, '右':-7.5, '一':-12.5, 'DH':-17.5, '投':0 };

function setRecTab(tab) {
  state.recTab = tab;
  state.sortCol = tab === 'bat' ? 'avg' : tab === 'pit' ? 'era' : 'tzr';
  state.sortAsc = (tab === 'pit');
  ['bat','pit','def'].forEach(k => document.getElementById(`rec-tab-${k}`).className = k === tab ? 'pw-btn gold sm' : 'pw-btn sec sm');
  document.getElementById('rec-sub-btns').classList.toggle('hidden', tab === 'def');
  document.getElementById('def-filter-ui').classList.toggle('hidden', tab !== 'def');
  if (tab === 'def') renderDefPills();
  renderRecords();
}
function setRecSub(sub) {
  state.recSub = sub;
  document.getElementById('rec-sub-basic').className = sub === 'basic' ? 'pw-btn sm' : 'pw-btn sec sm';
  document.getElementById('rec-sub-adv').className = sub === 'adv' ? 'pw-btn sm' : 'pw-btn sec sm';
  renderRecords();
}
function sortRec(col) {
  if (state.sortCol === col) state.sortAsc = !state.sortAsc;
  else { state.sortCol = col; state.sortAsc = ['era','fip','whip','bb9','hr9'].includes(col); }
  renderRecords();
}
function renderDefPills() {
  document.getElementById('def-pos-pills').innerHTML = Object.keys(POS_MAP).map(k =>
    `<button class="pos-pill ${state.defPos===k?'active':''}" onclick="state.defPos='${k}';renderDefPills();renderRecords();">${k}</button>`
  ).join('');
}
function setMinInn(v) {
  state.defMinInn = parseInt(v) || 0;
  document.getElementById('min-inn-slider').value = state.defMinInn;
  document.getElementById('min-inn-val').innerText = `${state.defMinInn} +`;
  renderRecords();
}

function calcBat(p) {
  const s = p.stats, b1 = s.h - s.b2 - s.b3 - s.hr, tb = b1 + s.b2*2 + s.b3*3 + s.hr*4;
  const avg = s.ab ? s.h/s.ab : 0, obpD = s.ab + s.bb + s.hbp + s.sf;
  const obp = obpD ? (s.h + s.bb + s.hbp)/obpD : 0, slg = s.ab ? tb/s.ab : 0, ops = obp + slg;
  const woba = obpD ? (0.69*s.bb + 0.72*s.hbp + 0.89*b1 + 1.27*s.b2 + 1.62*s.b3 + 2.10*s.hr)/obpD : 0;
  const wrcPlus = Math.round((woba / 0.305) * 100);
  const babipD = s.ab - s.so - s.hr + s.sf, babip = babipD > 0 ? (s.h - s.hr)/babipD : 0;
  const kPct = s.pa ? s.so/s.pa*100 : 0, bbPct = s.pa ? s.bb/s.pa*100 : 0;
  return { ...s, avg, obp, slg, ops, iso: slg - avg, woba, wrcPlus, babip, kPct, bbPct };
}
function calcPit(p) {
  const s = p.stats, ip = s.outs/3, ipStr = `${Math.floor(s.outs/3)}.${s.outs%3}`;
  const era = ip ? (s.per*9)/ip : 99.99, whip = ip ? (s.ph+s.pbb)/ip : 9.99;
  const k9 = ip ? (s.pso*9)/ip : 0, bb9 = ip ? (s.pbb*9)/ip : 0, hr9 = ip ? (s.phr*9)/ip : 0;
  const fip = ip ? ((13*s.phr + 3*(s.pbb+s.phbp) - 2*s.pso)/ip) + 3.05 : 99.99;
  const bf = s.outs + s.ph + s.pbb + s.phbp, kbbPct = bf ? ((s.pso - s.pbb)/bf)*100 : 0;
  return { ...s, ip, ipStr, era, whip, k9, bb9, hr9, fip, kbbPct };
}
function calcDef(p) {
  const s = p.stats, inn = s.defOuts / 3;
  const posAdj = (POS_ADJ_143[p.pos] || 0) * (inn / 1287);
  const tzr = s.rngR + s.dpr + s.armR + s.errR + s.frmR + s.blkR;
  return { inn, innStr: `${Math.floor(s.defOuts/3)}.${s.defOuts%3}`, tzr, posAdj, rngR:s.rngR, dpr:s.dpr, armR:s.armR, errR:s.errR, frmR:s.frmR, blkR:s.blkR };
}

function getFilteredDefRows() {
  const fLg = document.getElementById('rec-lg-filter').value;
  const q = (document.getElementById('def-search').value || '').trim().toLowerCase();
  let rows = [];
  state.teams.forEach(t => {
    if ((fLg === 'C' && t.lg !== 'C') || (fLg === 'P' && t.lg !== 'P') || (fLg === 'MINE' && t.id !== state.userTeamId)) return;
    t.players.filter(p => !p.isPitcher).forEach(p => {
      if (state.defPos !== 'ALL' && p.pos !== POS_MAP[state.defPos]) return;
      const m = calcDef(p);
      if (m.inn < state.defMinInn) return;
      if (q && !p.name.toLowerCase().includes(q) && !t.abbr.includes(q)) return;
      rows.push({ p, team: t, m });
    });
  });
  rows.sort((a,b) => state.sortAsc ? a.m[state.sortCol] - b.m[state.sortCol] : b.m[state.sortCol] - a.m[state.sortCol]);
  return rows;
}

function downloadDefenseCSV() {
  const rows = getFilteredDefRows();
  let csv = 'PLAYER,TEAM,POS,Inn,TZR,POS Adj,RngR,DPR,ARM,ErrR,FRM,BLK\n';
  rows.forEach(({p, team, m}) => {
    csv += `${p.name},${team.abbr},${POS_REV[p.pos]||p.pos},${m.inn.toFixed(1)},${m.tzr.toFixed(1)},${m.posAdj.toFixed(1)},${m.rngR.toFixed(1)},${m.dpr.toFixed(1)},${m.armR.toFixed(1)},${m.errR.toFixed(1)},${m.frmR.toFixed(1)},${m.blkR.toFixed(1)}\n`;
  });
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'npb2026_defense_stats.csv'; a.click();
}

function renderRecords() {
  const fLg = document.getElementById('rec-lg-filter').value;
  const th = document.getElementById('rec-thead'), tb = document.getElementById('rec-tbody');
  let pool = [];
  state.teams.forEach(t => {
    if ((fLg === 'C' && t.lg !== 'C') || (fLg === 'P' && t.lg !== 'P') || (fLg === 'MINE' && t.id !== state.userTeamId)) return;
    t.players.forEach(p => pool.push({ p, team: t }));
  });

  if (state.recTab === 'def') {
    const rows = getFilteredDefRows();
    const fmtR = v => `<span style="color:${v>0.5?'#4ade80':v<-0.5?'#f87171':'#cbd5e1'};">${v>=0?'+':''}${v.toFixed(1)}</span>`;
    th.innerHTML = `<tr><th>PLAYER</th><th>球団</th><th>POS</th><th onclick="sortRec('inn')">Inn</th><th onclick="sortRec('tzr')" style="color:#c084fc;">TZR</th><th onclick="sortRec('posAdj')">POS Adj</th><th onclick="sortRec('rngR')">RngR</th><th onclick="sortRec('dpr')">DPR</th><th onclick="sortRec('armR')">ARM</th><th onclick="sortRec('errR')">ErrR</th><th onclick="sortRec('frmR')">FRM</th><th onclick="sortRec('blkR')">BLK</th></tr>`;
    tb.innerHTML = rows.map(({p, team, m}) => `<tr>
      <td>${pLink(p,team.id)}</td><td><span class="tm-plate" style="background:${team.color};">${team.abbr}</span></td><td><strong>${POS_REV[p.pos]||p.pos}</strong></td>
      <td>${m.innStr}</td><td style="font-weight:900;">${fmtR(m.tzr)}</td><td>${fmtR(m.posAdj)}</td>
      <td>${fmtR(m.rngR)}</td><td>${fmtR(m.dpr)}</td><td>${fmtR(m.armR)}</td><td>${fmtR(m.errR)}</td>
      <td>${p.pos==='捕'?fmtR(m.frmR):'-'}</td><td>${p.pos==='捕'?fmtR(m.blkR):'-'}</td>
    </tr>`).join('');
  } else if (state.recTab === 'bat') {
    const rows = pool.filter(x => !x.p.isPitcher).map(x => ({ ...x, m: calcBat(x.p) }));
    rows.sort((a,b) => state.sortAsc ? a.m[state.sortCol] - b.m[state.sortCol] : b.m[state.sortCol] - a.m[state.sortCol]);
    if (state.recSub === 'basic') {
      th.innerHTML = `<tr><th>選手名</th><th>球団</th><th onclick="sortRec('avg')">打率</th><th onclick="sortRec('g')">試</th><th onclick="sortRec('pa')">打席</th><th onclick="sortRec('ab')">打数</th><th onclick="sortRec('h')">安打</th><th onclick="sortRec('b2')">二</th><th onclick="sortRec('b3')">三</th><th onclick="sortRec('hr')">本</th><th onclick="sortRec('rbi')">打点</th><th onclick="sortRec('sb')">盗塁</th><th onclick="sortRec('so')">三振</th><th onclick="sortRec('bb')">四球</th><th onclick="sortRec('gdp')">併殺</th><th onclick="sortRec('e')">失策</th></tr>`;
      tb.innerHTML = rows.slice(0, 60).map(({p, team, m}) => `<tr><td>${pLink(p,team.id)}</td><td><span class="tm-plate" style="background:${team.color};">${team.abbr}</span></td><td style="color:#fde047;font-weight:900;">${m.avg.toFixed(3).replace(/^0/,'')}</td><td>${m.g}</td><td>${m.pa}</td><td>${m.ab}</td><td>${m.h}</td><td>${m.b2}</td><td>${m.b3}</td><td style="color:#f87171;font-weight:900;">${m.hr}</td><td>${m.rbi}</td><td>${m.sb}</td><td>${m.so}</td><td>${m.bb}</td><td>${m.gdp}</td><td>${m.e}</td></tr>`).join('');
    } else {
      th.innerHTML = `<tr><th>選手名</th><th>球団</th><th onclick="sortRec('ops')">OPS</th><th onclick="sortRec('obp')">出塁率</th><th onclick="sortRec('slg')">長打率</th><th onclick="sortRec('woba')">wOBA</th><th onclick="sortRec('wrcPlus')">wRC+</th><th onclick="sortRec('iso')">ISO</th><th onclick="sortRec('babip')">BABIP</th><th onclick="sortRec('kPct')">K%</th><th onclick="sortRec('bbPct')">BB%</th></tr>`;
      tb.innerHTML = rows.slice(0, 60).map(({p, team, m}) => `<tr><td>${pLink(p,team.id)}</td><td><span class="tm-plate" style="background:${team.color};">${team.abbr}</span></td><td style="color:#fde047;font-weight:900;">${m.ops.toFixed(3)}</td><td>${m.obp.toFixed(3).replace(/^0/,'')}</td><td>${m.slg.toFixed(3).replace(/^0/,'')}</td><td style="color:#38bdf8;font-weight:900;">${m.woba.toFixed(3).replace(/^0/,'')}</td><td>${m.wrcPlus}</td><td>${m.iso.toFixed(3).replace(/^0/,'')}</td><td>${m.babip.toFixed(3).replace(/^0/,'')}</td><td>${m.kPct.toFixed(1)}%</td><td>${m.bbPct.toFixed(1)}%</td></tr>`).join('');
    }
  } else {
    const rows = pool.filter(x => x.p.isPitcher).map(x => ({ ...x, m: calcPit(x.p) }));
    rows.sort((a,b) => state.sortAsc ? a.m[state.sortCol] - b.m[state.sortCol] : b.m[state.sortCol] - a.m[state.sortCol]);
    if (state.recSub === 'basic') {
      th.innerHTML = `<tr><th>投手名</th><th>球団</th><th onclick="sortRec('era')">防御率</th><th onclick="sortRec('pg')">登</th><th onclick="sortRec('gs')">先</th><th onclick="sortRec('w')">勝</th><th onclick="sortRec('l')">敗</th><th onclick="sortRec('sv')">S</th><th onclick="sortRec('ip')">投球回</th><th onclick="sortRec('pitches')">球数</th><th onclick="sortRec('ph')">安打</th><th onclick="sortRec('phr')">本</th><th onclick="sortRec('pso')">三振</th><th onclick="sortRec('pbb')">四球</th><th onclick="sortRec('per')">自責</th></tr>`;
      tb.innerHTML = rows.slice(0, 60).map(({p, team, m}) => `<tr><td>${pLink(p,team.id)}</td><td><span class="tm-plate" style="background:${team.color};">${team.abbr}</span></td><td style="color:#fde047;font-weight:900;">${m.ip?m.era.toFixed(2):'-'}</td><td>${m.pg}</td><td>${m.gs}</td><td>${m.w}</td><td>${m.l}</td><td>${m.sv}</td><td>${m.ipStr}</td><td style="color:#38bdf8;">${m.pitches}</td><td>${m.ph}</td><td>${m.phr}</td><td style="color:#4ade80;">${m.pso}</td><td>${m.pbb}</td><td>${m.per}</td></tr>`).join('');
    } else {
      th.innerHTML = `<tr><th>投手名</th><th>球団</th><th onclick="sortRec('fip')">FIP</th><th onclick="sortRec('whip')">WHIP</th><th onclick="sortRec('k9')">K/9</th><th onclick="sortRec('bb9')">BB/9</th><th onclick="sortRec('kbbPct')">K-BB%</th><th onclick="sortRec('hr9')">HR/9</th></tr>`;
      tb.innerHTML = rows.slice(0, 60).map(({p, team, m}) => `<tr><td>${pLink(p,team.id)}</td><td><span class="tm-plate" style="background:${team.color};">${team.abbr}</span></td><td style="color:#38bdf8;font-weight:900;">${m.ip?m.fip.toFixed(2):'-'}</td><td style="color:#fde047;font-weight:900;">${m.ip?m.whip.toFixed(2):'-'}</td><td>${m.k9.toFixed(2)}</td><td>${m.bb9.toFixed(2)}</td><td style="color:#4ade80;">${m.kbbPct.toFixed(1)}%</td><td>${m.hr9.toFixed(2)}</td></tr>`).join('');
    }
  }
}

// =========================================================================
// 8. 選手データ一覧 & パワプロ風 選手詳細能力カードモーダル
// =========================================================================
function renderRoster() {
  const t = getTeam(document.getElementById('ros-team-sel').value || state.userTeamId);
  document.getElementById('ros-bat-body').innerHTML = t.players.filter(p => !p.isPitcher).map(p => `<tr>
    <td>${p.pos}</td><td>${pLink(p,t.id)}</td><td>${p.hand}</td><td>${p.age}歳</td>
    <td style="color:#fde047;font-weight:900;">${['','→','↗','↑','⇈'][p.traj]}${p.traj}</td>
    <td>${rkHTML(p.con)}</td><td>${rkHTML(p.pow)}</td><td>${rkHTML(p.spd)}</td><td>${rkHTML(p.arm)}</td><td>${rkHTML(p.fld)}</td><td>${rkHTML(p.cat)}</td>
    <td style="text-align:left;white-space:normal;">${p.abs.map(tokuBadge).join('') || '-'}</td>
  </tr>`).join('');
  document.getElementById('ros-pit-body').innerHTML = t.players.filter(p => p.isPitcher).map(p => `<tr>
    <td>${p.role}</td><td>${pLink(p,t.id)}</td><td>${p.hand}</td><td>${p.age}歳</td><td>${p.vel}km</td><td>${rkHTML(p.ctrl)}</td><td>${stamHTML(p.curStam,p.stam)}</td>
    <td style="text-align:left;white-space:normal;">${p.pitches.map(pt=>`<span style="display:inline-block;background:#1e293b;border:1px solid #475569;border-radius:4px;padding:1px 5px;margin:1px;font-size:11px;"><strong style="color:#38bdf8;">${pt.name}</strong>${pt.lv>1?pt.lv:''} 威${rkMini(pt.pow)}制${rkMini(pt.ctrl)} ${pt.use}%</span>`).join('')}</td>
    <td style="text-align:left;white-space:normal;">${p.abs.map(tokuBadge).join('') || '-'}</td>
  </tr>`).join('');
}

function openPlayerModal(tid, pid) {
  const t = getTeam(tid), p = t.players.find(x => x.id === pid);
  if (!p) return;
  const statsBox = p.isPitcher
    ? `<div class="stat-grid">
        <div class="stat-item"><span>最高球速</span><strong style="color:#fde047;">${p.vel} km/h</strong></div>
        <div class="stat-item"><span>コントロール</span><span>${rkHTML(p.ctrl)}</span></div>
        <div class="stat-item"><span>スタミナ</span><span>${rkHTML(p.stam)}</span></div>
        <div class="stat-item"><span>守備力</span><span>${rkHTML(p.fld)}</span></div>
        <div class="stat-item"><span>捕球</span><span>${rkHTML(p.cat)}</span></div>
        <div class="stat-item"><span>残スタミナ</span><span>${Math.round(p.curStam)}/${p.stam}</span></div>
      </div>
      <div style="margin-top:8px; background:#1e293b; padding:8px; border-radius:8px;">
        <div style="font-size:11.5px; color:#38bdf8; font-weight:bold; margin-bottom:4px;">プロスピ式 独立球種パラメータ</div>
        ${p.pitches.map(pt=>`<span style="display:inline-block;background:#0f172a;border:1px solid #475569;border-radius:5px;padding:3px 7px;margin:2px;font-size:12px;"><strong style="color:#fde047;">${pt.name}</strong> 変${pt.lv} ／ 球威${rkHTML(pt.pow)} ／ 制球${rkHTML(pt.ctrl)} (${pt.use}%)</span>`).join('')}
      </div>`
    : `<div class="stat-grid">
        <div class="stat-item"><span>弾道</span><strong style="color:#fde047;">${['','→','↗','↑','⇈'][p.traj]} ${p.traj}</strong></div>
        <div class="stat-item"><span>ミート</span><span>${rkHTML(p.con)}</span></div>
        <div class="stat-item"><span>パワー</span><span>${rkHTML(p.pow)}</span></div>
        <div class="stat-item"><span>走力</span><span>${rkHTML(p.spd)}</span></div>
        <div class="stat-item"><span>肩力</span><span>${rkHTML(p.arm)}</span></div>
        <div class="stat-item"><span>守備力</span><span>${rkHTML(p.fld)}</span></div>
        <div class="stat-item"><span>捕球</span><span>${rkHTML(p.cat)}</span></div>
        <div class="stat-item"><span>選球眼</span><span>${rkHTML(p.disc)}</span></div>
        ${p.pos==='捕'?`<div class="stat-item"><span>FRM / BLK</span><span>${rkMini(p.frm)}${p.frm} / ${rkMini(p.blk)}${p.blk}</span></div>`:`<div class="stat-item"><span>投打</span><span>${p.hand}</span></div>`}
      </div>`;

  document.getElementById('player-modal-body').innerHTML = `
    <div class="flex between" style="margin-bottom:10px;">
      <div class="flex">
        <span class="tm-plate" style="background:${t.color};">${t.abbr}</span>
        <strong style="font-size:20px; color:#fde047;">${p.name}</strong>
        <span style="font-size:13px; color:#cbd5e1;">[${p.isPitcher?p.role:p.pos}] ${p.hand} ／ ${p.age}歳</span>
      </div>
      <button class="pw-btn red sm" onclick="closePlayerModal()">✖ 閉じる</button>
    </div>
    ${statsBox}
    <div style="margin-top:10px;">
      <div style="font-size:12px; color:#cbd5e1; margin-bottom:4px;">特殊能力（カーソルを合わせる／クリックで正確な発動条件と効果を表示）</div>
      <div>${p.abs.length ? p.abs.map(tokuBadge).join('') : '<span style="color:#64748b;">なし</span>'}</div>
      <div id="modal-toku-tip" class="toku-desc-box">特殊能力バッジにカーソルを合わせると、逐球エンジン内での具体的な計算効果が表示されます。</div>
    </div>`;
  document.getElementById('player-modal').classList.remove('hidden');
}
function closePlayerModal() { document.getElementById('player-modal').classList.add('hidden'); }

initSetup();
