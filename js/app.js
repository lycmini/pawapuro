/* =========================================================
 * js/app.js
 * 主控制器（完整無刪減賽季循環版）：
 * - 143 場例行賽 / 交流戰 / 12 球團對戰矩陣
 * - CS 第一輪・決勝輪 / 日本大賽對戰樹
 * - 國際賽（侍ジャパン / WBC）徵召與賽程模擬
 * - 新外國人探索（助っ人スカウト）與季中補強
 * - 球團財務・觀眾動員・設施投資・營運評分
 * - ドラフト多輪指名 / 契約更改・引退慰留・教練球探轉身 / FA / 自由契約 / 含現金トレード
 * - 換季結算（通算累計・年齡成長衰退曲線・殿堂・選手名鑑）
 * ========================================================= */
(function (global) {
  'use strict';

  const SAVE_KEY = 'PAWA_PROSPI_SAVE_V3';
  const D = () => global.PawaData;
  const S = () => global.PawaSim;
  const UI = () => global.PawaUI;

  let state = null;
  let ffTimer = null;

  const FALLBACK_SURNAMES = [
    '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤',
    '吉田', '山田', '佐々木', '山口', '松本', '井上', '木村', '林', '斎藤', '清水',
    '山崎', '森', '池田', '橋本', '阿部', '石川', '山下', '中島', '石井', '小川',
    '前田', '岡田', '長谷川', '藤田', '後藤', '近藤', '村上', '遠藤', '青木', '坂本',
    '福田', '太田', '西村', '藤井', '金子', '岡本', '中野', '三浦', '原田', '今井'
  ];

  const FOREIGN_NAMES = [
    'サンタナ', 'オスナ', 'マルティネス', 'レイエス', 'モイネロ', 'ポランコ', 'フランコ',
    'ネビン', 'セデーニョ', 'キャベッジ', 'ヘルナンデス', 'グリフィン', 'デュプランティエ',
    'ウィック', 'ケイ', 'ジャクソン', 'マチャド', 'ペルドモ', 'ファビアン', 'モンテロ',
    'ソト', 'ボス', 'ゲラ', 'ビーズリー', 'アブレイユ', 'ボー', 'ターリー', 'ハーン'
  ];

  const STADIUM_CAPACITY = {
    G: 43500, T: 47000, DB: 34000, C: 33000, S: 30900, D: 36600,
    H: 40000, F: 35000, M: 30000, E: 31200, Bs: 36200, L: 31500
  };

  // ==================== 1. 保底陣容與初始球團資料 ====================
  function buildFallbackRoster(teamId) {
    const roster = [];
    const seed = teamId.split('').reduce((s, ch) => s + ch.charCodeAt(0), 0);
    const pickName = (idx) => FALLBACK_SURNAMES[(seed * 5 + idx * 3) % FALLBACK_SURNAMES.length];

    // 13名一軍投手 + 10名二軍投手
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
        teamId,
        isPitcher: true,
        mainPos: 'P',
        roleSlot: sp.role,
        tier: sp.tier,
        isFirstTeam: sp.first,
        number: 11 + idx
      }));
    });

    // 15名一軍野手 + 12名二軍野手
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
        teamId,
        isPitcher: false,
        mainPos: pos,
        tier,
        isFirstTeam: isFirst,
        number: idx < 9 ? idx + 1 : 35 + idx
      }));
    });

    return roster;
  }

  function createEmptyTeamFinance(teamId, roster) {
    const payroll = roster.reduce((s, p) => s + (p.salary || 0), 0);
    return {
      funds: 9850000,
      ticketPrice: 3800,
      fanPopularity: D().randInt(62, 82),
      ownerRating: 70,
      facilityLevel: { stadium: 2, training: 2, medical: 2, scout: 2 },
      attendanceTotal: 0,
      homeGamesPlayed: 0,
      revenue: { ticket: 0, merch: 0, broadcast: 420000, sponsor: 360000 },
      expenses: { payroll, operations: 0, facility: 0, scouting: 0 },
      monthlyLedger: []
    };
  }

  function createVsRecordMap() {
    const vs = {};
    D().TEAMS_CONFIG.forEach((t) => {
      vs[t.id] = { w: 0, l: 0, d: 0 };
    });
    return vs;
  }

  // ==================== 2. 143 場例行賽＋交流戰賽程生成 ====================
  function buildSeasonSchedule(year, teamsMap) {
    const clIds = Object.values(teamsMap).filter((t) => t.league === 'CL').map((t) => t.id);
    const plIds = Object.values(teamsMap).filter((t) => t.league === 'PL').map((t) => t.id);
    const weekDays = ['日', '月', '火', '水', '木', '金', '土'];

    const schedule = [];
    const start = new Date(year, 2, 27); // 3/27 開幕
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

  // ==================== 3. 選秀 / 外國人探索 / FA / 自由契約池 ====================
  function buildDraftPool(year) {
    const bgs = [
      '夏の全国大会優勝', '夏の全国大会ベスト8', '春の選抜準優勝',
      '大学選手権MVP', '大学リーグ首位打者', '社会人都市対抗優秀選手',
      '高校通算52本塁打', '最速155km/h本格派右腕', '精密機械コントロール左腕'
    ];
    const cats = ['高校生', '大学生', '社会人'];
    return Array.from({ length: 36 }, (_, i) => {
      const isP = i < 18;
      const cat = cats[i % 3];
      const age = cat === '高校生' ? 18 : cat === '大学生' ? 22 : D().randInt(23, 25);
      const tier = i % 6 === 0 ? 'regular' : 'prospect';
      const p = D().createPlayer({
        name: FALLBACK_SURNAMES[(i * 7 + year) % FALLBACK_SURNAMES.length] + (isP ? ['龍', '翔', '颯', '海'][i % 4] : ['輝', '悠', '陽', '慶'][i % 4]),
        isPitcher: isP,
        mainPos: isP ? 'P' : D().pick(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']),
        tier,
        age,
        yearsPro: 1,
        salary: i < 12 ? 1500 : 800,
        isFirstTeam: false
      });
      const baseStat = isP ? p.pitching.control : p.batting.power;
      const potMax = D().clamp(baseStat + D().randInt(18, 36), 60, 96);
      return {
        id: `DR_${year}_${i}_${Date.now().toString(36)}`,
        player: p,
        category: cat,
        potMin: D().clamp(baseStat - 4, 25, 80),
        potMax,
        contractBonus: i % 6 === 0 ? 10000 : D().pick([6000, 5000, 4000, 3000]),
        scoutPct: D().pick([10, 20, 30, 40]),
        background: bgs[i % bgs.length],
        drafted: false,
        draftedBy: null,
        draftRound: null
      };
    });
  }

  function buildForeignScoutPool(region = 'ALL') {
    const regions = [
      { id: 'USA',  label: '北米 AAA・MLB枠',  cost: 18000 },
      { id: 'LAT',  label: '中南米・カリブ海', cost: 14000 },
      { id: 'ASIA', label: '韓国 KBO / 台湾 CPBL', cost: 11000 }
    ];
    const targetRegions = region === 'ALL' ? regions : regions.filter((r) => r.id === region);
    const list = [];
    for (let i = 0; i < 8; i++) {
      const reg = targetRegions[i % targetRegions.length];
      const isP = i % 2 === 0;
      const tier = Math.random() < 0.35 ? 'star' : 'regular';
      const p = D().createPlayer({
        name: FOREIGN_NAMES[(i * 3 + D().randInt(0, 12)) % FOREIGN_NAMES.length],
        isPitcher: isP,
        mainPos: isP ? 'P' : D().pick(['1B', '3B', 'LF', 'RF', 'CF']),
        roleSlot: isP ? (Math.random() < 0.5 ? 'SP' : 'RP') : 'POS',
        tier,
        age: D().randInt(25, 32),
        yearsPro: 1,
        salary: tier === 'star' ? D().randInt(14000, 26000) : D().randInt(7000, 13500),
        isFirstTeam: true
      });
      // 洋砲偏重長打、洋投偏重均速
      if (!isP) {
        p.batting.power = D().clamp(p.batting.power + 10, 55, 96);
        p.batting.takuda = D().clamp(p.batting.takuda - 8, 22, 82);
        p.batting.trajectory = D().clamp(p.batting.trajectory + 1, 2, 4);
      } else {
        p.pitching.avgVelocity = D().clamp(p.pitching.avgVelocity + 3, 146, 158);
        p.pitching.velocity = p.pitching.avgVelocity;
        p.pitching.maxVelocity = D().clamp(p.pitching.avgVelocity + 5, 152, 165);
      }
      p.stars = D().calcStars(p);

      list.push({
        id: `FOR_${i}_${Date.now().toString(36)}`,
        player: p,
        region: reg.id,
        regionLabel: reg.label,
        askSalary: p.salary,
        reportPct: D().pick([25, 40, 55]),
        scoutNote: isP
          ? (p.pitching.avgVelocity >= 152 ? '剛速球と角度ある変化球が魅力のパワー型' : 'ゴロを打たせる実戦派ピッチャー')
          : (p.batting.power >= 75 ? '圧倒的な飛距離を誇る大砲候補。三振には注意' : '広角に打ち分ける中距離ヒッター'),
        signed: false
      });
    }
    return list;
  }

  function buildFaPool(teamsMap) {
    const teamIds = Object.keys(teamsMap);
    const cands = [];
    // 優先從各隊年齡 28~34、星數高的現役球員抽樣生成 FA 名單（或補充明星 FA）
    const starNames = [
      { name: '柳裕也', isP: true, pos: 'P', rank: 'A' },
      { name: 'モイネロ', isP: true, pos: 'P', rank: 'A' },
      { name: '吉川尚輝', isP: false, pos: '2B', rank: 'B' },
      { name: '宗佑磨', isP: false, pos: '3B', rank: 'B' },
      { name: '上林誠知', isP: false, pos: 'RF', rank: 'C' },
      { name: '大山悠輔', isP: false, pos: '1B', rank: 'A' }
    ];
    const quotes = [
      '評価してもらうところに行きたい',
      '優勝を狙える強いチームでプレーしたい',
      '出場機会を増やせる環境を重視している',
      '複数年契約で腰を据えて活躍したい'
    ];
    starNames.forEach((item, i) => {
      const p = D().createPlayer({
        name: item.name,
        isPitcher: item.isP,
        mainPos: item.pos,
        tier: item.rank === 'A' ? 'star' : 'regular',
        age: D().randInt(29, 33),
        isFirstTeam: true
      });
      const askSalary = item.rank === 'A' ? D().randInt(24000, 38000) : item.rank === 'B' ? D().randInt(13000, 21000) : D().randInt(6500, 11000);
      cands.push({
        id: `FA_${i}_${Date.now().toString(36)}`,
        player: p,
        rank: item.rank,
        askSalary,
        years: item.rank === 'A' ? 4 : item.rank === 'B' ? 3 : 2,
        quote: quotes[i % quotes.length],
        bids: teamIds.filter(() => Math.random() < 0.42),
        signed: false,
        signedTeamId: null
      });
    });
    return cands;
  }

  function buildFreeAgentMarket() {
    return Array.from({ length: 8 }, (_, i) => {
      const isForeign = i < 3;
      const isP = i % 2 === 0;
      const p = D().createPlayer({
        name: isForeign ? FOREIGN_NAMES[(i * 5 + 1) % FOREIGN_NAMES.length] : FALLBACK_SURNAMES[(i * 6 + 9) % FALLBACK_SURNAMES.length] + '健',
        isPitcher: isP,
        mainPos: isP ? 'P' : D().pick(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']),
        tier: isForeign ? 'regular' : 'bench',
        age: D().randInt(27, 36),
        salary: isForeign ? D().randInt(12000, 25000) : D().randInt(1200, 5500),
        isFirstTeam: false
      });
      return {
        id: `FREE_${i}_${Date.now().toString(36)}`,
        player: p,
        status: isForeign ? '帰国予定' : '自由契約',
        prevSalary: p.salary,
        askSalary: Math.round(p.salary * (isForeign ? 1.15 : 0.72)),
        signed: false
      };
    });
  }

  function buildDefaultCoaches() {
    return [
      { id: 'CO_MGR', name: '球団監督', role: '監督', age: 52, years: 3, salary: 8000, trainRank: 'B', analyzeRank: 'B', style: 'バランス型', teachAbilities: ['ムード○'] },
      { id: 'CO_PIT', name: '投手チーフ', role: '投手コーチ', age: 47, years: 2, salary: 4500, trainRank: 'B', analyzeRank: 'C', style: '本格派育成', teachAbilities: ['キレ○', 'ノビB'] },
      { id: 'CO_BAT', name: '打撃チーフ', role: '打撃コーチ', age: 45, years: 2, salary: 4500, trainRank: 'B', analyzeRank: 'B', style: 'アベレージ型', teachAbilities: ['流し打ち', '広角打法'] },
      { id: 'CO_DEF', name: '守備走塁担当', role: '守備走塁コーチ', age: 44, years: 1, salary: 3500, trainRank: 'C', analyzeRank: 'C', style: '機動力重視', teachAbilities: ['盗塁B', '守備職人'] }
    ];
  }

  // ==================== 4. 球團財務與觀眾動員結算 ====================
  function processHomeGameFinance(homeTeam, awayTeam, gameRes, dateStr) {
    const fin = homeTeam.finance;
    if (!fin) return;
    const cap = STADIUM_CAPACITY[homeTeam.id] || 34000;
    const totalG = homeTeam.record.w + homeTeam.record.l + homeTeam.record.d;
    const winPct = totalG > 0 ? homeTeam.record.w / totalG : 0.5;
    const dt = new Date(dateStr);
    const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;

    const fillRate = D().clamp(
      0.48 +
      (fin.fanPopularity - 60) * 0.0065 +
      (winPct - 0.45) * 0.45 +
      (fin.facilityLevel.stadium - 2) * 0.04 +
      (isWeekend ? 0.14 : 0) -
      (fin.ticketPrice - 3800) * 0.00008,
      0.32,
      0.99
    );

    const attendance = Math.round(cap * fillRate);
    const ticketRev = Math.round((attendance * fin.ticketPrice) / 10000); // 轉換為 P (萬圓基準)
    const merchRev = Math.round((attendance * (680 + fin.fanPopularity * 8)) / 10000);
    const opCost = Math.round(2800 + fin.facilityLevel.stadium * 450);

    fin.attendanceTotal += attendance;
    fin.homeGamesPlayed += 1;
    fin.revenue.ticket += ticketRev;
    fin.revenue.merch += merchRev;
    fin.expenses.operations += opCost;
    fin.funds += (ticketRev + merchRev - opCost);

    // 勝敗連動人氣與球團評價
    if (gameRes.winnerId === homeTeam.id) {
      fin.fanPopularity = D().clamp(fin.fanPopularity + (Math.random() < 0.35 ? 1 : 0), 30, 100);
      fin.ownerRating = D().clamp(fin.ownerRating + (Math.random() < 0.28 ? 1 : 0), 20, 100);
    } else if (gameRes.winnerId === awayTeam.id) {
      fin.fanPopularity = D().clamp(fin.fanPopularity - (Math.random() < 0.25 ? 1 : 0), 30, 100);
      fin.ownerRating = D().clamp(fin.ownerRating - (Math.random() < 0.22 ? 1 : 0), 20, 100);
    }
  }

  function recordMonthlyLedger(monthLabel) {
    Object.values(state.teams).forEach((t) => {
      const f = t.finance;
      const rev = f.revenue.ticket + f.revenue.merch + Math.round((f.revenue.broadcast + f.revenue.sponsor) / 6);
      const exp = Math.round(f.expenses.payroll / 6) + f.expenses.operations + f.expenses.facility + f.expenses.scouting;
      f.monthlyLedger.push({
        month: monthLabel,
        attendance: f.attendanceTotal,
        revenue: rev,
        expenses: exp,
        balance: rev - exp,
        funds: f.funds
      });
      if (f.monthlyLedger.length > 12) f.monthlyLedger.shift();
    });
  }

  // ==================== 5. 順位・獎項・季後賽對戰樹 (CS & 日本大賽) ====================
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
              const score = p.seasonStats.w * 12 + p.seasonStats.sv * 6 + ip * 0.45 - era * 9;
              cands.push({ playerId: p.id, name: p.name, teamId: t.id, score });
            } else if (!isP && !p.isPitcher && posFilter(p.mainPos)) {
              const ab = p.seasonStats.ab || 1;
              const avg = p.seasonStats.h / ab;
              const score = avg * 240 + p.seasonStats.hr * 2.8 + p.seasonStats.rbi * 0.85 + p.seasonStats.h * 0.35;
              cands.push({ playerId: p.id, name: p.name, teamId: t.id, score });
            }
          });
        });
        cands.sort((a, b) => b.score - a.score);
        return cands[0] || null;
      };
      return {
        P: pickBest(() => true, true),
        C: pickBest((pos) => pos === 'C', false),
        '1B': pickBest((pos) => pos === '1B', false),
        '2B': pickBest((pos) => pos === '2B', false),
        '3B': pickBest((pos) => pos === '3B', false),
        SS: pickBest((pos) => pos === 'SS', false),
        OF: pickBest((pos) => ['LF', 'CF', 'RF', 'OF'].includes(pos), false)
      };
    };

    const titles = {};
    ['CL', 'PL'].forEach((lg) => {
      const batters = [];
      const pitchers = [];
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
      clChampId: cl[0].id,
      plChampId: pl[0].id,
      csCL: {
        first: { highId: cl[1].id, lowId: cl[2].id, highW: 0, lowW: 0, ties: 0, games: [], winnerId: null },
        final: { highId: cl[0].id, lowId: null, highW: 1, lowW: 0, ties: 0, games: [], winnerId: null, advantage: 1 }
      },
      csPL: {
        first: { highId: pl[1].id, lowId: pl[2].id, highW: 0, lowW: 0, ties: 0, games: [], winnerId: null },
        final: { highId: pl[0].id, lowId: null, highW: 1, lowW: 0, ties: 0, games: [], winnerId: null, advantage: 1 }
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
        pushNews(`CS ファイナル進出決定：${state.teams[ps.csCL.final.lowId].shortName}（セ）／ ${state.teams[ps.csPL.final.lowId].shortName}（パ）`);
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
        pushNews(`日本シリーズ開幕！${state.teams[ps.japanSeries.clId].shortName} vs ${state.teams[ps.japanSeries.plId].shortName}`);
      }
      return;
    }

    if (state.phase === 'japan_series') {
      const js = ps.japanSeries;
      if (js.winnerId) {
        state.phase = 'offseason';
        return;
      }
      const gIdx = js.games.length; // 0,1,5,6 在奇偶年輪流主場，簡化為 1,2,6,7 洋聯主場
      const plHome = [0, 1, 5, 6].includes(gIdx);
      const home = state.teams[plHome ? js.plId : js.clId];
      const away = state.teams[plHome ? js.clId : js.plId];
      const res = S().simulateGame(state, home, away, { exhibition: true, useDH: plHome });
      js.games.push(res);

      if (res.winnerId === js.clId) js.clW++;
      else if (res.winnerId === js.plId) js.plW++;
      else js.ties++;

      pushNews(`日本シリーズ第${js.games.length}戦：${home.shortName} ${res.homeScore}-${res.awayScore} ${away.shortName}`);

      if (js.clW >= 4 || js.plW >= 4) {
        js.winnerId = js.clW >= 4 ? js.clId : js.plId;
        const champTeam = state.teams[js.winnerId];
        state.history.champions.unshift({
          year: state.year,
          japanChampId: js.winnerId,
          japanChampName: champTeam.name,
          clChampName: state.teams[ps.clChampId].shortName,
          plChampName: state.teams[ps.plChampId].shortName,
          seriesScore: `${js.clW}勝-${js.plW}敗`
        });
        state.history.awardsByYear.unshift({ year: state.year, awards: computeSeasonAwards() });
        state.phase = 'draft';
        pushNews(`🏆 ${state.year}年 日本一決定！${champTeam.name} 奪下日本大賽總冠軍！進入ドラフト與季後談薪。`);
      }
    }
  }

  // ==================== 6. 國際賽（侍ジャパン / WBC） ====================
  function buildSamuraiJapanRoster() {
    const allP = [];
    const allB = [];
    Object.values(state.teams).forEach((t) => {
      t.roster.forEach((p) => {
        if (p.isPitcher) allP.push({ p, t });
        else allB.push({ p, t });
      });
    });
    allP.sort((a, b) => b.p.stars - a.p.stars);
    allB.sort((a, b) => b.p.stars - a.p.stars);
    const selectedP = allP.slice(0, 14).map((x) => x.p);
    const selectedB = allB.slice(0, 14).map((x) => x.p);
    return [...selectedP, ...selectedB];
  }

  function createNationalOpponent(code, name, strengthTier) {
    const roster = [];
    for (let i = 0; i < 12; i++) {
      roster.push(D().createPlayer({
        name: `${code}投手${i + 1}`, teamId: code, isPitcher: true, mainPos: 'P',
        roleSlot: i < 5 ? 'SP' : (i === 11 ? 'CL' : 'RP'),
        tier: i < 5 ? strengthTier : 'regular', isFirstTeam: true
      }));
    }
    ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', '1B', 'C', 'OF', 'SS'].forEach((pos, idx) => {
      roster.push(D().createPlayer({
        name: `${code}打者${idx + 1}`, teamId: code, isPitcher: false, mainPos: pos,
        tier: idx < 5 ? strengthTier : 'regular', isFirstTeam: true
      }));
    });
    const team = {
      id: code, league: 'PL', name, shortName: name, code, stadium: '東京ドーム',
      color: '#1e3a8a', pf: { hr: 1.08, hit: 1.02 },
      roster, record: { w: 0, l: 0, d: 0 }, lineupDH: [], lineupNoDH: [], rotation: [], rotationIdx: 0
    };
    S().ensureTeamLineups(team);
    return team;
  }

  function startInternationalTournament() {
    const jpPlayers = buildSamuraiJapanRoster().map((p) => JSON.parse(JSON.stringify(p)));
    const samuraiTeam = {
      id: 'JPN', league: 'PL', name: '侍ジャパン', shortName: '日本', code: 'JPN',
      stadium: '東京ドーム', color: '#0f172a', pf: { hr: 1.12, hit: 1.02 },
      roster: jpPlayers, record: { w: 0, l: 0, d: 0 }, lineupDH: [], lineupNoDH: [], rotation: [], rotationIdx: 0
    };
    S().ensureTeamLineups(samuraiTeam);

    state.wbc = {
      active: true,
      year: state.year,
      samuraiTeam,
      stage: 'pool', // pool -> semi -> final -> done
      opponents: [
        { code: 'TWN', name: '台湾代表', tier: 'regular', result: null },
        { code: 'KOR', name: '韓国代表', tier: 'regular', result: null },
        { code: 'MEX', name: 'メキシコ代表', tier: 'star', result: null },
        { code: 'DOM', name: 'ドミニカ代表', tier: 'star', result: null },
        { code: 'USA', name: 'アメリカ代表', tier: 'star', result: null }
      ],
      matchIdx: 0,
      wins: 0,
      losses: 0,
      finished: false,
      championText: ''
    };
    pushNews(`🌏 ${state.year}年 国際大会（侍ジャパン）開幕！12球団精鋭28名招集完了。`);
  }

  function playNextWBCMatch() {
    if (!state.wbc || state.wbc.finished) return;
    const wbc = state.wbc;
    const oppDef = wbc.opponents[wbc.matchIdx];
    if (!oppDef) {
      wbc.finished = true;
      return;
    }
    const oppTeam = createNationalOpponent(oppDef.code, oppDef.name, oppDef.tier);
    const res = S().simulateGame(state, wbc.samuraiTeam, oppTeam, { exhibition: true, useDH: true });
    oppDef.result = res;
    if (res.winnerId === 'JPN') wbc.wins++;
    else wbc.losses++;

    const roundNames = ['1次R 第1戦', '1次R 第2戦', '準々決勝', '準決勝', '決勝戦'];
    pushNews(`🌏 国際大会 ${roundNames[wbc.matchIdx]}：日本 ${res.homeScore}-${res.awayScore} ${oppDef.name}`);
    wbc.matchIdx++;

    if (wbc.matchIdx >= wbc.opponents.length) {
      wbc.finished = true;
      wbc.championText = res.winnerId === 'JPN' ? '🏆 侍ジャパン 世界一達成！' : `🥈 侍ジャパン 準優勝（${wbc.wins}勝${wbc.losses}敗）`;
      pushNews(wbc.championText);
    }
  }

  // ==================== 7. 換季結算（通算累計・老化成長・殿堂・新球季） ====================
  function rollStatsIntoCareer(p) {
    if (!p.careerStats) p.careerStats = D().createEmptyStats();
    Object.keys(p.seasonStats).forEach((k) => {
      p.careerStats[k] = (p.careerStats[k] || 0) + (p.seasonStats[k] || 0);
    });
    p.seasonStats = D().createEmptyStats();
  }

  function applyOffseasonAgingAndGrowth(p, facilityTrainLvl, coachBonus) {
    p.age += 1;
    p.yearsPro = (p.yearsPro || 1) + 1;

    const delta =
      p.age <= 23 ? D().randInt(2, 5) + Math.round(coachBonus * 1.5) + (facilityTrainLvl >= 3 ? 1 : 0) :
      p.age <= 27 ? D().randInt(0, 3) + Math.round(coachBonus) :
      p.age <= 31 ? D().randInt(-1, 1) :
      p.age <= 35 ? D().randInt(-4, -1) :
      D().randInt(-7, -3);

    if (p.isPitcher) {
      if (p.age <= 24 && Math.random() < 0.45) {
        p.pitching.avgVelocity = D().clamp(p.pitching.avgVelocity + 1, 130, 159);
      } else if (p.age >= 33 && Math.random() < 0.6) {
        p.pitching.avgVelocity = D().clamp(p.pitching.avgVelocity - D().randInt(1, 2), 128, 158);
      }
      p.pitching.velocity = p.pitching.avgVelocity;
      p.pitching.maxVelocity = D().clamp(Math.max(p.pitching.avgVelocity + 4, p.pitching.maxVelocity + (p.age >= 34 ? -1 : 0)), 134, 166);
      p.pitching.control = D().clamp(p.pitching.control + (p.age >= 32 ? Math.max(-2, delta + 1) : delta), 18, 99);
      p.pitching.stamina = D().clamp(p.pitching.stamina + delta, 20, 99);
    } else {
      p.batting.contact = D().clamp(p.batting.contact + delta, 15, 96);
      p.batting.power = D().clamp(p.batting.power + delta, 15, 99);
      // 巧打與選球隨經驗更抗衰老
      const mentalDelta = p.age >= 32 ? Math.max(-2, Math.round(delta * 0.5)) : delta;
      p.batting.takuda = D().clamp((p.batting.takuda ?? p.batting.contact) + mentalDelta, 15, 98);
      p.batting.eye = D().clamp((p.batting.eye ?? 50) + mentalDelta, 15, 98);
      p.batting.speed = D().clamp(p.batting.speed + (p.age >= 31 ? delta - 2 : delta), 18, 99);
      p.batting.arm = D().clamp(p.batting.arm + (p.age >= 33 ? delta - 1 : Math.round(delta * 0.6)), 20, 98);
      p.batting.fielding = D().clamp(p.batting.fielding + Math.round(delta * 0.7), 20, 98);
      p.batting.catching = D().clamp(p.batting.catching + mentalDelta, 20, 98);
    }

    p.fatigue = 0;
    p.condition = 3;
    p.stars = D().calcStars(p);
  }

  function checkHallOfFame(p, teamShortName) {
    const cs = p.careerStats || {};
    const qualified =
      (!p.isPitcher && (cs.h >= 1500 || cs.hr >= 250)) ||
      (p.isPitcher && (cs.w >= 130 || cs.sv >= 180)) ||
      p.stars >= 520;
    if (qualified && !state.history.hallOfFame.some((x) => x.id === p.id)) {
      state.history.hallOfFame.unshift({
        id: p.id,
        name: p.name,
        team: teamShortName,
        isPitcher: p.isPitcher,
        retiredYear: state.year,
        age: p.age,
        careerStats: { ...cs }
      });
    }
  }

  function proceedToNextSeason() {
    const nextYear = state.year + 1;
    const coachBonus = (state.coaches || []).reduce((acc, c) => acc + (c.trainRank === 'A' ? 0.6 : c.trainRank === 'B' ? 0.35 : 0.15), 0);

    Object.values(state.teams).forEach((t) => {
      const isUser = t.id === state.userTeamId;
      const trainLvl = t.finance?.facilityLevel?.training || 2;
      const kept = [];

      t.roster.forEach((p) => {
        rollStatsIntoCareer(p);
        applyOffseasonAgingAndGrowth(p, trainLvl, isUser ? coachBonus : 0.8);
        // CPU 球隊自動處理高齡引退並補入年輕選手
        if (!isUser && p.age >= 38 && Math.random() < 0.55) {
          checkHallOfFame(p, t.shortName);
          return;
        }
        kept.push(p);
      });

      // CPU 維持至少 46 人編制
      while (!isUser && kept.length < 46) {
        const isP = kept.filter((x) => x.isPitcher).length < 22;
        kept.push(D().createPlayer({
          name: FALLBACK_SURNAMES[D().randInt(0, FALLBACK_SURNAMES.length - 1)] + (isP ? '新' : '希'),
          teamId: t.id, isPitcher: isP, mainPos: isP ? 'P' : D().pick(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']),
          tier: 'prospect', age: D().randInt(18, 22), isFirstTeam: false
        }));
      }

      t.roster = kept;
      t.record = { w: 0, l: 0, d: 0 };
      t.interleagueRecord = { w: 0, l: 0, d: 0 };
      t.vsRecord = createVsRecordMap();
      t.rotationIdx = 0;

      // 年度財務結算：發放新球季轉播與贊助金、重算年俸總額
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
    state.draftPool = buildDraftPool(nextYear);
    state.draftRound = 1;
    state.faPool = buildFaPool(state.teams);
    state.freeAgents = buildFreeAgentMarket();
    state.foreignScouting.candidates = buildForeignScoutPool('ALL');
    state.funds = state.teams[state.userTeamId].finance.funds;
    state.activePanel = 'camp'; // 新球季自動開啟春季キャンプ練習設定

    pushNews(`🌸 ${nextYear}年 春季キャンプ開幕！全選手能力成長與年俸結算完成，請設定新球季練習菜單。`);
  }

  // ==================== 8. 建立新遊戲與讀取舊存檔相容 ====================
  function createNewGame(year = 2026) {
    const teams = {};
    D().TEAMS_CONFIG.forEach((cfg) => {
      let roster = null;
      if (global.PawaRealRosters && typeof global.PawaRealRosters.getTeamRoster === 'function') {
        roster = global.PawaRealRosters.getTeamRoster(cfg.id);
      }
      if (!roster || roster.length === 0) {
        roster = buildFallbackRoster(cfg.id);
      }
      teams[cfg.id] = {
        ...cfg,
        roster,
        record: { w: 0, l: 0, d: 0 },
        interleagueRecord: { w: 0, l: 0, d: 0 },
        vsRecord: createVsRecordMap(),
        finance: createEmptyTeamFinance(cfg.id, roster),
        lineupDH: [],
        lineupNoDH: [],
        rotation: [],
        rotationIdx: 0
      };
      S().ensureTeamLineups(teams[cfg.id]);
    });

    const schedule = buildSeasonSchedule(year, teams);
    const userTeamId = 'E';

    return {
      year,
      userTeamId,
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
      recordsUI: { kind: 'batter', league: 'ALL', mode: 'detail', sortKey: 'avg', subView: 'ranking' },
      draftFilter: 'ALL',
      draftSortKey: 'pot',
      draftRound: 1,
      contractTab: 'salary',
      faSubTab: 'fa', // 'fa' | 'free'
      tradeUI: { partnerId: 'H', offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 },
      teamSettings: {
        autoFarm: false,
        buntFreq: '標準',
        stealFreq: '標準',
        pitcherHook: '標準',
        pinchHit: '積極'
      },
      modalPlayerId: null,
      modalTab: 'ability', // ability | pitcher | batter | defense | profile | growth | traits
      showFFModal: false,
      teams,
      schedule,
      postseason: null,
      wbc: null,
      draftPool: buildDraftPool(year),
      faPool: buildFaPool(teams),
      freeAgents: buildFreeAgentMarket(),
      foreignScouting: {
        region: 'ALL',
        candidates: buildForeignScoutPool('ALL')
      },
      coaches: buildDefaultCoaches(),
      history: {
        champions: [],
        awardsByYear: [],
        hallOfFame: [],
        playerAlbum: []
      },
      newsLog: [
        `［${year}年3月27日］NPB 12球団ペナント開幕！四維打撃・均速疲勞・プロスピ球種バランス適用済。`,
        '［操作提示］隨時點擊「早送り中止」，即可在主頁下方直接調整一軍登錄、起用法、練習與財務！'
      ]
    };
  }

  function migrateLoadedState(parsed) {
    if (!parsed || !parsed.teams) return null;
    Object.values(parsed.teams).forEach((t) => {
      if (!t.interleagueRecord) t.interleagueRecord = { w: 0, l: 0, d: 0 };
      if (!t.vsRecord) t.vsRecord = createVsRecordMap();
      if (!t.finance) t.finance = createEmptyTeamFinance(t.id, t.roster || []);
      S().ensureTeamLineups(t);
    });
    if (!parsed.foreignScouting) parsed.foreignScouting = { region: 'ALL', candidates: buildForeignScoutPool('ALL') };
    if (!parsed.freeAgents) parsed.freeAgents = buildFreeAgentMarket();
    if (!parsed.coaches || !parsed.coaches.length) parsed.coaches = buildDefaultCoaches();
    if (!parsed.history) parsed.history = { champions: [], awardsByYear: [], hallOfFame: [], playerAlbum: [] };
    if (!parsed.teamSettings) parsed.teamSettings = { autoFarm: false, buntFreq: '標準', stealFreq: '標準', pitcherHook: '標準', pinchHit: '積極' };
    if (!parsed.recordsUI) parsed.recordsUI = { kind: 'batter', league: 'ALL', mode: 'detail', sortKey: 'avg', subView: 'ranking' };
    if (!parsed.tradeUI) parsed.tradeUI = { partnerId: 'H', offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 };
    if (parsed.tradeUI.offerFunds === undefined) parsed.tradeUI.offerFunds = 0;
    if (parsed.tradeUI.wantFunds === undefined) parsed.tradeUI.wantFunds = 0;
    parsed.isSimulating = false;
    parsed.funds = parsed.teams[parsed.userTeamId]?.finance?.funds ?? parsed.funds ?? 9850000;
    return parsed;
  }

  function pushNews(msg) {
    state.newsLog.unshift(`[${state.currentDateStr}] ${msg}`);
    if (state.newsLog.length > 60) state.newsLog.pop();
  }

  // ==================== 9. 單日模擬推進與早送り引擎 ====================
  function tickForeignScouting() {
    const scoutLvl = state.teams[state.userTeamId]?.finance?.facilityLevel?.scout || 2;
    (state.foreignScouting?.candidates || []).forEach((c) => {
      if (!c.signed && c.reportPct < 100 && Math.random() < 0.25) {
        c.reportPct = D().clamp(c.reportPct + scoutLvl * 3, 10, 100);
      }
    });
  }

  function advanceOneDay() {
    // 季後賽階段改由季後賽推進
    if (['cs_first', 'cs_final', 'japan_series'].includes(state.phase)) {
      advancePostseasonDay();
      return state.phase !== 'draft';
    }
    if (state.phase === 'draft' || state.phase === 'offseason') {
      pushNews('目前已進入休季流程，請完成選秀／契約更改後點擊「邁入新球季」。');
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

    // 月末自動結算財務帳本
    const curMonth = Number(day.dateStr.split('-')[1]);
    if (curMonth !== state.lastMonthSettled) {
      recordMonthlyLedger(`${state.year}/${state.lastMonthSettled}月`);
      state.lastMonthSettled = curMonth;
    }

    day.games.forEach((g) => {
      if (g.result) return;
      const home = state.teams[g.homeId];
      const away = state.teams[g.awayId];
      const res = S().simulateGame(state, home, away);
      g.result = res;

      // 更新對戰成績矩陣與交流戰戰績
      if (res.winnerId === home.id) {
        home.vsRecord[away.id].w++;
        away.vsRecord[home.id].l++;
        if (g.isInterleague) { home.interleagueRecord.w++; away.interleagueRecord.l++; }
      } else if (res.winnerId === away.id) {
        away.vsRecord[home.id].w++;
        home.vsRecord[away.id].l++;
        if (g.isInterleague) { away.interleagueRecord.w++; home.interleagueRecord.l++; }
      } else {
        home.vsRecord[away.id].d++;
        away.vsRecord[home.id].d++;
        if (g.isInterleague) { home.interleagueRecord.d++; away.interleagueRecord.d++; }
      }

      processHomeGameFinance(home, away, res, day.dateStr);

      if (g.homeId === state.userTeamId || g.awayId === state.userTeamId) {
        pushNews(`${home.shortName} ${res.homeScore} - ${res.awayScore} ${away.shortName}（${res.stadium}・最速${res.maxVeloSeen}km/h）`);
      }
    });

    state.funds = state.teams[state.userTeamId].finance.funds;
    if (global.PawaScout && typeof global.PawaScout.dailyScoutTick === 'function') {
      global.PawaScout.dailyScoutTick(state);
    } else {
      tickForeignScouting();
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
    if (ffTimer) {
      clearInterval(ffTimer);
      ffTimer = null;
    }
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

  // ==================== 10. 存讀檔與 JSON 匯出／匯入 ====================
  function saveGame() {
    try {
      state.teams[state.userTeamId].finance.funds = state.funds;
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      pushNews('球団進度已儲存至本機存檔。');
      render();
    } catch (e) {
      alert('存檔失敗：瀏覽器空間不足，建議改用「匯出存檔 JSON」。');
    }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return migrateLoadedState(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function exportSaveJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `npb_pennant_${state.year}_${state.userTeamId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ==================== 11. 渲染與完整事件代理 ====================
  function render() {
    const root = document.getElementById('app') || document.body;
    root.innerHTML = UI().renderApp(state);
  }

  function spendFunds(amount) {
    const fin = state.teams[state.userTeamId].finance;
    if (fin.funds < amount) {
      alert(`球團資金不足！（需要 ${amount.toLocaleString()} P，目前 ${fin.funds.toLocaleString()} P）`);
      return false;
    }
    fin.funds -= amount;
    state.funds = fin.funds;
    return true;
  }

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const act = el.dataset.action;

      if (act === 'close-modal-bg') {
        if (e.target !== el) return;
        state.modalPlayerId = null;
        state.showFFModal = false;
        render();
        return;
      }

      // ---- 日程與早送 ----
      if (act === 'stop-ff') { stopFastForward(); return; }
      if (act === 'step-day') { advanceOneDay(); render(); return; }
      if (act === 'start-ff') { startFastForward({ days: Number(el.dataset.days) || 7 }); return; }
      if (act === 'open-ff-menu') { state.showFFModal = true; render(); return; }
      if (act === 'exec-ff-target') {
        const targetDate = document.getElementById('ff-date-input')?.value;
        const starterId = document.getElementById('ff-starter-select')?.value;
        startFastForward({ targetId: el.dataset.target, label: el.dataset.label, targetDate, starterId });
        return;
      }

      // ---- 主頁工作列與彈窗 ----
      if (act === 'open-panel') {
        if (state.isSimulating) return;
        state.activePanel = state.activePanel === el.dataset.panel ? null : el.dataset.panel;
        state.swapLineupIdx = null;
        render();
        return;
      }
      if (act === 'close-panel') { state.activePanel = null; render(); return; }
      if (act === 'close-modal') { state.modalPlayerId = null; state.showFFModal = false; render(); return; }
      if (act === 'open-player') {
        e.stopPropagation();
        state.modalPlayerId = el.dataset.pid;
        state.modalTab = el.dataset.tab || 'ability';
        render();
        return;
      }
      if (act === 'modal-tab') { state.modalTab = el.dataset.tab; render(); return; }
      if (act === 'select-player') { state.selectedPlayerId = el.dataset.pid; render(); return; }
      if (act === 'toggle-album') {
        const pid = el.dataset.pid;
        const alb = state.history.playerAlbum;
        const idx = alb.findIndex((x) => x.id === pid);
        if (idx >= 0) {
          alb.splice(idx, 1);
        } else {
          const t = state.teams[state.userTeamId];
          const p = t.roster.find((x) => x.id === pid);
          if (p) alb.unshift({ id: p.id, name: p.name, pos: p.mainPos, year: state.year, stars: p.stars, snapshot: JSON.parse(JSON.stringify(p)) });
        }
        render();
        return;
      }

      // ---- 1軍 / 2軍登錄・鎖定・打線 ----
      if (act === 'toggle-army') {
        e.stopPropagation();
        const team = state.teams[state.userTeamId];
        const p = team.roster.find((x) => x.id === el.dataset.pid);
        if (!p) return;
        if (p.locked) { alert('此選手已設定ロック鎖定，請先解除鎖定。'); return; }
        const count1 = team.roster.filter((x) => x.isFirstTeam).length;
        if (!p.isFirstTeam && count1 >= 29) {
          alert('1軍登錄名額已滿（29名上限），請先將其他選手抹消登錄！');
          return;
        }
        p.isFirstTeam = !p.isFirstTeam;
        if (!p.isFirstTeam) {
          team.lineupDH = team.lineupDH.filter((id) => id !== p.id);
          team.lineupNoDH = team.lineupNoDH.filter((id) => id !== p.id);
          team.rotation = team.rotation.filter((id) => id !== p.id);
        }
        S().ensureTeamLineups(team);
        render();
        return;
      }
      if (act === 'toggle-lock') {
        e.stopPropagation();
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) p.locked = !p.locked;
        render();
        return;
      }
      if (act === 'set-lineup-mode') { state.lineupMode = el.dataset.mode; state.swapLineupIdx = null; render(); return; }
      if (act === 'auto-lineup') {
        const team = state.teams[state.userTeamId];
        team.lineupDH = [];
        team.lineupNoDH = [];
        S().ensureTeamLineups(team);
        render();
        return;
      }
      if (act === 'pick-swap-slot') {
        e.stopPropagation();
        const idx = Number(el.dataset.idx);
        state.swapLineupIdx = state.swapLineupIdx === idx ? null : idx;
        render();
        return;
      }
      if (act === 'exec-swap-lineup') {
        e.stopPropagation();
        const team = state.teams[state.userTeamId];
        const arr = state.lineupMode === 'DH' ? team.lineupDH : team.lineupNoDH;
        const pid = el.dataset.pid;
        if (state.swapLineupIdx !== null && state.swapLineupIdx !== undefined) {
          const existingIdx = arr.indexOf(pid);
          if (existingIdx >= 0) {
            const tmp = arr[state.swapLineupIdx];
            arr[state.swapLineupIdx] = pid;
            arr[existingIdx] = tmp;
          } else {
            arr[state.swapLineupIdx] = pid;
          }
          state.swapLineupIdx = null;
        }
        render();
        return;
      }

      // ---- 練習設定 / 春季キャンプ ----
      if (act === 'set-camp-filter') { state.campFilter = el.dataset.filter; state.selectedPlayerId = null; render(); return; }
      if (act === 'set-camp-subtab') { state.campSubTab = el.dataset.tab; render(); return; }
      if (act === 'set-practice') {
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) p.practiceMenu = el.dataset.menu;
        render();
        return;
      }
      if (act === 'run-camp') {
        const team = state.teams[state.userTeamId];
        const trainLvl = team.finance?.facilityLevel?.training || 2;
        const coachBoost = 1 + (state.coaches.length * 0.06) + (trainLvl - 2) * 0.08;
        team.roster.forEach((p) => S().applyPractice(p, p.practiceMenu, coachBoost));
        pushNews(`🔥 ${team.shortName} 完成特訓結算！教練團與訓練設施加成生效。`);
        render();
        return;
      }

      // ---- 紀錄室 ----
      if (act === 'rec-filter') {
        state.recordsUI[el.dataset.field] = el.dataset.val;
        if (el.dataset.field === 'kind') {
          state.recordsUI.sortKey = el.dataset.val === 'batter' ? 'avg' : 'era';
        }
        render();
        return;
      }

      // ---- 季後賽 & 國際賽 ----
      if (act === 'postseason-step') { advancePostseasonDay(); render(); return; }
      if (act === 'postseason-all') {
        let guard = 0;
        while (['cs_first', 'cs_final', 'japan_series'].includes(state.phase) && guard < 30) {
          advancePostseasonDay();
          guard++;
        }
        render();
        return;
      }
      if (act === 'wbc-start') { startInternationalTournament(); render(); return; }
      if (act === 'wbc-next') { playNextWBCMatch(); render(); return; }
      if (act === 'wbc-sim-all') {
        if (!state.wbc) startInternationalTournament();
        while (!state.wbc.finished) playNextWBCMatch();
        render();
        return;
      }
      if (act === 'next-season') {
        if (confirm(`確認結束 ${state.year} 年球季並進入 ${state.year + 1} 年春訓？（將執行年齡＋1、成績滾入生涯通算與能力成長衰退）`)) {
          proceedToNextSeason();
          render();
        }
        return;
      }

      // ---- 新外國人探索 ----
      if (act === 'foreign-dispatch') {
        const region = el.dataset.region || 'ALL';
        if (!spendFunds(12000)) return;
        state.teams[state.userTeamId].finance.expenses.scouting += 12000;
        state.foreignScouting.region = region;
        state.foreignScouting.candidates = buildForeignScoutPool(region);
        pushNews(`海外スカウト派遣完成（${region}），帶回 8 名新外國人候補報告！`);
        render();
        return;
      }
      if (act === 'foreign-investigate') {
        const c = state.foreignScouting.candidates.find((x) => x.id === el.dataset.cid);
        if (c && !c.signed && spendFunds(3000)) {
          state.teams[state.userTeamId].finance.expenses.scouting += 3000;
          c.reportPct = D().clamp(c.reportPct + 35, 10, 100);
          render();
        }
        return;
      }
      if (act === 'foreign-sign') {
        const c = state.foreignScouting.candidates.find((x) => x.id === el.dataset.cid);
        const team = state.teams[state.userTeamId];
        if (c && !c.signed) {
          if (team.roster.length >= 70) { alert('支配下已達 70 人上限！'); return; }
          if (!spendFunds(c.askSalary)) return;
          c.signed = true;
          c.player.teamId = team.id;
          team.roster.push(c.player);
          S().ensureTeamLineups(team);
          pushNews(`新外國人獲得！${c.player.name} 以年俸 ${c.askSalary.toLocaleString()}P 加盟 ${team.shortName}！`);
          render();
        }
        return;
      }

      // ---- 球團財務・設施升級 ----
      if (act === 'upgrade-facility') {
        const key = el.dataset.key;
        const fin = state.teams[state.userTeamId].finance;
        const cur = fin.facilityLevel[key] || 1;
        if (cur >= 5) { alert('此設施已達最高等級 Lv.5！'); return; }
        const cost = cur * 85000;
        if (!spendFunds(cost)) return;
        fin.facilityLevel[key] = cur + 1;
        fin.expenses.facility += cost;
        fin.fanPopularity = D().clamp(fin.fanPopularity + 4, 30, 100);
        pushNews(`🏟 球團設施投資完成：${key} 升級至 Lv.${cur + 1}！`);
        render();
        return;
      }
      if (act === 'adjust-ticket') {
        const fin = state.teams[state.userTeamId].finance;
        fin.ticketPrice = D().clamp(fin.ticketPrice + Number(el.dataset.delta), 2200, 6500);
        render();
        return;
      }

      // ---- ドラフト指名（含其他 11 球團同輪指名） ----
      if (act === 'draft-filter') { state.draftFilter = el.dataset.val; render(); return; }
      if (act === 'draft-sort') { state.draftSortKey = el.dataset.key; render(); return; }
      if (act === 'refresh-draft') { state.draftPool = buildDraftPool(state.year); state.draftRound = 1; render(); return; }
      if (act === 'scout-draft') {
        const c = state.draftPool.find((x) => x.id === el.dataset.did);
        if (c && spendFunds(1500)) {
          state.teams[state.userTeamId].finance.expenses.scouting += 1500;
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
          return;
        }
        // （保留原本保底邏輯）
      }
        if (!c || c.drafted) return;
        if (myTeam.roster.length >= 70) { alert('支配下已達 70 人上限！'); return; }
        if (!spendFunds(c.contractBonus)) return;

        c.drafted = true;
        c.draftedBy = myTeam.shortName;
        c.draftRound = state.draftRound;
        c.player.teamId = myTeam.id;
        myTeam.roster.push(c.player);

        // 其他 11 球團同步進行本輪自動指名
        Object.values(state.teams).filter((t) => t.id !== myTeam.id).forEach((cpuTeam) => {
          const avail = state.draftPool.filter((x) => !x.drafted).sort((a, b) => b.potMax - a.potMax);
          const pickCand = avail[D().randInt(0, Math.min(2, avail.length - 1))];
          if (pickCand) {
            pickCand.drafted = true;
            pickCand.draftedBy = cpuTeam.shortName;
            pickCand.draftRound = state.draftRound;
            pickCand.player.teamId = cpuTeam.id;
            cpuTeam.roster.push(pickCand.player);
          }
        });

        pushNews(`ドラフト第${state.draftRound}巡目：${myTeam.shortName} 成功指名 ${c.player.name}（${c.category}）！`);
        state.draftRound = (state.draftRound || 1) + 1;
        render();
        return;
      }

      // ---- 契約更改 / 複數年 / 自由契約 / 引退慰留 / 教練・球探轉身 ----
      if (act === 'contract-tab') { state.contractTab = el.dataset.tab; render(); return; }
      if (act === 'contract-renew' || act === 'contract-multi') {
        const team = state.teams[state.userTeamId];
        const p = team.roster.find((x) => x.id === el.dataset.pid);
        if (!p) return;
        const mult = act === 'contract-multi' ? 1.12 : 1.0;
        const amt = Math.round(Number(el.dataset.want) * mult);
        p.salary = amt;
        pushNews(`${act === 'contract-multi' ? '複数年契約' : '契約更改'}：${p.name} 以年俸 ${amt.toLocaleString()}P 完成續約。`);
        render();
        return;
      }
      if (act === 'contract-retain') {
        const p = state.teams[state.userTeamId].roster.find((x) => x.id === el.dataset.pid);
        if (p) {
          p.salary = Math.max(2000, Math.round(p.salary * 0.8));
          pushNews(`引退慰留成功！老將 ${p.name} 決定再戰一年！`);
          render();
        }
        return;
      }
      if (act === 'contract-release') {
        const team = state.teams[state.userTeamId];
        const idx = team.roster.findIndex((x) => x.id === el.dataset.pid);
        if (idx >= 0) {
          const [removed] = team.roster.splice(idx, 1);
          state.freeAgents.unshift({
            id: `FREE_${Date.now().toString(36)}`,
            player: removed,
            status: '自由契約',
            prevSalary: removed.salary,
            askSalary: Math.max(600, Math.round(removed.salary * 0.65)),
            signed: false
          });
          S().ensureTeamLineups(team);
          pushNews(`自由契約：${removed.name} 遭到戰力外通知，轉入自由契約市場。`);
          render();
        }
        return;
      }
      if (act === 'contract-convert') {
        const team = state.teams[state.userTeamId];
        const role = el.dataset.role || '打撃コーチ';
        const idx = team.roster.findIndex((x) => x.id === el.dataset.pid);
        if (idx >= 0) {
          const [p] = team.roster.splice(idx, 1);
          checkHallOfFame(p, team.shortName);
          const trainRank = p.stars >= 430 ? 'A' : p.stars >= 340 ? 'B' : 'C';
          const analyzeRank = p.stars >= 400 ? 'B' : 'C';
          state.coaches.unshift({
            id: `CO_${Date.now().toString(36)}`,
            name: p.name,
            role,
            age: p.age,
            years: 1,
            salary: Math.max(2500, Math.round(p.stars * 12)),
            trainRank,
            analyzeRank,
            style: p.isPitcher ? '本格派指導' : 'スラッガータイプ',
            teachAbilities: p.abilities.slice(0, 3)
          });
          S().ensureTeamLineups(team);
          pushNews(`引退転身：${p.name} 正式就任 ${team.shortName}【${role}】（育成力 ${trainRank}）！`);
          render();
        }
        return;
      }

      // ---- FA 交渉 & 自由契約獲得 ----
      if (act === 'fa-subtab') { state.faSubTab = el.dataset.tab; render(); return; }
      if (act === 'refresh-fa') { state.faPool = buildFaPool(state.teams); state.freeAgents = buildFreeAgentMarket(); render(); return; }
      if (act === 'sign-fa') {
        const f = state.faPool.find((x) => x.id === el.dataset.fid);
        const team = state.teams[state.userTeamId];
        if (!f || f.signed) return;
        if (team.roster.length >= 70) { alert('支配下已達 70 人上限！'); return; }
        if (!spendFunds(f.askSalary)) return;
        f.signed = true;
        f.signedTeamId = team.id;
        f.player.teamId = team.id;
        f.player.salary = f.askSalary;
        team.roster.push(f.player);
        S().ensureTeamLineups(team);
        pushNews(`FA獲得成立！${f.player.name}（ランク${f.rank}）以 ${f.askSalary.toLocaleString()}P × ${f.years}年加盟 ${team.shortName}！`);
        render();
        return;
      }
      if (act === 'sign-free-agent') {
        const fa = state.freeAgents.find((x) => x.id === el.dataset.fid);
        const team = state.teams[state.userTeamId];
        if (!fa || fa.signed) return;
        if (team.roster.length >= 70) { alert('支配下已達 70 人上限！'); return; }
        if (!spendFunds(fa.askSalary)) return;
        fa.signed = true;
        fa.player.teamId = team.id;
        fa.player.salary = fa.askSalary;
        team.roster.push(fa.player);
        S().ensureTeamLineups(team);
        pushNews(`自由契約獲得：${fa.player.name} 加盟 ${team.shortName}！`);
        render();
        return;
      }

      // ---- トレード（含現金籌碼） ----
      if (act === 'trade-toggle-offer') {
        const id = el.dataset.pid;
        const arr = state.tradeUI.offerIds;
        state.tradeUI.offerIds = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr.slice(0, 2), id];
        render();
        return;
      }
      if (act === 'trade-toggle-want') {
        const id = el.dataset.pid;
        const arr = state.tradeUI.wantIds;
        state.tradeUI.wantIds = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr.slice(0, 2), id];
        render();
        return;
      }
      if (act === 'trade-funds') {
        const side = el.dataset.side;
        const delta = Number(el.dataset.delta);
        if (side === 'offer') state.tradeUI.offerFunds = D().clamp((state.tradeUI.offerFunds || 0) + delta, 0, 200000);
        else state.tradeUI.wantFunds = D().clamp((state.tradeUI.wantFunds || 0) + delta, 0, 200000);
        render();
        return;
      }
      if (act === 'exec-trade') {
        const myTeam = state.teams[state.userTeamId];
        const partner = state.teams[state.tradeUI.partnerId];
        const offers = state.tradeUI.offerIds.map((id) => myTeam.roster.find((p) => p.id === id)).filter(Boolean);
        const wants = state.tradeUI.wantIds.map((id) => partner.roster.find((p) => p.id === id)).filter(Boolean);
        const offerVal = offers.reduce((s, p) => s + p.stars, 0) + (state.tradeUI.offerFunds || 0) / 250;
        const wantVal = wants.reduce((s, p) => s + p.stars, 0) + (state.tradeUI.wantFunds || 0) / 250;

        if (wantVal <= 0 || offerVal < wantVal * 0.86) {
          alert('相手球団拒絕了這筆交易提案（可追加選手或現金籌碼提升成功率）。');
          return;
        }
        if ((state.tradeUI.offerFunds || 0) > 0 && !spendFunds(state.tradeUI.offerFunds)) return;
        myTeam.finance.funds += (state.tradeUI.wantFunds || 0);
        state.funds = myTeam.finance.funds;

        offers.forEach((p) => {
          myTeam.roster = myTeam.roster.filter((x) => x.id !== p.id);
          p.teamId = partner.id;
          partner.roster.push(p);
        });
        wants.forEach((p) => {
          partner.roster = partner.roster.filter((x) => x.id !== p.id);
          p.teamId = myTeam.id;
          myTeam.roster.push(p);
        });
        state.tradeUI.offerIds = [];
        state.tradeUI.wantIds = [];
        state.tradeUI.offerFunds = 0;
        state.tradeUI.wantFunds = 0;
        S().ensureTeamLineups(myTeam);
        S().ensureTeamLineups(partner);
        pushNews(`🤝 トレード成立！${myTeam.shortName}（${offers.map((p) => p.name).join('・') || '現金'}）⇄ ${partner.shortName}（${wants.map((p) => p.name).join('・') || '現金'}）`);
        render();
        return;
      }

      // ---- 存檔 / 匯出 / 重開 ----
      if (act === 'save-game') { saveGame(); return; }
      if (act === 'export-save') { exportSaveJSON(); return; }
      if (act === 'reset-game') {
        if (confirm('確定要重新開啟一個全新賽季嗎？')) {
          stopFastForward();
          state = createNewGame(2026);
          render();
        }
        return;
      }
    });

    // 下拉選單與輸入變更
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
        if (p) {
          p.roleSlot = el.value;
          team.rotation = [];
          S().ensureTeamLineups(team);
        }
        render();
      } else if (act === 'set-team-thinking') {
        state.teamSettings[el.dataset.key] = el.value;
        render();
      } else if (act === 'switch-team') {
        state.userTeamId = el.value;
        state.funds = state.teams[state.userTeamId].finance.funds;
        state.lineupMode = state.teams[state.userTeamId].league === 'PL' ? 'DH' : 'NODH';
        state.selectedPlayerId = null;
        state.swapLineupIdx = null;
        state.tradeUI = { partnerId: Object.keys(state.teams).find((id) => id !== state.userTeamId), offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 };
        render();
      } else if (act === 'trade-partner') {
        state.tradeUI.partnerId = el.value;
        state.tradeUI.wantIds = [];
        render();
      } else if (act === 'import-save-file') {
        const file = el.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const loaded = migrateLoadedState(JSON.parse(reader.result));
            if (loaded) {
              state = loaded;
              pushNews('已成功匯入外部存檔 JSON！');
              render();
            }
          } catch (err) {
            alert('JSON 存檔格式錯誤，無法讀取。');
          }
        };
        reader.readAsText(file);
      }
    });
  }

  function init() {
    state = loadGame() || createNewGame(2026);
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
