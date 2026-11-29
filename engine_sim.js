/* ======================================================================/* =========================================================================
   パワプロペナント 2026 — リアル投打・守備指標(零和)・WAR・日程・状態エンジン
   ========================================================================= */

// 守備位置補正（150試合=1350イニング基準）
const POS_ADJ_1350 = {
  C: 12.5, SS: 7.5, "2B": 2.5, CF: 2.5, "3B": 2.5,
  RF: -7.5, LF: -7.5, "1B": -12.5, DH: -17.5
};

const ALL_POS_LIST = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];

// 調子・ノリノリ・スランプ・成績不振の総合補正値
function getCondMod(p) {
  if (!p) return 0;
  let mod = (p.cond - 3) * 6;
  if (p.status === "NORI")   mod += 10;
  if (p.status === "SLUMP")  mod -= 10;
  if (p.status === "FUSHIN") mod -= 7;
  return mod;
}

// 守備適性による実効守備力（無適性Gペナルティ＋null防呆）
function getEffectiveFielding(p, playPos) {
  if (!p || playPos === "DH") return { apt: "G", fld: 35, err: 35, arm: 40 };
  const apt = (p.posApt && p.posApt[playPos]) || (p.pos === playPos ? "◎" : "G");
  let pen = 0;
  if (apt === "◎" || apt === "A") pen = 0;
  else if (apt === "B") pen = -4;
  else if (apt === "C") pen = -9;
  else if (apt === "D") pen = -16;
  else if (apt === "E") pen = -24;
  else pen = -34;
  return {
    apt,
    fld: Math.max(15, (p.fld || 50) + pen),
    err: Math.max(15, (p.err || 50) + Math.round(pen * 0.85)),
    arm: Math.max(20, (p.arm || 50) + Math.round(pen * 0.4))
  };
}

// 現代棒球科學（Sabermetric）による自動打順編成（1番高OBP・2番最強打者・守位保護ロック）
function buildSabermetricLineup(teamPlayers, prevLineup = null) {
  const activeBats = teamPlayers.filter(p => !p.isPit && p.is1Gun && !p.isIkusei);
  const pool = activeBats.length >= 9 ? activeBats : teamPlayers.filter(p => !p.isPit);

  const lockedMap = {};
  if (prevLineup) {
    prevLineup.forEach((slot, idx) => {
      if (!slot) return;
      const pl = pool.find(x => x.id === slot.id);
      if (pl && pl.locked) lockedMap[idx] = { id: pl.id, pos: slot.pos };
    });
  }

  const offScore = p => p.mt * 1.15 + p.pw * 1.05 + (p.eye || 60) * 0.95 +
    (p.toku.includes("アーチスト") ? 14 : 0) +
    (p.toku.includes("安打製造機") ? 14 : 0) +
    (p.toku.includes("選球眼") ? 10 : 0) + getCondMod(p) * 0.4;
  const obpScore = p => p.mt * 1.1 + (p.eye || 60) * 1.45 + p.sp * 0.35 + (p.toku.includes("選球眼") ? 14 : 0);

  const usedIds = new Set(Object.values(lockedMap).map(x => x.id));
  const usedPos = new Set(Object.values(lockedMap).map(x => x.pos));
  const chosen = [];

  Object.values(lockedMap).forEach(x => {
    const pl = pool.find(p => p.id === x.id);
    if (pl) chosen.push({ player: pl, pos: x.pos });
  });

  const fillOrder = ["C", "SS", "CF", "2B", "3B", "RF", "LF", "1B", "DH"];
  fillOrder.forEach(pos => {
    if (usedPos.has(pos)) return;
    const cands = pool.filter(p => !usedIds.has(p.id));
    if (!cands.length) return;
    cands.sort((a, b) => {
      const scorePos = (p) => {
        if (pos === "DH") return offScore(p);
        const ef = getEffectiveFielding(p, pos);
        const defWeight = (pos === "C" || pos === "SS" || pos === "CF" || pos === "2B") ? 1.35 : 0.65;
        const noAptPen = ef.apt === "G" ? -180 : 0;
        return offScore(p) + ef.fld * defWeight + noAptPen;
      };
      return scorePos(b) - scorePos(a);
    });
    const pick = cands[0];
    usedIds.add(pick.id);
    usedPos.add(pos);
    chosen.push({ player: pick, pos });
  });

  const unlocked = chosen.filter(c => !Object.values(lockedMap).some(l => l.id === c.player.id));
  const result = new Array(9).fill(null);
  Object.keys(lockedMap).forEach(idx => {
    const l = lockedMap[idx];
    result[Number(idx)] = { id: l.id, pos: l.pos };
  });

  const takeBest = (fn) => {
    if (!unlocked.length) return null;
    unlocked.sort((a, b) => fn(b.player) - fn(a.player));
    const item = unlocked.shift();
    return { id: item.player.id, pos: item.pos };
  };

  if (!result[1]) result[1] = takeBest(offScore);
  if (!result[0]) result[0] = takeBest(obpScore);
  if (!result[3]) result[3] = takeBest(p => p.pw * 1.45 + p.mt * 0.85 + (p.toku.includes("チャンスA") ? 12 : 0));
  if (!result[2]) result[2] = takeBest(offScore);
  for (let i = 0; i < 9; i++) {
    if (!result[i]) result[i] = takeBest(offScore);
  }
  return result.filter(Boolean);
}

