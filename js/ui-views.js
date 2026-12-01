/* =========================================================
 * js/ui-views.js
 * 全畫面渲染器（100% 零刪減完整主機還原版）：
 * - 早送主頁（三日賽程 / 央洋聯順位 / 速報 / 14項采配 Dock）
 * - 投手1軍登錄＋起用法 & 野手1軍登錄＋ベストオーダー（含ロック鎖定）
 * - チーム設定完整版（左側主機MENU / 5欄1・2軍調子矩陣 / 原創選手参加）
 * - 春季キャンプ・練習設定（基本・特殊練習分頁 / 6方向球種表）
 * - 紀錄室完整版（雙欄總覽 / 詳細＆Saber排行 / 対戦表 / 交流戦 /
 *   試合種類別勝敗表 / 全隊投打守明細表 / 月間MVP / 全明星票選 / 殿堂名鑑）
 * - 年間表彰式（紅幕金框 ベストナイン＆個人タイトル）
 * - 季後賽對戰樹 / 國際賽（侍ジャパン）/ 新外国人探索 / 球団財務
 * - ドラフト指名（12指標標籤列 / 右側即時球探卡 / 多輪指名）
 * - 契約更改（雙欄12項轉身彈窗 / 新舊教練能力對比卡）
 * - FA交渉（底部焦點卡）＆ 自由契約獲得 / トレード（5守位篩選＋現金）
 * - 選手完整 7 分頁能力卡（含 9 守位適性網格、野手起用方針、潛力條與成長型）
 * ========================================================= */
