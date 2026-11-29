/**
 * js/data-models.js
 * 《パワプロ》ペナントモード模擬器 — 核心資料模型與初始生成器
 */
(function (global) {
  'use strict';

  const PawaSim = (global.PawaSim = global.PawaSim || {});

  // =========================================================
  // 1. 全域常數與平等開局設定（12 球團初始資金完全一致）
  // =========================================================
  const INITIAL_FUNDS = 180000; // 單位：万円（18 億日圓，全 12 球團平等起跑）
  const SHIHAIKA_LIMIT = 70;
  const ROSTER_1GUN_LIMIT = 31;

  const TEAMS_CONFIG = [
    // セ・リーグ (Central League)
    { id: 'G',  name: '読売ジャイアンツ',       shortName: '巨人',   league: 'CL', color: '#f97709', subColor: '#1a1a1a', stadium: '東京ドーム',         capacity: 43500 },
    { id: 'T',  name: '阪神タイガース',         shortName: '阪神',   league: 'CL', color: '#ffe201', subColor: '#111111', stadium: '阪神甲子園球場',     capacity: 43500 },
    { id: 'DB', name: '横浜DeNAベイスターズ',   shortName: 'DeNA',   league: 'CL', color: '#0055a5', subColor: '#ffffff', stadium: '横浜スタジアム',     capacity: 34000 },
    { id: 'C',  name: '広島東洋カープ',         shortName: '広島',   league: 'CL', color: '#ff2b06', subColor: '#ffffff', stadium: 'マツダスタジアム',   capacity: 33000 },
    { id: 'S',  name: '東京ヤクルトスワローズ', shortName: 'ヤクルト', league: 'CL', color: '#96c800', subColor: '#002b5c', stadium: '明治神宮野球場',     capacity: 30900 },
    { id: 'D',  name: '中日ドラゴンズ',         shortName: '中日',   league: 'CL', color: '#003595', subColor: '#ffffff', stadium: 'バンテリンドーム',   capacity: 36600 },
    // パ・リーグ (Pacific League)
    { id: 'H',  name: '福岡ソフトバンクホークス', shortName: 'ソフトB', league: 'PL', color: '#f5c700', subColor: '#111111', stadium: 'みずほPayPayドーム', capacity: 40000 },
    { id: 'F',  name: '北海道日本ハムファイターズ', shortName: '日本ハム', league: 'PL', color: '#006298', subColor: '#c8a45d', stadium: 'エスコンフィールド', capacity: 35000 },
    { id: 'M',  name: '千葉ロッテマリーンズ',   shortName: 'ロッテ', league: 'PL', color: '#221815', subColor: '#e6002d', stadium: 'ZOZOマリン',         capacity: 30000 },
    { id: 'E',  name: '東北楽天ゴールデンイーグルス', shortName: '楽天', league: 'PL', color: '#860010', subColor: '#d4af37', stadium: '楽天モバイルパーク', capacity: 31200 },
    { id: 'B',  name: 'オリックス・バファローズ', shortName: 'オリックス', league: 'PL', color: '#00083b', subColor: '#b5985a', stadium: '京セラドーム大阪',   capacity: 36200 },
    { id: 'L',  name: '埼玉西武ライオンズ',     shortName: '西武',   league: 'PL', color: '#102961', subColor: '#d70c18', stadium: 'ベルーナドーム',     capacity: 31500 }
  ];

  // =========================================================
  // 2. 守備位置色碼（5 色階深淺 ＋ 最多 3 色分段銘牌）
  // =========================================================
  const POSITIONS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  const POS_LABEL_JA = {
    P: '投', C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右'
  };

  // 5 段階色階（1=最淺/初學 ～ 5=最深/完全適性）
  const POSITION_COLOR_TIERS = {
    P:  ['#ffdfe5', '#ffb3c1', '#ff7a93', '#eb3b60', '#c4123b'], // 投手：紅粉系
    C:  ['#d9efff', '#a6d8ff', '#62b6ff', '#2589e6', '#0c5cb8'], // 捕手：藍水系
    IF: ['#fff7cc', '#ffea80', '#ffd53d', '#f0b100', '#c98500'], // 內野：黃琥珀系
    OF: ['#dcf7e2', '#a8eab8', '#64d482', '#26b050', '#0e7d31']  // 外野：綠翡翠系
  };

  function getPositionGroup(pos) {
    if (pos === 'P') return 'P';
    if (pos === 'C') return 'C';
    if (['1B', '2B', '3B', 'SS'].includes(pos)) return 'IF';
    return 'OF';
  }

  function getProficiencyTier(val) {
    if (val >= 85) return 5;
    if (val >= 65) return 4;
    if (val >= 45) return 3;
    if (val >= 25) return 2;
    return 1;
  }

  /**
   * 計算選手名字銘牌色塊（最多 3 色分段；同適性滿值時依實際守備局數排序）
   * @param {Object} player
   * @returns {Array<{pos:string, label:string, proficiency:number, tier:number, color:string, textColor:string, innings:number}>}
   */
  function getNameplateSegments(player) {
    const profMap = player.posProficiency || {};
    const innMap = player.defensiveInnings || {};
    const entries = POSITIONS
      .filter((p) => (profMap[p] || 0) > 0)
      .map((p) => {
        const val = profMap[p];
        const tier = getProficiencyTier(val);
        const group = getPositionGroup(p);
        const color = POSITION_COLOR_TIERS[group][tier - 1];
        const textColor = tier >= 4 && group !== 'IF' ? '#ffffff' : '#111827';
        return {
          pos: p,
          label: POS_LABEL_JA[p],
          proficiency: val,
          tier,
          color,
          textColor,
          innings: innMap[p] || 0,
          isMain: p === player.mainPos
        };
      });

    // 排序規則：
    // 1. 適性數值高者優先
    // 2. 同適性（特別是同為滿值或同高階）依「實際守備局數」高者優先
    // 3. 若局數仍相同，以主守備位置優先
    entries.sort((a, b) => {
      if (b.proficiency !== a.proficiency) return b.proficiency - a.proficiency;
      if (b.innings !== a.innings) return b.innings - a.innings;
      if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
      return POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos);
    });

    // 最多 3 色分段（原版パワプロ風格）
    if (entries.length === 0) {
      const grp = getPositionGroup(player.mainPos || 'OF');
      return [{
        pos: player.mainPos || 'OF',
        label: POS_LABEL_JA[player.mainPos] || '外',
        proficiency: 70,
        tier: 4,
        color: POSITION_COLOR_TIERS[grp][3],
        textColor: grp === 'IF' ? '#111827' : '#ffffff',
        innings: 0
      }];
    }
    return entries.slice(0, 3);
  }

  // =========================================================
  // 3. 等級換算、捕手引導（Catcher Lead）與 CPU 五段強度
  // =========================================================
  function scoreToRank(val) {
    if (val >= 90) return 'S';
    if (val >= 80) return 'A';
    if (val >= 70) return 'B';
    if (val >= 60) return 'C';
    if (val >= 50) return 'D';
    if (val >= 40) return 'E';
    if (val >= 30) return 'F';
    return 'G';
  }

  const CATCHER_LEAD_LABELS = ['', 'G', 'F', 'E', 'D', 'C', 'B', 'A']; // 1..7

  const CPU_DIFFICULTIES = {
    weak:        { id: 'weak',        label: 'よわい (弱)',     simOffMod: 0.90, simPitMod: 0.90, bullpenIQ: 0.55, marketIQ: 0.60, evalBonus: -5 },
    normal:      { id: 'normal',      label: 'ふつう (標準)',   simOffMod: 1.00, simPitMod: 1.00, bullpenIQ: 0.75, marketIQ: 0.80, evalBonus: 0 },
    strong:      { id: 'strong',      label: 'つよい (強)',     simOffMod: 1.06, simPitMod: 1.06, bullpenIQ: 0.88, marketIQ: 0.92, evalBonus: 4 },
    very_strong: { id: 'very_strong', label: 'めちゃつよ (超強)', simOffMod: 1.12, simPitMod: 1.12, bullpenIQ: 0.95, marketIQ: 1.00, evalBonus: 8 },
    powerful:    { id: 'powerful',    label: 'パワフル (地獄)', simOffMod: 1.18, simPitMod: 1.18, bullpenIQ: 1.00, marketIQ: 1.10, evalBonus: 12 }
  };

  // =========================================================
  // 4. 特殊能力、球種與練習／設施／贊助商定義
  // =========================================================
  const PITCH_TYPES = {
    slider:   ['スライダー', 'カットボール', 'Hスライダー'],
    curve:    ['カーブ', 'スラーブ', 'ドロップカーブ'],
    fork:     ['フォーク', 'スプリット', 'チェンジアップ', 'SFF'],
    sinker:   ['シンカー', 'サークルチェンジ', 'スクリュー'],
    shoot:    ['シュート', 'ツーシーム', 'Hシュート']
  };

  const SPECIAL_ABILITIES = {
    pitcher: {
      gold: ['怪童', '鉄腕', '精密機械', 'ドクターK', '変幻自在', '驚異の切れ味', '強心臓'],
      blue: ['対ピンチB', '対左打者B', '打たれ強さB', 'ノビB', 'キレ○', '奪三振', '重い球', '逃げ球', '尻上がり', '闘志', 'リリース○', 'クロスファイヤー', '緩急○', '回復B'],
      red:  ['対ピンチF', '対左打者F', '打たれ強さF', '四球', '一発', 'スロースターター', '寸前×', '負け運', 'ケガしにくさF']
    },
    batter: {
      gold: ['アーチスト', '安打製造機', '電光石火', '魔術師', '球界の頭脳', '勝負師', '広角砲'],
      blue: ['チャンスB', '対左投手B', 'アベレージヒッター', 'パワーヒッター', '広角打法', '流し打ち', '固め打ち', '粘り打ち', '選球眼', '盗塁B', '走塁B', '送球B', '守備職人', 'レーザービーム', '威圧感', '逆境○', '代打○', '回復B'],
      red:  ['チャンスF', '対左投手F', '三振', '併殺', 'エラー', '送球F', 'ケガしにくさF', '扇風機']
    }
  };

  const TRAINING_MENUS = {
    batter: [
      { id: 'contact',     label: 'ミート打擊',       target: 'contact' },
      { id: 'power',       label: 'パワー長打',       target: 'power' },
      { id: 'trajectory',  label: '弾道強化',         target: 'trajectory' },
      { id: 'speed',       label: '走力衝刺',         target: 'speed' },
      { id: 'arm',         label: '肩力遠投',         target: 'arm' },
      { id: 'fielding',    label: '守備ノック',       target: 'fielding' },
      { id: 'catching',    label: '捕球基本功',       target: 'catching' },
      { id: 'subpos',      label: '副守位開發',       target: 'subpos' },
      { id: 'catcherLead', label: '捕手引導特訓',     target: 'catcherLead' },
      { id: 'ability',     label: '特殊能力習得',     target: 'ability' }
    ],
    pitcher: [
      { id: 'velocity',    label: '球速強化',         target: 'velocity' },
      { id: 'control',     label: 'コントロール精密', target: 'control' },
      { id: 'stamina',     label: 'スタミナ長跑',     target: 'stamina' },
      { id: 'breaking',    label: '變化球銳度強化',   target: 'breaking' },
      { id: 'newPitch',    label: '新球種開發',       target: 'newPitch' },
      { id: 'ability',     label: '特殊能力習得',     target: 'ability' }
    ]
  };

  const TRAINING_INTENSITY = {
    light:  { id: 'light',  label: '調整 (輕度)', growthMult: 0.55, fatigueDelta: -6, injuryRisk: 0.0002 },
    normal: { id: 'normal', label: '通常 (標準)', growthMult: 1.00, fatigueDelta:  2, injuryRisk: 0.0012 },
    hard:   { id: 'hard',   label: '特訓 (強化)', growthMult: 1.55, fatigueDelta:  7, injuryRisk: 0.0038 }
  };

  const FACILITY_DEFS = [
    { id: 'batting',  name: '打擊・投球練習機材', maxLv: 5, upgradeCost: [0, 8000, 16000, 28000, 45000], monthlyUpkeep: [150, 350, 700, 1200, 1900] },
    { id: 'defense',  name: '守備・跑壘強化設備', maxLv: 5, upgradeCost: [0, 7000, 14000, 24000, 40000], monthlyUpkeep: [120, 300, 600, 1050, 1650] },
    { id: 'farm',     name: '二軍育成中心',       maxLv: 5, upgradeCost: [0, 10000, 20000, 35000, 55000], monthlyUpkeep: [200, 450, 900, 1500, 2300] },
    { id: 'medical',  name: '醫療復健室',         maxLv: 5, upgradeCost: [0, 9000, 18000, 32000, 50000], monthlyUpkeep: [180, 400, 800, 1400, 2100] }
  ];

  const SPONSOR_PLANS = [
    { id: 'stable',   name: '穩健保底企業群',   baseIncome: 24000, bonusCondition: '勝率 .450 以上', bonusAmount: 6000,  desc: '現金流最穩健，不易陷入周轉危機' },
    { id: 'balanced', name: '成長夥伴聯盟',     baseIncome: 16000, bonusCondition: 'A 級別 (前3名)', bonusAmount: 18000, desc: '收支均衡，打進季後賽即享豐厚回報' },
    { id: 'aggressive', name: '激勵豪賭贊助商', baseIncome: 8000,  bonusCondition: '聯盟優勝或日本一', bonusAmount: 38000, desc: '保底低但奪冠獎金極高，適合爭冠豪賭' }
  ];

  const OVERSEAS_STUDY_DESTINATIONS = [
    { id: 'usa',   name: '北美冬季聯盟',   cost: 12000, focus: ['power', 'velocity'],   desc: '強化長打與球速，高機率觸發潛力突破' },
    { id: 'latam', name: '中南米修業聯盟', cost: 10000, focus: ['speed', 'breaking'],   desc: '提升走力與變化球銳度，強化身體素質' },
    { id: 'asia',  name: '亞洲・歐洲聯盟', cost: 8000,  focus: ['contact', 'control', 'fielding'], desc: '細膩打擊、控球與守備基礎大幅精進' }
  ];

  // =========================================================
  // 5. 國際賽排程（WBC 20隊 / 12強 16隊 / APBC 4隊，嚴格不同年）
  // =========================================================
  function getInternationalTournament(year) {
    const mod = year % 4;
    if (mod === 2) {
      return {
        id: 'WBC',
        name: 'WBC 世界棒球經典賽',
        teamCount: 20,
        rosterSize: 30,
        format: '20隊 (4組×5隊循環 → 8強單敗淘汰)',
        rules: '開放大聯盟球星與血緣認定外籍戰力；設有用球數限制與隔場休息天數',
        taiwanHeritageEnabled: true,
        u24Only: false,
        maxOverAge: 30
      };
    }
    if (mod === 3) {
      return {
        id: 'PREMIER12',
        name: 'WBSC 世界12強 (16隊擴編新制)',
        teamCount: 16,
        rosterSize: 28,
        format: '16隊 (4組×4隊預賽 → 超級循環賽 → 銅牌/冠軍戰)',
        rules: '最新 16 隊擴編制；NPB 現役洋將代表母國出賽，必含台灣隊',
        taiwanHeritageEnabled: false,
        u24Only: false,
        maxOverAge: 28
      };
    }
    if (mod === 0) {
      return {
        id: 'APBC',
        name: 'APBC 亞洲職棒冠軍爭霸賽',
        teamCount: 4,
        rosterSize: 26,
        format: '4隊 (日本・台灣・韓國・澳洲 單循環 → 季軍/冠軍戰)',
        rules: 'U-24 (24歲以下) 或入團未滿 3 年；每隊最多 3 名超齡外卡；延長賽採突破僵局制',
        taiwanHeritageEnabled: false,
        u24Only: true,
        maxOverAge: 3
      };
    }
    return null; // mod === 1 為無大賽年度
  }

  // =========================================================
  // 6. 星星數（★）核心計算公式
  // =========================================================
  function calculateStarRating(player) {
    let base = 0;
    const abil = player.abilities || [];

    if (player.isPitcher) {
      const veloScore = Math.max(0, (player.pitching.velocity - 125) * 6.5);
      const ctrlScore = player.pitching.control * 2.15;
      const stamScore = player.pitching.stamina * 1.95;
      const pitchTotal = (player.pitching.pitches || []).reduce((acc, p) => acc + p.level * 24, 0);
      base = veloScore + ctrlScore + stamScore + pitchTotal;
    } else {
      const b = player.batting;
      const trajScore = (b.trajectory - 1) * 32;
      base =
        trajScore +
        b.contact * 2.25 +
        b.power * 2.25 +
        b.speed * 1.45 +
        b.arm * 1.15 +
        b.fielding * 1.35 +
        b.catching * 1.05;

      // 捕手引導能力（Catcher Lead）額外星星貢獻
      if (player.mainPos === 'C' || (player.posProficiency && player.posProficiency.C >= 50)) {
        base += (player.catcherLead - 4) * 26;
      }
      // 多守位萬能加分
      const subCount = Object.values(player.posProficiency || {}).filter((v) => v >= 50).length;
      if (subCount > 1) base += (subCount - 1) * 14;
    }

    // 特殊能力加減分
    let abilMod = 0;
    const pool = player.isPitcher ? SPECIAL_ABILITIES.pitcher : SPECIAL_ABILITIES.batter;
    abil.forEach((a) => {
      if (pool.gold.includes(a)) abilMod += 38;
      else if (pool.blue.includes(a)) abilMod += 16;
      else if (pool.red.includes(a)) abilMod -= 18;
    });

    const total = Math.round(Math.max(45, Math.min(999, base + abilMod)));
    player.stars = total;
    return total;
  }

  // =========================================================
  // 7. 選手與 12 球團名單隨機生成器
  // =========================================================
  const JP_SURNAMES = [
    '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤',
    '吉田', '山田', '佐々木', '山口', '松本', '井上', '木村', '林', '斎藤', '清水',
    '山崎', '森', '池田', '橋本', '阿部', '石川', '山下', '中島', '石井', '小川',
    '前田', '岡田', '長谷川', '藤田', '後藤', '近藤', '村上', '遠藤', '青木', '坂本',
    '斉藤', '福田', '太田', '西村', '藤井', '金子', '岡本', '中野', '三浦', '原田',
    '松田', '竹内', '中川', '原', '小野', '田村', '藤本', '和田', '中山', '石田',
    '上田', '森田', '小島', '柴田', '酒井', '工藤', '横山', '宮崎', '宮本', '内田',
    '高木', '安藤', '谷口', '大野', '丸山', '今井', '河野', '藤原', '杉山', '増田',
    '小山', '大塚', '平野', '菅原', '久保', '松井', '千葉', '岩崎', '桜井', '木下',
    '野口', '松尾', '菊地', '野村', '新井', '渡部', '佐野', '杉本', '大西', '古川'
  ];
  const JP_GIVEN = [
    '翔太', '蓮', '大翔', '陽翔', '湊', '蒼', '樹', '悠真', '陽太', '大和',
    '健太', '拓海', '翼', '陸', '海斗', '直樹', '誠', '智也', '亮', '達也',
    '剛', '俊介', '晃', '優斗', '颯太', '龍之介', '涼介', '圭太', '光', '慎之介',
    '大地', '慶', '真司', '哲人', '勇人', '宗隆', '朗希', '由伸', '宏斗', '辰己',
    '輝明', '牧', '万波', '周東', '近本', '森下', '大勢', '宮城', '隅田', '武内'
  ];

  const FOREIGN_NAMES = {
    USA: ['スミス', 'ミラー', 'ウィルソン', 'アンダーソン', 'ブラウン', 'テーラー', 'ジャクソン', 'ホワイト', 'ハリス', 'クラーク', 'カーター', 'ウォーカー'],
    DOM: ['ロドリゲス', 'マルティネス', 'ガルシア', 'ヘルナンデス', 'サンチェス', 'ペレス', 'ラミレス', 'モイネロ', 'フランコ', 'ソト', 'クルーズ', 'レイエス'],
    VEN: ['カブレラ', 'アルトゥーベ', 'ロペス', 'ゴンザレス', 'ディアス', 'スアレス', 'トーレス', 'エスコバー', 'ペラルタ'],
    CUB: ['デスパイネ', 'グラシアル', 'ビシエド', 'ライデル', 'アリエル', 'セペダ', 'アブレイユ'],
    TPE: ['古林 睿煬', '宋 家豪', '孫 易磊', '徐 若熙', '林 安可', '陳 傑憲', '張 育成', '吳 念庭', '王 柏融', '林 昱珉'],
    KOR: ['金 倒永', '李 政厚', '姜 白虎', '元 兌仁', '文 東珠', '盧 施煥'],
    AUS: ['ホワイトフィールド', 'グレンディニング', 'ウィングローブ', 'ケント', 'マグラス']
  };

  let _uidCounter = 1;
  function nextId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${(_uidCounter++).toString(36)}`;
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function createEmptySeasonStats() {
    return {
      // 野手
      g: 0, pa: 0, ab: 0, h: 0, doubles: 0, triples: 0, hr: 0, rbi: 0, r: 0,
      bb: 0, so: 0, sb: 0, cs: 0, errors: 0,
      // 投手
      pg: 0, gs: 0, w: 0, l: 0, sv: 0, hld: 0, ipOuts: 0,
      ha: 0, hra: 0, bba: 0, k: 0, er: 0, ra: 0
    };
  }

  function createPlayer(opts) {
    const isPitcher = opts.mainPos === 'P';
    const nationality = opts.nationality || 'JPN';
    const isForeign = nationality !== 'JPN';
    const tier = opts.tier || 'regular'; // 'star' | 'regular' | 'bench' | 'prospect' | 'ikusei'
    const age = opts.age || (tier === 'prospect' || tier === 'ikusei' ? randInt(18, 22) : tier === 'star' ? randInt(24, 31) : randInt(23, 34));
    const proYears = opts.proYears !== undefined ? opts.proYears : Math.max(1, age - randInt(18, 22));
    const isIkusei = tier === 'ikusei';

    let name = opts.name;
    if (!name) {
      if (isForeign) {
        const list = FOREIGN_NAMES[nationality] || FOREIGN_NAMES.USA;
        name = pick(list);
      } else {
        name = pick(JP_SURNAMES) + ' ' + pick(JP_GIVEN);
      }
    }

    const baseOffset =
      tier === 'star' ? 18 :
      tier === 'regular' ? 6 :
      tier === 'bench' ? -4 :
      tier === 'prospect' ? -14 : -24;

    const pitching = isPitcher
      ? {
          role: opts.pitcherRole || pick(['SP', 'SP', 'RP', 'RP', 'CL']),
          velocity: clamp(randInt(139, 152) + Math.round(baseOffset * 0.35), 130, 165),
          control: clamp(randInt(44, 68) + baseOffset, 20, 99),
          stamina: clamp((opts.pitcherRole === 'SP' ? randInt(58, 78) : randInt(32, 54)) + Math.round(baseOffset * 0.7), 20, 99),
          pitches: []
        }
      : { role: 'NONE', velocity: 120, control: 20, stamina: 20, pitches: [] };

    if (isPitcher) {
      const dirs = Object.keys(PITCH_TYPES).sort(() => Math.random() - 0.5);
      const count = tier === 'star' ? randInt(3, 4) : tier === 'ikusei' ? randInt(1, 2) : randInt(2, 3);
      for (let i = 0; i < count; i++) {
        pitching.pitches.push({
          dir: dirs[i],
          name: pick(PITCH_TYPES[dirs[i]]),
          level: clamp(randInt(2, 4) + (tier === 'star' ? 2 : tier === 'ikusei' ? -1 : 0), 1, 7)
        });
      }
    }

    const batting = !isPitcher
      ? {
          trajectory: clamp(randInt(2, 3) + (tier === 'star' && Math.random() > 0.45 ? 1 : 0), 1, 4),
          contact: clamp(randInt(42, 66) + baseOffset, 15, 99),
          power: clamp(randInt(42, 68) + baseOffset, 15, 99),
          speed: clamp(randInt(44, 72) + Math.round(baseOffset * 0.5), 20, 99),
          arm: clamp(randInt(45, 70) + Math.round(baseOffset * 0.5), 20, 99),
          fielding: clamp(randInt(45, 70) + Math.round(baseOffset * 0.5), 20, 99),
          catching: clamp(randInt(42, 68) + Math.round(baseOffset * 0.5), 20, 99)
        }
      : {
          trajectory: 1,
          contact: randInt(15, 32),
          power: randInt(15, 34),
          speed: randInt(28, 48),
          arm: randInt(55, 75),
          fielding: randInt(42, 65),
          catching: randInt(38, 60)
        };

    // 守備適性與實際守備局數
    const posProficiency = {};
    const defensiveInnings = {};
    posProficiency[opts.mainPos] = clamp(randInt(78, 100), 65, 100);
    defensiveInnings[opts.mainPos] = tier === 'star' || tier === 'regular' ? randInt(400, 950) : randInt(20, 250);

    if (!isPitcher) {
      const subMap = {
        C: ['1B', 'LF'],
        '1B': ['3B', 'LF', 'RF'],
        '2B': ['SS', '3B', 'CF'],
        '3B': ['1B', 'SS', 'LF'],
        SS: ['2B', '3B'],
        LF: ['RF', 'CF', '1B'],
        CF: ['LF', 'RF'],
        RF: ['LF', 'CF', '1B']
      };
      const candidates = subMap[opts.mainPos] || [];
      const subCount = Math.random() < 0.65 ? (Math.random() < 0.35 ? 2 : 1) : 0;
      for (let i = 0; i < Math.min(subCount, candidates.length); i++) {
        const sp = candidates[i];
        // 部分泛用型野手甚至會出現與主守位同滿適性，考驗「同滿依實際守備局數排序」
        const val = Math.random() < 0.15 ? posProficiency[opts.mainPos] : randInt(32, 78);
        posProficiency[sp] = val;
        defensiveInnings[sp] = randInt(10, 320);
      }
    }

    // 特殊能力配置
    const abilities = [];
    const abPool = isPitcher ? SPECIAL_ABILITIES.pitcher : SPECIAL_ABILITIES.batter;
    if (tier === 'star' && Math.random() < 0.45) abilities.push(pick(abPool.gold));
    const blueCount = tier === 'star' ? randInt(2, 4) : tier === 'regular' ? randInt(1, 2) : randInt(0, 1);
    for (let i = 0; i < blueCount; i++) {
      const a = pick(abPool.blue);
      if (!abilities.includes(a)) abilities.push(a);
    }
    if (Math.random() < 0.25) abilities.push(pick(abPool.red));

    // 捕手引導能力（1=G ～ 7=A）
    const catcherLead =
      opts.mainPos === 'C'
        ? clamp(randInt(3, 5) + (tier === 'star' ? 2 : tier === 'regular' ? 1 : 0), 2, 7)
        : 4;

    const draftYear = (opts.startYear || 2026) - proYears;
    const growthType = pick(['early', 'normal', 'normal', 'late', 'super_late']);

    const player = {
      id: nextId('pl'),
      name,
      teamId: opts.teamId,
      nationality,
      isForeign,
      isPitcher,
      mainPos: opts.mainPos,
      throws: isPitcher ? (Math.random() < 0.28 ? 'L' : 'R') : 'R',
      bats: Math.random() < 0.36 ? 'L' : (Math.random() < 0.08 ? 'S' : 'R'),
      age,
      proYears,
      draftYear,
      draftRank: isForeign ? '新外国人' : (isIkusei ? `育成${randInt(1, 4)}位` : `ドラフト${randInt(1, 6)}位`),
      number: isIkusei ? String(randInt(120, 149)) : String(randInt(1, 99)),
      rosterStatus: isIkusei ? 'ikusei' : (tier === 'star' || tier === 'regular' ? '1gun' : '2gun'),
      pitching,
      batting,
      posProficiency,
      defensiveInnings,
      catcherLead,
      abilities,
      stars: 0,
      // 動態浮動潛力上限（可隨實戰、覺醒、海外留學、低潮動態浮動）
      potentialCeiling: 0,
      growthType,
      // 體力、調子、傷勢與王牌低潮狀態
      condition: randInt(-1, 1), // -2(絶不調) ~ +2(絶好調)
      fatigue: randInt(0, 15),
      injuryDays: 0,
      injuryName: '',
      slumpState: {
        active: false,
        severity: 0,        // 0 ~ 1
        daysLeft: 0,
        isAceSlump: false,
        reboundBoost: 0     // 低潮結束後隔年反彈加成
      },
      // 薪資、合約與チーム愛（忠誠度）
      salary: 0, // 万円
      contractYearsLeft: tier === 'star' && Math.random() < 0.3 ? randInt(2, 3) : 1,
      teamLove: isForeign ? randInt(48, 68) : randInt(58, 82),
      ego: randInt(25, 90), // 自尊心：影響極端壓薪時主動自由契約的極低機率
      faYearsAccum: Math.min(9, proYears),
      postingInterest: !isForeign && tier === 'star' && age >= 25 && age <= 30 && Math.random() < 0.35,
      // 練習設定
      training: {
        menuId: isPitcher ? 'control' : 'contact',
        intensity: 'normal',
        subPosTarget: isPitcher ? null : '1B',
        progress: 0
      },
      // 選秀至今成長表
      growthHistory: [],
      // 成績與獎項
      seasonStats: createEmptySeasonStats(),
      careerStats: createEmptySeasonStats(),
      awards: []
    };

    calculateStarRating(player);

    // 依星數與成長型設定初始浮動潛力天花板
    const ceilingRoom =
      age <= 22 ? randInt(90, 260) :
      age <= 26 ? randInt(35, 130) :
      age <= 30 ? randInt(5, 55) : 0;
    player.potentialCeiling = clamp(player.stars + ceilingRoom, 120, 880);

    // 薪資依星數與年資合理定價（維持 12 球團平衡起跑）
    if (isIkusei) {
      player.salary = randInt(280, 420);
    } else if (isForeign) {
      player.salary = Math.round(clamp(player.stars * 28, 4000, 22000) / 100) * 100;
    } else {
      const rawSal = Math.pow(Math.max(1, player.stars - 80), 1.52) * 1.15;
      player.salary = Math.round(clamp(rawSal, 500, 32000) / 50) * 50;
    }

    // 寫入選秀至今的成長歷程（至少包含入團與開季點）
    const entryStars = Math.max(60, player.stars - Math.min(180, proYears * randInt(8, 22)));
    player.growthHistory.push({
      year: draftYear,
      age: Math.max(18, age - proYears),
      stars: entryStars,
      note: isForeign ? '入団（助っ人外国人）' : `${player.draftRank} 入団`
    });
    if (proYears >= 2) {
      player.growthHistory.push({
        year: (opts.startYear || 2026) - 1,
        age: age - 1,
        stars: Math.max(entryStars, player.stars - randInt(-12, 20)),
        note: '前年シーズン終了'
      });
    }
    player.growthHistory.push({
      year: opts.startYear || 2026,
      age,
      stars: player.stars,
      note: '今季開幕'
    });

    return player;
  }

  function generateTeamRoster(teamId, startYear) {
    const players = [];
    const add = (mainPos, tier, extra) => {
      players.push(createPlayer(Object.assign({ teamId, mainPos, tier, startYear }, extra || {})));
    };

    // 投手 16 人（先發 7、中繼 7、守護神 2，含主力/二軍/育成）
    add('P', 'star',     { pitcherRole: 'SP' });
    add('P', 'star',     { pitcherRole: 'CL' });
    add('P', 'regular',  { pitcherRole: 'SP' });
    add('P', 'regular',  { pitcherRole: 'SP' });
    add('P', 'regular',  { pitcherRole: 'SP' });
    add('P', 'regular',  { pitcherRole: 'RP' });
    add('P', 'regular',  { pitcherRole: 'RP' });
    add('P', 'regular',  { pitcherRole: 'RP' });
    add('P', 'bench',    { pitcherRole: 'SP' });
    add('P', 'bench',    { pitcherRole: 'RP' });
    add('P', 'bench',    { pitcherRole: 'RP' });
    add('P', 'prospect', { pitcherRole: 'SP' });
    add('P', 'prospect', { pitcherRole: 'RP' });
    add('P', 'ikusei',   { pitcherRole: 'SP' });
    // 外國人投手 1-2 名（其中日本ハム・楽天・ソフトB・西武固定配置台灣籍旅日好手）
    const tpeTeams = ['F', 'E', 'H', 'L'];
    if (tpeTeams.includes(teamId)) {
      add('P', 'regular', { pitcherRole: Math.random() < 0.5 ? 'SP' : 'RP', nationality: 'TPE' });
    } else {
      add('P', 'regular', { pitcherRole: pick(['SP', 'RP', 'CL']), nationality: pick(['USA', 'DOM', 'VEN', 'CUB']) });
    }
    add('P', 'bench', { pitcherRole: 'RP', nationality: pick(['USA', 'DOM', 'VEN']) });

    // 捕手 3 人
    add('C', 'regular');
    add('C', 'bench');
    add('C', 'prospect');

    // 內野手 9 人
    add('1B', 'star');
    add('2B', 'regular');
    add('3B', 'star');
    add('SS', 'regular');
    add('1B', 'regular', { nationality: pick(['USA', 'DOM', 'CUB', 'VEN']) });
    add('2B', 'bench');
    add('3B', 'bench');
    add('SS', 'prospect');
    add('3B', 'ikusei');

    // 外野手 8 人
    add('CF', 'star');
    add('LF', 'regular');
    add('RF', 'regular');
    add('LF', 'regular', { nationality: tpeTeams.includes(teamId) && Math.random() < 0.4 ? 'TPE' : pick(['USA', 'DOM', 'VEN']) });
    add('CF', 'bench');
    add('RF', 'bench');
    add('OF' === 'LF' ? 'LF' : 'RF', 'prospect');
    add('CF', 'ikusei');

    // 整理一軍登錄上限（29人先上1軍，其餘2軍/育成）
    let count1Gun = 0;
    players.forEach((p) => {
      if (p.rosterStatus === '1gun') {
        if (count1Gun < 29) count1Gun++;
        else p.rosterStatus = '2gun';
      }
    });

    return players;
  }

  function createInitialTeamObject(cfg, startYear) {
    const roster = generateTeamRoster(cfg.id, startYear);
    return {
      id: cfg.id,
      name: cfg.name,
      shortName: cfg.shortName,
      league: cfg.league,
      color: cfg.color,
      subColor: cfg.subColor,
      stadium: cfg.stadium,
      capacity: cfg.capacity,
      // 12 球團平等初始財務與設施
      funds: INITIAL_FUNDS,
      startingFundsThisYear: INITIAL_FUNDS,
      sponsorPlanId: 'balanced',
      budgetFrozen: false, // 連續赤字時老闆介入凍結 FA/洋將預算
      deficitYears: 0,
      fanPopularity: 55,   // 0..100，影響票房與上座率
      reputation: 50,      // 0..100，球隊聲譽（影響選秀調查與交涉）
      // 國內球探團隊 3 維度（加 reputation 共 4 維度）
      scoutTeam: {
        investigation: 50, // 調查力
        analysis: 50,      // 分析力
        network: 50        // 人脈
      },
      facilities: {
        batting: 2,
        defense: 2,
        farm: 2,
        medical: 2
      },
      coaches: {
        batting:  { name: `${pick(JP_SURNAMES)} 打撃コーチ`,  rank: 'B', skill: 65, teachAbility: '広角打法', salary: 3500 },
        pitching: { name: `${pick(JP_SURNAMES)} 投手コーチ`,  rank: 'B', skill: 65, teachAbility: 'キレ○',   salary: 3500 },
        defense:  { name: `${pick(JP_SURNAMES)} 守備コーチ`,  rank: 'C', skill: 55, teachAbility: '守備職人', salary: 2500 }
      },
      ownerGoal: 'A 級別（聯盟前 3 名）',
      ownerGoalTargetRank: 3,
      // 本季收支明細
      finances: {
        ticketIncome: 0,
        merchIncome: 0,
        sponsorIncome: 0,
        postingIncome: 0,
        salaryExpense: 0,
        upkeepExpense: 0,
        acquisitionExpense: 0
      },
      // 本季戰績
      record: { w: 0, l: 0, d: 0, rs: 0, ra: 0, homeGames: 0, totalAttendance: 0, streak: 0 },
      lastYearRank: 4,
      lastYearWinPct: 0.500,
      // 本季評分歷史
      managerEvaluations: [],
      // 陣容與打順／輪值
      roster,
      lineupIds: [],     // 9 人打順（自動初始化）
      rotationIds: [],   // 6 人先發輪值
      rotationIndex: 0,
      overseasUsedThisYear: false,
      campUsedSpring: false,
      campUsedAutumn: false
    };
  }

  function autoSetLineupAndRotation(team) {
    const active = team.roster.filter((p) => p.rosterStatus === '1gun' && p.injuryDays === 0);
    const pitchers = active.filter((p) => p.isPitcher).sort((a, b) => b.stars - a.stars);
    const sp = pitchers.filter((p) => p.pitching.role === 'SP');
    const chosenRot = sp.slice(0, 6);
    if (chosenRot.length < 6) {
      pitchers.forEach((p) => {
        if (chosenRot.length < 6 && !chosenRot.includes(p)) chosenRot.push(p);
      });
    }
    team.rotationIds = chosenRot.map((p) => p.id);

    const batters = active.filter((p) => !p.isPitcher).sort((a, b) => b.stars - a.stars);
    // 盡量確保有 1 名捕手
    const catchers = batters.filter((p) => p.mainPos === 'C' || (p.posProficiency.C || 0) >= 60);
    const lineup = [];
    if (catchers.length > 0) lineup.push(catchers[0]);
    for (const b of batters) {
      if (lineup.length >= 9) break;
      if (!lineup.includes(b)) lineup.push(b);
    }
    // 依打擊特性略排打順（高走力放前、長打放 3-5 棒）
    lineup.sort((a, b) => (b.batting.power + b.batting.contact) - (a.batting.power + a.batting.contact));
    team.lineupIds = lineup.map((p) => p.id);
  }

  // =========================================================
  // 8. 真實 NPB 143 場賽程生成器（含 6 月交流戰）
  // =========================================================
  function formatDateISO(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysISO(iso, days) {
    const dt = new Date(iso + 'T00:00:00');
    dt.setDate(dt.getDate() + days);
    return formatDateISO(dt);
  }

  /**
   * 產生單季完整賽程（每隊 143 場：同聯盟 125 場 ＋ 交流戰 18 場）
   * 並標記重要日程（開幕、交流戰、7/31 支配下截止、季賽結束）
   */
  function generateSeasonSchedule(year) {
    const cl = TEAMS_CONFIG.filter((t) => t.league === 'CL').map((t) => t.id);
    const pl = TEAMS_CONFIG.filter((t) => t.league === 'PL').map((t) => t.id);

    // 產生 6 隊標準循環對戰輪次（5 輪 × 3 場 = 15 場）
    function makeLeagueRounds(ids) {
      const rounds = [];
      const arr = ids.slice();
      const n = arr.length;
      for (let r = 0; r < n - 1; r++) {
        const pairs = [];
        for (let i = 0; i < n / 2; i++) {
          pairs.push([arr[i], arr[n - 1 - i]]);
        }
        rounds.push(pairs);
        const last = arr.pop();
        arr.splice(1, 0, last);
      }
      return rounds;
    }

    const clRounds = makeLeagueRounds(cl);
    const plRounds = makeLeagueRounds(pl);

    // 建立每日賽程表：Array<{ date, phase, games: [{home, away, isInterleague}] }>
    const schedule = [];
    let cursor = `${year}-03-27`; // 3 月下旬開幕

    function pushSeries(pairs, numGames, phase, isInterleague, flipHome) {
      for (let g = 0; g < numGames; g++) {
        // 避開週一（NPB 例行移動日）
        while (new Date(cursor + 'T00:00:00').getDay() === 1) {
          schedule.push({ date: cursor, phase, games: [], note: '移動日' });
          cursor = addDaysISO(cursor, 1);
        }
        const dayGames = pairs.map(([a, b]) => ({
          home: flipHome ? b : a,
          away: flipHome ? a : b,
          isInterleague: !!isInterleague,
          played: false,
          result: null
        }));
        schedule.push({ date: cursor, phase, games: dayGames });
        cursor = addDaysISO(cursor, 1);
      }
    }

    // 上半季聯盟戰（各對戰 4 個 3 連戰 = 12 場 × 5 對手 = 60 場）
    for (let cycle = 0; cycle < 4; cycle++) {
      for (let r = 0; r < 5; r++) {
        const combined = clRounds[r].concat(plRounds[r]);
        pushSeries(combined, 3, 'regular', false, cycle % 2 === 1);
      }
    }

    // 6 月交流戰（各隊對另一聯盟 6 隊各打 3 場 = 18 場）
    for (let shift = 0; shift < 6; shift++) {
      const pairs = [];
      for (let i = 0; i < 6; i++) {
        pairs.push([cl[i], pl[(i + shift) % 6]]);
      }
      pushSeries(pairs, 3, 'interleague', true, shift % 2 === 1);
    }

    // 下半季聯盟戰（再打 4 個 3 連戰 ＋ 1 個 1 場補賽 = 65 場，總計 60 + 18 + 65 = 143 場）
    for (let cycle = 0; cycle < 4; cycle++) {
      for (let r = 0; r < 5; r++) {
        const combined = clRounds[r].concat(plRounds[r]);
        pushSeries(combined, 3, 'regular', false, cycle % 2 === 0);
      }
    }
    for (let r = 0; r < 5; r++) {
      const combined = clRounds[r].concat(plRounds[r]);
      pushSeries(combined, 1, 'regular', false, r % 2 === 1);
    }

    return schedule;
  }

  // =========================================================
  // 9. 完整遊戲狀態初始化（支援 1P / 2P 同盟同日鎖定）
  // =========================================================
  function createNewGameState(options) {
    const opts = options || {};
    const startYear = opts.startYear || 2026;
    const mode = opts.mode === '2P' ? '2P' : '1P';
    const p1TeamId = opts.p1TeamId || 'H';
    let p2TeamId = mode === '2P' ? (opts.p2TeamId || 'F') : null;

    // 2P 強制同聯盟不同球隊檢查
    if (mode === '2P') {
      const t1 = TEAMS_CONFIG.find((t) => t.id === p1TeamId);
      const t2 = TEAMS_CONFIG.find((t) => t.id === p2TeamId);
      if (!t2 || t2.id === t1.id || t2.league !== t1.league) {
        const fallback = TEAMS_CONFIG.find((t) => t.league === t1.league && t.id !== t1.id);
        p2TeamId = fallback.id;
      }
    }

    const teams = {};
    TEAMS_CONFIG.forEach((cfg) => {
      const team = createInitialTeamObject(cfg, startYear);
      autoSetLineupAndRotation(team);
      teams[cfg.id] = team;
    });

    const schedule = generateSeasonSchedule(startYear);

    return {
      version: '1.0.0',
      mode, // '1P' | '2P'
      p1TeamId,
      p2TeamId,
      activePerspective: '1P', // 單機切換或本機所屬視角
      cpuDifficulty: opts.cpuDifficulty || 'normal',
      year: startYear,
      currentDate: `${startYear}-02-01`, // 從春季キャンプ開始，銜接開季與完整年度行事曆
      phase: 'spring_camp', // spring_camp | regular | postseason | draft | contract | posting | international | offseason
      scheduleIndex: 0,
      schedule,
      teams,
      // 自由契約市場（季中解約 / 談判決裂主動離隊皆會進入此池）
      freeAgents: [],
      // 2P 完全獨立不撞人的外國人探索池
      foreignPools: {
        p1: [],
        p2: []
      },
      // 國內選秀名單池（每年春季刷新）
      draftPool: [],
      draftState: null,
      // 季後賽狀態（CS + 日本大賽）
      postseason: null,
      // 國際賽狀態（WBC / 12強 / APBC）
      international: null,
      // 待處理談薪／Posting／交易提案
      pendingContracts: {},
      pendingPostings: [],
      pendingTrades: [],
      // 早送り自動煞車條件設定
      autoStop: {
        injury: true,
        awakening: true,
        keyDates: true,
        p1VsP2: true,
        aceSlump: true
      },
      // 紀錄室（歷代戰績、冠軍、歷代名單、獎項、通算、國際賽紀錄）
      recordsRoom: {
        yearlyChampions: [],
        historicalRosters: {}, // { "2026_H": [ { name, mainPos, stars, statsSummary } ] }
        yearlyAwards: [],
        singleSeasonRecords: {
          avg: { val: 0, player: '-', teamId: '-', year: 0 },
          hr:  { val: 0, player: '-', teamId: '-', year: 0 },
          rbi: { val: 0, player: '-', teamId: '-', year: 0 },
          sb:  { val: 0, player: '-', teamId: '-', year: 0 },
          era: { val: 99, player: '-', teamId: '-', year: 0 },
          w:   { val: 0, player: '-', teamId: '-', year: 0 },
          k:   { val: 0, player: '-', teamId: '-', year: 0 },
          sv:  { val: 0, player: '-', teamId: '-', year: 0 }
        },
        internationalHistory: [],
        retiredHallOfFame: []
      },
      // 遊戲內事件日誌
      logs: [
        { date: `${startYear}-02-01`, type: 'system', text: `${startYear}年シーズン開幕準備！全12球団同額資金（18億円）でスタート。` }
      ]
    };
  }

  // 匯出公開介面
  PawaSim.Data = {
    INITIAL_FUNDS,
    ROSTER_1GUN_LIMIT,
    TEAMS_CONFIG,
    POSITIONS,
    POS_LABEL_JA,
    POSITION_COLOR_TIERS,
    CATCHER_LEAD_LABELS,
    CPU_DIFFICULTIES,
    PITCH_TYPES,
    SPECIAL_ABILITIES,
    TRAINING_MENUS,
    TRAINING_INTENSITY,
    FACILITY_DEFS,
    SPONSOR_PLANS,
    OVERSEAS_STUDY_DESTINATIONS,
    getPositionGroup,
    getProficiencyTier,
    getNameplateSegments,
    scoreToRank,
    getInternationalTournament,
    calculateStarRating,
    createEmptySeasonStats,
    createPlayer,
    autoSetLineupAndRotation,
    formatDateISO,
    addDaysISO,
    generateSeasonSchedule,
    createNewGameState,
    nextId,
    randInt,
    pick,
    clamp,
    JP_SURNAMES,
    JP_GIVEN,
    FOREIGN_NAMES
  };
})(window);
