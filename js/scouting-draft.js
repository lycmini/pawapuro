/**
 * js/scouting-draft.js
 * 國內球探 4 維度分層解鎖 / 真實 NPB ドラフト会議 (第1指名抽選+逆順位蛇形+育成選秀) / 2P 獨立不撞人新外國人探索與報價
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  function D() {
    return PawaSim.Data;
  }

  function pushLog(gameState, type, text) {
    gameState.logs.unshift({
      date: gameState.currentDate,
      type: type || 'scout',
      text
    });
    if (gameState.logs.length > 300) gameState.logs.length = 300;
  }

  // =========================================================
  // 1. 國內選秀候補名單生成（高校生 / 大学生 / 社会人・独立）
  // =========================================================
  const SCHOOL_PREFIX = [
    '大阪桐', '横浜', '仙台育', '報徳', '智弁', '履正', '花巻東', '明徳', '健大高', '星稜',
    '慶応', '早稲田', '明治', '法政', '青学', '立教', '亜細亜', '東海', '駒澤', '国学院',
    'トヨタ', 'ENEOS', 'NTT東', '日本生命', '三菱重工', 'ホンダ', 'JR東', '徳島IS', '新潟AB'
  ];

  const HIDDEN_TRAITS = [
    { id: 'clutch_mental', label: '大舞台に強い鉄のメンタル（抗壓極佳）', positive: true },
    { id: 'hard_worker',   label: '練習の虫・高い成長意欲（練習效率高）', positive: true },
    { id: 'leader',        label: '主将経験あり・優れたリーダーシップ', positive: true },
    { id: 'glass_elbow',   label: '過去に右肘・肩の疲労歴あり（需控管用球）', positive: false },
    { id: 'mlb_dream',     label: '将来的なポスティング志向が強い', positive: false },
    { id: 'late_bloomer',  label: '伸びしろ絶大の大器晩成タイプ', positive: true },
    { id: 'high_ego',      label: 'プライドが高く年俸評価にシビア', positive: false }
  ];

  const DRAFT_SIGNING_BONUS = {
    1: 10000, // 1 億円
    2: 6500,  // 6,500 万円
    3: 4500,  // 4,500 万円
    4: 3000,  // 3,000 万円
    5: 2000,  // 2,000 万円
    6: 1500,  // 1,500 万円
    ikusei: 300 // 育成支度金 300 万円
  };

  function generateSingleProspect(year, tierRoll) {
    const category = D().pick(['高校生', '高校生', '大学生', '大学生', '社会人', '独立L']);
    const age =
      category === '高校生' ? 18 :
      category === '大学生' ? 22 :
      category === '社会人' ? D().randInt(23, 25) : D().randInt(20, 24);

    const isPitcher = Math.random() < 0.46;
    const mainPos = isPitcher ? 'P' : D().pick(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']);
    const tier =
      tierRoll < 0.14 ? 'star' :       // ドラ1競合級大物
      tierRoll < 0.42 ? 'regular' :    // 上位〜中位即戰力／高潛力
      tierRoll < 0.78 ? 'prospect' :   // 中後段育成素材
      'ikusei';                        // 育成候補

    const basePlayer = D().createPlayer({
      teamId: null,
      mainPos,
      tier: tier === 'star' ? 'regular' : tier, // 新秀初期尚未完全長成，但潛力上限極高
      age,
      proYears: 0,
      startYear: year,
      pitcherRole: isPitcher ? D().pick(['SP', 'SP', 'RP', 'CL']) : undefined
    });

    // 調整新秀的真實能力與超高浮動潛力天花板
    if (tier === 'star') {
      if (isPitcher) {
        basePlayer.pitching.velocity = D().clamp(basePlayer.pitching.velocity + D().randInt(2, 6), 144, 160);
        basePlayer.pitching.control = D().clamp(basePlayer.pitching.control + D().randInt(4, 12), 45, 85);
      } else {
        basePlayer.batting.contact = D().clamp(basePlayer.batting.contact + D().randInt(4, 12), 45, 82);
        basePlayer.batting.power = D().clamp(basePlayer.batting.power + D().randInt(5, 14), 48, 86);
      }
      D().calculateStarRating(basePlayer);
      basePlayer.potentialCeiling = D().clamp(basePlayer.stars + D().randInt(160, 320), 420, 880);
    } else if (tier === 'regular') {
      basePlayer.potentialCeiling = D().clamp(basePlayer.stars + D().randInt(110, 240), 320, 760);
    } else if (tier === 'prospect') {
      basePlayer.potentialCeiling = D().clamp(basePlayer.stars + D().randInt(90, 220), 260, 680);
    } else {
      basePlayer.potentialCeiling = D().clamp(basePlayer.stars + D().randInt(80, 250), 210, 640);
    }

    const schoolSuffix = category === '高校生' ? '高' : category === '大学生' ? '大' : '';
    const school = D().pick(SCHOOL_PREFIX) + schoolSuffix;
    const hiddenTrait = D().pick(HIDDEN_TRAITS);
    if (hiddenTrait.id === 'mlb_dream') basePlayer.postingInterest = true;
    if (hiddenTrait.id === 'high_ego') basePlayer.ego = D().randInt(78, 95);

    const mediaRank =
      tier === 'star' ? 'S (ドラ1競合候補)' :
      tier === 'regular' ? 'A (上位指名候補)' :
      tier === 'prospect' ? 'B (中・下位候補)' : 'C (隠し玉・育成候補)';

    return {
      id: D().nextId('drf'),
      year,
      category,
      school,
      mediaRank,
      trueTier: tier,
      hiddenTrait,
      truePlayer: basePlayer,
      // 每個球團獨立保存的調查度、雜訊種子與鎖定狀態
      scoutProgressByTeam: {}, // { [teamId]: 0..100 }
      noiseSeed: Math.random() * 2 - 1, // -1..+1，供分析力低時產生一致的估算誤差
      draftedBy: null,
      draftRoundLabel: null
    };
  }

  function refreshAnnualDraftPool(gameState) {
    const pool = [];
    const total = 78; // 每年 78 名具代表性的ドラフト候補（覆蓋 12 隊 × 支配下＋育成）
    for (let i = 0; i < total; i++) {
      const roll = i < 10 ? 0.05 : i < 32 ? 0.25 : i < 60 ? 0.58 : 0.90;
      pool.push(generateSingleProspect(gameState.year, roll));
    }
    // 稍微打散順序，並讓高知名度選手有些初始 10% 基本檔案
    pool.sort((a, b) => b.truePlayer.stars - a.truePlayer.stars + D().randInt(-45, 45));
    gameState.draftPool = pool;
    gameState.scoutFocusByTeam = {};
    Object.keys(gameState.teams).forEach((tid) => {
      gameState.scoutFocusByTeam[tid] = [];
    });
    pushLog(gameState, 'scout', `${gameState.year}年度 ドラフト候補リスト（${total}名）が更新されました。国内スカウト派遣が可能です。`);
    return pool;
  }

  // =========================================================
  // 2. 國內球探 4 維度（調查力・分析力・人脈 ＋ 球隊聲譽）調查系統
  // =========================================================
  function toggleScoutFocus(gameState, teamId, prospectId) {
    if (!gameState.scoutFocusByTeam) gameState.scoutFocusByTeam = {};
    if (!gameState.scoutFocusByTeam[teamId]) gameState.scoutFocusByTeam[teamId] = [];
    const list = gameState.scoutFocusByTeam[teamId];
    const idx = list.indexOf(prospectId);
    if (idx >= 0) {
      list.splice(idx, 1);
      return { ok: true, focused: false, count: list.length };
    }
    const MAX_FOCUS = 6; // 同時重點追蹤最多 6 名選手，創造有限時間的取捨
    if (list.length >= MAX_FOCUS) {
      return { ok: false, error: `同時重點追蹤上限為 ${MAX_FOCUS} 名，請先取消其他候補或加速完成現有調查。` };
    }
    list.push(prospectId);
    return { ok: true, focused: true, count: list.length };
  }

  // 立即派遣緊急視察（花費少量經費，依 4 維度大幅推進該名新秀調查進度）
  function dispatchUrgentDomesticScout(gameState, teamId, prospectId) {
    const team = gameState.teams[teamId];
    const prospect = (gameState.draftPool || []).find((p) => p.id === prospectId);
    if (!team || !prospect) return { ok: false, error: '找不到指定選秀候補' };
    const curr = prospect.scoutProgressByTeam[teamId] || 0;
    if (curr >= 100) return { ok: false, error: '該選手已完成 100% 完全解析' };

    const fee = 600; // 600 万円緊急派遣差旅費
    if (team.funds < fee) return { ok: false, error: `資金不足（需要 ${fee} 万円）` };

    team.funds -= fee;
    team.finances.upkeepExpense += fee;

    // 推進量由「調查力」與「人脈＋球隊聲譽」共同決定
    const inv = team.scoutTeam.investigation || 50;
    const net = team.scoutTeam.network || 50;
    const rep = team.reputation || 50;
    const gain = Math.round(14 + inv * 0.24 + (net + rep) * 0.08);
    const nextVal = D().clamp(curr + gain, 0, 100);
    prospect.scoutProgressByTeam[teamId] = nextVal;

    pushLog(gameState, 'scout', `【緊急視察】${team.shortName} 球探視察 ${prospect.truePlayer.name}（調查度 ${curr}% → ${nextVal}%）`);
    return { ok: true, progress: nextVal, gain };
  }

  // 每日自動推進重點追蹤名單的調查度（由 sim-engine.js 每日呼叫）
  function advanceDailyScouting(gameState) {
    if (!gameState.draftPool || gameState.draftPool.length === 0) return [];
    const alerts = [];
    const humanIds = [gameState.p1TeamId].concat(gameState.mode === '2P' ? [gameState.p2TeamId] : []);

    humanIds.forEach((teamId) => {
      const team = gameState.teams[teamId];
      if (!team) return;
      const focusIds = (gameState.scoutFocusByTeam && gameState.scoutFocusByTeam[teamId]) || [];
      const inv = team.scoutTeam.investigation || 50;
      const net = team.scoutTeam.network || 50;
      const rep = team.reputation || 50;

      // 4 維度決定每日進度推進速度（球探越強、聲譽越高，花越少天就能摸透）
      const dailyRate = 0.65 + (inv / 55) + (net / 140) + (rep / 180);

      // 重點追蹤名單快速推進
      focusIds.forEach((pid) => {
        const pr = gameState.draftPool.find((x) => x.id === pid);
        if (!pr) return;
        const prev = pr.scoutProgressByTeam[teamId] || 0;
        if (prev >= 100) return;
        const next = D().clamp(Number((prev + dailyRate).toFixed(1)), 0, 100);
        pr.scoutProgressByTeam[teamId] = next;
        if (prev < 90 && next >= 90) {
          const msg = `${team.shortName} 球探完成「${pr.truePlayer.name}」深度完全解析（${Math.floor(next)}%）！`;
          pushLog(gameState, 'scout', `【調査完了】${msg}`);
          alerts.push(msg);
        }
      });

      // 非重點選手也會因調查力與人脈緩慢累積零星情報（上限 35%）
      if (Math.random() < inv / 160) {
        const randPr = D().pick(gameState.draftPool);
        if (randPr) {
          const prev = randPr.scoutProgressByTeam[teamId] || 0;
          if (prev < 35) {
            randPr.scoutProgressByTeam[teamId] = Math.min(35, Number((prev + 1.5 + inv * 0.03).toFixed(1)));
          }
        }
      }
    });

    return alerts;
  }

  /**
   * 依球探 4 維度與當前調查度（0% ~ 100%）產生「分層解鎖視圖」
   * - 0% ~ 24%：初探名冊（大範圍星數區間、核心能力迷霧？）
   * - 25% ~ 59%：實戰視察（基礎能力區間、初步短評、高分析力透出特能線索、高人脈提早透出隱藏情報）
   * - 60% ~ 89%：深度追蹤（收斂誤差、變化球輪廓、動態潛力傾向）
   * - 90% ~ 100%：完全解析（高精準評估、完整特能清單、隱藏情報與球隊聲譽指名回饋）
   */
  function getProspectViewForTeam(gameState, teamId, prospect) {
    const team = gameState.teams[teamId];
    const tp = prospect.truePlayer;
    const progress = Math.floor(prospect.scoutProgressByTeam[teamId] || 0);
    const analysis = team ? (team.scoutTeam.analysis || 50) : 50;
    const network = team ? (team.scoutTeam.network || 50) : 50;
    const reputation = team ? (team.reputation || 50) : 50;

    // 分析力決定誤差寬度（分析力 95 時誤差極小；分析力 30 時誤差偏大）
    const analysisFactor = D().clamp((115 - analysis) / 80, 0.25, 1.35);
    const stage =
      progress >= 90 ? 4 :
      progress >= 60 ? 3 :
      progress >= 25 ? 2 : 1;

    const stageLabel =
      stage === 4 ? '完全解析 (90~100%)' :
      stage === 3 ? '深度追蹤 (60~89%)' :
      stage === 2 ? '實戰視察 (25~59%)' : '初探建檔 (0~24%)';

    function formatRange(trueVal, baseSpread, minV, maxV) {
      const spread = Math.max(2, Math.round(baseSpread * analysisFactor));
      const bias = Math.round(prospect.noiseSeed * spread * 0.45);
      const low = D().clamp(trueVal + bias - spread, minV, maxV);
      const high = D().clamp(trueVal + bias + spread, minV, maxV);
      if (stage === 4 && analysis >= 75) return `${trueVal} (${D().scoreToRank(trueVal)})`;
      return `${low}〜${high}`;
    }

    // 預估星數區間
    const starSpread = stage === 1 ? 85 : stage === 2 ? 48 : stage === 3 ? 22 : 6;
    const starLow = D().clamp(Math.round(tp.stars + prospect.noiseSeed * starSpread * 0.4 - starSpread * analysisFactor), 50, 850);
    const starHigh = D().clamp(Math.round(tp.stars + prospect.noiseSeed * starSpread * 0.4 + starSpread * analysisFactor), starLow + 8, 950);
    const starEstimate = (stage === 4 && analysis >= 70) ? `★${tp.stars}` : `★${starLow}〜${starHigh}`;

    // 能力值分層解鎖
    let statsView = {};
    if (stage === 1) {
      statsView = tp.isPitcher
        ? { velocity: '？', control: '？', stamina: '？', pitches: '未確認' }
        : { trajectory: '？', contact: '？', power: '？', speed: '？', arm: '？', fielding: '？', catching: '？' };
    } else {
      const sp = stage === 2 ? 16 : stage === 3 ? 8 : 3;
      if (tp.isPitcher) {
        statsView = {
          velocity: `${formatRange(tp.pitching.velocity, stage === 2 ? 5 : 2, 130, 165)} km/h`,
          control: formatRange(tp.pitching.control, sp, 15, 99),
          stamina: formatRange(tp.pitching.stamina, sp, 15, 99),
          pitches: stage >= 3
            ? tp.pitching.pitches.map((x) => `${x.name}(Lv.${stage === 4 ? x.level : '?'})`).join(' / ')
            : `変化球 ${tp.pitching.pitches.length} 球種確認`
        };
      } else {
        statsView = {
          trajectory: stage >= 3 ? String(tp.batting.trajectory) : '2〜4',
          contact: formatRange(tp.batting.contact, sp, 15, 99),
          power: formatRange(tp.batting.power, sp, 15, 99),
          speed: formatRange(tp.batting.speed, sp, 15, 99),
          arm: formatRange(tp.batting.arm, sp, 15, 99),
          fielding: formatRange(tp.batting.fielding, sp, 15, 99),
          catching: formatRange(tp.batting.catching, sp, 15, 99)
        };
      }
    }

    // 特殊能力揭露（隨調查度與分析力逐步解鎖）
    let revealedAbilities = [];
    if (stage === 4) {
      revealedAbilities = tp.abilities.slice();
    } else if (stage === 3) {
      revealedAbilities = tp.abilities.slice(0, Math.max(1, Math.ceil(tp.abilities.length * 0.65)));
    } else if (stage === 2 && analysis >= 62 && tp.abilities.length > 0) {
      revealedAbilities = [tp.abilities[0], '他、未確認...'];
    }

    // 潛力上限評估（高分析力更準確）
    let potentialText = '未確認（調查度 60% 以上解鎖）';
    if (stage >= 3) {
      const room = tp.potentialCeiling - tp.stars;
      const accurateRoom = room + (analysis < 55 ? prospect.noiseSeed * 55 : 0);
      if (accurateRoom >= 200) potentialText = '特大（球界を代表する超大物の器）';
      else if (accurateRoom >= 130) potentialText = '大（将来の中心主力候補）';
      else if (accurateRoom >= 70) potentialText = '中（堅実な一軍戦力見込み）';
      else potentialText = '早熟（即戦力だが伸びしろは限定的）';
    }

    // 隱藏情報（由「人脈」決定提早解鎖門檻）
    const networkThreshold = D().clamp(88 - Math.round(network * 0.55), 30, 82);
    const hiddenIntel = progress >= networkThreshold
      ? prospect.hiddenTrait.label
      : `未取得（需調查度 ${networkThreshold}% 以上，強化球探「人脈」可提早揭露）`;

    // 球隊聲譽影響指名意願／摸底回饋
    let reputationFeedback = '調查度達 60% 後可確認選手對本球團的入團意願';
    if (stage >= 3) {
      if (reputation >= 72) reputationFeedback = '「是非この球団でプレーしたい！」（聲譽高・交涉極有利）';
      else if (reputation >= 45) reputationFeedback = '「指名されれば前向きに検討したい」（評價中立）';
      else reputationFeedback = '「育成環境や起用方針を慎重に見極めたい」（聲譽偏低）';
    }

    return {
      prospectId: prospect.id,
      name: tp.name,
      category: prospect.category,
      school: prospect.school,
      age: tp.age,
      mainPos: tp.mainPos,
      throws: tp.throws,
      bats: tp.bats,
      mediaRank: prospect.mediaRank,
      progress,
      stage,
      stageLabel,
      starEstimate,
      statsView,
      revealedAbilities,
      potentialText,
      hiddenIntel,
      reputationFeedback,
      draftedBy: prospect.draftedBy,
      draftRoundLabel: prospect.draftRoundLabel,
      isFocused: ((gameState.scoutFocusByTeam && gameState.scoutFocusByTeam[teamId]) || []).includes(prospect.id)
    };
  }

  // =========================================================
  // 3. 真實 NPB ドラフト会議（第1指名入札抽選 ＋ 逆順位蛇形 ＋ 育成選秀）
  // =========================================================
  function prepareDraftMeeting(gameState) {
    if (!gameState.draftPool || gameState.draftPool.length === 0) {
      refreshAnnualDraftPool(gameState);
    }

    // 依剛結束球季的 12 球團戰績「由弱到強」排序（逆順位制基準）
    const allTeams = Object.values(gameState.teams).slice().sort((a, b) => {
      if (a.lastYearWinPct !== b.lastYearWinPct) return a.lastYearWinPct - b.lastYearWinPct;
      return b.lastYearRank - a.lastYearRank;
    });
    const reverseOrderIds = allTeams.map((t) => t.id);

    const humanIds = [gameState.p1TeamId].concat(gameState.mode === '2P' ? [gameState.p2TeamId] : []);

    gameState.phase = 'draft';
    gameState.draftState = {
      year: gameState.year,
      stage: 'ROUND1_BID', // ROUND1_BID -> SNAKE -> IKUSEI -> DONE
      round: 1,            // 1..6 (Shihaika), 1..3 (Ikusei)
      reverseOrderIds,
      round1ConfirmedTeams: [], // 已中籤確定第 1 指名的球團
      round1PendingBids: {},    // { [teamId]: prospectId }
      snakeOrder: [],           // 本輪依序指名的 teamId 佇列
      snakeIndex: 0,
      passedTeams: [],          // 宣告「選択終了」的球團
      humanIds,
      picksHistory: [],         // { roundLabel, teamId, teamShort, prospectId, playerName, mainPos, stars, bonus }
      lotteryLogs: []           // 第 1 指名抽選現場紀錄
    };

    pushLog(gameState, 'milestone', `【${gameState.year}年 ドラフト会議開幕】第1指名は12球団同時入札・抽選制で実施されます！`);
    return gameState.draftState;
  }

  function finalizeDraftPick(gameState, teamId, prospect, roundLabel, isIkusei) {
    const team = gameState.teams[teamId];
    const bonus = isIkusei ? DRAFT_SIGNING_BONUS.ikusei : (DRAFT_SIGNING_BONUS[gameState.draftState.round] || 1500);
    const p = prospect.truePlayer;

    p.teamId = team.id;
    p.draftYear = gameState.year;
    p.draftRank = roundLabel;
    p.rosterStatus = isIkusei ? 'ikusei' : '2gun';
    p.number = isIkusei ? String(D().randInt(120, 149)) : String(D().randInt(11, 69));
    p.salary = isIkusei ? 300 : Math.max(600, Math.round(bonus * 0.14));
    p.growthHistory = [{
      year: gameState.year,
      age: p.age,
      stars: p.stars,
      note: `${roundLabel} 入団`
    }];

    // 契約金實際扣除（吃緊財務真實壓力）
    team.funds -= bonus;
    team.finances.acquisitionExpense += bonus;
    team.roster.push(p);

    prospect.draftedBy = team.id;
    prospect.draftRoundLabel = roundLabel;

    const entry = {
      roundLabel,
      teamId: team.id,
      teamShort: team.shortName,
      prospectId: prospect.id,
      playerName: p.name,
      mainPos: p.mainPos,
      stars: p.stars,
      bonus
    };
    gameState.draftState.picksHistory.unshift(entry);
    return entry;
  }

  function cpuPickBestAvailable(gameState, teamId, preferIkusei) {
    const avail = gameState.draftPool.filter((p) => !p.draftedBy);
    if (avail.length === 0) return null;
    const diff = D().CPU_DIFFICULTIES[gameState.cpuDifficulty] || D().CPU_DIFFICULTIES.normal;

    // 高難度 CPU 眼光更準，會精準挑選真實星數＋潛力天花板高的新秀
    const scored = avail.map((pr) => {
      const trueScore = pr.truePlayer.stars * 0.6 + pr.truePlayer.potentialCeiling * 0.4;
      const noise = (1.15 - diff.marketIQ) * D().randInt(-70, 70);
      return { pr, score: trueScore + noise };
    }).sort((a, b) => b.score - a.score);

    const topN = preferIkusei ? Math.min(5, scored.length) : Math.min(3, scored.length);
    return scored[D().randInt(0, topN - 1)].pr;
  }

  // 第 1 指名：人類監督送出入札（1P/2P 都送出後立即結算全 12 隊入札與現場抽選）
  function submitRound1Bid(gameState, teamId, prospectId) {
    const ds = gameState.draftState;
    if (!ds || ds.stage !== 'ROUND1_BID') return { ok: false, error: '目前非第 1 指名入札階段' };
    if (ds.round1ConfirmedTeams.includes(teamId)) return { ok: false, error: '貴球團已確定第 1 指名交涉權' };
    const prospect = gameState.draftPool.find((p) => p.id === prospectId && !p.draftedBy);
    if (!prospect) return { ok: false, error: '該名選手已被指名' };

    ds.round1PendingBids[teamId] = prospectId;

    // 檢查所有尚未中籤的人類監督是否皆已送出入札
    const pendingHumans = ds.humanIds.filter((tid) => !ds.round1ConfirmedTeams.includes(tid));
    const allHumansReady = pendingHumans.every((tid) => !!ds.round1PendingBids[tid]);
    if (!allHumansReady) {
      return { ok: true, waitingOpponent: true };
    }

    // CPU 尚未中籤球團同步送出入札
    const remainingTeams = ds.reverseOrderIds.filter((tid) => !ds.round1ConfirmedTeams.includes(tid));
    remainingTeams.forEach((tid) => {
      if (!ds.round1PendingBids[tid]) {
        const cpuChoice = cpuPickBestAvailable(gameState, tid, false);
        if (cpuChoice) ds.round1PendingBids[tid] = cpuChoice.id;
      }
    });

    // 統計重複競合並執行現場抽選
    const byProspect = {};
    remainingTeams.forEach((tid) => {
      const pid = ds.round1PendingBids[tid];
      if (!pid) return;
      if (!byProspect[pid]) byProspect[pid] = [];
      byProspect[pid].push(tid);
    });

    const roundLog = [];
    Object.keys(byProspect).forEach((pid) => {
      const bidders = byProspect[pid];
      const prospectObj = gameState.draftPool.find((p) => p.id === pid);
      if (!prospectObj) return;

      if (bidders.length === 1) {
        const winnerId = bidders[0];
        finalizeDraftPick(gameState, winnerId, prospectObj, 'ドラフト1位', false);
        ds.round1ConfirmedTeams.push(winnerId);
        roundLog.push(`【単独1位】${gameState.teams[winnerId].shortName} → ${prospectObj.truePlayer.name}（交渉権確定）`);
      } else {
        // 競合抽選！（球隊聲譽微幅提升氣氛，但本質依真實公平抽籤）
        const winnerId = D().pick(bidders);
        const losers = bidders.filter((id) => id !== winnerId);
        finalizeDraftPick(gameState, winnerId, prospectObj, 'ドラフト1位(競合)', false);
        ds.round1ConfirmedTeams.push(winnerId);
        const bidderNames = bidders.map((id) => gameState.teams[id].shortName).join('・');
        roundLog.push(`【${bidders.length}球団競合抽選】${prospectObj.truePlayer.name}（${bidderNames}）→ 🎯 ${gameState.teams[winnerId].shortName} が引き当て！外れ：${losers.map((id) => gameState.teams[id].shortName).join('・')}`);
      }
    });

    ds.lotteryLogs = roundLog.concat(ds.lotteryLogs);
    ds.round1PendingBids = {};

    // 若 12 球團全數確定第 1 指名 → 進入第 2 指名（逆順位蛇形制）
    if (ds.round1ConfirmedTeams.length >= 12) {
      startSnakeRound(gameState, 2);
      return { ok: true, lotteryRound: roundLog, movedToSnake: true };
    }

    // 否則尚有落選球團需進行「外れ1位」：若只剩 CPU 落選，自動跑完直到全 12 隊確定或輪到落選的人類監督
    const stillPendingHumans = ds.humanIds.filter((tid) => !ds.round1ConfirmedTeams.includes(tid));
    if (stillPendingHumans.length === 0) {
      while (ds.round1ConfirmedTeams.length < 12) {
        const rem = ds.reverseOrderIds.filter((tid) => !ds.round1ConfirmedTeams.includes(tid));
        const cpuMap = {};
        rem.forEach((tid) => {
          const pick = cpuPickBestAvailable(gameState, tid, false);
          if (pick) {
            if (!cpuMap[pick.id]) cpuMap[pick.id] = [];
            cpuMap[pick.id].push(tid);
          }
        });
        Object.keys(cpuMap).forEach((pid) => {
          const bidders = cpuMap[pid];
          const winnerId = D().pick(bidders);
          const pr = gameState.draftPool.find((p) => p.id === pid);
          if (pr) {
            finalizeDraftPick(gameState, winnerId, pr, 'ドラフト1位(外れ)', false);
            ds.round1ConfirmedTeams.push(winnerId);
          }
        });
      }
      startSnakeRound(gameState, 2);
      return { ok: true, lotteryRound: roundLog, movedToSnake: true };
    }

    return { ok: true, lotteryRound: roundLog, needHazure1: true, stillPendingHumans };
  }

  function startSnakeRound(gameState, roundNum) {
    const ds = gameState.draftState;
    ds.stage = 'SNAKE';
    ds.round = roundNum;
    // 真實 NPB 蛇形逆順位：第 2、4、6 輪由弱到強；第 3、5 輪由強到弱
    const active = ds.reverseOrderIds.filter((tid) => !ds.passedTeams.includes(tid));
    ds.snakeOrder = roundNum % 2 === 0 ? active.slice() : active.slice().reverse();
    ds.snakeIndex = 0;
    advanceCpuSnakePicks(gameState);
  }

  function startIkuseiStage(gameState) {
    const ds = gameState.draftState;
    ds.stage = 'IKUSEI';
    ds.round = 1;
    ds.passedTeams = [];
    ds.snakeOrder = ds.reverseOrderIds.slice();
    ds.snakeIndex = 0;
    pushLog(gameState, 'milestone', '支配下選秀結束！進入「育成選手選択会議」。');
    advanceCpuSnakePicks(gameState);
  }

  function advanceCpuSnakePicks(gameState) {
    const ds = gameState.draftState;
    while (ds.stage === 'SNAKE' || ds.stage === 'IKUSEI') {
      if (ds.snakeIndex >= ds.snakeOrder.length) {
        // 本輪結束
        if (ds.stage === 'SNAKE') {
          if (ds.round >= 5 || ds.passedTeams.length >= 12) {
            startIkuseiStage(gameState);
            continue;
          } else {
            ds.round++;
            const active = ds.reverseOrderIds.filter((tid) => !ds.passedTeams.includes(tid));
            if (active.length === 0) {
              startIkuseiStage(gameState);
              continue;
            }
            ds.snakeOrder = ds.round % 2 === 0 ? active.slice() : active.slice().reverse();
            ds.snakeIndex = 0;
            continue;
          }
        } else if (ds.stage === 'IKUSEI') {
          if (ds.round >= 2 || ds.passedTeams.length >= 12) {
            finishDraftMeeting(gameState);
            return;
          } else {
            ds.round++;
            const active = ds.reverseOrderIds.filter((tid) => !ds.passedTeams.includes(tid));
            if (active.length === 0) {
              finishDraftMeeting(gameState);
              return;
            }
            ds.snakeOrder = ds.round % 2 === 1 ? active.slice() : active.slice().reverse();
            ds.snakeIndex = 0;
            continue;
          }
        }
      }

      const currentTid = ds.snakeOrder[ds.snakeIndex];
      if (ds.passedTeams.includes(currentTid)) {
        ds.snakeIndex++;
        continue;
      }

      // 輪到人類監督 → 停下來等待輸入
      if (ds.humanIds.includes(currentTid)) {
        return;
      }

      // CPU 自動指名或選擇終了
      const team = gameState.teams[currentTid];
      const isIkusei = ds.stage === 'IKUSEI';
      const bonus = isIkusei ? DRAFT_SIGNING_BONUS.ikusei : (DRAFT_SIGNING_BONUS[ds.round] || 1500);
      const shouldPass =
        team.funds < bonus * 1.4 ||
        (!isIkusei && ds.round >= 4 && Math.random() < 0.35) ||
        (isIkusei && ds.round >= 2 && Math.random() < 0.45);

      if (shouldPass) {
        ds.passedTeams.push(currentTid);
      } else {
        const chosen = cpuPickBestAvailable(gameState, currentTid, isIkusei);
        if (chosen) {
          const label = isIkusei ? `育成${ds.round}位` : `ドラフト${ds.round}位`;
          finalizeDraftPick(gameState, currentTid, chosen, label, isIkusei);
        } else {
          ds.passedTeams.push(currentTid);
        }
      }
      ds.snakeIndex++;
    }
  }

  function submitSnakeOrIkuseiPick(gameState, teamId, prospectId, passTurn) {
    const ds = gameState.draftState;
    if (!ds || (ds.stage !== 'SNAKE' && ds.stage !== 'IKUSEI')) {
      return { ok: false, error: '目前非輪流指名階段' };
    }
    const currentTid = ds.snakeOrder[ds.snakeIndex];
    if (currentTid !== teamId) {
      return { ok: false, error: `目前輪到 ${gameState.teams[currentTid].shortName} 指名` };
    }

    if (passTurn) {
      ds.passedTeams.push(teamId);
      ds.snakeIndex++;
      advanceCpuSnakePicks(gameState);
      return { ok: true, passed: true };
    }

    const prospect = gameState.draftPool.find((p) => p.id === prospectId && !p.draftedBy);
    if (!prospect) return { ok: false, error: '該名選手已被選走' };

    const isIkusei = ds.stage === 'IKUSEI';
    const label = isIkusei ? `育成${ds.round}位` : `ドラフト${ds.round}位`;
    const entry = finalizeDraftPick(gameState, teamId, prospect, label, isIkusei);
    ds.snakeIndex++;
    advanceCpuSnakePicks(gameState);
    return { ok: true, entry };
  }

  function finishDraftMeeting(gameState) {
    if (gameState.draftState) gameState.draftState.stage = 'DONE';
    pushLog(gameState, 'milestone', `${gameState.year}年 ドラフト会議が全て終了しました！`);

    // 銜接休賽季：海外 Posting 申請檢查 → 進入契約更改談薪
    if (PawaSim.ClubOps) {
      PawaSim.ClubOps.prepareOffseasonPostings(gameState);
      PawaSim.ClubOps.initContractNegotiations(gameState);
    }
  }

  // =========================================================
  // 4. 新外國人選手探索（2P 絕對獨立不撞人 ＋ 報價交涉 ＋ 7/31 期限）
  // =========================================================
  const FOREIGN_REGIONS = [
    { id: 'NA',    name: '北米 (MLB / 3A)',       nations: ['USA', 'CAN'],       costMult: 1.25, scoutFee: 2500, desc: '球速・長打力に優れる大物揃いだが年俸も高額' },
    { id: 'LATAM', name: '中南米 (LMB / 冬聯)',    nations: ['DOM', 'VEN', 'CUB'], costMult: 1.00, scoutFee: 1800, desc: '身体能力抜群の剛腕・スラッガーの宝庫' },
    { id: 'APAC',  name: 'アジア・大洋洲 (CPBL/ABL)', nations: ['TPE', 'KOR', 'AUS'], costMult: 0.78, scoutFee: 1200, desc: 'CP 値極高，適應日職球風速度快' }
  ];

  const FOREIGN_FIRST_NAMES = {
    USA: ['マイク', 'タイラー', 'マット', 'デビッド', 'トレバー', 'ブライアン', 'ケビン', 'ブランドン', 'エリック', 'コディ'],
    CAN: ['ジェームズ', 'ライアン', 'スコット', 'ノア', 'リアム'],
    DOM: ['フアン', 'カルロス', 'ルイス', 'ペドロ', 'ラファエル', 'ミゲル', 'ホセ', 'フェリックス', 'エクトル'],
    VEN: ['ミゲル', 'ロナルド', 'サルバドール', 'エドゥアルド', 'オスカー', 'ウィリアム'],
    CUB: ['ヨルダン', 'ライデル', 'アリエル', 'リバン', 'アルフレド', 'ユリスベル'],
    TPE: ['張', '林', '陳', '王', '吳', '黃', '蔡', '鄭', '許', '曾'],
    KOR: ['金', '李', '朴', '崔', '鄭', '姜'],
    AUS: ['アーロン', 'ティム', 'リアム', 'ジャック', 'ワーウィック']
  };

  function createForeignCandidate(regionObj, year, usedNamesSet) {
    const nat = D().pick(regionObj.nations);
    const isPitcher = Math.random() < 0.48;
    const mainPos = isPitcher ? 'P' : D().pick(['1B', '3B', 'LF', 'CF', 'RF', 'C']);
    const tier = Math.random() < 0.25 ? 'star' : Math.random() < 0.72 ? 'regular' : 'bench';

    // 確保跨 1P / 2P 池絕對不出現重複姓名（絕對不撞人）
    let fullName = '';
    for (let tries = 0; tries < 20; tries++) {
      if (nat === 'TPE' || nat === 'KOR') {
        const pool = D().FOREIGN_NAMES[nat] || D().FOREIGN_NAMES.TPE;
        const base = D().pick(pool);
        fullName = usedNamesSet.has(base) ? `${D().pick(FOREIGN_FIRST_NAMES[nat])} ${D().pick(['宇傑', '冠宇', '志豪', '柏豪', '明杰', '家維', '哲源', '承祐'])}` : base;
      } else {
        const fn = D().pick(FOREIGN_FIRST_NAMES[nat] || FOREIGN_FIRST_NAMES.USA);
        const ln = D().pick(D().FOREIGN_NAMES[nat] || D().FOREIGN_NAMES.USA);
        fullName = `${fn}・${ln}`;
      }
      if (!usedNamesSet.has(fullName)) break;
    }
    usedNamesSet.add(fullName);

    const p = D().createPlayer({
      name: fullName,
      teamId: null,
      nationality: nat,
      mainPos,
      tier,
      age: D().randInt(23, 33),
      proYears: D().randInt(2, 9),
      startYear: year,
      pitcherRole: isPitcher ? D().pick(['SP', 'RP', 'CL']) : undefined
    });

    const askingSalary = Math.round(D().clamp(p.stars * 26 * regionObj.costMult, 3500, 26000) / 100) * 100;
    const signingFee = Math.round((askingSalary * 0.35) / 100) * 100;

    return {
      id: D().nextId('frg'),
      regionId: regionObj.id,
      regionName: regionObj.name,
      nationality: nat,
      player: p,
      scouted: false,       // false=僅概略情報, true=已派球探完成詳細評估
      askingSalary,         // 希望年薪（万円）
      signingFee,           // 契約金／移籍金（万円）
      status: 'AVAILABLE',  // AVAILABLE | SIGNED | REJECTED
      scoutComment: isPitcher
        ? (p.pitching.velocity >= 152 ? '最速150キロ超の本格派パワーピッチャー' : '変化球と制球力で打たせて取る技巧派')
        : (p.batting.power >= 72 ? 'スタンドへ運ぶ爆発的パワーが魅力の大砲候補' : '広角に打ち分けるコンタクト重視の中距離ヒッター')
    };
  }

  function getPoolKeyForTeam(gameState, teamId) {
    if (gameState.mode === '2P' && teamId === gameState.p2TeamId) return 'p2';
    return 'p1';
  }

  // 休賽季刷新 1P / 2P 獨立不撞人的外國人探索池
  function refreshOffseasonForeignPools(gameState) {
    const usedNames = new Set();
    // 排除現役 NPB 已存在的洋將姓名
    Object.values(gameState.teams).forEach((t) => {
      t.roster.forEach((p) => { if (p.isForeign) usedNames.add(p.name); });
    });

    function buildIndependentPool() {
      const list = [];
      FOREIGN_REGIONS.forEach((reg) => {
        for (let i = 0; i < 4; i++) {
          list.push(createForeignCandidate(reg, gameState.year, usedNames));
        }
      });
      return list;
    }

    gameState.foreignPools = {
      p1: buildIndependentPool(),
      p2: gameState.mode === '2P' ? buildIndependentPool() : []
    };
    pushLog(gameState, 'market', `【新外国人探索】${gameState.year}年 各地區外國人選手探索池已刷新（2P 獨立不撞人）。`);
    return gameState.foreignPools;
  }

  // 派遣海外球探深入調查某地區或特定人選
  function scoutForeignCandidate(gameState, teamId, candidateId) {
    const team = gameState.teams[teamId];
    const poolKey = getPoolKeyForTeam(gameState, teamId);
    const pool = (gameState.foreignPools && gameState.foreignPools[poolKey]) || [];
    const cand = pool.find((c) => c.id === candidateId);
    if (!team || !cand) return { ok: false, error: '找不到指定外國人候補' };
    if (cand.scouted) return { ok: true, already: true };

    const reg = FOREIGN_REGIONS.find((r) => r.id === cand.regionId) || FOREIGN_REGIONS[1];
    if (team.funds < reg.scoutFee) return { ok: false, error: `調查費不足（需要 ${reg.scoutFee.toLocaleString()} 万円）` };

    team.funds -= reg.scoutFee;
    team.finances.upkeepExpense += reg.scoutFee;
    cand.scouted = true;
    pushLog(gameState, 'scout', `【外国人調査完了】${team.shortName} 完成 ${cand.player.name}（${cand.regionName}）深度報告。`);
    return { ok: true, candidate: cand };
  }

  // 探索地區發掘新面孔（補充該玩家獨立池，絕不與對手重複）
  function exploreForeignRegion(gameState, teamId, regionId) {
    const month = Number(gameState.currentDate.slice(5, 7));
    if (gameState.phase === 'regular' && month >= 8) {
      return { ok: false, error: '已過 7/31 季中洋將補強最終期限，須待休賽季（11月）重啟探索！' };
    }
    const team = gameState.teams[teamId];
    const reg = FOREIGN_REGIONS.find((r) => r.id === regionId);
    if (!team || !reg) return { ok: false, error: '無效的探索地區' };
    if (team.funds < reg.scoutFee) return { ok: false, error: `探索經費不足（需要 ${reg.scoutFee.toLocaleString()} 万円）` };

    team.funds -= reg.scoutFee;
    team.finances.upkeepExpense += reg.scoutFee;

    // 收集全聯盟與雙方洋將池已使用姓名，保證 100% 不撞人
    const usedNames = new Set();
    Object.values(gameState.teams).forEach((t) => t.roster.forEach((p) => usedNames.add(p.name)));
    (gameState.foreignPools.p1 || []).forEach((c) => usedNames.add(c.player.name));
    (gameState.foreignPools.p2 || []).forEach((c) => usedNames.add(c.player.name));

    const poolKey = getPoolKeyForTeam(gameState, teamId);
    const newlyFound = [
      createForeignCandidate(reg, gameState.year, usedNames),
      createForeignCandidate(reg, gameState.year, usedNames)
    ];
    gameState.foreignPools[poolKey] = newlyFound.concat(gameState.foreignPools[poolKey] || []);
    pushLog(gameState, 'scout', `【新外国人発掘】${team.shortName} 赴 ${reg.name} 新發掘 2 名獨立外國人候補！`);
    return { ok: true, newlyFound };
  }

  // 向外國人選手正式「報價交涉」
  function makeForeignOffer(gameState, teamId, candidateId, offerSalary, contractYears) {
    const month = Number(gameState.currentDate.slice(5, 7));
    if (gameState.phase === 'regular' && month >= 8) {
      return { ok: false, error: '已超過 7/31 支配下登錄與新外國人補強最終期限！' };
    }
    const team = gameState.teams[teamId];
    if (!team) return { ok: false, error: '找不到球團' };
    if (team.budgetFrozen) return { ok: false, error: '連年赤字遭老闆凍結新外國人補強預算！' };

    const shihaikaCount = team.roster.filter((x) => x.rosterStatus !== 'ikusei').length;
    if (shihaikaCount >= 70) return { ok: false, error: '支配下選手已達 70 人上限，請先整理名單' };

    const poolKey = getPoolKeyForTeam(gameState, teamId);
    const pool = (gameState.foreignPools && gameState.foreignPools[poolKey]) || [];
    const cand = pool.find((c) => c.id === candidateId);
    if (!cand || cand.status !== 'AVAILABLE') return { ok: false, error: '該名外國人目前無法交涉' };

    const offer = Math.max(2000, Math.round(Number(offerSalary) || cand.askingSalary));
    const years = D().clamp(Number(contractYears) || 1, 1, 3);
    const totalUpfront = cand.signingFee + Math.round(offer * 0.5); // 簽約金 + 半季預付年薪

    if (team.funds < totalUpfront) {
      return { ok: false, error: `流動資金不足（簽約金＋首期薪資需 ${totalUpfront.toLocaleString()} 万円）` };
    }

    // 交涉成功率：報價對希望年薪比例 ＋ 球隊聲譽加成 ＋ 複數年誠意
    const ratio = offer / Math.max(1, cand.askingSalary);
    const repMod = (team.reputation - 50) * 0.004;
    const yearMod = (years - 1) * 0.08;
    const acceptProb = D().clamp(0.15 + (ratio - 0.72) * 2.1 + repMod + yearMod, 0.05, 0.98);

    if (Math.random() < acceptProb) {
      team.funds -= totalUpfront;
      team.finances.acquisitionExpense += totalUpfront;

      const p = cand.player;
      p.teamId = team.id;
      p.salary = offer;
      p.contractYearsLeft = years;
      p.rosterStatus = '1gun';
      p.growthHistory = [{
        year: gameState.year,
        age: p.age,
        stars: p.stars,
        note: `新外国人入団（${cand.regionName}／年俸${offer.toLocaleString()}万円）`
      }];
      team.roster.push(p);
      cand.status = 'SIGNED';
      D().autoSetLineupAndRotation(team);

      pushLog(
        gameState,
        'market',
        `【新外国人獲得】${team.shortName} 成功簽下 ${p.name}（${cand.nationality}／★${p.stars}／年俸${offer.toLocaleString()}万円・${years}年約）！`
      );
      return { ok: true, accepted: true, player: p, totalUpfront };
    } else {
      cand.status = 'REJECTED';
      pushLog(
        gameState,
        'market',
        `【交渉決裂】${cand.player.name} 認為 ${team.shortName} 報價（${offer.toLocaleString()}万円）未達預期，婉拒加盟。`
      );
      return { ok: true, accepted: false, message: '對方認為報價與期待有落差，婉拒了本次加盟邀約。' };
    }
  }

  PawaSim.ScoutingDraft = {
    DRAFT_SIGNING_BONUS,
    FOREIGN_REGIONS,
    refreshAnnualDraftPool,
    toggleScoutFocus,
    dispatchUrgentDomesticScout,
    advanceDailyScouting,
    getProspectViewForTeam,
    prepareDraftMeeting,
    submitRound1Bid,
    submitSnakeOrIkuseiPick,
    finishDraftMeeting,
    refreshOffseasonForeignPools,
    scoutForeignCandidate,
    exploreForeignRegion,
    makeForeignOffer,
    getPoolKeyForTeam
  };
})(window);
