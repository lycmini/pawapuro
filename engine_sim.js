// =========================================================================
// 1. 143試合 (交流戦18試合・月曜移動日込) 日程ジェネレーター
// =========================================================================
function generate143Schedule(teams) {
  const cIds = teams.filter(t => t.lg === 'C').map(t => t.id);
  const pIds = teams.filter(t => t.lg === 'P').map(t => t.id);

  function circleRounds(ids) {
    const arr = [...ids], rounds = [];
    for (let r = 0; r < 5; r++) {
      const pairs = [];
      for (let i = 0; i < 3; i++) pairs.push([arr[i], arr[5 - i]]);
      rounds.push(pairs);
      arr.splice(1, 0, arr.pop());
    }
    return rounds;
  }
  const cBase = circleRounds(cIds), pBase = circleRounds(pIds);
  const gameDays = [];

  function pushSeries(cP, pP, len, flip) {
    for (let g = 0; g < len; g++) {
      const matches = [];
      cP.forEach(([a, b], i) => {
        const home = ((i + flip) % 2 === 0) ? a : b;
        matches.push({ home, away: home === a ? b : a, played: false, hs: 0, as: 0, inter: false });
      });
      pP.forEach(([a, b], i) => {
        const home = ((i + flip) % 2 === 0) ? a : b;
        matches.push({ home, away: home === a ? b : a, played: false, hs: 0, as: 0, inter: false });
      });
      gameDays.push(matches);
    }
  }

  for (let cyc = 0; cyc < 4; cyc++) for (let r = 0; r < 5; r++) pushSeries(cBase[r], pBase[r], 3, cyc);
  // 交流戦 18試合
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 3; g++) {
      const matches = [];
      for (let i = 0; i < 6; i++) {
        const cT = cIds[i], pT = pIds[(i + r) % 6];
        const home = (r % 2 === 0) ? cT : pT;
        matches.push({ home, away: home === cT ? pT : cT, played: false, hs: 0, as: 0, inter: true });
      }
      gameDays.push(matches);
    }
  }
  for (let cyc = 4; cyc < 8; cyc++) for (let r = 0; r < 5; r++) pushSeries(cBase[r], pBase[r], 3, cyc);
  for (let r = 0; r < 5; r++) pushSeries(cBase[r], pBase[r], 1, 8);

  const calendar = [];
  const cur = new Date(2026, 2, 27);
  const wdays = ['日','月','火','水','木','金','土'];
  let idx = 0;
  while (idx < gameDays.length) {
    const dow = cur.getDay();
    const dateLabel = `${cur.getMonth()+1}月${cur.getDate()}日(${wdays[dow]})`;
    if (dow === 1) calendar.push({ dateLabel, isOffDay: true, matches: [] });
    else calendar.push({ dateLabel, isOffDay: false, matches: gameDays[idx++] });
    cur.setDate(cur.getDate() + 1);
  }
  return calendar;
}

// =========================================================================
// 2. 逐球シミュレーションエンジン (打撃バランス・青赤特・守備指標完全連動)
// =========================================================================
function pickAutoSP(team) {
  const sps = team.players.filter(p => p.isPitcher && p.role === 'SP');
  const pool = sps.length ? sps : team.players.filter(p => p.isPitcher);
  return [...pool].sort((a, b) => (b.curStam / b.stam) - (a.curStam / a.stam))[0];
}

