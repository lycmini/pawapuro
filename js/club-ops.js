/* =========================================================
 * js/club-ops.js
 * 球團經營與財務模組 (PawaClubOps)：
 * - 主場觀眾動員、門票/周邊/轉播/贊助收支
 * - 球團資金、票價策略、設施升級、月度財務帳本
 * ========================================================= */
(function (global) {
  'use strict';

  const D = () => global.PawaData;

  const STADIUM_CAPACITY = {
    G: 43500, T: 47000, DB: 34000, C: 33000, S: 30900, D: 36600,
    H: 40000, F: 35000, M: 30000, E: 31200, Bs: 36200, L: 31500
  };

  function createEmptyFinance(roster) {
    const payroll = (roster || []).reduce((s, p) => s + (p.salary || 0), 0);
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
    const ticketRev = Math.round((attendance * fin.ticketPrice) / 10000);
    const merchRev = Math.round((attendance * (680 + fin.fanPopularity * 8)) / 10000);
    const opCost = Math.round(2800 + fin.facilityLevel.stadium * 450);

    fin.attendanceTotal += attendance;
    fin.homeGamesPlayed += 1;
    fin.revenue.ticket += ticketRev;
    fin.revenue.merch += merchRev;
    fin.expenses.operations += opCost;
    fin.funds += (ticketRev + merchRev - opCost);

    if (gameRes.winnerId === homeTeam.id) {
      fin.fanPopularity = D().clamp(fin.fanPopularity + (Math.random() < 0.35 ? 1 : 0), 30, 100);
      fin.ownerRating = D().clamp(fin.ownerRating + (Math.random() < 0.28 ? 1 : 0), 20, 100);
    } else if (gameRes.winnerId === awayTeam.id) {
      fin.fanPopularity = D().clamp(fin.fanPopularity - (Math.random() < 0.25 ? 1 : 0), 30, 100);
      fin.ownerRating = D().clamp(fin.ownerRating - (Math.random() < 0.22 ? 1 : 0), 20, 100);
    }
  }

  function recordMonthlyLedger(state, monthLabel) {
    Object.values(state.teams).forEach((t) => {
      const f = t.finance;
      if (!f) return;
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

  function spendFunds(state, amount) {
    const fin = state.teams[state.userTeamId].finance;
    if (fin.funds < amount) {
      alert(`球團資金不足！（需要 ${amount.toLocaleString()} P，目前 ${fin.funds.toLocaleString()} P）`);
      return false;
    }
    fin.funds -= amount;
    state.funds = fin.funds;
    return true;
  }

  function upgradeFacility(state, key) {
    const fin = state.teams[state.userTeamId].finance;
    const cur = fin.facilityLevel[key] || 1;
    if (cur >= 5) {
      alert('此設施已達最高等級 Lv.5！');
      return false;
    }
    const cost = cur * 85000;
    if (!spendFunds(state, cost)) return false;
    fin.facilityLevel[key] = cur + 1;
    fin.expenses.facility += cost;
    fin.fanPopularity = D().clamp(fin.fanPopularity + 4, 30, 100);
    return cur + 1;
  }

  function adjustTicketPrice(state, delta) {
    const fin = state.teams[state.userTeamId].finance;
    fin.ticketPrice = D().clamp(fin.ticketPrice + delta, 2200, 6500);
    return fin.ticketPrice;
  }

  global.PawaClubOps = {
    STADIUM_CAPACITY,
    createEmptyFinance,
    processHomeGameFinance,
    recordMonthlyLedger,
    spendFunds,
    upgradeFacility,
    adjustTicketPrice
  };
})(window);
