/**
 * js/ui-views.js
 * 全遊戲視圖渲染器（純 HTML 生成 + data-action 委派）
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  function D() { return PawaSim.Data; }
  function S() { return PawaSim.SimEngine; }
  function C() { return PawaSim.ClubOps; }
  function SD() { return PawaSim.ScoutingDraft; }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtYen(manYen) {
    const v = Math.round(manYen || 0);
    if (Math.abs(v) >= 10000) {
      return `${(v / 10000).toFixed(2)}億円`;
    }
    return `${v.toLocaleString()}万円`;
  }

  function phaseLabel(phase) {
    const map = {
      spring_camp: '春季キャンプ',
      regular: '公式戦',
      postseason: 'ポストシーズン (CS/日本S)',
      draft: 'ドラフト会議',
      contract: '契約更改・ポスティング',
      international: '国際大会',
      offseason: 'オフシーズン'
    };
    return map[phase] || phase;
  }

  function conditionIcon(c) {
    if (c >= 2) return '<span style="color:#f43f5e">▲絶好調</span>';
    if (c === 1) return '<span style="color:#fb923c">↗好調</span>';
    if (c === -1) return '<span style="color:#60a5fa">↘不調</span>';
    if (c <= -2) return '<span style="color:#a855f7">▼絶不調</span>';
    return '<span style="color:#e2e8f0">→普通</span>';
  }

  function renderRankBox(val) {
    const r = D().scoreToRank(val);
    return `<span class="rank-box rank-${r}">${r}</span>`;
  }

  function renderNameplate(player) {
    const segs = D().getNameplateSegments(player);
    const bgHtml = segs.map((s) => `<span class="nameplate-seg" style="background:${s.color}"></span>`).join('');
    const posStr = segs.map((s) => s.label).join('');
    return `
      <span class="nameplate" data-action="open-player" data-player-id="${esc(player.id)}" data-team-id="${esc(player.teamId || '')}" title="點擊開啟能力卡與成長表">
        <span class="nameplate-bg">${bgHtml}</span>
        <span class="nameplate-content">
          <span>${esc(player.name)}</span>
          <span class="nameplate-pos-tag">${esc(posStr)}</span>
        </span>
      </span>`;
  }

  function renderAbilityChips(player) {
    const pool = player.isPitcher ? D().SPECIAL_ABILITIES.pitcher : D().SPECIAL_ABILITIES.batter;
    if (!player.abilities || player.abilities.length === 0) return '<span style="color:var(--text-sub)">無</span>';
    return player.abilities.map((a) => {
      const cls = pool.gold.includes(a) ? 'abil-gold' : pool.red.includes(a) ? 'abil-red' : 'abil-blue';
      return `<span class="abil-chip ${cls}">${esc(a)}</span>`;
    }).join('');
  }

  function getActiveTeamId(state) {
    return state.mode === '2P' && state.activePerspective === '2P' ? state.p2TeamId : state.p1TeamId;
  }

  // =========================================================
  // 1. 開局設定畫面（1P / 2P 同盟、CPU 五段強度、載入或加入房間）
  // =========================================================
  function renderSetupScreen(uiState) {
    const slots = PawaSim.StorageSync.SaveManager.listSlots();
    const clTeams = D().TEAMS_CONFIG.filter((t) => t.league === 'CL');
    const plTeams = D().TEAMS_CONFIG.filter((t) => t.league === 'PL');

    const p1Id = uiState.setup.p1TeamId || 'H';
    const p1Cfg = D().TEAMS_CONFIG.find((t) => t.id === p1Id) || plTeams[0];
    const sameLeagueForP2 = D().TEAMS_CONFIG.filter((t) => t.league === p1Cfg.league && t.id !== p1Cfg.id);
    const p2Id = sameLeagueForP2.some((t) => t.id === uiState.setup.p2TeamId) ? uiState.setup.p2TeamId : sameLeagueForP2[0].id;

    return `
      <div class="setup-hero">
        <div class="pawa-panel gold-border">
          <h2 class="panel-title">⚾ パワプロ風 NPB ペナント模擬器（新球季開局）</h2>
          <p style="font-size:0.84rem;color:var(--text-sub);margin-top:0;">
            全 12 球團平等初始資金（18 億円）起跑・動態浮動潛力與王牌低潮・國內球探 4 維度選秀・2P 獨立不撞人外國人・WBC 20隊／12強 16隊／APBC 4隊國際賽。
          </p>
          <div style="margin-bottom:10px;display:flex;justify-content:flex-end;align-items:center;gap:6px;">
            <span style="font-size:0.8rem;color:#fde68a;">🌐 語言 / 言語：</span>
            <select data-change="setup-field" data-field="lang">
              <option value="zh" ${uiState.setup.lang !== 'ja' ? 'selected' : ''}>繁體中文（保留日職原版術語）</option>
              <option value="ja" ${uiState.setup.lang === 'ja' ? 'selected' : ''}>日本語</option>
            </select>
          </div>

          <div class="grid-2">
            <div>
              <label style="display:block;font-size:0.8rem;color:#fde68a;margin-bottom:4px;">遊玩模式</label>
              <select id="setup-mode" data-change="setup-field" data-field="mode" style="width:100%;">
                <option value="1P" ${uiState.setup.mode === '1P' ? 'selected' : ''}>1P 單人監督模式</option>
                <option value="2P" ${uiState.setup.mode === '2P' ? 'selected' : ''}>2P 雙人同盟對決（支援跨手機房間代碼）</option>
              </select>
            </div>
            <div>
              <label style="display:block;font-size:0.8rem;color:#fde68a;margin-bottom:4px;">CPU 強度（5段調整）</label>
              <select id="setup-cpu" data-change="setup-field" data-field="cpuDifficulty" style="width:100%;">
                ${Object.values(D().CPU_DIFFICULTIES).map((d) =>
                  `<option value="${d.id}" ${uiState.setup.cpuDifficulty === d.id ? 'selected' : ''}>${esc(d.label)}</option>`
                ).join('')}
              </select>
            </div>
          </div>

          <div class="grid-2" style="margin-top:10px;">
            <div>
              <label style="display:block;font-size:0.8rem;color:#fde68a;margin-bottom:4px;">1P 監督球團</label>
              <select data-change="setup-field" data-field="p1TeamId" style="width:100%;">
                <optgroup label="セ・リーグ">
                  ${clTeams.map((t) => `<option value="${t.id}" ${p1Id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                </optgroup>
                <optgroup label="パ・リーグ">
                  ${plTeams.map((t) => `<option value="${t.id}" ${p1Id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                </optgroup>
              </select>
            </div>
            ${uiState.setup.mode === '2P' ? `
              <div>
                <label style="display:block;font-size:0.8rem;color:#fde68a;margin-bottom:4px;">2P 監督球團（自動限定同聯盟）</label>
                <select data-change="setup-field" data-field="p2TeamId" style="width:100%;">
                  ${sameLeagueForP2.map((t) => `<option value="${t.id}" ${p2Id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                </select>
              </div>` : `
              <div style="display:flex;align-items:flex-end;">
                <span style="font-size:0.8rem;color:var(--text-sub);">※ 隨時可於遊戲內檢視全 12 球團數據與名鑑</span>
              </div>`}
          </div>

          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-gold" data-action="start-new-game">🚀 開始 2026 年球季</button>
          </div>
        </div>

        <div class="pawa-panel">
          <h3 class="panel-title">📱 2P 加入對手手機房間（輸入代碼）</h3>
          <div class="filter-bar">
            <input type="text" id="setup-join-code" placeholder="輸入代碼，例如 PAWA-4829" style="flex:1;min-width:180px;" />
            <button class="btn btn-green" data-action="join-room-from-setup">連線加入 2P 房間</button>
          </div>
        </div>

        <div class="pawa-panel">
          <h3 class="panel-title">💾 讀取既有存檔</h3>
          <div class="grid-2">
            ${slots.map((s) => s.empty ? `
              <div class="select-card" style="opacity:0.5;cursor:default;">
                <strong>${s.slotId === 'auto' ? '自動存檔' : s.slotId.toUpperCase()}</strong>：空槽位
              </div>` : `
              <div class="select-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>${esc(s.label)} (${esc(s.mode)})</strong>
                  <button class="btn btn-sm btn-green" data-action="load-slot" data-slot-id="${esc(s.slotId)}">讀取</button>
                </div>
                <div style="font-size:0.78rem;color:var(--text-sub);margin-top:4px;">
                  ${esc(s.currentDate)} ・ ${esc(s.p1Name)}${s.p2Name ? ' vs ' + esc(s.p2Name) : ''} ・ ${esc(s.savedAt)}
                </div>
              </div>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================
  // 2. 頂部狀態列與底部導覽列
  // =========================================================
  function renderHeader(state, uiState, mpSync) {
    if (!state) {
      return `<div class="header-brand"><strong>⚾ パワプロ風 NPB ペナント模擬器</strong></div>`;
    }
    const activeTeam = state.teams[getActiveTeamId(state)];
    const fundsLow = activeTeam.funds < 30000;
    const isFF = uiState.isFastForwarding;

    return `
      <div class="header-brand">
        <span class="team-pill" style="background:${activeTeam.color};color:${activeTeam.subColor};">
          ${state.mode === '2P' ? `[${state.activePerspective}] ` : ''}${esc(activeTeam.shortName)}
        </span>
        ${state.mode === '2P' && !mpSync.connected ? `
          <button class="btn btn-sm btn-dark" data-action="switch-perspective" title="單機雙人切換視角">
            切換至 ${state.activePerspective === '1P' ? '2P' : '1P'}
          </button>` : ''}
      </div>

      <div class="header-meta">
        <span class="meta-chip">📅 ${esc(state.currentDate)}</span>
        <span class="meta-chip">${esc(phaseLabel(state.phase))}</span>
        <span class="meta-chip ${fundsLow ? 'funds-low' : ''}">💰 ${fmtYen(activeTeam.funds)}</span>
        <span class="meta-chip">🏆 聲譽 ${activeTeam.reputation}</span>
        ${mpSync.connected ? `<span class="meta-chip" style="border-color:#22c55e;color:#86efac;">🔗 ${esc(mpSync.roomCode)} (${mpSync.role})</span>` : ''}
      </div>

      <div class="header-controls">
      <button class="btn btn-sm btn-dark" data-action="toggle-lang" title="切換介面語言">
          🌐 ${state.lang === 'ja' ? '日本語' : '繁中'}
        </button>
        ${isFF ? `
          <button class="btn btn-red" data-action="stop-ff">⏹ 即刻停止早送り</button>
        ` : (state.phase === 'spring_camp' || state.phase === 'regular') ? `
          <button class="btn btn-sm btn-green" data-action="step-day">▶ 進1日</button>
          <button class="btn btn-sm btn-gold" data-action="start-ff" data-days="7">⏩ 早送り7日</button>
          <button class="btn btn-sm btn-gold" data-action="start-ff" data-days="30">⏩ 早送り30日</button>
          <button class="btn btn-sm btn-dark" data-action="start-ff" data-days="999">⏭ 跑到季末</button>
        ` : `
          <button class="btn btn-sm btn-gold" data-action="goto-tab" data-tab="${state.phase === 'draft' ? 'scout' : state.phase === 'international' ? 'intl' : 'offseason'}">
            前往當前階段 →
          </button>
        `}
      </div>
    `;
  }

  function renderNav(state, uiState) {
    if (!state) return '';
    const isJa = state.lang === 'ja';
    const tabs = [
      { id: 'home',      ico: '🏟️', label: isJa ? 'ホーム・順位' : '首頁・順位' },
      { id: 'roster',    ico: '👥', label: isJa ? '12球団・選手' : '12隊・陣容' },
      { id: 'training',  ico: '🏋️', label: isJa ? '練習・キャンプ' : '練習・集訓' },
      { id: 'club',      ico: '💰', label: isJa ? '経営・評価' : '財務・評分' },
      { id: 'scout',     ico: '🔍', label: isJa ? 'スカウト・指名' : '球探・選秀' },
      { id: 'foreign',   ico: '✈️', label: isJa ? '新外国人' : '新外国人' },
      { id: 'records',   ico: '🏆', label: isJa ? '記録室' : '紀錄室' },
      { id: 'offseason', ico: '📝', label: isJa ? '契約更改' : '季後・談薪' },
      { id: 'intl',      ico: '🌍', label: isJa ? '国際大会' : '國際賽' },
      { id: 'system',    ico: '⚙️', label: isJa ? 'セーブ・通信' : '存檔・連線' }
    ];
    return tabs.map((t) => `
      <button class="nav-btn ${uiState.tab === t.id ? 'active' : ''}" data-action="goto-tab" data-tab="${t.id}">
        <span class="nav-ico">${t.ico}</span>
        <span>${t.label}</span>
      </button>
    `).join('');
  }
  // =========================================================
  // 3. 首頁（順位表、早送り自動煞車開關、近期賽果與日誌）
  // =========================================================
  function renderHomeTab(state, uiState) {
    const activeId = getActiveTeamId(state);
    const team = state.teams[activeId];
    const cl = S().getStandings(state, 'CL');
    const pl = S().getStandings(state, 'PL');

    function renderStandingTable(title, rows) {
      return `
        <div class="pawa-panel">
          <h3 class="panel-title">${title}</h3>
          <div class="table-wrap">
            <table class="pawa-table">
              <thead><tr><th>順位</th><th>球團</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th>得失</th></tr></thead>
              <tbody>
                ${rows.map((r) => {
                  const isMine = r.teamId === state.p1TeamId || (state.mode === '2P' && r.teamId === state.p2TeamId);
                  const badge = r.teamId === state.p1TeamId ? '[1P]' : (state.mode === '2P' && r.teamId === state.p2TeamId ? '[2P]' : '');
                  return `
                    <tr style="${isMine ? 'background:rgba(245,200,66,0.14);font-weight:800;' : ''}">
                      <td>${r.rank}</td>
                      <td>
                        <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${r.team.color};margin-right:4px;"></span>
                        ${esc(r.team.shortName)} ${badge}
                      </td>
                      <td>${r.w}</td><td>${r.l}</td><td>${r.d}</td>
                      <td>${r.pct.toFixed(3).replace(/^0/, '')}</td>
                      <td>${r.rank === 1 ? '-' : r.gb.toFixed(1)}</td>
                      <td>${r.diff >= 0 ? '+' + r.diff : r.diff}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    const intlInfo = D().getInternationalTournament(state.year);

    return `
      <div class="pawa-panel gold-border">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <strong style="color:#fde68a;font-size:1rem;">${esc(team.name)}</strong>
            <span style="margin-left:8px;font-size:0.82rem;color:var(--text-sub);">老闆目標：${esc(team.ownerGoal)}</span>
          </div>
          <div style="font-size:0.8rem;color:#93c5fd;">
            本年度國際賽排程：${intlInfo ? `<strong>${esc(intlInfo.name)}</strong>` : '無國際大賽年（專注ペナント）'}
          </div>
        </div>

        <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:0.8rem;">
          <strong style="color:#fde68a;">🛑 早送り自動煞車條件：</strong>
          ${[
            ['injury', '主力受傷'],
            ['awakening', '覚醒・限界突破'],
            ['keyDates', '重要日程 (開幕/7.31/球探完成)'],
            ['p1VsP2', '1P vs 2P 直接對決'],
            ['aceSlump', '王牌低潮警報']
          ].map(([k, lbl]) => `
            <label style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
              <input type="checkbox" data-change="toggle-autostop" data-key="${k}" ${state.autoStop[k] ? 'checked' : ''} />
              ${lbl}
            </label>
          `).join('')}
        </div>
      </div>

      <div class="grid-2">
        ${renderStandingTable('セ・リーグ 順位表', cl)}
        ${renderStandingTable('パ・リーグ 順位表', pl)}
      </div>

      <div class="pawa-panel">
        <h3 class="panel-title">📰 球界即時速報・球團事件日誌</h3>
        <div class="log-list">
          ${state.logs.slice(0, 40).map((l) => `
            <div class="log-row log-${esc(l.type)}">
              <span style="color:#94a3b8;margin-right:6px;">[${esc(l.date)}]</span>${esc(l.text)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================
  // 4. 12 球團陣容、銘牌、自由契約市場與交易提案
  // =========================================================
  function renderRosterTab(state, uiState) {
    const activeId = getActiveTeamId(state);
    const scope = uiState.rosterScope || activeId;
    const statusFilter = uiState.rosterStatus || 'ALL';
    const posFilter = uiState.rosterPos || 'ALL';

    let players = [];
    if (scope === 'ALL12') {
      Object.values(state.teams).forEach((t) => t.roster.forEach((p) => players.push({ p, team: t })));
    } else if (scope === 'CL' || scope === 'PL') {
      Object.values(state.teams).filter((t) => t.league === scope).forEach((t) => t.roster.forEach((p) => players.push({ p, team: t })));
    } else {
      const t = state.teams[scope] || state.teams[activeId];
      t.roster.forEach((p) => players.push({ p, team: t }));
    }

    if (statusFilter !== 'ALL') players = players.filter(({ p }) => p.rosterStatus === statusFilter);
    if (posFilter === 'P') players = players.filter(({ p }) => p.isPitcher);
    else if (posFilter === 'B') players = players.filter(({ p }) => !p.isPitcher);

    players.sort((a, b) => b.p.stars - a.p.stars);
    const viewingOwn = scope === activeId;
    const myTeam = state.teams[activeId];
    const tradeTargetId = uiState.tradeTargetTeamId || D().TEAMS_CONFIG.find((t) => t.id !== activeId).id;
    const tradeTargetTeam = state.teams[tradeTargetId];
    // ---------------------------------------------------------
    // 監督 Order 采配面板（1~9棒打順・守備位置・6人先發輪值・牛棚定位）
    // ---------------------------------------------------------
    let orderPanelHtml = '';
    if (viewingOwn) {
      const active1Gun = myTeam.roster.filter((p) => p.rosterStatus === '1gun' && p.injuryDays === 0);
      const batters1Gun = active1Gun.filter((p) => !p.isPitcher).sort((a, b) => b.stars - a.stars);
      const pitchers1Gun = active1Gun.filter((p) => p.isPitcher).sort((a, b) => b.stars - a.stars);
      const fieldPosOptions = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];

      // 確保至少有 9 個打順槽位與 6 個輪值槽位
      const lineupSlots = Array.from({ length: 9 }, (_, i) => myTeam.lineupIds[i] || (batters1Gun[i] && batters1Gun[i].id) || '');
      const rotSlots = Array.from({ length: 6 }, (_, i) => myTeam.rotationIds[i] || (pitchers1Gun[i] && pitchers1Gun[i].id) || '');
      if (!myTeam.lineupPosMap) myTeam.lineupPosMap = {};

      orderPanelHtml = `
        <div class="pawa-panel gold-border">
          <h3 class="panel-title">
            <span>📋 監督オーダー采配（打順・守備位置・先發輪值・牛棚起用）</span>
            <button class="btn btn-sm btn-gold" data-action="auto-lineup">✨ 一鍵自動最佳オーダー</button>
          </h3>
          <div class="grid-2">
            <!-- 左側：1~9 棒先發打線與守備配置 -->
            <div>
              <strong style="font-size:0.82rem;color:#fde68a;">⚾ 先發打線（1～9 番オーダー）</strong>
              <table class="pawa-table" style="margin-top:6px;">
                <thead><tr><th>打順</th><th>起用選手（一軍）</th><th>守備</th><th>★</th></tr></thead>
                <tbody>
                  ${lineupSlots.map((pid, idx) => {
                    const currP = batters1Gun.find((b) => b.id === pid) || batters1Gun[idx];
                    const chosenPos = currP ? (myTeam.lineupPosMap[currP.id] || currP.mainPos) : 'DH';
                    return `
                      <tr>
                        <td><strong>${idx + 1}番</strong></td>
                        <td>
                          <select data-change="set-lineup-slot" data-slot="${idx}" style="width:100%;">
                            ${batters1Gun.map((b) =>
                              `<option value="${b.id}" ${currP && b.id === currP.id ? 'selected' : ''}>${esc(b.name)} (${D().POS_LABEL_JA[b.mainPos]} ★${b.stars})</option>`
                            ).join('')}
                          </select>
                        </td>
                        <td>
                          <select data-change="set-lineup-pos" data-player-id="${currP ? currP.id : ''}">
                            ${fieldPosOptions.map((pos) =>
                              `<option value="${pos}" ${chosenPos === pos ? 'selected' : ''}>${pos === 'DH' ? 'DH' : D().POS_LABEL_JA[pos]}</option>`
                            ).join('')}
                          </select>
                        </td>
                        <td><span class="star-badge">★${currP ? currP.stars : '-'}</span></td>
                      </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- 右側：6 人先發輪值 ＋ 中繼／守護神定位 -->
            <div>
              <strong style="font-size:0.82rem;color:#fde68a;">🔥 先發投手ローテーション（6 人輪值）</strong>
              <table class="pawa-table" style="margin-top:6px;">
                <thead><tr><th>輪值</th><th>先發投手</th><th>球速</th><th>★</th></tr></thead>
                <tbody>
                  ${rotSlots.map((pid, idx) => {
                    const currSp = pitchers1Gun.find((p) => p.id === pid) || pitchers1Gun[idx];
                    return `
                      <tr>
                        <td><strong>第${idx + 1}先發</strong></td>
                        <td>
                          <select data-change="set-rotation-slot" data-slot="${idx}" style="width:100%;">
                            ${pitchers1Gun.map((p) =>
                              `<option value="${p.id}" ${currSp && p.id === currSp.id ? 'selected' : ''}>${esc(p.name)} (スタミナ${p.pitching.stamina} ★${p.stars})</option>`
                            ).join('')}
                          </select>
                        </td>
                        <td>${currSp ? currSp.pitching.velocity + 'km' : '-'}</td>
                        <td><span class="star-badge">★${currSp ? currSp.stars : '-'}</span></td>
                      </tr>`;
                  }).join('')}
                </tbody>
              </table>

              <div style="margin-top:10px;">
                <strong style="font-size:0.82rem;color:#93c5fd;">🛡️ ブルペン中繼・守護神起用役割（一軍投手）</strong>
                <div style="max-height:150px;overflow-y:auto;margin-top:6px;display:flex;flex-direction:column;gap:4px;">
                  ${pitchers1Gun.map((p) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(8,19,38,0.65);padding:4px 8px;border-radius:5px;font-size:0.78rem;">
                      <span>${esc(p.name)} <span class="star-badge">★${p.stars}</span></span>
                      <select data-change="set-pitcher-role" data-player-id="${p.id}">
                        <option value="SP" ${p.pitching.role === 'SP' ? 'selected' : ''}>先発 (SP)</option>
                        <option value="RP" ${p.pitching.role === 'RP' ? 'selected' : ''}>中継ぎ (RP)</option>
                        <option value="CL" ${p.pitching.role === 'CL' ? 'selected' : ''}>抑え・守護神 (CL)</option>
                      </select>
                    </div>`).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>`;
    }

    return `
      ${orderPanelHtml}
      <div class="pawa-panel">
      <div class="pawa-panel">
        <h3 class="panel-title">
          <span>👥 12 球團選手名冊・守位三色分段銘牌</span>
          <span style="font-size:0.78rem;color:var(--text-sub);">※ 點擊選手銘牌開啟完整能力卡與成長表</span>
        </h3>
        <div class="filter-bar">
          <select data-change="ui-filter" data-key="rosterScope">
            <option value="${activeId}" ${scope === activeId ? 'selected' : ''}>自球團のみ (${esc(myTeam.shortName)})</option>
            <option value="ALL12" ${scope === 'ALL12' ? 'selected' : ''}>両リーグ (全12球団)</option>
            <option value="CL" ${scope === 'CL' ? 'selected' : ''}>セ・リーグ (6球団)</option>
            <option value="PL" ${scope === 'PL' ? 'selected' : ''}>パ・リーグ (6球団)</option>
            <optgroup label="指定單一球團">
              ${D().TEAMS_CONFIG.map((t) => `<option value="${t.id}" ${scope === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </optgroup>
          </select>
          <select data-change="ui-filter" data-key="rosterStatus">
            <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>全部登錄</option>
            <option value="1gun" ${statusFilter === '1gun' ? 'selected' : ''}>一軍</option>
            <option value="2gun" ${statusFilter === '2gun' ? 'selected' : ''}>二軍</option>
            <option value="ikusei" ${statusFilter === 'ikusei' ? 'selected' : ''}>育成</option>
          </select>
          <select data-change="ui-filter" data-key="rosterPos">
            <option value="ALL" ${posFilter === 'ALL' ? 'selected' : ''}>投打全部</option>
            <option value="P" ${posFilter === 'P' ? 'selected' : ''}>投手のみ</option>
            <option value="B" ${posFilter === 'B' ? 'selected' : ''}>野手のみ</option>
          </select>
          ${viewingOwn ? `<button class="btn btn-sm btn-gold" data-action="auto-lineup">✨ 自動最佳打線・輪值</button>` : ''}
        </div>

        <div class="table-wrap">
          <table class="pawa-table">
            <thead>
              <tr>
                <th>球團</th><th>軍</th><th>選手銘牌 (3色分段)</th><th>★</th><th>齡</th>
                <th>狀態／調子</th><th>捕手引導</th><th>今季成績</th><th>年俸</th><th>愛</th>
                ${viewingOwn ? '<th>操作</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${players.slice(0, 120).map(({ p, team }) => {
                const s = p.seasonStats;
                const statTxt = p.isPitcher
                  ? `${s.w}勝${s.l}敗 ${s.sv}S 防${s.ipOuts > 0 ? ((s.er * 27) / s.ipOuts).toFixed(2) : '-'}`
                  : `${s.ab > 0 ? (s.h / s.ab).toFixed(3).replace(/^0/, '') : '.000'} ${s.hr}本 ${s.rbi}点`;
                const tags = [
                  p.isForeign ? `<span class="tag tag-foreign">${esc(p.nationality)}</span>` : '',
                  p.rosterStatus === 'ikusei' ? '<span class="tag tag-ikusei">育成</span>' : '',
                  p.injuryDays > 0 ? `<span class="tag tag-injury">傷${p.injuryDays}日</span>` : '',
                  p.slumpState && p.slumpState.active ? '<span class="tag tag-slump">低潮</span>' : ''
                ].join(' ');
                return `
                  <tr>
                    <td>${esc(team.shortName)}</td>
                    <td>${p.rosterStatus === '1gun' ? '一軍' : p.rosterStatus === '2gun' ? '二軍' : '育成'}</td>
                    <td>${renderNameplate(p)}</td>
                    <td><span class="star-badge">★${p.stars}</span></td>
                    <td>${p.age}</td>
                    <td>${conditionIcon(p.condition)} ${tags}</td>
                    <td>${p.mainPos === 'C' || (p.posProficiency.C || 0) >= 50 ? `引導 <strong>${D().CATCHER_LEAD_LABELS[p.catcherLead || 4]}</strong>` : '-'}</td>
                    <td>${statTxt}</td>
                    <td>${fmtYen(p.salary)}</td>
                    <td>${p.teamLove}</td>
                    ${viewingOwn ? `
                      <td>
                        ${p.rosterStatus === 'ikusei'
                          ? `<button class="btn btn-sm btn-gold" data-action="promote-ikusei" data-player-id="${p.id}">轉支配下</button>`
                          : `<button class="btn btn-sm btn-dark" data-action="toggle-gun" data-player-id="${p.id}">${p.rosterStatus === '1gun' ? '降二軍' : '升一軍'}</button>`}
                        <button class="btn btn-sm btn-red" data-action="release-player" data-player-id="${p.id}">解約</button>
                      </td>` : ''}
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <!-- 自由契約市場 -->
        <div class="pawa-panel">
          <h3 class="panel-title">📋 自由契約市場（7/31 前可網羅）</h3>
          ${state.freeAgents.length === 0
            ? '<p style="font-size:0.82rem;color:var(--text-sub);">目前市場尚無自由契約球員（季中解約或季末談判決裂離隊者會出現於此）。</p>'
            : `<div class="table-wrap"><table class="pawa-table">
                <thead><tr><th>選手</th><th>★</th><th>齡</th><th>預估費</th><th>操作</th></tr></thead>
                <tbody>
                  ${state.freeAgents.map((fa) => `
                    <tr>
                      <td>${renderNameplate(fa)}</td>
                      <td><span class="star-badge">★${fa.stars}</span></td>
                      <td>${fa.age}</td>
                      <td>${fmtYen(Math.max(800, Math.round(fa.salary * 0.85)))}</td>
                      <td><button class="btn btn-sm btn-green" data-action="sign-fa" data-player-id="${fa.id}">獲得</button></td>
                    </tr>`).join('')}
                </tbody>
              </table></div>`}
        </div>

        <!-- 交易提案（含薪資空間騰挪與 2P 直接交易） -->
        <div class="pawa-panel">
          <h3 class="panel-title">🔁 トレード交涉（含薪資空間騰挪 / 2P 交易）</h3>
          <div class="filter-bar">
            <label style="font-size:0.8rem;">交涉對象：</label>
            <select id="trade-target-team" data-change="ui-filter" data-key="tradeTargetTeamId">
              ${D().TEAMS_CONFIG.filter((t) => t.id !== activeId).map((t) =>
                `<option value="${t.id}" ${tradeTargetId === t.id ? 'selected' : ''}>${esc(t.name)}${state.mode === '2P' && (t.id === state.p1TeamId || t.id === state.p2TeamId) ? ' [玩家]' : ''}</option>`
              ).join('')}
            </select>
          </div>
          <div class="grid-2">
            <div>
              <label style="font-size:0.78rem;color:#fde68a;">我方籌碼（${esc(myTeam.shortName)}）</label>
              <select id="trade-offer-player" style="width:100%;margin-top:4px;">
                ${myTeam.roster.slice().sort((a, b) => b.stars - a.stars).map((p) =>
                  `<option value="${p.id}">${esc(p.name)} (${D().POS_LABEL_JA[p.mainPos]} ★${p.stars} ${fmtYen(p.salary)})</option>`
                ).join('')}
              </select>
            </div>
            <div>
              <label style="font-size:0.78rem;color:#fde68a;">索取目標（${esc(tradeTargetTeam.shortName)}）</label>
              <select id="trade-request-player" style="width:100%;margin-top:4px;">
                ${tradeTargetTeam.roster.slice().sort((a, b) => b.stars - a.stars).map((p) =>
                  `<option value="${p.id}">${esc(p.name)} (${D().POS_LABEL_JA[p.mainPos]} ★${p.stars} ${fmtYen(p.salary)})</option>`
                ).join('')}
              </select>
            </div>
          </div>
          <button class="btn btn-gold" style="margin-top:10px;width:100%;" data-action="propose-trade">送出トレード提案</button>

          ${state.pendingTrades.filter((tr) => tr.status === 'PENDING' && tr.toTeamId === activeId).map((tr) => {
            const fromT = state.teams[tr.fromTeamId];
            const offerNames = fromT.roster.filter((p) => tr.offerIds.includes(p.id)).map((p) => `${p.name}(★${p.stars})`).join('、');
            const reqNames = myTeam.roster.filter((p) => tr.requestIds.includes(p.id)).map((p) => `${p.name}(★${p.stars})`).join('、');
            return `
              <div class="select-card selected" style="margin-top:10px;">
                <div><strong>📩 來自 ${esc(fromT.shortName)} 的交易提案：</strong></div>
                <div style="font-size:0.8rem;margin:4px 0;">對方送出：${esc(offerNames)} ⇄ 索取我方：${esc(reqNames)}</div>
                <button class="btn btn-sm btn-green" data-action="respond-trade" data-trade-id="${tr.id}" data-accept="1">同意成交</button>
                <button class="btn btn-sm btn-red" data-action="respond-trade" data-trade-id="${tr.id}" data-accept="0">婉拒</button>
              </div>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================
  // 5. 練習設定、春秋集訓與海外留學
  // =========================================================
  function renderTrainingTab(state) {
    const team = state.teams[getActiveTeamId(state)];
    const youngPlayers = team.roster.filter((p) => p.age <= 25).sort((a, b) => b.potentialCeiling - a.potentialCeiling);

    return `
      <div class="grid-2">
        <div class="pawa-panel gold-border">
          <h3 class="panel-title">🏕️ 春季／秋季集訓特訓（費用 3,000万円）</h3>
          <p style="font-size:0.8rem;color:var(--text-sub);margin-top:0;">
            挑選最多 4 名重點選手進行集中強化（可選擇基礎強化、教練特能傳授、或副守位適性轉換）。
          </p>
          <div class="filter-bar">
            <select id="camp-focus">
              <option value="base">基礎能力大幅強化</option>
              <option value="ability">教練特能傳授（打:${esc(team.coaches.batting.teachAbility)} / 投:${esc(team.coaches.pitching.teachAbility)}）</option>
              <option value="subpos">副守位適性開發 (+25)</option>
            </select>
            <button class="btn btn-gold" data-action="run-camp">執行特訓集訓</button>
          </div>
          <div style="max-height:170px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px;">
            ${team.roster.slice(0, 24).map((p) => `
              <label style="font-size:0.78rem;background:rgba(8,19,38,0.65);padding:4px 6px;border-radius:5px;display:flex;align-items:center;gap:5px;">
                <input type="checkbox" class="camp-player-cb" value="${p.id}" />
                ${esc(p.name)} (${D().POS_LABEL_JA[p.mainPos]} ★${p.stars})
              </label>`).join('')}
          </div>
        </div>

        <div class="pawa-panel">
          <h3 class="panel-title">✈️ 海外留學派遣（限 25 歲以下・每年 1 名）</h3>
          ${team.overseasUsedThisYear
            ? '<p style="color:#86efac;font-size:0.84rem;">本年度已完成海外留學派遣。</p>'
            : `
              <div style="display:flex;flex-direction:column;gap:8px;">
                <select id="overseas-player">
                  ${youngPlayers.map((p) => `<option value="${p.id}">${esc(p.name)} (${p.age}歳 ${D().POS_LABEL_JA[p.mainPos]} ★${p.stars})</option>`).join('')}
                </select>
                <select id="overseas-dest">
                  ${D().OVERSEAS_STUDY_DESTINATIONS.map((d) => `<option value="${d.id}">${esc(d.name)} (${fmtYen(d.cost)}) — ${esc(d.desc)}</option>`).join('')}
                </select>
                <button class="btn btn-green" data-action="dispatch-overseas">派遣海外留學</button>
              </div>`}
        </div>
      </div>

      <div class="pawa-panel">
        <h3 class="panel-title">🏋️ 個人練習菜單・三段強度・副守位與捕手引導設定</h3>
        <div class="table-wrap">
          <table class="pawa-table">
            <thead>
              <tr><th>選手</th><th>★ / 潛力上限</th><th>疲勞</th><th>練習菜單</th><th>強度</th><th>副守位目標</th></tr>
            </thead>
            <tbody>
              ${team.roster.slice().sort((a, b) => b.stars - a.stars).map((p) => {
                const menus = p.isPitcher ? D().TRAINING_MENUS.pitcher : D().TRAINING_MENUS.batter;
                return `
                  <tr>
                    <td>${renderNameplate(p)}</td>
                    <td><span class="star-badge">★${p.stars}</span> <span style="font-size:0.74rem;color:var(--text-sub);">/ 天花板 ${p.potentialCeiling}</span></td>
                    <td>${Math.round(p.fatigue)}%</td>
                    <td>
                      <select data-change="player-training-menu" data-player-id="${p.id}">
                        ${menus.map((m) => `<option value="${m.id}" ${p.training.menuId === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <select data-change="player-training-intensity" data-player-id="${p.id}">
                        ${Object.values(D().TRAINING_INTENSITY).map((ti) => `<option value="${ti.id}" ${p.training.intensity === ti.id ? 'selected' : ''}>${esc(ti.label)}</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      ${p.isPitcher ? '-' : `
                        <select data-change="player-subpos-target" data-player-id="${p.id}">
                          ${D().POSITIONS.filter((pos) => pos !== 'P').map((pos) =>
                            `<option value="${pos}" ${p.training.subPosTarget === pos ? 'selected' : ''}>${D().POS_LABEL_JA[pos]} (${p.posProficiency[pos] || 0})</option>`
                          ).join('')}
                        </select>`}
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================
  // 6. 吃緊財務、設施升級/降載、教練團、贊助商與季末監督評分
  // =========================================================
  function renderClubTab(state) {
    const team = state.teams[getActiveTeamId(state)];
    const upkeep = C().calculateMonthlyUpkeep(team);
    const totalPayroll = team.roster.reduce((s, p) => s + p.salary, 0);
    const fin = team.finances;
    const netProfit = (fin.ticketIncome + fin.merchIncome + fin.sponsorIncome + fin.postingIncome) -
                      (fin.salaryExpense + fin.upkeepExpense + fin.acquisitionExpense);

    const p1Eval = state.teams[state.p1TeamId].managerEvaluations[0];
    const p2Eval = state.mode === '2P' ? state.teams[state.p2TeamId].managerEvaluations[0] : null;

    return `
      <div class="pawa-panel gold-border">
        <h3 class="panel-title">
          <span>💰 球團財務總覽（12 球團同起跑・吃緊精算制）</span>
          ${team.budgetFrozen ? '<span class="tag tag-slump">⚠️ 連年赤字・老闆凍結補強預算</span>' : ''}
        </h3>
        <div class="stat-grid">
          <div class="stat-box"><div class="lbl">可用流動資金</div><div class="val" style="color:${team.funds < 30000 ? '#f87171' : '#facc15'}">${fmtYen(team.funds)}</div></div>
          <div class="stat-box"><div class="lbl">選手總年俸</div><div class="val">${fmtYen(totalPayroll)}</div></div>
          <div class="stat-box"><div class="lbl">每月固定維持費</div><div class="val" style="color:#fb923c">${fmtYen(upkeep.total)}/月</div></div>
          <div class="stat-box"><div class="lbl">本季票務＋周邊</div><div class="val" style="color:#4ade80">+${fmtYen(fin.ticketIncome + fin.merchIncome)}</div></div>
          <div class="stat-box"><div class="lbl">Posting 讓渡金</div><div class="val" style="color:#38bdf8">+${fmtYen(fin.postingIncome)}</div></div>
          <div class="stat-box"><div class="lbl">本季累計收支差</div><div class="val" style="color:${netProfit >= 0 ? '#4ade80' : '#f87171'}">${netProfit >= 0 ? '+' : ''}${fmtYen(netProfit)}</div></div>
        </div>
      </div>

      <div class="grid-2">
        <!-- 設施與機材（支援升級與主動降載省錢） -->
        <div class="pawa-panel">
          <h3 class="panel-title">🏗️ 練習機材・醫療設施（可降載節省維持費）</h3>
          ${D().FACILITY_DEFS.map((f) => {
            const lv = team.facilities[f.id] || 1;
            const nextCost = lv < f.maxLv ? f.upgradeCost[lv] : null;
            return `
              <div class="select-card" style="cursor:default;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div>
                  <strong>${esc(f.name)}</strong> <span class="star-badge">Lv.${lv}</span>
                  <div style="font-size:0.76rem;color:var(--text-sub);">月維持費：${fmtYen(f.monthlyUpkeep[lv - 1])}</div>
                </div>
                <div style="display:flex;gap:4px;">
                  ${lv > 1 ? `<button class="btn btn-sm btn-dark" data-action="downgrade-facility" data-facility-id="${f.id}">降載</button>` : ''}
                  ${nextCost ? `<button class="btn btn-sm btn-green" data-action="upgrade-facility" data-facility-id="${f.id}">升級 (${fmtYen(nextCost)})</button>` : '<span class="tag tag-foreign">MAX</span>'}
                </div>
              </div>`;
          }).join('')}
        </div>

        <!-- 教練團招聘與贊助商方案 -->
        <div class="pawa-panel">
          <h3 class="panel-title">🧢 教練團聘用與贊助商合約</h3>
          ${['batting', 'pitching', 'defense'].map((role) => {
            const c = team.coaches[role];
            const rLabel = role === 'batting' ? '打擊' : role === 'pitching' ? '投手' : '守備';
            return `
              <div class="select-card" style="cursor:default;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>${rLabel}：${esc(c.name)} (${c.rank}級・年俸${fmtYen(c.salary)})</strong>
                </div>
                <div style="font-size:0.76rem;color:#93c5fd;margin:3px 0 6px;">傳授特能：${esc(c.teachAbility)}</div>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  <button class="btn btn-sm btn-gold" data-action="hire-coach" data-role="${role}" data-tier="S">聘S級名帥(1.2億)</button>
                  <button class="btn btn-sm btn-green" data-action="hire-coach" data-role="${role}" data-tier="A">聘A級(6500万)</button>
                  <button class="btn btn-sm btn-dark" data-action="hire-coach" data-role="${role}" data-tier="B">聘B級(2500万)</button>
                  <button class="btn btn-sm btn-dark" data-action="hire-coach" data-role="${role}" data-tier="C">省錢C級(800万)</button>
                </div>
              </div>`;
          }).join('')}

          <div style="margin-top:10px;">
            <strong style="font-size:0.84rem;color:#fde68a;">🤝 年度贊助商激勵方案</strong>
            <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px;">
              ${D().SPONSOR_PLANS.map((sp) => `
                <label class="select-card ${team.sponsorPlanId === sp.id ? 'selected' : ''}" style="margin:0;display:flex;gap:8px;align-items:center;">
                  <input type="radio" name="sponsor-plan" value="${sp.id}" data-change="set-sponsor" ${team.sponsorPlanId === sp.id ? 'checked' : ''} />
                  <div style="font-size:0.78rem;">
                    <strong>${esc(sp.name)}</strong>（保底 ${fmtYen(sp.baseIncome)} ＋ 達標「${esc(sp.bonusCondition)}」再給 ${fmtYen(sp.bonusAmount)}）
                  </div>
                </label>`).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- 季末監督綜合評分報告（2P 並排對照） -->
      <div class="pawa-panel">
        <h3 class="panel-title">📊 季末人腦監督綜合評價報告（100 分制・S～E 級）</h3>
        ${!p1Eval
          ? '<p style="font-size:0.82rem;color:var(--text-sub);">完成本季日本大賽後，球團老闆將依「戰績 40%・育成 25%・補強 20%・財務 15%」頒發監督綜合評分。</p>'
          : `<div class="grid-2">
              ${[p1Eval, p2Eval].filter(Boolean).map((ev, i) => `
                <div class="select-card selected" style="cursor:default;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${state.mode === '2P' ? (i === 0 ? '1P 監督' : '2P 監督') + '：' : ''}${esc(ev.teamName)} (${ev.year}年)</strong>
                    <span class="rank-box rank-${ev.grade}" style="width:auto;padding:0 10px;">${ev.grade}級 (${ev.total}分)</span>
                  </div>
                  <div style="font-size:0.78rem;margin:6px 0;">
                    戰績 ${ev.scores.recordScore}/40 ・ 育成 ${ev.scores.devScore}/25 ・ 補強 ${ev.scores.acqScore}/20 ・ 收支 ${ev.scores.finScore}/15
                  </div>
                  <div style="font-size:0.78rem;color:#fde68a;">老闆評語：「${esc(ev.ownerComment)}」</div>
                  ${ev.budgetBonus > 0 ? `<div style="font-size:0.78rem;color:#4ade80;margin-top:4px;">特別預算加碼：+${fmtYen(ev.budgetBonus)}</div>` : ''}
                </div>`).join('')}
            </div>`}
      </div>
    `;
  }

  // =========================================================
  // 7. 國內球探 4 維度分層解鎖 ＆ 真實 NPB ドラフト会議
  // =========================================================
  function renderScoutDraftTab(state, uiState) {
    const activeId = getActiveTeamId(state);
    const team = state.teams[activeId];
    const ds = state.draftState;
    const isDraftLive = state.phase === 'draft' && ds && ds.stage !== 'DONE';

    const prospects = (state.draftPool || []).map((pr) => SD().getProspectViewForTeam(state, activeId, pr));
    const selectedId = uiState.selectedProspectId || (prospects[0] && prospects[0].prospectId);
    const selectedView = prospects.find((x) => x.prospectId === selectedId) || prospects[0];

    let draftBanner = '';
    if (isDraftLive) {
      const stageText =
        ds.stage === 'ROUND1_BID' ? '【第 1 指名：12 球團同時入札抽選制】請選擇心儀大物送出第 1 指名！' :
        ds.stage === 'SNAKE' ? `【支配下 第 ${ds.round} 指名（逆順位蛇形制）】目前輪到：${state.teams[ds.snakeOrder[ds.snakeIndex]]?.shortName}` :
        `【育成選手選択会議 第 ${ds.round} 指名】目前輪到：${state.teams[ds.snakeOrder[ds.snakeIndex]]?.shortName}`;

      const myTurnRound1 = ds.stage === 'ROUND1_BID' && !ds.round1ConfirmedTeams.includes(activeId) && !ds.round1PendingBids[activeId];
      const myTurnSnake = (ds.stage === 'SNAKE' || ds.stage === 'IKUSEI') && ds.snakeOrder[ds.snakeIndex] === activeId;

      draftBanner = `
        <div class="pawa-panel gold-border">
          <h3 class="panel-title">🎤 ${state.year}年 NPB ドラフト会議 現場進行中</h3>
          <p style="margin:0 0 8px;font-weight:800;color:#fde68a;">${esc(stageText)}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            ${myTurnRound1 && selectedView && !selectedView.draftedBy ? `
              <button class="btn btn-gold" data-action="draft-bid-r1" data-prospect-id="${selectedView.prospectId}">🎯 第1指名入札：${esc(selectedView.name)}</button>` : ''}
            ${myTurnSnake && selectedView && !selectedView.draftedBy ? `
              <button class="btn btn-green" data-action="draft-pick-snake" data-prospect-id="${selectedView.prospectId}">✅ 指名：${esc(selectedView.name)}</button>` : ''}
            ${myTurnSnake ? `<button class="btn btn-dark" data-action="draft-pass">✋ 選択終了 (Pass)</button>` : ''}
            ${ds.stage === 'ROUND1_BID' && ds.round1PendingBids[activeId] ? `<span class="tag tag-foreign">已送出第1指名，等待另一位監督送出入札...</span>` : ''}
          </div>
          ${ds.lotteryLogs.length > 0 ? `
            <div class="log-list" style="max-height:110px;">
              ${ds.lotteryLogs.map((txt) => `<div class="log-row log-awakening">${esc(txt)}</div>`).join('')}
            </div>` : ''}
          ${ds.picksHistory.length > 0 ? `
            <div style="margin-top:8px;font-size:0.78rem;color:var(--text-sub);max-height:90px;overflow-y:auto;">
              <strong>最新指名速報：</strong>
              ${ds.picksHistory.slice(0, 12).map((h) => `[${esc(h.roundLabel)}] ${esc(h.teamShort)}→${esc(h.playerName)}(${D().POS_LABEL_JA[h.mainPos]} ★${h.stars})`).join(' ／ ')}
            </div>` : ''}
        </div>`;
    }

    return `
      ${draftBanner}

      <div class="pawa-panel">
        <h3 class="panel-title">🔍 國內球探團隊 4 維度（決定調查速度、誤差精度與隱藏情報揭露）</h3>
        <div class="stat-grid">
          <div class="stat-box">
            <div class="lbl">調查力 (速度)</div>
            <div class="val">${team.scoutTeam.investigation} ${renderRankBox(team.scoutTeam.investigation)}</div>
            <button class="btn btn-sm btn-green" style="margin-top:4px;" data-action="invest-scout" data-attr="investigation">強化</button>
          </div>
          <div class="stat-box">
            <div class="lbl">分析力 (準確度)</div>
            <div class="val">${team.scoutTeam.analysis} ${renderRankBox(team.scoutTeam.analysis)}</div>
            <button class="btn btn-sm btn-green" style="margin-top:4px;" data-action="invest-scout" data-attr="analysis">強化</button>
          </div>
          <div class="stat-box">
            <div class="lbl">人脈 (隱藏情報)</div>
            <div class="val">${team.scoutTeam.network} ${renderRankBox(team.scoutTeam.network)}</div>
            <button class="btn btn-sm btn-green" style="margin-top:4px;" data-action="invest-scout" data-attr="network">強化</button>
          </div>
          <div class="stat-box">
            <div class="lbl">球隊聲譽 (指名好感)</div>
            <div class="val">${team.reputation} ${renderRankBox(team.reputation)}</div>
            <div style="font-size:0.7rem;color:var(--text-sub);margin-top:4px;">隨戰績與評價變動</div>
          </div>
        </div>
      </div>

      <div class="split-pane">
        <!-- 左：候補名冊 -->
        <div class="pawa-panel" style="max-height:540px;overflow-y:auto;">
          <h3 class="panel-title">📋 ${state.year}年 ドラフト候補一覧（重點追蹤上限 6 名）</h3>
          ${prospects.map((v) => `
            <div class="select-card ${selectedView && selectedView.prospectId === v.prospectId ? 'selected' : ''}" data-action="select-prospect" data-prospect-id="${v.prospectId}" style="${v.draftedBy ? 'opacity:0.48;' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${esc(v.name)} <span style="font-size:0.76rem;color:#93c5fd;">(${D().POS_LABEL_JA[v.mainPos]}・${esc(v.category)})</span></strong>
                <span class="star-badge">${esc(v.starEstimate)}</span>
              </div>
              <div style="font-size:0.74rem;color:var(--text-sub);margin:3px 0;display:flex;justify-content:space-between;">
                <span>${esc(v.school)} ・ ${esc(v.mediaRank)}</span>
                <span>${v.draftedBy ? `已指名(${state.teams[v.draftedBy]?.shortName} ${v.draftRoundLabel})` : `調查 ${v.progress}% ${v.isFocused ? '⭐追蹤中' : ''}`}</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${v.progress}%;"></div></div>
            </div>
          `).join('')}
        </div>

        <!-- 右：分層解鎖詳情報告 -->
        <div class="pawa-panel gold-border">
          ${selectedView ? `
            <h3 class="panel-title">
              <span>📄 球探解析報告：${esc(selectedView.name)}</span>
              <span class="star-badge">${esc(selectedView.stageLabel)}</span>
            </h3>
            <div style="font-size:0.82rem;margin-bottom:8px;">
              ${esc(selectedView.school)}（${esc(selectedView.category)}・${selectedView.age}歳） ／ ${selectedView.throws}投${selectedView.bats}打 ／ 預估星數：<strong>${esc(selectedView.starEstimate)}</strong>
            </div>
            <div class="bar-track" style="margin-bottom:10px;"><div class="bar-fill" style="width:${selectedView.progress}%;"></div></div>

            ${!selectedView.draftedBy ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                <button class="btn btn-sm ${selectedView.isFocused ? 'btn-red' : 'btn-gold'}" data-action="toggle-scout-focus" data-prospect-id="${selectedView.prospectId}">
                  ${selectedView.isFocused ? '✕ 取消每日重點追蹤' : '⭐ 加入每日重點追蹤'}
                </button>
                <button class="btn btn-sm btn-green" data-action="urgent-scout" data-prospect-id="${selectedView.prospectId}">
                  🚄 緊急派員視察 (600万円)
                </button>
              </div>` : ''}

            <div class="stat-grid" style="margin-bottom:10px;">
              ${Object.entries(selectedView.statsView).map(([k, val]) => `
                <div class="stat-box"><div class="lbl">${esc(k.toUpperCase())}</div><div class="val" style="font-size:0.88rem;">${esc(val)}</div></div>
              `).join('')}
            </div>

            <div style="font-size:0.8rem;display:flex;flex-direction:column;gap:6px;">
              <div><strong>特殊能力線索：</strong>${selectedView.revealedAbilities.length > 0 ? selectedView.revealedAbilities.map((a) => `<span class="abil-chip abil-blue">${esc(a)}</span>`).join('') : '未確認'}</div>
              <div><strong>動態潛力評估：</strong><span style="color:#fde68a;">${esc(selectedView.potentialText)}</span></div>
              <div><strong>人脈隱藏情報：</strong><span style="color:#a7f3d0;">${esc(selectedView.hiddenIntel)}</span></div>
              <div><strong>聲譽指名回饋：</strong><span style="color:#93c5fd;">${esc(selectedView.reputationFeedback)}</span></div>
            </div>
          ` : '<p>請選擇一位選秀候補。</p>'}
        </div>
      </div>
    `;
  }

  // =========================================================
  // 8. 原版左右分欄「新外國人選手探索與報價畫面」（2P 獨立不撞人）
  // =========================================================
  function renderForeignTab(state, uiState) {
    const activeId = getActiveTeamId(state);
    const poolKey = SD().getPoolKeyForTeam(state, activeId);
    const pool = (state.foreignPools && state.foreignPools[poolKey]) || [];
    const selectedId = uiState.selectedForeignId || (pool[0] && pool[0].id);
    const cand = pool.find((c) => c.id === selectedId) || pool[0];
    const month = Number(state.currentDate.slice(5, 7));
    const deadlinePassed = state.phase === 'regular' && month >= 8;

    return `
      <div class="pawa-panel">
        <h3 class="panel-title">
          <span>✈️ 新外国人選手探索（${state.mode === '2P' ? `${state.activePerspective} 專屬獨立池・絕不與對手撞人` : '全球球探網'}）</span>
          ${deadlinePassed ? '<span class="tag tag-slump">⛔ 已過 7/31 補強期限（須待休賽季重啟）</span>' : '<span class="tag tag-foreign">✅ 補強開放中（截止日 7/31）</span>'}
        </h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${SD().FOREIGN_REGIONS.map((r) => `
            <button class="btn btn-sm btn-gold" data-action="explore-foreign-region" data-region-id="${r.id}" ${deadlinePassed ? 'disabled' : ''}>
              🔎 赴「${esc(r.name)}」發掘新人 (${fmtYen(r.scoutFee)})
            </button>`).join('')}
        </div>
      </div>

      <div class="split-pane">
        <!-- 左欄：地區外國人名單 -->
        <div class="pawa-panel" style="max-height:520px;overflow-y:auto;">
          <h3 class="panel-title">🌍 探索候補清單 (${pool.length}名)</h3>
          ${pool.map((c) => `
            <div class="select-card ${cand && cand.id === c.id ? 'selected' : ''}" data-action="select-foreign" data-foreign-id="${c.id}" style="${c.status !== 'AVAILABLE' ? 'opacity:0.5;' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${esc(c.player.name)} <span class="tag tag-foreign">${esc(c.nationality)}</span></strong>
                <span class="star-badge">${c.scouted ? `★${c.player.stars}` : '★未解析'}</span>
              </div>
              <div style="font-size:0.76rem;color:var(--text-sub);margin-top:4px;display:flex;justify-content:space-between;">
                <span>${esc(c.regionName)} ・ ${D().POS_LABEL_JA[c.player.mainPos]} ・ ${c.player.age}歳</span>
                <span>${c.status === 'SIGNED' ? '✅ 已獲得' : c.status === 'REJECTED' ? '❌ 交涉破局' : `希望 ${fmtYen(c.askingSalary)}`}</span>
              </div>
            </div>
          `).join('')}
        </div>

        <!-- 右欄：球探報告與自訂報價交涉 -->
        <div class="pawa-panel gold-border">
          ${cand ? `
            <h3 class="panel-title">
              <span>💼 選手詳細評估＆報價交涉：${esc(cand.player.name)}</span>
              <span class="tag tag-foreign">${esc(cand.nationality)}</span>
            </h3>
            <p style="font-size:0.82rem;color:#fde68a;margin-top:0;">球探短評：「${esc(cand.scoutComment)}」</p>

            ${!cand.scouted ? `
              <div style="padding:14px;background:rgba(8,19,38,0.7);border-radius:8px;text-align:center;margin-bottom:12px;">
                <p style="font-size:0.84rem;margin-top:0;">尚未完成深度球探調查，目前僅知概略特徵與預估身價。</p>
                <button class="btn btn-gold" data-action="scout-foreign" data-foreign-id="${cand.id}">🔍 派遣球探詳細調查</button>
              </div>
            ` : `
              <div style="margin-bottom:10px;">${renderNameplate(cand.player)} <span class="star-badge">★${cand.player.stars}</span></div>
              <div class="stat-grid" style="margin-bottom:10px;">
                ${cand.player.isPitcher ? `
                  <div class="stat-box"><div class="lbl">球速</div><div class="val">${cand.player.pitching.velocity}km</div></div>
                  <div class="stat-box"><div class="lbl">コントロール</div><div class="val">${cand.player.pitching.control} ${renderRankBox(cand.player.pitching.control)}</div></div>
                  <div class="stat-box"><div class="lbl">スタミナ</div><div class="val">${cand.player.pitching.stamina} ${renderRankBox(cand.player.pitching.stamina)}</div></div>
                  <div class="stat-box"><div class="lbl">變化球</div><div class="val" style="font-size:0.74rem;">${cand.player.pitching.pitches.map((x) => `${x.name}${x.level}`).join('/')}</div></div>
                ` : `
                  <div class="stat-box"><div class="lbl">弾道</div><div class="val">${cand.player.batting.trajectory}</div></div>
                  <div class="stat-box"><div class="lbl">ミート</div><div class="val">${cand.player.batting.contact} ${renderRankBox(cand.player.batting.contact)}</div></div>
                  <div class="stat-box"><div class="lbl">パワー</div><div class="val">${cand.player.batting.power} ${renderRankBox(cand.player.batting.power)}</div></div>
                  <div class="stat-box"><div class="lbl">走 / 守</div><div class="val">${cand.player.batting.speed} / ${cand.player.batting.fielding}</div></div>
                `}
              </div>
              <div style="margin-bottom:10px;">${renderAbilityChips(cand.player)}</div>
            `}

            ${cand.status === 'AVAILABLE' ? `
              <div style="background:rgba(8,19,38,0.75);padding:10px;border-radius:8px;border:1px solid var(--border-blue);">
                <div style="font-size:0.8rem;margin-bottom:8px;">
                  希望年俸：<strong>${fmtYen(cand.askingSalary)}</strong> ／ 移籍契約金：<strong>${fmtYen(cand.signingFee)}</strong>
                </div>
                <div class="grid-2">
                  <div>
                    <label style="font-size:0.76rem;">提示年俸（万円）</label>
                    <input type="number" id="foreign-offer-salary" value="${cand.askingSalary}" step="500" min="2000" style="width:100%;margin-top:3px;" />
                  </div>
                  <div>
                    <label style="font-size:0.76rem;">合約年限</label>
                    <select id="foreign-offer-years" style="width:100%;margin-top:3px;">
                      <option value="1">1 年合約</option>
                      <option value="2">2 年複數年合約</option>
                      <option value="3">3 年複數年合約</option>
                    </select>
                  </div>
                </div>
                <button class="btn btn-green" style="margin-top:10px;width:100%;" data-action="offer-foreign" data-foreign-id="${cand.id}" ${deadlinePassed ? 'disabled' : ''}>
                  💵 正式送出報價交涉
                </button>
              </div>
            ` : `<p style="color:#fde68a;font-weight:800;">狀態：${cand.status === 'SIGNED' ? '已完成簽約加盟！' : '本次交涉已破局。'}</p>`}
          ` : '<p>目前探索池無候補，請派遣球探發掘地區新人。</p>'}
        </div>
      </div>
    `;
  }

  // =========================================================
  // 9. 完整《パワプロ》紀錄室（打擊/投手排行、歷代陣容、獎項、單季紀錄、國際賽與引退）
  // =========================================================
  function renderRecordsTab(state, uiState) {
    const sub = uiState.recordsSubTab || 'batters';
    const scope = uiState.recordsScope || 'ALL12';

    const allEntries = [];
    Object.values(state.teams).forEach((t) => {
      if (scope === 'CL' && t.league !== 'CL') return;
      if (scope === 'PL' && t.league !== 'PL') return;
      if (scope !== 'ALL12' && scope !== 'CL' && scope !== 'PL' && t.id !== scope) return;
      t.roster.forEach((p) => allEntries.push({ p, team: t }));
    });

    const batters = allEntries.filter(({ p }) => !p.isPitcher).sort((a, b) => {
      const avA = a.p.seasonStats.ab > 0 ? a.p.seasonStats.h / a.p.seasonStats.ab : 0;
      const avB = b.p.seasonStats.ab > 0 ? b.p.seasonStats.h / b.p.seasonStats.ab : 0;
      return (b.p.seasonStats.hr - a.p.seasonStats.hr) || (avB - avA);
    });

    const pitchers = allEntries.filter(({ p }) => p.isPitcher).sort((a, b) => (b.p.seasonStats.w - a.p.seasonStats.w) || (b.p.seasonStats.k - a.p.seasonStats.k));

    let bodyHtml = '';
    if (sub === 'batters') {
      bodyHtml = `
        <div class="table-wrap"><table class="pawa-table">
          <thead><tr><th>順位</th><th>球團</th><th>選手</th><th>試</th><th>打率</th><th>安打</th><th>本塁打</th><th>打点</th><th>盗塁</th><th>通算本</th></tr></thead>
          <tbody>
            ${batters.slice(0, 40).map(({ p, team }, idx) => {
              const s = p.seasonStats;
              const avg = s.ab > 0 ? (s.h / s.ab).toFixed(3).replace(/^0/, '') : '.000';
              return `<tr><td>${idx + 1}</td><td>${esc(team.shortName)}</td><td>${renderNameplate(p)}</td><td>${s.g}</td><td><strong>${avg}</strong></td><td>${s.h}</td><td>${s.hr}</td><td>${s.rbi}</td><td>${s.sb}</td><td>${(p.careerStats.hr || 0) + s.hr}</td></tr>`;
            }).join('')}
          </tbody>
        </table></div>`;
    } else if (sub === 'pitchers') {
      bodyHtml = `
        <div class="table-wrap"><table class="pawa-table">
          <thead><tr><th>順位</th><th>球團</th><th>選手</th><th>登板</th><th>防禦率</th><th>勝</th><th>敗</th><th>S</th><th>H</th><th>奪三振</th><th>投球回</th></tr></thead>
          <tbody>
            ${pitchers.slice(0, 40).map(({ p, team }, idx) => {
              const s = p.seasonStats;
              const era = s.ipOuts > 0 ? ((s.er * 27) / s.ipOuts).toFixed(2) : '-';
              const ip = `${Math.floor(s.ipOuts / 3)}.${s.ipOuts % 3}`;
              return `<tr><td>${idx + 1}</td><td>${esc(team.shortName)}</td><td>${renderNameplate(p)}</td><td>${s.pg}</td><td><strong>${era}</strong></td><td>${s.w}</td><td>${s.l}</td><td>${s.sv}</td><td>${s.hld}</td><td>${s.k}</td><td>${ip}</td></tr>`;
            }).join('')}
          </tbody>
        </table></div>`;
    } else if (sub === 'awards') {
      const rr = state.recordsRoom;
      bodyHtml = `
        <h4 style="color:#fde68a;margin:4px 0 8px;">🏆 歷代冠軍與個人獎項</h4>
        ${rr.yearlyChampions.length === 0 ? '<p style="font-size:0.82rem;color:var(--text-sub);">完成第一個球季後即自動記錄歷代優勝與個人標題。</p>' : `
          <div class="table-wrap"><table class="pawa-table">
            <thead><tr><th>年度</th><th>日本一</th><th>セ優勝</th><th>パ優勝</th></tr></thead>
            <tbody>${rr.yearlyChampions.map((c) => `<tr><td>${c.year}</td><td><strong>${esc(c.japanSeriesChamp)}</strong></td><td>${esc(c.clChamp)}</td><td>${esc(c.plChamp)}</td></tr>`).join('')}</tbody>
          </table></div>`}
        ${rr.yearlyAwards.map((a) => `
          <div class="select-card" style="cursor:default;margin-top:8px;">
            <strong>${a.year}年 個人標題</strong>
            <div style="font-size:0.78rem;margin-top:4px;">
              首位打者：${esc(a.battingTitle)} ／ 本塁打王：${esc(a.hrKing)} ／ 打点王：${esc(a.rbiKing)} ／ 盗塁王：${esc(a.sbKing)}<br/>
              最優秀防禦率：${esc(a.eraKing)} ／ 最多勝：${esc(a.winKing)} ／ 最多奪三振：${esc(a.kKing)} ／ 最多救援：${esc(a.svKing)}
            </div>
          </div>`).join('')}
        <h4 style="color:#fde68a;margin:12px 0 6px;">🌟 單季球界最高紀錄</h4>
        <div class="stat-grid">
          ${Object.entries(rr.singleSeasonRecords).map(([k, r]) => `
            <div class="stat-box"><div class="lbl">${k.toUpperCase()}</div><div class="val">${r.year ? r.val : '-'}</div><div class="lbl">${esc(r.player)} (${r.year || '-'})</div></div>
          `).join('')}
        </div>`;
    } else if (sub === 'history') {
      const keys = Object.keys(state.recordsRoom.historicalRosters).reverse();
      bodyHtml = `
        <h4 style="color:#fde68a;margin:4px 0 8px;">📚 歷代陣容快照（歴代メンバー）＆ 旅外／引退殿堂</h4>
        ${state.recordsRoom.retiredHallOfFame.length > 0 ? `
          <div class="select-card" style="cursor:default;">
            <strong>✈️ ポスティング旅外・引退選手名鑑</strong>
            ${state.recordsRoom.retiredHallOfFame.slice(0, 12).map((h) => `<div style="font-size:0.78rem;margin-top:3px;">[${h.year}] ${esc(h.teamShort)}・${esc(h.name)}（★${h.stars}）— ${esc(h.reason)}</div>`).join('')}
          </div>` : ''}
        ${keys.length === 0 ? '<p style="font-size:0.82rem;color:var(--text-sub);">季賽結束後將自動封存各球團歷代主力陣容。</p>' : keys.slice(0, 12).map((k) => `
          <div class="select-card" style="cursor:default;">
            <strong>${esc(k)} 主力陣容</strong>
            <div style="font-size:0.76rem;color:var(--text-sub);margin-top:4px;">
              ${state.recordsRoom.historicalRosters[k].slice(0, 8).map((m) => `${esc(m.name)}(${D().POS_LABEL_JA[m.mainPos]} ★${m.stars} ${esc(m.summary)})`).join(' ／ ')}
            </div>
          </div>`).join('')}`;
    }

    return `
      <div class="pawa-panel">
        <h3 class="panel-title">🏆 《パワプロ》紀錄室（12 球團全數據・歷代名鑑）</h3>
        <div class="filter-bar">
          ${[
            ['batters', '打者成績排行'],
            ['pitchers', '投手成績排行'],
            ['awards', '歷代冠軍・獎項・最高紀錄'],
            ['history', '歷代陣容・旅外引退殿堂']
          ].map(([id, lbl]) => `
            <button class="btn btn-sm ${sub === id ? 'btn-gold' : 'btn-dark'}" data-action="set-records-sub" data-sub="${id}">${lbl}</button>
          `).join('')}

          ${(sub === 'batters' || sub === 'pitchers') ? `
            <select data-change="ui-filter" data-key="recordsScope">
              <option value="ALL12" ${scope === 'ALL12' ? 'selected' : ''}>両リーグ (全12球団)</option>
              <option value="CL" ${scope === 'CL' ? 'selected' : ''}>セ・リーグ</option>
              <option value="PL" ${scope === 'PL' ? 'selected' : ''}>パ・リーグ</option>
              ${D().TEAMS_CONFIG.map((t) => `<option value="${t.id}" ${scope === t.id ? 'selected' : ''}>${esc(t.shortName)}</option>`).join('')}
            </select>` : ''}
        </div>
        ${bodyHtml}
      </div>
    `;
  }

  // =========================================================
  // 10. 休賽季流程：季後賽結算、海外 Posting 讓渡金、季末監督全權談薪
  // =========================================================
  function renderOffseasonTab(state) {
    const activeId = getActiveTeamId(state);
    const team = state.teams[activeId];
    const ps = state.postseason;
    const myPostings = (state.pendingPostings || []).filter((p) => p.teamId === activeId);
    const myContracts = (state.pendingContracts && state.pendingContracts[activeId]) || [];
    const pendingCount = myContracts.filter((c) => c.status === 'PENDING').length;
    const intlInfo = D().getInternationalTournament(state.year);

    return `
      <!-- 季後賽結果與執行 -->
      <div class="pawa-panel">
        <h3 class="panel-title">🏆 クライマックスシリーズ ＆ 日本シリーズ</h3>
        ${state.phase === 'postseason' && ps && ps.stage !== 'DONE' ? `
          <p style="font-size:0.84rem;">
            セ進出：${ps.clSeeds.map((id) => state.teams[id].shortName).join('・')} ／
            パ進出：${ps.plSeeds.map((id) => state.teams[id].shortName).join('・')}
          </p>
          <button class="btn btn-gold" data-action="sim-postseason">⚾ 一鍵開打 CS ＋ 日本シリーズ（決定日本一）</button>
        ` : ps && ps.stage === 'DONE' ? `
          <div style="font-size:0.84rem;">
            日本一：<strong style="color:#fde68a;">${esc(state.teams[ps.japanSeriesChampion].name)}</strong>
            （セCS勝者：${esc(state.teams[ps.clWinner].shortName)} vs パCS勝者：${esc(state.teams[ps.plWinner].shortName)}）
          </div>
        ` : '<p style="font-size:0.82rem;color:var(--text-sub);">例行賽 143 場結束後將自動開啟季後賽與休賽季契約更改。</p>'}
      </div>

      <!-- 海外ポスティング讓渡金 -->
      ${myPostings.length > 0 ? `
        <div class="pawa-panel gold-border">
          <h3 class="panel-title">✈️ 海外ポスティング申請（放行可獲鉅額讓渡金周轉）</h3>
          ${myPostings.map((item) => `
            <div class="select-card" style="cursor:default;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>
                <strong>${esc(item.playerName)}</strong>（${item.age}歳・★${item.stars}）請求透過ポスティング挑戰海外聯盟！<br/>
                <span style="color:#4ade80;font-weight:800;">放行預計獲得讓渡金：+${fmtYen(item.releaseFee)}</span>
              </div>
              ${item.decided
                ? `<span class="tag tag-foreign">${item.approved ? '✅ 已放行並入帳讓渡金' : '❌ 已駁回申請'}</span>`
                : `<div style="display:flex;gap:6px;">
                    <button class="btn btn-sm btn-green" data-action="decide-posting" data-posting-id="${item.id}" data-approve="1">同意放行（拿讓渡金）</button>
                    <button class="btn btn-sm btn-red" data-action="decide-posting" data-posting-id="${item.id}" data-approve="0">強硬留人</button>
                  </div>`}
            </div>
          `).join('')}
        </div>` : ''}

      <!-- 季末監督全權拍板談薪 -->
      <div class="pawa-panel">
        <h3 class="panel-title">
          <span>📝 季末契約更改（最終年俸全由監督決定・過度壓薪損チーム愛／極低機率自主自由契約）</span>
          ${state.phase === 'contract' && pendingCount > 0 ? `<button class="btn btn-sm btn-gold" data-action="auto-sign-contracts">⚡ 依目前提示額一鍵完成剩餘談薪 (${pendingCount}人)</button>` : ''}
        </h3>

        ${state.phase === 'contract' ? `
          <div style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span style="font-size:0.82rem;color:#fde68a;">當前球團資金：<strong>${fmtYen(team.funds)}</strong></span>
            ${pendingCount === 0 ? (intlInfo
              ? `<button class="btn btn-green" data-action="start-intl">🌍 契約更改完成 → 進入 ${esc(intlInfo.name)} 代表選拔</button>`
              : `<button class="btn btn-gold" data-action="start-next-season">🌸 契約更改完成 → 開啟 ${state.year + 1} 年新球季！</button>`) : ''}
          </div>
          <div class="table-wrap">
            <table class="pawa-table">
              <thead><tr><th>選手</th><th>★</th><th>愛</th><th>去年俸</th><th>希望年俸</th><th>監督決定提示額 (万円)</th><th>年限</th><th>拍板</th></tr></thead>
              <tbody>
                ${myContracts.map((ct) => `
                  <tr>
                    <td><strong>${esc(ct.name)}</strong> (${D().POS_LABEL_JA[ct.mainPos]})</td>
                    <td><span class="star-badge">★${ct.stars}</span></td>
                    <td>${ct.teamLove}</td>
                    <td>${fmtYen(ct.currentSalary)}</td>
                    <td style="color:#fde68a;">${fmtYen(ct.expectedSalary)}</td>
                    <td>
                      ${ct.status === 'PENDING'
                        ? `<input type="number" id="offer-sal-${ct.playerId}" value="${ct.offeredSalary}" step="100" min="240" style="width:105px;" />`
                        : fmtYen(ct.offeredSalary)}
                    </td>
                    <td>
                      ${ct.status === 'PENDING'
                        ? `<select id="offer-yr-${ct.playerId}">
                            <option value="1">1年</option><option value="2">2年</option><option value="3">3年</option><option value="4">4年</option>
                          </select>`
                        : `${ct.contractYears}年`}
                    </td>
                    <td>
                      ${ct.status === 'PENDING'
                        ? `<button class="btn btn-sm btn-green" data-action="submit-contract" data-player-id="${ct.playerId}">拍板</button>`
                        : `<span style="font-size:0.74rem;color:${ct.status === 'WALKOUT_FA' ? '#f87171' : '#86efac'};">${ct.status === 'WALKOUT_FA' ? '💥自主自由契約' : '✅已簽約'}</span>`}
                    </td>
                  </tr>
                  ${ct.reactionText ? `<tr><td colspan="8" style="font-size:0.75rem;color:#cbd5e1;padding-top:2px;">💬 ${esc(ct.reactionText)}</td></tr>` : ''}
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<p style="font-size:0.82rem;color:var(--text-sub);">目前處於「${esc(phaseLabel(state.phase))}」，尚未進入季末契約更改階段。</p>`}
      </div>
    `;
  }

  // =========================================================
  // 11. 國際賽介面（WBC 20隊含台灣血緣外籍 / 12強 16隊 / APBC 4隊）
  // =========================================================
  function renderIntlTab(state) {
    const intl = state.international;
    const scheduled = D().getInternationalTournament(state.year);

    if (!intl) {
      return `
        <div class="pawa-panel">
          <h3 class="panel-title">🌍 國際大賽中心（WBC・世界12強・APBC 錯開年度制）</h3>
          <p style="font-size:0.84rem;">
            今年（${state.year}年）排程：<strong>${scheduled ? esc(scheduled.name) : '無國際大賽年'}</strong><br/>
            <span style="color:var(--text-sub);">※ 規則：12 強（16 隊擴編制）與 APBC（4 隊 U-24＋3 外卡）嚴格不同年；每屆必含台灣隊（WBC 含血緣認定外籍選手）；NPB 洋將代表母國出賽不得代表日本；2P 由上季戰績較佳者先選一半名單。</span>
          </p>
          ${scheduled ? `<button class="btn btn-gold" data-action="start-intl">🇯🇵 提前預覽／啟動 ${esc(scheduled.name)}</button>` : ''}
        </div>`;
    }

    const candidates = intl.status === 'SELECTION' ? S().getEligibleJapanCandidates(state) : [];
    const tpeTeam = intl.participants.find((c) => c.code === 'TPE');

    return `
      <div class="pawa-panel gold-border">
        <h3 class="panel-title">
          <span>🌍 ${intl.year}年 ${esc(intl.info.name)}</span>
          <span class="star-badge">${esc(intl.info.format)}</span>
        </h3>
        <p style="font-size:0.8rem;color:var(--text-sub);margin:0 0 8px;">${esc(intl.info.rules)}</p>

        ${tpeTeam ? `
          <div class="select-card" style="cursor:default;">
            <strong>🇹🇼 台灣隊 (Chinese Taipei) 戰力速報（綜合戰力 ${tpeTeam.power}）</strong>
            <div style="font-size:0.76rem;margin-top:3px;">
              旅日 NPB 徵召：${tpeTeam.npbImports.length > 0 ? tpeTeam.npbImports.map((x) => `${esc(x.name)}(${esc(x.teamShort)} ★${x.stars})`).join('、') : '中華職棒／旅美精銳主體'}
            </div>
            ${tpeTeam.heritage.length > 0 ? `
              <div style="font-size:0.76rem;color:#fde68a;margin-top:3px;">
                🧬 WBC 血緣認定外籍補強：${tpeTeam.heritage.map((h) => `${esc(h.name)}(${h.pos} ★${h.stars})`).join('、')}
              </div>` : ''}
          </div>` : ''}

        ${intl.status === 'SELECTION' ? `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:10px 0;">
            <div>
              <strong>侍ジャパン 代表自由選拔：${intl.selectedIds.length} / ${intl.rosterSize} 人</strong>
              ${state.mode === '2P' ? `<span class="tag tag-foreign" style="margin-left:6px;">目前輪到：${intl.currentPicker} 監督選拔（前季較佳 ${intl.firstPicker} 先選 ${intl.firstPickerQuota} 人）</span>` : ''}
              ${intl.info.u24Only ? `<span class="tag tag-ikusei" style="margin-left:6px;">超齡外卡：${intl.overAgeCount}/${intl.info.maxOverAge}</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-sm btn-dark" data-action="intl-autofill">⚡ 一鍵自動補滿代表名單</button>
              <button class="btn btn-sm btn-gold" data-action="intl-simulate">⚾ 正式開打國際大賽！</button>
            </div>
          </div>

          <div class="grid-2">
            <div style="max-height:360px;overflow-y:auto;">
              <strong style="font-size:0.82rem;color:#fde68a;">12 球團本土候選（嚴格排除外國人）</strong>
              <table class="pawa-table" style="margin-top:4px;">
                <thead><tr><th>球團</th><th>選手</th><th>★</th><th>齡</th><th>選拔</th></tr></thead>
                <tbody>
                  ${candidates.slice(0, 60).map((c) => `
                    <tr>
                      <td>${esc(c.teamShort)}</td>
                      <td>${renderNameplate(c.player)} ${c.isOverAge ? '<span class="tag tag-injury">外卡</span>' : ''}</td>
                      <td><span class="star-badge">★${c.player.stars}</span></td>
                      <td>${c.player.age}</td>
                      <td><button class="btn btn-sm btn-green" data-action="intl-pick" data-player-id="${c.player.id}">徵召</button></td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
            <div style="max-height:360px;overflow-y:auto;">
              <strong style="font-size:0.82rem;color:#86efac;">已入選侍ジャパン (${intl.selectedMeta.length}人)</strong>
              <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;">
                ${intl.selectedMeta.map((m) => `
                  <span class="abil-chip abil-blue">${esc(m.name)} (${D().POS_LABEL_JA[m.mainPos]} ★${m.stars}${state.mode === '2P' ? ' ' + m.pickedBy : ''})</span>
                `).join('')}
              </div>
            </div>
          </div>
        ` : `
          <div class="select-card selected" style="cursor:default;margin-top:10px;">
            <div style="font-size:1.05rem;font-weight:900;color:#fde68a;">
              🏆 優勝：${esc(intl.tournamentResult.champion.name)} ／ 🥈 準優勝：${esc(intl.tournamentResult.runnerUp.name)}
            </div>
            <div style="margin-top:8px;">
              ${intl.tournamentResult.groups.map((g) => `
                <div style="font-size:0.78rem;margin-bottom:6px;">
                  <strong>${esc(g.name)}：</strong>
                  ${g.table.map((row, idx) => `${idx + 1}.${esc(row.team.name)}(${row.w}勝${row.l}敗)`).join(' ／ ')}
                </div>`).join('')}
            </div>
            ${state.phase === 'international' ? `
              <button class="btn btn-gold" style="margin-top:8px;" data-action="start-next-season">🌸 國際賽圓滿結束 → 開啟 ${state.year + 1} 年新球季！</button>` : ''}
          </div>
        `}
      </div>
    `;
  }

  // =========================================================
  // 12. 存檔管理、CPU 五段強度、跨手機 WebRTC 房間與離線同步代碼
  // =========================================================
  function renderSystemTab(state, uiState, mpSync) {
    const slots = PawaSim.StorageSync.SaveManager.listSlots();
    return `
      <div class="grid-2">
        <!-- 跨手機 2P 房間代碼連線 -->
        <div class="pawa-panel gold-border">
          <h3 class="panel-title">📱 跨手機 2P 即時連線（房間代碼 WebRTC）</h3>
          <p style="font-size:0.78rem;color:var(--text-sub);margin-top:0;">
            1P 建立房間取得短代碼給 2P 輸入即可跨手機同步同日推進（早送り須雙方同意，任一方隨時單鍵即停）。
          </p>
          <div style="margin-bottom:8px;font-size:0.82rem;color:#93c5fd;">
            狀態：<strong>${esc(uiState.mpStatus || (mpSync.connected ? `已連線 (${mpSync.roomCode})` : '尚未連線'))}</strong>
          </div>
          <div class="filter-bar">
            <button class="btn btn-gold" data-action="create-room">🏠 1P 建立房間代碼</button>
            ${mpSync.connected ? `<button class="btn btn-sm btn-green" data-action="sync-now">🔄 手動同步當日資料</button>` : ''}
            ${mpSync.roomCode ? `<button class="btn btn-sm btn-red" data-action="disconnect-room">斷線</button>` : ''}
          </div>
          <div class="filter-bar">
            <input type="text" id="sys-join-code" placeholder="2P 輸入代碼 (例 PAWA-1234)" style="flex:1;" />
            <button class="btn btn-green" data-action="join-room">加入房間</button>
          </div>

          <hr style="border-color:rgba(59,109,179,0.4);margin:10px 0;" />
          <strong style="font-size:0.82rem;color:#fde68a;">🔐 離線同步代碼備援（100% 穿透任何網路）</strong>
          <div class="filter-bar" style="margin-top:6px;">
            <button class="btn btn-sm btn-dark" data-action="gen-synccode">產生離線同步碼</button>
            <button class="btn btn-sm btn-green" data-action="apply-synccode">匯入對方的同步碼</button>
          </div>
          <textarea id="sync-code-box" rows="3" style="width:100%;" placeholder="點「產生離線同步碼」複製傳給對手，或貼上對手的代碼按「匯入」">${esc(uiState.syncCodeOutput || '')}</textarea>
        </div>

        <!-- CPU 強度與 JSON 檔案存檔 -->
        <div class="pawa-panel">
          <h3 class="panel-title">⚙️ CPU 強度調整 ＆ JSON 存檔匯出匯入</h3>
          <div class="filter-bar">
            <label style="font-size:0.82rem;">CPU 強度：</label>
            <select data-change="set-cpu-difficulty">
              ${Object.values(D().CPU_DIFFICULTIES).map((d) =>
                `<option value="${d.id}" ${state.cpuDifficulty === d.id ? 'selected' : ''}>${esc(d.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="filter-bar">
            <button class="btn btn-sm btn-gold" data-action="export-json">⬇️ 匯出 .json 存檔</button>
            <label class="btn btn-sm btn-dark" style="cursor:pointer;">
              ⬆️ 匯入 .json 存檔
              <input type="file" id="import-json-input" accept=".json" style="display:none;" data-change="import-json" />
            </label>
            <button class="btn btn-sm btn-red" data-action="back-to-setup">回到開局畫面</button>
          </div>

          <h4 style="color:#fde68a;margin:10px 0 6px;">💾 多槽位本機存檔（5 手動槽位 ＋ 自動存檔）</h4>
          ${slots.map((s) => `
            <div class="select-card" style="cursor:default;display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <div style="font-size:0.78rem;">
                <strong>${s.slotId === 'auto' ? '自動存檔' : s.slotId.toUpperCase()}</strong>
                ${s.empty ? ' — 空' : ` — ${esc(s.currentDate)} (${esc(s.p1Name)}${s.p2Name ? ' vs ' + esc(s.p2Name) : ''})`}
              </div>
              <div style="display:flex;gap:4px;">
                ${s.slotId !== 'auto' ? `<button class="btn btn-sm btn-green" data-action="save-slot" data-slot-id="${s.slotId}">存檔</button>` : ''}
                ${!s.empty ? `<button class="btn btn-sm btn-dark" data-action="load-slot" data-slot-id="${s.slotId}">讀取</button>` : ''}
              </div>
            </div>`).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================
  // 13. 選手完整能力卡彈窗（含三色守位、Catcher Lead、特能與選秀至今成長表）
  // =========================================================
  function renderPlayerModal(state, playerId, teamId) {
    let player = null;
    let teamName = '自由契約';
    if (teamId && state.teams[teamId]) {
      player = state.teams[teamId].roster.find((p) => p.id === playerId);
      teamName = state.teams[teamId].name;
    }
    if (!player) {
      for (const t of Object.values(state.teams)) {
        const f = t.roster.find((p) => p.id === playerId);
        if (f) { player = f; teamName = t.name; break; }
      }
    }
    if (!player) player = state.freeAgents.find((p) => p.id === playerId);
    if (!player) return '';

    const segs = D().getNameplateSegments(player);

    return `
      <div class="pawa-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${renderNameplate(player)}
            <span class="star-badge">★${player.stars}</span>
            <span style="font-size:0.82rem;color:#fde68a;">${esc(teamName)} #${esc(player.number)}</span>
          </div>
          <button class="btn btn-sm btn-red" data-action="close-modal">✕ 關閉</button>
        </div>

        <div style="font-size:0.8rem;color:var(--text-sub);margin-bottom:10px;">
          ${player.age}歳（プロ${player.proYears}年目・${esc(player.draftRank)}） ／ ${player.throws}投${player.bats}打 ／
          國籍：${esc(player.nationality)} ／ 年俸：<strong>${fmtYen(player.salary)}</strong>（殘${player.contractYearsLeft}年） ／
          チーム愛：<strong>${player.teamLove}</strong> ／ 動態潛力天花板：<strong>★${player.potentialCeiling}</strong>
        </div>

        <!-- 守備適性與實際守備局數（三色銘牌依據） -->
        <div style="margin-bottom:10px;font-size:0.78rem;">
          <strong>守備適性（同滿適性依實際守備局數排序）：</strong>
          ${segs.map((s) => `<span class="abil-chip" style="background:${s.color};color:${s.textColor};">${s.label}:適性${s.proficiency} (${s.innings}局)</span>`).join('')}
          ${player.mainPos === 'C' || (player.posProficiency.C || 0) >= 40 ? `<span class="abil-chip abil-gold">捕手引導 (Catcher Lead): ${D().CATCHER_LEAD_LABELS[player.catcherLead || 4]}</span>` : ''}
        </div>

        <!-- 投打能力條 -->
        <div class="stat-grid" style="margin-bottom:10px;">
          ${player.isPitcher ? `
            <div class="stat-box"><div class="lbl">最速球速</div><div class="val">${player.pitching.velocity} km/h</div></div>
            <div class="stat-box"><div class="lbl">コントロール</div><div class="val">${player.pitching.control} ${renderRankBox(player.pitching.control)}</div></div>
            <div class="stat-box"><div class="lbl">スタミナ</div><div class="val">${player.pitching.stamina} ${renderRankBox(player.pitching.stamina)}</div></div>
            <div class="stat-box"><div class="lbl">球種</div><div class="val" style="font-size:0.76rem;">${player.pitching.pitches.map((x) => `${x.name} Lv.${x.level}`).join('<br/>')}</div></div>
          ` : `
            <div class="stat-box"><div class="lbl">弾道</div><div class="val">${player.batting.trajectory}</div></div>
            <div class="stat-box"><div class="lbl">ミート</div><div class="val">${player.batting.contact} ${renderRankBox(player.batting.contact)}</div></div>
            <div class="stat-box"><div class="lbl">パワー</div><div class="val">${player.batting.power} ${renderRankBox(player.batting.power)}</div></div>
            <div class="stat-box"><div class="lbl">走力</div><div class="val">${player.batting.speed} ${renderRankBox(player.batting.speed)}</div></div>
            <div class="stat-box"><div class="lbl">肩力</div><div class="val">${player.batting.arm} ${renderRankBox(player.batting.arm)}</div></div>
            <div class="stat-box"><div class="lbl">守備力</div><div class="val">${player.batting.fielding} ${renderRankBox(player.batting.fielding)}</div></div>
            <div class="stat-box"><div class="lbl">捕球</div><div class="val">${player.batting.catching} ${renderRankBox(player.batting.catching)}</div></div>
          `}
        </div>

        <div style="margin-bottom:10px;">
          <strong style="font-size:0.8rem;">特殊能力：</strong><br/>
          ${renderAbilityChips(player)}
        </div>

        <!-- 選秀至今成長表 -->
        <div style="background:rgba(8,19,38,0.72);padding:8px;border-radius:8px;">
          <strong style="font-size:0.82rem;color:#fde68a;">📈 選秀入團至今・成長歷程表（成長表）</strong>
          <table class="pawa-table" style="margin-top:6px;">
            <thead><tr><th>年度</th><th>年齡</th><th>星數 ★</th><th>歷程里程碑</th></tr></thead>
            <tbody>
              ${(player.growthHistory || []).map((g) => `
                <tr><td>${g.year}</td><td>${g.age}歳</td><td><span class="star-badge">★${g.stars}</span></td><td>${esc(g.note)}</td></tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderMainView(state, uiState, mpSync) {
    if (!state) return renderSetupScreen(uiState);
    switch (uiState.tab) {
      case 'home':      return renderHomeTab(state, uiState);
      case 'roster':    return renderRosterTab(state, uiState);
      case 'training':  return renderTrainingTab(state);
      case 'club':      return renderClubTab(state);
      case 'scout':     return renderScoutDraftTab(state, uiState);
      case 'foreign':   return renderForeignTab(state, uiState);
      case 'records':   return renderRecordsTab(state, uiState);
      case 'offseason': return renderOffseasonTab(state);
      case 'intl':      return renderIntlTab(state);
      case 'system':    return renderSystemTab(state, uiState, mpSync);
      default:          return renderHomeTab(state, uiState);
    }
  }

  PawaSim.UI = {
    renderHeader,
    renderNav,
    renderMainView,
    renderPlayerModal
  };
})(window);