function simulateFullGame(matchItem, customOrder = null, customSpId = null) {
  const homeT = getTeam(matchItem.home);
  const awayT = getTeam(matchItem.away);
  const useDH = (homeT.lg === 'P');

  function setupSide(team) {
    const isMe = (team.id === state.userTeamId);
    const atkPlan = isMe ? state.saihai.atkPlan : 'BAL';
    const pitPlan = isMe ? state.saihai.pitPlan : 'EQ';

    let batters;
    if (isMe && (customOrder || state.userLineupIds.length >= 9)) {
      const ids = customOrder || state.userLineupIds;
      batters = ids.map(id => team.players.find(p => p.id === id)).filter(Boolean);
    } else {
      batters = team.players.filter(p => !p.isPitcher).slice(0, 9);
    }
    const sp = (isMe && customSpId) ? team.players.find(p => p.id === customSpId) : pickAutoSP(team);
    const rps = team.players.filter(p => p.isPitcher && p.role === 'RP').sort((a, b) => b.curStam - a.curStam);
    const cp = team.players.filter(p => p.isPitcher && p.role === 'CP').sort((a, b) => b.curStam - a.curStam)[0] || rps[0] || sp;

    const lineup = useDH ? batters.slice(0, 9) : [...batters.slice(0, 8), sp];
    const hasMood = lineup.some(p => p.abs.includes('MOOD'));

    // 守備位置マップ構築 (TZR/RngR/DPR/ARM/ErrR/FRM/BLK を個人へ正確に配分)
    const fielders = {};
    const posOrder = ['捕','一','二','三','遊','左','中','右'];
    const fieldBatters = lineup.slice(0, 8);
    posOrder.forEach((pos, idx) => {
      fielders[pos] = fieldBatters.find(p => p.pos === pos) || fieldBatters[idx % fieldBatters.length];
    });
    const catcher = fielders['捕'] || fieldBatters[0];

    const batBox = new Map();
    lineup.forEach(p => batBox.set(p.id, { p, ab:0, h:0, hr:0, rbi:0, bb:0, so:0 }));
    const pitBox = new Map();
    const regPit = (p) => { if (!pitBox.has(p.id)) pitBox.set(p.id, { p, outs:0, pitches:0, h:0, hr:0, so:0, bb:0, r:0, er:0 }); };
    regPit(sp);

    return { team, atkPlan, pitPlan, lineup, sp, rps, cp, curP: sp, rpIdx: 0, batIdx: 0,
      hasMood, fielders, catcher, batBox, pitBox, regPit, hits: 0, errs: 0, ranchoActive: false };
  }

  const away = setupSide(awayT);
  const home = setupSide(homeT);
  const scoresA = [], scoresH = [], hrLogs = [];

  function selectPitch(pitcher, balls, strikes) {
    const weights = pitcher.pitches.map(pt => {
      let w = pt.use;
      if (strikes === 2 && pt.lv >= 4) w *= 1.45;
      if (balls >= 3 && pt.lv <= 2) w *= 1.55;
      return w;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < pitcher.pitches.length; i++) {
      r -= weights[i];
      if (r <= 0) return pitcher.pitches[i];
    }
    return pitcher.pitches[0];
  }

  function addDefOuts(def, n) {
    Object.values(def.fielders).forEach(f => { f.stats.defOuts += n; });
    def.curP.stats.defOuts += n;
  }

  function simAtBat(off, def, bases, outs, inning) {
    const batter = off.lineup[off.batIdx % off.lineup.length];
    if (!off.batBox.has(batter.id)) off.batBox.set(batter.id, { p:batter, ab:0, h:0, hr:0, rbi:0, bb:0, so:0 });
    const bBox = off.batBox.get(batter.id);
    const pitcher = def.curP;
    const pBox = def.pitBox.get(pitcher.id);
    const catcher = def.catcher;

    // 盗塁企図判定 (一塁走者あり・二塁空き)
    if (bases[0] && !bases[1] && outs < 2) {
      const runner = bases[0];
      const mobBoost = off.atkPlan === 'MOB' ? 0.08 : 0;
      const attemptProb = runner.spd >= 72 ? ((runner.spd - 65) * 0.008 + mobBoost) : 0;
      if (Math.random() < attemptProb) {
        const expSB = 0.72;
        const actualProb = Math.min(0.92, Math.max(0.35, 0.72 + (runner.spd - catcher.arm) * 0.006));
        if (Math.random() < actualProb) {
          bases[1] = runner; bases[0] = null; runner.stats.sb++;
          catcher.stats.armR += (expSB - 1) * 0.42;
        } else {
          bases[0] = null; runner.stats.cs++;
          pitcher.stats.outs++; pBox.outs++; addDefOuts(def, 1);
          catcher.stats.armR += expSB * 0.42;
          return { runs: 0, newOuts: 1 };
        }
      }
    }

    const runnersOn = bases.filter(Boolean).length;
    const risp = Boolean(bases[1] || bases[2]);
    const isLeftP = (pitcher.hand[0] === '左');

    // 野手基礎値＋青赤特補正
    let bCon = batter.con + (off.hasMood ? 3 : 0);
    let bPow = batter.pow + (off.hasMood ? 3 : 0);
    let bDisc = batter.disc;
    if (risp && batter.abs.includes('CH_A')) { bCon += 12; bPow += 10; }
    if (risp && batter.abs.includes('CH_B')) { bCon += 6; bPow += 5; }
    if (risp && batter.abs.includes('CH_F')) { bCon -= 10; bPow -= 6; }
    if (isLeftP && batter.abs.includes('L_A')) { bCon += 10; bPow += 8; }
    if (isLeftP && batter.abs.includes('L_B')) { bCon += 5; bPow += 4; }
    if (isLeftP && batter.abs.includes('L_F')) { bCon -= 9; bPow -= 5; }
    if (batter.abs.includes('AVEH')) bCon += 6;
    if (batter.abs.includes('HITM')) bCon += 10;
    if (batter.abs.includes('EYE')) bDisc += 10;

    // 攻撃采配方針
    if (off.atkPlan === 'AGG') { bPow += 4; bDisc -= 6; }
    if (off.atkPlan === 'PAT') { bDisc += 8; bPow -= 2; }

    // 投手・捕手補正
    let pPowMod = 0, pCtrlMod = 0;
    if (risp && pitcher.abs.includes('PIN_A')) { pPowMod += 9; pCtrlMod += 9; }
    if (risp && pitcher.abs.includes('PIN_B')) { pPowMod += 5; pCtrlMod += 5; }
    if (risp && pitcher.abs.includes('PIN_F')) { pPowMod -= 8; pCtrlMod -= 8; }
    if (catcher.abs.includes('CAT_A')) { pCtrlMod += 5; pPowMod += 3; }
    if (catcher.abs.includes('CAT_B')) { pCtrlMod += 3; pPowMod += 2; }
    if (catcher.abs.includes('CAT_F')) { pCtrlMod -= 5; pPowMod -= 3; }
    if (batter.abs.includes('INTM')) { pCtrlMod -= 9; pPowMod -= 6; }
    if (def.ranchoActive) { pCtrlMod -= 14; pPowMod -= 7; }

    // 厳格疲労ペナルティ
    const stamRatio = pitcher.curStam / pitcher.stam;
    if (stamRatio < 0.32) {
      const deficit = (0.32 - stamRatio) / 0.32;
      pPowMod -= 18 * deficit;
      pCtrlMod -= 22 * deficit;
    }

    let balls = 0, strikes = 0, prevCode = '', atBatDone = false, runs = 0, newOuts = 0;

    while (!atBatDone) {
      const pitch = selectPitch(pitcher, balls, strikes);
      pitcher.stats.pitches++; pBox.pitches++;
      pitcher.curStam = Math.max(0, pitcher.curStam - (pitcher.abs.includes('IRON') ? 0.62 : 0.74));

      const isFast = (pitch.code === 'S' || pitch.code === 'TS');
      const isSlowToggle = (prevCode && ((prevCode === 'S' && !isFast) || (prevCode !== 'S' && isFast)));
      prevCode = pitch.code;

      let effCtrl = (pitch.ctrl * 0.6 + pitcher.ctrl * 0.4) + pCtrlMod;
      let effPow = pitch.pow + pPowMod + (pitcher.vel - 148) * 0.38;
      if (isFast && pitcher.abs.includes('NOBI_A')) effPow += 9;
      if (isFast && pitcher.abs.includes('NOBI_B')) effPow += 4;
      if (isSlowToggle && pitcher.abs.includes('SLOW')) effPow += 7;
      if (pitcher.abs.includes('CTRL_M')) effCtrl += 9;
      if (balls >= 2 && pitcher.abs.includes('WALK_R')) effCtrl -= 11;

      const curCon = bCon + (strikes === 0 && batter.abs.includes('FIRST') ? 10 : 0);
      const curPow = bPow + (strikes === 0 && batter.abs.includes('FIRST') ? 8 : 0);

      // 1. ゾーン判定 (境界球で捕手FRM発動)
      const zoneBase = 0.51 + (effCtrl - 58) * 0.0024 + (balls >= 3 ? 0.09 : 0) - (strikes === 2 ? 0.05 : 0) + (pitcher.abs.includes('CTRL_M') ? 0.04 : 0);
      const rollZ = Math.random();
      const inZone = rollZ < Math.min(0.74, Math.max(0.42, zoneBase));
      const isBorderline = Math.abs(rollZ - zoneBase) < 0.075;

      // 2. 低めワンバウンド球 -> 捕手ブロッキング(BLK)判定
      if (!inZone && runnersOn > 0 && ['FK','SP','CV','SC'].includes(pitch.code) && Math.random() < 0.065) {
        const avgWP = 0.060;
        const wpProb = Math.max(0.012, avgWP - (catcher.blk - 55) * 0.0012);
        if (Math.random() < wpProb) {
          // 暴投/捕逸で走者進塁
          for (let i = 2; i >= 0; i--) {
            if (bases[i]) {
              if (i === 2) { bases[2].stats.r++; runs++; pitcher.stats.pr++; pBox.r++; }
              else bases[i + 1] = bases[i];
              bases[i] = null;
            }
          }
          catcher.stats.blkR += (avgWP - 1) * 0.36;
        } else {
          catcher.stats.blkR += avgWP * 0.36;
        }
      }

      // 3. 死球判定
      if (!inZone && Math.random() < Math.max(0.0018, (70 - effCtrl) * 0.00014)) {
        batter.stats.pa++; batter.stats.hbp++; pitcher.stats.phbp++;
        runs += pushWalk(bases, batter);
        atBatDone = true; break;
      }

      // 4. スイング判定
      const kireChase = (!isFast && pitcher.abs.includes('KIRE')) ? 0.05 : 0;
      const eyeRed = batter.abs.includes('EYE') ? 0.07 : 0;
      const aggSwing = off.atkPlan === 'AGG' ? 0.06 : off.atkPlan === 'PAT' ? -0.05 : 0;
      const swingProb = inZone
        ? Math.min(0.88, Math.max(0.48, 0.66 + strikes * 0.07 - (balls === 3 ? 0.16 : 0) + aggSwing))
        : Math.min(0.48, Math.max(0.12, 0.27 + (pitch.lv - 3) * 0.022 - (bDisc - 56) * 0.0028 + kireChase - eyeRed + (strikes === 2 ? 0.05 : 0) + aggSwing));
      const swung = Math.random() < swingProb;

      if (!swung) {
        let calledStrike = inZone;
        if (isBorderline) {
          const frmBonus = (catcher.frm - 55) * 0.0038 + (catcher.abs.includes('CAT_A') ? 0.06 : catcher.abs.includes('CAT_B') ? 0.03 : catcher.abs.includes('CAT_F') ? -0.06 : 0);
          const strikeP = Math.min(0.85, Math.max(0.15, 0.50 + frmBonus));
          calledStrike = Math.random() < strikeP;
          catcher.stats.frmR += (calledStrike ? 0.50 : -0.50) * 0.125;
        }
        if (calledStrike) {
          strikes++;
          if (strikes >= 3) {
            batter.stats.pa++; batter.stats.ab++; batter.stats.so++; bBox.ab++; bBox.so++;
            pitcher.stats.pso++; pitcher.stats.outs++; pBox.so++; pBox.outs++; addDefOuts(def, 1);
            newOuts = 1; atBatDone = true;
          }
        } else {
          balls++;
          if (balls >= 4) {
            batter.stats.pa++; batter.stats.bb++; bBox.bb++; pitcher.stats.pbb++; pBox.bb++;
            runs += pushWalk(bases, batter);
            atBatDone = true;
          }
        }
      } else {
        // 5. 空振り vs コンタクト
        let whiff = inZone ? 0.145 : 0.43;
        whiff += (effPow - curCon - 16) * 0.0029;
        if (isFast && pitcher.abs.includes('NOBI_A')) whiff += 0.035;
        if (!isFast && pitcher.abs.includes('KIRE')) whiff += 0.035;
        if (isSlowToggle && pitcher.abs.includes('SLOW')) whiff += 0.035;
        if (strikes === 2) {
          if (pitcher.abs.includes('DORK')) whiff += 0.07;
          else if (pitcher.abs.includes('K_UP')) whiff += 0.045;
          if (batter.abs.includes('SO_R')) whiff += 0.09;
          if (batter.abs.includes('NEBA')) whiff *= 0.78;
        }
        whiff = Math.min(0.72, Math.max(0.04, whiff));

        if (Math.random() < whiff) {
          strikes++;
          if (strikes >= 3) {
            batter.stats.pa++; batter.stats.ab++; batter.stats.so++; bBox.ab++; bBox.so++;
            pitcher.stats.pso++; pitcher.stats.outs++; pBox.so++; pBox.outs++; addDefOuts(def, 1);
            newOuts = 1; atBatDone = true;
          }
        } else {
          // ファウル判定
          const foulP = 0.41 + (strikes === 2 && batter.abs.includes('NEBA') ? 0.14 : 0) + (off.atkPlan === 'PAT' ? 0.04 : 0);
          if (Math.random() < foulP) {
            if (strikes < 2) strikes++;
          } else {
            // 6. インプレー打球処理 (写実打撃バランス＋個人守備指標計算)
            batter.stats.pa++; batter.stats.ab++; bBox.ab++;
            const trajEff = batter.traj + (batter.abs.includes('ARCH') ? 0.5 : batter.abs.includes('POWH') ? 0.3 : 0);
            let gbRate = Math.max(0.24, 0.54 - (trajEff - 1.5) * 0.09 + (pitcher.abs.includes('GB_P') ? 0.14 : 0));
            let ldRate = 0.19 + (batter.abs.includes('LINE') ? 0.06 : 0);
            const bbRoll = Math.random();
            const bbType = bbRoll < gbRate ? 'GB' : bbRoll < gbRate + ldRate ? 'LD' : 'FB';

            // 本塁打判定 (フライ時のみ)
            let hrProb = 0;
            if (bbType === 'FB') {
              const effBpow = Math.max(20, curPow - (pitcher.abs.includes('HVY') ? 7 : 0));
              const tMod = 0.55 + trajEff * 0.22;
              let tokuM = 1.0;
              if (batter.abs.includes('ARCH')) tokuM *= 1.40;
              else if (batter.abs.includes('POWH')) tokuM *= 1.28;
              if (batter.abs.includes('WIDE') && Math.random() < 0.5) tokuM *= 1.20;
              if (batter.abs.includes('PULL') && Math.random() < 0.5) tokuM *= 1.22;
              if (pitcher.abs.includes('NIGE')) tokuM *= 0.74;
              if (pitcher.abs.includes('HVY')) tokuM *= 0.78;
              if (pitcher.abs.includes('IPPATSU') && Math.random() < 0.35) tokuM *= 1.50;
              hrProb = Math.min(0.32, (0.008 + ((effBpow / 100) ** 2.75) * 0.21 * tMod * tokuM) * (1 - (effPow - 72) * 0.0045));
            }

            if (Math.random() < hrProb) {
              const hrRuns = 1 + runnersOn;
              runs += hrRuns;
              batter.stats.h++; batter.stats.hr++; batter.stats.rbi += hrRuns; batter.stats.r++;
              bBox.h++; bBox.hr++; bBox.rbi += hrRuns;
              bases.forEach(b => { if (b) b.stats.r++; });
              bases[0] = bases[1] = bases[2] = null;
              pitcher.stats.ph++; pitcher.stats.phr++; pitcher.stats.pr += hrRuns; pitcher.stats.per += hrRuns;
              pBox.h++; pBox.hr++; pBox.r += hrRuns; pBox.er += hrRuns;
              off.hits++;
              hrLogs.push(`${batter.name}(${off.team.abbr}) ${inning}回${hrRuns>1?hrRuns+'ラン':'ソロ'}`);
            } else {
              // 守備位置へ打球割当
              const fPos = bbType === 'GB'
                ? pick(['一','二','二','三','三','遊','遊','遊','投'])
                : pick(['左','左','中','中','中','右','右','遊']);
              const fielder = fPos === '投' ? pitcher : (def.fielders[fPos] || def.fielders['中']);

              const baseHitP = bbType === 'GB' ? 0.225 : bbType === 'LD' ? 0.67 : 0.125;
              const batHitBonus = (curCon - 55) * 0.0018 + (batter.abs.includes('HITM') ? 0.055 : batter.abs.includes('AVEH') ? 0.035 : 0)
                + (batter.abs.includes('LINE') ? 0.020 : 0) + (bbType === 'GB' && batter.abs.includes('INHIT') ? 0.05 : 0);
              const avgOutP = 1 - Math.min(0.85, Math.max(0.06, baseHitP + batHitBonus));
              const fldSkill = (fielder.fld - 60) * 0.0028 + (fielder.abs.includes('DEF_M') ? 0.028 : 0);
              const actOutP = Math.min(0.95, Math.max(0.10, avgOutP + fldSkill));

              const isFieldedOut = Math.random() < actOutP;
              // RngR (守備範囲得点) 累積
              fielder.stats.rngR += ((isFieldedOut ? 1 : 0) - avgOutP) * 0.72;

              if (!isFieldedOut) {
                // 安打
                const xbhR = Math.random();
                let adv = 1;
                const d2Prob = (bbType === 'LD' ? 0.34 : 0.16) + (curPow - 55) * 0.0018 + (batter.abs.includes('LINE') ? 0.06 : 0);
                if (xbhR < 0.028 && batter.spd >= 76) { adv = 3; batter.stats.b3++; }
                else if (xbhR < d2Prob && batter.traj >= 2) { adv = 2; batter.stats.b2++; }
                batter.stats.h++; bBox.h++; pitcher.stats.ph++; pBox.h++; off.hits++;
                const ofArm = ['左','中','右'].includes(fPos) ? fielder : def.fielders['中'];
                const hitRuns = pushHit(bases, batter, adv, ofArm, off.atkPlan === 'MOB');
                runs += hitRuns; batter.stats.rbi += hitRuns; bBox.rbi += hitRuns;
                pitcher.stats.pr += hitRuns; pitcher.stats.per += hitRuns; pBox.r += hitRuns; pBox.er += hitRuns;
              } else {
                // 捕球エラー判定 (ErrR累積)
                const avgErrP = 0.018;
                const actErrP = Math.max(0.003, avgErrP - (fielder.cat - 60) * 0.00042);
                const isErr = Math.random() < actErrP;
                fielder.stats.errR += (avgErrP - (isErr ? 1 : 0)) * 0.55;

                if (isErr) {
                  fielder.stats.e++; def.errs++;
                  const errRuns = pushHit(bases, batter, 1, def.fielders['中'], false);
                  runs += errRuns; pitcher.stats.pr += errRuns; pBox.r += errRuns;
                } else if (bbType === 'GB' && outs < 2 && bases[0]) {
                  // 併殺判定 (DPR累積)
                  const avgDP = 0.44;
                  const dpProb = Math.min(0.78, Math.max(0.15, avgDP + (fielder.fld - 60) * 0.003 + (fielder.abs.includes('DEF_M') ? 0.05 : 0)
                    - (batter.spd - 60) * 0.003 + (batter.abs.includes('GDP_R') ? 0.16 : 0)));
                  const isDP = Math.random() < dpProb;
                  if (['二','三','遊'].includes(fPos)) fielder.stats.dpr += ((isDP ? 1 : 0) - avgDP) * 0.65;
                  if (isDP) {
                    bases[0] = null; newOuts = 2; batter.stats.gdp++;
                    pitcher.stats.outs += 2; pBox.outs += 2; addDefOuts(def, 2);
                  } else {
                    newOuts = 1; pitcher.stats.outs++; pBox.outs++; addDefOuts(def, 1);
                  }
                } else {
                  newOuts = 1; pitcher.stats.outs++; pBox.outs++; addDefOuts(def, 1);
                  if (bbType === 'FB' && outs < 2 && bases[2] && Math.random() < 0.45) {
                    const ofF = ['左','中','右'].includes(fPos) ? fielder : def.fielders['中'];
                    const holdProb = Math.min(0.45, Math.max(0.05, 0.18 + (ofF.arm - 60) * 0.004 + (ofF.abs.includes('LASER') ? 0.10 : 0)));
                    if (Math.random() < holdProb) {
                      ofF.stats.armR += 0.40;
                    } else {
                      ofF.stats.armR -= 0.08;
                      bases[2].stats.r++; bases[2] = null; runs += 1;
                      batter.stats.ab--; bBox.ab--; batter.stats.sf++; batter.stats.rbi++; bBox.rbi++;
                      pitcher.stats.pr++; pitcher.stats.per++; pBox.r++; pBox.er++;
                    }
                  }
                }
              }
            }
            atBatDone = true;
          }
        }
      }
    }
    off.batIdx++;
    return { runs, newOuts };
  }

  function pushWalk(bases, batter) {
    let r = 0;
    if (bases[0] && bases[1] && bases[2]) { bases[2].stats.r++; r++; }
    if (bases[0] && bases[1]) bases[2] = bases[1];
    if (bases[0]) bases[1] = bases[0];
    bases[0] = batter;
    return r;
  }

  function pushHit(bases, batter, adv, ofFielder, mob) {
    let r = 0;
    const armMod = (ofFielder.arm - 60) * 0.005 + (ofFielder.abs.includes('LASER') ? 0.10 : 0);
    for (let i = 2; i >= 0; i--) {
      if (bases[i]) {
        let extra = 0;
        if (adv === 1) {
          const avgExtra = 0.28;
          const actExtra = Math.min(0.65, Math.max(0.05, avgExtra + (bases[i].spd - 60) * 0.005 + (mob ? 0.08 : 0) - armMod));
          if (Math.random() < actExtra) extra = 1;
          ofFielder.stats.armR += (avgExtra - extra) * 0.38;
        }
        const d = i + adv + extra;
        if (d >= 3) { bases[i].stats.r++; r++; } else bases[d] = bases[i];
        bases[i] = null;
      }
    }
    bases[adv - 1] = batter;
    return r;
  }

  function checkPitchChange(def, inn, diff) {
    const p = def.curP, pBox = def.pitBox.get(p.id);
    const spLimitP = def.pitPlan === 'ACE' ? 118 : def.pitPlan === 'EARLY' ? 84 : 102;
    const spLimitS = def.pitPlan === 'ACE' ? 0.15 : def.pitPlan === 'EARLY' ? 0.35 : 0.22;

    if (p === def.sp && (p.curStam / p.stam < spLimitS || pBox.pitches >= spLimitP || (def.pitPlan === 'EQ' && inn >= 8 && pBox.pitches >= 82))) {
      const next = (inn >= 9 && diff > 0 && diff <= 3 && def.cp) ? def.cp : def.rps[def.rpIdx % def.rps.length];
      if (next && next !== p) { def.curP = next; def.rpIdx++; def.regPit(next); if (!useDH) def.lineup[8] = next; }
    } else if (p !== def.sp && inn >= 9 && diff > 0 && diff <= 3 && def.cp && p !== def.cp) {
      def.curP = def.cp; def.regPit(def.cp); if (!useDH) def.lineup[8] = def.cp;
    } else if (p !== def.sp && pBox.pitches >= 26) {
      const next = def.rps[def.rpIdx % def.rps.length];
      if (next && next !== p) { def.curP = next; def.rpIdx++; def.regPit(next); if (!useDH) def.lineup[8] = next; }
    }
  }

  let totalA = 0, totalH = 0;
  for (let inn = 1; inn <= 12; inn++) {
    // 乱調判定
    home.ranchoActive = home.curP.abs.includes('RANCHO') && Math.random() < 0.15;
    away.ranchoActive = away.curP.abs.includes('RANCHO') && Math.random() < 0.15;

    checkPitchChange(home, inn, totalH - totalA);
    let outs = 0, bases = [null, null, null], rTop = 0;
    while (outs < 3) {
      const res = simAtBat(away, home, bases, outs, inn);
      rTop += res.runs; outs += res.newOuts;
      if (outs < 3) checkPitchChange(home, inn, totalH - (totalA + rTop));
    }
    scoresA.push(rTop); totalA += rTop;
    if (inn >= 9 && totalH > totalA) { scoresH.push('X'); break; }

    checkPitchChange(away, inn, totalA - totalH);
    outs = 0; bases = [null, null, null]; let rBot = 0;
    while (outs < 3) {
      const res = simAtBat(home, away, bases, outs, inn);
      rBot += res.runs; outs += res.newOuts;
      if (inn >= 9 && totalH + rBot > totalA) break;
      if (outs < 3) checkPitchChange(away, inn, totalA - (totalH + rBot));
    }
    scoresH.push(rBot); totalH += rBot;
    if (inn >= 9 && totalA !== totalH) break;
  }

  matchItem.played = true; matchItem.as = totalA; matchItem.hs = totalH;
  away.batBox.forEach(v => v.p.stats.g++); home.batBox.forEach(v => v.p.stats.g++);
  away.pitBox.forEach(v => { v.p.stats.pg++; if (v.p === away.sp) v.p.stats.gs++; });
  home.pitBox.forEach(v => { v.p.stats.pg++; if (v.p === home.sp) v.p.stats.gs++; });

  let winP = null, loseP = null, saveP = null;
  if (totalA > totalH) {
    awayT.w++; homeT.l++;
    winP = away.pitBox.get(away.sp.id).outs >= 15 ? away.sp : away.curP; loseP = home.sp;
    winP.stats.w++; loseP.stats.l++;
    if (totalA - totalH <= 3 && away.curP !== winP) { saveP = away.curP; saveP.stats.sv++; }
  } else if (totalH > totalA) {
    homeT.w++; awayT.l++;
    winP = home.pitBox.get(home.sp.id).outs >= 15 ? home.sp : home.curP; loseP = away.sp;
    winP.stats.w++; loseP.stats.l++;
    if (totalH - totalA <= 3 && home.curP !== winP) { saveP = home.curP; saveP.stats.sv++; }
  } else { awayT.d++; homeT.d++; }

  const gateP = Math.round(900 + (homeT.w / (homeT.w + homeT.l || 1)) * 650 + (matchItem.inter ? 220 : 0));
  homeT.funds += gateP;

  return { away, home, scoresA, scoresH, totalA, totalH, winP, loseP, saveP, hrLogs, gateP, useDH };
}

// =========================================================================
// 3. 疲労回復 & 随時成長・衰退エンジン
// =========================================================================
function dailyMaintenance() {
  state.teams.forEach(t => t.players.forEach(p => {
    if (p.isPitcher) {
      const rec = p.role === 'SP' ? (p.abs.includes('IRON') ? 17 : 15) : 14;
      p.curStam = Math.min(p.stam, p.curStam + rec);
    }
  }));

  if (state.dayIdx > 0 && state.dayIdx % 14 === 0) {
    const dStr = state.calendar[Math.min(state.dayIdx, state.calendar.length - 1)].dateLabel;
    state.teams.forEach(t => t.players.forEach(p => {
      if (p.age <= 24 && Math.random() < 0.14) {
        if (p.isPitcher) {
          if (Math.random() < 0.5) p.ctrl = Math.min(99, p.ctrl + 1);
          else p.pitches[0].pow = Math.min(99, p.pitches[0].pow + 1);
          if (t.id === state.userTeamId) setNews(`📈 [${dStr}] ${p.name}(${p.age}歳) が実戦で成長！（投手能力UP）`);
        } else {
          if (Math.random() < 0.5) p.con = Math.min(99, p.con + 1);
          else p.pow = Math.min(99, p.pow + 1);
          if (t.id === state.userTeamId) setNews(`📈 [${dStr}] ${p.name}(${p.age}歳) が成長中！（打撃能力UP）`);
        }
      }
      if (p.age >= 33 && Math.random() < (0.05 + (p.age - 33) * 0.03)) {
        if (p.isPitcher) {
          p.vel = Math.max(132, p.vel - 1); p.stam = Math.max(30, p.stam - 2);
          if (t.id === state.userTeamId) setNews(`📉 [${dStr}] ${p.name}(${p.age}歳) に衰えの兆候…（球速・スタミナ低下）`);
        } else {
          p.spd = Math.max(25, p.spd - 2); p.fld = Math.max(30, p.fld - 1);
          if (t.id === state.userTeamId) setNews(`📉 [${dStr}] ${p.name}(${p.age}歳) に衰えの兆候…（走力・守備力低下）`);
        }
      }
    }));
  }
}
