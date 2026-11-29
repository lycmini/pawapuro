/**
 * js/storage-sync.js
 * 多槽位存檔 / JSON 匯出匯入 / WebRTC P2P 跨手機房間代碼連線 / 離線同步代碼
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  // =========================================================
  // 1. 多槽位存檔與 JSON 檔案匯出／匯入
  // =========================================================
  const SAVE_PREFIX = 'pawapuro_pennant_slot_';
  const SLOT_IDS = ['auto', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5'];

  const SaveManager = {
    SLOT_IDS,

    saveToSlot(slotId, gameState, customLabel) {
      try {
        const p1 = gameState.teams[gameState.p1TeamId];
        const p2 = gameState.p2TeamId ? gameState.teams[gameState.p2TeamId] : null;
        const payload = {
          meta: {
            slotId,
            label: customLabel || (slotId === 'auto' ? '自動存檔' : `存檔 ${slotId.replace('slot', '')}`),
            savedAt: new Date().toLocaleString('zh-TW'),
            mode: gameState.mode,
            year: gameState.year,
            currentDate: gameState.currentDate,
            phase: gameState.phase,
            p1Name: p1 ? p1.shortName : '-',
            p2Name: p2 ? p2.shortName : null
          },
          state: gameState
        };
        localStorage.setItem(SAVE_PREFIX + slotId, JSON.stringify(payload));
        return { ok: true, meta: payload.meta };
      } catch (err) {
        return { ok: false, error: '瀏覽器儲存空間不足，建議改用「匯出 JSON 存檔」。' };
      }
    },

    loadFromSlot(slotId) {
      const raw = localStorage.getItem(SAVE_PREFIX + slotId);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        return parsed.state || null;
      } catch (e) {
        return null;
      }
    },

    listSlots() {
      return SLOT_IDS.map((slotId) => {
        const raw = localStorage.getItem(SAVE_PREFIX + slotId);
        if (!raw) return { slotId, empty: true };
        try {
          const parsed = JSON.parse(raw);
          return Object.assign({ empty: false }, parsed.meta);
        } catch (e) {
          return { slotId, empty: true };
        }
      });
    },

    deleteSlot(slotId) {
      localStorage.removeItem(SAVE_PREFIX + slotId);
    },

    exportToJsonFile(gameState) {
      const jsonStr = JSON.stringify(gameState, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pawapuro_${gameState.mode}_${gameState.currentDate}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    importFromJsonFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const state = JSON.parse(reader.result);
            if (!state || !state.teams || !state.currentDate) {
              reject(new Error('存檔格式不正確'));
              return;
            }
            resolve(state);
          } catch (err) {
            reject(new Error('無法解析 JSON 存檔檔案'));
          }
        };
        reader.onerror = () => reject(new Error('檔案讀取失敗'));
        reader.readAsText(file);
      });
    }
  };

  // =========================================================
  // 2. 離線同步代碼（Gzip + Base64 壓縮，100% 穿透任何網路環境）
  // =========================================================
  const SyncCodeCodec = {
    async encode(gameState) {
      const json = JSON.stringify(gameState);
      if (typeof CompressionStream !== 'undefined') {
        const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
        const buf = await new Response(stream).arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return 'PAWAZ:' + btoa(bin);
      }
      // 備援：UTF-8 Base64
      return 'PAWA64:' + btoa(unescape(encodeURIComponent(json)));
    },

    async decode(codeStr) {
      const trimmed = (codeStr || '').trim();
      if (trimmed.startsWith('PAWAZ:')) {
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('此瀏覽器不支援壓縮格式，請改用 JSON 檔案傳送');
        }
        const bin = atob(trimmed.slice(6));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const text = await new Response(stream).text();
        return JSON.parse(text);
      }
      if (trimmed.startsWith('PAWA64:')) {
        const json = decodeURIComponent(escape(atob(trimmed.slice(7))));
        return JSON.parse(json);
      }
      throw new Error('無效的同步代碼格式');
    }
  };

  // =========================================================
  // 3. 跨手機 WebRTC P2P 即時連線房間（PeerJS + 雙方同意早送り）
  // =========================================================
  const PEER_PREFIX = 'pawapuro-sim-room-';

  class MultiplayerSync {
    constructor() {
      this.peer = null;
      this.conn = null;
      this.role = null;       // '1P' (Host) | '2P' (Guest)
      this.roomCode = null;   // e.g. 'PAWA-4829'
      this.connected = false;
      this.claimedKeys = new Set(); // Host 用來仲裁自由契約／交易先到先鎖定

      // 早送り雙方同意狀態機
      this.ffState = {
        active: false,
        pending: false,
        requestedBy: null,
        targetConfig: null,
        p1Agreed: false,
        p2Agreed: false
      };

      this.handlers = {
        onStatus: () => {},
        onConnected: () => {},
        onDisconnected: () => {},
        onStateSync: () => {},
        onFFRequest: () => {},
        onFFStart: () => {},
        onFFRejected: () => {},
        onFFStopped: () => {},
        onActionClaim: () => {},
        onActionResult: () => {},
        onTradeProposal: () => {},
        onIntlPick: () => {},
        onChatOrToast: () => {}
      };

      this._bindVisibilityReconnect();
    }

    on(eventName, fn) {
      if (this.handlers.hasOwnProperty(eventName)) {
        this.handlers[eventName] = fn;
      }
    }

    _generateRoomCode() {
      const num = Math.floor(1000 + Math.random() * 9000);
      return `PAWA-${num}`;
    }

    _createPeer(peerId) {
      if (typeof global.Peer === 'undefined') {
        throw new Error('PeerJS 連線函式庫未載入，請確認網路連線或改用「離線同步代碼」。');
      }
      return new global.Peer(peerId, {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
          ]
        }
      });
    }

    // 1P 建立跨手機房間並取得短代碼
    createRoom(initialGameState) {
      return new Promise((resolve, reject) => {
        this.disconnect();
        this.role = '1P';
        this.roomCode = this._generateRoomCode();
        const peerId = PEER_PREFIX + this.roomCode;

        try {
          this.peer = this._createPeer(peerId);
        } catch (err) {
          reject(err);
          return;
        }

        this.peer.on('open', () => {
          this.handlers.onStatus(`房間已建立：${this.roomCode}（等待 2P 輸入代碼加入）`);
          resolve(this.roomCode);
        });

        this.peer.on('connection', (conn) => {
          if (this.conn && this.conn.open) {
            this.conn.close();
          }
          this.conn = conn;
          this._setupConnEvents(conn, initialGameState);
        });

        this.peer.on('error', (err) => {
          this.handlers.onStatus(`連線異常：${err.type || err.message}`);
          reject(err);
        });
      });
    }

    // 2P 輸入房間代碼加入
    joinRoom(roomCode) {
      return new Promise((resolve, reject) => {
        this.disconnect();
        this.role = '2P';
        this.roomCode = roomCode.trim().toUpperCase();
        const targetPeerId = PEER_PREFIX + this.roomCode;

        try {
          this.peer = this._createPeer(undefined);
        } catch (err) {
          reject(err);
          return;
        }

        this.peer.on('open', () => {
          this.handlers.onStatus(`正在連線至房間 ${this.roomCode}...`);
          const conn = this.peer.connect(targetPeerId, { reliable: true });
          this.conn = conn;
          this._setupConnEvents(conn, null, resolve, reject);
        });

        this.peer.on('error', (err) => {
          this.handlers.onStatus(`加入失敗：${err.type || err.message}`);
          reject(err);
        });
      });
    }

    _setupConnEvents(conn, initialGameState, onGuestResolve, onGuestReject) {
      conn.on('open', () => {
        this.connected = true;
        this.handlers.onStatus(`已與對手手機連線（房間 ${this.roomCode}）`);
        this.handlers.onConnected({ role: this.role, roomCode: this.roomCode });
        // 1P 連上後立即同步最新當日完整狀態給 2P
        if (this.role === '1P' && initialGameState) {
          this.broadcastFullState(initialGameState);
        }
        if (onGuestResolve) onGuestResolve({ role: this.role, roomCode: this.roomCode });
      });

      conn.on('data', (msg) => this._handleMessage(msg));

      conn.on('close', () => {
        this.connected = false;
        this.ffState.active = false;
        this.ffState.pending = false;
        this.handlers.onDisconnected({ role: this.role, roomCode: this.roomCode });
        this.handlers.onStatus('對手暫時離線，切換回此畫面將嘗試自動重連');
      });

      conn.on('error', (err) => {
        if (onGuestReject) onGuestReject(err);
      });
    }

    _bindVisibilityReconnect() {
      if (typeof document === 'undefined') return;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.roomCode && !this.connected) {
          if (this.peer && this.peer.disconnected && !this.peer.destroyed) {
            this.peer.reconnect();
          }
          if (this.role === '2P' && this.peer && !this.peer.destroyed) {
            this.handlers.onStatus(`正在自動重連房間 ${this.roomCode}...`);
            const conn = this.peer.connect(PEER_PREFIX + this.roomCode, { reliable: true });
            this.conn = conn;
            this._setupConnEvents(conn, null);
          }
        }
      });
    }

    send(type, payload) {
      if (!this.conn || !this.conn.open) return false;
      this.conn.send({ type, payload, from: this.role, ts: Date.now() });
      return true;
    }

    // 同步完整狀態（確保兩支手機永遠停在同一天、數據 100% 一致）
    broadcastFullState(gameState) {
      this.send('FULL_STATE', { state: gameState });
    }

    // ---------------------------------------------------------
    // 早送り雙方同意機制 ＋ 任一方隨時一鍵煞車
    // ---------------------------------------------------------
    requestFastForward(targetConfig) {
      this.ffState = {
        active: false,
        pending: true,
        requestedBy: this.role,
        targetConfig,
        p1Agreed: this.role === '1P',
        p2Agreed: this.role === '2P'
      };
      this.send('FF_REQUEST', { targetConfig, requestedBy: this.role });
      return this.ffState;
    }

    respondFastForward(accept) {
      if (!this.ffState.pending) return;
      if (accept) {
        this.ffState.p1Agreed = true;
        this.ffState.p2Agreed = true;
        this.ffState.pending = false;
        this.ffState.active = true;
        this.send('FF_RESPONSE', { accepted: true, targetConfig: this.ffState.targetConfig });
        this.handlers.onFFStart(this.ffState.targetConfig);
      } else {
        const cfg = this.ffState.targetConfig;
        this.ffState = { active: false, pending: false, requestedBy: null, targetConfig: null, p1Agreed: false, p2Agreed: false };
        this.send('FF_RESPONSE', { accepted: false, targetConfig: cfg });
        this.handlers.onFFRejected({ by: this.role });
      }
    }

    // 單方隨時即停（無需對方同意）
    stopFastForward(reason) {
      this.ffState.active = false;
      this.ffState.pending = false;
      const stopInfo = { stoppedBy: this.role, reason: reason || '監督手動停止' };
      this.send('FF_STOP', stopInfo);
      this.handlers.onFFStopped(stopInfo);
    }

    // ---------------------------------------------------------
    // 共享資源防衝突機制（自由契約／交易：先到達 Host 確認即鎖定）
    // ---------------------------------------------------------
    claimSharedAction(actionType, uniqueKey, payload) {
      if (this.role === '1P') {
        if (this.claimedKeys.has(uniqueKey)) {
          return { accepted: false, reason: '該操作已被對方率先完成' };
        }
        this.claimedKeys.add(uniqueKey);
        this.send('ACTION_LOCKED', { actionType, uniqueKey, payload, winner: '1P' });
        return { accepted: true };
      }
      // 2P 送往 1P 仲裁
      this.send('ACTION_CLAIM', { actionType, uniqueKey, payload });
      return { pending: true };
    }

    clearDailyLocks() {
      this.claimedKeys.clear();
    }

    _handleMessage(msg) {
      if (!msg || !msg.type) return;
      const { type, payload, from } = msg;

      switch (type) {
        case 'FULL_STATE':
          this.handlers.onStateSync(payload.state);
          break;

        case 'FF_REQUEST':
          this.ffState = {
            active: false,
            pending: true,
            requestedBy: payload.requestedBy,
            targetConfig: payload.targetConfig,
            p1Agreed: payload.requestedBy === '1P',
            p2Agreed: payload.requestedBy === '2P'
          };
          this.handlers.onFFRequest(this.ffState);
          break;

        case 'FF_RESPONSE':
          if (payload.accepted) {
            this.ffState.p1Agreed = true;
            this.ffState.p2Agreed = true;
            this.ffState.pending = false;
            this.ffState.active = true;
            this.handlers.onFFStart(payload.targetConfig);
          } else {
            this.ffState = { active: false, pending: false, requestedBy: null, targetConfig: null, p1Agreed: false, p2Agreed: false };
            this.handlers.onFFRejected({ by: from });
          }
          break;

        case 'FF_STOP':
          this.ffState.active = false;
          this.ffState.pending = false;
          this.handlers.onFFStopped(payload);
          break;

        case 'ACTION_CLAIM':
          // 僅 1P Host 負責先到先鎖定仲裁
          if (this.role === '1P') {
            const accepted = !this.claimedKeys.has(payload.uniqueKey);
            if (accepted) this.claimedKeys.add(payload.uniqueKey);
            this.send('ACTION_RESULT', {
              accepted,
              actionType: payload.actionType,
              uniqueKey: payload.uniqueKey,
              payload: payload.payload,
              winner: accepted ? '2P' : '1P'
            });
            if (accepted) {
              this.handlers.onActionClaim(payload);
            }
          }
          break;

        case 'ACTION_RESULT':
        case 'ACTION_LOCKED':
          this.handlers.onActionResult(payload);
          break;

        case 'TRADE_PROPOSAL':
          this.handlers.onTradeProposal(payload);
          break;

        case 'INTL_PICK':
          this.handlers.onIntlPick(payload);
          break;

        case 'TOAST':
          this.handlers.onChatOrToast(payload);
          break;
      }
    }

    disconnect() {
      this.connected = false;
      this.ffState = { active: false, pending: false, requestedBy: null, targetConfig: null, p1Agreed: false, p2Agreed: false };
      if (this.conn) {
        try { this.conn.close(); } catch (e) {}
        this.conn = null;
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch (e) {}
        this.peer = null;
      }
    }
  }

  PawaSim.StorageSync = {
    SaveManager,
    SyncCodeCodec,
    MultiplayerSync
  };
})(window);