// 厳格6人先発ローテーション構築
function buildRotation6(teamPlayers) {
  const sps = teamPlayers.filter(p => p.isPit && p.is1Gun && !p.isIkusei && p.role === "SP");
  const pool = sps.length >= 6 ? sps : teamPlayers.filter(p => p.isPit && !p.isIkusei);
  pool.sort((a, b) => (b.vel + b.ctrl + b.stam) - (a.vel + a.ctrl + a.stam));
  return pool.slice(0, 6).map(p => p.id);
}

// 143試合 NPB正規12球場スケジュール生成
function generateNPBSchedule(year) {
  const cTeams = TEAMS_META.filter(t => t.lg === "C").map(t => t.id);
  const pTeams = TEAMS_META.filter(t => t.lg === "P").map(t => t.id);
  const isOlympicYear = (year % 4 === 0);

  const startDate = new Date(year, 2, 27);
  const days = [];
  let cur = new Date(startDate);

  const seriesQueue = [];
  const cPairs = [[0,1],[2,3],[4,5], [0,2],[1,4],[3,5], [0,3],[1,5],[2,4], [0,4],[1,3],[2,5], [0,5],[1,2],[3,4]];
  for (let round = 0; round < 8; round++) {
    for (let s = 0; s < 5; s++) {
      const grp = [];
      for (let k = 0; k < 3; k++) {
        const [a, b] = cPairs[s * 3 + k];
        const flip = (round % 2 === 1);
        grp.push({ a: flip ? cTeams[b] : cTeams[a], h: flip ? cTeams[a] : cTeams[b], type: "LG" });
        grp.push({ a: flip ? pTeams[b] : pTeams[a], h: flip ? pTeams[a] : pTeams[b], type: "LG" });
      }
      seriesQueue.push({ len: (round === 7 && s >= 3) ? 2 : 3, games: grp });
    }
  }

  // セ・パ交流戦（18試合）
  const interSeries = [];
  for (let s = 0; s < 6; s++) {
    const grp = [];
    for (let i = 0; i < 6; i++) {
      const ct = cTeams[i], pt = pTeams[(i + s) % 6];
      const flip = (s % 2 === 1);
      grp.push({ a: flip ? pt : ct, h: flip ? ct : pt, type: "IL" });
    }
    interSeries.push({ len: 3, games: grp });
  }
  seriesQueue.splice(17, 0, ...interSeries);

  let sqIdx = 0, sqDay = 0;
  let allStarDone = false, olyDone = false;

  while (sqIdx < seriesQueue.length) {
    const m = cur.getMonth() + 1;
    const d = cur.getDate();
    const dow = cur.getDay();
    const iso = `${year}/${String(m).padStart(2,"0")}/${String(d).padStart(2,"0")}`;
    const dowJa = ["日","月","火","水","木","金","土"][dow];

    if (isOlympicYear && ((m === 7 && d >= 19) || (m === 8 && d <= 12))) {
      days.push({ date: iso, dow: dowJa, isOff: true, event: (!olyDone && m === 7 && d === 24) ? "OLYMPIC" : "OLY_BREAK", games: [] });
      if (m === 7 && d === 24) olyDone = true;
      cur.setDate(cur.getDate() + 1);
      continue;
    }

    if (!allStarDone && m === 7 && d >= 15 && d <= 18) {
      days.push({ date: iso, dow: dowJa, isOff: true, event: d === 16 ? "ALLSTAR" : "AS_BREAK", games: [] });
      if (d === 18) allStarDone = true;
      cur.setDate(cur.getDate() + 1);
      continue;
    }

    if (dow === 1) {
      days.push({ date: iso, dow: dowJa, isOff: true, event: null, games: [] });
      cur.setDate(cur.getDate() + 1);
      continue;
    }

    const curSer = seriesQueue[sqIdx];
    const dayGames = curSer.games.map(g => {
      const hMeta = TEAMS_META.find(t => t.id === g.h);
      return { a: g.a, h: g.h, type: g.type, stadium: hMeta.stadium, played: false, aR: 0, hR: 0 };
    });
    days.push({ date: iso, dow: dowJa, isOff: false, event: null, games: dayGames });

    sqDay++;
    if (sqDay >= curSer.len) { sqIdx++; sqDay = 0; }
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

function getDefBucket(p, pos) {
  if (!p) return { inn: 0, po: 0, a: 0, e: 0, rngR: 0, errR: 0, dpr: 0, arm: 0, frm: 0, blk: 0 };
  if (!p.stats.defByPos[pos]) {
    p.stats.defByPos[pos] = { inn: 0, po: 0, a: 0, e: 0, rngR: 0, errR: 0, dpr: 0, arm: 0, frm: 0, blk: 0 };
  }
  return p.stats.defByPos[pos];
}

function pickDynamicPitch(pit, balls, strikes, batter) {
  const list = pit.pitches;
  if (!list || !list.length) return { name: "ストレート", vel: 72, ctrl: pit.ctrl || 60, lv: 3 };
  const weights = list.map((pt, idx) => {
    let w = idx === 0 ? 44 : (14 + pt.lv * 4);
    if (balls >= 2 && strikes < 2) w *= (idx === 0 ? 1.55 : 0.72);
    if (strikes === 2) w *= (idx === 0 ? 0.65 : (pt.dir === "D" ? 1.65 : 1.3));
    if (batter && batter.pw >= 80 && idx > 0) w *= 1.15;
    return Math.max(4, w);
  });
  const total = weights.reduce((s, x) => s + x, 0);
  let r = Math.random() * total;
  for (let i = 0; i < list.length; i++) {
    r -= weights[i];
    if (r <= 0) return list[i];
  }
  return list[0];
}

// 1試合シミュレーション（守位空值防呆・継投ポインタ修正版）
function simulateGame(game, state, forcedSpId = null) {
  const getTeamBats = (tid) => {
    const tObj = state.teams[tid];
    let list = tObj.lineup.map(slot => ({
      p: state.players.find(x => x.id === slot.id),
      pos: slot.pos
    })).filter(x => x.p);
    // 万が一9人未満なら自動補完
    if (list.length < 9) {
      tObj.lineup = buildSabermetricLineup(state.players.filter(x => x.teamId === tid));
      list = tObj.lineup.map(slot => ({
        p: state.players.find(x => x.id === slot.id),
        pos: slot.pos
      })).filter(x => x.p);
    }
    return list;
  };

  const pickSP = (tid, forceId) => {
    const tObj = state.teams[tid];
    if (forceId) {
      const fp = state.players.find(x => x.id === forceId);
      if (fp) return fp;
    }
    const rot = tObj.rotation6;
    for (let k = 0; k < rot.length; k++) {
      const idx = (tObj.rotPtr + k) % rot.length;
      const cand = state.players.find(x => x.id === rot[idx]);
      if (cand && cand.restDays >= (tObj.tactics.rotInterval - 1)) {
        tObj.rotPtr = (idx + 1) % rot.length;
        return cand;
      }
    }
    const fb = state.players.find(x => x.id === rot[tObj.rotPtr % Math.max(1, rot.length)]) ||
               state.players.find(x => x.teamId === tid && x.isPit);
    tObj.rotPtr = (tObj.rotPtr + 1) % Math.max(1, rot.length);
    return fb;
  };

  const pickReliever = (tid, inning, diff, usedIds) => {
    const tObj = state.teams[tid];
    const no3 = tObj.tactics.no3Consec;
    const rps = state.players.filter(x => x.teamId === tid && x.isPit && x.is1Gun && !x.isIkusei && x.role !== "SP" && !usedIds.has(x.id));
    const avail = rps.filter(x => {
      if (no3 && x.recentPitches[0] > 0 && x.recentPitches[1] > 0) return false;
      return x.curStam >= 14;
    });
    const pool = avail.length ? avail : rps;
    if (!pool.length) return null;

    if (inning >= 9 && diff > 0 && diff <= 3) {
      const cl = pool.find(x => x.role === "CL");
      if (cl) return cl;
    }
    if (inning >= 7 && diff >= 0 && diff <= 4) {
      const su = pool.find(x => x.role === "SU");
      if (su) return su;
    }
    return pool.sort((a, b) => b.curStam - a.curStam)[0];
  };

  const aBats = getTeamBats(game.a);
  const hBats = getTeamBats(game.h);
  const aSP = pickSP(game.a, game.a === state.myTeam ? forcedSpId : null);
  const hSP = pickSP(game.h, game.h === state.myTeam ? forcedSpId : null);

  const box = {
    aLine: [], hLine: [], aR: 0, hR: 0, aH: 0, hH: 0, aE: 0, hE: 0,
    aBat: aBats.map(b => ({ id: b.p.id, name: b.p.name, pos: b.pos, ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, so: 0 })),
    hBat: hBats.map(b => ({ id: b.p.id, name: b.p.name, pos: b.pos, ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, so: 0 })),
    aPit: [], hPit: [], hrLog: []
  };

  aBats.forEach(b => b.p.stats.g++);
  hBats.forEach(b => b.p.stats.g++);

  const initPitBox = (p, isStart) => {
    p.stats.pg++;
    if (isStart) { p.stats.gs++; p.restDays = 0; }
    return { p, id: p.id, name: p.name, outs: 0, h: 0, hr: 0, bb: 0, so: 0, er: 0, pitches: 0, dec: "" };
  };

  const aUsedP = new Set([aSP.id]);
  const hUsedP = new Set([hSP.id]);
  let aCurP = initPitBox(aSP, true);
  let hCurP = initPitBox(hSP, true);
  box.aPit.push(aCurP);
  box.hPit.push(hCurP);

  let aIdx = 0, hIdx = 0;

  const playHalf = (offTid, defTid, offBats, defBats, offBoxBat, startPitObj, usedPSet, pitBoxArr, inning, isBottom) => {
    let outs = 0, runs = 0;
    let bases = [null, null, null];
    let curPitObj = startPitObj;
    const defTactics = state.teams[defTid].tactics;
    const offTactics = state.teams[offTid].tactics;

    const defMap = {};
    defBats.forEach(b => { defMap[b.pos] = b.p; });
    const fallbackDef = defBats[0].p;
    const catcher = defMap["C"] || fallbackDef;

    while (outs < 3) {
      // 継投チェック（戻り値で正しく参照更新）
      const pitNow = curPitObj.p;
      const limitP = defTactics.pitPlan === "ACE" ? 116 : defTactics.pitPlan === "EARLY" ? 86 : 100;
      const needHook = (pitNow.role === "SP" && (curPitObj.pitches >= limitP || pitNow.curStam <= pitNow.stam * 0.22 || curPitObj.er >= 6)) ||
                       (pitNow.role !== "SP" && (curPitObj.pitches >= 26 || curPitObj.outs >= 3));
      if (needHook) {
        const diff = isBottom ? (box.hR - box.aR) : (box.aR - box.hR);
        const nxt = pickReliever(defTid, inning, -diff, usedPSet);
        if (nxt) {
          usedPSet.add(nxt.id);
          curPitObj = initPitBox(nxt, false);
          pitBoxArr.push(curPitObj);
        }
      }

      const pit = curPitObj.p;
      const bIdx = isBottom ? (hIdx % offBats.length) : (aIdx % offBats.length);
      if (isBottom) hIdx++; else aIdx++;
      const batSlot = offBats[bIdx];
      const bat = batSlot.p;
      const bRow = offBoxBat[bIdx];

      // 盗塁試行
      if (bases[0] && !bases[1] && outs < 2) {
        const rnr = bases[0];
        const stProb = (rnr.sp >= 76 ? 0.13 : rnr.sp >= 68 ? 0.04 : 0.005) *
          (offTactics.steal === "HIGH" ? 1.5 : offTactics.steal === "LOW" ? 0.5 : 1.0);
        if (Math.random() < stProb) {
          const succP = Math.min(0.90, Math.max(0.45, 0.70 + (rnr.sp - catcher.arm) * 0.005 + (rnr.toku.includes("盗塁A") ? 0.1 : 0)));
          if (Math.random() < succP) {
            rnr.stats.sb++;
            bases[1] = rnr; bases[0] = null;
          } else {
            rnr.stats.cs++;
            bases[0] = null; outs++;
            curPitObj.outs++; pit.stats.outs++;
            getDefBucket(catcher, "C").a++;
            if (outs >= 3) break;
          }
        }
      }

      const risp = !!(bases[1] || bases[2]);
      const pMod = getCondMod(pit) + (risp && pit.toku.includes("対ピンチA") ? 10 : risp && pit.toku.includes("対ピンチB") ? 5 : 0);
      const bMod = getCondMod(bat) + (risp && bat.toku.includes("チャンスA") ? 10 : risp && bat.toku.includes("チャンスB") ? 5 : risp && bat.toku.includes("チャンスF") ? -7 : 0);

      const balls = Math.floor(Math.random() * 4);
      const strikes = Math.floor(Math.random() * 3);
      const pitch = pickDynamicPitch(pit, balls, strikes, bat);
      const pitchesInPA = 2 + balls + strikes;
      curPitObj.pitches += pitchesInPA;
      pit.stats.pitchesThrown += pitchesInPA;
      pit.curStam = Math.max(0, pit.curStam - pitchesInPA * 0.62);

      if (!pit.stats.pitchLog[pitch.name]) pit.stats.pitchLog[pitch.name] = { n: 0, ab: 0, h: 0, whiff: 0 };
      pit.stats.pitchLog[pitch.name].n += pitchesInPA;

      const cFrmVal = catcher.frm || 68;
      const cFrmDelta = (cFrmVal - 68) * 0.0018;
      if (Math.random() < 0.35) {
        getDefBucket(catcher, "C").frm += (cFrmVal - 68) * 0.0022;
      }
      if ((bases[0] || bases[1] || bases[2]) && Math.random() < 0.05) {
        getDefBucket(catcher, "C").blk += ((catcher.err || 68) - 68) * 0.004;
      }

      bat.stats.pa++;

      // 1) 四死球
      const bbRate = Math.min(0.22, Math.max(0.025,
        0.078 + ((bat.eye || 60) - pit.ctrl) * 0.0014 - cFrmDelta +
        (bat.toku.includes("選球眼") ? 0.032 : 0) + (pit.toku.includes("精密機械") ? -0.025 : 0) + (pit.toku.includes("四球") ? 0.028 : 0)
      ));
      if (Math.random() < bbRate) {
        bat.stats.bb++; bRow.bb++;
        pit.stats.bba++; curPitObj.bb++;
        if (bases[0] && bases[1] && bases[2]) {
          runs++; bases[2].stats.r++; bat.stats.rbi++; bRow.rbi++; pit.stats.er++; curPitObj.er++;
        }
        if (bases[0] && bases[1]) bases[2] = bases[1];
        if (bases[0]) bases[1] = bases[0];
        bases[0] = bat;
        continue;
      }

      // 2) 三振
      const kRate = Math.min(0.42, Math.max(0.07,
        0.195 + (pitch.vel + pMod * 0.6 - bat.mt - bMod * 0.5) * 0.0022 + cFrmDelta +
        (pit.toku.includes("ドクターK") ? 0.05 : pit.toku.includes("奪三振") ? 0.028 : 0) +
        (bat.toku.includes("三振") ? 0.045 : 0)
      ));
      bat.stats.ab++; bRow.ab++;
      pit.stats.pitchLog[pitch.name].ab++;

      if (Math.random() < kRate) {
        bat.stats.so++; bRow.so++;
        pit.stats.soa++; curPitObj.so++;
        pit.stats.pitchLog[pitch.name].whiff++;
        outs++; curPitObj.outs++; pit.stats.outs++;
        getDefBucket(catcher, "C").po++;
        continue;
      }

      // 3) 本塁打
      const hrRate = Math.min(0.11, Math.max(0.003,
        0.023 + (bat.pw + bMod * 0.6 - pitch.vel - pMod * 0.5) * 0.00075 +
        (bat.tr >= 4 ? 0.012 : bat.tr === 1 ? -0.012 : 0) +
        (bat.toku.includes("アーチスト") ? 0.018 : bat.toku.includes("パワーヒッター") ? 0.010 : 0) +
        (pit.toku.includes("重い球") ? -0.007 : 0) + (pit.toku.includes("一発") ? 0.011 : 0)
      ));
      if (Math.random() < hrRate) {
        bat.stats.h++; bat.stats.hr++; bRow.h++; bRow.hr++;
        pit.stats.ha++; pit.stats.hra++; curPitObj.h++; curPitObj.hr++;
        pit.stats.pitchLog[pitch.name].h++;
        if (isBottom) box.hH++; else box.aH++;
        let rScored = 1;
        bases.forEach(r => { if (r) { r.stats.r++; rScored++; } });
        bat.stats.r++;
        bat.stats.rbi += rScored; bRow.rbi += rScored;
        runs += rScored; pit.stats.er += rScored; curPitObj.er += rScored;
        bases = [null, null, null];
        box.hrLog.push(`${bat.name}(${inning}回)`);
        continue;
      }

      // 4) インプレー打球（守位空値完全防呆）
      const hitPosPool = ["1B", "2B", "3B", "SS", "SS", "2B", "LF", "CF", "CF", "RF"];
      const zonePos = hitPosPool[Math.floor(Math.random() * hitPosPool.length)];
      const fielder = defMap[zonePos] || fallbackDef;
      const ef = getEffectiveFielding(fielder, zonePos);
      const defBkt = getDefBucket(fielder, zonePos);

      const baseBipHitP = Math.min(0.42, Math.max(0.18,
        0.295 + (bat.mt + bMod * 0.65 - pitch.vel * 0.55 - pMod * 0.4) * 0.0018 +
        (bat.toku.includes("安打製造機") ? 0.032 : bat.toku.includes("アベレージヒッター") ? 0.018 : 0)
      ));
      const rngShift = (ef.fld - 68 + (fielder.toku.includes("守備職人") ? 6 : 0)) * 0.0022;
      const actHitP = Math.min(0.48, Math.max(0.14, baseBipHitP - rngShift));

      const isHit = Math.random() < actHitP;
      if (!isHit) {
        const avgErrP = 0.016;
        const actErrP = Math.max(0.003, avgErrP - (ef.err - 68) * 0.00055);
        if (Math.random() < actErrP) {
          defBkt.e++;
          defBkt.errR -= 0.48;
          if (isBottom) box.aE++; else box.hE++;
          if (bases[2]) { runs++; bases[2].stats.r++; }
          bases[2] = bases[1]; bases[1] = bases[0]; bases[0] = bat;
          continue;
        } else {
          defBkt.errR += avgErrP * 0.48;
        }

        defBkt.rngR += rngShift * 0.58;
        defBkt.po++;
        outs++; curPitObj.outs++; pit.stats.outs++;

        if (bases[0] && outs < 3 && (zonePos === "SS" || zonePos === "2B" || zonePos === "3B")) {
          const avgDP = 0.36;
          const actDP = Math.min(0.60, Math.max(0.15, avgDP + (ef.fld - 68) * 0.003 + (bat.toku.includes("併殺") ? 0.08 : 0)));
          if (Math.random() < actDP) {
            outs++; curPitObj.outs++; pit.stats.outs++;
            bat.stats.gdp++;
            bases[0] = null;
            defBkt.dpr += (1 - avgDP) * 0.38;
          } else {
            defBkt.dpr -= avgDP * 0.38;
          }
        }
      } else {
        defBkt.rngR += rngShift * 0.58;
        bat.stats.h++; bRow.h++;
        pit.stats.ha++; curPitObj.h++;
        pit.stats.pitchLog[pitch.name].h++;
        if (isBottom) box.hH++; else box.aH++;

        const xbhRoll = Math.random();
        const is3B = xbhRoll < (0.012 + (bat.sp >= 80 ? 0.015 : 0));
        const is2B = !is3B && xbhRoll < (0.18 + (bat.pw - 55) * 0.002);

        let rScored = 0;
        if (is3B) {
          bat.stats.b3++;
          bases.forEach(r => { if (r) { r.stats.r++; rScored++; } });
          bases = [null, null, bat];
        } else if (is2B) {
          bat.stats.b2++;
          if (bases[2]) { bases[2].stats.r++; rScored++; }
          if (bases[1]) { bases[1].stats.r++; rScored++; }
          bases[2] = bases[0]; bases[1] = bat; bases[0] = null;
        } else {
          if (bases[2]) { bases[2].stats.r++; rScored++; bases[2] = null; }
          if (bases[1]) {
            const isOF = (zonePos === "LF" || zonePos === "CF" || zonePos === "RF");
            const armEff = isOF ? (ef.arm + (fielder.toku.includes("レーザービーム") ? 10 : 0) - 68) : 0;
            const scoreP = Math.min(0.85, Math.max(0.30, 0.58 - armEff * 0.004 + (bases[1].sp - 65) * 0.003));
            if (Math.random() < scoreP) {
              bases[1].stats.r++; rScored++;
              if (isOF) defBkt.arm -= 0.08 * (armEff < 0 ? 1.2 : 0.6);
            } else {
              bases[2] = bases[1];
              if (isOF) defBkt.arm += 0.08 * (armEff > 0 ? 1.2 : 0.6);
            }
            bases[1] = null;
          }
          bases[1] = bases[0]; bases[0] = bat;
        }
        if (rScored > 0) {
          runs += rScored; bat.stats.rbi += rScored; bRow.rbi += rScored;
          pit.stats.er += rScored; curPitObj.er += rScored;
        }
      }
    }

    defBats.forEach(b => { getDefBucket(b.p, b.pos).inn += 1; });
    return { runs, curPitObj };
  };

  for (let inn = 1; inn <= 12; inn++) {
    const top = playHalf(game.a, game.h, aBats, hBats, box.aBat, hCurP, hUsedP, box.hPit, inn, false);
    box.aLine.push(top.runs); box.aR += top.runs; hCurP = top.curPitObj;

    if (inn >= 9 && box.hR > box.aR) {
      box.hLine.push("X");
      break;
    }
    const bot = playHalf(game.h, game.a, hBats, aBats, box.hBat, aCurP, aUsedP, box.aPit, inn, true);
    box.hLine.push(bot.runs); box.hR += bot.runs; aCurP = bot.curPitObj;
    if (inn >= 9 && box.aR !== box.hR) break;
  }

  if (box.aR !== box.hR) {
    const aWon = box.aR > box.hR;
    const winPits = aWon ? box.aPit : box.hPit;
    const losePits = aWon ? box.hPit : box.aPit;
    const wp = (winPits[0].outs >= 15) ? winPits[0] : (winPits[1] || winPits[0]);
    wp.p.stats.w++; wp.dec = "勝";
    const lp = losePits[losePits.length - 1];
    lp.p.stats.l++; lp.dec = "敗";
    const lastW = winPits[winPits.length - 1];
    if (lastW !== wp && Math.abs(box.aR - box.hR) <= 3) {
      lastW.p.stats.sv++; lastW.dec = "S";
    }
    const wt = state.teams[aWon ? game.a : game.h];
    const lt = state.teams[aWon ? game.h : game.a];
    wt.w++; lt.l++;
    wt.recent.unshift("○"); if (wt.recent.length > 5) wt.recent.pop();
    lt.recent.unshift("●"); if (lt.recent.length > 5) lt.recent.pop();
  } else {
    state.teams[game.a].d++; state.teams[game.h].d++;
    state.teams[game.a].recent.unshift("△"); if (state.teams[game.a].recent.length > 5) state.teams[game.a].recent.pop();
    state.teams[game.h].recent.unshift("△"); if (state.teams[game.h].recent.length > 5) state.teams[game.h].recent.pop();
  }

  game.played = true; game.aR = box.aR; game.hR = box.hR;

  [...box.aBat, ...box.hBat].forEach(r => {
    const p = state.players.find(x => x.id === r.id);
    if (!p) return;
    if (r.h >= 1) { p.streakHit++; p.streakNoHit = 0; }
    else if (r.ab >= 3) { p.streakNoHit += r.ab; p.streakHit = 0; }
    if (r.h >= 3 && r.rbi >= 3 && p.status !== "NORI") {
      p.status = "NORI"; p.statusDays = 10; p.cond = 5;
      if (p.teamId === state.myTeam) state.news = `🔥 ${p.name}が猛打賞の活躍で「ノリノリ」状態に突入！`;
    } else if (p.streakNoHit >= 16 && p.status !== "SLUMP") {
      p.status = "SLUMP"; p.statusDays = 10; p.cond = 1;
      if (p.teamId === state.myTeam) state.news = `🌀 ${p.name}が深刻な打撃不振で「スランプ」に陥りました...`;
    }
  });

  [...box.aPit, ...box.hPit].forEach(r => {
    r.p.recentPitches.unshift(r.pitches);
    if (r.p.recentPitches.length > 3) r.p.recentPitches.pop();
  });

  return box;
}

function advanceDailyUpdates(state, isOffDay) {
  const myTeam = state.teams[state.myTeam];
  const fac = myTeam.facilities;

  state.players.forEach(p => {
    if (p.isPit) {
      p.restDays++;
      const medBonus = (p.teamId === state.myTeam) ? fac.medical * 2.5 : 4;
      const recAmt = (p.role === "SP" ? 17 : 22) + medBonus;
      p.curStam = Math.min(p.stam, p.curStam + recAmt);
      if (isOffDay) {
        p.recentPitches.unshift(0);
        if (p.recentPitches.length > 3) p.recentPitches.pop();
      }
    }

    if (p.statusDays > 0) {
      p.statusDays--;
      if (p.statusDays <= 0) {
        p.status = null;
        p.cond = 3;
      }
    } else {
      if (!p.isPit && p.stats.pa >= 110 && (p.stats.h / Math.max(1, p.stats.ab)) < 0.185 && p.mt >= 58) {
        p.status = "FUSHIN"; p.statusDays = 14;
      } else if (p.isPit && p.stats.outs >= 90 && (p.stats.er * 27 / p.stats.outs) > 5.80 && p.ctrl >= 60) {
        p.status = "FUSHIN"; p.statusDays = 14;
      }

      const chProb = isOffDay ? 0.45 : 0.22;
      if (Math.random() < chProb) {
        const step = Math.random() < 0.5 ? 1 : -1;
        if (p.toku.includes("調子極端")) p.cond = Math.random() < 0.5 ? 5 : 1;
        else if (p.toku.includes("調子安定")) p.cond = Math.max(3, Math.min(5, p.cond + step));
        else p.cond = Math.max(1, Math.min(5, p.cond + step));
      }
    }

    const trainRate = (p.teamId === state.myTeam ? (1 + fac.training * 0.18) : 1.1) * (p.isFocus ? 1.8 : 1.0);
    if (p.age <= 29 || p.status === "FUSHIN") {
      p.trainProg += 3.2 * trainRate;
      if (p.trainProg >= 100) {
        p.trainProg = 0;
        if (p.status === "FUSHIN") {
          p.status = null; p.statusDays = 0;
        } else if (!p.isPit) {
          const k = (p.trainMenu === "AUTO" || !["mt","pw","sp","arm","fld","err"].includes(p.trainMenu)) ? "mt" : p.trainMenu;
          p[k] = Math.min(99, p[k] + 1);
        } else {
          const k = (p.trainMenu === "AUTO" || !["vel","ctrl","stam"].includes(p.trainMenu)) ? "ctrl" : p.trainMenu;
          p[k] = Math.min(k === "vel" ? 165 : 99, p[k] + 1);
        }
      }
    }
  });
}

// =========================================================================
// 公式標準 セイバーメトリクス ＆ リアルWAR 計算エンジン
// =========================================================================
function calcBatterSaber(p) {
  const s = p.stats;
  const ab = s.ab, pa = s.pa;
  const avg = ab > 0 ? s.h / ab : 0;
  const obp = pa > 0 ? (s.h + s.bb + s.hbp) / pa : 0;
  const s1 = s.h - s.b2 - s.b3 - s.hr;
  const tb = s1 + s.b2 * 2 + s.b3 * 3 + s.hr * 4;
  const slg = ab > 0 ? tb / ab : 0;
  const ops = obp + slg;

  const woba = pa > 0 ? (0.69 * s.bb + 0.72 * s.hbp + 0.88 * s1 + 1.24 * s.b2 + 1.56 * s.b3 + 1.95 * s.hr) / pa : 0;
  const lgWoba = 0.308, wobaScale = 1.24;
  const wRAA = pa > 0 ? ((woba - lgWoba) / wobaScale) * pa : 0;
  const wRCplus = pa > 0 ? Math.round(((wRAA / pa + 0.115) / 0.115) * 100) : 100;
  const bsr = s.sb * 0.20 - s.cs * 0.45;

  let tzrTotal = 0, posAdjTotal = 0, totalInn = 0;
  Object.keys(s.defByPos).forEach(pos => {
    const d = s.defByPos[pos];
    totalInn += d.inn;
    const tzrPos = (pos === "DH") ? 0 : (d.rngR + d.errR + d.dpr + d.arm + d.frm + d.blk);
    tzrTotal += tzrPos;
    posAdjTotal += (POS_ADJ_1350[pos] || 0) * (d.inn / 1350);
  });
  const def = tzrTotal + posAdjTotal;
  const repl = (pa / 600) * 20.0;
  const war = pa > 0 ? (wRAA + bsr + def + repl) / 9.6 : 0;

  return { avg, obp, slg, ops, woba, wRAA, wRCplus, bsr, tzr: tzrTotal, posAdj: posAdjTotal, def, war, totalInn };
}

function calcPitcherSaber(p) {
  const s = p.stats;
  const ip = s.outs / 3;
  const era = ip > 0 ? (s.er * 9) / ip : 0;
  const whip = ip > 0 ? (s.ha + s.bba) / ip : 0;
  const k9 = ip > 0 ? (s.soa * 9) / ip : 0;
  const bb9 = ip > 0 ? (s.bba * 9) / ip : 0;
  const fip = ip > 0 ? ((13 * s.hra + 3 * (s.bba + s.hbpa) - 2 * s.soa) / ip) + 3.10 : 0;
  const levBonus = (p.role === "CL") ? 1.25 : (p.role === "SU") ? 1.12 : 1.0;
  const war = ip > 0 ? (((4.35 - fip) * (ip / 9)) / 9.6) * levBonus : 0;
  return { ip, era, whip, k9, bb9, fip, war };
}
