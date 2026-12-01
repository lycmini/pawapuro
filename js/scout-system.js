/* =========================================================
 * js/scout-system.js
 * 完整球探系統 (PawaScout)：
 * - 國內／海外球探團隊（評価力・交渉力・發掘專長・地區指派・引退選手轉任同步）
 * - 選秀重點盯哨名單（マーク選手）、隨日程累積調査率與「調査完了」速報通知
 * - ドラフト1巡目多隊競合抽籤機制（抽選機率與外れ1位補指名）
 * - 新外國人多階段球探報告（25%->60%->100% 逐步揭露真值、特能與弱點）
 * - 新外國人報價談判（強氣／標準／誠意合約拉鋸）與洋將登錄名額檢核
 * ========================================================= */
(function (global) {
  'use strict';

  const D = () => global.PawaData;

  const SCOUT_REGIONS_DOMESTIC = [
    { id: 'ALL_JP',  label: '全国巡回（全カテゴリ）', cat: 'ALL' },
    { id: 'HIGH',    label: '甲子園・高校生重点',     cat: '高校生' },
    { id: 'UNIV',    label: '大学野球リーグ重点',     cat: '大学生' },
    { id: 'CORP',    label: '社会人・都市対抗重点',   cat: '社会人' }
  ];

  const SCOUT_REGIONS_FOREIGN = [
    { id: 'USA',  label: '北米 MLB / AAA',         cost: 16000 },
    { id: 'LAT',  label: '中南米・カリブ海諸国',   cost: 13000 },
    { id: 'ASIA', label: '韓国 KBO / 台湾 CPBL',   cost: 10000 }
  ];

  // 初始化球團球探部門（2名國內球探 + 2名海外球探）
  function createDefaultScouts() {
    return [
      {
        id: 'SC_JP_1',
        name: '黒田 剛志',
        type: 'domestic', // 'domestic' | 'foreign'
        age: 48,
        years: 4,
        salary: 4200,
        evalRank: 'B',    // 調査速度與準確度 (S~D)
        negoRank: 'B',    // 簽約金／年俸談判折衝力 (S~D)
        specialty: '高校生・投手発掘',
        region: 'HIGH',
        targetId: null    // 目前重點盯哨選手 ID
      },
      {
        id: 'SC_JP_2',
        name: '佐伯 健一',
        type: 'domestic',
        age: 53,
        years: 7,
        salary: 4800,
        evalRank: 'B',
        negoRank: 'C',
        specialty: '大学・社会人野手',
        region: 'UNIV',
        targetId: null
      },
      {
        id: 'SC_FOR_1',
        name: 'マイク・ミラー',
        type: 'foreign',
        age: 46,
        years: 3,
        salary: 5500,
        evalRank: 'B',
        negoRank: 'B',
        specialty: '北米パワーヒッター・剛腕',
        region: 'USA',
        targetId: null
      },
      {
        id: 'SC_FOR_2',
        name: 'カルロス・メンデス',
        type: 'foreign',
        age: 44,
        years: 2,
        salary: 4600,
        evalRank: 'C',
        negoRank: 'A',
        specialty: '中南米・アジア即戦力',
        region: 'LAT',
        targetId: null
      }
    ];
  }

  function rankToSpeed(rank) {
    return { S: 9, A: 7, B: 5, C: 4, D: 3 }[rank] || 4;
  }

  function rankToNegoDiscount(rank) {
    return { S: 0.85, A: 0.90, B: 0.95, C: 1.00, D: 1.05 }[rank] || 1.0;
  }

  // 確保 state 具備完整的 scoutSystem 結構
  function ensureScoutState(state) {
    if (!state.scoutSystem) {
      state.scoutSystem = {
        scouts: createDefaultScouts(),
        markedDraftIds: [],
        reportsLog: [],
        activeSubTab: 'domestic', // 'domestic' | 'foreign' | 'staff'
        selectedForeignId: null,
        lastLotteryResult: null
      };
    }
    // 同步從契約更改轉任過來的国内スカウト / 海外スカウト
    (state.coaches || []).forEach((c) => {
      if ((c.role === '国内スカウト' || c.role === '海外スカウト') && !state.scoutSystem.scouts.some((s) => s.id === c.id)) {
        const isFor = c.role === '海外スカウト';
        state.scoutSystem.scouts.unshift({
          id: c.id,
          name: c.name,
          type: isFor ? 'foreign' : 'domestic',
          age: c.age || 38,
          years: c.years || 1,
          salary: c.salary || 3800,
          evalRank: c.analyzeRank || c.trainRank || 'B',
          negoRank: c.trainRank || 'B',
          specialty: isFor ? '海外現役人脈ルート' : 'プロ経験者目利き',
          region: isFor ? 'USA' : 'ALL_JP',
          targetId: null
        });
      }
    });
    return state.scoutSystem;
  }

  function pushScoutReport(state, msg) {
    const sys = ensureScoutState(state);
    sys.reportsLog.unshift(`[${state.currentDateStr}] ${msg}`);
    if (sys.reportsLog.length > 35) sys.reportsLog.pop();
    if (Array.isArray(state.newsLog)) {
      state.newsLog.unshift(`[${state.currentDateStr}] 🔍 ${msg}`);
      if (state.newsLog.length > 60) state.newsLog.pop();
    }
  }

  // 每日推進時自動執行國內／海外球探調查並觸發「調査完了」通知
  function dailyScoutTick(state) {
    const sys = ensureScoutState(state);
    const facLvl = state.teams[state.userTeamId]?.finance?.facilityLevel?.scout || 2;
    const facMult = 0.85 + facLvl * 0.12;

    sys.scouts.forEach((sc) => {
      if (Math.random() > 0.42) return; // 並非每天都有報告回傳，模擬真實週期
      const gain = Math.max(3, Math.round(rankToSpeed(sc.evalRank) * facMult * D().randFloat(0.8, 1.4)));

      if (sc.type === 'domestic') {
        const pool = (state.draftPool || []).filter((c) => !c.drafted && c.scoutPct < 100);
        if (pool.length === 0) return;

        // 優先調查重點盯哨（マーク）對象或指派區域候補
        let target = pool.find((c) => c.id === sc.targetId) ||
                     pool.find((c) => sys.markedDraftIds.includes(c.id)) ||
                     pool.find((c) => {
                       const regObj = SCOUT_REGIONS_DOMESTIC.find((r) => r.id === sc.region);
                       return !regObj || regObj.cat === 'ALL' || c.category === regObj.cat;
                     }) ||
                     D().pick(pool);

        if (target) {
          const prev = target.scoutPct;
          target.scoutPct = D().clamp(target.scoutPct + gain, 10, 100);
          if (prev < 100 && target.scoutPct >= 100) {
            pushScoutReport(state, `${sc.name}スカウト：「${target.player.name}（${target.category}）の調査が完了しました！」`);
          }
        }
      } else {
        const fPool = (state.foreignScouting?.candidates || []).filter((c) => !c.signed && c.reportPct < 100);
        if (fPool.length === 0) return;

        let target = fPool.find((c) => c.id === sc.targetId) ||
                     fPool.find((c) => c.region === sc.region) ||
                     D().pick(fPool);

        if (target) {
          const prev = target.reportPct;
          target.reportPct = D().clamp(target.reportPct + gain, 10, 100);
          if (prev < 60 && target.reportPct >= 60) {
            pushScoutReport(state, `${sc.name}スカウト：${target.player.name} の詳細能力レポートが届きました（調査率${target.reportPct}%）`);
          } else if (prev < 100 && target.reportPct >= 100) {
            pushScoutReport(state, `${sc.name}スカウト：「${target.player.name}（${target.regionLabel}）の調査が完了しました！」`);
          }
        }
      }
    });
  }

  // 切換選秀重點盯哨名單（マーク選手，最多 6 人）
  function toggleMarkDraft(state, draftId) {
    const sys = ensureScoutState(state);
    const idx = sys.markedDraftIds.indexOf(draftId);
    if (idx >= 0) {
      sys.markedDraftIds.splice(idx, 1);
    } else {
      if (sys.markedDraftIds.length >= 6) sys.markedDraftIds.shift();
      sys.markedDraftIds.push(draftId);
      const cand = (state.draftPool || []).find((c) => c.id === draftId);
      const domScout = sys.scouts.find((s) => s.type === 'domestic');
      if (cand && domScout) {
        domScout.targetId = draftId;
        pushScoutReport(state, `${domScout.name}スカウトに「${cand.player.name}」の密着マークを指示しました。`);
      }
    }
  }

  // 指派球探負責地區或特定選手
  function assignScoutRegion(state, scoutId, region) {
    const sys = ensureScoutState(state);
    const sc = sys.scouts.find((s) => s.id === scoutId);
    if (sc) {
      sc.region = region;
      sc.targetId = null;
    }
  }

  // 執行選秀指名（含第1巡目多隊競合抽籤機制）
  function executeDraftPickWithLottery(state, draftId) {
    const cand = (state.draftPool || []).find((x) => x.id === draftId);
    const myTeam = state.teams[state.userTeamId];
    if (!cand || cand.drafted) return { ok: false, msg: '此候補已被指名。' };
    if (myTeam.roster.length >= 70) return { ok: false, msg: '支配下已達 70 人上限！' };

    const fin = myTeam.finance;
    if (fin && fin.funds < cand.contractBonus) {
      return { ok: false, msg: `球團資金不足（需要契約金 ${cand.contractBonus.toLocaleString()} P）` };
    }

    const round = state.draftRound || 1;
    const cpuTeams = Object.values(state.teams).filter((t) => t.id !== myTeam.id);

    // 第1巡目且潛力上限 >= 80 時，觸發多隊競合抽籤！
    let rivalTeams = [];
    if (round === 1 && cand.potMax >= 80) {
      const wantChance = cand.potMax >= 88 ? 0.36 : 0.22;
      rivalTeams = cpuTeams.filter(() => Math.random() < wantChance).slice(0, 4);
    }

    const sys = ensureScoutState(state);
    const allBidders = [myTeam, ...rivalTeams];
    const winnerTeam = allBidders[Math.floor(Math.random() * allBidders.length)];

    if (rivalTeams.length > 0) {
      const names = allBidders.map((t) => t.shortName).join('・');
      if (winnerTeam.id === myTeam.id) {
        if (fin) { fin.funds -= cand.contractBonus; state.funds = fin.funds; }
        cand.drafted = true;
        cand.draftedBy = myTeam.shortName;
        cand.draftRound = round;
        cand.player.teamId = myTeam.id;
        myTeam.roster.push(cand.player);
        sys.lastLotteryResult = `🎉【1巡目競合抽選】${names} の${allBidders.length}球団競合の結果、${myTeam.shortName}が交渉権獲得！`;
        pushScoutReport(state, sys.lastLotteryResult);
      } else {
        // 抽籤落敗：由勝出球團簽下，玩家維持第1巡外れ1位重新指名權利
        cand.drafted = true;
        cand.draftedBy = winnerTeam.shortName;
        cand.draftRound = round;
        cand.player.teamId = winnerTeam.id;
        winnerTeam.roster.push(cand.player);
        sys.lastLotteryResult = `💦【1巡目抽選外れ】${names} の競合の結果、${winnerTeam.shortName}が交渉権獲得。外れ1位を再指名してください！`;
        pushScoutReport(state, sys.lastLotteryResult);
        return { ok: true, lotteryLost: true, msg: sys.lastLotteryResult };
      }
    } else {
      // 單獨指名成功
      if (fin) { fin.funds -= cand.contractBonus; state.funds = fin.funds; }
      cand.drafted = true;
      cand.draftedBy = myTeam.shortName;
      cand.draftRound = round;
      cand.player.teamId = myTeam.id;
      myTeam.roster.push(cand.player);
      sys.lastLotteryResult = round === 1
        ? `✅【1巡目単独指名】${myTeam.shortName} が ${cand.player.name} の交渉権を単独獲得！`
        : null;
      pushScoutReport(state, `ドラフト第${round}巡目：${myTeam.shortName} 指名 ${cand.player.name}（${cand.category}）。`);
    }

    // 其餘尚未在本輪指名的 CPU 球團完成本輪指名
    const alreadyPickedNames = new Set([myTeam.shortName, ...rivalTeams.map((t) => t.shortName)]);
    cpuTeams.filter((t) => !alreadyPickedNames.has(t.shortName)).forEach((cpuTeam) => {
      const avail = (state.draftPool || []).filter((x) => !x.drafted).sort((a, b) => b.potMax - a.potMax);
      const pickCand = avail[D().randInt(0, Math.min(2, avail.length - 1))];
      if (pickCand) {
        pickCand.drafted = true;
        pickCand.draftedBy = cpuTeam.shortName;
        pickCand.draftRound = round;
        pickCand.player.teamId = cpuTeam.id;
        cpuTeam.roster.push(pickCand.player);
      }
    });

    state.draftRound = round + 1;
    return { ok: true, lotteryLost: false };
  }

  // 新外國人報價談判（offerTier: 'low' 90% / 'fair' 100% / 'high' 115%）
  function negotiateForeignPlayer(state, candId, offerTier = 'fair') {
    const sys = ensureScoutState(state);
    const cand = (state.foreignScouting?.candidates || []).find((x) => x.id === candId);
    const team = state.teams[state.userTeamId];
    if (!cand || cand.signed) return { ok: false, msg: '此選手已完成簽約。' };
    if (team.roster.length >= 70) return { ok: false, msg: '支配下已達 70 人上限！' };

    const foreignScout = sys.scouts.find((s) => s.type === 'foreign' && s.region === cand.region) ||
                         sys.scouts.find((s) => s.type === 'foreign');
    const negoMult = foreignScout ? rankToNegoDiscount(foreignScout.negoRank) : 1.0;

    const offerRatio = offerTier === 'low' ? 0.88 : offerTier === 'high' ? 1.15 : 1.0;
    const finalSalary = Math.max(3000, Math.round(cand.askSalary * offerRatio * negoMult));

    const fin = team.finance;
    if (fin && fin.funds < finalSalary) {
      return { ok: false, msg: `球團資金不足（需要 ${finalSalary.toLocaleString()} P）` };
    }

    // 談判成功率計算（海外球探交渉力高可壓低價格仍簽下）
    const baseProb = offerTier === 'low' ? 0.42 : offerTier === 'high' ? 0.96 : 0.78;
    const scoutBonus = foreignScout ? ({ S: 0.22, A: 0.16, B: 0.10, C: 0.04, D: 0 }[foreignScout.negoRank] || 0.05) : 0.05;
    const successProb = D().clamp(baseProb + scoutBonus, 0.25, 0.99);

    if (Math.random() > successProb) {
      cand.askSalary = Math.round(cand.askSalary * 1.06);
      const msg = `${cand.player.name} 認為條件未達預期，拒絕了本次報價（希望年俸上調至 ${cand.askSalary.toLocaleString()}P）。`;
      pushScoutReport(state, msg);
      return { ok: false, msg };
    }

    if (fin) {
      fin.funds -= finalSalary;
      state.funds = fin.funds;
    }
    cand.signed = true;
    cand.player.teamId = team.id;
    cand.player.salary = finalSalary;
    team.roster.push(cand.player);
    global.PawaSim.ensureTeamLineups(team);

    const msg = `新外国人契約成立！${foreignScout ? foreignScout.name + 'スカウト交渉成功，' : ''}${cand.player.name} 以年俸 ${finalSalary.toLocaleString()}P 加盟 ${team.shortName}！`;
    pushScoutReport(state, msg);
    return { ok: true, msg };
  }

  // 渲染完整「スカウト（國內／海外球探・新外國人交渉・選秀重點盯哨）」面板
  function renderScoutWorkspace(state) {
    const sys = ensureScoutState(state);
    const sub = sys.activeSubTab || 'foreign';
    const team = state.teams[state.userTeamId];
    const domScouts = sys.scouts.filter((s) => s.type === 'domestic');
    const forScouts = sys.scouts.filter((s) => s.type === 'foreign');
    const cands = state.foreignScouting?.candidates || [];
    const selFor = cands.find((c) => c.id === sys.selectedForeignId) || cands[0];

    const topTabs = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="pawa-ctrl-btn ${sub === 'foreign' ? 'primary' : ''}" data-action="sc-subtab" data-tab="foreign">🌎 新外国人探索・交渉 (${cands.filter((x) => !x.signed).length})</button>
          <button class="pawa-ctrl-btn ${sub === 'domestic' ? 'primary' : ''}" data-action="sc-subtab" data-tab="domestic">🎯 ドラフト重点マーク選手 (${sys.markedDraftIds.length}/6)</button>
          <button class="pawa-ctrl-btn ${sub === 'staff' ? 'primary' : ''}" data-action="sc-subtab" data-tab="staff">🕵 スカウト陣配置・報告履歴 (${sys.scouts.length}名)</button>
        </div>
        <div style="font-weight:900;color:#b45309;">所持金：${(state.funds || 0).toLocaleString()} P</div>
      </div>
    `;

    // ---- 1. 新外國人探索與談判 ----
    if (sub === 'foreign') {
      const stageLabel = (pct) => pct >= 100 ? '調査完了 (100%)' : pct >= 60 ? `詳細判明 (${pct}%)` : `初期視察 (${pct}%)`;
      return `${topTabs}
        <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">
          ${SCOUT_REGIONS_FOREIGN.map((r) => `
            <button class="pawa-ctrl-btn blue" data-action="foreign-dispatch" data-region="${r.id}">✈ ${r.label} 派遣 (${r.cost.toLocaleString()}P)</button>
          `).join('')}
          <button class="pawa-ctrl-btn primary" data-action="foreign-dispatch" data-region="ALL">🌐 全球聯合探索 (12,000P)</button>
        </div>

        <div class="draft-split-layout">
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(275px,1fr));gap:8px;">
            ${cands.map((c) => {
              const p = c.player;
              const isSel = selFor && selFor.id === c.id;
              const tier1Hide = c.reportPct < 45;
              const tier2Hide = c.reportPct < 80;
              const preview = p.isPitcher
                ? `均速 ${tier1Hide ? '???' : p.pitching.avgVelocity + 'km'} / 制球 ${tier2Hide ? '?' : D().getRank(p.pitching.control)} / 體力 ${tier2Hide ? '?' : D().getRank(p.pitching.stamina)}`
                : `ミ ${tier2Hide ? '?' : D().getRank(p.batting.contact)} / パ ${tier1Hide ? '?' : D().getRank(p.batting.power)} / 巧 ${tier2Hide ? '?' : D().getRank(p.batting.takuda)} / 選 ${tier2Hide ? '?' : D().getRank(p.batting.eye)}`;
              return `
                <div class="pawa-box" style="${isSel ? 'border:3px solid #f97316;' : ''}${c.signed ? 'opacity:0.48;' : ''};cursor:pointer;" data-action="sc-select-foreign" data-cid="${c.id}">
                  <div class="pawa-box-head" style="background:${c.reportPct >= 100 ? '#15803d' : '#1e40af'};">
                    <span>${p.name}</span>
                    <span>${stageLabel(c.reportPct)}</span>
                  </div>
                  <div class="pawa-box-body">
                    <div class="mini-stat-row">
                      <span><span class="pos-tag ${p.isPitcher ? 'pos-P' : 'pos-OF'}">${D().POS_LABEL_JA[p.mainPos]}</span> ${p.age}歳・${c.regionLabel}</span>
                      <span style="color:#b45309;">${c.askSalary.toLocaleString()}P</span>
                    </div>
                    <div class="mini-stat-row"><span>能力</span><span>${preview}</span></div>
                    <div style="font-size:11px;color:#334155;margin-top:4px;font-weight:700;">${c.scoutNote}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div>
            ${selFor ? `
              <div class="mini-card">
                <div class="mini-card-top">
                  <span class="nameplate ${selFor.player.isPitcher ? 'pos-P' : 'pos-OF'}" data-action="open-player" data-pid="${selFor.player.id}">${selFor.player.name}</span>
                  <span class="army-tag ${selFor.reportPct >= 100 ? 'army-1' : 'army-2'}">${stageLabel(selFor.reportPct)}</span>
                </div>
                <div class="mini-stat-row"><span>出身ルート</span><span>${selFor.regionLabel}</span></div>
                <div class="mini-stat-row"><span>希望年俸</span><span style="color:#b45309;">${selFor.askSalary.toLocaleString()} P</span></div>
                <div class="mini-stat-row"><span>調査度</span><span>${selFor.reportPct >= 80 ? '球種・特能まで完全判明' : '追加調査で詳細数値を解放'}</span></div>
                <div style="font-size:12px;background:#eff6ff;padding:6px 8px;border-radius:6px;margin:6px 0;font-weight:800;color:#1e3a8a;">
                  📝 ${selFor.scoutNote}
                </div>
                ${selFor.signed
                  ? `<div style="text-align:center;font-weight:900;color:#15803d;padding:8px;">✅ 已加盟 ${team.shortName}</div>`
                  : `
                    <button class="pawa-ctrl-btn blue" style="width:100%;justify-content:center;margin-bottom:6px;" data-action="foreign-investigate" data-cid="${selFor.id}">🔍 派遣密着追加調査 (3,000P)</button>
                    <div class="role-group-label">合約報價談判（受海外球探交渉力加成）</div>
                    <div style="display:flex;flex-direction:column;gap:5px;">
                      <button class="pawa-ctrl-btn" style="justify-content:center;" data-action="sc-nego-foreign" data-cid="${selFor.id}" data-tier="low">💰 壓價報價 (約88%・低成功率)</button>
                      <button class="pawa-ctrl-btn primary" style="justify-content:center;" data-action="sc-nego-foreign" data-cid="${selFor.id}" data-tier="fair">🤝 標準誠意報價 (100%)</button>
                      <button class="pawa-ctrl-btn danger" style="animation:none;justify-content:center;" data-action="sc-nego-foreign" data-cid="${selFor.id}" data-tier="high">🔥 破格全力搶人 (115%・高機率成交)</button>
                    </div>
                  `}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }

    // ---- 2. 選秀重點盯哨名單（マーク選手） ----
    if (sub === 'domestic') {
      const pool = (state.draftPool || []).filter((c) => !c.drafted);
      const markedSet = new Set(sys.markedDraftIds);
      return `${topTabs}
        <div class="pawa-box">
          <div class="pawa-box-head"><span>🎯 ドラフト重点マーク選手（勾選後國內球探將每日自動追蹤至 100% 調査完了）</span></div>
          <div class="pawa-box-body" style="max-height:400px;">
            <table class="pawa-table">
              <thead><tr><th>マーク</th><th>選手名</th><th>守</th><th>區分</th><th>調査率</th><th>潛力評估</th><th>経歴</th><th>操作</th></tr></thead>
              <tbody>
                ${pool.map((c) => {
                  const isM = markedSet.has(c.id);
                  return `
                    <tr style="${isM ? 'background:#fef9c3;' : ''}">
                      <td><button class="tiny-action-btn" style="${isM ? 'background:#f97316;color:#fff;' : ''}" data-action="sc-toggle-mark" data-did="${c.id}">${isM ? '★ マーク中' : '☆ 追蹤'}</button></td>
                      <td><span class="nameplate ${c.player.isPitcher ? 'pos-P' : 'pos-IF'}" data-action="open-player" data-pid="${c.player.id}">${c.player.name}</span></td>
                      <td>${D().POS_LABEL_JA[c.player.mainPos]}</td>
                      <td>${c.category} (${c.player.age})</td>
                      <td style="color:${c.scoutPct >= 100 ? '#15803d' : '#1d4ed8'};">${c.scoutPct}% ${c.scoutPct >= 100 ? '完了' : ''}</td>
                      <td>${D().getRank(c.potMin)} ${c.potMin} ～ ${D().getRank(c.potMax)} ${c.potMax}</td>
                      <td style="font-size:11px;">${c.background}</td>
                      <td><button class="tiny-action-btn" style="background:#bae6fd;" data-action="scout-draft" data-did="${c.id}">即時視察</button></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // ---- 3. 球探人員配置與報告履歴 ----
    return `${topTabs}
      <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:10px;">
        <div class="pawa-box">
          <div class="pawa-box-head"><span>🕵 球団スカウト部門（国内 ${domScouts.length}名 / 海外 ${forScouts.length}名）</span></div>
          <div class="pawa-box-body">
            ${sys.scouts.map((sc) => {
              const regions = sc.type === 'domestic' ? SCOUT_REGIONS_DOMESTIC : SCOUT_REGIONS_FOREIGN;
              return `
                <div class="mini-stat-row" style="flex-direction:column;align-items:stretch;gap:4px;padding:7px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span><span class="army-tag ${sc.type === 'domestic' ? 'army-1' : 'army-2'}">${sc.type === 'domestic' ? '国内' : '海外'}</span> <strong>${sc.name}</strong>（${sc.age}歳・${sc.specialty}）</span>
                    <span>調査 ${renderRankBadge(sc.evalRank)} / 交渉 ${renderRankBadge(sc.negoRank)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                    <span>担当エリア：</span>
                    <select class="usage-select" style="max-width:210px;" data-action="sc-assign-region" data-sid="${sc.id}">
                      ${regions.map((r) => `<option value="${r.id}" ${sc.region === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}
                    </select>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
        <div class="pawa-box">
          <div class="pawa-box-head"><span>📨 スカウト調査報告ログ</span></div>
          <div class="pawa-box-body" style="max-height:340px;">
            ${sys.reportsLog.length
              ? sys.reportsLog.map((r) => `<div class="news-item" style="font-size:12px;">${r}</div>`).join('')
              : '<div style="color:#64748b;padding:12px;">推進日程或指派球探後，調查報告將彙整於此。</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // 自動綁定球探互動事件（與 PawaApp 無縫連動）
  let _scoutBound = false;
  function bindScoutEvents() {
    if (_scoutBound) return;
    _scoutBound = true;

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || !global.PawaApp) return;
      const state = global.PawaApp.getState();
      if (!state) return;
      const act = el.dataset.action;
      const sys = ensureScoutState(state);

      const rerender = () => {
        const root = document.getElementById('app') || document.body;
        if (global.PawaUI) root.innerHTML = global.PawaUI.renderApp(state);
      };

      if (act === 'sc-subtab') { sys.activeSubTab = el.dataset.tab; rerender(); return; }
      if (act === 'sc-select-foreign') { sys.selectedForeignId = el.dataset.cid; rerender(); return; }
      if (act === 'sc-toggle-mark') { toggleMarkDraft(state, el.dataset.did); rerender(); return; }
      if (act === 'sc-nego-foreign') {
        const res = negotiateForeignPlayer(state, el.dataset.cid, el.dataset.tier);
        if (!res.ok) alert(res.msg);
        rerender();
        return;
      }
    });

    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || !global.PawaApp) return;
      const state = global.PawaApp.getState();
      if (!state) return;
      if (el.dataset.action === 'sc-assign-region') {
        assignScoutRegion(state, el.dataset.sid, el.value);
        const root = document.getElementById('app') || document.body;
        if (global.PawaUI) root.innerHTML = global.PawaUI.renderApp(state);
      }
    });
  }

  bindScoutEvents();

  global.PawaScout = {
    SCOUT_REGIONS_DOMESTIC,
    SCOUT_REGIONS_FOREIGN,
    createDefaultScouts,
    ensureScoutState,
    dailyScoutTick,
    toggleMarkDraft,
    assignScoutRegion,
    executeDraftPickWithLottery,
    negotiateForeignPlayer,
    renderScoutWorkspace
  };
})(window);
