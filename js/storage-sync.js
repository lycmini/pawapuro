/* =========================================================
 * js/storage-sync.js
 * 存檔與同步模組 (PawaStorageSync)：
 * - localStorage 本機存取與版本遷移
 * - JSON 檔案匯出／匯入
 * - 外部同步介面鉤子（setSyncAdapter / syncNow）
 * ========================================================= */
(function (global) {
  'use strict';

  const SAVE_KEY = 'PAWA_PROSPI_SAVE_V3';
  const LEGACY_KEYS = ['PAWA_PROSPI_SAVE_V2', 'PAWA_PROSPI_SAVE_V1'];
  let externalAdapter = null;

  function migrateState(parsed, helpers = {}) {
    if (!parsed || !parsed.teams) return null;
    Object.values(parsed.teams).forEach((t) => {
      if (!t.interleagueRecord) t.interleagueRecord = { w: 0, l: 0, d: 0 };
      if (!t.vsRecord && typeof helpers.createVsRecordMap === 'function') {
        t.vsRecord = helpers.createVsRecordMap();
      }
      if (!t.finance && global.PawaClubOps) {
        t.finance = global.PawaClubOps.createEmptyFinance(t.roster || []);
      }
      (t.roster || []).forEach((p) => {
        if (global.PawaData?.migratePlayerSchema) global.PawaData.migratePlayerSchema(p);
      });
      if (global.PawaSim?.ensureTeamLineups) {
        global.PawaSim.ensureTeamLineups(t);
      }
    });

    if (!parsed.foreignScouting && global.PawaScoutingDraft) {
      parsed.foreignScouting = { region: 'ALL', candidates: global.PawaScoutingDraft.buildForeignScoutPool('ALL') };
    }
    if (!parsed.freeAgents && global.PawaScoutingDraft) {
      parsed.freeAgents = global.PawaScoutingDraft.buildFreeAgentMarket();
    }
    if (!parsed.coaches || !parsed.coaches.length) {
      parsed.coaches = typeof helpers.buildDefaultCoaches === 'function' ? helpers.buildDefaultCoaches() : [];
    }
    if (!parsed.history) {
      parsed.history = { champions: [], awardsByYear: [], hallOfFame: [], playerAlbum: [] };
    }
    if (!parsed.teamSettings) {
      parsed.teamSettings = { buntFreq: '標準', stealFreq: '標準', pitcherHook: '標準', pinchHit: '標準' };
    }
    if (!parsed.recordsUI) {
      parsed.recordsUI = { kind: 'batter', league: 'ALL', mode: 'detail', sortKey: 'avg', subView: 'hub' };
    }
    if (!parsed.tradeUI) {
      parsed.tradeUI = { partnerId: 'H', offerIds: [], wantIds: [], offerFunds: 0, wantFunds: 0 };
    }
    parsed.isSimulating = false;
    parsed.funds = parsed.teams[parsed.userTeamId]?.finance?.funds ?? parsed.funds ?? 9850000;
    return parsed;
  }

  function saveLocal(state) {
    try {
      if (state?.teams?.[state.userTeamId]?.finance) {
        state.teams[state.userTeamId].finance.funds = state.funds;
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      return { ok: true, mode: 'local' };
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  function loadLocal(helpers = {}) {
    try {
      let raw = localStorage.getItem(SAVE_KEY);
      if (!raw) {
        for (const k of LEGACY_KEYS) {
          raw = localStorage.getItem(k);
          if (raw) break;
        }
      }
      if (!raw) return null;
      return migrateState(JSON.parse(raw), helpers);
    } catch (err) {
      return null;
    }
  }

  function exportJSON(state) {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `npb_pennant_${state.year}_${state.userTeamId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJSONFile(file, helpers, onDone, onError) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const loaded = migrateState(JSON.parse(reader.result), helpers);
        if (!loaded) throw new Error('Invalid save schema');
        if (typeof onDone === 'function') onDone(loaded);
      } catch (err) {
        if (typeof onError === 'function') onError(err);
      }
    };
    reader.readAsText(file);
  }

  // 供外部同步或雲端連線轉接器掛載使用
  function setSyncAdapter(adapter) {
    externalAdapter = adapter || null;
  }

  async function syncNow(state) {
    saveLocal(state);
    if (externalAdapter && typeof externalAdapter.push === 'function') {
      return await externalAdapter.push(state);
    }
    return { ok: true, mode: 'local-only' };
  }

  global.PawaStorageSync = {
    SAVE_KEY,
    migrateState,
    saveLocal,
    loadLocal,
    exportJSON,
    importJSONFile,
    setSyncAdapter,
    syncNow
  };
})(window);
