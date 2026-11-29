/**
 * js/app.js
 * 主控流程 / 事件委派 / 早送り迴圈與自動煞車 / 2P 跨手機同步串接
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  let gameState = null;
  let ffTimer = null;
  let ffRemainingDays = 0;

  const mpSync = new PawaSim.StorageSync.MultiplayerSync();

  const uiState = {
    tab: 'home',
    isFastForwarding: false,
    rosterScope: null,
    rosterStatus: 'ALL',
    rosterPos: 'ALL',
    tradeTargetTeamId: null,
    selectedProspectId: null,
    selectedForeignId: null,
    recordsSubTab: 'batters',
    recordsScope: 'ALL12',
    mpStatus: '',
    syncCodeOutput: '',
    pendingFFIncoming: null,
   setup: {
      lang: 'zh',
      mode: '1P',
      mode: '1P',
      cpuDifficulty: 'normal',
      p1TeamId: 'H',
      p2TeamId: 'F'
    }
  };

  const $header = document.getElementById('app-header');
  const $banner = document.getElementById('app-banner');
  const $main = document.getElementById('app-main');
  const $nav = document.getElementById('app-nav');
  const $modal = document.getElementById('app-modal');
  const $toast = document.getElementById('app-toast');

  function getActiveTeamId() {
    if (!gameState) return null;
    return gameState.mode === '2P' && gameState.activePerspective === '2P'
      ? gameState.p2TeamId
      : gameState.p1TeamId;
  }

  function showToast(msg, type) {
    const el = document.createElement('div');
    el.className = `toast-item ${type || ''}`;
    el.textContent = msg;
    $toast.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3600);
  }

  function autoSaveAndSync(shouldBroadcast) {
    if (!gameState) return;
    PawaSim.StorageSync.SaveManager.saveToSlot('auto', gameState, '自動存檔');
    if (shouldBroadcast && mpSync.connected) {
      mpSync.broadcastFullState(gameState);
    }
  }

  function renderBanner() {
    if (uiState.pendingFFIncoming) {
      const req = uiState.pendingFFIncoming;
      const days = req.targetConfig?.days || 7;
      $banner.classList.remove('hidden');
      $banner.innerHTML = `
        <span>⏩ 對手 (${req.requestedBy}) 請求啟動「早送り ${days >= 999 ? '至季末' : days + '日'}」，是否同意？</span>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm btn-green" data-action="respond-ff" data-accept="1">✅ 同意並開始</button>
          <button class="btn btn-sm btn-red" data-action="respond-ff" data-accept="0">❌ 暫緩</button>
        </div>`;
      return;
    }
    if (mpSync.ffState.pending && mpSync.ffState.requestedBy === mpSync.role) {
      $banner.classList.remove('hidden');
      $banner.innerHTML = `
        <span>⏳ 已發送早送り請求，等待對手手機同意中...</span>
        <button class="btn btn-sm btn-dark" data-action="stop-ff">取消請求</button>`;
      return;
    }
    $banner.classList.add('hidden');
    $banner.innerHTML = '';
  }

  function renderAll() {
    $header.innerHTML = PawaSim.UI.renderHeader(gameState, uiState, mpSync);
    $main.innerHTML = PawaSim.UI.renderMainView(gameState, uiState, mpSync);
    $nav.innerHTML = PawaSim.UI.renderNav(gameState, uiState);
    renderBanner();
  }

  // =========================================================
  // 早送り即時迴圈（支援雙方同意啟動、任一方即停與自動煞車）
  // =========================================================
  function stopFastForwardLocal(reason, notifyPeer) {
    if (ffTimer) {
      clearInterval(ffTimer);
      ffTimer = null;
    }
    ffRemainingDays = 0;
    uiState.isFastForwarding = false;
    uiState.pendingFFIncoming = null;
    if (notifyPeer && mpSync.connected) {
      mpSync.stopFastForward(reason || '監督手動停止');
    }
    if (reason) showToast(`⏹ 早送り已停止：${reason}`);
    autoSaveAndSync(mpSync.connected && mpSync.role === '1P');
    renderAll();
  }

  function executeFastForwardLoop(days) {
    if (!gameState) return;
    if (ffTimer) clearInterval(ffTimer);
    uiState.isFastForwarding = true;
    ffRemainingDays = days;
    renderAll();

    // 連線 2P 模式由 1P Host 統一運算並每 2 日或停止時廣播完整狀態，確保兩支手機 100% 同步
    if (mpSync.connected && mpSync.role === '2P') {
      showToast('⏩ 雙方已同意早送り，同步接收 1P 主機賽果中（隨時可按停止）', 'success');
      return;
    }

    let stepCounter = 0;
    ffTimer = setInterval(() => {
      if (!gameState || (gameState.phase !== 'spring_camp' && gameState.phase !== 'regular')) {
        stopFastForwardLocal('已進入新階段', true);
        return;
      }

      const res = PawaSim.SimEngine.advanceOneDay(gameState);
      mpSync.clearDailyLocks();
      ffRemainingDays--;
      stepCounter++;

      if (res.autoStopReasons && res.autoStopReasons.length > 0) {
        stopFastForwardLocal(res.autoStopReasons[0], true);
        return;
      }

      if (ffRemainingDays <= 0) {
        stopFastForwardLocal('已達指定天數', true);
        return;
      }

      if (mpSync.connected && stepCounter % 2 === 0) {
        mpSync.broadcastFullState(gameState);
      }
      renderAll();
    }, 140);
  }

  function requestOrStartFastForward(days) {
    if (!gameState) return;
    if (mpSync.connected) {
      mpSync.requestFastForward({ days });
      showToast('已向對手送出早送り請求，等待雙方同意...');
      renderAll();
    } else {
      executeFastForwardLoop(days);
    }
  }

  // =========================================================
  // 跨手機 WebRTC 雙人連線事件監聽
  // =========================================================
  mpSync.on('onStatus', (txt) => {
    uiState.mpStatus = txt;
    showToast(txt);
    renderAll();
  });

  mpSync.on('onConnected', ({ role, roomCode }) => {
    if (gameState) {
      gameState.activePerspective = role;
    }
    showToast(`🔗 已連線房間 ${roomCode}（本機身分：${role}）`, 'success');
    renderAll();
  });

  mpSync.on('onDisconnected', () => {
    stopFastForwardLocal('連線中斷', false);
  });

  mpSync.on('onStateSync', (remoteState) => {
    gameState = remoteState;
    gameState.activePerspective = mpSync.role || '2P';
    PawaSim.StorageSync.SaveManager.saveToSlot('auto', gameState, '自動存檔');
    renderAll();
  });

  mpSync.on('onFFRequest', (ffState) => {
    uiState.pendingFFIncoming = ffState;
    showToast(`⏩ 收到 ${ffState.requestedBy} 的早送り請求！`);
    renderAll();
  });

  mpSync.on('onFFStart', (targetConfig) => {
    uiState.pendingFFIncoming = null;
    executeFastForwardLoop((targetConfig && targetConfig.days) || 7);
  });

  mpSync.on('onFFRejected', ({ by }) => {
    uiState.pendingFFIncoming = null;
    showToast(`${by} 監督暫緩了早送り請求`, 'error');
    renderAll();
  });

  mpSync.on('onFFStopped', (info) => {
    stopFastForwardLocal(`${info.stoppedBy} 按下停止（${info.reason || '手動'}）`, false);
  });

  mpSync.on('onActionClaim', (claim) => {
    // 1P Host 收到 2P 的自由契約爭奪請求並執行仲裁
    if (claim.actionType === 'SIGN_FA' && gameState) {
      const res = PawaSim.ClubOps.signFreeAgent(gameState, gameState.p2TeamId, claim.payload.playerId);
      if (res.ok) {
        autoSaveAndSync(true);
        renderAll();
      }
    }
  });

  mpSync.on('onActionResult', (res) => {
    if (!res.accepted) {
      showToast('該名自由契約球員已被對手搶先簽下！', 'error');
    } else if (res.winner === mpSync.role) {
      showToast('已成功搶先完成簽約！', 'success');
    }
  });

  // =========================================================
  // 全域事件委派（所有按鈕點擊與下拉選單變更）
  // =========================================================
  function handleClick(e) {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    // 開局與存檔讀取
    if (action === 'start-new-game') {
      gameState = PawaSim.Data.createNewGameState({
        lang: uiState.setup.lang,
        mode: uiState.setup.mode,
        cpuDifficulty: uiState.setup.cpuDifficulty,
        p1TeamId: uiState.setup.p1TeamId,
        p2TeamId: uiState.setup.p2TeamId,
        startYear: 2026
      });
      PawaSim.ScoutingDraft.refreshAnnualDraftPool(gameState);
      PawaSim.ScoutingDraft.refreshOffseasonForeignPools(gameState);
      uiState.tab = 'home';
      uiState.rosterScope = gameState.p1TeamId;
      autoSaveAndSync(false);
      showToast('⚾ 2026 年球季正式開打！', 'success');
      renderAll();
      return;
    }

    if (action === 'load-slot') {
      const loaded = PawaSim.StorageSync.SaveManager.loadFromSlot(target.dataset.slotId);
      if (!loaded) { showToast('讀取存檔失敗', 'error'); return; }
      gameState = loaded;
      uiState.tab = 'home';
      uiState.rosterScope = getActiveTeamId();
      showToast('💾 存檔讀取成功！', 'success');
      renderAll();
      return;
    }

    if (action === 'join-room-from-setup') {
      const code = (document.getElementById('setup-join-code')?.value || '').trim();
      if (!code) { showToast('請輸入房間代碼', 'error'); return; }
      mpSync.joinRoom(code)
        .then(() => showToast('已連上 1P 房間，正在接收當日球季資料...', 'success'))
        .catch((err) => showToast(err.message || '連線失敗', 'error'));
      return;
    }

    if (!gameState) return;
    const activeId = getActiveTeamId();

    switch (action) {
      case 'toggle-lang':
        gameState.lang = gameState.lang === 'ja' ? 'zh' : 'ja';
        autoSaveAndSync(false);
        showToast(gameState.lang === 'ja' ? '言語を日本語に切り替えました' : '已切換為繁體中文介面');
        renderAll();
        break;
      case 'goto-tab':
        uiState.tab = target.dataset.tab;
        renderAll();
        break;

      case 'switch-perspective':
        gameState.activePerspective = gameState.activePerspective === '1P' ? '2P' : '1P';
        uiState.rosterScope = getActiveTeamId();
        showToast(`已切換至 ${gameState.activePerspective} 監督視角`);
        renderAll();
        break;

      case 'step-day': {
        if (mpSync.connected) {
          requestOrStartFastForward(1);
        } else {
          const res = PawaSim.SimEngine.advanceOneDay(gameState);
          if (res.autoStopReasons.length > 0) showToast(`📌 ${res.autoStopReasons[0]}`);
          autoSaveAndSync(false);
          renderAll();
        }
        break;
      }

      case 'start-ff':
        requestOrStartFastForward(Number(target.dataset.days) || 7);
        break;

      case 'respond-ff': {
        const accept = target.dataset.accept === '1';
        uiState.pendingFFIncoming = null;
        mpSync.respondFastForward(accept);
        renderAll();
        break;
      }

      case 'stop-ff':
        stopFastForwardLocal('監督手動停止', true);
        break;

      // 選手能力卡彈窗
      case 'open-player':
        $modal.innerHTML = PawaSim.UI.renderPlayerModal(gameState, target.dataset.playerId, target.dataset.teamId);
        $modal.classList.remove('hidden');
        break;

      case 'close-modal':
        $modal.classList.add('hidden');
        $modal.innerHTML = '';
        break;

      // 陣容管理
      case 'auto-lineup':
        PawaSim.Data.autoSetLineupAndRotation(gameState.teams[activeId]);
        autoSaveAndSync(true);
        showToast('✨ 已自動排出最佳打線與先發輪值', 'success');
        renderAll();
        break;

      case 'toggle-gun': {
        const team = gameState.teams[activeId];
        const p = team.roster.find((x) => x.id === target.dataset.playerId);
        if (!p) break;
        if (p.rosterStatus === '1gun') {
          p.rosterStatus = '2gun';
        } else {
          const cnt = team.roster.filter((x) => x.rosterStatus === '1gun').length;
          if (cnt >= PawaSim.Data.ROSTER_1GUN_LIMIT) {
            showToast(`一軍登錄已達 ${PawaSim.Data.ROSTER_1GUN_LIMIT} 人上限`, 'error');
            break;
          }
          p.rosterStatus = '1gun';
        }
        PawaSim.Data.autoSetLineupAndRotation(team);
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'promote-ikusei': {
        const res = PawaSim.ClubOps.promoteIkuseiToShihaika(gameState, activeId, target.dataset.playerId);
        showToast(res.ok ? '已升格為支配下選手！' : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'release-player': {
        if (!confirm('確定要將此選手自由契約釋出？（將立刻結算 50% 違約年薪）')) break;
        const res = PawaSim.ClubOps.releasePlayerToFreeAgency(gameState, activeId, target.dataset.playerId);
        showToast(res.ok ? '已釋出至自由契約市場' : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'sign-fa': {
        const pid = target.dataset.playerId;
        if (mpSync.connected) {
          const claim = mpSync.claimSharedAction('SIGN_FA', `FA_${pid}`, { playerId: pid });
          if (claim.pending) {
            showToast('已送出搶先簽約指令，等待主機確認...');
            break;
          }
          if (!claim.accepted) {
            showToast(claim.reason, 'error');
            break;
          }
        }
        const res = PawaSim.ClubOps.signFreeAgent(gameState, activeId, pid);
        showToast(res.ok ? `成功網羅 ${res.player.name}！` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'propose-trade': {
        const targetTid = document.getElementById('trade-target-team')?.value;
        const offerPid = document.getElementById('trade-offer-player')?.value;
        const reqPid = document.getElementById('trade-request-player')?.value;
        const res = PawaSim.ClubOps.proposeTrade(gameState, activeId, targetTid, [offerPid], [reqPid]);
        if (res.ok && res.pending) showToast('已向對手玩家送出交易提案！', 'success');
        else if (res.ok) showToast('🔁 トレード正式成立！', 'success');
        else showToast(res.error, 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'respond-trade': {
        const tr = gameState.pendingTrades.find((x) => x.id === target.dataset.tradeId);
        if (!tr || tr.status !== 'PENDING') break;
        if (target.dataset.accept === '1') {
          PawaSim.ClubOps.executeTrade(gameState, tr.fromTeamId, tr.toTeamId, tr.offerIds, tr.requestIds);
          tr.status = 'ACCEPTED';
          showToast('🔁 雙人交易正式成立！', 'success');
        } else {
          tr.status = 'REJECTED';
          showToast('已婉拒交易提案');
        }
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      // 練習、集訓與海外留學
      case 'run-camp': {
        const ids = Array.from(document.querySelectorAll('.camp-player-cb:checked')).map((el) => el.value);
        const focus = document.getElementById('camp-focus')?.value || 'base';
        const res = PawaSim.ClubOps.runTrainingCamp(gameState, activeId, ids, focus);
        showToast(res.ok ? `🏕️ 集訓完成：${res.results.join('／')}` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'dispatch-overseas': {
        const pid = document.getElementById('overseas-player')?.value;
        const dest = document.getElementById('overseas-dest')?.value;
        const res = PawaSim.ClubOps.dispatchOverseasStudy(gameState, activeId, pid, dest);
        showToast(res.ok ? `✈️ 留學歸國！★${res.beforeStars} → ★${res.afterStars}` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      // 財務、設施與教練
      case 'upgrade-facility': {
        const res = PawaSim.ClubOps.upgradeFacility(gameState, activeId, target.dataset.facilityId);
        showToast(res.ok ? `設施升級至 Lv.${res.newLevel}` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'downgrade-facility': {
        const res = PawaSim.ClubOps.downgradeFacility(gameState, activeId, target.dataset.facilityId);
        showToast(res.ok ? `已降載至 Lv.${res.newLevel} 節省維持費` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'invest-scout': {
        const res = PawaSim.ClubOps.investScoutTeam(gameState, activeId, target.dataset.attr);
        showToast(res.ok ? `球探能力提升至 ${res.newVal}！` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'hire-coach': {
        const res = PawaSim.ClubOps.hireCoach(gameState, activeId, target.dataset.role, target.dataset.tier);
        showToast(res.ok ? `已聘請 ${res.coach.name}！` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      // 國內球探與選秀
      case 'select-prospect':
        uiState.selectedProspectId = target.dataset.prospectId;
        renderAll();
        break;

      case 'toggle-scout-focus': {
        const res = PawaSim.ScoutingDraft.toggleScoutFocus(gameState, activeId, target.dataset.prospectId);
        showToast(res.ok ? (res.focused ? '已加入每日重點追蹤' : '已移出追蹤') : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'urgent-scout': {
        const res = PawaSim.ScoutingDraft.dispatchUrgentDomesticScout(gameState, activeId, target.dataset.prospectId);
        showToast(res.ok ? `緊急視察完成！調查度推進至 ${res.progress}%` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'draft-bid-r1': {
        const res = PawaSim.ScoutingDraft.submitRound1Bid(gameState, activeId, target.dataset.prospectId);
        if (!res.ok) showToast(res.error, 'error');
        else if (res.waitingOpponent) showToast('已送出第 1 指名入札，等待另一位監督送出！');
        else if (res.needHazure1) showToast('抽選落選！請進行「外れ1位」再指名！', 'error');
        else showToast('🎯 第 1 指名入札結算完成！', 'success');
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'draft-pick-snake': {
        const res = PawaSim.ScoutingDraft.submitSnakeOrIkuseiPick(gameState, activeId, target.dataset.prospectId, false);
        showToast(res.ok ? `✅ 已指名 ${res.entry.playerName}（${res.entry.roundLabel}）` : res.error, res.ok ? 'success' : 'error');
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'draft-pass': {
        const res = PawaSim.ScoutingDraft.submitSnakeOrIkuseiPick(gameState, activeId, null, true);
        showToast(res.ok ? '已宣告選択終了' : res.error);
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      // 新外國人探索與報價
      case 'select-foreign':
        uiState.selectedForeignId = target.dataset.foreignId;
        renderAll();
        break;

      case 'explore-foreign-region': {
        const res = PawaSim.ScoutingDraft.exploreForeignRegion(gameState, activeId, target.dataset.regionId);
        showToast(res.ok ? '🔎 已發掘 2 名獨立外國人新候補！' : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'scout-foreign': {
        const res = PawaSim.ScoutingDraft.scoutForeignCandidate(gameState, activeId, target.dataset.foreignId);
        showToast(res.ok ? '🔍 已完成外國人深度能力解析！' : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'offer-foreign': {
        const sal = document.getElementById('foreign-offer-salary')?.value;
        const yrs = document.getElementById('foreign-offer-years')?.value;
        const res = PawaSim.ScoutingDraft.makeForeignOffer(gameState, activeId, target.dataset.foreignId, sal, yrs);
        if (!res.ok) showToast(res.error, 'error');
        else if (res.accepted) showToast(`🎉 簽約成功！${res.player.name} 正式加盟！`, 'success');
        else showToast(res.message, 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      // 紀錄室分頁
      case 'set-records-sub':
        uiState.recordsSubTab = target.dataset.sub;
        renderAll();
        break;

      // 休賽季（季後賽 / Posting / 談薪 / 國際賽 / 新球季）
      case 'sim-postseason':
        PawaSim.SimEngine.simulateFullPostseason(gameState);
        uiState.tab = 'scout';
        autoSaveAndSync(true);
        showToast('🏆 日本シリーズ決着！進入ドラフト会議與季末評分！', 'success');
        renderAll();
        break;

      case 'decide-posting': {
        const approve = target.dataset.approve === '1';
        const res = PawaSim.ClubOps.decidePosting(gameState, target.dataset.postingId, approve);
        showToast(res.ok ? (res.approved ? `✈️ 已放行並入帳讓渡金！` : '已強硬留人') : res.error, res.ok ? 'success' : 'error');
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'submit-contract': {
        const pid = target.dataset.playerId;
        const sal = document.getElementById(`offer-sal-${pid}`)?.value;
        const yrs = document.getElementById(`offer-yr-${pid}`)?.value;
        const res = PawaSim.ClubOps.submitContractOffer(gameState, activeId, pid, sal, yrs);
        if (!res.ok) showToast(res.error, 'error');
        else if (res.outcome === 'WALKOUT_FA') showToast('💥 談判決裂！選手主動選擇成為自由契約離隊！', 'error');
        else showToast(`✅ 完成契約更改（チーム愛：${res.newTeamLove}）`, 'success');
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'auto-sign-contracts':
        PawaSim.ClubOps.autoSignRemainingContracts(gameState, activeId);
        autoSaveAndSync(true);
        showToast('⚡ 已完成本隊剩餘所有選手契約更改！', 'success');
        renderAll();
        break;

      case 'start-intl':
        PawaSim.SimEngine.initInternationalTournament(gameState);
        uiState.tab = 'intl';
        autoSaveAndSync(true);
        renderAll();
        break;

      case 'intl-pick': {
        const res = PawaSim.SimEngine.pickNationalTeamPlayer(gameState, target.dataset.playerId, gameState.activePerspective);
        showToast(res.ok ? `🇯🇵 已徵召入選侍ジャパン（剩餘 ${res.remaining} 席）` : res.error, res.ok ? 'success' : 'error');
        if (res.ok) autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'intl-autofill':
        PawaSim.SimEngine.autoFillNationalTeam(gameState);
        autoSaveAndSync(true);
        showToast('⚡ 已自動補滿侍ジャパン代表隊！', 'success');
        renderAll();
        break;

      case 'intl-simulate':
        PawaSim.SimEngine.simulateInternationalTournament(gameState);
        autoSaveAndSync(true);
        showToast('🌍 國際大賽賽果已全部出爐！', 'success');
        renderAll();
        break;

      case 'start-next-season':
        PawaSim.ClubOps.startNextSeason(gameState);
        uiState.tab = 'home';
        autoSaveAndSync(true);
        showToast(`🌸 ${gameState.year} 年新球季春季キャンプ開始！`, 'success');
        renderAll();
        break;

      // 存檔與跨手機連線
      case 'save-slot': {
        const res = PawaSim.StorageSync.SaveManager.saveToSlot(target.dataset.slotId, gameState);
        showToast(res.ok ? '💾 存檔成功！' : res.error, res.ok ? 'success' : 'error');
        renderAll();
        break;
      }

      case 'export-json':
        PawaSim.StorageSync.SaveManager.exportToJsonFile(gameState);
        showToast('⬇️ 已下載 .json 存檔檔案', 'success');
        break;

      case 'back-to-setup':
        stopFastForwardLocal(null, false);
        gameState = null;
        renderAll();
        break;

      case 'create-room':
        mpSync.createRoom(gameState)
          .then((code) => {
            showToast(`🏠 房間代碼：${code}（請傳給 2P 手機輸入）`, 'success');
            renderAll();
          })
          .catch((err) => showToast(err.message || '建立房間失敗', 'error'));
        break;

      case 'join-room': {
        const code = (document.getElementById('sys-join-code')?.value || '').trim();
        if (!code) { showToast('請輸入房間代碼', 'error'); break; }
        mpSync.joinRoom(code).catch((err) => showToast(err.message || '加入失敗', 'error'));
        break;
      }

      case 'sync-now':
        mpSync.broadcastFullState(gameState);
        showToast('🔄 已將當日狀態同步至對手手機', 'success');
        break;

      case 'disconnect-room':
        mpSync.disconnect();
        uiState.mpStatus = '已手動斷開房間連線';
        renderAll();
        break;

      case 'gen-synccode':
        PawaSim.StorageSync.SyncCodeCodec.encode(gameState)
          .then((code) => {
            uiState.syncCodeOutput = code;
            renderAll();
            showToast('🔐 已產生離線同步代碼，請全選複製傳給對手', 'success');
          })
          .catch((err) => showToast(err.message, 'error'));
        break;

      case 'apply-synccode': {
        const raw = document.getElementById('sync-code-box')?.value || '';
        PawaSim.StorageSync.SyncCodeCodec.decode(raw)
          .then((decoded) => {
            gameState = decoded;
            autoSaveAndSync(false);
            showToast('✅ 已成功匯入對手離線同步狀態！', 'success');
            renderAll();
          })
          .catch((err) => showToast(err.message, 'error'));
        break;
      }
    }
  }

  function handleChange(e) {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const type = el.dataset.change;

    if (type === 'setup-field') {
      uiState.setup[el.dataset.field] = el.value;
      renderAll();
      return;
    }

    if (!gameState) return;
    const activeId = getActiveTeamId();

    switch (type) {
      case 'toggle-autostop':
        gameState.autoStop[el.dataset.key] = !!el.checked;
        autoSaveAndSync(false);
        break;

      case 'ui-filter':
        uiState[el.dataset.key] = el.value;
        renderAll();
        break;
      case 'set-lineup-slot': {
        const team = gameState.teams[activeId];
        const slot = Number(el.dataset.slot);
        const newPid = el.value;
        const oldPid = team.lineupIds[slot];
        const dupIdx = team.lineupIds.indexOf(newPid);
        // 若選到已在打線中的人，自動與原棒次互換，避免重複出現同一位打者
        if (dupIdx !== -1 && dupIdx !== slot) {
          team.lineupIds[dupIdx] = oldPid;
        }
        team.lineupIds[slot] = newPid;
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'set-lineup-pos': {
        const team = gameState.teams[activeId];
        if (!team.lineupPosMap) team.lineupPosMap = {};
        if (el.dataset.playerId) {
          team.lineupPosMap[el.dataset.playerId] = el.value;
          autoSaveAndSync(true);
        }
        break;
      }

      case 'set-rotation-slot': {
        const team = gameState.teams[activeId];
        const slot = Number(el.dataset.slot);
        const newPid = el.value;
        const oldPid = team.rotationIds[slot];
        const dupIdx = team.rotationIds.indexOf(newPid);
        if (dupIdx !== -1 && dupIdx !== slot) {
          team.rotationIds[dupIdx] = oldPid;
        }
        team.rotationIds[slot] = newPid;
        autoSaveAndSync(true);
        renderAll();
        break;
      }

      case 'set-pitcher-role': {
        const team = gameState.teams[activeId];
        const p = team.roster.find((x) => x.id === el.dataset.playerId);
        if (p && p.isPitcher) {
          p.pitching.role = el.value;
          autoSaveAndSync(true);
          showToast(`${p.name} 起用方針已設定為 ${el.value}`);
        }
        break;
      }
      case 'player-training-menu': {
        const p = gameState.teams[activeId].roster.find((x) => x.id === el.dataset.playerId);
        if (p) { p.training.menuId = el.value; autoSaveAndSync(true); }
        break;
      }

      case 'player-training-intensity': {
        const p = gameState.teams[activeId].roster.find((x) => x.id === el.dataset.playerId);
        if (p) { p.training.intensity = el.value; autoSaveAndSync(true); }
        break;
      }

      case 'player-subpos-target': {
        const p = gameState.teams[activeId].roster.find((x) => x.id === el.dataset.playerId);
        if (p) { p.training.subPosTarget = el.value; autoSaveAndSync(true); }
        break;
      }

      case 'set-sponsor':
        PawaSim.ClubOps.setSponsorPlan(gameState, activeId, el.value);
        autoSaveAndSync(true);
        renderAll();
        break;

      case 'set-cpu-difficulty':
        gameState.cpuDifficulty = el.value;
        autoSaveAndSync(true);
        showToast(`CPU 強度已調整為：${PawaSim.Data.CPU_DIFFICULTIES[el.value].label}`);
        break;

      case 'import-json': {
        const file = el.files && el.files[0];
        if (!file) break;
        PawaSim.StorageSync.SaveManager.importFromJsonFile(file)
          .then((loaded) => {
            gameState = loaded;
            uiState.tab = 'home';
            autoSaveAndSync(false);
            showToast('⬆️ JSON 存檔匯入成功！', 'success');
            renderAll();
          })
          .catch((err) => showToast(err.message, 'error'));
        break;
      }
    }
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);

  // 點擊彈窗背景直接關閉選手能力卡
  $modal.addEventListener('click', (e) => {
    if (e.target === $modal) {
      $modal.classList.add('hidden');
      $modal.innerHTML = '';
    }
  });

  // 啟動渲染
  renderAll();
})(window);
