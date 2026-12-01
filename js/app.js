/* =========================================================
 * js/app.js
 * 主控制器（乾淨完整無語法殘留版）
 * ========================================================= */
(function (global) {
  'use strict';

  const D = () => global.PawaData;
  const S = () => global.PawaSim;
  const UI = () => global.PawaUI;

  let state = null;
  let ffTimer = null;

  const FALLBACK_SURNAMES = [
    '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤',
    '吉田', '山田', '佐々木', '山口', '松本', '井上', '木村', '林', '斎藤', '清水',
    '山崎', '森', '池田', '橋本', '阿部', '石川', '山下', '中島', '石井', '小川',
    '前田', '岡田', '長谷川', '藤田', '後藤', '近藤', '村上', '遠藤', '青木', '坂本'
  ];

  function buildFallbackRoster(teamId) {
    const roster = [];
    const seed = teamId.split('').reduce((s, ch) => s + ch.charCodeAt(0), 0);
    const pickName = (idx) => FALLBACK_SURNAMES[(seed * 5 + idx * 3) % FALLBACK_SURNAMES.length];

    const pSpecs = [
      ...Array.from({ length: 6 }, (_, i) => ({ role: 'SP',    tier: i < 2 ? 'star' : 'regular', first: true })),
      { role: 'SP_RP', tier: 'regular', first: true },
      ...Array.from({ length: 5 }, (_, i) => ({ role: 'RP',    tier: i < 2 ? 'star' : 'regular', first: true })),
      { role: 'CL',    tier: 'star',    first: true },
      ...Array.from({ length: 10 }, (_, i) => ({ role: i < 4 ? 'SP' : 'RP', tier: i < 5 ? 'bench' : 'prospect', first: false }))
    ];
    pSpecs.forEach((sp, idx) => {
      roster.push(D().createPlayer({
        name: pickName(idx) + ['翔', '大', '樹', '朗', '平'][idx % 5],
        teamId, isPitcher: true, mainPos: 'P', roleSlot: sp.role, tier: sp.tier, isFirstTeam: sp.first, number: 11 + idx
      }));
    });

    const bPositions = [
      'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', '1B',
      'C', '2B', 'SS', 'LF', 'CF', 'RF',
      'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', '3B', '2B', 'LF', 'C'
    ];
    bPositions.forEach((pos, idx) => {
      const isFirst = idx < 15;
      const tier = idx < 3 ? 'star' : idx < 10 ? 'regular' : idx < 19 ? 'bench' : 'prospect';
      roster.push(D().createPlayer({
        name: pickName(idx + 24) + ['太', '斗', '也', '真', '輝'][idx % 5],
        teamId, isPitcher: false, mainPos: pos, tier, isFirstTeam: isFirst, number: idx < 9 ? idx + 1 : 35 + idx
      }));
    });

    return roster;
  }

  function createVsRecordMap() {
    const vs = {};
    D().TEAMS_CONFIG.forEach((t) => { vs[t.id] = { w: 0, l: 0, d: 0 }; });
    return vs;
  }

  function buildDefaultCoaches() {
    return [
      { id: 'CO_MGR', name: '球団監督', role: '監督', age: 52, years: 3, salary: 8000, trainRank: 'B', analyzeRank: 'B', style: 'バランス型', teachAbilities: ['ムード○'] },
      { id: 'CO_PIT', name: '投手チーフ', role: '投手コーチ', age: 47, years: 2, salary: 4500, trainRank: 'B', analyzeRank: 'C', style: '本格派育成', teachAbilities: ['キレ○', 'ノビB'] },
      { id: 'CO_BAT', name: '打撃チーフ', role: '打撃コーチ', age: 45, years: 2, salary: 4500, trainRank: 'B', analyzeRank: 'B', style: 'アベレージ型', teachAbilities: ['流し打ち', '広角打法'] },
      { id: 'CO_DEF', name: '守備走塁担当', role: '守備走塁コーチ', age: 44, years: 1, salary: 3500, trainRank: 'C', analyzeRank: 'C', style: '機動力重視', teachAbilities: ['盗塁B', '守備職人'] }
    ];
  }

  function buildSeasonSchedule(year, teamsMap) {
    const clIds = Object.values(teamsMap).filter((t) => t.league === 'CL').map((t) => t.id);
    const plIds = Object.values(teamsMap).filter((t) => t.league === 'PL').map((t) => t.id);
    const weekDays = ['日', '月', '火', '水', '木', '金', '土'];

    const schedule = [];
    const start = new Date(year, 2, 27);
    let seriesSeed = 0;

    const pairLeague = (ids, seed) => {
      const rot = [ids[0], ...ids.slice(1)];
      const shift = seed % (ids.length - 1);
      const rest = rot.slice(1);
      const shifted = [...rest.slice(shift), ...rest.slice(0, shift)];
      const arr = [rot[0], ...shifted];
      const flip = Math.floor(seed / (ids.length - 1)) % 2 === 1;
      return [
        { homeId: flip ? arr[1] : arr[0], awayId: flip ? arr[0] : arr[1] },
        { homeId: flip ? arr[3] : arr[2], awayId: flip ? arr[2] : arr[3] },
        { homeId: flip ? arr[5] : arr[4], awayId: flip ? arr[4] : arr[5] }
      ];
    };

    let gameDaysCount = 0;
    let d = 0;
    while (gameDaysCount < 143 && d < 215) {
      const dt = new Date(start.getTime() + d * 86400000);
      d++;
      const mm = dt.getMonth() + 1;
      const dd = dt.getDate();
      const dow = dt.getDay();
      const dateStr = `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      const label = `${mm}月 ${dd}日 (${weekDays[dow]})`;

      const isAllStar = mm === 7 && dd >= 20 && dd <= 24;
      const isInterleague = (mm === 5 && dd >= 26) || (mm === 6 && dd <= 16);

      if (isAllStar) {
        schedule.push({ dateStr, label, games: [], phase: 'regular', specialLabel: '球宴期間' });
        continue;
      }
      if (dow === 1) {
        seriesSeed++;
        schedule.push({ dateStr, label, games: [], phase: isInterleague ? 'interleague' : 'regular', specialLabel: '移動日' });
        continue;
      }
      if (dow === 5) seriesSeed++;

      let games = [];
      if (isInterleague) {
        const shift = seriesSeed % 6;
        const flip = Math.floor(seriesSeed / 6) % 2 === 1;
        for (let i = 0; i < 6; i++) {
          const c = clIds[i];
          const p = plIds[(i + shift) % 6];
          games.push({ homeId: flip ? p : c, awayId: flip ? c : p, result: null, isInterleague: true });
        }
      } else {
        games = [
          ...pairLeague(clIds, seriesSeed).map((m) => ({ ...m, result: null, isInterleague: false })),
          ...pairLeague(plIds, seriesSeed).map((m) => ({ ...m, result: null, isInterleague: false }))
        ];
      }

      gameDaysCount++;
      schedule.push({ dateStr, label, games, phase: isInterleague ? 'interleague' : 'regular' });
    }
    return schedule;
  }

  function getLeagueStandings(league) {
    return Object.values(state.teams)
      .filter((t) => t.league === league)
      .sort((a, b) => {
        const pa = a.record.w / Math.max(1, a.record.w + a.record.l);
        const pb = b.record.w / Math.max(1, b.record.w + b.record.l);
        return pb - pa || b.record.w - a.record.w;
      });
  }

  function computeSeasonAwards() {
    const calcBestNine = (league) => {
      const pickBest = (posFilter, isP) => {
        const cands = [];
        Object.values(state.teams).filter((t) => t.league === league).forEach((t) => {
          t.roster.forEach((p) => {
            if (isP && p.isPitcher) {
              const ip = p.seasonStats.ipOuts / 3;
              const era = ip > 0 ? (p.seasonStats.er * 9) / ip : 99;
              cands.push({ playerId: p.id, name: p.name, teamId: t.id, score: p.seasonStats.w * 12 + p.seasonStats.sv * 6 + ip * 0.45 - era * 9 });
            } else if (!isP && !p.isPitcher && posFilter(p.mainPos)) {
              const avg = p.seasonStats.ab > 0 ? p.seasonStats.h / p.seasonStats.ab : 0;
              cands.push({ playerId: p.id, name: p.name, teamId: t.id, score: avg * 240 + p.seasonStats.hr * 2.8 + p.seasonStats.rbi * 0.85 + p.seasonStats.h * 0.35 });
            }
          });
        });
        cands.sort((a, b) => b.score - a.score);
        return cands[0] || null;
      };
      return {
        P: pickBest(() => true, true), C: pickBest((pos) => pos === 'C', false),
        '1B': pickBest((pos) => pos === '1B', false), '2B': pickBest((pos) => pos === '2B', false),
        '3B': pickBest((pos) => pos === '3B', false), SS: pickBest((pos) => pos === 'SS', false),
        OF: pickBest((pos) => ['LF', 'CF', 'RF', 'OF'].includes(pos), false)
      };
    };

    const titles = {};
    ['CL', 'PL'].forEach((lg) => {
      const batters = [], pitchers = [];
      Object.values(state.teams).filter((t) => t.league === lg).forEach((t) => {
        t.roster.forEach((p) => {
          if (p.isPitcher) pitchers.push({ p, t });
          else batters.push({ p, t });
        });
      });
      const qualB = batters.filter((x) => x.p.seasonStats.pa >= 200);
      const bPool = qualB.length ? qualB : batters;
      const qualP = pitchers.filter((x) => x.p.seasonStats.ipOuts >= 180);
      const pPool = qualP.length ? qualP : pitchers;
      const topBy = (arr, fn) => [...arr].sort((a, b) => fn(b) - fn(a))[0];

      titles[lg] = {
        bestNine: calcBestNine(lg),
        avgKing: topBy(bPool, (x) => x.p.seasonStats.ab > 0 ? x.p.seasonStats.h / x.p.seasonStats.ab : 0),
        hrKing: topBy(batters, (x) => x.p.seasonStats.hr),
        rbiKing: topBy(batters, (x) => x.p.seasonStats.rbi),
        sbKing: topBy(batters, (x) => x.p.seasonStats.sb),
        eraKing: topBy(pPool, (x) => x.p.seasonStats.ipOuts > 0 ? -((x.p.seasonStats.er * 27) / x.p.seasonStats.ipOuts) : -99),
        winKing: topBy(pitchers, (x) => x.p.seasonStats.w),
        kKing: topBy(pitchers, (x) => x.p.seasonStats.k),
        svKing: topBy(pitchers, (x) => x.p.seasonStats.sv)
      };
    });
    return titles;
  }

  function initPostseason() {
    const cl = getLeagueStandings('CL');
    const pl = getLeagueStandings('PL');
    state.phase = 'cs_first';
    state.postseason = {
      clChampId: cl[0].id, plChampId: pl[0].id,
      csCL: {
        first: { highId: cl[1].id, lowId: cl[2].id, highW: 0, lowW: 0, ties: 0, games: [], winnerId: null },
        final: { highId: cl[0].id, lowId: null, highW: 1, lowW: 0, ties: 0, games: [], winnerId: null }
      },
      csPL: {
        first: { highId: pl[1].id, lowId: pl[2].id, highW: 0, lowW: 0, ties: 0, games: [], winnerId: null },
        final: { highId: pl[0].id, lowId: null, highW: 1, lowW: 0, ties: 0, games: [], winnerId: null }
      },
      japanSeries: { clId: null, plId: null, clW: 0, plW: 0, ties: 0, games: [], winnerId: null }
    };
    pushNews(`例行賽閉幕！セ優勝：${cl[0].shortName} ／ パ優勝：${pl[0].shortName}。CS ファーストステージ開幕！`);
  }

  function advancePostseasonDay() {
    if (!state.postseason) initPostseason();
    const ps = state.postseason;

    if (state.phase === 'cs_first') {
      ['csCL', 'csPL'].forEach((key) => {
        const s = ps[key].first;
        if (s.winnerId) return;
        const res = S().simulateGame(state, state.teams[s.highId], state.teams[s.lowId], { exhibition: true });
        s.games.push(res);
        if (res.winnerId === s.highId) s.highW++;
        else if (res.winnerId === s.lowId) s.lowW++;
        else s.ties++;
        if (s.highW >= 2 || (s.games.length >= 3 && s.highW >= s.lowW)) s.winnerId = s.highId;
        else if (s.lowW >= 2) s.winnerId = s.lowId;
      });
      if (ps.csCL.first.winnerId && ps.csPL.first.winnerId) {
        ps.csCL.final.lowId = ps.csCL.first.winnerId;
        ps.csPL.final.lowId = ps.csPL.first.winnerId;
        state.phase = 'cs_final';
      }
      return;
    }

    if (state.phase === 'cs_final') {
      ['csCL', 'csPL'].forEach((key) => {
        const s = ps[key].final;
        if (s.winnerId) return;
        const res = S().simulateGame(state, state.teams[s.highId], state.teams[s.lowId], { exhibition: true });
        s.games.push(res);
        if (res.winnerId === s.highId) s.highW++;
        else if (res.winnerId === s.lowId) s.lowW++;
        else s.ties++;
        if (s.highW >= 4 || (s.games.length >= 6 && s.highW >= s.lowW)) s.winnerId = s.highId;
        else if (s.lowW >= 4) s.winnerId = s.lowId;
      });
      if (ps.csCL.final.winnerId && ps.csPL.final.winnerId) {
        ps.japanSeries.clId = ps.csCL.final.winnerId;
        ps.japanSeries.plId = ps.csPL.final.winnerId;
        state.phase = 'japan_series';
      }
      return;
    }

    if (state.phase === 'japan_series') {
      const js = ps.japanSeries;
      if (js.winnerId) { state.phase = 'draft'; return; }
      const gIdx = js.games.length;
      const plHome = [0, 1, 5, 6].includes(gIdx);
      const res = S().simulateGame(state, state.teams[plHome ? js.plId : js.clId], state.teams[plHome ? js.clId : js.plId], { exhibition: true, useDH: plHome });
      js.games.push(res);
      if (res.winnerId === js.clId) js.clW++;
      else if (res.winnerId === js.plId) js.plW++;
      else js.ties++;
      if (js.clW >= 4 || js.plW >= 4) {
        js.winnerId = js.clW >= 4 ? js.clId : js.plId;
        const champTeam = state.teams[js.winnerId];
        state.history.champions.unshift({
          year: state.year, japanChampId: js.winnerId, japanChampName: champTeam.name,
          clChampName: state.teams[ps.clChampId].shortName, plChampName: state.teams[ps.plChampId].shortName,
          seriesScore: `${js.clW}勝-${js.plW}敗`
        });
        state.history.awardsByYear.unshift({ year: state.year, awards: computeSeasonAwards() });
        state.phase = 'draft';
        pushNews(`🏆 ${state.year}年 日本一決定！${champTeam.name} 奪下日本大賽總冠軍！`);
      }
    }
  }

  function startInternationalTournament() {
    const allP = [], allB = [];
    Object.values(state.teams).forEach((t) => {
      t.roster.forEach((p) => { if (p.isPitcher) allP.push(p); else allB.push(p); });
    });
    allP.sort((a, b) => b.stars - a.stars);
    allB.sort((a, b) => b.stars - a.stars);
    const samuraiTeam = {
      id: 'JPN', league: 'PL', name: '侍ジャパン', shortName: '日本', code: 'JPN',
      stadium: '東京ドーム', color: '#0f172a', pf: { hr: 1.12, hit: 1.02 },
      roster: [...allP.slice(0, 14), ...allB.slice(0, 14)].map((p) => JSON.parse(JSON.stringify(p))),
      record: { w: 0, l: 0, d: 0 }, lineupDH: [], lineupNoDH: [], rotation: [], rotationIdx: 0
    };
    S().ensureTeamLineups(samuraiTeam);
    state.wbc = {
      active: true, year: state.year, samuraiTeam,
      opponents: [
        { code: 'TWN', name: '台湾代表', tier: 'regular', result: null },
        { code: 'KOR', name: '韓国代表', tier: 'regular', result: null },
        { code: 'MEX', name: 'メキシコ代表', tier: 'star', result: null },
        { code: 'DOM', name: 'ドミニカ代表', tier: 'star', result: null },
        { code: 'USA', name: 'アメリカ代表', tier: 'star', result: null }
      ],
      matchIdx: 0, wins: 0, losses: 0, finished: false, championText: ''
    };
  }

  function playNextWBCMatch() {
    if (!state.wbc || state.wbc.finished) return;
    const wbc = state.wbc;
    const oppDef = wbc.opponents[wbc.matchIdx];
    if (!oppDef) { wbc.finished = true; return; }
    const oppRoster = Array.from({ length: 22 }, (_, i) => D().createPlayer({
      name: `${oppDef.code}選手${i + 1}`, teamId: oppDef.code, isPitcher: i < 10,
      mainPos: i < 10 ? 'P' : ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', '1B', '2B', '3B', 'CF'][i - 10],
      roleSlot: i < 4 ? 'SP' : (i < 10 ? 'RP' : 'POS'),
      tier: i % 3 === 0 ? oppDef.tier : 'regular', isFirstTeam: true
    }));
    const oppTeam = {
      id: oppDef.code, league: 'PL', name: oppDef.name, shortName: oppDef.name, code: oppDef.code,
      stadium: '東京ドーム', color: '#1e3a8a', pf: { hr: 1.08, hit: 1.02 },
      roster: oppRoster, record: { w: 0, l: 0, d: 0 }, lineupDH: [], lineupNoDH: [], rotation: [], rotationIdx: 0
    };
    S().ensureTeamLineups(oppTeam);
    const res = S().simulateGame(state, wbc.samuraiTeam, oppTeam, { exhibition: true, useDH: true });
    oppDef.result = res;
    if (res.winnerId === 'JPN') wbc.wins++; else wbc.losses++;
    wbc.matchIdx++;
    if (wbc.matchIdx >= wbc.opponents.length) {
      wbc.finished = true;
      wbc.championText = res.winnerId === 'JPN' ? '🏆 侍ジャパン 世界一達成！' : `🥈 侍ジャパン 準優勝（${wbc.wins}勝${wbc.losses}敗）`;
    }
  }

  function proceedToNextSeason() {
    const nextYear = state.year + 1;
    Object.values(state.teams).forEach((t) => {
      const kept = [];
      t.roster.forEach((p) => {
        if (!p.careerStats) p.careerStats = D().createEmptyStats();
        Object.keys(p.seasonStats).forEach((k) => { p.careerStats[k] = (p.careerStats[k] || 0) + (p.seasonStats[k] || 0); });
        p.seasonStats = D().createEmptyStats();
        p.age += 1;
        p.yearsPro = (p.yearsPro || 1) + 1;
        p.fatigue = 0;
        p.condition = 3;
        S().applyPractice(p, 'auto', p.age <= 25 ? 1.3 : 0.6);
        if (t.id !== state.userTeamId && p.age >= 38 && Math.random() < 0.55) return;
        kept.push(p);
      });
      t.roster = kept;
      t.record = { w: 0, l: 0, d: 0 };
      t.interleagueRecord = { w: 0, l: 0, d: 0 };
      t.vsRecord = createVsRecordMap();
      t.rotationIdx = 0;
      if (t.finance) {
        const payroll = t.roster.reduce((s, p) => s + (p.salary || 0), 0);
        t.finance.expenses = { payroll, operations: 0, facility: 0, scouting: 0 };
        t.finance.revenue = { ticket: 0, merch: 0, broadcast: 440000, sponsor: 380000 };
        t.finance.attendanceTotal = 0;
        t.finance.homeGamesPlayed = 0;
        t.finance.funds = Math.max(500000, t.finance.funds + 820000 - payroll);
      }
      S().ensureTeamLineups(t);
    });

    state.year = nextYear;
    state.schedule = buildSeasonSchedule(nextYear, state.teams);
    state.dayIndex = 0;
    state.currentDateStr = state.schedule[0].dateStr;
    state.phase = 'regular';
    state.postseason = null;
    state.wbc = null;
    state.draftPool = global.PawaScoutingDraft.buildDraftPool(nextYear);
    state.draftRound = 1;
    state.faPool = global.PawaScoutingDraft.buildFaPool(state.teams);
    state.freeAgents = global.PawaScoutingDraft.buildFreeAgentMarket();
    state.foreignScouting = { region: 'ALL', candidates: global.PawaScoutingDraft.buildForeignScoutPool('ALL') };
    state.funds = state.teams[state.userTeamId].finance.funds;
    state.activePanel = 'camp';
    pushNews(`🌸 ${nextYear}年 春季キャンプ開幕！`);
  }

  function createNewGame(year = 2026) {
    const teams = {};
    D().TEAMS_CONFIG.forEach((cfg) => {
      let roster = null;
      if (global.PawaRealRosters && typeof global.PawaRealRosters.getTeamRoster === 'function') {
        roster = global.PawaRealRosters.getTeamRoster(cfg.id);
      }
      if (!roster || roster.length === 0) roster = buildFallbackRoster(cfg.id);
      const finance = global.PawaClubOps ? global.PawaClubOps.createEmptyFinance(roster) : { funds: 9850000 };
      teams[cfg.id] = {
        ...cfg, roster,
        record: { w: 0, l: 0, d: 0 },
        interleagueRecord: { w: 0, l: 0, d: 0 },
        vsRecord: createVsRecordMap(),
        finance,
        lineupDH: [], lineupNoDH: [], rotation: [], rotationIdx: 0
      };
      S().ensureTeamLineups(teams[cfg.id]);
    });

    const schedule = buildSeasonSchedule(year, teams);
    const userTeamId = 'E';
    const nextState = {
      year, userTeamId,
      funds: teams[userTeamId].finance.funds,
      dayIndex: 0,
      currentDateStr: schedule[0].dateStr,
      lastMonthSettled: 3,
      phase: 'regular',
      isSimulating: false,
      ffTargetLabel: '',
      activePanel: null,
      selectedPlayerId: null,
      swapLineupIdx: null,
      lineupMode: teams[userTeamId].league === 'PL' ? 'DH' : 'NODH',
      campFilter: 'pitcher',
      campSubTab: 'basic',
      recordsUI: { kind: 'batter', league: 'ALL', mode: 'detail', sortKey: 'avg', subView: 'hub' },
      draftFilter: 'ALL',
      draftRound: 1,
      contractTab: 'salary',
      faSubTab: 'fa',
      tradeUI: { partnerId: 'H', offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 },
      teamSettings: { buntFreq: '標準', stealFreq: '標準', pitcherHook: '標準', pinchHit: '標準' },
      modalPlayerId: null,
      modalTab: 'ability',
      showFFModal: false,
      teams, schedule,
      postseason: null, wbc: null,
      draftPool: global.PawaScoutingDraft ? global.PawaScoutingDraft.buildDraftPool(year) : [],
      faPool: global.PawaScoutingDraft ? global.PawaScoutingDraft.buildFaPool(teams) : [],
      freeAgents: global.PawaScoutingDraft ? global.PawaScoutingDraft.buildFreeAgentMarket() : [],
      foreignScouting: { region: 'ALL', candidates: global.PawaScoutingDraft ? global.PawaScoutingDraft.buildForeignScoutPool('ALL') : [] },
      coaches: buildDefaultCoaches(),
      history: { champions: [], awardsByYear: [], hallOfFame: [], playerAlbum: [] },
      newsLog: [`［${year}年3月27日］ペナントレース開幕！`]
    };
    if (global.PawaScout && typeof global.PawaScout.ensureScoutState === 'function') {
      global.PawaScout.ensureScoutState(nextState);
    }
    return nextState;
  }

  function pushNews(msg) {
    state.newsLog.unshift(`[${state.currentDateStr}] ${msg}`);
    if (state.newsLog.length > 60) state.newsLog.pop();
  }

  function advanceOneDay() {
    if (['cs_first', 'cs_final', 'japan_series'].includes(state.phase)) {
      advancePostseasonDay();
      return state.phase !== 'draft';
    }
    if (state.phase === 'draft' || state.phase === 'offseason') {
      pushNews('目前已進入休季流程，請點擊「邁入新球季」。');
      stopFastForward();
      return false;
    }
    if (state.dayIndex >= state.schedule.length) {
      initPostseason();
      return true;
    }

    const day = state.schedule[state.dayIndex];
    state.currentDateStr = day.dateStr;
    state.phase = day.phase || 'regular';

    const curMonth = Number(day.dateStr.split('-')[1]);
    if (curMonth !== state.lastMonthSettled && global.PawaClubOps) {
      global.PawaClubOps.recordMonthlyLedger(state, `${state.year}/${state.lastMonthSettled}月`);
      state.lastMonthSettled = curMonth;
    }

    day.games.forEach((g) => {
      if (g.result) return;
      const home = state.teams[g.homeId];
      const away = state.teams[g.awayId];
      const res = S().simulateGame(state, home, away);
      g.result = res;
      if (!res) return;

      if (res.winnerId === home.id) {
        home.vsRecord[away.id].w++; away.vsRecord[home.id].l++;
        if (g.isInterleague) { home.interleagueRecord.w++; away.interleagueRecord.l++; }
      } else if (res.winnerId === away.id) {
        away.vsRecord[home.id].w++; home.vsRecord[away.id].l++;
        if (g.isInterleague) { away.interleagueRecord.w++; home.interleagueRecord.l++; }
      } else {
        home.vsRecord[away.id].d++; away.vsRecord[home.id].d++;
        if (g.isInterleague) { home.interleagueRecord.d++; away.interleagueRecord.d++; }
      }

      if (global.PawaClubOps) global.PawaClubOps.processHomeGameFinance(home, away, res, day.dateStr);
      if (g.homeId === state.userTeamId || g.awayId === state.userTeamId) {
        pushNews(`${home.shortName} ${res.homeScore} - ${res.awayScore} ${away.shortName}（${res.stadium}・最速${res.maxVeloSeen}km/h）`);
      }
    });

    state.funds = state.teams[state.userTeamId].finance.funds;
    if (global.PawaScout && typeof global.PawaScout.dailyScoutTick === 'function') {
      global.PawaScout.dailyScoutTick(state);
    } else if (global.PawaScoutingDraft) {
      global.PawaScoutingDraft.tickForeignScouting(state);
    }

    S().dailyRecovery(state);
    state.dayIndex += 1;
    if (state.schedule[state.dayIndex]) {
      state.currentDateStr = state.schedule[state.dayIndex].dateStr;
    } else {
      initPostseason();
    }
    return true;
  }

  function stopFastForward() {
    if (ffTimer) { clearInterval(ffTimer); ffTimer = null; }
    state.isSimulating = false;
    state.ffTargetLabel = '';
    render();
  }

  function startFastForward(opts = {}) {
    stopFastForward();
    state.isSimulating = true;
    state.activePanel = null;
    state.showFFModal = false;
    state.ffTargetLabel = opts.label || (opts.days ? `${opts.days}日間` : '目標日');
    let remaining = opts.days || 999;
    render();

    ffTimer = setInterval(() => {
      const ok = advanceOneDay();
      remaining--;
      render();
      const hitTarget = opts.targetId && S().shouldStopFastForward(state, opts.targetId, opts);
      if (!ok || remaining <= 0 || hitTarget) {
        if (hitTarget) pushNews(`早送り目標達成：「${state.ffTargetLabel}」已自動停止。`);
        stopFastForward();
      }
    }, 80);
  }

  function render() {
    const root = document.getElementById('app') || document.body;
    root.innerHTML = UI().renderApp(state);
  }

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const act = el.dataset.action;

      if (act === 'close-modal-bg') {
        if (e.target !== el) return;
        state.modalPlayerId = null; state.showFFModal = false; render(); return;
      }
      if (act === 'stop-ff') { stopFastForward(); return; }
      if (act === 'step-day') { advanceOneDay(); render(); return; }
      if (act === 'start-ff') { startFastForward({ days: Number(el.dataset.days) || 7 }); return; }
      if (act === 'open-ff-menu') { state.showFFModal = true; render(); return; }
      if (act === 'exec-ff-target') {
        startFastForward({
          targetId: el.dataset.target, label: el.dataset.label,
          targetDate: document.getElementById('ff-date-input')?.value,
          starterId: document.getElementById('ff-starter-select')?.value
        });
        return;
      }
      if (act === 'open-panel') {
        if (state.isSimulating) return;
        state.activePanel = state.activePanel === el.dataset.panel ? null : el.dataset.panel;
        state.swapLineupIdx = null; render(); return;
      }
      if (act === 'close-panel') { state.activePanel = null; render(); return; }
      if (act === 'close-modal') { state.modalPlayerId = null; state.showFFModal = false; render(); return; }
      if (act === 'open-player') { e.stopPropagation(); state.modalPlayerId = el.dataset.pid; state.modalTab = el.dataset.tab || 'ability'; render(); return; }
      if (act === 'modal-tab') { state.modalTab = el.dataset.tab; render(); return; }
      if (act === 'select-player') { state.selectedPlayerId = el.dataset.pid; render(); return; }

      if (act === 'toggle-album') {
        const pid = el.dataset.pid;
        const alb = state.history.playerAlbum;
        const idx = alb.findIndex((x) => x.id === pid);
        if (idx >= 0) alb.splice(idx, 1);
        else {
          const p = state.teams[state.userTeamId].roster.find((x) => x.id === pid);
          if (p) alb.unshift({ id: p.id, name: p.name, pos: p.mainPos, year: state.year, stars: p.stars, snapshot: JSON.parse(JSON.stringify(p)) });
        }
        render(); return;
      }

      if (act === 'toggle-army') {
        e.stopPropagation();
        const team = state.teams[state.userTeamId];
        const p = team.roster.find((x) => x.id === el.dataset.pid);
        if (!p) return;
        if (p.locked) { alert('此選手已設定ロック鎖定。'); return; }
        const count1 = team.roster.filter((x) => x.isFirstTeam).length;
        if (!p.isFirstTeam && count1 >= 29) { alert('1軍登錄名額已滿（29名上限）。'); return; }
        p.isFirstTeam = !p.isFirstTeam;
        if (!p.isFirstTeam) {
          team.lineupDH = team.lineupDH.filter((id) => id !== p.id);
          team.lineupNoDH = team.lineupNoDH.filter((id) => id !== p.id);
          team.rotation = team.rotation.filter((id) => id !== p.id);
        }
        S().ensureTeamLineups(team); render(); return;
      }
      if (act === 'toggle-lock') {
        e.stopPropagation();
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) p.locked = !p.locked;
        render(); return;
      }
      if (act === 'set-lineup-mode') { state.lineupMode = el.dataset.mode; state.swapLineupIdx = null; render(); return; }
      if (act === 'auto-lineup') {
        const team = state.teams[state.userTeamId];
        team.lineupDH = []; team.lineupNoDH = []; S().ensureTeamLineups(team); render(); return;
      }
      if (act === 'pick-swap-slot') { e.stopPropagation(); const idx = Number(el.dataset.idx); state.swapLineupIdx = state.swapLineupIdx === idx ? null : idx; render(); return; }
      if (act === 'exec-swap-lineup') {
        e.stopPropagation();
        const team = state.teams[state.userTeamId];
        const arr = state.lineupMode === 'DH' ? team.lineupDH : team.lineupNoDH;
        const pid = el.dataset.pid;
        if (state.swapLineupIdx !== null && state.swapLineupIdx !== undefined) {
          const ex = arr.indexOf(pid);
          if (ex >= 0) { const tmp = arr[state.swapLineupIdx]; arr[state.swapLineupIdx] = pid; arr[ex] = tmp; }
          else arr[state.swapLineupIdx] = pid;
          state.swapLineupIdx = null;
        }
        render(); return;
      }

      if (act === 'set-camp-filter') { state.campFilter = el.dataset.filter; state.selectedPlayerId = null; render(); return; }
      if (act === 'set-camp-subtab') { state.campSubTab = el.dataset.tab; render(); return; }
      if (act === 'set-practice') {
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) p.practiceMenu = el.dataset.menu;
        render(); return;
      }
      if (act === 'run-camp') {
        const team = state.teams[state.userTeamId];
        const trainLvl = team.finance?.facilityLevel?.training || 2;
        const coachBoost = 1 + (state.coaches.length * 0.06) + (trainLvl - 2) * 0.08;
        team.roster.forEach((p) => S().applyPractice(p, p.practiceMenu, coachBoost));
        pushNews(`🔥 ${team.shortName} 完成特訓結算！`); render(); return;
      }

      if (act === 'rec-filter') {
        state.recordsUI[el.dataset.field] = el.dataset.val;
        if (el.dataset.field === 'kind') state.recordsUI.sortKey = el.dataset.val === 'batter' ? 'avg' : 'era';
        render(); return;
      }

      if (act === 'postseason-step') { advancePostseasonDay(); render(); return; }
      if (act === 'postseason-all') {
        let guard = 0;
        while (['cs_first', 'cs_final', 'japan_series'].includes(state.phase) && guard < 30) { advancePostseasonDay(); guard++; }
        render(); return;
      }
      if (act === 'wbc-start') { startInternationalTournament(); render(); return; }
      if (act === 'wbc-next') { playNextWBCMatch(); render(); return; }
      if (act === 'wbc-sim-all') {
        if (!state.wbc) startInternationalTournament();
        while (!state.wbc.finished) playNextWBCMatch();
        render(); return;
      }
      if (act === 'next-season') {
        if (confirm(`確認結束 ${state.year} 年球季並進入 ${state.year + 1} 年春訓？`)) { proceedToNextSeason(); render(); }
        return;
      }

      if (act === 'foreign-dispatch') {
        const region = el.dataset.region || 'ALL';
        if (global.PawaClubOps && !global.PawaClubOps.spendFunds(state, 12000)) return;
        state.teams[state.userTeamId].finance.expenses.scouting += 12000;
        state.foreignScouting = { region, candidates: global.PawaScoutingDraft.buildForeignScoutPool(region) };
        pushNews(`海外スカウト派遣完成（${region}）！`); render(); return;
      }
      if (act === 'foreign-investigate') {
        const c = state.foreignScouting.candidates.find((x) => x.id === el.dataset.cid);
        if (c && !c.signed && (!global.PawaClubOps || global.PawaClubOps.spendFunds(state, 3000))) {
          state.teams[state.userTeamId].finance.expenses.scouting += 3000;
          c.reportPct = D().clamp(c.reportPct + 35, 10, 100);
          render();
        }
        return;
      }
      if (act === 'foreign-sign') {
        if (global.PawaScout) {
          const res = global.PawaScout.negotiateForeignPlayer(state, el.dataset.cid, 'fair');
          if (!res.ok) alert(res.msg);
          render();
        }
        return;
      }

      if (act === 'upgrade-facility') {
        if (global.PawaClubOps && global.PawaClubOps.upgradeFacility(state, el.dataset.key)) {
          pushNews(`🏟 球團設施升級完成！`); render();
        }
        return;
      }
      if (act === 'adjust-ticket') {
        if (global.PawaClubOps) global.PawaClubOps.adjustTicketPrice(state, Number(el.dataset.delta));
        render(); return;
      }

      if (act === 'draft-filter') { state.draftFilter = el.dataset.val; render(); return; }
      if (act === 'refresh-draft') { state.draftPool = global.PawaScoutingDraft.buildDraftPool(state.year); state.draftRound = 1; render(); return; }
      if (act === 'scout-draft') {
        const c = state.draftPool.find((x) => x.id === el.dataset.did);
        if (c && (!global.PawaClubOps || global.PawaClubOps.spendFunds(state, 1500))) {
          c.scoutPct = D().clamp(c.scoutPct + 35, 10, 100);
          render();
        }
        return;
      }
      if (act === 'pick-draft') {
        if (global.PawaScout) {
          const res = global.PawaScout.executeDraftPickWithLottery(state, el.dataset.did);
          if (!res.ok) { alert(res.msg); return; }
          if (res.lotteryLost) alert(res.msg);
          render();
        }
        return;
      }

      if (act === 'contract-tab') { state.contractTab = el.dataset.tab; render(); return; }
      if (act === 'contract-renew' || act === 'contract-multi') {
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) {
          p.salary = Math.round(Number(el.dataset.want) * (act === 'contract-multi' ? 1.12 : 1.0));
          pushNews(`契約更改：${p.name} 年俸 ${p.salary.toLocaleString()}P。`); render();
        }
        return;
      }
      if (act === 'contract-retain') {
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) { p.salary = Math.max(2000, Math.round(p.salary * 0.8)); pushNews(`引退慰留成功：${p.name} 再戰一年！`); render(); }
        return;
      }
      if (act === 'contract-release') {
        const team = state.teams[state.userTeamId];
        const idx = team.roster.findIndex((x) => x.id === el.dataset.pid);
        if (idx >= 0) {
          const [removed] = team.roster.splice(idx, 1);
          state.freeAgents.unshift({ id: `FREE_${Date.now().toString(36)}`, player: removed, status: '自由契約', prevSalary: removed.salary, askSalary: Math.max(600, Math.round(removed.salary * 0.65)), signed: false });
          S().ensureTeamLineups(team); render();
        }
        return;
      }
      if (act === 'contract-convert') {
        const team = state.teams[state.userTeamId];
        const role = el.dataset.role || '打撃コーチ';
        const idx = team.roster.findIndex((x) => x.id === el.dataset.pid);
        if (idx >= 0) {
          const [p] = team.roster.splice(idx, 1);
          state.coaches.unshift({ id: `CO_${Date.now().toString(36)}`, name: p.name, role, age: p.age, years: 1, salary: Math.max(2500, Math.round(p.stars * 12)), trainRank: p.stars >= 430 ? 'A' : 'B', analyzeRank: 'B', style: 'プロ経験指導', teachAbilities: p.abilities.slice(0, 3) });
          state.uiContractModalPid = null;
          S().ensureTeamLineups(team);
          pushNews(`引退転身：${p.name} 就任 ${role}！`); render();
        }
        return;
      }

      if (act === 'fa-subtab') { state.faSubTab = el.dataset.tab; render(); return; }
      if (act === 'refresh-fa') {
        state.faPool = global.PawaScoutingDraft.buildFaPool(state.teams);
        state.freeAgents = global.PawaScoutingDraft.buildFreeAgentMarket();
        render(); return;
      }
      if (act === 'sign-fa') {
        const f = state.faPool.find((x) => x.id === el.dataset.fid);
        const team = state.teams[state.userTeamId];
        if (f && !f.signed && (!global.PawaClubOps || global.PawaClubOps.spendFunds(state, f.askSalary))) {
          f.signed = true; f.player.teamId = team.id; f.player.salary = f.askSalary; team.roster.push(f.player);
          S().ensureTeamLineups(team); pushNews(`FA獲得成立：${f.player.name} 加盟 ${team.shortName}！`); render();
        }
        return;
      }
      if (act === 'sign-free-agent') {
        const fa = state.freeAgents.find((x) => x.id === el.dataset.fid);
        const team = state.teams[state.userTeamId];
        if (fa && !fa.signed && (!global.PawaClubOps || global.PawaClubOps.spendFunds(state, fa.askSalary))) {
          fa.signed = true; fa.player.teamId = team.id; fa.player.salary = fa.askSalary; team.roster.push(fa.player);
          S().ensureTeamLineups(team); pushNews(`自由契約獲得：${fa.player.name} 加盟 ${team.shortName}！`); render();
        }
        return;
      }

      if (act === 'trade-toggle-offer') {
        const id = el.dataset.pid, arr = state.tradeUI.offerIds;
        state.tradeUI.offerIds = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr.slice(0, 2), id];
        render(); return;
      }
      if (act === 'trade-toggle-want') {
        const id = el.dataset.pid, arr = state.tradeUI.wantIds;
        state.tradeUI.wantIds = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr.slice(0, 2), id];
        render(); return;
      }
      if (act === 'trade-funds') {
        const delta = Number(el.dataset.delta);
        if (el.dataset.side === 'offer') state.tradeUI.offerFunds = D().clamp((state.tradeUI.offerFunds || 0) + delta, 0, 200000);
        else state.tradeUI.wantFunds = D().clamp((state.tradeUI.wantFunds || 0) + delta, 0, 200000);
        render(); return;
      }
      if (act === 'exec-trade') {
        const myTeam = state.teams[state.userTeamId];
        const partner = state.teams[state.tradeUI.partnerId];
        const offers = state.tradeUI.offerIds.map((id) => myTeam.roster.find((p) => p.id === id)).filter(Boolean);
        const wants = state.tradeUI.wantIds.map((id) => partner.roster.find((p) => p.id === id)).filter(Boolean);
        const offerVal = offers.reduce((s, p) => s + p.stars, 0) + (state.tradeUI.offerFunds || 0) / 250;
        const wantVal = wants.reduce((s, p) => s + p.stars, 0) + (state.tradeUI.wantFunds || 0) / 250;
        if (wantVal <= 0 || offerVal < wantVal * 0.86) { alert('相手球団拒絕了交易提案。'); return; }
        if ((state.tradeUI.offerFunds || 0) > 0 && global.PawaClubOps && !global.PawaClubOps.spendFunds(state, state.tradeUI.offerFunds)) return;
        myTeam.finance.funds += (state.tradeUI.wantFunds || 0);
        state.funds = myTeam.finance.funds;
        offers.forEach((p) => { myTeam.roster = myTeam.roster.filter((x) => x.id !== p.id); p.teamId = partner.id; partner.roster.push(p); });
        wants.forEach((p) => { partner.roster = partner.roster.filter((x) => x.id !== p.id); p.teamId = myTeam.id; myTeam.roster.push(p); });
        state.tradeUI.offerIds = []; state.tradeUI.wantIds = []; state.tradeUI.offerFunds = 0; state.tradeUI.wantFunds = 0;
        S().ensureTeamLineups(myTeam); S().ensureTeamLineups(partner);
        pushNews(`🤝 トレード成立！`); render(); return;
      }

      if (act === 'save-game') {
        if (global.PawaStorageSync) global.PawaStorageSync.saveLocal(state);
        pushNews('球団進度已儲存。'); render(); return;
      }
      if (act === 'export-save') {
        if (global.PawaStorageSync) global.PawaStorageSync.exportJSON(state);
        return;
      }
      if (act === 'reset-game') {
        if (confirm('確定要重新開啟一個全新賽季嗎？')) { stopFastForward(); state = createNewGame(2026); render(); }
        return;
      }
    });

    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const act = el.dataset.action;

      if (act === 'set-pitcher-usage') {
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) p.pitching.usage = el.value;
        render();
      } else if (act === 'set-pitcher-role') {
        const team = state.teams[state.userTeamId];
        const p = team.roster.find((x) => x.id === el.dataset.pid);
        if (p) { p.roleSlot = el.value; team.rotation = []; S().ensureTeamLineups(team); }
        render();
      } else if (act === 'set-team-thinking') {
        state.teamSettings[el.dataset.key] = el.value;
        render();
      } else if (act === 'switch-team') {
        state.userTeamId = el.value;
        state.funds = state.teams[state.userTeamId].finance.funds;
        state.lineupMode = state.teams[state.userTeamId].league === 'PL' ? 'DH' : 'NODH';
        state.selectedPlayerId = null; state.swapLineupIdx = null;
        state.tradeUI = { partnerId: Object.keys(state.teams).find((id) => id !== state.userTeamId), offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 };
        render();
      } else if (act === 'trade-partner') {
        state.tradeUI.partnerId = el.value; state.tradeUI.wantIds = []; render();
      } else if (act === 'import-save-file') {
        const file = el.files?.[0];
        if (file && global.PawaStorageSync) {
          global.PawaStorageSync.importJSONFile(
            file,
            { createVsRecordMap, buildDefaultCoaches },
            (loaded) => { state = loaded; pushNews('已匯入 JSON 存檔！'); render(); },
            () => alert('JSON 存檔格式錯誤。')
          );
        }
      }
    });
  }

  function init() {
    const loaded = global.PawaStorageSync
      ? global.PawaStorageSync.loadLocal({ createVsRecordMap, buildDefaultCoaches })
      : null;
    state = loaded || createNewGame(2026);
    if (global.PawaScout && typeof global.PawaScout.ensureScoutState === 'function') {
      global.PawaScout.ensureScoutState(state);
    }
    bindEvents();
    render();
  }

  global.PawaApp = {
    getState: () => state,
    getLeagueStandings,
    computeSeasonAwards
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
