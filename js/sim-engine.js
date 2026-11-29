/**
 * js/sim-engine.js
 * 核心比賽模擬 / 成長與王牌低潮 / 練習與傷病 / 早送り自動煞車 / 季後賽與國際賽引擎
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  function D() {
    return PawaSim.Data;
  }

  function isHumanTeam(gameState, teamId) {
    return teamId === gameState.p1TeamId || (gameState.mode === '2P' && teamId === gameState.p2TeamId);
  }

  function pushLog(gameState, type, text) {
    gameState.logs.unshift({
      date: gameState.currentDate,
      type: type || 'info',
      text
    });
    if (gameState.logs.length > 300) gameState.logs.length = 300;
  }

  // =========================================================
  // 1. 聯盟戰績排序工具（勝率 → 勝場 → 得失分差）
  // =========================================================
  function getStandings(gameState, league) {
    const list = Object.values(gameState.teams)
      .filter((t) => !league || t.league === league)
      .map((t) => {
        const dec = t.record.w + t.record.l;
        const pct = dec > 0 ? t.record.w / dec : 0.5;
        return {
          teamId: t.id,
          team: t,
          w: t.record.w,
          l: t.record.l,
          d: t.record.d,
          pct,
          diff: t.record.rs - t.record.ra
        };
      });

    list.sort((a, b) => {
      if (b.pct !== a.pct) return b.pct - a.pct;
      if (b.w !== a.w) return b.w - a.w;
      return b.diff - a.diff;
    });

    const top = list[0];
    return list.map((row, idx) => {
      const gb = idx === 0 ? 0 : ((top.w - row.w) + (row.l - top.l)) / 2;
      return Object.assign({ rank: idx + 1, gb }, row);
    });
  }

  // =========================================================
  // 2. 比賽勝負與數據模擬引擎（含 Catcher Lead 與 CPU 5 段強度）
  // =========================================================
  function getActiveLineup(team) {
    const byId = {};
    team.roster.forEach((p) => { byId[p.id] = p; });
    let lineup = (team.lineupIds || [])
      .map((id) => byId[id])
      .filter((p) => p && p.rosterStatus === '1gun' && p.injuryDays === 0);

    if (lineup.length < 9) {
      D().autoSetLineupAndRotation(team);
      lineup = (team.lineupIds || [])
        .map((id) => byId[id])
        .filter((p) => p && p.rosterStatus === '1gun' && p.injuryDays === 0);
    }
    if (lineup.length < 9) {
      const extras = team.roster.filter((p) => !p.isPitcher && p.injuryDays === 0 && !lineup.includes(p));
      lineup = lineup.concat(extras.slice(0, 9 - lineup.length));
    }
    return lineup.slice(0, 9);
  }

  function pickStarterAndBullpen(team) {
    const byId = {};
    team.roster.forEach((p) => { byId[p.id] = p; });
    let rot = (team.rotationIds || [])
      .map((id) => byId[id])
      .filter((p) => p && p.rosterStatus === '1gun' && p.injuryDays === 0);

    if (rot.length === 0) {
      D().autoSetLineupAndRotation(team);
      rot = (team.rotationIds || []).map((id) => byId[id]).filter(Boolean);
    }
    if (rot.length === 0) {
      rot = team.roster.filter((p) => p.isPitcher && p.injuryDays === 0);
    }

    const idx = team.rotationIndex % Math.max(1, rot.length);
    const starter = rot[idx] || team.roster.find((p) => p.isPitcher);
    team.rotationIndex = (idx + 1) % Math.max(1, rot.length);

    const bullpen = team.roster
      .filter((p) => p.isPitcher && p.id !== starter.id && p.rosterStatus === '1gun' && p.injuryDays === 0)
      .sort((a, b) => {
        const aRole = a.pitching.role === 'CL' ? 2 : a.pitching.role === 'RP' ? 1 : 0;
        const bRole = b.pitching.role === 'CL' ? 2 : b.pitching.role === 'RP' ? 1 : 0;
        if (bRole !== aRole) return bRole - aRole;
        return b.stars - a.stars;
      });

    const closer = bullpen.find((p) => p.pitching.role === 'CL') || bullpen[0] || starter;
    const relievers = bullpen.filter((p) => p.id !== closer.id);
    return { starter, relievers, closer };
  }

  function getConditionMod(player) {
    let mod = 1 + (player.condition || 0) * 0.035;
    if (player.fatigue > 60) mod -= (player.fatigue - 60) * 0.003;
    if (player.slumpState && player.slumpState.active) {
      mod -= 0.14 + (player.slumpState.severity || 0.5) * 0.12;
    }
    return D().clamp(mod, 0.65, 1.15);
  }

  function getLineupCatcherLead(lineup) {
    const catcher = lineup.find((p) => p.mainPos === 'C' || (p.posProficiency && p.posProficiency.C >= 55));
    return catcher ? (catcher.catcherLead || 4) : 3;
  }

  /**
   * 模擬單場 NPB 比賽（9 局，最多延長至 12 局）
   */
  function simulateGame(gameState, homeId, awayId, options) {
    const opts = options || {};
    const home = gameState.teams[homeId];
    const away = gameState.teams[awayId];
    const diff = D().CPU_DIFFICULTIES[gameState.cpuDifficulty] || D().CPU_DIFFICULTIES.normal;

    const homeIsCPU = !isHumanTeam(gameState, homeId);
    const awayIsCPU = !isHumanTeam(gameState, awayId);

    const homeLineup = getActiveLineup(home);
    const awayLineup = getActiveLineup(away);
    const homePitch = pickStarterAndBullpen(home);
    const awayPitch = pickStarterAndBullpen(away);

    const homeCLead = getLineupCatcherLead(homeLineup);
    const awayCLead = getLineupCatcherLead(awayLineup);

    // 記錄每局分數與先發／中繼用球狀態
    const inningsHome = [];
    const inningsAway = [];
    let scoreHome = 0;
    let scoreAway = 0;
    let hitsHome = 0;
    let hitsAway = 0;
    let errHome = 0;
    let errAway = 0;

    let idxHome = 0;
    let idxAway = 0;
    const pitchersUsedHome = [];
    const pitchersUsedAway = [];

    function selectPitcherForInning(staff, inning, leadDiff, isCPU) {
      const sp = staff.starter;
      const spMaxInn = Math.max(4, Math.min(8, Math.round(sp.pitching.stamina / 12.5)));
      const bullpenIQ = isCPU ? diff.bullpenIQ : 0.85;
      if (inning <= spMaxInn && sp.fatigue < 82) return sp;
      if (inning >= 9 && leadDiff >= 0 && leadDiff <= 3 && staff.closer && staff.closer.fatigue < 78) {
        return staff.closer;
      }
      if (staff.relievers.length > 0) {
        const poolSize = Math.max(1, Math.round(staff.relievers.length * (1.2 - bullpenIQ * 0.6)));
        const cand = staff.relievers.slice(0, Math.min(staff.relievers.length, poolSize));
        return D().pick(cand);
      }
      return staff.closer || sp;
    }

    function simHalfInning(offLineup, defLineup, startIdx, pitcher, catcherLead, offCPU, defCPU, recordStats) {
      let outs = 0;
      let bases = [false, false, false];
      let runs = 0;
      let hits = 0;
      let errors = 0;
      let batterIdx = startIdx;

      const offMod = offCPU ? diff.simOffMod : 1.0;
      const pitMod = defCPU ? diff.simPitMod : 1.0;

      // 捕手引導能力對投手群的顯著影響（A級大幅壓低失分與保送、提高三振）
      const cLeadBonus = (catcherLead - 4) * 4.5;
      const pitCtrl = (pitcher.pitching.control + cLeadBonus) * getConditionMod(pitcher) * pitMod;
      const pitBreak = (pitcher.pitching.pitches || []).reduce((s, p) => s + p.level, 0) * 4.2;
      const pitStuff = ((pitcher.pitching.velocity - 130) * 2.4 + pitBreak + cLeadBonus * 0.8) * getConditionMod(pitcher) * pitMod;
      const teamDefense = defLineup.reduce((s, p) => s + p.batting.fielding, 0) / Math.max(1, defLineup.length);

      let safetyGuard = 0;
      while (outs < 3 && safetyGuard < 22) {
        safetyGuard++;
        const batter = offLineup[batterIdx % offLineup.length];
        batterIdx++;

        const bCond = getConditionMod(batter) * offMod;
        const bCon = batter.batting.contact * bCond;
        const bPow = batter.batting.power * bCond;
        const bSpd = batter.batting.speed * bCond;

        // 簡化高擬真對決機率（NPB 均值：打率 ~.250、出壘率 ~.315、三振率 ~19%、全壘打率 ~2.4%）
        const bbProb = D().clamp(0.075 + (58 - pitCtrl) * 0.0014 + (batter.abilities.includes('選球眼') ? 0.025 : 0), 0.03, 0.16);
        const soProb = D().clamp(0.185 + (pitStuff - bCon) * 0.0022 + (pitcher.abilities.includes('奪三振') ? 0.03 : 0), 0.07, 0.36);
        const hrProb = D().clamp(0.018 + (bPow - pitStuff * 0.55) * 0.00075 + (batter.batting.trajectory - 2) * 0.006, 0.003, 0.085);
        const hitProb = D().clamp(0.225 + (bCon - pitStuff * 0.65) * 0.0022 - (teamDefense - 60) * 0.0008, 0.11, 0.36);
        const errProb = D().clamp(0.014 - (teamDefense - 60) * 0.0003, 0.004, 0.03);

        const roll = Math.random();
        if (recordStats) {
          batter.seasonStats.pa++;
        }

        if (roll < bbProb) {
          // 四壞球保送
          if (recordStats) {
            batter.seasonStats.bb++;
            pitcher.seasonStats.bba++;
          }
          if (bases[0] && bases[1] && bases[2]) {
            runs++;
            if (recordStats) { batter.seasonStats.rbi++; batter.seasonStats.r++; }
          } else if (bases[0] && bases[1]) {
            bases[2] = true;
          } else if (bases[0]) {
            bases[1] = true;
          }
          bases[0] = true;
        } else if (roll < bbProb + soProb) {
          // 三振
          outs++;
          if (recordStats) {
            batter.seasonStats.ab++;
            batter.seasonStats.so++;
            pitcher.seasonStats.k++;
            pitcher.seasonStats.ipOuts++;
          }
        } else if (roll < bbProb + soProb + hrProb) {
          // 全壘打
          const rbi = 1 + (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);
          runs += rbi;
          hits++;
          bases = [false, false, false];
          if (recordStats) {
            batter.seasonStats.ab++;
            batter.seasonStats.h++;
            batter.seasonStats.hr++;
            batter.seasonStats.rbi += rbi;
            batter.seasonStats.r++;
            pitcher.seasonStats.ha++;
            pitcher.seasonStats.hra++;
          }
        } else if (roll < bbProb + soProb + hrProb + hitProb) {
          // 安打（一壘／二壘／三壘）
          hits++;
          const extraRoll = Math.random();
          const isTriple = extraRoll < 0.025 + (bSpd > 75 ? 0.02 : 0);
          const isDouble = !isTriple && extraRoll < 0.19 + (bPow > 65 ? 0.06 : 0);
          let rbi = 0;

          if (isTriple) {
            rbi = (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);
            bases = [false, false, true];
            if (recordStats) batter.seasonStats.triples++;
          } else if (isDouble) {
            rbi = (bases[2] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[0] && Math.random() < 0.45 ? 1 : 0);
            const firstStays = bases[0] && rbi === ((bases[2] ? 1 : 0) + (bases[1] ? 1 : 0));
            bases = [false, true, firstStays];
            if (recordStats) batter.seasonStats.doubles++;
          } else {
            rbi = (bases[2] ? 1 : 0) + (bases[1] && Math.random() < 0.58 ? 1 : 0);
            const secondToThird = bases[1] && rbi === (bases[2] ? 1 : 0);
            const firstToSecond = bases[0];
            bases = [true, firstToSecond, secondToThird];
          }
          runs += rbi;
          if (recordStats) {
            batter.seasonStats.ab++;
            batter.seasonStats.h++;
            batter.seasonStats.rbi += rbi;
            if (rbi > 0) batter.seasonStats.r += Math.min(1, rbi);
            pitcher.seasonStats.ha++;
          }

          // 盜壘嘗試（一壘有人且速度達標）
          if (bases[0] && !bases[1] && bSpd >= 68 && Math.random() < 0.16) {
            const sbSuccess = Math.random() < D().clamp(0.68 + (bSpd - 70) * 0.008 - (catcherLead - 4) * 0.03, 0.45, 0.90);
            if (sbSuccess) {
              bases[0] = false;
              bases[1] = true;
              if (recordStats) batter.seasonStats.sb++;
            } else {
              bases[0] = false;
              outs++;
              if (recordStats) {
                batter.seasonStats.cs++;
                pitcher.seasonStats.ipOuts++;
              }
            }
          }
        } else if (roll < bbProb + soProb + hrProb + hitProb + errProb) {
          // 守備失誤上壘
          errors++;
          if (bases[2]) runs++;
          bases = [true, bases[0], bases[1]];
          if (recordStats) {
            batter.seasonStats.ab++;
            const fielder = D().pick(defLineup);
            if (fielder) fielder.seasonStats.errors++;
          }
        } else {
          // 凡打出局（含高飛犧牲打微機率）
          outs++;
          if (recordStats) {
            batter.seasonStats.ab++;
            pitcher.seasonStats.ipOuts++;
          }
          if (outs < 3 && bases[2] && Math.random() < 0.25) {
            runs++;
            bases[2] = false;
            if (recordStats) batter.seasonStats.rbi++;
          }
        }
      }

      if (recordStats) {
        pitcher.seasonStats.ra += runs;
        const earned = Math.max(0, runs - Math.min(runs, errors));
        pitcher.seasonStats.er += earned;
      }
      pitcher.fatigue = D().clamp(pitcher.fatigue + 4.5, 0, 100);
      return { runs, hits, errors, nextIdx: batterIdx };
    }

    const recordStats = !opts.skipSeasonStats;
    const maxInnings = opts.noTies ? 15 : 12;

    if (recordStats) {
      homeLineup.forEach((p) => { p.seasonStats.g++; });
      awayLineup.forEach((p) => { p.seasonStats.g++; });
      homePitch.starter.seasonStats.gs++;
      awayPitch.starter.seasonStats.gs++;
    }

    let inn = 1;
    while (inn <= maxInnings) {
      // 上半局：客隊攻、主隊守
      const pHome = selectPitcherForInning(homePitch, inn, scoreHome - scoreAway, homeIsCPU);
      if (!pitchersUsedHome.includes(pHome)) {
        pitchersUsedHome.push(pHome);
        if (recordStats) pHome.seasonStats.pg++;
      }
      const top = simHalfInning(awayLineup, homeLineup, idxAway, pHome, homeCLead, awayIsCPU, homeIsCPU, recordStats);
      inningsAway.push(top.runs);
      scoreAway += top.runs;
      hitsAway += top.hits;
      errHome += top.errors;
      idxAway = top.nextIdx;

      // 若第 9 局以後上半局結束主隊已領先，主隊不打下半局（X）
      if (inn >= 9 && scoreHome > scoreAway) {
        inningsHome.push('X');
        break;
      }

      // 下半局：主隊攻、客隊守
      const pAway = selectPitcherForInning(awayPitch, inn, scoreAway - scoreHome, awayIsCPU);
      if (!pitchersUsedAway.includes(pAway)) {
        pitchersUsedAway.push(pAway);
        if (recordStats) pAway.seasonStats.pg++;
      }
      const bot = simHalfInning(homeLineup, awayLineup, idxHome, pAway, awayCLead, homeIsCPU, awayIsCPU, recordStats);
      inningsHome.push(bot.runs);
      scoreHome += bot.runs;
      hitsHome += bot.hits;
      errAway += bot.errors;
      idxHome = bot.nextIdx;

      if (inn >= 9 && scoreHome !== scoreAway) break;
      inn++;
    }

    // 累積實際守備局數（用於名字三色銘牌「同滿適性依實際守備局數排序」）
    if (recordStats) {
      const playedInnings = inningsAway.length;
      homeLineup.forEach((p) => {
        p.defensiveInnings[p.mainPos] = (p.defensiveInnings[p.mainPos] || 0) + playedInnings;
        p.fatigue = D().clamp(p.fatigue + 2.2, 0, 100);
      });
      awayLineup.forEach((p) => {
        p.defensiveInnings[p.mainPos] = (p.defensiveInnings[p.mainPos] || 0) + playedInnings;
        p.fatigue = D().clamp(p.fatigue + 2.2, 0, 100);
      });
    }

    // 勝敗投與救援點記錄
    let winnerId = null;
    if (scoreHome > scoreAway) winnerId = homeId;
    else if (scoreAway > scoreHome) winnerId = awayId;

    if (recordStats) {
      home.record.rs += scoreHome;
      home.record.ra += scoreAway;
      away.record.rs += scoreAway;
      away.record.ra += scoreHome;

      if (winnerId === homeId) {
        home.record.w++;
        away.record.l++;
        home.record.streak = home.record.streak >= 0 ? home.record.streak + 1 : 1;
        away.record.streak = away.record.streak <= 0 ? away.record.streak - 1 : -1;
        const winP = pitchersUsedHome[0];
        if (winP) winP.seasonStats.w++;
        const lossP = pitchersUsedAway[pitchersUsedAway.length - 1];
        if (lossP) lossP.seasonStats.l++;
        const lastHomeP = pitchersUsedHome[pitchersUsedHome.length - 1];
        if (lastHomeP && lastHomeP !== winP && (scoreHome - scoreAway) <= 3) {
          lastHomeP.seasonStats.sv++;
        }
        if (pitchersUsedHome.length >= 3) {
          pitchersUsedHome[1].seasonStats.hld++;
        }
      } else if (winnerId === awayId) {
        away.record.w++;
        home.record.l++;
        away.record.streak = away.record.streak >= 0 ? away.record.streak + 1 : 1;
        home.record.streak = home.record.streak <= 0 ? home.record.streak - 1 : -1;
        const winP = pitchersUsedAway[0];
        if (winP) winP.seasonStats.w++;
        const lossP = pitchersUsedHome[pitchersUsedHome.length - 1];
        if (lossP) lossP.seasonStats.l++;
        const lastAwayP = pitchersUsedAway[pitchersUsedAway.length - 1];
        if (lastAwayP && lastAwayP !== winP && (scoreAway - scoreHome) <= 3) {
          lastAwayP.seasonStats.sv++;
        }
        if (pitchersUsedAway.length >= 3) {
          pitchersUsedAway[1].seasonStats.hld++;
        }
      } else {
        home.record.d++;
        away.record.d++;
      }

      // 主場票房與商品收益即時結算
      if (PawaSim.ClubOps && PawaSim.ClubOps.recordHomeGameRevenue) {
        PawaSim.ClubOps.recordHomeGameRevenue(gameState, home, away);
      }
    }

    return {
      homeId,
      awayId,
      scoreHome,
      scoreAway,
      hitsHome,
      hitsAway,
      errHome,
      errAway,
      inningsHome,
      inningsAway,
      winnerId
    };
  }

  // =========================================================
  // 3. 每日練習成長、動態潛力、王牌低潮與傷病恢復
  // =========================================================
  function processDailyPlayerUpdates(gameState) {
    const triggers = []; // 供早送り自動煞車檢查

    Object.values(gameState.teams).forEach((team) => {
      const human = isHumanTeam(gameState, team.id);
      const medLv = team.facilities.medical || 1;
      const batLv = team.facilities.batting || 1;
      const defLv = team.facilities.defense || 1;
      const farmLv = team.facilities.farm || 1;

      team.roster.forEach((p) => {
        // (A) 調子每日微幅波動
        if (Math.random() < 0.22) {
          p.condition = D().clamp(p.condition + D().pick([-1, 0, 1]), -2, 2);
        }

        // (B) 傷病倒數與醫療室加速復原
        if (p.injuryDays > 0) {
          const healStep = Math.random() < (medLv - 1) * 0.12 ? 2 : 1;
          p.injuryDays = Math.max(0, p.injuryDays - healStep);
          p.fatigue = Math.max(0, p.fatigue - 8);
          if (p.injuryDays === 0) {
            p.injuryName = '';
            if (human) pushLog(gameState, 'injury', `【復帰】${team.shortName}・${p.name} が怪我から復帰しました。`);
          }
          return;
        }

        // (C) 體力自然恢復（醫療室提升恢復效率）
        const recov = 2.6 + medLv * 0.55 + (p.rosterStatus !== '1gun' ? 2.5 : 0);
        p.fatigue = D().clamp(p.fatigue - recov, 0, 100);

        // (D) 個人練習推進（強度＋器材＋二軍中心＋教練技能）
        const intensity = D().TRAINING_INTENSITY[p.training.intensity] || D().TRAINING_INTENSITY.normal;
        p.fatigue = D().clamp(p.fatigue + intensity.fatigueDelta * 0.35, 0, 100);

        // 傷病發生判定（疲勞過高＋特訓強度提升風險，醫療室降低風險）
        const fatigueRisk = p.fatigue > 72 ? (p.fatigue - 72) * 0.00045 : 0;
        const injuryChance = (intensity.injuryRisk + fatigueRisk) * (1 - (medLv - 1) * 0.14) * (p.abilities.includes('ケガしにくさF') ? 1.5 : 1);
        if (Math.random() < injuryChance) {
          const days = D().randInt(7, 42);
          p.injuryDays = days;
          p.injuryName = D().pick(['右肩違和感', 'ハムストリング肉離れ', '腰痛', '肘の張り', '手首捻挫']);
          if (human && p.rosterStatus === '1gun') {
            pushLog(gameState, 'injury', `【怪我発生】${team.shortName}・${p.name}（${p.injuryName}／全治${days}日）`);
            triggers.push({ type: 'injury', teamId: team.id, msg: `${team.shortName}・${p.name} 受傷（${p.injuryName}／${days}日）` });
          }
          return;
        }

        // (E) 能力經驗累積與動態潛力上限約束
        const ageFactor = p.age <= 23 ? 1.35 : p.age <= 27 ? 1.0 : p.age <= 31 ? 0.55 : 0.2;
        const farmBonus = p.rosterStatus !== '1gun' ? (1 + farmLv * 0.08) : 1.0;
        const facBonus = 1 + ((p.isPitcher ? batLv : (batLv + defLv) / 2) - 1) * 0.09;
        const coachSkill = p.isPitcher ? team.coaches.pitching.skill : team.coaches.batting.skill;
        const coachBonus = 0.8 + coachSkill / 120;
        const roomFactor = p.stars < p.potentialCeiling ? 1.0 : 0.18;

        const gain = 1.65 * intensity.growthMult * ageFactor * farmBonus * facBonus * coachBonus * roomFactor;
        p.training.progress = (p.training.progress || 0) + gain;

        if (p.training.progress >= 28) {
          p.training.progress -= 28;
          applyTrainingGain(p, team);
        }

        // (F) 覺醒・限界突破事件（動態拉高 potentialCeiling）
        const awakeBase = p.age <= 25 ? 0.00045 : 0.00018;
        if (Math.random() < awakeBase * (1 + farmLv * 0.08)) {
          const boost = D().randInt(25, 65);
          p.potentialCeiling = D().clamp(p.potentialCeiling + boost, 150, 950);
          applyAwakeningBoost(p);
          D().calculateStarRating(p);
          p.growthHistory.push({
            year: gameState.year,
            age: p.age,
            stars: p.stars,
            note: '覚醒・限界突破！'
          });
          if (human) {
            pushLog(gameState, 'awakening', `【覚醒】${team.shortName}・${p.name} が限界突破！（★${p.stars}）`);
            triggers.push({ type: 'awakening', teamId: team.id, msg: `${team.shortName}・${p.name} 觸發覚醒・限界突破（★${p.stars}）` });
          }
        }

        // (G) 王牌低潮（スランプ）觸發與恢復／反彈
        if (p.slumpState.active) {
          p.slumpState.daysLeft--;
          if (p.slumpState.daysLeft <= 0) {
            p.slumpState.active = false;
            // 低潮結束：高機率獲得隔年反彈加成，少數持續低迷（微降潛力上限）
            if (Math.random() < 0.72) {
              p.slumpState.reboundBoost = D().randInt(15, 35);
              if (human) pushLog(gameState, 'slump', `【復調】${team.shortName}・${p.name} がスランプを脱出！反発の兆し。`);
            } else {
              p.potentialCeiling = Math.max(p.stars - 10, p.potentialCeiling - D().randInt(15, 30));
              if (human) pushLog(gameState, 'slump', `【懸念】${team.shortName}・${p.name} のスランプは抜けたが本来の輝きに陰り。`);
            }
          }
        } else if (gameState.phase === 'regular' && p.rosterStatus === '1gun' && p.stars >= 340) {
          // 主力／王牌在球季中有機率陷入真實低潮
          const slumpProb = 0.00055 + (p.fatigue > 65 ? 0.0005 : 0);
          if (Math.random() < slumpProb) {
            p.slumpState.active = true;
            p.slumpState.isAceSlump = p.stars >= 430;
            p.slumpState.severity = Number((0.4 + Math.random() * 0.5).toFixed(2));
            p.slumpState.daysLeft = D().randInt(18, 48);
            if (human) {
              pushLog(gameState, 'slump', `【スランプ警報】${team.shortName}の主力 ${p.name} が深刻な不振に陥りました。`);
              triggers.push({ type: 'aceSlump', teamId: team.id, msg: `${team.shortName}・${p.name} 陷入王牌低潮（預計持續 ${p.slumpState.daysLeft} 日）` });
            }
          }
        }
      });
    });

    return triggers;
  }

  function applyTrainingGain(p, team) {
    const menu = p.training.menuId;
    if (p.isPitcher) {
      if (menu === 'velocity') p.pitching.velocity = D().clamp(p.pitching.velocity + 1, 130, 165);
      else if (menu === 'control') p.pitching.control = D().clamp(p.pitching.control + 2, 20, 99);
      else if (menu === 'stamina') p.pitching.stamina = D().clamp(p.pitching.stamina + 2, 20, 99);
      else if (menu === 'breaking' && p.pitching.pitches.length > 0) {
        const target = D().pick(p.pitching.pitches);
        target.level = D().clamp(target.level + 1, 1, 7);
      } else if (menu === 'newPitch' && p.pitching.pitches.length < 4) {
        const existingDirs = p.pitching.pitches.map((x) => x.dir);
        const avail = Object.keys(D().PITCH_TYPES).filter((d) => !existingDirs.includes(d));
        if (avail.length > 0) {
          const dir = D().pick(avail);
          p.pitching.pitches.push({ dir, name: D().pick(D().PITCH_TYPES[dir]), level: 1 });
        }
      } else if (menu === 'ability') {
        const teach = team.coaches.pitching.teachAbility;
        const pool = D().SPECIAL_ABILITIES.pitcher.blue;
        const cand = !p.abilities.includes(teach) ? teach : D().pick(pool);
        if (!p.abilities.includes(cand)) p.abilities.push(cand);
      }
    } else {
      if (menu === 'contact') p.batting.contact = D().clamp(p.batting.contact + 2, 15, 99);
      else if (menu === 'power') p.batting.power = D().clamp(p.batting.power + 2, 15, 99);
      else if (menu === 'trajectory') p.batting.trajectory = D().clamp(p.batting.trajectory + 1, 1, 4);
      else if (menu === 'speed') p.batting.speed = D().clamp(p.batting.speed + 2, 20, 99);
      else if (menu === 'arm') p.batting.arm = D().clamp(p.batting.arm + 2, 20, 99);
      else if (menu === 'fielding') p.batting.fielding = D().clamp(p.batting.fielding + 2, 20, 99);
      else if (menu === 'catching') p.batting.catching = D().clamp(p.batting.catching + 2, 20, 99);
      else if (menu === 'subpos') {
        const sp = p.training.subPosTarget || '1B';
        if (sp !== 'P') {
          p.posProficiency[sp] = D().clamp((p.posProficiency[sp] || 15) + 12, 15, 100);
        }
      } else if (menu === 'catcherLead') {
        if (p.mainPos === 'C' || (p.posProficiency.C || 0) >= 40) {
          p.catcherLead = D().clamp((p.catcherLead || 4) + 1, 1, 7);
        }
      } else if (menu === 'ability') {
        const teach = team.coaches.batting.teachAbility;
        const pool = D().SPECIAL_ABILITIES.batter.blue;
        const cand = !p.abilities.includes(teach) ? teach : D().pick(pool);
        if (!p.abilities.includes(cand)) p.abilities.push(cand);
      }
    }
    D().calculateStarRating(p);
  }

  function applyAwakeningBoost(p) {
    if (p.isPitcher) {
      p.pitching.velocity = D().clamp(p.pitching.velocity + D().randInt(1, 3), 130, 165);
      p.pitching.control = D().clamp(p.pitching.control + D().randInt(4, 9), 20, 99);
      p.pitching.stamina = D().clamp(p.pitching.stamina + D().randInt(3, 8), 20, 99);
      if (p.pitching.pitches.length > 0) {
        p.pitching.pitches[0].level = D().clamp(p.pitching.pitches[0].level + 1, 1, 7);
      }
    } else {
      p.batting.contact = D().clamp(p.batting.contact + D().randInt(5, 10), 15, 99);
      p.batting.power = D().clamp(p.batting.power + D().randInt(5, 10), 15, 99);
      p.batting.speed = D().clamp(p.batting.speed + D().randInt(2, 6), 20, 99);
      p.batting.fielding = D().clamp(p.batting.fielding + D().randInt(3, 6), 20, 99);
    }
  }

  // =========================================================
  // 4. 推進單日日程＋早送り自動煞車檢查
  // =========================================================
  function advanceOneDay(gameState) {
    const nextDate = D().addDaysISO(gameState.currentDate, 1);
    const prevMonth = gameState.currentDate.slice(5, 7);
    const currMonth = nextDate.slice(5, 7);
    gameState.currentDate = nextDate;

    const autoStopReasons = [];
    const resultsToday = [];

    // 跨月結算設施／教練／球探維持費
    if (currMonth !== prevMonth && PawaSim.ClubOps && PawaSim.ClubOps.processMonthlyUpkeep) {
      PawaSim.ClubOps.processMonthlyUpkeep(gameState);
    }

    // 國內球探每日自動進度推進（3月～10月）
    const mNum = Number(currMonth);
    if (mNum >= 3 && mNum <= 10 && PawaSim.ScoutingDraft && PawaSim.ScoutingDraft.advanceDailyScouting) {
      const scoutAlerts = PawaSim.ScoutingDraft.advanceDailyScouting(gameState);
      if (scoutAlerts && scoutAlerts.length > 0 && gameState.autoStop.keyDates) {
        autoStopReasons.push(scoutAlerts[0]);
      }
    }

    // 重要日程檢測（開季、交流戰、7/31 支配下期限、9月志望届）
    const md = nextDate.slice(5);
    if (md === '03-27' && gameState.phase === 'spring_camp') {
      gameState.phase = 'regular';
      pushLog(gameState, 'milestone', `${gameState.year}年 ペナントレース開幕！`);
      if (gameState.autoStop.keyDates) autoStopReasons.push('ペナントレース開幕日');
    } else if (md === '07-25' && gameState.autoStop.keyDates) {
      pushLog(gameState, 'milestone', '【注意】7/31 支配下登録・新外国人補強の最終期限が間近です！');
      autoStopReasons.push('7/31 補強・支配下登錄最終期限前夕');
    } else if (md === '08-01') {
      pushLog(gameState, 'milestone', '【期限終了】支配下登録および季中外国人補強期間が終了しました。');
    }

    // 例行賽進行
    if (gameState.phase === 'regular') {
      const dayEntry = gameState.schedule[gameState.scheduleIndex];
      if (dayEntry && dayEntry.date <= nextDate) {
        if (dayEntry.phase === 'interleague' && gameState.scheduleIndex > 0 && gameState.schedule[gameState.scheduleIndex - 1].phase !== 'interleague') {
          pushLog(gameState, 'milestone', '日本生命セ・パ交流戦が開幕しました！');
          if (gameState.autoStop.keyDates) autoStopReasons.push('セ・パ交流戰開幕');
        }

        // 2P 直接對決日自動煞車提醒
        if (gameState.mode === '2P' && gameState.autoStop.p1VsP2) {
          const direct = dayEntry.games.find(
            (g) => (g.home === gameState.p1TeamId && g.away === gameState.p2TeamId) ||
                   (g.home === gameState.p2TeamId && g.away === gameState.p1TeamId)
          );
          if (direct) {
            autoStopReasons.push('1P vs 2P 監督直接對決日！');
          }
        }

        dayEntry.games.forEach((g) => {
          if (!g.played) {
            g.result = simulateGame(gameState, g.home, g.away);
            g.played = true;
            resultsToday.push(g.result);
          }
        });
        gameState.scheduleIndex++;

        // 例行賽全部打完 → 進入季後賽
        if (gameState.scheduleIndex >= gameState.schedule.length) {
          finishRegularSeasonAndStartPostseason(gameState);
          if (gameState.autoStop.keyDates) autoStopReasons.push('例行賽結束・クライマックスシリーズ開幕！');
        }
      }
    }

    // 每日球員練習／成長／低潮／傷病處理
    const playerTriggers = processDailyPlayerUpdates(gameState);
    playerTriggers.forEach((tr) => {
      if (tr.type === 'injury' && gameState.autoStop.injury) autoStopReasons.push(tr.msg);
      if (tr.type === 'awakening' && gameState.autoStop.awakening) autoStopReasons.push(tr.msg);
      if (tr.type === 'aceSlump' && gameState.autoStop.aceSlump) autoStopReasons.push(tr.msg);
    });

    // CPU 球團季中補強 AI（7/31 前）
    if (gameState.phase === 'regular' && mNum <= 7 && Math.random() < 0.08) {
      runCpuMidseasonAI(gameState);
    }

    return {
      date: nextDate,
      resultsToday,
      autoStopReasons
    };
  }

  function runCpuMidseasonAI(gameState) {
    const diff = D().CPU_DIFFICULTIES[gameState.cpuDifficulty] || D().CPU_DIFFICULTIES.normal;
    if (gameState.freeAgents.length === 0) return;
    if (Math.random() > diff.marketIQ * 0.45) return;

    const cpuTeams = Object.values(gameState.teams).filter((t) => !isHumanTeam(gameState, t.id) && !t.budgetFrozen);
    if (cpuTeams.length === 0) return;
    const team = D().pick(cpuTeams);
    const fa = gameState.freeAgents.slice().sort((a, b) => b.stars - a.stars)[0];
    if (fa && team.funds >= fa.salary * 1.5 && team.roster.length < 68) {
      team.funds -= fa.salary;
      team.finances.acquisitionExpense += fa.salary;
      fa.teamId = team.id;
      fa.rosterStatus = '1gun';
      team.roster.push(fa);
      gameState.freeAgents = gameState.freeAgents.filter((x) => x.id !== fa.id);
      D().autoSetLineupAndRotation(team);
      pushLog(gameState, 'market', `【補強】${team.shortName} が自由契約の ${fa.name}（★${fa.stars}）を獲得しました。`);
    }
  }

  // =========================================================
  // 5. 季後賽（CS ファースト・ファイナル ＋ 日本シリーズ）與紀錄室歸檔
  // =========================================================
  function finishRegularSeasonAndStartPostseason(gameState) {
    const cl = getStandings(gameState, 'CL');
    const pl = getStandings(gameState, 'PL');

    cl.forEach((r) => { r.team.lastYearRank = r.rank; r.team.lastYearWinPct = r.pct; });
    pl.forEach((r) => { r.team.lastYearRank = r.rank; r.team.lastYearWinPct = r.pct; });

    gameState.phase = 'postseason';
    gameState.postseason = {
      clChamp: cl[0].teamId,
      plChamp: pl[0].teamId,
      clSeeds: [cl[0].teamId, cl[1].teamId, cl[2].teamId],
      plSeeds: [pl[0].teamId, pl[1].teamId, pl[2].teamId],
      stage: 'CS_FIRST', // CS_FIRST -> CS_FINAL -> JAPAN_SERIES -> DONE
      results: [],
      clWinner: null,
      plWinner: null,
      japanSeriesChampion: null
    };

    pushLog(gameState, 'milestone', `ペナントレース終了！セ優勝：${cl[0].team.shortName} ／ パ優勝：${pl[0].team.shortName}`);
    archiveSeasonRecords(gameState, cl, pl);
  }

  function simSeries(gameState, higherId, lowerId, winsNeeded, advantageWins) {
    let wHigh = advantageWins || 0;
    let wLow = 0;
    const games = [];
    while (wHigh < winsNeeded && wLow < winsNeeded) {
      const res = simulateGame(gameState, higherId, lowerId, { skipSeasonStats: true, noTies: true });
      games.push(res);
      if (res.winnerId === higherId) wHigh++;
      else wLow++;
    }
    return {
      higherId,
      lowerId,
      wHigh,
      wLow,
      winnerId: wHigh >= winsNeeded ? higherId : lowerId,
      games
    };
  }

  function simulateFullPostseason(gameState) {
    const ps = gameState.postseason;
    if (!ps || ps.stage === 'DONE') return ps;

    // CS First Stage（2位 vs 3位，2勝制）
    const clFirst = simSeries(gameState, ps.clSeeds[1], ps.clSeeds[2], 2, 0);
    const plFirst = simSeries(gameState, ps.plSeeds[1], ps.plSeeds[2], 2, 0);

    // CS Final Stage（1位含1勝優勢，4勝制）
    const clFinal = simSeries(gameState, ps.clSeeds[0], clFirst.winnerId, 4, 1);
    const plFinal = simSeries(gameState, ps.plSeeds[0], plFirst.winnerId, 4, 1);

    ps.clWinner = clFinal.winnerId;
    ps.plWinner = plFinal.winnerId;

    // 日本シリーズ（4勝制）
    const js = simSeries(gameState, ps.clWinner, ps.plWinner, 4, 0);
    ps.japanSeriesChampion = js.winnerId;
    ps.stage = 'DONE';
    ps.results = { clFirst, plFirst, clFinal, plFinal, js };

    const champTeam = gameState.teams[js.winnerId];
    pushLog(gameState, 'milestone', `【日本一】${champTeam.name} が ${gameState.year}年 日本シリーズを制覇しました！`);

    // 寫入紀錄室歷代冠軍
    gameState.recordsRoom.yearlyChampions.unshift({
      year: gameState.year,
      clChamp: gameState.teams[ps.clChamp].shortName,
      plChamp: gameState.teams[ps.plChamp].shortName,
      japanSeriesChamp: champTeam.shortName,
      japanSeriesChampId: champTeam.id
    });

    // 結算季末監督評分、贊助商獎金、進入選秀階段
    if (PawaSim.ClubOps) {
      PawaSim.ClubOps.settleSeasonEndBonusesAndEval(gameState);
    }
    gameState.phase = 'draft';
    if (PawaSim.ScoutingDraft) {
      PawaSim.ScoutingDraft.prepareDraftMeeting(gameState);
    }
    return ps;
  }

  function archiveSeasonRecords(gameState, cl, pl) {
    const allPlayers = [];
    Object.values(gameState.teams).forEach((team) => {
      // 記錄歷代陣容快照
      const snap = team.roster
        .slice()
        .sort((a, b) => b.stars - a.stars)
        .slice(0, 15)
        .map((p) => {
          const s = p.seasonStats;
          const summary = p.isPitcher
            ? `${s.w}勝${s.l}敗 防${s.ipOuts > 0 ? ((s.er * 27) / s.ipOuts).toFixed(2) : '-'} ${s.sv}S`
            : `率${s.ab > 0 ? (s.h / s.ab).toFixed(3) : '.000'} ${s.hr}本 ${s.rbi}点`;
          return { id: p.id, name: p.name, mainPos: p.mainPos, stars: p.stars, summary };
        });
      gameState.recordsRoom.historicalRosters[`${gameState.year}_${team.id}`] = snap;
      team.roster.forEach((p) => allPlayers.push({ p, team }));
    });

    // 個人獎項與單季紀錄更新
    const qualBatters = allPlayers.filter(({ p }) => !p.isPitcher && p.seasonStats.pa >= 400);
    const qualPitchers = allPlayers.filter(({ p }) => p.isPitcher && p.seasonStats.ipOuts >= 390);
    const allBatters = allPlayers.filter(({ p }) => !p.isPitcher);
    const allPitchers = allPlayers.filter(({ p }) => p.isPitcher);

    const bestAvg = qualBatters.slice().sort((a, b) => (b.p.seasonStats.h / Math.max(1, b.p.seasonStats.ab)) - (a.p.seasonStats.h / Math.max(1, a.p.seasonStats.ab)))[0];
    const bestHR  = allBatters.slice().sort((a, b) => b.p.seasonStats.hr - a.p.seasonStats.hr)[0];
    const bestRBI = allBatters.slice().sort((a, b) => b.p.seasonStats.rbi - a.p.seasonStats.rbi)[0];
    const bestSB  = allBatters.slice().sort((a, b) => b.p.seasonStats.sb - a.p.seasonStats.sb)[0];
    const bestERA = qualPitchers.slice().sort((a, b) => ((a.p.seasonStats.er * 27) / a.p.seasonStats.ipOuts) - ((b.p.seasonStats.er * 27) / b.p.seasonStats.ipOuts))[0];
    const bestW   = allPitchers.slice().sort((a, b) => b.p.seasonStats.w - a.p.seasonStats.w)[0];
    const bestK   = allPitchers.slice().sort((a, b) => b.p.seasonStats.k - a.p.seasonStats.k)[0];
    const bestSV  = allPitchers.slice().sort((a, b) => b.p.seasonStats.sv - a.p.seasonStats.sv)[0];

    const awards = {
      year: gameState.year,
      battingTitle: bestAvg ? `${bestAvg.p.name} (${bestAvg.team.shortName}) ${(bestAvg.p.seasonStats.h / bestAvg.p.seasonStats.ab).toFixed(3)}` : '-',
      hrKing: bestHR ? `${bestHR.p.name} (${bestHR.team.shortName}) ${bestHR.p.seasonStats.hr}本` : '-',
      rbiKing: bestRBI ? `${bestRBI.p.name} (${bestRBI.team.shortName}) ${bestRBI.p.seasonStats.rbi}打点` : '-',
      sbKing: bestSB ? `${bestSB.p.name} (${bestSB.team.shortName}) ${bestSB.p.seasonStats.sb}盗塁` : '-',
      eraKing: bestERA ? `${bestERA.p.name} (${bestERA.team.shortName}) ${((bestERA.p.seasonStats.er * 27) / bestERA.p.seasonStats.ipOuts).toFixed(2)}` : '-',
      winKing: bestW ? `${bestW.p.name} (${bestW.team.shortName}) ${bestW.p.seasonStats.w}勝` : '-',
      kKing: bestK ? `${bestK.p.name} (${bestK.team.shortName}) ${bestK.p.seasonStats.k}奪三振` : '-',
      svKing: bestSV ? `${bestSV.p.name} (${bestSV.team.shortName}) ${bestSV.p.seasonStats.sv}S` : '-'
    };
    gameState.recordsRoom.yearlyAwards.unshift(awards);

    const rec = gameState.recordsRoom.singleSeasonRecords;
    const updHigh = (key, entry, val) => {
      if (entry && val > rec[key].val) {
        rec[key] = { val, player: entry.p.name, teamId: entry.team.id, year: gameState.year };
      }
    };
    if (bestAvg) {
      bestAvg.p.awards.push(`${gameState.year} 首位打者`);
      updHigh('avg', bestAvg, Number((bestAvg.p.seasonStats.h / bestAvg.p.seasonStats.ab).toFixed(3)));
    }
    if (bestHR)  { bestHR.p.awards.push(`${gameState.year} 本塁打王`); updHigh('hr', bestHR, bestHR.p.seasonStats.hr); }
    if (bestRBI) { bestRBI.p.awards.push(`${gameState.year} 打点王`);   updHigh('rbi', bestRBI, bestRBI.p.seasonStats.rbi); }
    if (bestSB)  { bestSB.p.awards.push(`${gameState.year} 盗塁王`);    updHigh('sb', bestSB, bestSB.p.seasonStats.sb); }
    if (bestW)   { bestW.p.awards.push(`${gameState.year} 最多勝`);     updHigh('w', bestW, bestW.p.seasonStats.w); }
    if (bestK)   { bestK.p.awards.push(`${gameState.year} 最多奪三振`); updHigh('k', bestK, bestK.p.seasonStats.k); }
    if (bestSV)  { bestSV.p.awards.push(`${gameState.year} 最多セーブ`); updHigh('sv', bestSV, bestSV.p.seasonStats.sv); }
    if (bestERA) {
      bestERA.p.awards.push(`${gameState.year} 最優秀防御率`);
      const eraVal = Number(((bestERA.p.seasonStats.er * 27) / bestERA.p.seasonStats.ipOuts).toFixed(2));
      if (eraVal < rec.era.val) {
        rec.era = { val: eraVal, player: bestERA.p.name, teamId: bestERA.team.id, year: gameState.year };
      }
    }
  }

  // =========================================================
  // 6. 國際賽引擎（WBC 20隊 / 12強 16隊 / APBC 4隊，錯開年份）
  //    - 必有台灣隊 (Chinese Taipei)，WBC 含血緣認定外籍選手
  //    - NPB 外國人不得代表日本隊，改代表母國國家隊出戰
  //    - 2P 依剛結束那季戰績較佳者先選一半，另一人選另一半
  // =========================================================
  const COUNTRY_POOLS = {
    WBC_20: [
      { code: 'JPN', name: '日本 (侍ジャパン)', basePower: 90 },
      { code: 'TPE', name: '台灣 (Chinese Taipei)', basePower: 80 },
      { code: 'USA', name: 'アメリカ (USA)', basePower: 91 },
      { code: 'DOM', name: 'ドミニカ共和国', basePower: 89 },
      { code: 'VEN', name: 'ベネズエラ', basePower: 86 },
      { code: 'KOR', name: '韓国', basePower: 81 },
      { code: 'MEX', name: 'メキシコ', basePower: 84 },
      { code: 'PUR', name: 'プエルトリコ', basePower: 85 },
      { code: 'CUB', name: 'キューバ', basePower: 80 },
      { code: 'AUS', name: 'オーストラリア', basePower: 75 },
      { code: 'NED', name: 'オランダ', basePower: 77 },
      { code: 'ITA', name: 'イタリア', basePower: 76 },
      { code: 'CAN', name: 'カナダ', basePower: 78 },
      { code: 'PAN', name: 'パナマ', basePower: 74 },
      { code: 'COL', name: 'コロンビア', basePower: 75 },
      { code: 'ISR', name: 'イスラエル', basePower: 73 },
      { code: 'GBR', name: 'イギリス', basePower: 72 },
      { code: 'CZE', name: 'チェコ', basePower: 69 },
      { code: 'NCA', name: 'ニカラグア', basePower: 71 },
      { code: 'BRA', name: 'ブラジル', basePower: 72 }
    ],
    P12_16: [
      { code: 'JPN', name: '日本 (侍ジャパン)', basePower: 89 },
      { code: 'TPE', name: '台灣 (Chinese Taipei)', basePower: 82 },
      { code: 'USA', name: 'アメリカ (USA)', basePower: 84 },
      { code: 'VEN', name: 'ベネズエラ', basePower: 83 },
      { code: 'DOM', name: 'ドミニカ共和国', basePower: 82 },
      { code: 'KOR', name: '韓国', basePower: 81 },
      { code: 'MEX', name: 'メキシコ', basePower: 80 },
      { code: 'CUB', name: 'キューバ', basePower: 78 },
      { code: 'PUR', name: 'プエルトリコ', basePower: 79 },
      { code: 'AUS', name: 'オーストラリア', basePower: 76 },
      { code: 'NED', name: 'オランダ', basePower: 76 },
      { code: 'PAN', name: 'パナマ', basePower: 74 },
      { code: 'CAN', name: 'カナダ', basePower: 75 },
      { code: 'ITA', name: 'イタリア', basePower: 73 },
      { code: 'COL', name: 'コロンビア', basePower: 74 },
      { code: 'CZE', name: 'チェコ', basePower: 70 }
    ],
    APBC_4: [
      { code: 'JPN', name: '日本 (侍ジャパン U-24)', basePower: 86 },
      { code: 'TPE', name: '台灣 (Chinese Taipei U-24)', basePower: 80 },
      { code: 'KOR', name: '韓国 (U-24)', basePower: 81 },
      { code: 'AUS', name: 'オーストラリア (U-24)', basePower: 74 }
    ]
  };

  // WBC 台灣隊專屬「血緣認定外籍選手」戰力名單
  const TAIWAN_WBC_HERITAGE_STARS = [
    { name: 'コービン・キャロル (台裔血緣)', pos: 'CF', stars: 560, note: 'MLB 頂級快腿強打外野手（血緣認定）' },
    { name: 'スチュアート・フェアチャイルド (台裔血緣)', pos: 'OF', stars: 445, note: 'MLB 外野手（血緣認定）' },
    { name: 'ジョナサン・ロング (台裔血緣)', pos: '1B', stars: 420, note: '美職 3A 強打內野手（血緣認定）' }
  ];

  function initInternationalTournament(gameState) {
    const info = D().getInternationalTournament(gameState.year);
    if (!info) {
      gameState.international = null;
      return null;
    }

    // 決定 2P 選拔順序：剛結束那季戰績較佳者先選一半
    let firstPicker = '1P';
    if (gameState.mode === '2P') {
      const t1 = gameState.teams[gameState.p1TeamId];
      const t2 = gameState.teams[gameState.p2TeamId];
      if (t2.lastYearWinPct > t1.lastYearWinPct || (t2.lastYearWinPct === t1.lastYearWinPct && t2.lastYearRank < t1.lastYearRank)) {
        firstPicker = '2P';
      }
    }

    // 彙整 NPB 各隊外國人選手，依國籍徵召回母國國家隊
    const npbForeignByCountry = {};
    Object.values(gameState.teams).forEach((team) => {
      team.roster.forEach((p) => {
        if (p.isForeign && p.injuryDays === 0) {
          if (info.u24Only && p.age > 24 && p.proYears > 3) return;
          if (!npbForeignByCountry[p.nationality]) npbForeignByCountry[p.nationality] = [];
          npbForeignByCountry[p.nationality].push({
            id: p.id,
            name: p.name,
            teamShort: team.shortName,
            pos: p.mainPos,
            stars: p.stars
          });
        }
      });
    });

    const baseList =
      info.id === 'WBC' ? COUNTRY_POOLS.WBC_20 :
      info.id === 'PREMIER12' ? COUNTRY_POOLS.P12_16 : COUNTRY_POOLS.APBC_4;

    const participants = baseList.map((c) => {
      const npbImports = (npbForeignByCountry[c.code] || []).sort((a, b) => b.stars - a.stars).slice(0, 8);
      const heritage = (c.code === 'TPE' && info.taiwanHeritageEnabled) ? TAIWAN_WBC_HERITAGE_STARS.slice() : [];
      const importBonus = npbImports.reduce((s, x) => s + Math.max(0, (x.stars - 260) * 0.015), 0);
      const heritageBonus = heritage.length > 0 ? 5.5 : 0;
      return {
        code: c.code,
        name: c.name,
        power: Math.round(c.basePower + importBonus + heritageBonus),
        npbImports,
        heritage
      };
    });

    const halfQuota = Math.floor(info.rosterSize / 2);

    gameState.international = {
      year: gameState.year,
      info,
      status: 'SELECTION', // SELECTION -> DONE
      rosterSize: info.rosterSize,
      firstPicker,
      secondPicker: firstPicker === '1P' ? '2P' : '1P',
      currentPicker: firstPicker,
      firstPickerQuota: gameState.mode === '2P' ? halfQuota : info.rosterSize,
      selectedIds: [],
      selectedMeta: [], // { playerId, teamId, name, mainPos, stars, age, proYears, pickedBy, isOverAge }
      overAgeCount: 0,
      participants,
      tournamentResult: null
    };

    gameState.phase = 'international';
    pushLog(gameState, 'international', `【国際大会】${gameState.year}年 ${info.name}（${info.format}）代表選考を開始します！`);
    return gameState.international;
  }

  function getEligibleJapanCandidates(gameState) {
    const intl = gameState.international;
    if (!intl) return [];
    const list = [];
    Object.values(gameState.teams).forEach((team) => {
      team.roster.forEach((p) => {
        // 嚴格排除外國人選手（外國人絕不得代表日本隊）
        if (p.isForeign) return;
        if (p.injuryDays > 0) return;
        if (intl.selectedIds.includes(p.id)) return;

        const isOverAge = intl.info.u24Only && p.age > 24 && p.proYears > 3;
        if (isOverAge && intl.overAgeCount >= intl.info.maxOverAge) return;

        list.push({
          player: p,
          teamId: team.id,
          teamShort: team.shortName,
          isOverAge
        });
      });
    });
    return list.sort((a, b) => b.player.stars - a.player.stars);
  }

  function pickNationalTeamPlayer(gameState, playerId, pickerRole) {
    const intl = gameState.international;
    if (!intl || intl.status !== 'SELECTION') return { ok: false, error: '目前非國家隊選拔階段' };
    if (gameState.mode === '2P' && pickerRole && pickerRole !== intl.currentPicker) {
      return { ok: false, error: `目前輪到 ${intl.currentPicker} 監督選拔` };
    }
    if (intl.selectedIds.length >= intl.rosterSize) {
      return { ok: false, error: '國家隊名單已滿' };
    }

    const candidates = getEligibleJapanCandidates(gameState);
    const found = candidates.find((c) => c.player.id === playerId);
    if (!found) return { ok: false, error: '該選手不具備日本隊資格或已被選走' };

    intl.selectedIds.push(found.player.id);
    if (found.isOverAge) intl.overAgeCount++;
    intl.selectedMeta.push({
      playerId: found.player.id,
      teamId: found.teamId,
      teamShort: found.teamShort,
      name: found.player.name,
      mainPos: found.player.mainPos,
      stars: found.player.stars,
      age: found.player.age,
      proYears: found.player.proYears,
      pickedBy: intl.currentPicker,
      isOverAge: found.isOverAge
    });

    // 2P 模式：先選者選滿一半後，換另一位監督選剩下一半
    if (gameState.mode === '2P' && intl.selectedIds.length >= intl.firstPickerQuota) {
      intl.currentPicker = intl.secondPicker;
    }

    return { ok: true, remaining: intl.rosterSize - intl.selectedIds.length };
  }

  function autoFillNationalTeam(gameState) {
    const intl = gameState.international;
    if (!intl || intl.status !== 'SELECTION') return;
    while (intl.selectedIds.length < intl.rosterSize) {
      const cands = getEligibleJapanCandidates(gameState);
      if (cands.length === 0) break;
      pickNationalTeamPlayer(gameState, cands[0].player.id, intl.currentPicker);
    }
  }

  function simIntlMatch(teamA, teamB, tiebreaker) {
    const diff = (teamA.power - teamB.power) * 0.015;
    const probA = D().clamp(0.5 + diff, 0.22, 0.78);
    const aWins = Math.random() < probA;
    let rA = D().randInt(1, 7);
    let rB = D().randInt(1, 7);
    if (aWins && rA <= rB) rA = rB + D().randInt(1, 3);
    if (!aWins && rB <= rA) rB = rA + D().randInt(1, 3);
    return {
      a: teamA.code,
      b: teamB.code,
      aName: teamA.name,
      bName: teamB.name,
      rA,
      rB,
      extraTiebreak: !!tiebreaker && Math.abs(rA - rB) === 1 && Math.random() < 0.25,
      winner: aWins ? teamA : teamB,
      loser: aWins ? teamB : teamA
    };
  }

  function runRoundRobin(teams, tiebreaker) {
    const table = teams.map((t) => ({ team: t, w: 0, l: 0, rs: 0, ra: 0 }));
    const matches = [];
    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        const m = simIntlMatch(teams[i], teams[j], tiebreaker);
        matches.push(m);
        const rowA = table.find((x) => x.team.code === m.a);
        const rowB = table.find((x) => x.team.code === m.b);
        rowA.rs += m.rA; rowA.ra += m.rB;
        rowB.rs += m.rB; rowB.ra += m.rA;
        if (m.winner.code === m.a) { rowA.w++; rowB.l++; }
        else { rowB.w++; rowA.l++; }
      }
    }
    table.sort((a, b) => (b.w - a.w) || ((b.rs - b.ra) - (a.rs - a.ra)));
    return { table, matches };
  }

  function simulateInternationalTournament(gameState) {
    const intl = gameState.international;
    if (!intl) return null;
    if (intl.selectedIds.length < intl.rosterSize) {
      autoFillNationalTeam(gameState);
    }

    // 計算侍ジャパン實際選拔戰力
    const avgStars = intl.selectedMeta.reduce((s, m) => s + m.stars, 0) / Math.max(1, intl.selectedMeta.length);
    const jpn = intl.participants.find((c) => c.code === 'JPN');
    if (jpn) jpn.power = Math.round(D().clamp(68 + avgStars * 0.068, 76, 98));

    const teams = intl.participants.slice();
    const id = intl.info.id;
    let summary = { format: intl.info.format, groups: [], knockout: [], champion: null, runnerUp: null, taiwanFinish: '', japanFinish: '' };

    if (id === 'WBC') {
      // 20 隊分 4 組（每組 5 隊，確保日本與台灣分配在具戲劇張力的組別）
      const groups = [[], [], [], []];
      const tpe = teams.find((t) => t.code === 'TPE');
      const rest = teams.filter((t) => t.code !== 'JPN' && t.code !== 'TPE').sort(() => Math.random() - 0.5);
      groups[0].push(jpn);
      groups[0].push(tpe); // 經典亞洲強碰
      let gi = 0;
      rest.forEach((t) => {
        while (groups[gi].length >= 5) gi = (gi + 1) % 4;
        groups[gi].push(t);
        gi = (gi + 1) % 4;
      });

      const qfTeams = [];
      groups.forEach((g, idx) => {
        const rr = runRoundRobin(g, false);
        summary.groups.push({ name: `Pool ${String.fromCharCode(65 + idx)}`, table: rr.table, matches: rr.matches });
        qfTeams.push(rr.table[0].team, rr.table[1].team);
      });

      // 8 強單敗淘汰
      const qf = [
        simIntlMatch(qfTeams[0], qfTeams[3], false),
        simIntlMatch(qfTeams[2], qfTeams[1], false),
        simIntlMatch(qfTeams[4], qfTeams[7], false),
        simIntlMatch(qfTeams[6], qfTeams[5], false)
      ];
      const sf = [
        simIntlMatch(qf[0].winner, qf[2].winner, false),
        simIntlMatch(qf[1].winner, qf[3].winner, false)
      ];
      const finalMatch = simIntlMatch(sf[0].winner, sf[1].winner, false);
      summary.knockout = { qf, sf, final: finalMatch };
      summary.champion = finalMatch.winner;
      summary.runnerUp = finalMatch.loser;
    } else if (id === 'PREMIER12') {
      // 16 隊分 4 組（每組 4 隊）→ 各組第 1 晉級 4 強超級循環賽 → 銅牌戰 & 冠軍戰
      const groups = [[], [], [], []];
      const tpe = teams.find((t) => t.code === 'TPE');
      const rest = teams.filter((t) => t.code !== 'JPN' && t.code !== 'TPE').sort(() => Math.random() - 0.5);
      groups[0].push(jpn);
      groups[1].push(tpe);
      let gi = 0;
      rest.forEach((t) => {
        while (groups[gi].length >= 4) gi = (gi + 1) % 4;
        groups[gi].push(t);
        gi = (gi + 1) % 4;
      });

      const superTeams = [];
      groups.forEach((g, idx) => {
        const rr = runRoundRobin(g, false);
        summary.groups.push({ name: `Group ${String.fromCharCode(65 + idx)}`, table: rr.table, matches: rr.matches });
        superTeams.push(rr.table[0].team);
      });

      const superRound = runRoundRobin(superTeams, false);
      const bronze = simIntlMatch(superRound.table[2].team, superRound.table[3].team, false);
      const gold = simIntlMatch(superRound.table[0].team, superRound.table[1].team, false);
      summary.knockout = { superRound, bronze, final: gold };
      summary.champion = gold.winner;
      summary.runnerUp = gold.loser;
    } else {
      // APBC：4 隊單循環 → 季軍戰 & 冠軍戰（延長突破僵局制）
      const rr = runRoundRobin(teams, true);
      summary.groups.push({ name: 'APBC 予選リーグ', table: rr.table, matches: rr.matches });
      const bronze = simIntlMatch(rr.table[2].team, rr.table[3].team, true);
      const finalMatch = simIntlMatch(rr.table[0].team, rr.table[1].team, true);
      summary.knockout = { bronze, final: finalMatch };
      summary.champion = finalMatch.winner;
      summary.runnerUp = finalMatch.loser;
    }

    // 紀錄入選侍ジャパン的選手經驗成長與人氣提升
    intl.selectedMeta.forEach((m) => {
      const team = gameState.teams[m.teamId];
      const p = team && team.roster.find((x) => x.id === m.playerId);
      if (p) {
        p.potentialCeiling = D().clamp(p.potentialCeiling + (summary.champion.code === 'JPN' ? 14 : 6), 120, 950);
        p.growthHistory.push({
          year: gameState.year,
          age: p.age,
          stars: p.stars,
          note: `${intl.info.id} 日本代表選出`
        });
      }
      if (team && summary.champion.code === 'JPN') {
        team.fanPopularity = D().clamp(team.fanPopularity + 2, 10, 100);
      }
    });

    intl.status = 'DONE';
    intl.tournamentResult = summary;

    const recordItem = {
      year: gameState.year,
      tournament: intl.info.name,
      champion: summary.champion.name,
      runnerUp: summary.runnerUp.name,
      taiwanHeritageUsed: intl.info.taiwanHeritageEnabled
    };
    gameState.recordsRoom.internationalHistory.unshift(recordItem);
    pushLog(gameState, 'international', `【${intl.info.id}決着】優勝：${summary.champion.name} ／ 準優勝：${summary.runnerUp.name}`);
    return summary;
  }

  PawaSim.SimEngine = {
    getStandings,
    simulateGame,
    advanceOneDay,
    finishRegularSeasonAndStartPostseason,
    simulateFullPostseason,
    initInternationalTournament,
    getEligibleJapanCandidates,
    pickNationalTeamPlayer,
    autoFillNationalTeam,
    simulateInternationalTournament
  };
})(window);
