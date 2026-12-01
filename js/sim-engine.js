/* =========================================================
 * js/sim-engine.js
 * NPB 寫實投高打低模擬引擎（Bug 修復與容錯強化完整版）：
 * - 四維打擊獨立機率 (ミート/パワー/巧打/選球) + 全青特/金特/赤特實裝
 * - 左右投打相性 (右投/左投 vs 右打/左打/両打) 連動 対左投手・対左打者
 * - 均速為主 + 體力疲勞掉速 + 危機催出最速 + 打たれ強さ防崩盤 + スロースターター
 * - 監督思考設定聯動 (犠打・盗塁・継投タイミング・代打起用)
 * - 捕手守備/配球 (キャッチャーB) + 捕手肩力送球 vs 投手クイック對抗盜壘
 * - 傷兵風險 (ケガしにくさ) 與醫療設施恢復連動
 * - 春訓特訓（含潛力上限、教練傳授青特、球種強化與習得、弾道與全守位轉向）
 * - 14 項早送り停止條件判定
 * ========================================================= */
(function (global) {
  'use strict';

  const D = () => global.PawaData;

  function gradeBonus(g) {
    const map = { S: 6.5, A: 4.5, B: 2.5, C: 1.0, D: 0, E: -1.5, F: -3.2, G: -5.2 };
    return map[g] || 0;
  }

  function hasAbil(p, name) {
    return Array.isArray(p?.abilities) && p.abilities.includes(name);
  }

  function parseHandedness(batsThrows) {
    const s = batsThrows || '右投右打';
    const throwsLeft = s.startsWith('左投');
    const batsSwitch = s.includes('両打');
    const batsLeft = s.includes('左打');
    return { throwsLeft, batsLeft, batsSwitch };
  }

  function isDHGame(homeTeam) {
    return !!(homeTeam && homeTeam.league === 'PL');
  }

  function ensureTeamLineups(team) {
    if (!team) return;
    if (!Array.isArray(team.roster)) team.roster = [];
    const roster = team.roster;
    roster.forEach((p) => {
      if (D() && typeof D().migratePlayerSchema === 'function') {
        D().migratePlayerSchema(p);
      }
    });

    const healthyBatters = roster.filter((p) => !p.isPitcher && p.isFirstTeam && (p.injuryDays || 0) <= 0);
    const allBatters = healthyBatters.length >= 9 ? healthyBatters : roster.filter((p) => !p.isPitcher);

    const sortedBatters = [...allBatters].sort((a, b) => {
      const fixA = a.batterUsage === 'スタメン固定' ? 120 : (a.batterUsage === '代打の切り札' || a.batterUsage === '代走要員' ? -90 : 0);
      const fixB = b.batterUsage === 'スタメン固定' ? 120 : (b.batterUsage === '代打の切り札' || b.batterUsage === '代走要員' ? -90 : 0);
      return ((b.stars || 100) + fixB) - ((a.stars || 100) + fixA);
    });

    const buildLineup = (useDH) => {
      const needed = useDH ? 9 : 8;
      const picked = sortedBatters.slice(0, needed);
      if (picked.length === 0) return [];

      const byContactSpd = [...picked].sort((a, b) => {
        const sa = (a.batting?.contact || 50) + (a.batting?.eye || 50) + (a.batting?.speed || 50);
        const sb = (b.batting?.contact || 50) + (b.batting?.eye || 50) + (b.batting?.speed || 50);
        return sb - sa;
      });
      const byPower = [...picked].sort((a, b) => {
        const pa = (a.batting?.power || 50) * 1.45 + (a.batting?.contact || 50);
        const pb = (b.batting?.power || 50) * 1.45 + (b.batting?.contact || 50);
        return pb - pa;
      });

      const count = Math.min(needed, picked.length);
      const order = new Array(count).fill(null);
      const used = new Set();
      const place = (idx, list) => {
        if (idx < 0 || idx >= count) return;
        const cand = list.find((p) => !used.has(p.id));
        if (cand) {
          order[idx] = cand.id;
          used.add(cand.id);
        }
      };

      place(3, byPower);
      place(2, byPower);
      place(4, byPower);
      place(0, byContactSpd);
      place(1, byContactSpd);
      for (let i = 0; i < count; i++) {
        if (!order[i]) place(i, sortedBatters);
      }
      return order.filter(Boolean);
    };

    if (!Array.isArray(team.lineupDH) || team.lineupDH.length < 9) {
      team.lineupDH = buildLineup(true);
    }
    if (!Array.isArray(team.lineupNoDH) || team.lineupNoDH.length < 8) {
      team.lineupNoDH = buildLineup(false);
    }

    const firstPitchers = roster.filter((p) => p.isPitcher && p.isFirstTeam && (p.injuryDays || 0) <= 0);
    const poolP = firstPitchers.length >= 10 ? firstPitchers : roster.filter((p) => p.isPitcher);
    if (!Array.isArray(team.rotation) || team.rotation.length === 0) {
      const starters = poolP
        .filter((p) => p.roleSlot === 'SP' || p.roleSlot === 'SP_RP')
        .sort((a, b) => (b.stars || 100) - (a.stars || 100))
        .slice(0, 6)
        .map((p) => p.id);
      if (starters.length >= 5) {
        team.rotation = starters;
      } else {
        team.rotation = [...poolP]
          .sort((a, b) => (b.pitching?.stamina || 40) - (a.pitching?.stamina || 40))
          .slice(0, 6)
          .map((p) => p.id);
      }
    }
    if (typeof team.rotationIdx !== 'number' || Number.isNaN(team.rotationIdx)) {
      team.rotationIdx = 0;
    }
  }

  function getPlayerById(team, id) {
    if (!team || !Array.isArray(team.roster)) return null;
    return team.roster.find((p) => p.id === id) || null;
  }

  function pickStartingPitcher(team) {
    ensureTeamLineups(team);
    const rot = team.rotation || [];
    for (let step = 0; step < rot.length; step++) {
      const spId = rot[team.rotationIdx % rot.length];
      team.rotationIdx = (team.rotationIdx + 1) % rot.length;
      const sp = getPlayerById(team, spId);
      if (sp && (sp.injuryDays || 0) <= 0) return sp;
    }
    const fallback = (team.roster || []).find((p) => p.isPitcher);
    if (fallback) return fallback;
    return D().createPlayer({ name: '代役投手', teamId: team.id, isPitcher: true, mainPos: 'P' });
  }

  function calcPitcherLiveState(pitcher, stateCtx) {
    const pt = pitcher.pitching || { avgVelocity: 145, maxVelocity: 150, control: 55, stamina: 55, pitches: [] };
    const cond = (D().CONDITION_MULT && D().CONDITION_MULT[pitcher.condition || 3]) || 1.0;
    const avgV = pt.avgVelocity || pt.velocity || 145;
    const maxV = pt.maxVelocity || (avgV + 5);

    const stamBonus = hasAbil(pitcher, 'スタミナB') ? 1.12 : 1.0;
    const maxBudget = Math.max(22, Math.round((pt.stamina || 50) * 1.48 * stamBonus));
    const fatigueRatio = (stateCtx.gamePitches || 0) / maxBudget;

    let veloDrop = 0;
    if (fatigueRatio > 0.70) {
      veloDrop = Math.min(6.0, (fatigueRatio - 0.70) * 11.2);
    }
    const carryFatiguePenalty = (pitcher.fatigue || 0) > 45 ? ((pitcher.fatigue - 45) * 0.06) : 0;

    const isHighLeverage = !!(stateCtx.risp || (stateCtx.inning >= 9 && Math.abs(stateCtx.scoreDiff || 0) <= 2));
    const clutchBoost = isHighLeverage && fatigueRatio < 0.95
      ? (maxV - avgV) * (stateCtx.isReliever ? 0.68 : 0.48)
      : 0;

    const slowStartPen = (!stateCtx.isReliever && stateCtx.inning <= 2 && hasAbil(pitcher, 'スロースターター')) ? 4.5 : 0;
    const poiseResist = gradeBonus(pitcher.gradeTraits?.poise) + (hasAbil(pitcher, '打たれ強さ') ? 3.5 : 0);
    const tiltPenalty = ((stateCtx.runsAllowed || 0) >= 3) ? Math.max(0, ((stateCtx.runsAllowed || 0) - 2) * 2.4 - poiseResist * 0.6) : 0;

    const liveVelo = D().clamp(avgV - veloDrop - carryFatiguePenalty + clutchBoost - (slowStartPen * 0.35), 125, maxV);
    const repScore = D().calcPitchRepertoireScore(pt.pitches, hasAbil(pitcher, 'キレ○'), hasAbil(pitcher, '変幻自在'));

    const catcherLeadBonus = stateCtx.hasEliteCatcher ? 4.2 : 0;
    const pinchMod = stateCtx.risp ? (gradeBonus(pitcher.gradeTraits?.pinch) + (hasAbil(pitcher, '対ピンチ') ? 3.0 : 0)) : 0;
    const nobiMod = gradeBonus(pitcher.gradeTraits?.nobi) + (hasAbil(pitcher, 'ノビB') ? 3.2 : 0) + (hasAbil(pitcher, '怪物球威') ? 5.5 : 0);
    const crossMod = hasAbil(pitcher, 'クロスファイヤー') ? 2.5 : 0;
    const paceMod = hasAbil(pitcher, '緩急○') ? 2.8 : 0;
    const henkakuCtrl = hasAbil(pitcher, '変幻自在') ? 4.0 : 0;
    const nukedamaPen = hasAbil(pitcher, '抜け球') ? 3.8 : 0;

    const ctrlDrop = fatigueRatio > 0.78 ? (fatigueRatio - 0.78) * 32 : 0;
    const liveCtrl = D().clamp(
      ((pt.control || 55) - ctrlDrop - carryFatiguePenalty * 1.6 - slowStartPen - tiltPenalty + pinchMod * 0.65 + catcherLeadBonus + henkakuCtrl) * cond,
      15, 99
    );

    const veloStuff = 50 + (liveVelo - 145.5) * 2.1 + nobiMod * 0.85 + crossMod * 0.6;
    const liveStuff = D().clamp(
      (veloStuff * 0.52 + repScore * 0.48 + pinchMod * 0.7 + paceMod + catcherLeadBonus * 0.65 - slowStartPen - tiltPenalty - nukedamaPen) * cond - veloDrop * 1.55,
      20, 99
    );

    const pitchList = pt.pitches || [];
    const gbBonus = pitchList.reduce((acc, ptItem) => {
      const cat = (D().PITCH_CATALOG || []).find((c) => c.name === ptItem.name);
      return acc + (cat ? (cat.gbBonus || 0) : 0);
    }, 0) / Math.max(1, pitchList.length);

    return { liveVelo, liveCtrl, liveStuff, fatigueRatio, isHighLeverage, gbBonus };
  }

  function shouldPullPitcher(pitcher, gameCtx, isStarter, teamThinking) {
    const pt = pitcher.pitching || { usage: '調子次第', stamina: 50 };
    const usage = pt.usage || (isStarter ? '調子次第' : '接戦時');
    const hook = teamThinking?.pitcherHook || '標準';
    const hookShift = hook === '早め' ? -0.09 : hook === '引っ張る' ? 0.08 : 0;
    const hookPitchShift = hook === '早め' ? -10 : hook === '引っ張る' ? 10 : 0;

    const stamBonus = hasAbil(pitcher, 'スタミナB') ? 1.12 : 1.0;
    const maxBudget = Math.max(22, Math.round((pt.stamina || 50) * 1.48 * stamBonus));
    const ratio = (gameCtx.gamePitches || 0) / maxBudget;

    if (isStarter) {
      if (gameCtx.inning >= 9 && (gameCtx.runsAllowed || 0) <= 1 && usage === '完投' && ratio < 1.16) return false;
      if (usage === '完投') return ratio >= (1.12 + hookShift) || (gameCtx.runsAllowed || 0) >= 5;
      if (usage === 'スタミナ限界') return ratio >= (0.96 + hookShift) || (gameCtx.runsAllowed || 0) >= 5 || (gameCtx.gamePitches || 0) >= (118 + hookPitchShift);
      if (usage === '球数制限') return (gameCtx.gamePitches || 0) >= (88 + hookPitchShift) || ratio >= (0.85 + hookShift) || (gameCtx.runsAllowed || 0) >= 4;
      const condShift = ((pitcher.condition || 3) - 3) * 0.06;
      return ratio >= (0.86 + condShift + hookShift) || (gameCtx.gamePitches || 0) >= (105 + hookPitchShift) || (gameCtx.runsAllowed || 0) >= 4;
    }
    return (gameCtx.inningPitches || 0) >= (26 + Math.round(hookPitchShift * 0.4)) || (gameCtx.outsRecorded || 0) >= 3 || (gameCtx.runsAllowed || 0) >= 3;
  }

  function pickReliever(team, usedIds, inning, scoreDiff) {
    const bullpen = (team.roster || []).filter((p) =>
      p.isPitcher && p.isFirstTeam && p.roleSlot !== 'SP' && !usedIds.has(p.id) && (p.fatigue || 0) < 82 && (p.injuryDays || 0) <= 0
    );
    const pool = bullpen.length > 0
      ? bullpen
      : (team.roster || []).filter((p) => p.isPitcher && !usedIds.has(p.id) && (p.injuryDays || 0) <= 0);
    if (pool.length === 0) return null;

    if (inning >= 9 && scoreDiff >= 1 && scoreDiff <= 3) {
      const cl = pool.find((p) => p.pitching?.usage === '守護神' || p.roleSlot === 'CL');
      if (cl) return cl;
    }
    if (inning >= 7 && scoreDiff >= 0 && scoreDiff <= 3) {
      const setup = pool.find((p) => p.pitching?.usage === '中継ぎエース') ||
                    pool.find((p) => p.pitching?.usage === '接戦時') ||
                    pool.find((p) => p.pitching?.usage === 'リード時');
      if (setup) return setup;
    }
    if (scoreDiff >= 4) {
      const leadP = pool.find((p) => p.pitching?.usage === 'リード時');
      if (leadP) return leadP;
    }
    if (scoreDiff < 0) {
      const mop = pool.find((p) => p.pitching?.usage === 'ビハインドでも');
      if (mop) return mop;
    }
    return [...pool].sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0))[0];
  }

  function pickPinchHitter(team, usedBatterIds, pitcherThrowsLeft) {
    const bench = (team.roster || []).filter((p) =>
      !p.isPitcher && p.isFirstTeam && !usedBatterIds.has(p.id) && (p.injuryDays || 0) <= 0
    );
    if (bench.length === 0) return null;
    return [...bench].sort((a, b) => {
      const scoreOf = (x) => {
        let s = (x.batting?.contact || 50) + (x.batting?.power || 50) * 1.15;
        if (x.batterUsage === '代打の切り札') s += 35;
        if (hasAbil(x, '代打○')) s += 25;
        if (pitcherThrowsLeft && x.batterUsage === '対左先発') s += 18;
        return s;
      };
      return scoreOf(b) - scoreOf(a);
    })[0];
  }

  function simPlateAppearance(batter, pitcher, ctx) {
    const condB = (D().CONDITION_MULT && D().CONDITION_MULT[batter.condition || 3]) || 1.0;
    const b = batter.batting || {
      trajectory: 2, contact: 50, power: 50, takuda: 50, eye: 50, speed: 50, arm: 50, fielding: 50, catching: 50
    };
    const liveP = calcPitcherLiveState(pitcher, ctx);

    const pHand = parseHandedness(pitcher.batsThrows);
    const bHand = parseHandedness(batter.batsThrows);
    const effectiveBatLeft = bHand.batsSwitch ? !pHand.throwsLeft : bHand.batsLeft;
    const sameHanded = pHand.throwsLeft === effectiveBatLeft;

    let vsHandBatterMod = sameHanded ? -2.2 : 1.8;
    if (pHand.throwsLeft) vsHandBatterMod += gradeBonus(batter.gradeTraits?.vsLeft);

    let vsHandPitcherMod = 0;
    if (effectiveBatLeft) {
      vsHandPitcherMod += gradeBonus(pitcher.gradeTraits?.vsLeft) + (hasAbil(pitcher, '対左打者') ? 3.2 : 0);
    }

    const chanceMod = ctx.risp
      ? (gradeBonus(batter.gradeTraits?.chance) + (hasAbil(batter, 'チャンス') ? 3.5 : 0) - (hasAbil(batter, 'チャンスF') ? 4.5 : 0))
      : 0;
    const phMod = ctx.isPinchHit && hasAbil(batter, '代打○') ? 5.5 : 0;
    const moodMod = ctx.hasMoodMaker ? 1.8 : 0;
    const firstPitchMod = hasAbil(batter, '初球○') ? 2.0 : 0;
    const inCourseMod = (liveP.liveVelo >= 149 && hasAbil(batter, 'インコースヒッター')) ? 3.0 : 0;

    const bCon    = ((b.contact || 50) + chanceMod * 0.8 + vsHandBatterMod * 0.7 + phMod + moodMod + firstPitchMod + inCourseMod) * condB;
    const bPow    = ((b.power || 50) + chanceMod * 0.65 + vsHandBatterMod * 0.5 + phMod * 0.9 + moodMod) * condB;
    const bTakuda = (((b.takuda !== undefined ? b.takuda : b.contact) || 50) + chanceMod * 0.4 + vsHandBatterMod * 0.5 + (hasAbil(batter, '流し打ち') ? 3.5 : 0)) * condB;
    const bEye    = (((b.eye !== undefined ? b.eye : 50) || 50) + moodMod * 0.5) * condB;
    const bSpd    = (b.speed || 50) * condB;

    const effPitchStuff = D().clamp(liveP.liveStuff + vsHandPitcherMod * 0.75, 20, 99);
    const pfHR  = ctx.parkFactor?.hr  ?? 1.0;
    const pfHit = ctx.parkFactor?.hit ?? 1.0;

    const pitchesThrown = D().clamp(Math.round(3.6 + (bEye - 50) * 0.025 + (bTakuda - 50) * 0.015 + D().randFloat(-1.6, 2.2)), 1, 9);

    const hbpProb = D().clamp(0.008 + (55 - liveP.liveCtrl) * 0.00018, 0.003, 0.018);
    if (Math.random() < hbpProb) {
      return { type: 'HBP', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
    }

    const bbAbility = hasAbil(batter, '選球眼') ? 0.020 : 0;
    const pWalkRed  = hasAbil(pitcher, '四球') ? 0.024 : 0;
    const bbProb = D().clamp(0.074 + (bEye - 53) * 0.0016 + (56 - liveP.liveCtrl) * 0.0014 + bbAbility + pWalkRed, 0.020, 0.195);
    if (Math.random() < bbProb) {
      return { type: 'BB', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
    }

    const bSoRed  = hasAbil(batter, '三振') ? 0.036 : 0;
    const pKBonus = (hasAbil(pitcher, '奪三振') ? 0.028 : 0) + (hasAbil(pitcher, 'ドクターK') ? 0.042 : 0);
    const soCondProb = D().clamp(0.220 + (effPitchStuff - bTakuda) * 0.0029 + bSoRed + pKBonus, 0.052, 0.45);
    if (Math.random() < soCondProb) {
      return { type: 'SO', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
    }

    const traj = b.trajectory || 2;
    let hrAbility = 0;
    if (hasAbil(batter, 'アーチスト')) hrAbility += 0.019;
    if (hasAbil(batter, 'パワーヒッター')) hrAbility += 0.012;
    if (hasAbil(batter, 'プルヒッター')) hrAbility += 0.006;
    if (hasAbil(batter, '広角打法')) hrAbility += 0.006;
    if (ctx.alreadyHomeredToday && hasAbil(batter, 'マルチ弾')) hrAbility += 0.015;

    let pHrMod = 0;
    if (hasAbil(pitcher, '一発')) pHrMod += 0.009;
    if (hasAbil(pitcher, '抜け球')) pHrMod += 0.005;
    if (hasAbil(pitcher, '怪物球威')) pHrMod -= 0.008;
    if (hasAbil(pitcher, 'ナチュラルシュート')) pHrMod -= 0.004;

    const rawHrProb = (0.0235 + (bPow - 54) * 0.00142 + (traj - 2) * 0.0062 - (effPitchStuff - 55) * 0.00052 + hrAbility + pHrMod) * pfHR;
    const hrProb = D().clamp(rawHrProb, 0.0015, 0.118);
    if (Math.random() < hrProb) {
      return { type: 'HR', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
    }

    let hitAbility = 0;
    if (hasAbil(batter, '安打製造機')) hitAbility += 0.036;
    if (hasAbil(batter, 'アベレージヒッター')) hitAbility += 0.024;
    if (hasAbil(batter, '流し打ち')) hitAbility += 0.012;
    if (hasAbil(batter, 'ラインドライブ')) hitAbility += 0.014;

    const defShift = ((ctx.teamDefense || 58) - 58) * 0.0012 + (ctx.eliteFieldersCount || 0) * 0.0045;
    const babip = D().clamp((0.294 + (bCon - 53) * 0.00265 - (effPitchStuff - 55) * 0.00145 - defShift + hitAbility) * pfHit, 0.14, 0.415);
    if (Math.random() < babip) {
      const ldBonus = hasAbil(batter, 'ラインドライブ') ? 0.045 : 0;
      const xbhProb = D().clamp(0.18 + (bPow - 52) * 0.0031 + (bSpd - 55) * 0.0018 + ldBonus, 0.06, 0.46);
      if (Math.random() < xbhProb) {
        const baserunMod = gradeBonus(batter.gradeTraits?.baserun) * 0.006 + (hasAbil(batter, '走塁B') ? 0.022 : 0);
        const tripleProb = D().clamp(0.055 + (bSpd - 60) * 0.0044 + baserunMod, 0.01, 0.25);
        return { type: Math.random() < tripleProb ? '3B' : '2B', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
      }
      return { type: '1B', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
    }

    const errProb = D().clamp(0.0165 - ((ctx.teamDefense || 58) - 58) * 0.00032 + (ctx.errorProneCount || 0) * 0.0025, 0.005, 0.034);
    if (Math.random() < errProb) {
      return { type: 'ERR', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
    }

    return { type: 'OUT', pitches: pitchesThrown, liveVelo: liveP.liveVelo, gbBonus: liveP.gbBonus };
  }

  function simulateGame(state, homeTeam, awayTeam, options = {}) {
    if (!homeTeam || !awayTeam) return null;
    ensureTeamLineups(homeTeam);
    ensureTeamLineups(awayTeam);

    const useDH = options.useDH !== undefined ? options.useDH : isDHGame(homeTeam);
    const maxInnings = options.maxInnings || 12;
    const parkFactor = homeTeam.pf || { hr: 1.0, hit: 1.0 };

    const getTeamThinking = (team) => {
      if (state && team.id === state.userTeamId && state.teamSettings) return state.teamSettings;
      return { buntFreq: '標準', stealFreq: '標準', pitcherHook: '標準', pinchHit: '標準' };
    };

    const initSide = (team) => {
      const sp = pickStartingPitcher(team);
      const baseOrder = (useDH ? team.lineupDH : team.lineupNoDH)
        .map((id) => getPlayerById(team, id))
        .filter(Boolean);
      const lineup = baseOrder.length > 0
        ? (useDH ? baseOrder.slice(0, 9) : [...baseOrder.slice(0, 8), sp])
        : [sp];

      const avgDef = lineup.reduce((s, p) => s + (p.batting?.fielding || 55), 0) / Math.max(1, lineup.length);
      const catcher = lineup.find((p) => p.mainPos === 'C') || lineup[0];
      const hasEliteCatcher = !!(catcher && hasAbil(catcher, 'キャッチャーB'));
      const eliteFieldersCount = lineup.filter((p) => hasAbil(p, '守備職人')).length;
      const hasLaserBeam = lineup.some((p) => hasAbil(p, 'レーザービーム'));
      const hasMoodMaker = lineup.some((p) => hasAbil(p, 'ムード○'));
      const errorProneCount = lineup.filter((p) => hasAbil(p, 'エラー')).length;

      lineup.forEach((b) => {
        if (b && !b.isPitcher && b.seasonStats) b.seasonStats.g += 1;
      });

      if (sp && sp.seasonStats) {
        sp.seasonStats.pg += 1;
        sp.seasonStats.gs += 1;
        sp.daysRest = 0;
      }

      const firstEntry = { p: sp, ipOuts: 0, er: 0, ha: 0, bba: 0, k: 0, hra: 0, pitches: 0, enteredLead: 0, isStarter: true };
      return {
        team,
        thinking: getTeamThinking(team),
        lineup,
        usedBatterIds: new Set(lineup.map((p) => p && p.id).filter(Boolean)),
        homeredIds: new Set(),
        batterIdx: 0,
        activePitcher: sp,
        isStarter: true,
        usedPitcherIds: new Set(sp && sp.id ? [sp.id] : []),
        pitcherLog: [firstEntry],
        curLog: firstEntry,
        avgDef,
        catcher,
        hasEliteCatcher,
        eliteFieldersCount,
        hasLaserBeam,
        hasMoodMaker,
        errorProneCount,
        score: 0,
        hits: 0,
        errors: 0,
        innings: []
      };
    };

    const away = initSide(awayTeam);
    const home = initSide(homeTeam);
    let maxVeloSeen = 0;
    const playLog = [];

    function recordOuts(def, addOuts) {
      const actual = Math.max(0, Math.min(addOuts, 3 - currentOuts));
      currentOuts += actual;
      if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.ipOuts += actual;
      if (def.curLog) def.curLog.ipOuts += actual;
      pitcherOutsHere += actual;
      return actual;
    }

    let currentOuts = 0;
    let pitcherOutsHere = 0;

    function playHalfInning(off, def, inning, isBottom) {
      currentOuts = 0;
      pitcherOutsHere = 0;
      let bases = [null, null, null];
      let inningRuns = 0;
      let inningPitches = 0;

      const advanceRunners = (steps, batter, isEarned) => {
        let scored = 0;
        for (let b = 2; b >= 0; b--) {
          if (bases[b]) {
            let extra = 0;
            if (steps === 1 && b === 1 && !def.hasLaserBeam && (((bases[b].batting?.speed || 50) >= 76) || hasAbil(bases[b], '走塁B')) && Math.random() < 0.35) {
              extra = 1;
            }
            const nb = b + steps + extra;
            if (nb >= 3) {
              scored++;
              if (bases[b].seasonStats) bases[b].seasonStats.r += 1;
              bases[b] = null;
            } else {
              bases[nb] = bases[b];
              bases[b] = null;
            }
          }
        }
        if (steps >= 4) {
          scored++;
          if (batter?.seasonStats) batter.seasonStats.r += 1;
        } else {
          bases[steps - 1] = batter;
        }
        if (scored > 0) {
          off.score += scored;
          inningRuns += scored;
          if (isEarned) {
            if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.er += scored;
            if (def.curLog) def.curLog.er += scored;
          }
        }
        return scored;
      };

      const walkAdvance = (batter) => {
        let scored = 0;
        if (bases[0] && bases[1] && bases[2]) {
          if (bases[2].seasonStats) bases[2].seasonStats.r += 1;
          scored = 1;
        }
        if (bases[0] && bases[1]) bases[2] = bases[1];
        if (bases[0]) bases[1] = bases[0];
        bases[0] = batter;
        if (scored > 0) {
          off.score += 1;
          inningRuns += 1;
          if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.er += 1;
          if (def.curLog) def.curLog.er += 1;
          if (batter?.seasonStats) batter.seasonStats.rbi += 1;
        }
      };

      const scoreDiffDef = def.score - off.score;
      if (inning > 1 && def.activePitcher && shouldPullPitcher(def.activePitcher, {
        inning,
        gamePitches: def.curLog?.pitches || 0,
        runsAllowed: def.curLog?.er || 0,
        inningPitches: 0,
        outsRecorded: def.curLog?.ipOuts || 0
      }, def.isStarter, def.thinking)) {
        const nextP = pickReliever(def.team, def.usedPitcherIds, inning, scoreDiffDef);
        if (nextP) {
          def.activePitcher = nextP;
          def.isStarter = false;
          def.usedPitcherIds.add(nextP.id);
          if (nextP.seasonStats) nextP.seasonStats.pg += 1;
          nextP.daysRest = 0;
          const entry = { p: nextP, ipOuts: 0, er: 0, ha: 0, bba: 0, k: 0, hra: 0, pitches: 0, enteredLead: scoreDiffDef, isStarter: false };
          def.pitcherLog.push(entry);
          def.curLog = entry;
          if (!useDH && def.lineup.length === 9) def.lineup[8] = nextP;
        }
      }

      let safetySteps = 0;
      while (currentOuts < 3 && safetySteps < 60) {
        safetySteps++;
        if (isBottom && inning >= 9 && off.score > def.score) break;

        // 盜壘判定
        if (bases[0] && !bases[1] && currentOuts < 3) {
          const runner = bases[0];
          const rSpd = runner.batting?.speed || 50;
          const sfMult = off.thinking.stealFreq === '積極' ? 1.45 : off.thinking.stealFreq === '消極' ? 0.55 : 1.0;
          const stealAttemptProb = rSpd >= 65
            ? ((rSpd - 61) * 0.0042 + (hasAbil(runner, '盗塁B') ? 0.025 : 0)) * sfMult
            : 0;
          if (stealAttemptProb > 0 && Math.random() < stealAttemptProb) {
            const catcherArm = def.catcher?.batting?.arm || 60;
            const catcherThrow = gradeBonus(def.catcher?.gradeTraits?.throw);
            const pQuick = gradeBonus(def.activePitcher?.gradeTraits?.quick);
            const rSteal = gradeBonus(runner.gradeTraits?.steal) + (hasAbil(runner, '盗塁B') ? 3.0 : 0);

            const stealSuccess = D().clamp(
              0.68 + (rSpd - 68) * 0.0065 + rSteal * 0.015 - (catcherArm - 65) * 0.0045 - catcherThrow * 0.012 - pQuick * 0.012,
              0.38, 0.90
            );
            if (Math.random() < stealSuccess) {
              if (runner.seasonStats) runner.seasonStats.sb += 1;
              bases[1] = runner;
              bases[0] = null;
            } else {
              if (runner.seasonStats) runner.seasonStats.cs += 1;
              bases[0] = null;
              recordOuts(def, 1);
              if (currentOuts >= 3) break;
            }
          }
        }

        const slotIdx = off.batterIdx % Math.max(1, off.lineup.length);
        let batter = off.lineup[slotIdx] || off.activePitcher;
        let isPinchHit = false;

        // 代打判定
        const phChance = off.thinking.pinchHit === '積極' ? 0.85 : off.thinking.pinchHit === '消極' ? 0.35 : 0.62;
        const needPH = (!useDH && batter?.isPitcher && inning >= 6 && (bases[0] || bases[1] || bases[2] || Math.abs(off.score - def.score) <= 2)) ||
                       (!batter?.isPitcher && inning >= 8 && Math.abs(off.score - def.score) <= 2 && (bases[1] || bases[2]) && (batter?.batting?.contact || 50) < 52 && Math.random() < phChance * 0.5);
        if (needPH && Math.random() < phChance) {
          const ph = pickPinchHitter(off.team, off.usedBatterIds, parseHandedness(def.activePitcher?.batsThrows).throwsLeft);
          if (ph) {
            batter = ph;
            isPinchHit = true;
            off.usedBatterIds.add(ph.id);
            if (ph.seasonStats) ph.seasonStats.g += 1;
            if (off.lineup[slotIdx] && !off.lineup[slotIdx].isPitcher) off.lineup[slotIdx] = ph;
            playLog.push(`${inning}回${isBottom ? '裏' : '表'} ${off.team.shortName} 代打・${ph.name}`);
          }
        }

        off.batterIdx++;

        // 犠打觸擊判定
        const bfMult = off.thinking.buntFreq === '積極' ? 1.55 : off.thinking.buntFreq === '消極' ? 0.45 : 1.0;
        const buntSituation = currentOuts < 2 && (bases[0] || bases[1]) && !bases[2] && Math.abs(off.score - def.score) <= 2 && (batter?.isPitcher || (batter?.batting?.power || 50) < 58);
        const buntProb = buntSituation ? (batter?.isPitcher ? 0.42 : (hasAbil(batter, 'バント○') ? 0.24 : 0.10)) * bfMult : 0;

        if (buntProb > 0 && Math.random() < buntProb) {
          if (batter?.seasonStats) batter.seasonStats.pa += 1;
          if (def.curLog) def.curLog.pitches += 2;
          if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.pitchCount += 2;
          inningPitches += 2;

          const buntSuccess = D().clamp(0.76 + (hasAbil(batter, 'バント○') ? 0.14 : 0) + (batter?.isPitcher ? -0.06 : 0), 0.55, 0.94);
          if (Math.random() < buntSuccess) {
            if (batter?.seasonStats) batter.seasonStats.sh += 1;
            if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
            if (bases[0]) { bases[1] = bases[0]; bases[0] = null; }
          } else if (batter?.seasonStats) {
            batter.seasonStats.ab += 1;
          }
          recordOuts(def, 1);
          continue;
        }

        // 打席對決
        const res = simPlateAppearance(batter, def.activePitcher, {
          inning,
          scoreDiff: def.score - off.score,
          risp: !!(bases[1] || bases[2]),
          gamePitches: def.curLog?.pitches || 0,
          runsAllowed: def.curLog?.er || 0,
          isReliever: !def.isStarter,
          isPinchHit,
          alreadyHomeredToday: off.homeredIds.has(batter?.id),
          hasEliteCatcher: def.hasEliteCatcher,
          eliteFieldersCount: def.eliteFieldersCount,
          errorProneCount: def.errorProneCount,
          hasMoodMaker: off.hasMoodMaker,
          parkFactor,
          teamDefense: def.avgDef
        });

        if ((res.liveVelo || 0) > maxVeloSeen) maxVeloSeen = res.liveVelo || 0;
        if (def.curLog) def.curLog.pitches += (res.pitches || 3);
        if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.pitchCount += (res.pitches || 3);
        inningPitches += (res.pitches || 3);

        if (batter?.seasonStats) batter.seasonStats.pa += 1;

        if (res.type === 'BB' || res.type === 'HBP') {
          if (res.type === 'BB') {
            if (batter?.seasonStats) batter.seasonStats.bb += 1;
            if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.bba += 1;
            if (def.curLog) def.curLog.bba += 1;
          } else {
            if (batter?.seasonStats) batter.seasonStats.hbp += 1;
            if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.hb += 1;
          }
          walkAdvance(batter);
        } else {
          if (batter?.seasonStats) batter.seasonStats.ab += 1;
          if (res.type === 'SO') {
            if (batter?.seasonStats) batter.seasonStats.so += 1;
            if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.k += 1;
            if (def.curLog) def.curLog.k += 1;
            recordOuts(def, 1);
          } else if (res.type === 'HR') {
            if (batter?.seasonStats) { batter.seasonStats.h += 1; batter.seasonStats.hr += 1; }
            if (batter?.id) off.homeredIds.add(batter.id);
            off.hits += 1;
            if (def.activePitcher?.seasonStats) { def.activePitcher.seasonStats.ha += 1; def.activePitcher.seasonStats.hra += 1; }
            if (def.curLog) { def.curLog.ha += 1; def.curLog.hra += 1; }
            const rbi = advanceRunners(4, batter, true);
            if (batter?.seasonStats) batter.seasonStats.rbi += rbi;
            playLog.push(`${inning}回${isBottom ? '裏' : '表'} ${off.team.shortName}・${batter?.name || ''} 本塁打！(${rbi}打点)`);
          } else if (res.type === '1B' || res.type === '2B' || res.type === '3B') {
            if (batter?.seasonStats) {
              batter.seasonStats.h += 1;
              if (res.type === '2B') batter.seasonStats.doubles += 1;
              if (res.type === '3B') batter.seasonStats.triples += 1;
            }
            off.hits += 1;
            if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.ha += 1;
            if (def.curLog) def.curLog.ha += 1;
            const steps = res.type === '3B' ? 3 : res.type === '2B' ? 2 : 1;
            const rbi = advanceRunners(steps, batter, true);
            if (batter?.seasonStats) batter.seasonStats.rbi += rbi;
          } else if (res.type === 'ERR') {
            def.errors += 1;
            const fielder = def.lineup[D().randInt(0, Math.max(0, def.lineup.length - 1))];
            if (fielder?.seasonStats) fielder.seasonStats.errors += 1;
            advanceRunners(1, batter, false);
          } else {
            const gdpProb = D().clamp(0.11 + (res.gbBonus || 0) * 0.5 + (hasAbil(batter, '併殺') ? 0.07 : 0) - ((batter?.batting?.speed || 55) - 55) * 0.0018, 0.04, 0.25);
            if (currentOuts < 2 && bases[0] && Math.random() < gdpProb) {
              bases[0] = null;
              if (batter?.seasonStats) batter.seasonStats.gdp += 1;
              recordOuts(def, 2);
            } else {
              const sfProb = def.hasLaserBeam ? 0.14 : 0.23;
              if (currentOuts < 2 && bases[2] && Math.random() < sfProb) {
                if (bases[2].seasonStats) bases[2].seasonStats.r += 1;
                bases[2] = null;
                off.score += 1;
                inningRuns += 1;
                if (def.activePitcher?.seasonStats) def.activePitcher.seasonStats.er += 1;
                if (def.curLog) def.curLog.er += 1;
                if (batter?.seasonStats) {
                  batter.seasonStats.rbi += 1;
                  batter.seasonStats.sf += 1;
                  batter.seasonStats.ab = Math.max(0, batter.seasonStats.ab - 1);
                }
              }
              recordOuts(def, 1);
            }
          }
        }

        // 局中換投
        if (currentOuts < 3 && def.activePitcher && shouldPullPitcher(def.activePitcher, {
          inning,
          gamePitches: def.curLog?.pitches || 0,
          runsAllowed: def.curLog?.er || 0,
          inningPitches,
          outsRecorded: pitcherOutsHere
        }, def.isStarter, def.thinking)) {
          const nextP = pickReliever(def.team, def.usedPitcherIds, inning, def.score - off.score);
          if (nextP) {
            def.activePitcher = nextP;
            def.isStarter = false;
            def.usedPitcherIds.add(nextP.id);
            if (nextP.seasonStats) nextP.seasonStats.pg += 1;
            nextP.daysRest = 0;
            const entry = { p: nextP, ipOuts: 0, er: 0, ha: 0, bba: 0, k: 0, hra: 0, pitches: 0, enteredLead: def.score - off.score, isStarter: false };
            def.pitcherLog.push(entry);
            def.curLog = entry;
            if (!useDH && def.lineup.length === 9) def.lineup[8] = nextP;
            inningPitches = 0;
            pitcherOutsHere = 0;
          }
        }
      }

      off.innings.push(inningRuns);
    }

    for (let inn = 1; inn <= maxInnings; inn++) {
      playHalfInning(away, home, inn, false);
      if (inn >= 9 && home.score > away.score) {
        home.innings.push('X');
        break;
      }
      playHalfInning(home, away, inn, true);
      if (inn >= 9 && home.score !== away.score) break;
    }

    const finalizeSidePitchers = (side, won, oppScore) => {
      const logs = (side.pitcherLog || []).filter((lg) => lg && lg.p && lg.p.seasonStats);
      if (logs.length === 0) return;

      if (logs.length === 1 && logs[0].ipOuts >= 27) {
        logs[0].p.seasonStats.cg += 1;
        if (oppScore === 0) logs[0].p.seasonStats.sho += 1;
      }
      if (logs[0].ipOuts >= 18 && logs[0].er <= 3) {
        logs[0].p.seasonStats.qs += 1;
      }

      const medLvl = side.team.finance?.facilityLevel?.medical || 2;
      logs.forEach((lg) => {
        const addFatigue = lg.isStarter ? Math.round(lg.pitches * 0.56) : Math.round(13 + lg.pitches * 0.62);
        lg.p.fatigue = D().clamp((lg.p.fatigue || 0) + addFatigue, 0, 100);
        if (lg.p.fatigue >= 92 && !options.exhibition) {
          const injResist = gradeBonus(lg.p.gradeTraits?.injury) + (medLvl - 2) * 1.5;
          const injProb = D().clamp(0.014 - injResist * 0.002, 0.001, 0.035);
          if (Math.random() < injProb) {
            lg.p.injuryDays = D().randInt(7, 21);
          }
        }
      });

      if (won) {
        const spLog = logs[0];
        if (spLog.ipOuts >= 15) {
          spLog.p.seasonStats.w += 1;
        } else {
          const bestRp = logs.slice(1).sort((a, b) => b.ipOuts - a.ipOuts)[0] || spLog;
          bestRp.p.seasonStats.w += 1;
        }
        const lastLog = logs[logs.length - 1];
        const margin = side.score - oppScore;
        if (logs.length > 1 && lastLog.enteredLead >= 1 && lastLog.enteredLead <= 3 && margin >= 1) {
          lastLog.p.seasonStats.sv += 1;
        }
        for (let i = 1; i < logs.length - 1; i++) {
          if (logs[i].enteredLead >= 1 && logs[i].enteredLead <= 3 && logs[i].er === 0) {
            logs[i].p.seasonStats.hld += 1;
          }
        }
      } else if (side.score < oppScore) {
        const worst = [...logs].sort((a, b) => b.er - a.er)[0] || logs[0];
        worst.p.seasonStats.l += 1;
      }
    };

    const isDraw = home.score === away.score;
    const homeWon = home.score > away.score;
    const awayWon = away.score > home.score;

    if (!options.exhibition && homeTeam.record && awayTeam.record) {
      if (isDraw) {
        homeTeam.record.d += 1;
        awayTeam.record.d += 1;
      } else if (homeWon) {
        homeTeam.record.w += 1;
        awayTeam.record.l += 1;
      } else {
        awayTeam.record.w += 1;
        homeTeam.record.l += 1;
      }
    }

    finalizeSidePitchers(home, homeWon, away.score);
    finalizeSidePitchers(away, awayWon, home.score);

    return {
      homeId: homeTeam.id,
      awayId: awayTeam.id,
      homeShort: homeTeam.shortName,
      awayShort: awayTeam.shortName,
      stadium: homeTeam.stadium,
      homeScore: home.score,
      awayScore: away.score,
      homeHits: home.hits,
      awayHits: away.hits,
      homeInnings: home.innings,
      awayInnings: away.innings,
      winnerId: isDraw ? null : (homeWon ? homeTeam.id : awayTeam.id),
      useDH,
      maxVeloSeen: Math.round(maxVeloSeen),
      highlights: playLog.slice(0, 5)
    };
  }

  function dailyRecovery(state) {
    if (!state || !state.teams) return;
    Object.values(state.teams).forEach((team) => {
      const medLvl = team.finance?.facilityLevel?.medical || 2;
      const medBonus = (medLvl - 2) * 2.2;

      (team.roster || []).forEach((p) => {
        p.daysRest = (p.daysRest || 0) + 1;
        if ((p.injuryDays || 0) > 0) {
          p.injuryDays = Math.max(0, p.injuryDays - (medLvl >= 4 && Math.random() < 0.3 ? 2 : 1));
        }

        const recovBonus = gradeBonus(p.gradeTraits?.recovery) * 0.9 + medBonus;
        const heal = p.isPitcher ? Math.round(13 + recovBonus) : Math.round(18 + recovBonus);
        p.fatigue = D().clamp((p.fatigue || 0) - Math.max(6, heal), 0, 100);

        if (Math.random() < 0.14) {
          const delta = Math.random() < 0.5 ? 1 : -1;
          p.condition = D().clamp((p.condition || 3) + delta, 1, 5);
        }
      });
    });
  }

  function applyPractice(player, menuId, coachMult = 1.0) {
    if (!player) return player;
    if (D() && typeof D().migratePlayerSchema === 'function') {
      D().migratePlayerSchema(player);
    }
    const id = menuId || player.practiceMenu || 'auto';
    const menuObj = (D().TRAINING_MENUS || []).find((m) => m.id === id);
    const target = menuObj ? menuObj.target : id;

    const gtMap = D().GROWTH_TYPES || {};
    const gt = gtMap[player.growthType || '普通'] || { peakAge: 29, earlyRate: 1.05 };
    const ageMult = player.age < gt.peakAge - 2 ? gt.earlyRate : player.age > gt.peakAge + 2 ? 0.55 : 0.95;
    const pts = Math.max(1, Math.round(D().randInt(1, 3) * coachMult * ageMult));
    const pots = player.potentials || {};

    const raiseCapped = (cur, pot, add) => {
      const cap = Math.max(cur, pot || 98);
      return D().clamp(cur + add, 15, Math.min(99, cap));
    };

    if (target === 'auto') {
      if (player.isPitcher) {
        return applyPractice(player, D().pick(['control', 'stamina', 'pitchUp', 'avgVelocity']), coachMult);
      }
      return applyPractice(player, D().pick(['contact', 'power', 'takuda', 'eye', 'speed', 'fielding']), coachMult);
    }

    if (target.startsWith('learn:')) {
      const pitchName = target.split(':')[1];
      const cat = (D().PITCH_CATALOG || []).find((c) => c.name === pitchName);
      if (cat && player.isPitcher && player.pitching) {
        player.pitching.pitches = player.pitching.pitches || [];
        const existing = player.pitching.pitches.find((pt) => pt.name === pitchName || pt.dir === cat.dir);
        if (existing) {
          existing.level = D().clamp(existing.level + 1, 1, 7);
          existing.sharpness = D().clamp((existing.sharpness || 55) + 4, 30, 99);
        } else if (player.pitching.pitches.length < 6) {
          player.pitching.pitches.push({ name: cat.name, dir: cat.dir, level: 1, sharpness: 54 });
        }
      }
    } else if (target.startsWith('upgrade:')) {
      const keyName = target.split(':')[1];
      const pList = player.pitching?.pitches || [];
      if (player.isPitcher && pList.length > 0) {
        const found = pList.find((pt) => pt.name.includes(keyName)) ||
                      [...pList].sort((a, b) => b.level - a.level)[0];
        if (found) {
          if (Math.random() < 0.65) found.level = D().clamp(found.level + 1, 1, 7);
          found.sharpness = D().clamp((found.sharpness || 55) + pts * 2, 30, 99);
        }
      }
    } else if (target.startsWith('coach:')) {
      const sub = target.split(':')[1];
      applyPractice(player, sub, coachMult * 1.15);
      if (Math.random() < 0.22) {
        player.abilities = player.abilities || [];
        const pool = player.isPitcher
          ? ['キレ○', 'ノビB', '対ピンチ', '打たれ強さ', '緩急○']
          : sub === 'fielding'
            ? ['守備職人', 'レーザービーム', '走塁B']
            : ['パワーヒッター', '広角打法', '流し打ち', '初球○', '選球眼'];
        const teach = D().pick(pool);
        if (!player.abilities.includes(teach)) player.abilities.push(teach);
      }
    } else if (target.startsWith('conv:')) {
      const pos = target.split(':')[1];
      const targets = pos === 'OF' ? ['LF', 'CF', 'RF'] : [pos];
      player.subPositions = player.subPositions || [player.mainPos];
      player.positionAptitudes = player.positionAptitudes || {};
      targets.forEach((tPos) => {
        if (!player.subPositions.includes(tPos)) player.subPositions.push(tPos);
        const curApt = player.positionAptitudes[tPos] || Math.max(30, (player.batting?.fielding || 55) - 14);
        player.positionAptitudes[tPos] = D().clamp(curApt + pts * 2, 25, 95);
      });
      if (player.batting) {
        player.batting.fielding = raiseCapped(player.batting.fielding, pots.fielding, 1);
      }
    } else if (target === 'trajUp' && !player.isPitcher && player.batting) {
      if ((player.batting.trajectory || 2) < 4 && Math.random() < 0.55) {
        player.batting.trajectory = (player.batting.trajectory || 2) + 1;
      }
      player.batting.power = raiseCapped(player.batting.power, pots.power, 1);
    } else if (player.isPitcher && player.pitching) {
      if (target === 'avgVelocity') {
        if (Math.random() < 0.65) {
          player.pitching.avgVelocity = raiseCapped(player.pitching.avgVelocity, pots.avgVelocity || 160, 1);
          player.pitching.velocity = player.pitching.avgVelocity;
          player.pitching.maxVelocity = D().clamp(Math.max(player.pitching.maxVelocity || 150, player.pitching.avgVelocity + 4), 135, 167);
        }
      } else if (target === 'control') {
        player.pitching.control = raiseCapped(player.pitching.control, pots.control, pts);
      } else if (target === 'stamina') {
        player.pitching.stamina = raiseCapped(player.pitching.stamina, pots.stamina, pts);
      } else if (target === 'pitchUp' && (player.pitching.pitches || []).length > 0) {
        const targetPt = [...player.pitching.pitches].sort((a, b) => b.level - a.level)[0];
        if (targetPt) {
          if (Math.random() < 0.58) targetPt.level = D().clamp(targetPt.level + 1, 1, 7);
          targetPt.sharpness = D().clamp((targetPt.sharpness || 55) + pts * 2, 30, 99);
        }
      }
    } else if (player.batting) {
      const b = player.batting;
      if (target === 'contact')  b.contact = raiseCapped(b.contact, pots.contact, pts);
      else if (target === 'power')    b.power   = raiseCapped(b.power, pots.power, pts);
      else if (target === 'takuda')   b.takuda  = raiseCapped(b.takuda, pots.takuda, pts);
      else if (target === 'eye')      b.eye     = raiseCapped(b.eye, pots.eye, pts);
      else if (target === 'battingAll') {
        b.contact = raiseCapped(b.contact, pots.contact, Math.max(1, Math.floor(pts * 0.6)));
        b.power   = raiseCapped(b.power, pots.power, Math.max(1, Math.floor(pts * 0.6)));
        b.takuda  = raiseCapped(b.takuda, pots.takuda, Math.max(1, Math.floor(pts * 0.6)));
      } else if (target === 'speed')    b.speed   = raiseCapped(b.speed, pots.speed, pts);
      else if (target === 'arm')      b.arm     = raiseCapped(b.arm, pots.arm, pts);
      else if (target === 'fielding') {
        b.fielding = raiseCapped(b.fielding, pots.fielding, pts);
        b.catching = raiseCapped(b.catching, pots.catching, Math.max(1, Math.floor(pts * 0.75)));
        if (player.positionAptitudes && player.positionAptitudes[player.mainPos] !== undefined) {
          player.positionAptitudes[player.mainPos] = D().clamp(player.batting.fielding, 25, 98);
        }
      }
    }

    if (D() && typeof D().calcStars === 'function') {
      player.stars = D().calcStars(player);
    }
    return player;
  }

  function calcMagicNumber(state, teamId) {
    const myTeam = state?.teams?.[teamId];
    if (!myTeam || !myTeam.record) return null;
    const sameLeague = Object.values(state.teams).filter((t) => t.league === myTeam.league && t.record);
    if (sameLeague.length < 2) return null;

    const sorted = [...sameLeague].sort((a, b) => {
      const pa = a.record.w / Math.max(1, a.record.w + a.record.l);
      const pb = b.record.w / Math.max(1, b.record.w + b.record.l);
      return pb - pa || b.record.w - a.record.w;
    });
    if (sorted[0].id !== myTeam.id) return null;
    const second = sorted[1];
    const totalGames = 143;
    const magic = totalGames + 1 - myTeam.record.w - second.record.l;
    const played = myTeam.record.w + myTeam.record.l + myTeam.record.d;
    if (played < 85) return null;
    return magic <= 35 ? Math.max(0, magic) : null;
  }

  function shouldStopFastForward(state, targetId, opts = {}) {
    if (!state) return false;
    const curDate = state.currentDateStr || '';
    const phase = state.phase || 'regular';
    const myTeam = state.teams?.[state.userTeamId];

    switch (targetId) {
      case 'by_date':       return !!(opts.targetDate && curDate >= opts.targetDate);
      case 'interleague_s': return curDate.endsWith('-05-26') || phase === 'interleague';
      case 'interleague_e': return curDate.endsWith('-06-17') || (curDate > `${state.year}-06-16` && phase === 'regular');
      case 'allstar':       return curDate.endsWith('-07-20');
      case 'second_half':   return curDate.endsWith('-07-25');
      case 'season_end':    return !['regular', 'interleague'].includes(phase);
      case 'cs_start':      return phase === 'cs_first' || phase === 'cs_final' || phase === 'cs';
      case 'draft':         return phase === 'draft';
      case 'js_start':      return phase === 'japan_series';
      case 'js_end':        return phase === 'draft' || phase === 'offseason';
      case 'magic_on': {
        const m = calcMagicNumber(state, state.userTeamId);
        return m !== null && m > 0;
      }
      case 'clinch_near': {
        const m = calcMagicNumber(state, state.userTeamId);
        return m !== null && m <= 1;
      }
      case 'clinch': {
        const m = calcMagicNumber(state, state.userTeamId);
        return m === 0;
      }
      case 'starter_day': {
        if (!myTeam || !opts.starterId || !Array.isArray(myTeam.rotation) || !myTeam.rotation.length) return false;
        const nextSpId = myTeam.rotation[(myTeam.rotationIdx || 0) % myTeam.rotation.length];
        return nextSpId === opts.starterId;
      }
      default:
        return false;
    }
  }

  global.PawaSim = {
    isDHGame,
    ensureTeamLineups,
    calcPitcherLiveState,
    simPlateAppearance,
    simulateGame,
    dailyRecovery,
    applyPractice,
    calcMagicNumber,
    shouldStopFastForward
  };
})(window);
