/**
 * js/club-ops.js
 * 吃緊財務收支 / 設施與教練維持 / 春秋集訓與海外留學 / 交易 / Posting 讓渡金 / 季末全權談薪 / 監督評分
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  function D() {
    return PawaSim.Data;
  }

  function pushLog(gameState, type, text) {
    gameState.logs.unshift({ date: gameState.currentDate, type, text });
    if (gameState.logs.length > 300) gameState.logs.length = 300;
  }

  // =========================================================
  // 1. 吃緊型球團財務：票房、月維持費、設施升級／降載、教練聘用
  // =========================================================
  function recordHomeGameRevenue(gameState, homeTeam, awayTeam) {
    // 明星球員、近期連勝與人氣共同拉抬上座率
    const starBoost = homeTeam.roster
      .filter((p) => p.rosterStatus === '1gun' && p.stars >= 420)
      .length * 0.035;
    const streakBoost = D().clamp(homeTeam.record.streak * 0.015, -0.08, 0.10);
    const fillRate = D().clamp(0.46 + (homeTeam.fanPopularity / 220) + starBoost + streakBoost + (Math.random() * 0.08 - 0.04), 0.32, 0.99);
    const attendance = Math.round(homeTeam.capacity * fillRate);

    homeTeam.record.homeGames++;
    homeTeam.record.totalAttendance += attendance;

    // 單場票務＋周邊淨收入（刻意調緊，使球團必須精算薪資與設施維持費）
    const ticketRev = Math.round((attendance * 0.032)); // 万円
    const merchRev = Math.round(attendance * (0.006 + homeTeam.fanPopularity * 0.00012));

    homeTeam.funds += ticketRev + merchRev;
    homeTeam.finances.ticketIncome += ticketRev;
    homeTeam.finances.merchIncome += merchRev;
  }

  function calculateMonthlyUpkeep(team) {
    let facilityCost = 0;
    D().FACILITY_DEFS.forEach((f) => {
      const lv = D().clamp(team.facilities[f.id] || 1, 1, f.maxLv);
      facilityCost += f.monthlyUpkeep[lv - 1];
    });
    const coachAnnual = (team.coaches.batting.salary || 0) + (team.coaches.pitching.salary || 0) + (team.coaches.defense.salary || 0);
    const coachMonthly = Math.round(coachAnnual / 12);
    const scoutLevelAvg = (team.scoutTeam.investigation + team.scoutTeam.analysis + team.scoutTeam.network) / 3;
    const scoutMonthly = Math.round(scoutLevelAvg * 14);
    return { facilityCost, coachMonthly, scoutMonthly, total: facilityCost + coachMonthly + scoutMonthly };
  }

  function processMonthlyUpkeep(gameState) {
    Object.values(gameState.teams).forEach((team) => {
      const upkeep = calculateMonthlyUpkeep(team);
      team.funds -= upkeep.total;
      team.finances.upkeepExpense += upkeep.total;
    });
  }

  function upgradeFacility(gameState, teamId, facilityId) {
    const team = gameState.teams[teamId];
    const def = D().FACILITY_DEFS.find((f) => f.id === facilityId);
    if (!team || !def) return { ok: false, error: '找不到指定設施' };
    const currLv = team.facilities[facilityId] || 1;
    if (currLv >= def.maxLv) return { ok: false, error: '已達最高等級' };
    const cost = def.upgradeCost[currLv];
    if (team.funds < cost) return { ok: false, error: `資金不足（需要 ${cost.toLocaleString()} 万円）` };

    team.funds -= cost;
    team.finances.upkeepExpense += cost;
    team.facilities[facilityId] = currLv + 1;
    pushLog(gameState, 'finance', `【設備投資】${team.shortName} が「${def.name}」を Lv.${currLv + 1} に強化（-${cost.toLocaleString()}万円）`);
    return { ok: true, newLevel: currLv + 1 };
  }

  // 預算吃緊時可主動降載設施，立刻節省每月固定維持費
  function downgradeFacility(gameState, teamId, facilityId) {
    const team = gameState.teams[teamId];
    const def = D().FACILITY_DEFS.find((f) => f.id === facilityId);
    if (!team || !def) return { ok: false, error: '找不到指定設施' };
    const currLv = team.facilities[facilityId] || 1;
    if (currLv <= 1) return { ok: false, error: '已是最低等級 Lv.1' };
    team.facilities[facilityId] = currLv - 1;
    pushLog(gameState, 'finance', `【維持費削減】${team.shortName} が「${def.name}」を Lv.${currLv - 1} へ縮小し経費を削減。`);
    return { ok: true, newLevel: currLv - 1 };
  }

  function investScoutTeam(gameState, teamId, attrKey) {
    const team = gameState.teams[teamId];
    if (!team || !['investigation', 'analysis', 'network'].includes(attrKey)) return { ok: false, error: '無效的球探屬性' };
    const curr = team.scoutTeam[attrKey];
    if (curr >= 99) return { ok: false, error: '已達頂級水準' };
    const cost = Math.round(3500 + curr * 95);
    if (team.funds < cost) return { ok: false, error: `資金不足（需要 ${cost.toLocaleString()} 万円）` };

    team.funds -= cost;
    team.finances.upkeepExpense += cost;
    team.scoutTeam[attrKey] = D().clamp(curr + 6, 10, 99);
    const labelMap = { investigation: '調査力', analysis: '分析力', network: '人脈' };
    pushLog(gameState, 'scout', `【スカウト強化】${team.shortName} 球探團「${labelMap[attrKey]}」提升至 ${team.scoutTeam[attrKey]}（-${cost.toLocaleString()}万円）`);
    return { ok: true, newVal: team.scoutTeam[attrKey] };
  }

  function hireCoach(gameState, teamId, role, tierRank) {
    const team = gameState.teams[teamId];
    const tiers = {
      S: { rank: 'S', skill: 92, salary: 14000, fee: 12000 },
      A: { rank: 'A', skill: 80, salary: 8500,  fee: 6500 },
      B: { rank: 'B', skill: 66, salary: 4200,  fee: 2500 },
      C: { rank: 'C', skill: 52, salary: 2200,  fee: 800 }
    };
    const cfg = tiers[tierRank];
    if (!team || !cfg || !team.coaches[role]) return { ok: false, error: '無效的教練職位或等級' };
    if (team.funds < cfg.fee) return { ok: false, error: `簽約金不足（需要 ${cfg.fee.toLocaleString()} 万円）` };

    const abilPool = role === 'pitching'
      ? (tierRank === 'S' ? D().SPECIAL_ABILITIES.pitcher.gold : D().SPECIAL_ABILITIES.pitcher.blue)
      : (tierRank === 'S' ? D().SPECIAL_ABILITIES.batter.gold : D().SPECIAL_ABILITIES.batter.blue);

    team.funds -= cfg.fee;
    team.finances.upkeepExpense += cfg.fee;
    const roleJa = role === 'batting' ? '打撃' : role === 'pitching' ? '投手' : '守備';
    team.coaches[role] = {
      name: `${D().pick(D().JP_SURNAMES)} ${roleJa}コーチ`,
      rank: cfg.rank,
      skill: cfg.skill,
      teachAbility: D().pick(abilPool),
      salary: cfg.salary
    };
    pushLog(gameState, 'finance', `【コーチ招聘】${team.shortName} 聘請 ${cfg.rank}級 ${team.coaches[role].name}（指導特能：${team.coaches[role].teachAbility}）`);
    return { ok: true, coach: team.coaches[role] };
  }

  function setSponsorPlan(gameState, teamId, planId) {
    const team = gameState.teams[teamId];
    const plan = D().SPONSOR_PLANS.find((s) => s.id === planId);
    if (!team || !plan) return { ok: false, error: '無效的贊助商方案' };
    team.sponsorPlanId = plan.id;
    pushLog(gameState, 'finance', `【スポンサー】${team.shortName} 選擇「${plan.name}」贊助方案。`);
    return { ok: true };
  }

  // 季中釋出（自由契約）：須立刻支付剩餘保證年薪違約金 50%
  function releasePlayerToFreeAgency(gameState, teamId, playerId) {
    const team = gameState.teams[teamId];
    const idx = team ? team.roster.findIndex((p) => p.id === playerId) : -1;
    if (idx === -1) return { ok: false, error: '找不到該選手' };

    const p = team.roster[idx];
    const buyout = Math.round(p.salary * 0.5);
    team.funds -= buyout;
    team.finances.salaryExpense += buyout;

    team.roster.splice(idx, 1);
    p.teamId = null;
    p.rosterStatus = 'free';
    gameState.freeAgents.push(p);
    D().autoSetLineupAndRotation(team);

    pushLog(gameState, 'market', `【自由契約】${team.shortName} 釋出 ${p.name}（違約結算 -${buyout.toLocaleString()}万円），已流入自由契約市場。`);
    return { ok: true, buyout };
  }

  // 簽下自由契約球員（7/31 前有效）
  function signFreeAgent(gameState, teamId, playerId) {
    const month = Number(gameState.currentDate.slice(5, 7));
    if (gameState.phase === 'regular' && month >= 8) {
      return { ok: false, error: '已超過 7/31 支配下登錄補強最終期限！' };
    }
    const team = gameState.teams[teamId];
    if (!team) return { ok: false, error: '找不到球團' };
    if (team.budgetFrozen) return { ok: false, error: '連年赤字遭老闆凍結補強預算，請先透過交易或整理陣容改善財務！' };
    const idx = gameState.freeAgents.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, error: '該球員已被其他球團簽走' };

    const p = gameState.freeAgents[idx];
    const cost = Math.max(800, Math.round(p.salary * 0.85));
    if (team.funds < cost) return { ok: false, error: `資金不足（需要 ${cost.toLocaleString()} 万円）` };

    team.funds -= cost;
    team.finances.acquisitionExpense += cost;
    p.teamId = team.id;
    p.salary = cost;
    p.rosterStatus = '2gun';
    team.roster.push(p);
    gameState.freeAgents.splice(idx, 1);
    pushLog(gameState, 'market', `【自由契約獲得】${team.shortName} 簽下 ${p.name}（★${p.stars}／-${cost.toLocaleString()}万円）`);
    return { ok: true, player: p };
  }

  // 育成選手轉支配下（7/31 前有效）
  function promoteIkuseiToShihaika(gameState, teamId, playerId) {
    const month = Number(gameState.currentDate.slice(5, 7));
    if (gameState.phase === 'regular' && month >= 8) {
      return { ok: false, error: '已超過 7/31 支配下登錄期限！' };
    }
    const team = gameState.teams[teamId];
    const p = team && team.roster.find((x) => x.id === playerId);
    if (!p || p.rosterStatus !== 'ikusei') return { ok: false, error: '該選手並非育成選手' };
    const shihaikaCount = team.roster.filter((x) => x.rosterStatus !== 'ikusei').length;
    if (shihaikaCount >= 70) return { ok: false, error: '支配下選手已達 70 人上限' };

    p.rosterStatus = '2gun';
    p.number = String(D().randInt(50, 99));
    p.salary = Math.max(440, p.salary + 120);
    p.growthHistory.push({ year: gameState.year, age: p.age, stars: p.stars, note: '支配下登録昇格！' });
    pushLog(gameState, 'milestone', `【支配下昇格】${team.shortName} 育成選手 ${p.name} 正式昇格支配下（背番號 ${p.number}）！`);
    return { ok: true };
  }

  // =========================================================
  // 2. 春季／秋季集訓與海外留學派遣
  // =========================================================
  function runTrainingCamp(gameState, teamId, playerIds, focusType) {
    const team = gameState.teams[teamId];
    if (!team) return { ok: false, error: '找不到球團' };
    const isSpring = gameState.phase === 'spring_camp';
    if (isSpring && team.campUsedSpring) return { ok: false, error: '本季春季集訓特訓已執行完畢' };
    if (!isSpring && team.campUsedAutumn) return { ok: false, error: '本季秋季集訓特訓已執行完畢' };

    const targets = team.roster.filter((p) => playerIds.includes(p.id)).slice(0, 4);
    if (targets.length === 0) return { ok: false, error: '請至少選擇 1 名選手（最多 4 名）' };

    const campCost = 3000;
    if (team.funds < campCost) return { ok: false, error: `集訓經費不足（需要 ${campCost.toLocaleString()} 万円）` };
    team.funds -= campCost;
    team.finances.upkeepExpense += campCost;

    const results = [];
    targets.forEach((p) => {
      if (focusType === 'ability') {
        const coach = p.isPitcher ? team.coaches.pitching : team.coaches.batting;
        const ab = coach.teachAbility;
        if (!p.abilities.includes(ab)) {
          p.abilities.push(ab);
          results.push(`${p.name} 習得特能「${ab}」`);
        } else {
          p.potentialCeiling += 12;
          results.push(`${p.name} 潛力上限微幅提升`);
        }
      } else if (focusType === 'subpos' && !p.isPitcher) {
        const sp = p.training.subPosTarget || '1B';
        p.posProficiency[sp] = D().clamp((p.posProficiency[sp] || 20) + 25, 20, 100);
        results.push(`${p.name} 副守位「${D().POS_LABEL_JA[sp]}」適性大幅提升至 ${p.posProficiency[sp]}`);
      } else {
        if (p.isPitcher) {
          p.pitching.velocity = D().clamp(p.pitching.velocity + 2, 130, 165);
          p.pitching.control = D().clamp(p.pitching.control + 5, 20, 99);
          p.pitching.stamina = D().clamp(p.pitching.stamina + 4, 20, 99);
        } else {
          p.batting.contact = D().clamp(p.batting.contact + 5, 15, 99);
          p.batting.power = D().clamp(p.batting.power + 5, 15, 99);
          p.batting.fielding = D().clamp(p.batting.fielding + 4, 20, 99);
        }
        results.push(`${p.name} 基礎能力大幅成長`);
      }
      D().calculateStarRating(p);
    });

    if (isSpring) team.campUsedSpring = true;
    else team.campUsedAutumn = true;

    pushLog(gameState, 'training', `【${isSpring ? '春季' : '秋季'}キャンプ完了】${team.shortName}：${results.join('／')}`);
    return { ok: true, results };
  }

  function dispatchOverseasStudy(gameState, teamId, playerId, destId) {
    const team = gameState.teams[teamId];
    const dest = D().OVERSEAS_STUDY_DESTINATIONS.find((x) => x.id === destId);
    const p = team && team.roster.find((x) => x.id === playerId);
    if (!team || !dest || !p) return { ok: false, error: '請確認派遣選手與目的地' };
    if (team.overseasUsedThisYear) return { ok: false, error: '今年已使用過海外留學名額' };
    if (p.age > 25) return { ok: false, error: '海外留學僅限 25 歲以下年輕潛力選手' };
    if (team.funds < dest.cost) return { ok: false, error: `流動資金不足（需要 ${dest.cost.toLocaleString()} 万円）` };

    team.funds -= dest.cost;
    team.finances.acquisitionExpense += dest.cost;
    team.overseasUsedThisYear = true;

    const beforeStars = p.stars;
    if (p.isPitcher) {
      if (dest.focus.includes('velocity')) p.pitching.velocity = D().clamp(p.pitching.velocity + D().randInt(2, 4), 130, 165);
      if (dest.focus.includes('control')) p.pitching.control = D().clamp(p.pitching.control + D().randInt(8, 14), 20, 99);
      if (dest.focus.includes('breaking') && p.pitching.pitches.length > 0) {
        p.pitching.pitches[0].level = D().clamp(p.pitching.pitches[0].level + 2, 1, 7);
      }
    } else {
      if (dest.focus.includes('power')) p.batting.power = D().clamp(p.batting.power + D().randInt(9, 15), 15, 99);
      if (dest.focus.includes('contact')) p.batting.contact = D().clamp(p.batting.contact + D().randInt(9, 15), 15, 99);
      if (dest.focus.includes('speed')) p.batting.speed = D().clamp(p.batting.speed + D().randInt(6, 12), 20, 99);
      if (dest.focus.includes('fielding')) p.batting.fielding = D().clamp(p.batting.fielding + D().randInt(7, 13), 20, 99);
    }

    const ceilingBreak = Math.random() < 0.55;
    if (ceilingBreak) p.potentialCeiling = D().clamp(p.potentialCeiling + D().randInt(30, 75), 150, 950);
    D().calculateStarRating(p);
    p.growthHistory.push({
      year: gameState.year,
      age: p.age,
      stars: p.stars,
      note: `${dest.name}留學歸國${ceilingBreak ? '（潛力突破！）' : ''}`
    });

    pushLog(gameState, 'training', `【海外留学】${team.shortName}・${p.name} 赴${dest.name}修業歸國！★${beforeStars} → ★${p.stars}${ceilingBreak ? '（潛力天花板突破！）' : ''}`);
    return { ok: true, beforeStars, afterStars: p.stars, ceilingBreak };
  }

  // =========================================================
  // 3. 交易與薪資空間騰挪（Salary Dump / 2P 雙人直接交易）
  // =========================================================
  function evaluateTradeValue(p) {
    const ageBonus = p.age <= 24 ? 1.25 : p.age <= 28 ? 1.05 : p.age <= 32 ? 0.85 : 0.62;
    const potBonus = Math.max(0, (p.potentialCeiling - p.stars) * 0.45);
    const salaryPenalty = p.salary > 18000 && p.age >= 31 ? -85 : 0;
    return Math.round((p.stars + potBonus) * ageBonus + salaryPenalty);
  }

  function proposeTrade(gameState, fromTeamId, toTeamId, offerPlayerIds, requestPlayerIds) {
    const month = Number(gameState.currentDate.slice(5, 7));
    if (gameState.phase === 'regular' && month >= 8) {
      return { ok: false, error: '已過 7/31 交易截止日！' };
    }
    const fromTeam = gameState.teams[fromTeamId];
    const toTeam = gameState.teams[toTeamId];
    if (!fromTeam || !toTeam || fromTeamId === toTeamId) return { ok: false, error: '無效的交易球團' };

    const offer = fromTeam.roster.filter((p) => offerPlayerIds.includes(p.id));
    const req = toTeam.roster.filter((p) => requestPlayerIds.includes(p.id));
    if (offer.length === 0 || req.length === 0) return { ok: false, error: '雙方必須各至少選 1 名選手' };

    // 若目標為 2P 玩家球團，建立待審交易提案
    const toIsHuman = toTeamId === gameState.p1TeamId || (gameState.mode === '2P' && toTeamId === gameState.p2TeamId);
    if (toIsHuman) {
      const prop = {
        id: D().nextId('trd'),
        fromTeamId,
        toTeamId,
        offerIds: offer.map((p) => p.id),
        requestIds: req.map((p) => p.id),
        status: 'PENDING'
      };
      gameState.pendingTrades.push(prop);
      pushLog(gameState, 'trade', `【トレード打診】${fromTeam.shortName} 向 ${toTeam.shortName} 提出交易提案。`);
      return { ok: true, pending: true, proposal: prop };
    }

    // 目標為 CPU 球團：依 CPU 強度 marketIQ 判斷是否成交
    const diff = D().CPU_DIFFICULTIES[gameState.cpuDifficulty] || D().CPU_DIFFICULTIES.normal;
    const offerVal = offer.reduce((s, p) => s + evaluateTradeValue(p), 0);
    const reqVal = req.reduce((s, p) => s + evaluateTradeValue(p), 0);
    const threshold = reqVal * (0.88 + diff.marketIQ * 0.18);

    // 若買家 CPU 資金寬裕，能接受「高薪老將換低薪潛力」但仍需價值對等
    if (offerVal >= threshold) {
      executeTrade(gameState, fromTeamId, toTeamId, offer.map((p) => p.id), req.map((p) => p.id));
      return { ok: true, accepted: true };
    }
    return { ok: false, accepted: false, error: `${toTeam.shortName} 拒絕了交易提案（對方認為籌碼價值不足）` };
  }

  function executeTrade(gameState, teamAId, teamBId, idsFromA, idsFromB) {
    const teamA = gameState.teams[teamAId];
    const teamB = gameState.teams[teamBId];
    const moveA = teamA.roster.filter((p) => idsFromA.includes(p.id));
    const moveB = teamB.roster.filter((p) => idsFromB.includes(p.id));

    teamA.roster = teamA.roster.filter((p) => !idsFromA.includes(p.id));
    teamB.roster = teamB.roster.filter((p) => !idsFromB.includes(p.id));

    moveA.forEach((p) => { p.teamId = teamB.id; p.teamLove = D().clamp(p.teamLove - 10, 20, 100); teamB.roster.push(p); });
    moveB.forEach((p) => { p.teamId = teamA.id; p.teamLove = D().clamp(p.teamLove - 10, 20, 100); teamA.roster.push(p); });

    D().autoSetLineupAndRotation(teamA);
    D().autoSetLineupAndRotation(teamB);
    pushLog(
      gameState,
      'trade',
      `【トレード成立】${teamA.shortName}（${moveA.map((x) => x.name).join('・')}）⇄ ${teamB.shortName}（${moveB.map((x) => x.name).join('・')}）`
    );
  }

  // =========================================================
  // 4. 海外ポスティング制度（Posting System）與讓渡金計算
  // =========================================================
  function prepareOffseasonPostings(gameState) {
    gameState.pendingPostings = [];
    Object.values(gameState.teams).forEach((team) => {
      const isHuman = team.id === gameState.p1TeamId || (gameState.mode === '2P' && team.id === gameState.p2TeamId);
      team.roster.forEach((p) => {
        if (!p.isForeign && p.age >= 24 && p.age <= 31 && p.stars >= 430 && (p.postingInterest || Math.random() < 0.14)) {
          // 計算讓渡金（頂級王牌／強打者可達 10 億～22 億日圓等級）
          const ageFactor = p.age <= 26 ? 1.35 : p.age <= 28 ? 1.15 : 0.85;
          const releaseFee = Math.round(((p.stars - 320) * 620 * ageFactor + p.salary * 1.4) / 1000) * 1000;
          const finalFee = D().clamp(releaseFee, 45000, 240000); // 4.5億 ～ 24億円

          if (isHuman) {
            gameState.pendingPostings.push({
              id: D().nextId('post'),
              teamId: team.id,
              playerId: p.id,
              playerName: p.name,
              age: p.age,
              stars: p.stars,
              releaseFee: finalFee,
              decided: false,
              approved: null
            });
          } else if (Math.random() < 0.35) {
            // CPU 球團依機率自行放行領取讓渡金
            applyPostingApproval(gameState, team.id, p.id, finalFee);
          }
        }
      });
    });
    return gameState.pendingPostings;
  }

  function applyPostingApproval(gameState, teamId, playerId, releaseFee) {
    const team = gameState.teams[teamId];
    const idx = team.roster.findIndex((p) => p.id === playerId);
    if (idx === -1) return null;
    const p = team.roster[idx];

    p.growthHistory.push({
      year: gameState.year,
      age: p.age,
      stars: p.stars,
      note: `ポスティング移籍（譲渡金 ${(releaseFee / 10000).toFixed(1)}億円）`
    });
    gameState.recordsRoom.retiredHallOfFame.unshift({
      name: p.name,
      teamShort: team.shortName,
      year: gameState.year,
      reason: `ポスティングで海外移籍（譲渡金 ${(releaseFee / 10000).toFixed(1)}億円）`,
      stars: p.stars
    });

    team.roster.splice(idx, 1);
    team.funds += releaseFee;
    team.finances.postingIncome += releaseFee;
    D().autoSetLineupAndRotation(team);

    pushLog(
      gameState,
      'posting',
      `【ポスティング成立】${team.shortName}・${p.name} が海外挑戦へ！譲渡金 +${releaseFee.toLocaleString()}万円 を獲得しました。`
    );
    return { releaseFee, playerName: p.name };
  }

  function decidePosting(gameState, postingId, approve) {
    const item = gameState.pendingPostings.find((x) => x.id === postingId);
    if (!item || item.decided) return { ok: false, error: '此申請已處理' };
    item.decided = true;
    item.approved = !!approve;

    if (approve) {
      applyPostingApproval(gameState, item.teamId, item.playerId, item.releaseFee);
      return { ok: true, approved: true, releaseFee: item.releaseFee };
    } else {
      const team = gameState.teams[item.teamId];
      const p = team && team.roster.find((x) => x.id === item.playerId);
      if (p) {
        p.teamLove = D().clamp(p.teamLove - 18, 5, 100);
        pushLog(gameState, 'posting', `【ポスティング却下】${team.shortName} 不放行 ${p.name}（選手チーム愛下降至 ${p.teamLove}）`);
      }
      return { ok: true, approved: false };
    }
  }

  // =========================================================
  // 5. 季末「契約更改」：監督全權拍板談薪 ＋ チーム愛 ＋ 主動自由契約
  // =========================================================
  function calculateExpectedSalary(player) {
    const s = player.seasonStats;
    let perfMult = 1.0;

    if (player.isPitcher) {
      const ip = s.ipOuts / 3;
      const era = ip > 0 ? (s.er * 9) / ip : 4.5;
      if (s.w >= 12 || s.sv >= 28 || (ip >= 120 && era < 2.6)) perfMult = 1.48;
      else if (s.w >= 8 || s.sv >= 15 || s.hld >= 20) perfMult = 1.24;
      else if (ip < 25 && player.rosterStatus === '1gun') perfMult = 0.82;
      else if (era > 4.6) perfMult = 0.84;
    } else {
      const avg = s.ab > 0 ? s.h / s.ab : 0;
      if (s.hr >= 25 || (s.pa >= 400 && avg >= 0.300) || s.rbi >= 85) perfMult = 1.48;
      else if (s.hr >= 15 || (s.pa >= 350 && avg >= 0.275)) perfMult = 1.22;
      else if (s.pa < 80 && player.salary > 4000) perfMult = 0.78;
      else if (avg < 0.220 && s.pa >= 200) perfMult = 0.85;
    }

    if (player.awards.some((a) => a.startsWith(String(player.draftYear + player.proYears)))) {
      perfMult += 0.18;
    }
    const base = player.salary * perfMult;
    const minSal = player.rosterStatus === 'ikusei' ? 280 : 480;
    return Math.round(D().clamp(base, minSal, 65000) / 50) * 50;
  }

  function initContractNegotiations(gameState) {
    gameState.phase = 'contract';
    gameState.pendingContracts = {};

    const humanIds = [gameState.p1TeamId].concat(gameState.mode === '2P' ? [gameState.p2TeamId] : []);

    Object.values(gameState.teams).forEach((team) => {
      if (humanIds.includes(team.id)) {
        gameState.pendingContracts[team.id] = team.roster.map((p) => {
          const lockedMulti = p.contractYearsLeft > 1;
          const expected = lockedMulti ? p.salary : calculateExpectedSalary(p);
          return {
            playerId: p.id,
            name: p.name,
            mainPos: p.mainPos,
            age: p.age,
            stars: p.stars,
            currentSalary: p.salary,
            expectedSalary: expected,
            offeredSalary: expected,
            contractYears: lockedMulti ? p.contractYearsLeft : 1,
            lockedMulti,
            teamLove: p.teamLove,
            status: lockedMulti ? 'LOCKED_MULTI' : 'PENDING',
            reactionText: lockedMulti ? `複數年合約中（剩餘 ${p.contractYearsLeft - 1} 年）` : ''
          };
        });
      } else {
        // CPU 球團自動完成契約更改
        team.roster.forEach((p) => {
          if (p.contractYearsLeft > 1) {
            p.contractYearsLeft--;
          } else {
            p.salary = Math.round(calculateExpectedSalary(p) * 0.96);
          }
          team.funds -= Math.round(p.salary * 0.35); // 休賽季首期薪資保留款
          team.finances.salaryExpense += p.salary;
        });
      }
    });

    pushLog(gameState, 'contract', '【契約更改】進入季末談薪！最終提示年薪全由監督拍板決定。');
    return gameState.pendingContracts;
  }

  /**
   * 監督對單一選手拍板提示年薪（決定權 100% 在監督手上）
   * - 多數情況即使不滿仍會簽下，但チーム愛下降
   * - 極端壓薪＋高自尊／洋將／低忠誠時，有「極低機率」談判決裂主動選擇自由契約
   */
  function submitContractOffer(gameState, teamId, playerId, offeredSalary, contractYears) {
    const team = gameState.teams[teamId];
    const list = gameState.pendingContracts[teamId] || [];
    const item = list.find((x) => x.playerId === playerId);
    const player = team && team.roster.find((p) => p.id === playerId);
    if (!item || !player) return { ok: false, error: '找不到談薪資料' };
    if (item.status !== 'PENDING') return { ok: false, error: '此選手已完成契約更改' };

    const offer = Math.max(player.rosterStatus === 'ikusei' ? 240 : 440, Math.round(offeredSalary));
    const years = D().clamp(Number(contractYears) || 1, 1, 4);
    const ratio = offer / Math.max(1, item.expectedSalary);
    item.offeredSalary = offer;
    item.contractYears = years;

    // 計算「主動選擇自由契約」的極低機率（僅在顯著壓薪時才會出現）
    let walkoutProb = 0;
    if (ratio < 0.78) {
      walkoutProb = 0.02 + (0.78 - ratio) * 0.16; // 即使大砍 40%，仍維持在約 8%～18% 的低機率區間
      if (player.isForeign) walkoutProb += 0.05;
      if (player.ego >= 75) walkoutProb += 0.03;
      if (player.teamLove <= 35) walkoutProb += 0.05;
      if (player.faYearsAccum >= 8) walkoutProb += 0.04;
      walkoutProb = D().clamp(walkoutProb, 0.01, 0.24);
    }

    if (walkoutProb > 0 && Math.random() < walkoutProb) {
      // 談判徹底決裂：選手主動選擇成為自由契約離隊！
      team.roster = team.roster.filter((p) => p.id !== player.id);
      player.teamId = null;
      player.rosterStatus = 'free';
      player.teamLove = Math.max(5, player.teamLove - 35);
      gameState.freeAgents.push(player);
      D().autoSetLineupAndRotation(team);

      item.status = 'WALKOUT_FA';
      item.reactionText = '「球団の評価とは大きな隔たりがあります。自ら自由契約を選び、他球団で挑戦します！」';
      pushLog(gameState, 'contract', `【交渉決裂・自主自由契約】${team.shortName}・${player.name} 不滿提示年薪（${offer.toLocaleString()}万円），主動選擇自由契約離隊！`);
      return { ok: true, outcome: 'WALKOUT_FA', text: item.reactionText };
    }

    // 簽約完成：依報價滿意度調整チーム愛
    let loveDelta = 0;
    let text = '';
    if (ratio >= 1.12 || (ratio >= 1.0 && years >= 3)) {
      loveDelta = D().randInt(6, 12);
      text = `「素晴らしい評価に感謝します！生涯${team.shortName}のつもりで頑張ります！」`;
    } else if (ratio >= 0.96) {
      loveDelta = D().randInt(1, 4);
      text = '「納得のいく評価を頂きました。来季もチームのために全力を尽くします。」';
    } else if (ratio >= 0.80) {
      loveDelta = -D().randInt(6, 13);
      text = '「正直、提示額には少し不満がありますが…サインします。来季見返します。」';
    } else {
      loveDelta = -D().randInt(16, 28);
      text = '「この金額は到底納得できませんが、今はサインするしかありません…（チーム愛大幅低下）」';
    }

    player.salary = offer;
    player.contractYearsLeft = years;
    player.teamLove = D().clamp(player.teamLove + loveDelta, 5, 100);
    team.funds -= Math.round(offer * 0.35); // 即時扣款首期薪資預留，創造真實資金壓力
    team.finances.salaryExpense += offer;

    item.teamLove = player.teamLove;
    item.status = 'SIGNED';
    item.reactionText = text;
    return { ok: true, outcome: 'SIGNED', loveDelta, newTeamLove: player.teamLove, text };
  }

  function autoSignRemainingContracts(gameState, teamId) {
    const list = gameState.pendingContracts[teamId] || [];
    list.forEach((item) => {
      if (item.status === 'PENDING') {
        submitContractOffer(gameState, teamId, item.playerId, item.offeredSalary || item.expectedSalary, item.contractYears || 1);
      }
    });
  }

  // =========================================================
  // 6. 季末監督綜合評分（100 分制 ＋ S～E 等級，2P 並排對照）
  // =========================================================
  function evaluateSingleManager(gameState, team) {
    const standings = PawaSim.SimEngine.getStandings(gameState, team.league);
    const myRow = standings.find((r) => r.teamId === team.id);
    const rank = myRow ? myRow.rank : 6;
    const isJSChamp = gameState.postseason && gameState.postseason.japanSeriesChampion === team.id;
    const isLeagueChamp = rank === 1;
    const diff = D().CPU_DIFFICULTIES[gameState.cpuDifficulty] || D().CPU_DIFFICULTIES.normal;

    // 1. 戰績與目標達成度（40分）
    let recordScore = Math.max(8, 36 - (rank - 1) * 5.5);
    if (isLeagueChamp) recordScore += 4;
    if (isJSChamp) recordScore += 6;
    if (rank <= team.ownerGoalTargetRank) recordScore += 4;
    recordScore = D().clamp(Math.round(recordScore + diff.evalBonus * 0.5), 0, 40);

    // 2. 選手育成與調度眼光（25分）
    let totalStarGrowth = 0;
    let injuredCount = 0;
    team.roster.forEach((p) => {
      const firstThisYear = p.growthHistory.find((h) => h.year === gameState.year);
      if (firstThisYear) totalStarGrowth += Math.max(0, p.stars - firstThisYear.stars);
      if (p.injuryDays > 0) injuredCount++;
    });
    const devScore = D().clamp(Math.round(12 + Math.min(13, totalStarGrowth / 35) - injuredCount * 1.5), 4, 25);

    // 3. 補強與交易精準度（20分）
    const activeForeign = team.roster.filter((p) => p.isForeign);
    const foreignContrib = activeForeign.reduce((s, p) => s + (p.seasonStats.g + p.seasonStats.pg), 0);
    const acqScore = D().clamp(Math.round(11 + Math.min(9, foreignContrib / 22)), 5, 20);

    // 4. 球團經營與人氣收支（15分）
    const profit = team.funds - team.startingFundsThisYear;
    let finScore = profit >= 0 ? 11 + Math.min(4, Math.floor(profit / 15000)) : Math.max(2, 9 + Math.floor(profit / 15000));
    if (team.funds < 0) finScore = Math.max(0, finScore - 4);
    finScore = D().clamp(finScore, 0, 15);

    const total = D().clamp(recordScore + devScore + acqScore + finScore, 0, 100);
    const grade =
      total >= 90 ? 'S' :
      total >= 78 ? 'A' :
      total >= 65 ? 'B' :
      total >= 50 ? 'C' :
      total >= 35 ? 'D' : 'E';

    let ownerComment = '';
    let budgetBonus = 0;
    if (grade === 'S' || grade === 'A') {
      ownerComment = '名将の手腕だ！ファンもオーナーも大満足。来季へ向け特別予算を支給する！';
      budgetBonus = grade === 'S' ? 25000 : 12000;
      team.reputation = D().clamp(team.reputation + (grade === 'S' ? 8 : 5), 10, 100);
      team.fanPopularity = D().clamp(team.fanPopularity + (grade === 'S' ? 9 : 5), 10, 100);
    } else if (grade === 'B' || grade === 'C') {
      ownerComment = '及第点のシーズンだった。来季はさらに上を目指してくれ。';
      budgetBonus = grade === 'B' ? 5000 : 0;
      team.reputation = D().clamp(team.reputation + (grade === 'B' ? 2 : 0), 10, 100);
    } else {
      ownerComment = '厳しい結果だ…来季は A クラス入りを至上命令とする。予算運用を引き締めろ！';
      team.reputation = D().clamp(team.reputation - 5, 10, 100);
      team.fanPopularity = D().clamp(team.fanPopularity - 6, 10, 100);
    }

    team.funds += budgetBonus;

    // 連年赤字老闆凍結機制
    if (team.funds < 0) {
      team.deficitYears++;
      if (team.deficitYears >= 2) {
        team.budgetFrozen = true;
        ownerComment += '（※連続赤字により補強予算が一時凍結されました）';
      }
    } else {
      team.deficitYears = 0;
      team.budgetFrozen = false;
    }

    const report = {
      year: gameState.year,
      teamId: team.id,
      teamName: team.shortName,
      rank,
      isJSChamp,
      scores: { recordScore, devScore, acqScore, finScore },
      total,
      grade,
      budgetBonus,
      ownerComment
    };
    team.managerEvaluations.unshift(report);
    return report;
  }

  function settleSeasonEndBonusesAndEval(gameState) {
    Object.values(gameState.teams).forEach((team) => {
      const standings = PawaSim.SimEngine.getStandings(gameState, team.league);
      const myRow = standings.find((r) => r.teamId === team.id);
      const rank = myRow ? myRow.rank : 6;
      const pct = myRow ? myRow.pct : 0.5;
      const plan = D().SPONSOR_PLANS.find((s) => s.id === team.sponsorPlanId) || D().SPONSOR_PLANS[1];

      let sponsorPayout = plan.baseIncome;
      let achieved = false;
      if (plan.id === 'stable' && pct >= 0.45) achieved = true;
      if (plan.id === 'balanced' && rank <= 3) achieved = true;
      if (plan.id === 'aggressive' && (rank === 1 || (gameState.postseason && gameState.postseason.japanSeriesChampion === team.id))) achieved = true;
      if (achieved) sponsorPayout += plan.bonusAmount;

      team.funds += sponsorPayout;
      team.finances.sponsorIncome += sponsorPayout;

      evaluateSingleManager(gameState, team);
    });
  }

  // =========================================================
  // 7. 跨季換年（年齡增長、通算累積、反彈／老化曲線、新賽程）
  // =========================================================
  function startNextSeason(gameState) {
    gameState.year += 1;
    gameState.currentDate = `${gameState.year}-02-01`;
    gameState.phase = 'spring_camp';
    gameState.schedule = D().generateSeasonSchedule(gameState.year);
    gameState.scheduleIndex = 0;
    gameState.postseason = null;
    gameState.international = null;
    gameState.pendingContracts = {};
    gameState.pendingPostings = [];
    gameState.draftState = null;

    Object.values(gameState.teams).forEach((team) => {
      team.startingFundsThisYear = team.funds;
      team.finances = {
        ticketIncome: 0, merchIncome: 0, sponsorIncome: 0, postingIncome: 0,
        salaryExpense: 0, upkeepExpense: 0, acquisitionExpense: 0
      };
      team.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0, homeGames: 0, totalAttendance: 0, streak: 0 };
      team.overseasUsedThisYear = false;
      team.campUsedSpring = false;
      team.campUsedAutumn = false;

      // 依上季排名動態設定下季老闆目標
      if (team.lastYearRank === 1) {
        team.ownerGoal = '連覇・日本一';
        team.ownerGoalTargetRank = 1;
      } else if (team.lastYearRank <= 3) {
        team.ownerGoal = 'リーグ優勝';
        team.ownerGoalTargetRank = 1;
      } else {
        team.ownerGoal = 'A クラス進出 (3位以内)';
        team.ownerGoalTargetRank = 3;
      }

      const survivors = [];
      team.roster.forEach((p) => {
        // 累計生涯通算成績
        Object.keys(p.seasonStats).forEach((k) => {
          p.careerStats[k] = (p.careerStats[k] || 0) + (p.seasonStats[k] || 0);
        });
        p.seasonStats = D().createEmptySeasonStats();
        p.age += 1;
        p.proYears += 1;
        p.faYearsAccum += 1;
        p.fatigue = 0;
        p.injuryDays = 0;
        p.injuryName = '';

        // 執行低潮後隔年反彈加成
        if (p.slumpState && p.slumpState.reboundBoost > 0) {
          const boost = p.slumpState.reboundBoost;
          p.slumpState.reboundBoost = 0;
          if (p.isPitcher) {
            p.pitching.control = D().clamp(p.pitching.control + Math.round(boost * 0.25), 20, 99);
            p.pitching.stamina = D().clamp(p.pitching.stamina + Math.round(boost * 0.2), 20, 99);
          } else {
            p.batting.contact = D().clamp(p.batting.contact + Math.round(boost * 0.28), 15, 99);
            p.batting.power = D().clamp(p.batting.power + Math.round(boost * 0.28), 15, 99);
          }
          D().calculateStarRating(p);
          p.growthHistory.push({ year: gameState.year, age: p.age, stars: p.stars, note: 'スランプからのV字回復！' });
        }

        // 高齡衰退與引退判定
        if (p.age >= 34) {
          const decay = D().randInt(2, 5);
          if (p.isPitcher) {
            p.pitching.velocity = Math.max(130, p.pitching.velocity - (Math.random() < 0.5 ? 1 : 0));
            p.pitching.stamina = Math.max(20, p.pitching.stamina - decay);
          } else {
            p.batting.speed = Math.max(20, p.batting.speed - decay);
            p.batting.power = Math.max(20, p.batting.power - Math.round(decay * 0.7));
          }
          D().calculateStarRating(p);
        }

        const retireChance = p.age >= 41 ? 0.85 : p.age >= 38 ? 0.42 : p.age >= 36 && p.stars < 240 ? 0.25 : 0;
        if (Math.random() < retireChance) {
          gameState.recordsRoom.retiredHallOfFame.unshift({
            name: p.name,
            teamShort: team.shortName,
            year: gameState.year - 1,
            reason: `現役引退（${p.age - 1}歳）`,
            stars: p.stars
          });
          return;
        }

        p.growthHistory.push({ year: gameState.year, age: p.age, stars: p.stars, note: `${gameState.year}年開幕` });
        survivors.push(p);
      });

      team.roster = survivors;
      D().autoSetLineupAndRotation(team);
    });

    // 刷新新年度選秀候補池與 2P 獨立外國人池
    if (PawaSim.ScoutingDraft) {
      PawaSim.ScoutingDraft.refreshAnnualDraftPool(gameState);
      PawaSim.ScoutingDraft.refreshOffseasonForeignPools(gameState);
    }

    pushLog(gameState, 'milestone', `==== ${gameState.year}年シーズン 春季キャンプ開始！ ====`);
    return gameState;
  }

  PawaSim.ClubOps = {
    recordHomeGameRevenue,
    calculateMonthlyUpkeep,
    processMonthlyUpkeep,
    upgradeFacility,
    downgradeFacility,
    investScoutTeam,
    hireCoach,
    setSponsorPlan,
    releasePlayerToFreeAgency,
    signFreeAgent,
    promoteIkuseiToShihaika,
    runTrainingCamp,
    dispatchOverseasStudy,
    proposeTrade,
    executeTrade,
    prepareOffseasonPostings,
    decidePosting,
    calculateExpectedSalary,
    initContractNegotiations,
    submitContractOffer,
    autoSignRemainingContracts,
    settleSeasonEndBonusesAndEval,
    startNextSeason
  };
})(window);