(function (global) {
  'use strict';

  const D = () => global.PawaData;

  function posGroupClass(pos) {
    if (pos === 'P') return 'pos-P';
    if (pos === 'C') return 'pos-C';
    if (pos === 'DH') return 'pos-DH';
    if (['LF', 'CF', 'RF', 'OF'].includes(pos)) return 'pos-OF';
    return 'pos-IF';
  }

  function renderRankBadge(val) {
    const r = typeof val === 'string' ? val : D().getRank(val);
    return `<span class="rank-badge rank-${r}">${r}</span>`;
  }

  function renderConditionFace(cond) {
    const c = D().clamp(cond || 3, 1, 5);
    const icons = { 5: '😄', 4: '🙂', 3: '😐', 2: '🙁', 1: '😣' };
    return `<span class="cond-face cond-${c}" title="調子 ${c}/5">${icons[c]}</span>`;
  }

  function fmtAvg(v) {
    if (!v || isNaN(v)) return '.000';
    return v >= 1 ? v.toFixed(3) : v.toFixed(3).replace(/^0/, '');
  }

  function hashNum(str) {
    let h = 0;
    const s = String(str || '0');
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  // ==================== 數據計算核心 ====================
  function calcBatterMetrics(s) {
    s = s || D().createEmptyStats();
    const avg = s.ab > 0 ? s.h / s.ab : 0;
    const obp = s.pa > 0 ? (s.h + s.bb) / s.pa : 0;
    const singles = Math.max(0, s.h - s.doubles - s.triples - s.hr);
    const tb = singles + s.doubles * 2 + s.triples * 3 + s.hr * 4;
    const slg = s.ab > 0 ? tb / s.ab : 0;
    const ops = obp + slg;
    const iso = slg - avg;
    const bbPct = s.pa > 0 ? (s.bb / s.pa) * 100 : 0;
    const kPct = s.pa > 0 ? (s.so / s.pa) * 100 : 0;
    const babipDen = Math.max(1, s.ab - s.so - s.hr);
    const babip = s.ab > 0 ? Math.max(0, s.h - s.hr) / babipDen : 0;
    const woba = s.pa > 0 ? (0.69 * s.bb + 0.89 * singles + 1.27 * s.doubles + 1.62 * s.triples + 2.10 * s.hr) / s.pa : 0;
    const outs = Math.max(1, (s.ab - s.h) + (s.cs || 0));
    const rc = s.pa > 0 ? ((s.h + s.bb) * tb) / Math.max(1, s.ab + s.bb) : 0;
    const rc27 = s.pa > 0 ? (rc / outs) * 27 : 0;
    return { avg, obp, slg, ops, iso, bbPct, kPct, babip, woba, rc27, tb };
  }

  function calcPitcherMetrics(s) {
    s = s || D().createEmptyStats();
    const ip = (s.ipOuts || 0) / 3;
    const era = ip > 0 ? (s.er * 9) / ip : 0;
    const whip = ip > 0 ? (s.ha + s.bba) / ip : 0;
    const k9 = ip > 0 ? (s.k * 9) / ip : 0;
    const bb9 = ip > 0 ? (s.bba * 9) / ip : 0;
    const hr9 = ip > 0 ? (s.hra * 9) / ip : 0;
    const kbb = s.bba > 0 ? s.k / s.bba : s.k;
    const fip = ip > 0 ? ((13 * s.hra + 3 * s.bba - 2 * s.k) / ip) + 3.10 : 0;
    const winPct = (s.w + s.l) > 0 ? s.w / (s.w + s.l) : 0;
    const ipStr = `${Math.floor((s.ipOuts || 0) / 3)}${(s.ipOuts || 0) % 3 === 1 ? '⅓' : (s.ipOuts || 0) % 3 === 2 ? '⅔' : ''}`;
    return { ip, ipStr, era, whip, k9, bb9, hr9, kbb, fip, winPct };
  }

  // 從實際賽程計算「試合種類別勝敗表」
  function computeGameTypeSplits(state) {
    const map = {};
    Object.values(state.teams).forEach((t) => {
      map[t.id] = {
        team: t,
        home: { w: 0, l: 0, d: 0 },
        away: { w: 0, l: 0, d: 0 },
        oneRun: { w: 0, l: 0 },
        extra: { w: 0, l: 0, d: 0 },
        shutout: { w: 0, l: 0 },
        inter: t.interleagueRecord || { w: 0, l: 0, d: 0 }
      };
    });

    (state.schedule || []).forEach((day) => {
      (day.games || []).forEach((g) => {
        if (!g.result) return;
        const r = g.result;
        const h = map[g.homeId];
        const a = map[g.awayId];
        if (!h || !a) return;

        const isDraw = r.homeScore === r.awayScore;
        const hWon = r.homeScore > r.awayScore;
        const diff = Math.abs(r.homeScore - r.awayScore);
        const isExtra = (r.homeInnings?.length || 9) > 9 || (r.awayInnings?.length || 9) > 9;

        if (isDraw) {
          h.home.d++; a.away.d++;
          if (isExtra) { h.extra.d++; a.extra.d++; }
        } else if (hWon) {
          h.home.w++; a.away.l++;
          if (diff === 1) { h.oneRun.w++; a.oneRun.l++; }
          if (isExtra) { h.extra.w++; a.extra.l++; }
          if (r.awayScore === 0) { h.shutout.w++; a.shutout.l++; }
        } else {
          a.away.w++; h.home.l++;
          if (diff === 1) { a.oneRun.w++; h.oneRun.l++; }
          if (isExtra) { a.extra.w++; h.extra.l++; }
          if (r.homeScore === 0) { a.shutout.w++; h.shutout.l++; }
        }
      });
    });
    return Object.values(map);
  }

  // 預估球員轉任教練後的能力卡資料
  function buildCoachPreview(player, role) {
    const trainRank = player.stars >= 430 ? 'A' : player.stars >= 340 ? 'B' : 'C';
    const analyzeRank = (player.batting?.eye >= 70 || player.pitching?.control >= 72 || player.stars >= 410) ? 'B' : 'C';
    const style = player.isPitcher
      ? (player.pitching.avgVelocity >= 149 ? '本格派育成タイプ' : '技巧派制球タイプ')
      : (player.batting.power >= 72 ? 'スラッガータイプ' : player.batting.speed >= 72 ? 'スピードスター型' : 'アベレージヒッター型');
    const skills = (player.abilities || []).slice(0, 3).map((a, idx) => ({ name: a, lv: Math.max(1, 3 - idx) }));
    if (skills.length === 0) {
      skills.push(player.isPitcher ? { name: 'キレ○', lv: 2 } : { name: '流し打ち', lv: 2 });
    }
    return {
      name: player.name,
      role,
      age: player.age,
      years: 1,
      salary: Math.max(2500, Math.round(player.stars * 14)),
      trainRank,
      analyzeRank,
      style,
      skills
    };
  }

  // 球團支配下人數統計列
  function renderRosterHeadcountBar(team, funds) {
    const r = team.roster || [];
    const cnt = {
      P: r.filter((p) => p.isPitcher).length,
      B: r.filter((p) => !p.isPitcher).length,
      C: r.filter((p) => p.mainPos === 'C').length,
      '1B': r.filter((p) => p.mainPos === '1B').length,
      '2B': r.filter((p) => p.mainPos === '2B').length,
      '3B': r.filter((p) => p.mainPos === '3B').length,
      SS: r.filter((p) => p.mainPos === 'SS').length,
      OF: r.filter((p) => ['LF', 'CF', 'RF', 'OF'].includes(p.mainPos)).length
    };
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:linear-gradient(180deg,#eff6ff 0%,#dbeafe 100%);border:2px solid #2563eb;border-radius:8px;padding:7px 12px;margin-bottom:10px;font-weight:900;font-size:12px;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="army-tag army-1" style="font-size:12px;padding:3px 8px;">計 ${r.length}/70人</span>
          <span><span class="pos-tag pos-P">投</span> ${cnt.P}</span>
          <span><span class="army-tag army-1">野</span> ${cnt.B}</span>
          <span><span class="pos-tag pos-C">捕</span> ${cnt.C}</span>
          <span><span class="pos-tag pos-IF">一</span> ${cnt['1B']}</span>
          <span><span class="pos-tag pos-IF">二</span> ${cnt['2B']}</span>
          <span><span class="pos-tag pos-IF">三</span> ${cnt['3B']}</span>
          <span><span class="pos-tag pos-IF">遊</span> ${cnt.SS}</span>
          <span><span class="pos-tag pos-OF">外</span> ${cnt.OF}</span>
        </div>
        <div style="background:linear-gradient(180deg,#fef08a 0%,#eab308 100%);border:2px solid #a16207;border-radius:6px;padding:3px 12px;color:#422006;font-size:14px;">
          所持金：${(funds || 0).toLocaleString()} P
        </div>
      </div>
    `;
  }

  // SVG 十字變化球盤
  function renderPitchDiamondSVG(pitches) {
    const byDir = {};
    (pitches || []).forEach((pt) => { byDir[pt.dir] = pt; });
    const dirs = [
      { key: 'LEFT',       x2: 26,  y2: 65,  lx: 20,  ly: 52 },
      { key: 'RIGHT',      x2: 174, y2: 65,  lx: 160, ly: 52 },
      { key: 'DOWN',       x2: 100, y2: 122, lx: 100, ly: 136 },
      { key: 'DOWN_LEFT',  x2: 46,  y2: 112, lx: 34,  ly: 126 },
      { key: 'DOWN_RIGHT', x2: 154, y2: 112, lx: 166, ly: 126 }
    ];
    const segs = dirs.map((d) => {
      const pt = byDir[d.key];
      const lvl = pt ? pt.level : 0;
      const sx = 100, sy = 65;
      let dots = '';
      for (let i = 1; i <= 7; i++) {
        const t = i / 7.5;
        const cx = sx + (d.x2 - sx) * t;
        const cy = sy + (d.y2 - sy) * t;
        const fill = i <= lvl ? (lvl >= 5 ? '#f97316' : '#facc15') : '#bfdbfe';
        dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="${fill}" stroke="#1e3a8a" stroke-width="0.7"/>`;
      }
      const label = pt ? `<text x="${d.lx}" y="${d.ly}" font-size="8.8" font-weight="900" fill="#0f172a" text-anchor="middle">${pt.name}</text>` : '';
      return `<line x1="${sx}" y1="${sy}" x2="${d.x2}" y2="${d.y2}" stroke="#93c5fd" stroke-width="4" stroke-linecap="round"/>${dots}${label}`;
    }).join('');
    const upPt = byDir.UP ? byDir.UP.name : '';
    return `
      <svg viewBox="0 0 200 144" width="100%" height="132" style="display:block;margin:0 auto;">
        <text x="100" y="14" font-size="9.5" font-weight="900" fill="#1e3a8a" text-anchor="middle">ストレート${upPt ? ' / ' + upPt : ''}</text>
        <polygon points="100,24 94,35 106,35" fill="#ef4444" stroke="#7f1d1d" stroke-width="1"/>
        ${segs}
        <circle cx="100" cy="65" r="9" fill="#ffffff" stroke="#1e3a8a" stroke-width="2"/>
        <text x="100" y="68.5" font-size="8" font-weight="900" fill="#dc2626" text-anchor="middle">⚾</text>
      </svg>
    `;
  }

  function renderPitchDirCells(pitches) {
    const map = {};
    (pitches || []).forEach((pt) => { map[pt.dir] = pt.level; });
    return ['UP', 'LEFT', 'DOWN_LEFT', 'DOWN', 'DOWN_RIGHT', 'RIGHT']
      .map((dir) => `<td style="color:#1d4ed8;">${map[dir] || ''}</td>`).join('');
  }

  // 右側即時迷你能力卡
  function renderMiniPlayerCard(p) {
    if (!p) {
      return `<div class="mini-card"><div style="text-align:center;color:#64748b;padding:30px 8px;font-weight:800;">請點擊任一選手檢視即時能力</div></div>`;
    }
    if (p.isPitcher) {
      const m = calcPitcherMetrics(p.seasonStats);
      const pt = p.pitching;
      return `
        <div class="mini-card">
          <div class="mini-card-top">
            <span class="nameplate pos-P" data-action="open-player" data-pid="${p.id}">${p.name}</span>
            <div style="text-align:right;font-size:12px;font-weight:900;">
              <div>防 ${m.era.toFixed(2)}</div>
              <div style="color:#1d4ed8;">均${pt.avgVelocity} / 最${pt.maxVelocity}km/h</div>
            </div>
          </div>
          <div class="mini-stat-row"><span>${p.batsThrows}</span><span>適性 先${pt.aptitude.sp} 中${pt.aptitude.rp} 抑${pt.aptitude.cl}</span></div>
          <div class="mini-stat-row"><span>コントロール</span><span>${renderRankBadge(pt.control)} ${pt.control}</span></div>
          <div class="mini-stat-row"><span>スタミナ</span><span>${renderRankBadge(pt.stamina)} ${pt.stamina}</span></div>
          <div class="mini-stat-row"><span>起用法 / 疲勞</span><span>${pt.usage} (${p.fatigue || 0}%)</span></div>
          <div class="pitch-diamond-wrap">${renderPitchDiamondSVG(pt.pitches)}</div>
          <button class="pawa-ctrl-btn blue" style="width:100%;justify-content:center;margin-top:8px;" data-action="open-player" data-pid="${p.id}">詳細選手能力卡 (7分頁)</button>
        </div>
      `;
    } else {
      const m = calcBatterMetrics(p.seasonStats);
      const b = p.batting;
      return `
        <div class="mini-card">
          <div class="mini-card-top">
            <span class="nameplate ${posGroupClass(p.mainPos)}" data-action="open-player" data-pid="${p.id}">${p.name}</span>
            <div style="text-align:right;font-size:12px;font-weight:900;color:#1d4ed8;">★ ${p.stars}</div>
          </div>
          <div class="mini-stat-row"><span>${p.batsThrows} / ${D().POS_LABEL_JA[p.mainPos]}</span><span>弾道 ${b.trajectory} ↗</span></div>
          <div class="mini-stat-row"><span>ミート</span><span>${renderRankBadge(b.contact)} ${b.contact}</span></div>
          <div class="mini-stat-row"><span>パワー</span><span>${renderRankBadge(b.power)} ${b.power}</span></div>
          <div class="mini-stat-row" style="background:#fefce8;"><span>巧打 (耐三振)</span><span>${renderRankBadge(b.takuda)} ${b.takuda}</span></div>
          <div class="mini-stat-row" style="background:#f0fdf4;"><span>選球 (選保送)</span><span>${renderRankBadge(b.eye)} ${b.eye}</span></div>
          <div class="mini-stat-row"><span>走力 / 肩力 / 守備</span><span>${renderRankBadge(b.speed)} ${renderRankBadge(b.arm)} ${renderRankBadge(b.fielding)}</span></div>
          <div class="mini-stat-row" style="background:#dbeafe;"><span>成績</span><span>${fmtAvg(m.avg)} ${p.seasonStats.hr}本 ${p.seasonStats.rbi}点</span></div>
          <button class="pawa-ctrl-btn blue" style="width:100%;justify-content:center;margin-top:8px;" data-action="open-player" data-pid="${p.id}">詳細選手能力卡 (7分頁)</button>
        </div>
      `;
    }
  }

  // ==================== 1. 早送主頁 + 14項直連 Dock ====================
  function renderHomeView(state) {
    const userTeam = state.teams[state.userTeamId];
    const magic = global.PawaSim.calcMagicNumber(state, state.userTeamId);

    const dayIndices = [state.dayIndex - 1, state.dayIndex, state.dayIndex + 1];
    const daysHtml = dayIndices.map((idx, pos) => {
      const schedDay = state.schedule[idx];
      if (!schedDay) {
        const label = idx >= state.schedule.length ? '季後賽 / 休季' : '-';
        const txt = idx >= state.schedule.length ? (state.phase === 'draft' || state.phase === 'offseason' ? 'オフシーズン' : 'ポストシーズン') : '開幕前';
        return `<div class="day-col"><div class="day-header">${label}</div><div class="day-body offday"><div class="offday-text" style="font-size:24px;">${txt}</div></div></div>`;
      }
      const isToday = pos === 1;
      if (schedDay.games.length === 0) {
        return `
          <div class="day-col ${isToday ? 'today' : ''}">
            <div class="day-header">${schedDay.label}</div>
            <div class="day-body offday"><div class="offday-text">${schedDay.specialLabel || '移動日'}</div></div>
          </div>
        `;
      }
      const gamesHtml = schedDay.games.map((g) => {
        const home = state.teams[g.homeId];
        const away = state.teams[g.awayId];
        const isUser = g.homeId === state.userTeamId || g.awayId === state.userTeamId;
        const leagueCls = home.league !== away.league ? 'il' : (home.league === 'CL' ? 'cl' : 'pl');
        if (g.result) {
          return `
            <div class="match-card ${isUser ? 'user-game' : ''}">
              <div class="match-teams">
                <span class="mini-logo" style="background:${home.color};">${home.code}</span>
                <span class="mini-logo" style="background:${away.color};">${away.code}</span>
              </div>
              <div class="match-score-bar">${g.result.homeScore} - ${g.result.awayScore}</div>
            </div>
          `;
        }
        return `
          <div class="match-card scheduled ${leagueCls} ${isUser ? 'user-game' : ''}">
            <div class="match-teams">
              <span class="mini-logo" style="background:${home.color};">${home.code}</span>
              <span class="mini-logo" style="background:${away.color};">${away.code}</span>
            </div>
            <div class="match-stadium-bar">${home.stadium}</div>
          </div>
        `;
      }).join('');
      return `
        <div class="day-col ${isToday ? 'today' : ''}">
          <div class="day-header">${schedDay.label}</div>
          <div class="day-body">${gamesHtml}</div>
        </div>
      `;
    }).join('');

    const renderLeagueStandings = (league, cls, title) => {
      const list = Object.values(state.teams)
        .filter((t) => t.league === league)
        .sort((a, b) => {
          const pa = a.record.w / Math.max(1, a.record.w + a.record.l);
          const pb = b.record.w / Math.max(1, b.record.w + b.record.l);
          return pb - pa || b.record.w - a.record.w;
        });
      const top = list[0];
      const rows = list.map((t, i) => {
        const gbVal = ((top.record.w - t.record.w) + (t.record.l - top.record.l)) / 2;
        const gbStr = i === 0 ? '-' : gbVal.toFixed(1);
        return `
          <div class="st-row ${t.id === state.userTeamId ? 'is-user' : ''}">
            <div class="st-rank">${i + 1}</div>
            <div class="st-team-pill" style="background:${t.color};">${t.shortName}</div>
            <div class="st-gb">${gbStr}</div>
          </div>
        `;
      }).join('');
      return `<div class="st-league-col ${cls}"><div class="st-league-title ${cls}">${title}</div>${rows}</div>`;
    };

    const newsHtml = (state.newsLog || []).slice(0, 10).map((n) => `<div class="news-item">${n}</div>`).join('');
    const phaseLabelMap = {
      regular: '例行賽', interleague: 'セ・パ交流戦', cs_first: 'CS ファースト',
      cs_final: 'CS ファイナル', japan_series: '日本シリーズ', draft: 'ドラフト・オフ', offseason: 'オフシーズン'
    };
    const isOffseason = state.phase === 'draft' || state.phase === 'offseason';
    const isPostseason = ['cs_first', 'cs_final', 'japan_series'].includes(state.phase);

    const bannerText = state.isSimulating
      ? `▶ ${state.ffTargetLabel || '日程'} まで早送り中...`
      : `⏸ ${phaseLabelMap[state.phase] || 'ペナント'} — ${state.currentDateStr}（${userTeam.shortName} ${userTeam.record.w}勝 ${userTeam.record.l}敗 ${userTeam.record.d}分${magic !== null ? ' / M' + magic : ''}）`;

    const dockItems = [
      { id: 'team_overview', label: 'チーム設定（主機總覽）', sub: '左側MENU / 1・2軍調子' },
      { id: 'pitcher_reg',   label: '投手 1軍登録・起用法',   sub: '先発輪值 / 牛棚角色' },
      { id: 'batter_reg',    label: '野手 1軍登録・オーダー', sub: 'DHあり・なし / 控え' },
      { id: 'camp',          label: '練習設定・キャンプ',     sub: '四維強化 / 球種 / 転向' },
      { id: 'records',       label: '記録室（完整報表）',     sub: '排行 / 勝敗種別 / 票選' },
      { id: 'awards',        label: '年間表彰・タイトル',     sub: 'ベストナイン・個人王' },
      { id: 'postseason',    label: 'CS・日本シリーズ',       sub: isPostseason ? '🔥 激戰進行中' : '季後賽對戰樹' },
      { id: 'wbc',           label: '国際大会 (侍ジャパン)',   sub: '12球團精鋭出征' },
      { id: 'foreign',       label: '新外国人探索',           sub: '北美 / 中南美 / 韓台' },
      { id: 'finance',       label: '球団財務・施設投資',     sub: `殘金 ${(state.funds / 10000).toFixed(0)}萬P` },
      { id: 'draft',         label: 'ドラフト指名 (12指標)',  sub: `第${state.draftRound || 1}巡 / 潛力球探` },
      { id: 'contract',      label: '契約更改・教練転身',     sub: '12項轉身 / 新舊教練比較' },
      { id: 'fa',            label: 'FA交渉・自由契約',       sub: '焦點卡 / 自由獲得' },
      { id: 'trade',         label: 'トレード交渉',           sub: '5守位篩選＋現金' }
    ];

    const workspaceHtml = (!state.isSimulating && state.activePanel)
      ? renderInlineWorkspace(state)
      : '';

    return `
      <div class="home-top-grid">
        <div>
          <div class="home-banner ${state.isSimulating ? '' : 'paused'}">
            <span>${bannerText}</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${state.isSimulating
                ? `<button class="pawa-ctrl-btn danger" data-action="stop-ff">⏹ 早送り中止</button>`
                : isOffseason
                  ? `<button class="pawa-ctrl-btn primary" data-action="next-season">🌸 進入 ${state.year + 1} 年春訓</button>`
                  : `
                    <button class="pawa-ctrl-btn primary" data-action="step-day">▶ 1日進める</button>
                    <button class="pawa-ctrl-btn primary" data-action="start-ff" data-days="7">⏩ 7日</button>
                    <button class="pawa-ctrl-btn primary" data-action="start-ff" data-days="30">⏩ 30日</button>
                    <button class="pawa-ctrl-btn blue" data-action="open-ff-menu">⚙ 早送り設定</button>
                  `}
            </div>
          </div>
          <div class="schedule-board">
            <div class="days-grid">${daysHtml}</div>
          </div>
        </div>
        <div class="standings-mini-panel">
          ${renderLeagueStandings('CL', 'cl', 'セ・リーグ')}
          ${renderLeagueStandings('PL', 'pl', 'パ・リーグ')}
        </div>
      </div>

      <div class="news-ticker-box">${newsHtml}</div>

      <div class="home-command-dock ${state.isSimulating ? 'locked-sim' : ''}">
        <div class="dock-header">
          <div class="dock-title">
            <span>📋 チーム設定・全機能采配パネル（主頁直連）</span>
            <span class="dock-status-pill">${state.isSimulating ? '早送り中・停止即可操作' : '操作解鎖中'}</span>
          </div>
          <div style="display:flex;gap:6px;">
            ${isOffseason ? `<button class="pawa-ctrl-btn primary" data-action="next-season">🌸 邁入新球季 (${state.year + 1})</button>` : ''}
            ${state.activePanel ? `<button class="pawa-ctrl-btn" data-action="close-panel">▲ 收合下方采配面板</button>` : ''}
          </div>
        </div>
        <div class="dock-btn-grid">
          ${dockItems.map((it) => `
            <button class="dock-btn ${state.activePanel === it.id ? 'active' : ''}" data-action="open-panel" data-panel="${it.id}">
              ${it.label}<small>${it.sub}</small>
            </button>
          `).join('')}
        </div>
      </div>

      ${workspaceHtml}
    `;
  }

  // ==================== 2. 工作區路由 ====================
  function renderInlineWorkspace(state) {
    const titles = {
      team_overview: 'チーム設定 — 左側 MENU ＆ 1・2軍 調子名牌總覽',
      pitcher_reg:   '投手 1軍登録 ＋ 投手起用法（一體化采配）',
      batter_reg:    '野手 1軍登録 ＋ ベストオーダー（DHあり / DHなし）',
      camp:          '春季キャンプ・練習設定（能力強化 / 球種習得 / 守位転向）',
      records:       '記録室 — 雙欄總覽 / 排行榜 / 勝敗種別 / 全隊明細 / 月間MVP / 全明星票選',
      awards:        '年間表彰式 — セ・パ ベストナイン＆個人タイトル',
      postseason:    'ポストシーズン — クライマックスシリーズ ＆ 日本シリーズ',
      wbc:           '国際大会 — 侍ジャパン代表招集・世界一決定戦',
      foreign:       '新外国人探索 — 海外スカウト派遣・獲得報告',
      finance:       '球団財務・施設投資・観客動員レポート',
      draft:         `ドラフト指名会議（第${state.draftRound || 1}巡目）— 12指標切換 ＆ 即時球探報告`,
      contract:      '契約更改 — 雙欄轉身選單 ＆ 新舊教練能力比較卡',
      fa:            'FA選手交渉選択（底部焦點卡）＆ 自由契約選手獲得',
      trade:         'トレード — 5守位篩選 ＆ 球員現金籌碼交易'
    };

    let content = '';
    switch (state.activePanel) {
      case 'team_overview': content = renderTeamOverviewPanel(state); break;
      case 'pitcher_reg':   content = renderPitcherUnifiedPanel(state); break;
      case 'batter_reg':    content = renderBatterUnifiedPanel(state); break;
      case 'camp':          content = renderCampPanel(state); break;
      case 'records':       content = renderRecordsPanel(state); break;
      case 'awards':        content = renderAwardsPanel(state); break;
      case 'postseason':    content = renderPostseasonPanel(state); break;
      case 'wbc':           content = renderWbcPanel(state); break;
      case 'foreign':       content = renderForeignPanel(state); break;
      case 'finance':       content = renderFinancePanel(state); break;
      case 'draft':         content = renderDraftPanel(state); break;
      case 'contract':      content = renderContractPanel(state); break;
      case 'fa':            content = renderFaPanel(state); break;
      case 'trade':         content = renderTradePanel(state); break;
      default: content = '';
    }

    return `
      <div class="inline-workspace" id="inline-workspace">
        <div class="workspace-bar">
          <span>${titles[state.activePanel] || '管理面板'}</span>
          <button class="pawa-ctrl-btn" data-action="close-panel">✕ 關閉面板返回早送</button>
        </div>
        <div class="workspace-body">${content}</div>
      </div>
    `;
  }

  // ==================== 2A. チーム設定完整版（對照主機版左選單＋右5欄矩陣） ====================
  function renderTeamOverviewPanel(state) {
    const team = state.teams[state.userTeamId];
    const g1 = team.roster.filter((p) => p.isFirstTeam);
    const g2 = team.roster.filter((p) => !p.isFirstTeam);
    const tab = state.uiTeamTab || 'players'; // players | info1 | original
    const ts = state.teamSettings || {};
    const coaches = state.coaches || [];
    const opts = ['消極', '標準', '積極'];

    let rightBody = '';
    if (tab === 'players') {
      const render5Col = (list) => `
        <div class="ts-5col-grid">
          ${list.map((p) => `
            <div class="slot-card" style="padding:3px 5px;" data-action="open-player" data-pid="${p.id}">
              <span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;min-width:0;font-size:12px;padding:2px 4px;">${p.name}</span>
              ${renderConditionFace(p.condition)}
            </div>
          `).join('')}
        </div>
      `;
      rightBody = `
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
          <span class="army-tag army-1" style="font-size:13px;padding:3px 10px;">1軍 (${g1.length}名)</span>
          <span style="font-size:12px;color:#475569;font-weight:800;">點擊任一名牌立即開啟 7 分頁能力卡</span>
        </div>
        ${render5Col(g1)}
        <div style="display:flex;align-items:center;gap:8px;margin:12px 0 6px;">
          <span class="army-tag army-2" style="font-size:13px;padding:3px 10px;">2軍 (${g2.length}名)</span>
        </div>
        ${render5Col(g2)}
      `;
    } else if (tab === 'info1') {
      rightBody = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div class="pawa-box">
            <div class="pawa-box-head"><span>🧠 思考設定（監督采配方針）</span></div>
            <div class="pawa-box-body">
              <label class="mini-stat-row"><span>犠打・バント</span>
                <select class="usage-select" data-action="set-team-thinking" data-key="buntFreq">
                  ${opts.map((o) => `<option value="${o}" ${ts.buntFreq === o ? 'selected' : ''}>${o}</option>`).join('')}
                </select>
              </label>
              <label class="mini-stat-row"><span>盗塁企図</span>
                <select class="usage-select" data-action="set-team-thinking" data-key="stealFreq">
                  ${opts.map((o) => `<option value="${o}" ${ts.stealFreq === o ? 'selected' : ''}>${o}</option>`).join('')}
                </select>
              </label>
              <label class="mini-stat-row"><span>継投タイミング</span>
                <select class="usage-select" data-action="set-team-thinking" data-key="pitcherHook">
                  ${['早め', '標準', '引っ張る'].map((o) => `<option value="${o}" ${ts.pitcherHook === o ? 'selected' : ''}>${o}</option>`).join('')}
                </select>
              </label>
              <label class="mini-stat-row"><span>代打・代走起用</span>
                <select class="usage-select" data-action="set-team-thinking" data-key="pinchHit">
                  ${opts.map((o) => `<option value="${o}" ${ts.pinchHit === o ? 'selected' : ''}>${o}</option>`).join('')}
                </select>
              </label>
            </div>
          </div>
          <div class="pawa-box">
            <div class="pawa-box-head"><span>👔 スタッフ契約（現役教練團 ${coaches.length}名）</span></div>
            <div class="pawa-box-body">
              ${coaches.map((c) => `
                <div class="mini-stat-row">
                  <span><strong>${c.name}</strong>（${c.role}・${c.style || '指導'}）</span>
                  <span>育成 ${renderRankBadge(c.trainRank)} / 分析 ${renderRankBadge(c.analyzeRank || 'C')}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    } else {
      rightBody = `
        <div class="pawa-box">
          <div class="pawa-box-head"><span>✨ オリジナル選手参加（建立原創自訂選手加入 ${team.shortName}）</span></div>
          <div class="pawa-box-body">
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">
              <label class="mini-stat-row"><span>選手名</span><input id="orig-name" type="text" value="パワプロ君" style="width:110px;padding:2px 5px;"></label>
              <label class="mini-stat-row"><span>投野</span>
                <select id="orig-type" class="usage-select">
                  <option value="batter">野手</option>
                  <option value="pitcher">投手</option>
                </select>
              </label>
              <label class="mini-stat-row"><span>守位</span>
                <select id="orig-pos" class="usage-select">
                  <option value="SS">遊撃手</option><option value="CF">中堅手</option><option value="3B">三塁手</option>
                  <option value="1B">一塁手</option><option value="2B">二塁手</option><option value="C">捕手</option>
                  <option value="RF">右翼手</option><option value="LF">左翼手</option><option value="P">投手</option>
                </select>
              </label>
              <label class="mini-stat-row"><span>年齡</span><input id="orig-age" type="number" value="20" min="18" max="40" style="width:65px;padding:2px 5px;"></label>
              <label class="mini-stat-row"><span>初期強度</span>
                <select id="orig-tier" class="usage-select">
                  <option value="star">主力球星 (★500+)</option>
                  <option value="regular">一軍即戰力</option>
                  <option value="prospect">高潛力新秀</option>
                </select>
              </label>
              <label class="mini-stat-row"><span>背番號</span><input id="orig-num" type="number" value="99" min="0" max="999" style="width:65px;padding:2px 5px;"></label>
            </div>
            <button class="pawa-ctrl-btn primary" data-action="ui-create-original">＋ 登錄原創選手加入球團</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="team-settings-layout">
        <div class="ts-menu-col">
          <div class="ts-menu-head">MENU</div>
          <button class="ts-menu-btn" data-action="close-panel">O K（返回主頁）</button>
          <button class="ts-menu-btn ${tab === 'info1' ? 'active' : ''}" data-action="ui-team-tab" data-tab="info1">スタッフ契約・思考</button>
          <button class="ts-menu-btn" data-action="open-panel" data-panel="pitcher_reg">投手 1軍登録・起用</button>
          <button class="ts-menu-btn" data-action="open-panel" data-panel="batter_reg">野手 1軍登録・打順</button>
          <button class="ts-menu-btn ${tab === 'original' ? 'active' : ''}" data-action="ui-team-tab" data-tab="original">オリジナル選手参加</button>
          <button class="ts-menu-btn" data-action="open-panel" data-panel="camp">練習設定</button>
          <button class="ts-menu-btn" data-action="open-panel" data-panel="pitcher_reg">起用設定</button>
          <button class="ts-menu-btn ${tab === 'info1' ? 'active' : ''}" data-action="ui-team-tab" data-tab="info1">思考設定</button>
          <button class="ts-menu-btn ${tab === 'players' ? 'active' : ''}" data-action="ui-team-tab" data-tab="players">1・2軍 調子一覽</button>
        </div>
        <div class="pawa-box">
          <div class="pawa-box-head">
            <span>${team.name} — 選手・チーム情報</span>
            <div style="display:flex;gap:5px;">
              <button class="tiny-action-btn" style="${tab === 'players' ? 'background:#facc15;' : ''}" data-action="ui-team-tab" data-tab="players">選手一覧</button>
              <button class="tiny-action-btn" style="${tab === 'info1' ? 'background:#facc15;' : ''}" data-action="ui-team-tab" data-tab="info1">チーム情報1 (思考/教練)</button>
              <button class="tiny-action-btn" style="${tab === 'original' ? 'background:#facc15;' : ''}" data-action="ui-team-tab" data-tab="original">チーム情報2 (原創選手)</button>
            </div>
          </div>
          <div class="pawa-box-body" style="max-height:520px;">${rightBody}</div>
        </div>
      </div>
    `;
  }

  // ==================== 2B. 投手 1軍登錄 ＋ 起用法一體化 ====================
  function renderPitcherUnifiedPanel(state) {
    const team = state.teams[state.userTeamId];
    const p1 = team.roster.filter((p) => p.isPitcher && p.isFirstTeam);
    const p2 = team.roster.filter((p) => p.isPitcher && !p.isFirstTeam);
    const b1Count = team.roster.filter((p) => !p.isPitcher && p.isFirstTeam).length;
    const total1 = p1.length + b1Count;
    const selected = team.roster.find((p) => p.id === state.selectedPlayerId) || p1[0] || p2[0];

    const groups = [
      { key: 'SP',    label: '先発 (6枠)',   slots: 6, list: p1.filter((p) => p.roleSlot === 'SP'),    usages: D().PITCHER_USAGE_SP },
      { key: 'SP_RP', label: '先中 (2枠)',   slots: 2, list: p1.filter((p) => p.roleSlot === 'SP_RP'), usages: [...D().PITCHER_USAGE_SP, ...D().PITCHER_USAGE_RP] },
      { key: 'RP',    label: '中継ぎ (8枠)', slots: 8, list: p1.filter((p) => p.roleSlot === 'RP'),    usages: D().PITCHER_USAGE_RP },
      { key: 'CL',    label: '抑え (1枠)',   slots: 1, list: p1.filter((p) => p.roleSlot === 'CL'),    usages: ['守護神', '中継ぎエース'] }
    ];

    const groupsHtml = groups.map((g) => {
      const cards = [];
      for (let i = 0; i < Math.max(g.slots, g.list.length); i++) {
        const p = g.list[i];
        if (!p) {
          cards.push(`<div class="slot-card"><span class="nameplate empty" style="width:100%;">あき</span></div>`);
          continue;
        }
        const isSel = selected && selected.id === p.id;
        cards.push(`
          <div class="slot-card ${isSel ? 'selected' : ''}" data-action="select-player" data-pid="${p.id}">
            <button class="tiny-action-btn" data-action="toggle-lock" data-pid="${p.id}" title="ロック切り替え">${p.locked ? '🔒' : '🔓'}</button>
            <span class="nameplate pos-P" style="min-width:68px;">${p.name}</span>
            ${renderConditionFace(p.condition)}
            <select class="usage-select" data-action="set-pitcher-usage" data-pid="${p.id}">
              ${g.usages.map((u) => `<option value="${u}" ${p.pitching.usage === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
            <select class="tiny-action-btn" data-action="set-pitcher-role" data-pid="${p.id}" title="切換分組">
              <option value="SP" ${p.roleSlot === 'SP' ? 'selected' : ''}>先発</option>
              <option value="SP_RP" ${p.roleSlot === 'SP_RP' ? 'selected' : ''}>先中</option>
              <option value="RP" ${p.roleSlot === 'RP' ? 'selected' : ''}>中継</option>
              <option value="CL" ${p.roleSlot === 'CL' ? 'selected' : ''}>抑え</option>
            </select>
            <button class="tiny-action-btn" data-action="toggle-army" data-pid="${p.id}" title="降二軍">2軍</button>
          </div>
        `);
      }
      return `<div class="role-group-label">${g.label}</div><div class="pitcher-slot-grid">${cards.join('')}</div>`;
    }).join('');

    const farmHtml = p2.map((p) => `
      <div class="slot-card ${selected && selected.id === p.id ? 'selected' : ''}" style="margin-bottom:5px;" data-action="select-player" data-pid="${p.id}">
        <span class="nameplate pos-P" style="flex:1;">${p.name}</span>
        ${renderConditionFace(p.condition)}
        <span style="font-size:11px;font-weight:900;">${p.pitching.avgVelocity}k</span>
        <button class="tiny-action-btn" style="background:#bfdbfe;" data-action="toggle-army" data-pid="${p.id}">1軍↑</button>
      </div>
    `).join('') || '<div style="color:#64748b;padding:12px;">2軍無投手</div>';

    return `
      <div class="roster-split-layout">
        <div class="pawa-box">
          <div class="pawa-box-head">
            <span>1軍 投手陣・起用法</span>
            <span style="color:${total1 > 29 ? '#fde047' : '#bfdbfe'};">投${p1.length} / 野${b1Count}（計 ${total1}/29名）</span>
          </div>
          <div class="pawa-box-body">${groupsHtml}</div>
        </div>
        <div class="pawa-box">
          <div class="pawa-box-head"><span>2軍 投手待機名單 (${p2.length})</span></div>
          <div class="pawa-box-body">${farmHtml}</div>
        </div>
        <div>${renderMiniPlayerCard(selected)}</div>
      </div>
    `;
  }

  // ==================== 2C. 野手 1軍登錄 ＋ ベストオーダー ====================
  function renderBatterUnifiedPanel(state) {
    const team = state.teams[state.userTeamId];
    global.PawaSim.ensureTeamLineups(team);

    const mode = state.lineupMode || (team.league === 'PL' ? 'DH' : 'NODH');
    const orderIds = mode === 'DH' ? team.lineupDH : team.lineupNoDH;
    const starterSet = new Set(orderIds);

    const b1 = team.roster.filter((p) => !p.isPitcher && p.isFirstTeam);
    const bench1 = b1.filter((p) => !starterSet.has(p.id));
    const b2 = team.roster.filter((p) => !p.isPitcher && !p.isFirstTeam);
    const p1Count = team.roster.filter((p) => p.isPitcher && p.isFirstTeam).length;

    const selected = team.roster.find((p) => p.id === state.selectedPlayerId) || b1[0] || b2[0];
    const swapSlot = state.swapLineupIdx;

    const orderRows = orderIds.map((pid, idx) => {
      const p = team.roster.find((x) => x.id === pid);
      if (!p) return '';
      const isSwap = swapSlot === idx;
      const isDHSlot = idx === 8 && mode === 'DH';
      return `
        <div class="slot-card ${isSwap ? 'selected' : ''}" style="margin-bottom:5px;" data-action="select-player" data-pid="${p.id}">
          <strong style="width:20px;text-align:center;color:#1d4ed8;font-size:15px;">${idx + 1}</strong>
          <button class="tiny-action-btn" data-action="toggle-lock" data-pid="${p.id}" title="ロック">${p.locked ? '🔒' : '🔓'}</button>
          <span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;">${p.name}</span>
          <span class="army-tag army-1">1軍</span>
          <span class="pos-tag ${posGroupClass(isDHSlot ? 'DH' : p.mainPos)}">${isDHSlot ? 'DH' : D().POS_LABEL_JA[p.mainPos]}</span>
          ${renderConditionFace(p.condition)}
          ${swapSlot !== null && swapSlot !== undefined && !isSwap
            ? `<button class="tiny-action-btn" style="background:#fde047;" data-action="exec-swap-lineup" data-pid="${p.id}">互換</button>`
            : `<button class="tiny-action-btn" data-action="pick-swap-slot" data-idx="${idx}">${isSwap ? '取消' : '交替'}</button>`}
        </div>
      `;
    }).join('');

    const pitcherNine = mode === 'NODH'
      ? `<div class="slot-card" style="opacity:0.82;"><strong style="width:20px;text-align:center;color:#dc2626;">9</strong><span class="nameplate pos-P" style="flex:1;">先発投手（自動）</span><span class="pos-tag pos-P">投</span></div>`
      : '';

    const benchHtml = [
      `<div class="role-group-label">1軍 控え (${bench1.length}) ${swapSlot !== null && swapSlot !== undefined ? '— 點選選手排入第 ' + (swapSlot + 1) + ' 番' : ''}</div>`,
      ...bench1.map((p) => `
        <div class="slot-card ${selected && selected.id === p.id ? 'selected' : ''}" style="margin-bottom:4px;" data-action="select-player" data-pid="${p.id}">
          <span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;">${p.name}</span>
          <span class="army-tag army-1">1軍</span>
          <span class="pos-tag ${posGroupClass(p.mainPos)}">${D().POS_LABEL_JA[p.mainPos]}</span>
          ${renderConditionFace(p.condition)}
          ${swapSlot !== null && swapSlot !== undefined
            ? `<button class="tiny-action-btn" style="background:#fde047;" data-action="exec-swap-lineup" data-pid="${p.id}">排入</button>`
            : `<button class="tiny-action-btn" data-action="toggle-army" data-pid="${p.id}">2軍</button>`}
        </div>
      `),
      `<div class="role-group-label" style="background:#b45309;">2軍 野手 (${b2.length})</div>`,
      ...b2.map((p) => `
        <div class="slot-card ${selected && selected.id === p.id ? 'selected' : ''}" style="margin-bottom:4px;" data-action="select-player" data-pid="${p.id}">
          <span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;">${p.name}</span>
          <span class="army-tag army-2">2軍</span>
          <span class="pos-tag ${posGroupClass(p.mainPos)}">${D().POS_LABEL_JA[p.mainPos]}</span>
          ${renderConditionFace(p.condition)}
          <button class="tiny-action-btn" style="background:#bfdbfe;" data-action="toggle-army" data-pid="${p.id}">1軍↑</button>
        </div>
      `)
    ].join('');

    return `
      <div class="roster-split-layout">
        <div class="pawa-box">
          <div class="pawa-box-head">
            <span>スターティングオーダー</span>
            <div style="display:flex;gap:4px;">
              <button class="tiny-action-btn" style="${mode === 'DH' ? 'background:#facc15;' : ''}" data-action="set-lineup-mode" data-mode="DH">DHあり</button>
              <button class="tiny-action-btn" style="${mode === 'NODH' ? 'background:#facc15;' : ''}" data-action="set-lineup-mode" data-mode="NODH">DHなし</button>
              <button class="tiny-action-btn" data-action="auto-lineup">おまかせ</button>
            </div>
          </div>
          <div class="pawa-box-body">${orderRows}${pitcherNine}</div>
        </div>
        <div class="pawa-box">
          <div class="pawa-box-head">
            <span>控え・1/2軍登錄</span>
            <span>投${p1Count} / 野${b1.length}（計 ${p1Count + b1.length}/29）</span>
          </div>
          <div class="pawa-box-body">${benchHtml}</div>
        </div>
        <div>${renderMiniPlayerCard(selected)}</div>
      </div>
    `;
  }

  // ==================== 2D. 春季キャンプ・練習設定 ====================
  function renderCampPanel(state) {
    const team = state.teams[state.userTeamId];
    const filter = state.campFilter || 'pitcher';
    const subTab = state.campSubTab || 'basic';
    const list = team.roster.filter((p) => filter === 'pitcher' ? p.isPitcher : !p.isPitcher);
    const sel = list.find((p) => p.id === state.selectedPlayerId) || list[0];

    const menus = D().TRAINING_MENUS.filter((m) =>
      (m.role === 'all' || (sel && sel.isPitcher ? m.role === 'pitcher' : m.role === 'batter')) &&
      (subTab === 'all' || m.cat === subTab || m.id === 'auto')
    );

    const previewHtml = sel ? (sel.isPitcher ? `
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-weight:900;margin-bottom:6px;">
        <span class="nameplate pos-P">${sel.name}</span>
        <span>均速 ${sel.pitching.avgVelocity} / 最速 ${sel.pitching.maxVelocity}km/h</span>
        <span>制球 ${renderRankBadge(sel.pitching.control)} ${sel.pitching.control}</span>
        <span>スタミナ ${renderRankBadge(sel.pitching.stamina)} ${sel.pitching.stamina}</span>
        <span style="color:#ea580c;">練習の効果：${(D().TRAINING_MENUS.find((m) => m.id === sel.practiceMenu) || { label: 'おまかせ' }).label} ⏫</span>
      </div>
    ` : `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-weight:900;margin-bottom:6px;">
        <span class="nameplate ${posGroupClass(sel.mainPos)}">${sel.name}</span>
        <span>ミ ${renderRankBadge(sel.batting.contact)}${sel.batting.contact}</span>
        <span>パ ${renderRankBadge(sel.batting.power)}${sel.batting.power}</span>
        <span>巧 ${renderRankBadge(sel.batting.takuda)}${sel.batting.takuda}</span>
        <span>選 ${renderRankBadge(sel.batting.eye)}${sel.batting.eye}</span>
        <span>走 ${renderRankBadge(sel.batting.speed)}${sel.batting.speed}</span>
        <span>守 ${renderRankBadge(sel.batting.fielding)}${sel.batting.fielding}</span>
        <span style="color:#ea580c;">練習の効果：${(D().TRAINING_MENUS.find((m) => m.id === sel.practiceMenu) || { label: 'おまかせ' }).label} ⏫</span>
      </div>
    `) : '';

    return `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="pawa-ctrl-btn ${filter === 'pitcher' ? 'primary' : ''}" data-action="set-camp-filter" data-filter="pitcher">投手一覧</button>
          <button class="pawa-ctrl-btn ${filter === 'batter' ? 'primary' : ''}" data-action="set-camp-filter" data-filter="batter">野手一覧</button>
          <button class="pawa-ctrl-btn ${subTab === 'basic' ? 'blue' : ''}" data-action="set-camp-subtab" data-tab="basic">基本練習</button>
          <button class="pawa-ctrl-btn ${subTab === 'special' ? 'blue' : ''}" data-action="set-camp-subtab" data-tab="special">特殊練習（球種習得 / 守位転向）</button>
        </div>
        <button class="pawa-ctrl-btn primary" data-action="run-camp">🔥 練習開始（全員特訓結算）</button>
      </div>

      <div class="camp-top-preview">
        ${previewHtml}
        <div class="camp-matrix-grid">
          ${menus.map((m) => {
            const cls = m.target.startsWith('conv:') ? 'conv' : (m.role === 'pitcher' ? 'pitcher' : 'batter');
            const act = sel && sel.practiceMenu === m.id ? 'active' : '';
            return `<button class="camp-menu-btn ${cls} ${act}" data-action="set-practice" data-pid="${sel ? sel.id : ''}" data-menu="${m.id}" title="${m.desc}">${m.label}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="ranking-table-wrap" style="max-height:310px;overflow-y:auto;">
        <table class="pawa-table">
          <thead>
            <tr>
              <th>軍</th><th>名前</th><th>調子</th><th>投打</th>
              ${filter === 'pitcher'
                ? '<th>均/最速</th><th>制球</th><th>體力</th><th>↑</th><th>←</th><th>↙</th><th>↓</th><th>↘</th><th>→</th>'
                : '<th>ミート</th><th>パワー</th><th>巧打</th><th>選球</th><th>走力</th><th>守備</th>'}
              <th>練習メニュー</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((p) => {
              const mObj = D().TRAINING_MENUS.find((x) => x.id === p.practiceMenu) || { label: 'おまかせ' };
              return `
                <tr style="${sel && sel.id === p.id ? 'background:#fff7ed;' : ''};cursor:pointer;" data-action="select-player" data-pid="${p.id}">
                  <td><span class="army-tag ${p.isFirstTeam ? 'army-1' : 'army-2'}">${p.isFirstTeam ? '1' : '2'}</span></td>
                  <td><span class="nameplate ${posGroupClass(p.mainPos)}">${p.name}</span></td>
                  <td>${renderConditionFace(p.condition)}</td>
                  <td style="font-size:11px;">${p.batsThrows.replace('投', '').replace('打', '')}</td>
                  ${filter === 'pitcher'
                    ? `<td>${p.pitching.avgVelocity}/${p.pitching.maxVelocity}</td><td>${renderRankBadge(p.pitching.control)}</td><td>${renderRankBadge(p.pitching.stamina)}</td>${renderPitchDirCells(p.pitching.pitches)}`
                    : `<td>${renderRankBadge(p.batting.contact)}</td><td>${renderRankBadge(p.batting.power)}</td><td>${renderRankBadge(p.batting.takuda)}</td><td>${renderRankBadge(p.batting.eye)}</td><td>${renderRankBadge(p.batting.speed)}</td><td>${renderRankBadge(p.batting.fielding)}</td>`}
                  <td style="color:#1d4ed8;">${mObj.label}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // ==================== 2E. 紀錄室完整版（8大報表與雙欄入口） ====================
  function renderRecordsPanel(state) {
    const rec = state.recordsUI || { kind: 'batter', league: 'ALL', mode: 'detail', sortKey: 'avg', subView: 'hub' };
    const subView = rec.subView || 'hub';

    const topNav = `
      <div style="display:flex;gap:5px;margin-bottom:10px;flex-wrap:wrap;">
        <button class="pawa-ctrl-btn ${subView === 'hub' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="hub">🏛 記録室トップ</button>
        <button class="pawa-ctrl-btn ${subView === 'ranking' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="ranking">📊 ランキング</button>
        <button class="pawa-ctrl-btn ${subView === 'team_stats' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="team_stats">📋 球団別明細表</button>
        <button class="pawa-ctrl-btn ${subView === 'gametypes' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="gametypes">📈 試合種類別勝敗</button>
        <button class="pawa-ctrl-btn ${subView === 'vs' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="vs">⚔ 対戦表</button>
        <button class="pawa-ctrl-btn ${subView === 'interleague' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="interleague">🔥 交流戦</button>
        <button class="pawa-ctrl-btn ${subView === 'monthly_mvp' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="monthly_mvp">🏅 月間MVP</button>
        <button class="pawa-ctrl-btn ${subView === 'allstar' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="allstar">⭐ 球宴投票</button>
        <button class="pawa-ctrl-btn ${subView === 'history' ? 'primary' : ''}" data-action="rec-filter" data-field="subView" data-val="history">👑 殿堂・名鑑</button>
      </div>
    `;

    // ---- 1. 記録室雙欄總覽（對照截圖） ----
    if (subView === 'hub') {
      return `${topNav}
        <div class="records-hub-grid">
          <div>
            <div class="rec-hub-col-title">チーム成績</div>
            <button class="rec-hub-btn" data-action="rec-filter" data-field="subView" data-val="gametypes">試合種類別勝敗表（主客・1点差・延長・完封）</button>
            <button class="rec-hub-btn" data-action="rec-filter" data-field="subView" data-val="interleague">順位表（セ・パ交流戦）</button>
            <button class="rec-hub-btn" data-action="rec-filter" data-field="subView" data-val="vs">12球団 対戦成績表</button>
            <button class="rec-hub-btn" data-action="ui-open-team-table" data-tkind="pitcher">投手成績表（球団別全選手明細）</button>
            <button class="rec-hub-btn" data-action="ui-open-team-table" data-tkind="batter">野手成績表（球団別全選手明細）</button>
            <button class="rec-hub-btn" data-action="ui-open-team-table" data-tkind="defense">守備成績表（守備・失策明細）</button>
          </div>
          <div>
            <div class="rec-hub-col-title">個人成績・表彰・情報</div>
            <button class="rec-hub-btn" data-action="ui-open-rank-kind" data-kind="pitcher">投手ランキング（詳細版 / Sabermetrics）</button>
            <button class="rec-hub-btn" data-action="ui-open-rank-kind" data-kind="batter">野手ランキング（詳細版 / Sabermetrics）</button>
            <button class="rec-hub-btn" data-action="open-panel" data-panel="awards">個人タイトル・ベストナイン速報</button>
            <button class="rec-hub-btn" data-action="rec-filter" data-field="subView" data-val="monthly_mvp">月間 MVP 表彰</button>
            <button class="rec-hub-btn" data-action="rec-filter" data-field="subView" data-val="allstar">オールスターファン投票</button>
            <button class="rec-hub-btn" data-action="rec-filter" data-field="subView" data-val="history">歴代優勝・名球会・選手名鑑</button>
          </div>
        </div>
      `;
    }

    // ---- 2. 試合種類別勝敗表 ----
    if (subView === 'gametypes') {
      const splits = computeGameTypeSplits(state);
      const f = (r) => `${r.w}勝${r.l}敗${r.d ? r.d + '分' : ''}`;
      return `${topNav}
        <div class="ranking-table-wrap">
          <table class="pawa-table">
            <thead><tr><th>球団</th><th>リーグ</th><th>通算</th><th>ホーム</th><th>ビジター</th><th>交流戦</th><th>1点差試合</th><th>延長戦</th><th>完封勝-敗</th></tr></thead>
            <tbody>
              ${splits.map((s) => `
                <tr>
                  <td><span class="st-team-pill" style="background:${s.team.color};padding:2px 8px;">${s.team.shortName}</span></td>
                  <td>${s.team.league === 'CL' ? 'セ' : 'パ'}</td>
                  <td>${f(s.team.record)}</td>
                  <td>${f(s.home)}</td>
                  <td>${f(s.away)}</td>
                  <td>${f(s.inter)}</td>
                  <td>${s.oneRun.w}勝${s.oneRun.l}敗</td>
                  <td>${f(s.extra)}</td>
                  <td>${s.shutout.w} - ${s.shutout.l}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // ---- 3. 球團別 投手／野手／守備成績表（全隊逐人明細） ----
    if (subView === 'team_stats') {
      const tid = state.uiRecTeamId || state.userTeamId;
      const tkind = state.uiRecTableKind || 'batter';
      const team = state.teams[tid];
      const list = tkind === 'pitcher'
        ? team.roster.filter((p) => p.isPitcher).sort((a, b) => b.seasonStats.ipOuts - a.seasonStats.ipOuts)
        : team.roster.filter((p) => !p.isPitcher).sort((a, b) => b.seasonStats.pa - a.seasonStats.pa);

      return `${topNav}
        <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;align-items:center;">
          <select class="pawa-ctrl-btn" data-action="ui-rec-team">
            ${Object.values(state.teams).map((t) => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${t.name}</option>`).join('')}
          </select>
          <button class="pawa-ctrl-btn ${tkind === 'batter' ? 'primary' : ''}" data-action="ui-open-team-table" data-tkind="batter">野手成績表</button>
          <button class="pawa-ctrl-btn ${tkind === 'pitcher' ? 'primary' : ''}" data-action="ui-open-team-table" data-tkind="pitcher">投手成績表</button>
          <button class="pawa-ctrl-btn ${tkind === 'defense' ? 'primary' : ''}" data-action="ui-open-team-table" data-tkind="defense">守備成績表</button>
        </div>
        <div class="ranking-table-wrap" style="max-height:420px;overflow-y:auto;">
          ${tkind === 'pitcher' ? `
            <table class="pawa-table">
              <thead><tr><th>軍</th><th>投手</th><th>登板</th><th>先発</th><th>投球回</th><th>防御率</th><th>勝-敗</th><th>S/HP</th><th>奪三振</th><th>WHIP</th><th>FIP</th></tr></thead>
              <tbody>
                ${list.map((p) => {
                  const m = calcPitcherMetrics(p.seasonStats);
                  return `<tr>
                    <td><span class="army-tag ${p.isFirstTeam ? 'army-1' : 'army-2'}">${p.isFirstTeam ? '1' : '2'}</span></td>
                    <td><span class="nameplate pos-P" data-action="open-player" data-pid="${p.id}">${p.name}</span></td>
                    <td>${p.seasonStats.pg}</td><td>${p.seasonStats.gs}</td><td>${m.ipStr}</td>
                    <td>${m.era.toFixed(2)}</td><td>${p.seasonStats.w}-${p.seasonStats.l}</td>
                    <td>${p.seasonStats.sv}/${p.seasonStats.hld}</td><td>${p.seasonStats.k}</td>
                    <td>${m.whip.toFixed(2)}</td><td>${m.fip.toFixed(2)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          ` : tkind === 'batter' ? `
            <table class="pawa-table">
              <thead><tr><th>軍</th><th>野手</th><th>守</th><th>試合</th><th>打席</th><th>打率</th><th>安打</th><th>本塁打</th><th>打点</th><th>盗塁</th><th>OPS</th><th>BB%/K%</th></tr></thead>
              <tbody>
                ${list.map((p) => {
                  const m = calcBatterMetrics(p.seasonStats);
                  return `<tr>
                    <td><span class="army-tag ${p.isFirstTeam ? 'army-1' : 'army-2'}">${p.isFirstTeam ? '1' : '2'}</span></td>
                    <td><span class="nameplate ${posGroupClass(p.mainPos)}" data-action="open-player" data-pid="${p.id}">${p.name}</span></td>
                    <td>${D().POS_LABEL_JA[p.mainPos]}</td><td>${p.seasonStats.g}</td><td>${p.seasonStats.pa}</td>
                    <td>${fmtAvg(m.avg)}</td><td>${p.seasonStats.h}</td><td>${p.seasonStats.hr}</td>
                    <td>${p.seasonStats.rbi}</td><td>${p.seasonStats.sb}</td><td>${m.ops.toFixed(3)}</td>
                    <td>${m.bbPct.toFixed(1)}% / ${m.kPct.toFixed(1)}%</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          ` : `
            <table class="pawa-table">
              <thead><tr><th>軍</th><th>選手</th><th>主守位</th><th>試合</th><th>守備力</th><th>捕球</th><th>肩力</th><th>失策数</th><th>推定守備率</th></tr></thead>
              <tbody>
                ${list.map((p) => {
                  const chances = Math.max(1, p.seasonStats.g * 3 + (p.seasonStats.errors || 0));
                  const fpct = p.seasonStats.g > 0 ? ((chances - (p.seasonStats.errors || 0)) / chances).toFixed(3).replace(/^0/, '') : '1.000';
                  return `<tr>
                    <td><span class="army-tag ${p.isFirstTeam ? 'army-1' : 'army-2'}">${p.isFirstTeam ? '1' : '2'}</span></td>
                    <td><span class="nameplate ${posGroupClass(p.mainPos)}" data-action="open-player" data-pid="${p.id}">${p.name}</span></td>
                    <td><span class="pos-tag ${posGroupClass(p.mainPos)}">${D().POS_LABEL_JA[p.mainPos]}</span></td>
                    <td>${p.seasonStats.g}</td><td>${renderRankBadge(p.batting.fielding)} ${p.batting.fielding}</td>
                    <td>${renderRankBadge(p.batting.catching)} ${p.batting.catching}</td>
                    <td>${renderRankBadge(p.batting.arm)} ${p.batting.arm}</td>
                    <td style="color:${p.seasonStats.errors > 5 ? '#dc2626' : '#0f172a'};">${p.seasonStats.errors || 0}</td>
                    <td>${fpct}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          `}
        </div>
      `;
    }

    // ---- 4. 月間MVP ----
    if (subView === 'monthly_mvp') {
      const curMonth = Number((state.currentDateStr || '2026-04-01').split('-')[1]);
      const months = [];
      for (let m = 4; m <= Math.min(9, Math.max(4, curMonth)); m++) months.push(m);

      const pickMonthMvp = (league, isP, salt) => {
        const list = [];
        Object.values(state.teams).filter((t) => t.league === league).forEach((t) => {
          t.roster.forEach((p) => {
            if (isP && p.isPitcher) {
              const pm = calcPitcherMetrics(p.seasonStats);
              const score = p.seasonStats.w * 15 + p.seasonStats.sv * 8 + pm.ip * 0.4 - pm.era * 6 + (hashNum(p.id + salt) % 18);
              list.push({ p, t, score, stat: `防${pm.era.toFixed(2)} ${p.seasonStats.w}勝${p.seasonStats.sv}S` });
            } else if (!isP && !p.isPitcher) {
              const bm = calcBatterMetrics(p.seasonStats);
              const score = bm.ops * 110 + p.seasonStats.hr * 3 + p.seasonStats.rbi * 0.9 + (hashNum(p.id + salt) % 18);
              list.push({ p, t, score, stat: `率${fmtAvg(bm.avg)} ${p.seasonStats.hr}本 ${p.seasonStats.rbi}点` });
            }
          });
        });
        list.sort((a, b) => b.score - a.score);
        return list[0];
      };

      return `${topNav}
        <div class="ranking-table-wrap">
          <table class="pawa-table">
            <thead><tr><th>月份</th><th>セ 投手部門</th><th>セ 打者部門</th><th>パ 投手部門</th><th>パ 打者部門</th></tr></thead>
            <tbody>
              ${months.map((m) => {
                const cp = pickMonthMvp('CL', true, m);
                const cb = pickMonthMvp('CL', false, m);
                const pp = pickMonthMvp('PL', true, m);
                const pb = pickMonthMvp('PL', false, m);
                const cell = (x) => x ? `<span class="nameplate ${posGroupClass(x.p.mainPos)}" data-action="open-player" data-pid="${x.p.id}">${x.p.name}</span><div style="font-size:11px;color:#475569;">${x.t.shortName}・${x.stat}</div>` : '-';
                return `<tr><td><strong>${m}月度</strong></td><td>${cell(cp)}</td><td>${cell(cb)}</td><td>${cell(pp)}</td><td>${cell(pb)}</td></tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // ---- 5. オールスターファン投票 ----
    if (subView === 'allstar') {
      const votesMap = state.uiAllStarVotes || {};
      const renderLeagueVote = (league, title, cls) => {
        const slots = [
          { label: '先発', fn: (p) => p.isPitcher && (p.roleSlot === 'SP' || p.roleSlot === 'SP_RP') },
          { label: '中継', fn: (p) => p.isPitcher && p.roleSlot === 'RP' },
          { label: '抑え', fn: (p) => p.isPitcher && p.roleSlot === 'CL' },
          { label: '捕手', fn: (p) => p.mainPos === 'C' },
          { label: '一塁', fn: (p) => p.mainPos === '1B' },
          { label: '二塁', fn: (p) => p.mainPos === '2B' },
          { label: '三塁', fn: (p) => p.mainPos === '3B' },
          { label: '遊撃', fn: (p) => p.mainPos === 'SS' },
          { label: '外野', fn: (p) => ['LF', 'CF', 'RF', 'OF'].includes(p.mainPos) }
        ];
        const rows = slots.map((s) => {
          const cands = [];
          Object.values(state.teams).filter((t) => t.league === league).forEach((t) => {
            const pop = t.finance?.fanPopularity || 70;
            t.roster.filter(s.fn).forEach((p) => {
              const perf = p.isPitcher ? (p.seasonStats.w * 28000 + p.seasonStats.sv * 22000) : (p.seasonStats.hr * 18000 + p.seasonStats.h * 2600);
              const votes = Math.round(p.stars * 420 + pop * 1800 + perf + (votesMap[p.id] || 0) * 25000);
              cands.push({ p, t, votes });
            });
          });
          cands.sort((a, b) => b.votes - a.votes);
          const top = cands[0];
          if (!top) return '';
          return `
            <div class="mini-stat-row">
              <span><strong>${s.label}</strong> <span class="nameplate ${posGroupClass(top.p.mainPos)}" style="min-width:66px;padding:1px 6px;" data-action="open-player" data-pid="${top.p.id}">${top.p.name}</span> (${top.t.code})</span>
              <span><strong style="color:#b45309;">${top.votes.toLocaleString()}票</strong> <button class="tiny-action-btn" style="background:#fef08a;" data-action="ui-allstar-vote" data-pid="${top.p.id}">+投票</button></span>
            </div>
          `;
        }).join('');
        return `<div class="pawa-box"><div class="pawa-box-head" style="background:${cls === 'cl' ? '#15803d' : '#0369a1'};"><span>⭐ ${title} ファン投票中間結果</span></div><div class="pawa-box-body">${rows}</div></div>`;
      };
      return `${topNav}<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">${renderLeagueVote('CL', 'セ・リーグ', 'cl')}${renderLeagueVote('PL', 'パ・リーグ', 'pl')}</div>`;
    }

    // ---- 6. 12球團對戰表 ----
    if (subView === 'vs') {
      const teams = Object.values(state.teams);
      return `${topNav}
        <div class="ranking-table-wrap">
          <table class="pawa-table" style="font-size:12px;">
            <thead><tr><th>球団 \\ 相手</th>${teams.map((t) => `<th style="background:${t.color};">${t.code}</th>`).join('')}</tr></thead>
            <tbody>
              ${teams.map((rowT) => `
                <tr>
                  <td><span class="st-team-pill" style="background:${rowT.color};padding:2px 6px;">${rowT.shortName}</span></td>
                  ${teams.map((colT) => {
                    if (rowT.id === colT.id) return `<td style="background:#cbd5e1;">-</td>`;
                    const r = rowT.vsRecord?.[colT.id] || { w: 0, l: 0, d: 0 };
                    const color = r.w > r.l ? '#15803d' : r.w < r.l ? '#dc2626' : '#334155';
                    return `<td style="color:${color};">${r.w}-${r.l}${r.d ? '-' + r.d : ''}</td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // ---- 7. 交流戰順位表 ----
    if (subView === 'interleague') {
      const sorted = Object.values(state.teams).sort((a, b) => {
        const ra = a.interleagueRecord || { w: 0, l: 0, d: 0 };
        const rb = b.interleagueRecord || { w: 0, l: 0, d: 0 };
        return (rb.w / Math.max(1, rb.w + rb.l)) - (ra.w / Math.max(1, ra.w + ra.l)) || rb.w - ra.w;
      });
      return `${topNav}
        <div class="ranking-table-wrap">
          <table class="pawa-table">
            <thead><tr><th>順位</th><th>球団</th><th>リーグ</th><th>試合</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th></tr></thead>
            <tbody>
              ${sorted.map((t, i) => {
                const r = t.interleagueRecord || { w: 0, l: 0, d: 0 };
                const pct = (r.w + r.l) > 0 ? (r.w / (r.w + r.l)).toFixed(3).replace(/^0/, '') : '.000';
                return `<tr><td>${i + 1}</td><td><span class="st-team-pill" style="background:${t.color};padding:2px 8px;">${t.name}</span></td><td>${t.league === 'CL' ? 'セ' : 'パ'}</td><td>${r.w + r.l + r.d}</td><td style="color:#15803d;">${r.w}</td><td style="color:#dc2626;">${r.l}</td><td>${r.d}</td><td>${pct}</td></tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // ---- 8. 歷代優勝・殿堂・名鑑 ----
    if (subView === 'history') {
      const h = state.history || { champions: [], hallOfFame: [], playerAlbum: [] };
      return `${topNav}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div class="pawa-box">
            <div class="pawa-box-head"><span>🏆 歴代日本一・リーグ優勝</span></div>
            <div class="pawa-box-body">
              ${h.champions.length ? h.champions.map((c) => `
                <div class="mini-stat-row"><span><strong>${c.year}年</strong> 日本一：${c.japanChampName}</span><span>セ:${c.clChampName} / パ:${c.plChampName} (${c.seriesScore})</span></div>
              `).join('') : '<div style="color:#64748b;padding:12px;">尚未完成首個賽季日本大賽。</div>'}
            </div>
          </div>
          <div class="pawa-box">
            <div class="pawa-box-head"><span>👑 名球会・引退殿堂 (${h.hallOfFame.length})</span></div>
            <div class="pawa-box-body">
              ${h.hallOfFame.length ? h.hallOfFame.map((x) => `
                <div class="mini-stat-row"><span><strong>${x.name}</strong>（${x.team}・${x.retiredYear}年引退）</span><span>${x.isPitcher ? `通算 ${x.careerStats.w}勝 ${x.careerStats.sv}S` : `通算 ${x.careerStats.h}安打 ${x.careerStats.hr}本`}</span></div>
              `).join('') : '<div style="color:#64748b;padding:12px;">尚無引退名將進入殿堂。</div>'}
            </div>
          </div>
        </div>
        <div class="pawa-box" style="margin-top:10px;">
          <div class="pawa-box-head"><span>📖 選手名鑑・アルバム保存 (${h.playerAlbum.length})</span></div>
          <div class="pawa-box-body">
            ${h.playerAlbum.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">${h.playerAlbum.map((a) => `<div class="slot-card" data-action="open-player" data-pid="${a.id}"><span class="nameplate ${posGroupClass(a.pos)}">${a.name}</span><span style="font-size:11px;font-weight:900;">${a.year}年 ★${a.stars}</span></div>`).join('')}</div>` : '<div style="color:#64748b;padding:10px;">打開選手能力卡點左側「選手名鑑」即可收藏快照。</div>'}
          </div>
        </div>
      `;
    }

    // ---- 預設：賽季排行榜（詳細版 / Sabermetrics） ----
    const allPlayers = [];
    Object.values(state.teams).forEach((t) => {
      if (rec.league !== 'ALL' && t.league !== rec.league && t.id !== rec.league) return;
      t.roster.forEach((p) => {
        if (rec.kind === 'batter' && !p.isPitcher) allPlayers.push({ p, team: t, m: calcBatterMetrics(p.seasonStats) });
        if (rec.kind === 'pitcher' && p.isPitcher) allPlayers.push({ p, team: t, m: calcPitcherMetrics(p.seasonStats) });
      });
    });

    const batterCols = rec.mode === 'detail'
      ? [
          { k: 'avg', label: '打率',   fmt: (x) => fmtAvg(x.m.avg),     val: (x) => x.m.avg },
          { k: 'g',   label: '試合',   fmt: (x) => x.p.seasonStats.g,   val: (x) => x.p.seasonStats.g },
          { k: 'pa',  label: '打席',   fmt: (x) => x.p.seasonStats.pa,  val: (x) => x.p.seasonStats.pa },
          { k: 'h',   label: '安打',   fmt: (x) => x.p.seasonStats.h,   val: (x) => x.p.seasonStats.h },
          { k: 'hr',  label: '本塁打', fmt: (x) => x.p.seasonStats.hr,  val: (x) => x.p.seasonStats.hr },
          { k: 'rbi', label: '打点',   fmt: (x) => x.p.seasonStats.rbi, val: (x) => x.p.seasonStats.rbi },
          { k: 'sb',  label: '盗塁',   fmt: (x) => x.p.seasonStats.sb,  val: (x) => x.p.seasonStats.sb },
          { k: 'bb',  label: '四球',   fmt: (x) => x.p.seasonStats.bb,  val: (x) => x.p.seasonStats.bb },
          { k: 'so',  label: '三振',   fmt: (x) => x.p.seasonStats.so,  val: (x) => -x.p.seasonStats.so }
        ]
      : [
          { k: 'ops',   label: 'OPS',   fmt: (x) => x.m.ops.toFixed(3),         val: (x) => x.m.ops },
          { k: 'obp',   label: '出塁率', fmt: (x) => fmtAvg(x.m.obp),            val: (x) => x.m.obp },
          { k: 'slg',   label: '長打率', fmt: (x) => fmtAvg(x.m.slg),            val: (x) => x.m.slg },
          { k: 'woba',  label: 'wOBA',  fmt: (x) => x.m.woba.toFixed(3),        val: (x) => x.m.woba },
          { k: 'rc27',  label: 'RC27',  fmt: (x) => x.m.rc27.toFixed(2),        val: (x) => x.m.rc27 },
          { k: 'iso',   label: 'ISO',   fmt: (x) => fmtAvg(x.m.iso),            val: (x) => x.m.iso },
          { k: 'bbPct', label: 'BB%',   fmt: (x) => x.m.bbPct.toFixed(1) + '%', val: (x) => x.m.bbPct },
          { k: 'kPct',  label: 'K%',    fmt: (x) => x.m.kPct.toFixed(1) + '%',  val: (x) => -x.m.kPct }
        ];

    const pitcherCols = rec.mode === 'detail'
      ? [
          { k: 'era', label: '防御率', fmt: (x) => x.m.era.toFixed(2),  val: (x) => x.m.ip > 0 ? -x.m.era : -99 },
          { k: 'ip',  label: '投球回', fmt: (x) => x.m.ipStr,           val: (x) => x.m.ip },
          { k: 'w',   label: '勝',     fmt: (x) => x.p.seasonStats.w,   val: (x) => x.p.seasonStats.w },
          { k: 'l',   label: '敗',     fmt: (x) => x.p.seasonStats.l,   val: (x) => x.p.seasonStats.l },
          { k: 'sv',  label: 'セーブ', fmt: (x) => x.p.seasonStats.sv,  val: (x) => x.p.seasonStats.sv },
          { k: 'hld', label: 'HP',     fmt: (x) => x.p.seasonStats.hld, val: (x) => x.p.seasonStats.hld },
          { k: 'k',   label: '奪三振', fmt: (x) => x.p.seasonStats.k,   val: (x) => x.p.seasonStats.k },
          { k: 'pg',  label: '登板',   fmt: (x) => x.p.seasonStats.pg,  val: (x) => x.p.seasonStats.pg }
        ]
      : [
          { k: 'fip',  label: 'FIP',  fmt: (x) => x.m.fip.toFixed(2),  val: (x) => x.m.ip > 0 ? -x.m.fip : -99 },
          { k: 'whip', label: 'WHIP', fmt: (x) => x.m.whip.toFixed(2), val: (x) => x.m.ip > 0 ? -x.m.whip : -99 },
          { k: 'k9',   label: 'K/9',  fmt: (x) => x.m.k9.toFixed(2),   val: (x) => x.m.k9 },
          { k: 'bb9',  label: 'BB/9', fmt: (x) => x.m.bb9.toFixed(2),  val: (x) => x.m.ip > 0 ? -x.m.bb9 : -99 },
          { k: 'kbb',  label: 'K/BB', fmt: (x) => x.m.kbb.toFixed(2),  val: (x) => x.m.kbb },
          { k: 'hr9',  label: 'HR/9', fmt: (x) => x.m.hr9.toFixed(2),  val: (x) => x.m.ip > 0 ? -x.m.hr9 : -99 }
        ];

    const cols = rec.kind === 'batter' ? batterCols : pitcherCols;
    const activeCol = cols.find((c) => c.k === rec.sortKey) || cols[0];
    const sorted = allPlayers
      .filter((x) => rec.kind === 'batter' ? x.p.seasonStats.pa >= 1 : x.p.seasonStats.ipOuts >= 1)
      .sort((a, b) => activeCol.val(b) - activeCol.val(a))
      .slice(0, 35);

    return `${topNav}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="pawa-ctrl-btn ${rec.kind === 'batter' ? 'primary' : ''}" data-action="rec-filter" data-field="kind" data-val="batter">野手ランキング</button>
          <button class="pawa-ctrl-btn ${rec.kind === 'pitcher' ? 'primary' : ''}" data-action="rec-filter" data-field="kind" data-val="pitcher">投手ランキング</button>
          <button class="pawa-ctrl-btn ${rec.league === 'ALL' ? 'blue' : ''}" data-action="rec-filter" data-field="league" data-val="ALL">12球団</button>
          <button class="pawa-ctrl-btn ${rec.league === 'CL' ? 'blue' : ''}" data-action="rec-filter" data-field="league" data-val="CL">セ・リーグ</button>
          <button class="pawa-ctrl-btn ${rec.league === 'PL' ? 'blue' : ''}" data-action="rec-filter" data-field="league" data-val="PL">パ・リーグ</button>
          <button class="pawa-ctrl-btn ${rec.league === state.userTeamId ? 'blue' : ''}" data-action="rec-filter" data-field="league" data-val="${state.userTeamId}">自球団</button>
        </div>
        <button class="pawa-ctrl-btn primary" data-action="rec-filter" data-field="mode" data-val="${rec.mode === 'detail' ? 'saber' : 'detail'}">
          ${rec.mode === 'detail' ? '📊 切換 Sabermetrics (OPS/wOBA/FIP)' : '📋 切換詳細版 (傳統數據)'}
        </button>
      </div>
      <div class="ranking-table-wrap">
        <table class="pawa-table">
          <thead>
            <tr>
              <th>順位</th><th>選手</th><th>球団</th>
              ${cols.map((c) => `<th class="${c.k === activeCol.k ? 'sort-active' : ''}" data-action="rec-filter" data-field="sortKey" data-val="${c.k}">${c.label}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${sorted.length ? sorted.map((x, idx) => `
              <tr>
                <td style="color:#b45309;font-size:14px;">${idx + 1}</td>
                <td><span class="nameplate ${posGroupClass(x.p.mainPos)}" data-action="open-player" data-pid="${x.p.id}">${x.p.name}</span></td>
                <td><span class="st-team-pill" style="background:${x.team.color};padding:2px 6px;">${x.team.code}</span></td>
                ${cols.map((c) => `<td class="${c.k === activeCol.k ? 'sort-active-col' : ''}">${c.fmt(x)}</td>`).join('')}
              </tr>
            `).join('') : `<tr><td colspan="12" style="padding:20px;color:#64748b;">尚無比賽紀錄，請先推進賽程。</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  // ==================== 2F. 年間表彰式（紅幕金框） ====================
  function renderAwardsPanel(state) {
    const aw = global.PawaApp.computeSeasonAwards();
    const renderEntry = (item, statText) => {
      if (!item) return `<span style="color:#94a3b8;">-</span>`;
      const p = item.p || (state.teams[item.teamId]?.roster.find((x) => x.id === item.playerId));
      const t = item.t || state.teams[item.teamId];
      if (!p || !t) return `<span style="color:#94a3b8;">-</span>`;
      return `
        <div style="display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap;">
          <span class="nameplate ${posGroupClass(p.mainPos)}" data-action="open-player" data-pid="${p.id}">${p.name}</span>
          <span class="st-team-pill" style="background:${t.color};padding:2px 7px;">${t.shortName}</span>
          ${statText ? `<span style="font-weight:900;color:#1d4ed8;font-size:12px;">${statText}</span>` : ''}
        </div>
      `;
    };
    const bnSlots = [
      { k: 'P', label: '投手' }, { k: 'C', label: '捕手' }, { k: '1B', label: '一塁手' },
      { k: '2B', label: '二塁手' }, { k: '3B', label: '三塁手' }, { k: 'SS', label: '遊撃手' }, { k: 'OF', label: '外野手' }
    ];
    const titleRows = [
      { label: '首位打者', cl: aw.CL.avgKing, pl: aw.PL.avgKing, fmt: (x) => fmtAvg(calcBatterMetrics(x.p.seasonStats).avg) },
      { label: '本塁打王', cl: aw.CL.hrKing,  pl: aw.PL.hrKing,  fmt: (x) => `${x.p.seasonStats.hr}本` },
      { label: '打点王',   cl: aw.CL.rbiKing, pl: aw.PL.rbiKing, fmt: (x) => `${x.p.seasonStats.rbi}点` },
      { label: '盗塁王',   cl: aw.CL.sbKing,  pl: aw.PL.sbKing,  fmt: (x) => `${x.p.seasonStats.sb}盗` },
      { label: '最優秀防御率', cl: aw.CL.eraKing, pl: aw.PL.eraKing, fmt: (x) => calcPitcherMetrics(x.p.seasonStats).era.toFixed(2) },
      { label: '最多勝',   cl: aw.CL.winKing, pl: aw.PL.winKing, fmt: (x) => `${x.p.seasonStats.w}勝` },
      { label: '最多奪三振', cl: aw.CL.kKing, pl: aw.PL.kKing,   fmt: (x) => `${x.p.seasonStats.k}K` },
      { label: '最多セーブ', cl: aw.CL.svKing, pl: aw.PL.svKing, fmt: (x) => `${x.p.seasonStats.sv}S` }
    ];
    return `
      <div class="awards-stage">
        <div class="awards-board">
          <div style="display:grid;grid-template-columns:1fr 180px 1fr;text-align:center;font-weight:900;font-size:18px;margin-bottom:10px;">
            <span style="color:#15803d;">セ・リーグ</span>
            <span style="color:#ca8a04;">🏆 ベストナイン</span>
            <span style="color:#0369a1;">パ・リーグ</span>
          </div>
          ${bnSlots.map((s) => `<div class="awards-row"><div>${renderEntry(aw.CL.bestNine[s.k])}</div><div style="text-align:center;font-weight:900;">${s.label}</div><div>${renderEntry(aw.PL.bestNine[s.k])}</div></div>`).join('')}
          <div style="text-align:center;font-weight:900;font-size:16px;color:#b45309;margin:14px 0 6px;">🎖 個人タイトル部門別トップ</div>
          ${titleRows.map((r) => `<div class="awards-row"><div>${renderEntry(r.cl, r.cl ? r.fmt(r.cl) : '')}</div><div style="text-align:center;font-weight:900;">${r.label}</div><div>${renderEntry(r.pl, r.pl ? r.fmt(r.pl) : '')}</div></div>`).join('')}
        </div>
      </div>
    `;
  }

  // ==================== 2G. 季後賽對戰樹 ====================
  function renderPostseasonPanel(state) {
    const ps = state.postseason;
    if (!ps) {
      const cl = global.PawaApp.getLeagueStandings('CL');
      const pl = global.PawaApp.getLeagueStandings('PL');
      return `
        <div class="pawa-box">
          <div class="pawa-box-head"><span>ポストシーズン進出預測（例行賽進行中）</span></div>
          <div class="pawa-box-body" style="padding:14px;">
            <p style="font-weight:800;margin-bottom:10px;">完成 143 場例行賽後，將自動開啟 CS 高潮系列賽與日本大賽。</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
              <div><div class="st-league-title cl">セ・リーグ 目前前 3 名</div>${cl.slice(0, 3).map((t, i) => `<div class="mini-stat-row"><span>${i + 1}位 ${t.name}</span><span>${t.record.w}勝 ${t.record.l}敗</span></div>`).join('')}</div>
              <div><div class="st-league-title pl">パ・リーグ 目前前 3 名</div>${pl.slice(0, 3).map((t, i) => `<div class="mini-stat-row"><span>${i + 1}位 ${t.name}</span><span>${t.record.w}勝 ${t.record.l}敗</span></div>`).join('')}</div>
            </div>
          </div>
        </div>
      `;
    }
    const teamBadge = (id) => (!id || !state.teams[id]) ? `<span style="color:#94a3b8;">未定</span>` : `<span class="st-team-pill" style="background:${state.teams[id].color};padding:3px 10px;">${state.teams[id].shortName}</span>`;
    const renderSeriesBox = (title, s, highKey, lowKey, hwKey, lwKey) => `
      <div class="pawa-box" style="margin-bottom:8px;">
        <div class="pawa-box-head"><span>${title}</span><span>${s.winnerId ? '🏆 勝出：' + state.teams[s.winnerId].shortName : '進行中'}</span></div>
        <div class="pawa-box-body">
          <div style="display:flex;justify-content:space-around;align-items:center;font-weight:900;font-size:16px;padding:6px 0;">
            <div>${teamBadge(s[highKey])} <strong style="color:#1d4ed8;">${s[hwKey]}勝</strong></div><span>VS</span><div>${teamBadge(s[lowKey])} <strong style="color:#dc2626;">${s[lwKey]}勝</strong></div>
          </div>
          <div style="font-size:12px;color:#334155;">${s.games.map((g, idx) => `<div>第${idx + 1}戦：${g.homeShort} ${g.homeScore} - ${g.awayScore} ${g.awayShort}</div>`).join('') || '<div style="color:#94a3b8;">尚未開打</div>'}</div>
        </div>
      </div>
    `;
    return `
      <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        ${['cs_first', 'cs_final', 'japan_series'].includes(state.phase)
          ? `<button class="pawa-ctrl-btn primary" data-action="postseason-step">▶ 進行下一場季後賽</button><button class="pawa-ctrl-btn blue" data-action="postseason-all">⏩ 一口氣打完日本大賽</button>`
          : `<button class="pawa-ctrl-btn primary" data-action="next-season">🌸 結束球季，進入 ${state.year + 1} 年春訓</button>`}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
        <div>${renderSeriesBox('セ CS ファースト (3戦2勝)', ps.csCL.first, 'highId', 'lowId', 'highW', 'lowW')}${renderSeriesBox('パ CS ファースト (3戦2勝)', ps.csPL.first, 'highId', 'lowId', 'highW', 'lowW')}</div>
        <div>${renderSeriesBox('セ CS ファイナル (含1勝優勢)', ps.csCL.final, 'highId', 'lowId', 'highW', 'lowW')}${renderSeriesBox('パ CS ファイナル (含1勝優勢)', ps.csPL.final, 'highId', 'lowId', 'highW', 'lowW')}</div>
        <div>${renderSeriesBox('🏆 日本シリーズ (7戦4勝)', ps.japanSeries, 'clId', 'plId', 'clW', 'plW')}</div>
      </div>
    `;
  }

  // ==================== 2H. 國際賽（侍ジャパン） ====================
  function renderWbcPanel(state) {
    const wbc = state.wbc;
    if (!wbc) {
      return `
        <div class="pawa-box">
          <div class="pawa-box-head"><span>🌏 国際大会 — 侍ジャパン 世界一決定戦</span></div>
          <div class="pawa-box-body" style="padding:18px;text-align:center;">
            <p style="font-weight:800;margin-bottom:14px;">從 NPB 12 球團徵召最高星數 28 位球星組成「侍ジャパン」，與台灣、韓國、墨西哥、多明尼加、美國代表隊爭冠！</p>
            <button class="pawa-ctrl-btn primary" data-action="wbc-start">🇯🇵 招集侍ジャパン・開幕国際大会</button>
          </div>
        </div>
      `;
    }
    const roundNames = ['1次R 第1戦', '1次R 第2戦', '準々決勝', '準決勝', '決勝戦'];
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div style="font-weight:900;font-size:15px;">🇯🇵 侍ジャパン 戰績：${wbc.wins}勝 ${wbc.losses}敗 ${wbc.championText ? '— ' + wbc.championText : ''}</div>
        <div style="display:flex;gap:6px;">
          ${!wbc.finished
            ? `<button class="pawa-ctrl-btn primary" data-action="wbc-next">▶ 進行下一場國際賽</button><button class="pawa-ctrl-btn blue" data-action="wbc-sim-all">⏩ 模擬至決賽結果</button>`
            : `<button class="pawa-ctrl-btn primary" data-action="wbc-start">🔄 重新舉辦下一屆國際賽</button>`}
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1.2fr;gap:10px;">
        <div class="pawa-box"><div class="pawa-box-head"><span>賽程與對戰結果</span></div><div class="pawa-box-body">${wbc.opponents.map((o, idx) => `<div class="mini-stat-row"><span><strong>${roundNames[idx]}</strong> vs ${o.name}</span><span>${o.result ? `日本 ${o.result.homeScore} - ${o.result.awayScore} ${o.name}` : '未開打'}</span></div>`).join('')}</div></div>
        <div class="pawa-box"><div class="pawa-box-head"><span>侍ジャパン 招集名單 (${wbc.samuraiTeam.roster.length}名)</span></div><div class="pawa-box-body" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(115px,1fr));gap:5px;max-height:260px;">${wbc.samuraiTeam.roster.map((p) => `<div class="slot-card" data-action="open-player" data-pid="${p.id}"><span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;min-width:0;font-size:11px;">${p.name}</span></div>`).join('')}</div></div>
      </div>
    `;
  }

  // ==================== 2I. 新外國人探索 ====================
 function renderForeignPanel(state) {
    if (global.PawaScout) {
      return global.PawaScout.renderScoutWorkspace(state);
    }
    // （保留原本保底邏輯）
      ${renderRosterHeadcountBar(state.teams[state.userTeamId], state.funds)}
      <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">
        <button class="pawa-ctrl-btn primary" data-action="foreign-dispatch" data-region="USA">🇺🇸 派遣北米スカウト (12,000P)</button>
        <button class="pawa-ctrl-btn primary" data-action="foreign-dispatch" data-region="LAT">🇩🇴 派遣中南米スカウト (12,000P)</button>
        <button class="pawa-ctrl-btn primary" data-action="foreign-dispatch" data-region="ASIA">🌏 派遣韓台スカウト (12,000P)</button>
        <button class="pawa-ctrl-btn blue" data-action="foreign-dispatch" data-region="ALL">🌐 全球聯合探索 (12,000P)</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;">
        ${fs.candidates.map((c) => {
          const p = c.player;
          const hidden = c.reportPct < 60;
          const statsLine = p.isPitcher
            ? `均速 ${hidden ? '???' : p.pitching.avgVelocity + 'km'} / 制球 ${hidden ? '?' : D().getRank(p.pitching.control)} / 體力 ${hidden ? '?' : D().getRank(p.pitching.stamina)}`
            : `ミート ${hidden ? '?' : D().getRank(p.batting.contact)} / パワー ${D().getRank(p.batting.power)} / 巧打 ${hidden ? '?' : D().getRank(p.batting.takuda)} / 選球 ${hidden ? '?' : D().getRank(p.batting.eye)}`;
          return `
            <div class="pawa-box" style="${c.signed ? 'opacity:0.5;' : ''}">
              <div class="pawa-box-head"><span>${p.name}（${c.regionLabel}）</span><span>調査率 ${c.reportPct}%</span></div>
              <div class="pawa-box-body">
                <div class="mini-stat-row"><span><span class="pos-tag ${posGroupClass(p.mainPos)}">${D().POS_LABEL_JA[p.mainPos]}</span> ${p.age}歳・${p.batsThrows}</span><span style="color:#b45309;">希望 ${c.askSalary.toLocaleString()} P</span></div>
                <div class="mini-stat-row"><span>能力預估</span><span>${statsLine}</span></div>
                <div style="font-size:12px;color:#334155;margin:6px 0;font-weight:700;">球探評語：${c.scoutNote}</div>
                <div style="display:flex;gap:6px;">
                  <button class="tiny-action-btn" data-action="open-player" data-pid="${p.id}">詳細報告</button>
                  ${c.signed ? '<span class="army-tag army-2">獲得済</span>' : `<button class="tiny-action-btn" style="background:#bfdbfe;" data-action="foreign-investigate" data-cid="${c.id}">追加調査 (3,000P)</button><button class="tiny-action-btn" style="background:#fde047;margin-left:auto;" data-action="foreign-sign" data-cid="${c.id}">獲得交渉</button>`}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // ==================== 2J. 球團財務與設施投資 ====================
  function renderFinancePanel(state) {
    const team = state.teams[state.userTeamId];
    const fin = team.finance;
    const totalRev = fin.revenue.ticket + fin.revenue.merch + fin.revenue.broadcast + fin.revenue.sponsor;
    const totalExp = fin.expenses.payroll + fin.expenses.operations + fin.expenses.facility + fin.expenses.scouting;
    const avgAtt = fin.homeGamesPlayed > 0 ? Math.round(fin.attendanceTotal / fin.homeGamesPlayed) : 0;
    const facDefs = [
      { key: 'stadium',  label: '球場設備・觀賽體驗', desc: '提升滿座率與周邊銷售收入' },
      { key: 'training', label: '訓練基地・重訓科學', desc: '提升春訓與休季年輕球員成長幅度' },
      { key: 'medical',  label: '運動醫療・復健室',   desc: '強化選手疲勞恢復與減少傷病風險' },
      { key: 'scout',    label: '国内外スカウト網',   desc: '加快外國人與選秀候補調査進度' }
    ];
    return `
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px;">
        <div class="mini-card"><div style="font-size:11px;color:#475569;font-weight:900;">球団資金殘額</div><div style="font-size:20px;font-weight:900;color:#b45309;">${fin.funds.toLocaleString()} P</div></div>
        <div class="mini-card"><div style="font-size:11px;color:#475569;font-weight:900;">主場場均觀眾 / 人氣</div><div style="font-size:18px;font-weight:900;color:#1d4ed8;">${avgAtt.toLocaleString()}人 / ${fin.fanPopularity}</div></div>
        <div class="mini-card"><div style="font-size:11px;color:#475569;font-weight:900;">球團經營評價</div><div style="font-size:20px;font-weight:900;color:#15803d;">${fin.ownerRating} / 100</div></div>
        <div class="mini-card"><div style="font-size:11px;color:#475569;font-weight:900;">年度總年俸支出</div><div style="font-size:18px;font-weight:900;color:#dc2626;">${fin.expenses.payroll.toLocaleString()} P</div></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div class="pawa-box">
          <div class="pawa-box-head"><span>💰 本季收支明細 & 票價策略</span></div>
          <div class="pawa-box-body">
            <div class="mini-stat-row"><span>門票收入 (${fin.homeGamesPlayed}場)</span><span style="color:#15803d;">+${fin.revenue.ticket.toLocaleString()} P</span></div>
            <div class="mini-stat-row"><span>周邊商品與餐飲</span><span style="color:#15803d;">+${fin.revenue.merch.toLocaleString()} P</span></div>
            <div class="mini-stat-row"><span>轉播權 ＋ 企業贊助</span><span style="color:#15803d;">+${(fin.revenue.broadcast + fin.revenue.sponsor).toLocaleString()} P</span></div>
            <div class="mini-stat-row"><span>球員年俸 ＋ 營運・探索支出</span><span style="color:#dc2626;">-${totalExp.toLocaleString()} P</span></div>
            <div class="mini-stat-row" style="background:#dbeafe;"><span>目前年度預估損益</span><span>${(totalRev - totalExp).toLocaleString()} P</span></div>
            <div class="mini-stat-row" style="margin-top:8px;">
              <span>主場平均票價：<strong>¥${fin.ticketPrice.toLocaleString()}</strong></span>
              <div style="display:flex;gap:4px;"><button class="tiny-action-btn" data-action="adjust-ticket" data-delta="-300">-300円</button><button class="tiny-action-btn" data-action="adjust-ticket" data-delta="300">+300円</button></div>
            </div>
          </div>
        </div>
        <div class="pawa-box">
          <div class="pawa-box-head"><span>🏟 球團設施投資升級</span></div>
          <div class="pawa-box-body">
            ${facDefs.map((f) => {
              const lvl = fin.facilityLevel[f.key] || 1;
              const cost = lvl * 85000;
              return `<div class="mini-stat-row"><div><strong>${f.label}</strong> Lv.${lvl}<div style="font-size:10px;color:#475569;">${f.desc}</div></div>${lvl >= 5 ? '<span class="army-tag army-1">MAX</span>' : `<button class="tiny-action-btn" style="background:#fde047;" data-action="upgrade-facility" data-key="${f.key}">升級 (${cost.toLocaleString()}P)</button>`}</div>`;
            }).join('')}
          </div>
        </div>
      </div>
      <div class="ranking-table-wrap">
        <table class="pawa-table">
          <thead><tr><th>結算月份</th><th>累計觀眾</th><th>收入累計</th><th>支出累計</th><th>淨額</th><th>期末資金</th></tr></thead>
          <tbody>${fin.monthlyLedger.length ? fin.monthlyLedger.map((m) => `<tr><td>${m.month}</td><td>${m.attendance.toLocaleString()}人</td><td style="color:#15803d;">${m.revenue.toLocaleString()}</td><td style="color:#dc2626;">${m.expenses.toLocaleString()}</td><td>${m.balance.toLocaleString()}</td><td>${m.funds.toLocaleString()} P</td></tr>`).join('') : `<tr><td colspan="6" style="padding:12px;color:#64748b;">月末推進後自動記錄月度財務報表。</td></tr>`}</tbody>
        </table>
      </div>
    `;
  }

  // ==================== 2K. ドラフト指名完整版（12 指標列＋右側即時球探卡） ====================
  ${state.scoutSystem?.lastLotteryResult ? '<div class="news-ticker-box" style="margin-bottom:8px;min-height:auto;">' + state.scoutSystem.lastLotteryResult + '</div>' : ''}
  function renderDraftPanel(state) {
    const pool = state.draftPool || [];
    const filter = state.draftFilter || 'ALL';
    const dTab = state.uiDraftTab || 'pitches'; // 12 tabs

    const tabs12 = [
      { id: 'info',    label: '情報',       cls: '' },
      { id: 'scout',   label: '調査',       cls: '' },
      { id: 'bonus',   label: '契約金',     cls: '' },
      { id: 'velo',    label: '球速',       cls: 'pit' },
      { id: 'ctrl',    label: 'コントロール', cls: 'pit' },
      { id: 'stam',    label: 'スタミナ',   cls: 'pit' },
      { id: 'pitches', label: '球種',       cls: 'pit' },
      { id: 'contact', label: 'ミート',     cls: 'bat' },
      { id: 'power',   label: 'パワー',     cls: 'bat' },
      { id: 'speed',   label: '走力',       cls: 'bat' },
      { id: 'arm',     label: '肩力',       cls: 'bat' },
      { id: 'field',   label: '守備力',     cls: 'bat' }
    ];

    const getVal = (c) => {
      const p = c.player;
      switch (dTab) {
        case 'scout':   return c.scoutPct;
        case 'bonus':   return c.contractBonus;
        case 'velo':    return p.isPitcher ? p.pitching.avgVelocity : 0;
        case 'ctrl':    return p.isPitcher ? p.pitching.control : 0;
        case 'stam':    return p.isPitcher ? p.pitching.stamina : 0;
        case 'pitches': return p.isPitcher ? p.pitching.pitches.reduce((s, x) => s + x.level, 0) : 0;
        case 'contact': return !p.isPitcher ? p.batting.contact : 0;
        case 'power':   return !p.isPitcher ? p.batting.power : 0;
        case 'speed':   return !p.isPitcher ? p.batting.speed : 0;
        case 'arm':     return !p.isPitcher ? p.batting.arm : 0;
        case 'field':   return !p.isPitcher ? p.batting.fielding : 0;
        default:        return c.potMax;
      }
    };

    const shown = pool
      .filter((c) => filter === 'ALL' || (filter === 'P' ? c.player.isPitcher : !c.player.isPitcher))
      .sort((a, b) => getVal(b) - getVal(a));

    const selCand = shown.find((c) => c.id === state.uiSelectedDraftId) || shown[0];

    const renderRange = (cur, spread) => {
      const lo = D().clamp(cur - Math.round(spread * 0.4), 20, 90);
      const hi = D().clamp(cur + spread, lo + 5, 96);
      return `${renderRankBadge(lo)} ${lo} ～ ${renderRankBadge(hi)} ${hi}`;
    };

    const renderDynamicCell = (c) => {
      const p = c.player;
      const spread = Math.max(4, Math.round((100 - c.scoutPct) * 0.32));
      if (dTab === 'info')    return `<td>${c.category} (${p.age}歳)</td><td>${c.background}</td>`;
      if (dTab === 'scout')   return `<td>${c.scoutPct}%</td><td>${renderRange(c.potMin + 5, spread)}</td>`;
      if (dTab === 'bonus')   return `<td style="color:#b45309;">${c.contractBonus.toLocaleString()} P</td><td>★${p.stars}</td>`;
      if (dTab === 'pitches') return p.isPitcher ? renderPitchDirCells(p.pitching.pitches) : `<td colspan="6" style="color:#94a3b8;">野手</td>`;
      if (dTab === 'velo')    return p.isPitcher ? `<td style="color:#dc2626;">均${p.pitching.avgVelocity} / 最${p.pitching.maxVelocity}km</td>` : `<td>-</td>`;
      if (dTab === 'ctrl')    return p.isPitcher ? `<td>${renderRange(p.pitching.control, spread)}</td>` : `<td>-</td>`;
      if (dTab === 'stam')    return p.isPitcher ? `<td>${renderRange(p.pitching.stamina, spread)}</td>` : `<td>-</td>`;
      if (dTab === 'contact') return !p.isPitcher ? `<td>${renderRange(p.batting.contact, spread)}</td>` : `<td>-</td>`;
      if (dTab === 'power')   return !p.isPitcher ? `<td>${renderRange(p.batting.power, spread)}</td>` : `<td>-</td>`;
      if (dTab === 'speed')   return !p.isPitcher ? `<td>${renderRange(p.batting.speed, spread)}</td>` : `<td>-</td>`;
      if (dTab === 'arm')     return !p.isPitcher ? `<td>${renderRange(p.batting.arm, spread)}</td>` : `<td>-</td>`;
      if (dTab === 'field')   return !p.isPitcher ? `<td>${renderRange(p.batting.fielding, spread)}</td>` : `<td>-</td>`;
      return `<td>${c.potMax}</td>`;
    };

    const dynamicHead =
      dTab === 'info' ? '<th>區分</th><th>経歴</th>' :
      dTab === 'scout' ? '<th>調査率</th><th>潛力評估</th>' :
      dTab === 'bonus' ? '<th>契約金</th><th>推定★</th>' :
      dTab === 'pitches' ? '<th>↑</th><th>←</th><th>↙</th><th>↓</th><th>↘</th><th>→</th>' :
      `<th>${(tabs12.find((t) => t.id === dTab) || { label: '能力' }).label}（現況～上限區間）</th>`;

    const selP = selCand ? selCand.player : null;
    const rightCardHtml = selCand && selP ? `
      <div class="mini-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="nameplate ${posGroupClass(selP.mainPos)}" data-action="open-player" data-pid="${selP.id}">${selP.name}</span>
          <span style="background:#eff6ff;border:2px solid #2563eb;border-radius:6px;padding:2px 8px;font-weight:900;font-size:12px;color:#1d4ed8;">調査率 ${selCand.scoutPct}%</span>
        </div>
        <div class="mini-stat-row"><span>${selCand.category} / ${selP.age}歳 / ${selP.batsThrows}</span><span>契約金 ${selCand.contractBonus.toLocaleString()}P</span></div>
        <div class="mini-stat-row" style="background:#fef9c3;"><span>焦點特性</span><span>${selP.isPitcher ? '対左打者 ' + (selP.gradeTraits?.vsLeft || 'C') : '対左投手 ' + (selP.gradeTraits?.vsLeft || 'B')}</span></div>
        ${selP.isPitcher ? `
          <div class="mini-stat-row"><span>球速</span><span>均${selP.pitching.avgVelocity} / 最${selP.pitching.maxVelocity}km/h</span></div>
          <div class="mini-stat-row"><span>制球 / スタミナ</span><span>${renderRankBadge(selP.pitching.control)} / ${renderRankBadge(selP.pitching.stamina)}</span></div>
          <div class="pitch-diamond-wrap">${renderPitchDiamondSVG(selP.pitching.pitches)}</div>
        ` : `
          <div class="mini-stat-row"><span>弾道 / ミート / パワー</span><span>${selP.batting.trajectory} / ${renderRankBadge(selP.batting.contact)} / ${renderRankBadge(selP.batting.power)}</span></div>
          <div class="mini-stat-row"><span>巧打 / 選球</span><span>${renderRankBadge(selP.batting.takuda)} / ${renderRankBadge(selP.batting.eye)}</span></div>
          <div class="mini-stat-row"><span>走力 / 肩力 / 守備</span><span>${renderRankBadge(selP.batting.speed)} / ${renderRankBadge(selP.batting.arm)} / ${renderRankBadge(selP.batting.fielding)}</span></div>
        `}
        <div style="margin-top:8px;background:#fff;border:2px solid #93c5fd;border-radius:7px;padding:7px 9px;font-size:12px;font-weight:900;color:#1e3a8a;text-align:center;">
          🎓 ${selCand.background}
        </div>
        ${!selCand.drafted ? `
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button class="pawa-ctrl-btn blue" style="flex:1;justify-content:center;" data-action="scout-draft" data-did="${selCand.id}">🔍 追加調査</button>
            <button class="pawa-ctrl-btn primary" style="flex:1;justify-content:center;" data-action="pick-draft" data-did="${selCand.id}">✅ 決定指名</button>
          </div>
        ` : `<div style="text-align:center;margin-top:8px;font-weight:900;color:#b45309;">第${selCand.draftRound || 1}巡目 指名済（${selCand.draftedBy}）</div>`}
      </div>
    ` : '';

    return `
      ${renderRosterHeadcountBar(state.teams[state.userTeamId], state.funds)}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
        <div style="display:flex;gap:6px;">
          <button class="pawa-ctrl-btn ${filter === 'ALL' ? 'primary' : ''}" data-action="draft-filter" data-val="ALL">全選手 (${pool.filter((x) => !x.drafted).length})</button>
          <button class="pawa-ctrl-btn ${filter === 'P' ? 'primary' : ''}" data-action="draft-filter" data-val="P">投手</button>
          <button class="pawa-ctrl-btn ${filter === 'B' ? 'primary' : ''}" data-action="draft-filter" data-val="B">野手</button>
        </div>
        <button class="pawa-ctrl-btn blue" data-action="refresh-draft">🔄 生成新屆候補名單</button>
      </div>

      <div class="draft-12tabs">
        ${tabs12.map((t) => `<button class="draft-tab-btn ${t.cls} ${dTab === t.id ? 'active' : ''}" data-action="ui-draft-tab" data-tab="${t.id}">${t.label}</button>`).join('')}
      </div>

      <div class="draft-split-layout">
        <div class="ranking-table-wrap" style="max-height:430px;overflow-y:auto;">
          <table class="pawa-table">
            <thead><tr><th>済</th><th>選手名</th><th>守</th>${dynamicHead}<th>指名</th></tr></thead>
            <tbody>
              ${shown.map((c) => `
                <tr style="${selCand && selCand.id === c.id ? 'background:#fff7ed;outline:2px solid #f97316;' : ''};${c.drafted ? 'opacity:0.48;' : ''};cursor:pointer;" data-action="ui-select-draft" data-did="${c.id}">
                  <td>${c.drafted ? '<span class="army-tag army-2">済</span>' : ''}</td>
                  <td><span class="nameplate ${posGroupClass(c.player.mainPos)}">${c.player.name}</span></td>
                  <td><span class="pos-tag ${posGroupClass(c.player.mainPos)}">${D().POS_LABEL_JA[c.player.mainPos]}</span></td>
                  ${renderDynamicCell(c)}
                  <td>${c.drafted ? c.draftedBy : `<button class="tiny-action-btn" style="background:#fde047;" data-action="pick-draft" data-did="${c.id}">指名</button>`}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div>${rightCardHtml}</div>
      </div>
    `;
  }

  // ==================== 2L. 契約更改完整版（雙欄 12 項轉身彈窗＋新舊教練對比卡） ====================
  function renderContractPanel(state) {
    const team = state.teams[state.userTeamId];
    const sorted = [...team.roster].sort((a, b) => b.salary - a.salary);
    const sel = sorted.find((p) => p.id === state.selectedPlayerId) || sorted[0];
    const tab = state.contractTab || 'salary';
    const selWant = sel ? Math.max(500, Math.round(sel.salary * (sel.stars > 450 ? 1.15 : 0.92))) : 0;

    return `
      ${renderRosterHeadcountBar(team, state.funds)}
      ${sel ? `
        <div class="camp-top-preview" style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:center;gap:10px;font-weight:900;flex-wrap:wrap;">
              <span class="nameplate ${posGroupClass(sel.mainPos)}" data-action="open-player" data-pid="${sel.id}">${sel.name}</span>
              <span>${sel.age}歳 / ${sel.yearsPro || 1}年目</span>
              <span>年俸：${sel.salary.toLocaleString()} (現在) → <strong style="color:#1d4ed8;">${selWant.toLocaleString()} (希望)</strong></span>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="pawa-ctrl-btn primary" data-action="ui-open-contract-menu" data-pid="${sel.id}">📋 契約・引退・コーチ転身選單</button>
            </div>
          </div>
        </div>
      ` : ''}

      <div style="display:flex;gap:6px;margin-bottom:8px;">
        <button class="pawa-ctrl-btn ${tab === 'salary' ? 'primary' : ''}" data-action="contract-tab" data-tab="salary">年俸</button>
        <button class="pawa-ctrl-btn ${tab === 'ability' ? 'primary' : ''}" data-action="contract-tab" data-tab="ability">現在能力</button>
        <button class="pawa-ctrl-btn ${tab === 'stats' ? 'primary' : ''}" data-action="contract-tab" data-tab="stats">今季成績</button>
      </div>

      <div class="ranking-table-wrap" style="max-height:370px;overflow-y:auto;">
        <table class="pawa-table">
          <thead>
            <tr>
              <th>軍</th><th>名前</th><th>年齢</th><th>年数</th>
              ${tab === 'salary' ? '<th>前年度年俸</th><th>選手希望</th><th>★星数</th>'
                : tab === 'ability' ? '<th>核心能力摘要</th><th>★星数</th>'
                : '<th>今季成績摘要</th><th>★星数</th>'}
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${sorted.map((p) => {
              const want = Math.max(500, Math.round(p.salary * (p.stars > 450 ? 1.15 : 0.92)));
              const abilSum = p.isPitcher
                ? `均${p.pitching.avgVelocity} / 制${D().getRank(p.pitching.control)} / 体${D().getRank(p.pitching.stamina)}`
                : `ミ${D().getRank(p.batting.contact)} パ${D().getRank(p.batting.power)} 巧${D().getRank(p.batting.takuda)} 選${D().getRank(p.batting.eye)}`;
              const stSum = p.isPitcher
                ? `防${calcPitcherMetrics(p.seasonStats).era.toFixed(2)} ${p.seasonStats.w}勝${p.seasonStats.l}敗 ${p.seasonStats.sv}S`
                : `率${fmtAvg(calcBatterMetrics(p.seasonStats).avg)} ${p.seasonStats.hr}本 ${p.seasonStats.rbi}点`;
              return `
                <tr style="${sel && sel.id === p.id ? 'background:#fff7ed;' : ''};cursor:pointer;" data-action="select-player" data-pid="${p.id}">
                  <td><span class="army-tag ${p.isFirstTeam ? 'army-1' : 'army-2'}">${p.isFirstTeam ? '1' : '2'}</span></td>
                  <td><span class="nameplate ${posGroupClass(p.mainPos)}">${p.name}</span></td>
                  <td>${p.age}</td><td>${p.yearsPro || 1}</td>
                  ${tab === 'salary' ? `<td>${p.salary.toLocaleString()}</td><td style="color:#1d4ed8;">${want.toLocaleString()}</td><td>★${p.stars}</td>`
                    : tab === 'ability' ? `<td>${abilSum}</td><td>★${p.stars}</td>`
                    : `<td>${stSum}</td><td>★${p.stars}</td>`}
                  <td><button class="tiny-action-btn" style="background:#fde047;" data-action="ui-open-contract-menu" data-pid="${p.id}">交渉・転身</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // 契約更改雙欄 12 項轉身彈窗 ＋ 新舊教練對比卡（對照截圖）
  function renderContractActionModal(state) {
    const pid = state.uiContractModalPid;
    if (!pid) return '';
    const team = state.teams[state.userTeamId];
    const p = team.roster.find((x) => x.id === pid);
    if (!p) return '';

    const want = Math.max(500, Math.round(p.salary * (p.stars > 450 ? 1.15 : 0.92)));
    const previewRole = state.uiContractPreviewRole || (p.isPitcher ? '投手コーチ' : '打撃コーチ');
    const newCoach = buildCoachPreview(p, previewRole);
    const curCoach = (state.coaches || []).find((c) => c.role === previewRole) || (state.coaches || [])[0];

    const renderCoachCard = (c, isIncumbent) => {
      if (!c) return '';
      const skills = c.skills || (c.teachAbilities || []).map((a, i) => ({ name: a, lv: Math.max(1, 2 - i) }));
      return `
        <div class="coach-compare-card ${isIncumbent ? 'incumbent' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;font-weight:900;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="army-tag ${isIncumbent ? 'army-2' : 'army-1'}">${isIncumbent ? '現任' : '転身後預覽'}</span>
              <span style="font-size:16px;color:#0f172a;">${c.name}</span>
              <span style="color:#1d4ed8;">${c.role}</span>
            </div>
            <div style="font-size:13px;">${c.years || 1}年目 ${c.age || 45}歳 ／ 年俸 <strong style="color:#b45309;">${(c.salary || 3500).toLocaleString()} P</strong></div>
          </div>
          <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:13px;font-weight:900;margin-bottom:6px;">
            <span>育成力 ${renderRankBadge(c.trainRank || 'B')}</span>
            <span>分析力 ${renderRankBadge(c.analyzeRank || 'C')}</span>
            <span>指導型：<strong>${c.style || 'バランス型'}</strong></span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${skills.map((s) => `<span class="coach-skill-pill">${s.name} <span class="coach-skill-lv">${s.lv}</span></span>`).join('')}
          </div>
        </div>
      `;
    };

    const roleButtons = [
      { role: '監督',         label: '監督転身',         cls: 'blue' },
      { role: '選手兼任監督', label: '選手兼任監督転身', cls: 'dark' },
      { role: '投手コーチ',   label: '投手コーチ転身',   cls: 'pink' },
      { role: '国内スカウト', label: '国内スカウト転身', cls: 'purple' },
      { role: '打撃コーチ',   label: '打撃コーチ転身',   cls: 'green' },
      { role: '海外スカウト', label: '海外スカウト転身', cls: 'purple' },
      { role: '守備走塁コーチ', label: '守備走塁コーチ転身', cls: 'green' }
    ];

    return `
      <div class="pawa-modal-backdrop" data-action="ui-close-contract-modal-bg">
        <div class="pawa-modal" style="max-width:760px;">
          <div class="workspace-bar">
            <span>契約更改・引退転身 — ${p.name}（${p.age}歳 / 年俸 ${p.salary.toLocaleString()}P）</span>
            <button class="pawa-ctrl-btn" data-action="ui-close-contract-modal">✕ 戻る</button>
          </div>
          <div class="modal-content">
            ${renderCoachCard(newCoach, false)}
            ${renderCoachCard(curCoach, true)}

            <div class="role-group-label" style="margin-top:8px;">契約與引退操作</div>
            <div class="contract-matrix-grid" style="margin-bottom:10px;">
              <button class="cm-btn blue"   data-action="contract-renew"   data-pid="${p.id}" data-want="${want}">契約更改 (${want.toLocaleString()}P)</button>
              <button class="cm-btn blue"   data-action="contract-multi"   data-pid="${p.id}" data-want="${want}">複数年契約</button>
              <button class="cm-btn dark"   data-action="contract-release" data-pid="${p.id}">自由契約</button>
              <button class="cm-btn yellow" data-action="ui-retire-player" data-pid="${p.id}">引退（名球会審査）</button>
              <button class="cm-btn dark"   data-action="ui-retire-player" data-pid="${p.id}">引退勧告</button>
              <button class="cm-btn blue"   data-action="contract-retain"  data-pid="${p.id}">引退慰留（再戰一年）</button>
            </div>

            <div class="role-group-label">引退転身（點擊先預覽新舊教練對比，確認按鈕立即轉身）</div>
            <div class="contract-matrix-grid">
              ${roleButtons.map((b) => `
                <button class="cm-btn ${b.cls} ${previewRole === b.role ? 'selected-preview' : ''}" data-action="ui-preview-convert" data-role="${b.role}">
                  ${b.label}
                </button>
              `).join('')}
              <button class="cm-btn yellow" style="border:3px solid #ea580c;" data-action="contract-convert" data-pid="${p.id}" data-role="${previewRole}">
                ✅ 確定以「${previewRole}」転身
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== 2M. FA交渉（含底部焦點卡）＆ 自由契約 ====================
  function renderFaPanel(state) {
    const sub = state.faSubTab || 'fa';
    const fas = state.faPool || [];
    const frees = state.freeAgents || [];
    const teams = Object.values(state.teams).slice(0, 6);
    const selFa = fas.find((f) => f.id === state.uiSelectedFaId) || fas[0];

    return `
      ${renderRosterHeadcountBar(state.teams[state.userTeamId], state.funds)}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;">
          <button class="pawa-ctrl-btn ${sub === 'fa' ? 'primary' : ''}" data-action="fa-subtab" data-tab="fa">FA選手交渉選択 (${fas.filter((x) => !x.signed).length})</button>
          <button class="pawa-ctrl-btn ${sub === 'free' ? 'primary' : ''}" data-action="fa-subtab" data-tab="free">自由契約選手獲得 (${frees.filter((x) => !x.signed).length})</button>
        </div>
        <button class="pawa-ctrl-btn blue" data-action="refresh-fa">🔄 更新市場名單</button>
      </div>

      ${sub === 'fa' ? `
        <div class="ranking-table-wrap">
          <table class="pawa-table">
            <thead>
              <tr>
                <th>選手</th><th>守</th><th>年齡</th><th>ランク</th>
                ${teams.map((t) => `<th>${t.code}</th>`).join('')}
                <th>交渉</th>
              </tr>
            </thead>
            <tbody>
              ${fas.map((f) => `
                <tr style="${selFa && selFa.id === f.id ? 'background:#fff7ed;outline:2px solid #f97316;' : ''};cursor:pointer;" data-action="ui-select-fa" data-fid="${f.id}">
                  <td><span class="nameplate ${posGroupClass(f.player.mainPos)}" data-action="open-player" data-pid="${f.player.id}">${f.player.name}</span></td>
                  <td><span class="pos-tag ${posGroupClass(f.player.mainPos)}">${D().POS_LABEL_JA[f.player.mainPos]}</span></td>
                  <td>${f.player.age}</td>
                  <td><span class="rank-badge rank-${f.rank}">${f.rank}</span></td>
                  ${teams.map((t) => `<td class="${f.bids.includes(t.id) ? 'fa-cell-ok' : 'fa-cell-no'}">${f.bids.includes(t.id) ? '交' : 'X'}</td>`).join('')}
                  <td>
                    ${f.signed
                      ? '<span class="army-tag army-2">契約済</span>'
                      : `<button class="tiny-action-btn" style="background:#fde047;" data-action="sign-fa" data-fid="${f.id}">交渉する</button>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${selFa ? `
          <div class="fa-focus-card">
            <div class="fa-cap-avatar">
              <span>${D().POS_LABEL_JA[selFa.player.mainPos]}</span>
              <span style="font-size:10px;color:#fff;">RANK ${selFa.rank}</span>
            </div>
            <div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                <span class="nameplate ${posGroupClass(selFa.player.mainPos)}" style="font-size:16px;" data-action="open-player" data-pid="${selFa.player.id}">${selFa.player.name}</span>
                <span class="pos-tag ${posGroupClass(selFa.player.mainPos)}">${D().POS_LABEL_JA[selFa.player.mainPos]}</span>
                <strong>${selFa.player.age}歳 / ★${selFa.player.stars}</strong>
              </div>
              <div style="font-weight:900;font-size:16px;color:#1d4ed8;">希望年俸：${selFa.askSalary.toLocaleString()} P × ${selFa.years}年</div>
            </div>
            <div class="fa-quote-bubble">
              💬 「${selFa.quote || '評価してもらうところに行きたい'}」
              ${!selFa.signed ? `<div style="margin-top:8px;"><button class="pawa-ctrl-btn primary" data-action="sign-fa" data-fid="${selFa.id}">✍ 正式提出報價交渉</button></div>` : ''}
            </div>
          </div>
        ` : ''}
      ` : `
        <div class="ranking-table-wrap">
          <table class="pawa-table">
            <thead><tr><th>選手</th><th>守</th><th>年齡</th><th>狀態</th><th>前年度年俸</th><th>選手希望</th><th>★星数</th><th>獲得</th></tr></thead>
            <tbody>
              ${frees.map((fa) => `
                <tr>
                  <td><span class="nameplate ${posGroupClass(fa.player.mainPos)}" data-action="open-player" data-pid="${fa.player.id}">${fa.player.name}</span></td>
                  <td><span class="pos-tag ${posGroupClass(fa.player.mainPos)}">${D().POS_LABEL_JA[fa.player.mainPos]}</span></td>
                  <td>${fa.player.age}</td>
                  <td><span class="army-tag ${fa.status === '帰国予定' ? 'army-2' : 'army-1'}">${fa.status}</span></td>
                  <td>${fa.prevSalary.toLocaleString()}</td>
                  <td style="color:#1d4ed8;">${fa.askSalary.toLocaleString()}</td>
                  <td>★${fa.player.stars}</td>
                  <td>${fa.signed ? '<span class="army-tag army-2">獲得済</span>' : `<button class="tiny-action-btn" style="background:#fde047;" data-action="sign-free-agent" data-fid="${fa.id}">獲得する</button>`}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;
  }

  // ==================== 2N. トレード交渉（5守位篩選＋現金籌碼） ====================
  function renderTradePanel(state) {
    const tr = state.tradeUI || { partnerId: Object.keys(state.teams).find((id) => id !== state.userTeamId), offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 };
    const myTeam = state.teams[state.userTeamId];
    const partner = state.teams[tr.partnerId];
    const posF = state.uiTradePosFilter || 'ALL';

    const filterFn = (p) => {
      if (posF === 'P') return p.isPitcher;
      if (posF === 'B') return !p.isPitcher;
      if (posF === 'C') return p.mainPos === 'C';
      if (posF === 'IF') return ['1B', '2B', '3B', 'SS'].includes(p.mainPos);
      if (posF === 'OF') return ['LF', 'CF', 'RF', 'OF'].includes(p.mainPos);
      return true;
    };

    const offerPs = tr.offerIds.map((id) => myTeam.roster.find((p) => p.id === id)).filter(Boolean);
    const wantPs = tr.wantIds.map((id) => partner.roster.find((p) => p.id === id)).filter(Boolean);
    const offerVal = Math.round(offerPs.reduce((s, p) => s + p.stars, 0) + (tr.offerFunds || 0) / 250);
    const wantVal = Math.round(wantPs.reduce((s, p) => s + p.stars, 0) + (tr.wantFunds || 0) / 250);
    const ratio = wantVal > 0 ? offerVal / wantVal : 0;
    const starScore = wantVal === 0 ? 0 : (ratio >= 1.15 ? 5 : ratio >= 0.98 ? 4 : ratio >= 0.86 ? 3 : ratio >= 0.72 ? 2 : 1);
    const rateLabel = ['尚未選擇', 'かなり低い', '低い', '五分五分', '高い', '成立濃厚'][starScore];

    const posTabs = [
      { id: 'ALL', label: '全選手' }, { id: 'P', label: '投手' }, { id: 'B', label: '野手' },
      { id: 'C', label: '捕手' }, { id: 'IF', label: '内野手' }, { id: 'OF', label: '外野手' }
    ];

    return `
      <div style="margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <div><strong>交渉相手球団：</strong>
          <select class="usage-select" style="max-width:240px;font-size:13px;" data-action="trade-partner">
            ${Object.values(state.teams).filter((t) => t.id !== myTeam.id).map((t) => `<option value="${t.id}" ${t.id === partner.id ? 'selected' : ''}>${t.name}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${posTabs.map((t) => `<button class="pawa-ctrl-btn ${posF === t.id ? 'primary' : ''}" style="padding:4px 10px;font-size:12px;" data-action="ui-trade-pos-filter" data-val="${t.id}">${t.label}</button>`).join('')}
        </div>
      </div>

      <div class="trade-stage">
        <div>
          <div class="role-group-label">${myTeam.name} 放出籌碼 (${offerVal}★)</div>
          ${offerPs.map((p) => `<div class="slot-card" style="margin-bottom:4px;"><span class="nameplate ${posGroupClass(p.mainPos)}">${p.name}</span><span>★${p.stars}</span><button class="tiny-action-btn" data-action="trade-toggle-offer" data-pid="${p.id}">✕</button></div>`).join('') || '<div style="color:#64748b;padding:6px;font-size:12px;">由下方自軍名單點選加入</div>'}
          <div class="mini-stat-row" style="margin-top:6px;background:#fef08a;">
            <span>追加現金：${(tr.offerFunds || 0).toLocaleString()} P</span>
            <div><button class="tiny-action-btn" data-action="trade-funds" data-side="offer" data-delta="-10000">-1萬</button><button class="tiny-action-btn" data-action="trade-funds" data-side="offer" data-delta="10000">+1萬</button></div>
          </div>
        </div>
        <div style="text-align:center;">
          <button class="pawa-ctrl-btn danger" style="animation:none;width:100%;justify-content:center;" data-action="exec-trade" ${starScore === 0 ? 'disabled' : ''}>⇄ 依頼する</button>
          <div style="font-size:12px;font-weight:900;margin-top:6px;">成功率：${rateLabel}</div>
          <div style="color:#ea580c;font-size:15px;">${'★'.repeat(starScore)}${'☆'.repeat(5 - starScore)}</div>
        </div>
        <div>
          <div class="role-group-label" style="background:#0f766e;">${partner.name} 獲得目標 (${wantVal}★)</div>
          ${wantPs.map((p) => `<div class="slot-card" style="margin-bottom:4px;"><span class="nameplate ${posGroupClass(p.mainPos)}">${p.name}</span><span>★${p.stars}</span><button class="tiny-action-btn" data-action="trade-toggle-want" data-pid="${p.id}">✕</button></div>`).join('') || '<div style="color:#64748b;padding:6px;font-size:12px;">由下方對方名單點選加入</div>'}
          <div class="mini-stat-row" style="margin-top:6px;background:#fef08a;">
            <span>要求現金：${(tr.wantFunds || 0).toLocaleString()} P</span>
            <div><button class="tiny-action-btn" data-action="trade-funds" data-side="want" data-delta="-10000">-1萬</button><button class="tiny-action-btn" data-action="trade-funds" data-side="want" data-delta="10000">+1萬</button></div>
          </div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div class="pawa-box">
          <div class="pawa-box-head"><span>${myTeam.shortName} 選手一覧 (${myTeam.roster.filter(filterFn).length}人)</span></div>
          <div class="pawa-box-body" style="max-height:240px;">
            ${myTeam.roster.filter(filterFn).map((p) => `<div class="slot-card" style="margin-bottom:4px;" data-action="trade-toggle-offer" data-pid="${p.id}"><span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;">${p.name}</span><span class="pos-tag ${posGroupClass(p.mainPos)}">${D().POS_LABEL_JA[p.mainPos]}</span><span style="font-size:12px;font-weight:900;">${p.age}歳 ★${p.stars}</span></div>`).join('')}
          </div>
        </div>
        <div class="pawa-box">
          <div class="pawa-box-head"><span>${partner.shortName} 選手一覧 (${partner.roster.filter(filterFn).length}人)</span></div>
          <div class="pawa-box-body" style="max-height:240px;">
            ${partner.roster.filter(filterFn).map((p) => `<div class="slot-card" style="margin-bottom:4px;" data-action="trade-toggle-want" data-pid="${p.id}"><span class="nameplate ${posGroupClass(p.mainPos)}" style="flex:1;">${p.name}</span><span class="pos-tag ${posGroupClass(p.mainPos)}">${D().POS_LABEL_JA[p.mainPos]}</span><span style="font-size:12px;font-weight:900;">${p.age}歳 ★${p.stars}</span></div>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // ==================== 3. 完整 7 分頁選手能力卡 Modal（深度強化版） ====================
  function findPlayerAnywhere(state, pid) {
    for (const t of Object.values(state.teams)) {
      const f = t.roster.find((p) => p.id === pid);
      if (f) return { player: f, team: t };
    }
    const sources = [
      ...(state.draftPool || []).map((c) => c.player),
      ...(state.faPool || []).map((f) => f.player),
      ...(state.freeAgents || []).map((f) => f.player),
      ...(state.foreignScouting?.candidates || []).map((c) => c.player),
      ...(state.wbc?.samuraiTeam?.roster || []),
      ...(state.history?.playerAlbum || []).map((a) => a.snapshot).filter(Boolean)
    ];
    const found = sources.find((p) => p && p.id === pid);
    return { player: found || null, team: null };
  }

  function renderPlayerModal(state) {
    if (!state.modalPlayerId) return '';
    const { player, team } = findPlayerAnywhere(state, state.modalPlayerId);
    if (!player) return '';

    const tab = state.modalTab || 'ability';
    const bm = calcBatterMetrics(player.seasonStats);
    const pm = calcPitcherMetrics(player.seasonStats);
    const cbm = calcBatterMetrics(player.careerStats);
    const cpm = calcPitcherMetrics(player.careerStats);
    const gt = player.gradeTraits || {};
    const inAlbum = (state.history?.playerAlbum || []).some((x) => x.id === player.id);

    const renderTraitBox = (label, grade) => {
      const cls = ['S', 'A', 'B'].includes(grade) ? 'gold' : ['F', 'G'].includes(grade) ? 'red' : '';
      return `<div class="trait-cell ${cls}"><span>${label}</span><span class="rank-badge rank-${grade}">${grade}</span></div>`;
    };
    const redSet = new Set(['三振', '四球', '一発', '抜け球', 'エラー', 'チャンスF']);
    const goldSet = new Set(['アーチスト', '安打製造機', '怪物球威', 'ドクターK', '変幻自在']);

    const headerCard = `
      <div style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:2px solid #93c5fd;border-radius:10px;padding:10px 14px;margin-bottom:12px;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="nameplate ${posGroupClass(player.mainPos)}" style="font-size:18px;padding:5px 14px;">${player.name}</span>
          ${team ? `<span class="st-team-pill" style="background:${team.color};padding:4px 10px;">${team.shortName}</span>` : ''}
          <strong style="font-size:20px;color:#1d4ed8;">#${String(player.number || 0).padStart(2, '0')}</strong>
          ${renderConditionFace(player.condition)}
          <span style="font-weight:900;color:#b45309;">★ ${player.stars}</span>
        </div>
        <div style="text-align:right;font-weight:900;font-size:14px;">
          ${player.isPitcher
            ? `1軍成績：防 ${pm.era.toFixed(2)} ${player.seasonStats.w}勝 ${player.seasonStats.l}敗 ${player.seasonStats.hld}HP ${player.seasonStats.sv}S`
            : `1軍成績：率 ${fmtAvg(bm.avg)} ${player.seasonStats.hr}本 ${player.seasonStats.rbi}点 ${player.seasonStats.sb}盗`}
          <div style="font-size:12px;color:#475569;">${player.form} ／ ${player.batsThrows} ／ ${player.age}歳 ／ 年俸 ${player.salary.toLocaleString()}P</div>
        </div>
      </div>
    `;

    let tabBody = '';

    if (tab === 'ability') {
      const leftStats = player.isPitcher
        ? `
          <div class="stat-line"><span>均速 / 最速</span><span>🔥</span><span class="stat-val-num">${player.pitching.avgVelocity} / ${player.pitching.maxVelocity} <small>km/h</small></span></div>
          <div class="stat-line"><span>コントロール</span>${renderRankBadge(player.pitching.control)}<span class="stat-val-num">${player.pitching.control}</span></div>
          <div class="stat-line"><span>スタミナ</span>${renderRankBadge(player.pitching.stamina)}<span class="stat-val-num">${player.pitching.stamina}</span></div>
          <div class="pitch-diamond-wrap">${renderPitchDiamondSVG(player.pitching.pitches)}</div>
        `
        : `
          <div class="stat-line"><span>弾道</span><span style="color:#ec4899;font-size:16px;">↗</span><span class="stat-val-num">${player.batting.trajectory}</span></div>
          <div class="stat-line"><span>ミート</span>${renderRankBadge(player.batting.contact)}<span class="stat-val-num">${player.batting.contact}</span></div>
          <div class="stat-line"><span>パワー</span>${renderRankBadge(player.batting.power)}<span class="stat-val-num">${player.batting.power}</span></div>
          <div class="stat-line" style="background:#fefce8;"><span>巧打 (耐K)</span>${renderRankBadge(player.batting.takuda)}<span class="stat-val-num">${player.batting.takuda}</span></div>
          <div class="stat-line" style="background:#f0fdf4;"><span>選球 (選BB)</span>${renderRankBadge(player.batting.eye)}<span class="stat-val-num">${player.batting.eye}</span></div>
          <div class="stat-line"><span>走力</span>${renderRankBadge(player.batting.speed)}<span class="stat-val-num">${player.batting.speed}</span></div>
          <div class="stat-line"><span>肩力</span>${renderRankBadge(player.batting.arm)}<span class="stat-val-num">${player.batting.arm}</span></div>
          <div class="stat-line"><span>守備力</span>${renderRankBadge(player.batting.fielding)}<span class="stat-val-num">${player.batting.fielding}</span></div>
          <div class="stat-line"><span>捕球</span>${renderRankBadge(player.batting.catching)}<span class="stat-val-num">${player.batting.catching}</span></div>
        `;

      const gradeGrid = player.isPitcher
        ? `${renderTraitBox('対ピンチ', gt.pinch || 'D')}${renderTraitBox('対左打者', gt.vsLeft || 'D')}${renderTraitBox('打たれ強さ', gt.poise || 'D')}${renderTraitBox('ケガしにくさ', gt.injury || 'D')}${renderTraitBox('ノビ', gt.nobi || 'D')}${renderTraitBox('クイック', gt.quick || 'D')}${renderTraitBox('回復', gt.recovery || 'D')}`
        : `${renderTraitBox('チャンス', gt.chance || 'D')}${renderTraitBox('対左投手', gt.vsLeft || 'D')}${renderTraitBox('ケガしにくさ', gt.injury || 'D')}${renderTraitBox('盗塁', gt.steal || 'D')}${renderTraitBox('走塁', gt.baserun || 'D')}${renderTraitBox('送球', gt.throw || 'D')}${renderTraitBox('回復', gt.recovery || 'D')}`;

      const abilsHtml = (player.abilities || []).map((a) => {
        const cls = goldSet.has(a) ? 'gold' : redSet.has(a) ? 'red' : '';
        return `<div class="trait-cell ${cls}" style="justify-content:center;">${a}</div>`;
      }).join('');

      tabBody = `
        <div class="full-card-grid">
          <div>${leftStats}</div>
          <div>
            <div class="role-group-label" style="margin-top:0;">特殊能力・適正評級</div>
            <div class="traits-grid" style="margin-bottom:10px;">${gradeGrid}</div>
            <div class="traits-grid">${abilsHtml || '<div style="grid-column:1/-1;color:#64748b;padding:12px;text-align:center;">尚無額外特殊能力</div>'}</div>
          </div>
        </div>
      `;
    } else if (tab === 'pitcher') {
      const repScore = Math.round(D().calcPitchRepertoireScore(player.pitching.pitches, (player.abilities || []).includes('キレ○')));
      tabBody = `
        <div class="full-card-grid">
          <div>
            <div class="stat-line"><span>常態均速</span><span>⚡</span><span class="stat-val-num">${player.pitching.avgVelocity} km/h</span></div>
            <div class="stat-line"><span>危機最速上限</span><span>🔥</span><span class="stat-val-num">${player.pitching.maxVelocity} km/h</span></div>
            <div class="stat-line"><span>コントロール</span>${renderRankBadge(player.pitching.control)}<span class="stat-val-num">${player.pitching.control}</span></div>
            <div class="stat-line"><span>スタミナ</span>${renderRankBadge(player.pitching.stamina)}<span class="stat-val-num">${player.pitching.stamina}</span></div>
            <div class="stat-line"><span>プロスピ球種綜合</span>${renderRankBadge(repScore)}<span class="stat-val-num">${repScore}</span></div>
          </div>
          <div>
            <div class="role-group-label" style="margin-top:0;">變化球詳細（變化量・キレ銳度）</div>
            <table class="pawa-table" style="margin-bottom:10px;">
              <thead><tr><th>球種</th><th>方向</th><th>變化量</th><th>キレ銳度</th></tr></thead>
              <tbody>${(player.pitching.pitches || []).map((pt) => `<tr><td>${pt.name}</td><td>${pt.dir}</td><td>Lv.${pt.level}</td><td>${renderRankBadge(pt.sharpness || 60)} ${pt.sharpness || 60}</td></tr>`).join('') || '<tr><td colspan="4">無變化球</td></tr>'}</tbody>
            </table>
            <div class="role-group-label">本季 ＆ 通算投球 Sabermetrics</div>
            <table class="pawa-table">
              <thead><tr><th>區間</th><th>登板</th><th>投球回</th><th>防御率</th><th>FIP</th><th>WHIP</th><th>K/9</th><th>BB/9</th><th>勝-敗-S</th></tr></thead>
              <tbody>
                <tr><td>今季</td><td>${player.seasonStats.pg}</td><td>${pm.ipStr}</td><td>${pm.era.toFixed(2)}</td><td>${pm.fip.toFixed(2)}</td><td>${pm.whip.toFixed(2)}</td><td>${pm.k9.toFixed(2)}</td><td>${pm.bb9.toFixed(2)}</td><td>${player.seasonStats.w}-${player.seasonStats.l}-${player.seasonStats.sv}</td></tr>
                <tr><td>通算</td><td>${(player.careerStats?.pg || 0) + player.seasonStats.pg}</td><td>${cpm.ipStr}</td><td>${cpm.era.toFixed(2)}</td><td>${cpm.fip.toFixed(2)}</td><td>${cpm.whip.toFixed(2)}</td><td>${cpm.k9.toFixed(2)}</td><td>${cpm.bb9.toFixed(2)}</td><td>${(player.careerStats?.w || 0) + player.seasonStats.w}-${(player.careerStats?.l || 0) + player.seasonStats.l}-${(player.careerStats?.sv || 0) + player.seasonStats.sv}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else if (tab === 'batter') {
      tabBody = `
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px;">
          <div class="stat-line"><span>ミート</span>${renderRankBadge(player.batting.contact)}<span class="stat-val-num">${player.batting.contact}</span></div>
          <div class="stat-line"><span>パワー</span>${renderRankBadge(player.batting.power)}<span class="stat-val-num">${player.batting.power}</span></div>
          <div class="stat-line" style="background:#fefce8;"><span>巧打</span>${renderRankBadge(player.batting.takuda)}<span class="stat-val-num">${player.batting.takuda}</span></div>
          <div class="stat-line" style="background:#f0fdf4;"><span>選球</span>${renderRankBadge(player.batting.eye)}<span class="stat-val-num">${player.batting.eye}</span></div>
        </div>
        <div class="role-group-label">本季 ＆ 通算打擊 Sabermetrics</div>
        <table class="pawa-table">
          <thead><tr><th>區間</th><th>試合</th><th>打席</th><th>打率</th><th>OPS</th><th>wOBA</th><th>RC27</th><th>ISO</th><th>BB%</th><th>K%</th><th>本/点/盗</th></tr></thead>
          <tbody>
            <tr><td>今季</td><td>${player.seasonStats.g}</td><td>${player.seasonStats.pa}</td><td>${fmtAvg(bm.avg)}</td><td>${bm.ops.toFixed(3)}</td><td>${bm.woba.toFixed(3)}</td><td>${bm.rc27.toFixed(2)}</td><td>${fmtAvg(bm.iso)}</td><td>${bm.bbPct.toFixed(1)}%</td><td>${bm.kPct.toFixed(1)}%</td><td>${player.seasonStats.hr}/${player.seasonStats.rbi}/${player.seasonStats.sb}</td></tr>
            <tr><td>通算</td><td>${(player.careerStats?.g || 0) + player.seasonStats.g}</td><td>${(player.careerStats?.pa || 0) + player.seasonStats.pa}</td><td>${fmtAvg(cbm.avg)}</td><td>${cbm.ops.toFixed(3)}</td><td>${cbm.woba.toFixed(3)}</td><td>${cbm.rc27.toFixed(2)}</td><td>${fmtAvg(cbm.iso)}</td><td>${cbm.bbPct.toFixed(1)}%</td><td>${cbm.kPct.toFixed(1)}%</td><td>${(player.careerStats?.hr || 0) + player.seasonStats.hr}/${(player.careerStats?.rbi || 0) + player.seasonStats.rbi}/${(player.careerStats?.sb || 0) + player.seasonStats.sb}</td></tr>
          </tbody>
        </table>
      `;
    } else if (tab === 'defense') {
      // 9 守位個別適性等級格 + 野手/投手起用設定
      const allPos = [
        { k: 'P', label: '投手' }, { k: 'C', label: '捕手' }, { k: '1B', label: '一塁' },
        { k: '2B', label: '二塁' }, { k: '3B', label: '三塁' }, { k: 'SS', label: '遊撃' },
        { k: 'LF', label: '左翼' }, { k: 'CF', label: '中堅' }, { k: 'RF', label: '右翼' }
      ];
      const subs = new Set(player.subPositions || [player.mainPos]);
      const baseFld = player.batting.fielding || 50;
      const posGrid = allPos.map((pos) => {
        const isMain = player.mainPos === pos.k;
        const isSub = subs.has(pos.k);
        const val = isMain ? baseFld : isSub ? Math.max(30, baseFld - 10) : 0;
        return `
          <div class="pos-apt-cell ${isMain ? 'main' : ''}">
            <span><span class="pos-tag ${posGroupClass(pos.k)}">${D().POS_LABEL_JA[pos.k]}</span> ${pos.label}</span>
            <span>${val > 0 ? renderRankBadge(val) : '<span style="color:#cbd5e1;">-</span>'}</span>
          </div>
        `;
      }).join('');

      const batterUsageOpts = ['スタメン固定', '調子次第', '対左先発', '代打の切り札', '代走要員', '守備固め'];
      tabBody = `
        <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:12px;">
          <div class="pawa-box">
            <div class="pawa-box-head"><span>各守備位置適性（主守位＋サブポジ）</span></div>
            <div class="pawa-box-body">
              <div class="pos-apt-grid">${posGrid}</div>
              <div class="mini-stat-row"><span>走力 / 肩力</span><span>${renderRankBadge(player.batting.speed)} ${player.batting.speed} / ${renderRankBadge(player.batting.arm)} ${player.batting.arm}</span></div>
              <div class="mini-stat-row"><span>守備力 / 捕球</span><span>${renderRankBadge(player.batting.fielding)} ${player.batting.fielding} / ${renderRankBadge(player.batting.catching)} ${player.batting.catching}</span></div>
            </div>
          </div>
          <div class="pawa-box">
            <div class="pawa-box-head"><span>起用方針・コンディション管理</span></div>
            <div class="pawa-box-body">
              <div class="mini-stat-row"><span>登錄狀態</span><span>${player.isFirstTeam ? '1軍登錄中' : '2軍調整中'} ${player.locked ? '🔒 ロック中' : ''}</span></div>
              ${player.isPitcher ? `
                <div class="mini-stat-row"><span>投手起用法</span><span>${player.pitching.usage}</span></div>
              ` : `
                <label class="mini-stat-row"><span>野手起用方針</span>
                  <select class="usage-select" data-action="ui-set-batter-usage" data-pid="${player.id}">
                    ${batterUsageOpts.map((u) => `<option value="${u}" ${(player.batterUsage || '調子次第') === u ? 'selected' : ''}>${u}</option>`).join('')}
                  </select>
                </label>
              `}
              <div class="mini-stat-row"><span>累積疲勞 / 休養</span><span>${player.fatigue || 0}%（休養 ${player.daysRest || 0} 日）</span></div>
              <div class="mini-stat-row"><span>本季失策數</span><span>${player.seasonStats.errors || 0} 次</span></div>
              <div class="mini-stat-row"><span>目前練習設定</span><span>${(D().TRAINING_MENUS.find((m) => m.id === player.practiceMenu) || { label: 'おまかせ' }).label}</span></div>
            </div>
          </div>
        </div>
      `;
    } else if (tab === 'profile') {
      tabBody = `
        <div class="pawa-box">
          <div class="pawa-box-head"><span>選手プロフィール</span></div>
          <div class="pawa-box-body" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div class="mini-stat-row"><span>選手名</span><span>${player.name}</span></div>
            <div class="mini-stat-row"><span>背番號</span><span>#${player.number}</span></div>
            <div class="mini-stat-row"><span>所屬球団</span><span>${team ? team.name : '自由／候補'}</span></div>
            <div class="mini-stat-row"><span>年齡 / 職棒年資</span><span>${player.age}歳 / ${player.yearsPro || 1}年目</span></div>
            <div class="mini-stat-row"><span>投打習慣</span><span>${player.batsThrows}</span></div>
            <div class="mini-stat-row"><span>投打姿勢 (フォーム)</span><span>${player.form}</span></div>
            <div class="mini-stat-row"><span>推估年俸</span><span>${player.salary.toLocaleString()} P</span></div>
            <div class="mini-stat-row"><span>綜合評價星數</span><span>★ ${player.stars}</span></div>
          </div>
        </div>
      `;
    } else if (tab === 'growth') {
      const gTypes = ['早熟', '普通', '晩成', '超晩成'];
      const gType = gTypes[hashNum(player.id) % 4];
      const peakAge = { '早熟': 26, '普通': 29, '晩成': 32, '超晩成': 34 }[gType];
      const stage = player.age < peakAge - 2 ? '急速成長期 ⏫' : player.age <= peakAge + 1 ? '全盛巔峰期 ★' : '經驗維持／衰退期 ↘';
      const room = Math.max(0, (peakAge - player.age) * 3);

      const potItems = player.isPitcher
        ? [
            { label: 'コントロール', cur: player.pitching.control, max: D().clamp(player.pitching.control + room + 4, player.pitching.control, 98) },
            { label: 'スタミナ',     cur: player.pitching.stamina, max: D().clamp(player.pitching.stamina + room + 3, player.pitching.stamina, 98) },
            { label: '均速(換算)',   cur: D().clamp((player.pitching.avgVelocity - 125) * 3, 20, 95), max: D().clamp((player.pitching.avgVelocity - 125) * 3 + Math.round(room * 0.6), 25, 98) }
          ]
        : [
            { label: 'ミート', cur: player.batting.contact,  max: D().clamp(player.batting.contact + room + 3, player.batting.contact, 95) },
            { label: 'パワー', cur: player.batting.power,    max: D().clamp(player.batting.power + room + 4, player.batting.power, 98) },
            { label: '巧打',   cur: player.batting.takuda,   max: D().clamp(player.batting.takuda + room + 5, player.batting.takuda, 98) },
            { label: '選球',   cur: player.batting.eye,      max: D().clamp(player.batting.eye + room + 5, player.batting.eye, 98) },
            { label: '走力',   cur: player.batting.speed,    max: D().clamp(player.batting.speed + Math.round(room * 0.6), player.batting.speed, 98) },
            { label: '守備力', cur: player.batting.fielding, max: D().clamp(player.batting.fielding + room + 3, player.batting.fielding, 98) }
          ];

      const ageTicks = [20, 23, 26, 29, 32, 35, 38];
      const bars = ageTicks.map((a) => {
        const dist = Math.abs(a - peakAge);
        const h = D().clamp(96 - dist * (a > peakAge ? 7 : 5), 28, 96);
        const isCur = Math.abs(player.age - a) <= 1;
        return `<div style="flex:1;text-align:center;"><div style="height:${h}px;background:${isCur ? '#f97316' : '#3b82f6'};border-radius:4px 4px 0 0;margin:0 4px;"></div><div style="font-size:11px;font-weight:900;">${a}歳</div></div>`;
      }).join('');

      tabBody = `
        <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:10px;">
          <div class="pawa-box">
            <div class="pawa-box-head"><span>潜在能力データ（現況 vs. 預估上限）</span><span>成長型：${gType}</span></div>
            <div class="pawa-box-body">
              ${potItems.map((it) => `
                <div style="margin-bottom:8px;">
                  <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:900;margin-bottom:3px;">
                    <span>${it.label}</span>
                    <span>現 ${it.cur} ${renderRankBadge(it.cur)} → 上限 ${it.max} ${renderRankBadge(it.max)}</span>
                  </div>
                  <div class="pot-bar-track"><div class="pot-bar-max" style="width:${it.max}%;"></div><div class="pot-bar-cur" style="width:${it.cur}%;"></div></div>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="pawa-box">
            <div class="pawa-box-head"><span>生涯成長曲線（顛峰 ${peakAge}歳）</span><span>${stage}</span></div>
            <div class="pawa-box-body">
              <div style="display:flex;align-items:flex-end;height:126px;padding:10px 8px 0;background:#eff6ff;border-radius:8px;margin-bottom:8px;">${bars}</div>
              <div class="mini-stat-row"><span>目前星數 / 預估巔峰</span><span>★${player.stars} → ★${D().clamp(player.stars + room * 5, player.stars, 950)}</span></div>
              <div class="mini-stat-row"><span>巧打・選球抗衰老</span><span>高（32歳後維持紀律）</span></div>
            </div>
          </div>
        </div>
      `;
    } else if (tab === 'traits') {
      const descMap = {
        'アーチスト': '擊出高彈道全壘打的頂級重砲金特。',
        '安打製造機': '顯著提升擊球形成安打的機率（BABIP 大幅加成）。',
        'パワーヒッター': '提升全壘打機率與長打輸出。',
        'アベレージヒッター': '強化安打效率，穩定拉高打率。',
        '選球眼': '額外提升四壞球保送率（BB%）。',
        '三振': '較易被變化球引誘揮空，三振率上升。',
        'キレ○': '提升變化球銳度，全面加強プロスピ球種壓制力。',
        '奪三振': '兩好球決勝球三振率顯著提升。',
        '怪物球威': '直球與變化球壓制力全方位強化。',
        '四球': '控球容易跑掉，保送率上升。',
        '一発': '失投偏高時較容易挨全壘打。'
      };
      tabBody = `
        <div class="pawa-box">
          <div class="pawa-box-head"><span>選手特性・特殊能力詳細效果</span></div>
          <div class="pawa-box-body">
            ${(player.abilities || []).length ? player.abilities.map((a) => `<div class="mini-stat-row"><strong>${a}</strong><span style="color:#334155;">${descMap[a] || '於比賽模擬關鍵打席中發揮特殊效果。'}</span></div>`).join('') : '<div style="color:#64748b;padding:12px;">目前尚無特殊能力。</div>'}
          </div>
        </div>
      `;
    }

    const tabs = [
      { id: 'ability', label: '選手能力' }, { id: 'pitcher', label: '投手能力' },
      { id: 'batter',  label: '野手能力' }, { id: 'defense', label: '守備・起用' },
      { id: 'profile', label: 'プロフィール' }, { id: 'growth', label: '成長表' }, { id: 'traits', label: '選手特性' }
    ];

    return `
      <div class="pawa-modal-backdrop" data-action="close-modal-bg">
        <div class="pawa-modal" style="max-width:980px;">
          <div class="modal-tabs">
            ${tabs.map((t) => `<button class="modal-tab ${tab === t.id ? 'active' : ''}" data-action="modal-tab" data-tab="${t.id}">${t.label}</button>`).join('')}
            <button class="modal-tab" style="margin-left:auto;background:#dc2626;color:#fff;" data-action="close-modal">✕ 戻る</button>
          </div>
          <div class="modal-content" style="display:grid;grid-template-columns:138px 1fr;gap:12px;align-items:start;">
            <div class="pawa-box">
              <div class="pawa-box-head" style="justify-content:center;font-size:12px;">MENU</div>
              <div class="pawa-box-body" style="display:flex;flex-direction:column;gap:6px;">
                <button class="pawa-ctrl-btn ${inAlbum ? 'primary' : ''}" style="justify-content:center;font-size:12px;" data-action="toggle-album" data-pid="${player.id}">${inAlbum ? '★ 名鑑済' : '📖 選手名鑑'}</button>
                <button class="pawa-ctrl-btn ${tab === 'growth' ? 'primary' : ''}" style="justify-content:center;font-size:12px;" data-action="modal-tab" data-tab="growth">📈 潜在能力データ</button>
                <button class="pawa-ctrl-btn" style="justify-content:center;font-size:12px;" data-action="close-modal">↩ 關閉</button>
              </div>
            </div>
            <div>${headerCard}${tabBody}</div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== 4. 早送り設定 MENU Modal ====================
  function renderFastForwardModal(state) {
    if (!state.showFFModal) return '';
    const team = state.teams[state.userTeamId];
    const starters = team.roster.filter((p) => p.isPitcher && (p.roleSlot === 'SP' || p.roleSlot === 'SP_RP'));
    const left = D().FAST_FORWARD_TARGETS.filter((t) => t.col === 'left');
    const right = D().FAST_FORWARD_TARGETS.filter((t) => t.col === 'right');

    return `
      <div class="pawa-modal-backdrop" data-action="close-modal-bg">
        <div class="pawa-modal" style="max-width:680px;">
          <div class="workspace-bar">
            <span>⚙ 早送り設定 MENU</span>
            <button class="pawa-ctrl-btn" data-action="close-modal">✕ 戻る</button>
          </div>
          <div class="modal-content">
            <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px;flex-wrap:wrap;background:#eff6ff;padding:8px;border-radius:8px;">
              <label style="font-size:12px;font-weight:900;">指定日期：<input type="date" id="ff-date-input" value="${state.currentDateStr}" style="padding:3px 6px;border-radius:4px;border:1px solid #94a3b8;"></label>
              <label style="font-size:12px;font-weight:900;">指定先発投手：
                <select id="ff-starter-select" class="usage-select" style="max-width:160px;">${starters.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}</select>
              </label>
            </div>
            <div class="ff-menu-grid">
              <div style="display:flex;flex-direction:column;gap:6px;">${left.map((t) => `<button class="ff-opt-btn" data-action="exec-ff-target" data-target="${t.id}" data-label="${t.label}" title="${t.desc}">${t.label}</button>`).join('')}</div>
              <div style="display:flex;flex-direction:column;gap:6px;">${right.map((t) => `<button class="ff-opt-btn" data-action="exec-ff-target" data-target="${t.id}" data-label="${t.label}" title="${t.desc}">${t.label}</button>`).join('')}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== 5. 總渲染入口 ====================
  function renderApp(state) {
    const userTeam = state.teams[state.userTeamId];
    return `
      <header class="pawa-topbar">
        <div class="topbar-left">
          <div class="team-emblem-badge" style="background:${userTeam.color};">${userTeam.code}</div>
          <div class="topbar-title-wrap">
            <span class="topbar-sub">ペナント ${state.year} — ${userTeam.name}</span>
            <span class="topbar-title">日程表・球団采配ダッシュボード</span>
          </div>
        </div>
        <div class="topbar-right">
          <select class="pawa-ctrl-btn" data-action="switch-team" title="切換操作球団">
            ${Object.values(state.teams).map((t) => `<option value="${t.id}" ${t.id === state.userTeamId ? 'selected' : ''}>${t.shortName} (${t.league})</option>`).join('')}
          </select>
          <button class="pawa-ctrl-btn" data-action="save-game">💾 存檔</button>
          <button class="pawa-ctrl-btn" data-action="export-save">📤 匯出</button>
          <label class="pawa-ctrl-btn" style="cursor:pointer;">📥 匯入<input type="file" accept=".json" data-action="import-save-file" style="display:none;"></label>
          <button class="pawa-ctrl-btn" data-action="reset-game">🔄 新賽季</button>
        </div>
      </header>
      <main class="pawa-main">${renderHomeView(state)}</main>
      ${renderPlayerModal(state)}
      ${renderContractActionModal(state)}
      ${renderFastForwardModal(state)}
    `;
  }

  // ==================== 6. 內建擴充介面事件代理（免改 app.js） ====================
  function rerender(state) {
    const root = document.getElementById('app') || document.body;
    root.innerHTML = renderApp(state);
  }

  let _extraBound = false;
  function bindUIExtraEvents() {
    if (_extraBound) return;
    _extraBound = true;

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || !global.PawaApp) return;
      const state = global.PawaApp.getState();
      if (!state) return;
      const act = el.dataset.action;

      if (act === 'ui-team-tab') { state.uiTeamTab = el.dataset.tab; rerender(state); return; }
      if (act === 'ui-draft-tab') { state.uiDraftTab = el.dataset.tab; rerender(state); return; }
      if (act === 'ui-select-draft') { state.uiSelectedDraftId = el.dataset.did; rerender(state); return; }
      if (act === 'ui-select-fa') { state.uiSelectedFaId = el.dataset.fid; rerender(state); return; }
      if (act === 'ui-trade-pos-filter') { state.uiTradePosFilter = el.dataset.val; rerender(state); return; }

      if (act === 'ui-open-team-table') {
        state.recordsUI.subView = 'team_stats';
        state.uiRecTableKind = el.dataset.tkind;
        rerender(state);
        return;
      }
      if (act === 'ui-open-rank-kind') {
        state.recordsUI.subView = 'ranking';
        state.recordsUI.kind = el.dataset.kind;
        state.recordsUI.sortKey = el.dataset.kind === 'pitcher' ? 'era' : 'avg';
        rerender(state);
        return;
      }
      if (act === 'ui-allstar-vote') {
        if (!state.uiAllStarVotes) state.uiAllStarVotes = {};
        const pid = el.dataset.pid;
        state.uiAllStarVotes[pid] = (state.uiAllStarVotes[pid] || 0) + 1;
        rerender(state);
        return;
      }

      if (act === 'ui-open-contract-menu') {
        e.stopPropagation();
        state.uiContractModalPid = el.dataset.pid;
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        state.uiContractPreviewRole = p && p.isPitcher ? '投手コーチ' : '打撃コーチ';
        rerender(state);
        return;
      }
      if (act === 'ui-preview-convert') { state.uiContractPreviewRole = el.dataset.role; rerender(state); return; }
      if (act === 'ui-close-contract-modal') { state.uiContractModalPid = null; rerender(state); return; }
      if (act === 'ui-close-contract-modal-bg') {
        if (e.target === el) { state.uiContractModalPid = null; rerender(state); }
        return;
      }
      if (act === 'ui-retire-player') {
        const team = state.teams[state.userTeamId];
        const idx = team.roster.findIndex((x) => x.id === el.dataset.pid);
        if (idx >= 0) {
          const [p] = team.roster.splice(idx, 1);
          const cs = p.careerStats || {};
          if (p.stars >= 480 || cs.h >= 1200 || cs.w >= 100) {
            state.history.hallOfFame.unshift({ id: p.id, name: p.name, team: team.shortName, isPitcher: p.isPitcher, retiredYear: state.year, age: p.age, careerStats: { ...cs } });
          }
          state.newsLog.unshift(`[${state.currentDateStr}] 引退発表：${p.name} 正式結束現役生涯。`);
          state.uiContractModalPid = null;
          global.PawaSim.ensureTeamLineups(team);
          rerender(state);
        }
        return;
      }
      if (act === 'ui-create-original') {
        const team = state.teams[state.userTeamId];
        if (team.roster.length >= 70) { alert('支配下已達 70 人上限！'); return; }
        const name = (document.getElementById('orig-name')?.value || '').trim() || 'オリジナル選手';
        const isP = document.getElementById('orig-type')?.value === 'pitcher';
        const pos = isP ? 'P' : (document.getElementById('orig-pos')?.value || 'SS');
        const age = D().clamp(Number(document.getElementById('orig-age')?.value) || 20, 18, 42);
        const tier = document.getElementById('orig-tier')?.value || 'star';
        const num = D().clamp(Number(document.getElementById('orig-num')?.value) || 99, 0, 999);
        const np = D().createPlayer({ name, teamId: team.id, isPitcher: isP, mainPos: pos, tier, age, number: num, isFirstTeam: true });
        team.roster.unshift(np);
        global.PawaSim.ensureTeamLineups(team);
        state.newsLog.unshift(`[${state.currentDateStr}] ✨ オリジナル選手「${name}」正式加盟 ${team.shortName}！`);
        state.uiTeamTab = 'players';
        rerender(state);
        return;
      }
    });

    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || !global.PawaApp) return;
      const state = global.PawaApp.getState();
      if (!state) return;
      const act = el.dataset.action;

      if (act === 'ui-rec-team') { state.uiRecTeamId = el.value; rerender(state); return; }
      if (act === 'ui-set-batter-usage') {
        const { player } = findPlayerAnywhere(state, el.dataset.pid);
        if (player) player.batterUsage = el.value;
        rerender(state);
        return;
      }
    });
  }

  bindUIExtraEvents();

  global.PawaUI = {
    renderApp,
    calcBatterMetrics,
    calcPitcherMetrics
  };
})(window);
