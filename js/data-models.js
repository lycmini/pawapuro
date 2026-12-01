/* =========================================================
 * js/data-models.js
 * 核心資料模型（完整無刪減版）：
 * - NPB 12球團主場與球場係數
 * - 完整日職 26 球種庫（含シンキングスプリット／SFF／縦スライダー等）
 * - 青特・金特・赤特完整特能定義表
 * - 野手四維（ミート・パワー・巧打・選球）、9守位適性、成長型與潛力上限
 * - 投手均速／最速、プロスピ球種加權與起用法
 * - 春季キャンプ完整練習矩陣（含教練聯動特訓與全守位轉向）
 * ========================================================= */
(function (global) {
  'use strict';

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const randFloat = (min, max) => Math.random() * (max - min) + min;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // 12 球團主場、聯盟、代表色與真實球場係數（Park Factor）
  const TEAMS_CONFIG = [
    // セ・リーグ (CL - 無 DH)
    { id: 'G',  league: 'CL', name: '読売ジャイアンツ',         shortName: '巨人',       code: 'G',  stadium: '東京ドーム',         color: '#f97316', subColor: '#111827', pf: { hr: 1.18, hit: 1.03 } },
    { id: 'T',  league: 'CL', name: '阪神タイガース',           shortName: '阪神',       code: 'T',  stadium: '阪神甲子園球場',     color: '#eab308', subColor: '#111827', pf: { hr: 0.76, hit: 0.98 } },
    { id: 'DB', league: 'CL', name: '横浜DeNAベイスターズ',     shortName: 'DeNA',       code: 'B',  stadium: '横浜スタジアム',     color: '#0284c7', subColor: '#1e3a8a', pf: { hr: 1.15, hit: 1.03 } },
    { id: 'C',  league: 'CL', name: '広島東洋カープ',           shortName: '広島',       code: 'C',  stadium: 'マツダスタジアム',   color: '#dc2626', subColor: '#7f1d1d', pf: { hr: 0.92, hit: 1.01 } },
    { id: 'S',  league: 'CL', name: '東京ヤクルトスワローズ',   shortName: 'ヤクルト',   code: 'S',  stadium: '明治神宮野球場',     color: '#16a34a', subColor: '#1e3a8a', pf: { hr: 1.28, hit: 1.04 } },
    { id: 'D',  league: 'CL', name: '中日ドラゴンズ',           shortName: '中日',       code: 'D',  stadium: 'バンテリンドーム',   color: '#1d4ed8', subColor: '#172554', pf: { hr: 0.72, hit: 0.97 } },
    // パ・リーグ (PL - 有 DH)
    { id: 'H',  league: 'PL', name: '福岡ソフトバンクホークス', shortName: 'ソフトバンク', code: 'H', stadium: 'みずほPayPayドーム', color: '#facc15', subColor: '#111827', pf: { hr: 1.04, hit: 1.01 } },
    { id: 'F',  league: 'PL', name: '北海道日本ハムファイターズ', shortName: '日本ハム', code: 'F',  stadium: 'エスコンフィールド', color: '#0ea5e9', subColor: '#0f172a', pf: { hr: 1.12, hit: 1.01 } },
    { id: 'M',  league: 'PL', name: '千葉ロッテマリーンズ',     shortName: 'ロッテ',     code: 'M',  stadium: 'ZOZOマリン',         color: '#1f2937', subColor: '#e5e7eb', pf: { hr: 0.94, hit: 0.99 } },
    { id: 'E',  league: 'PL', name: '東北楽天ゴールデンイーグルス', shortName: '楽天',   code: 'E',  stadium: '楽天モバイルパーク', color: '#991b1b', subColor: '#450a0a', pf: { hr: 0.98, hit: 1.00 } },
    { id: 'Bs', league: 'PL', name: 'オリックス・バファローズ', shortName: 'オリックス', code: 'Bs', stadium: '京セラドーム',       color: '#1e293b', subColor: '#ca8a04', pf: { hr: 0.85, hit: 0.99 } },
    { id: 'L',  league: 'PL', name: '埼玉西武ライオンズ',       shortName: '西武',       code: 'L',  stadium: 'ベルーナドーム',     color: '#1e3a8a', subColor: '#0f172a', pf: { hr: 0.96, hit: 1.00 } }
  ];

  const POS_LABEL_JA = {
    P: '投', C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右', OF: '外', DH: 'DH'
  };

  const ALL_FIELD_POSITIONS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

  // 成長型定義（顛峰年齡、成長速率與抗衰退係數）
  const GROWTH_TYPES = {
    '早熟':   { peakAge: 26, earlyRate: 1.35, declineRate: 1.20 },
    '普通':   { peakAge: 29, earlyRate: 1.05, declineRate: 1.00 },
    '晩成':   { peakAge: 32, earlyRate: 0.90, declineRate: 0.78 },
    '超晩成': { peakAge: 34, earlyRate: 0.82, declineRate: 0.62 }
  };

  // パワプロ能力等級換算法則 (S~G)
  function getRank(val) {
    if (val >= 90) return 'S';
    if (val >= 80) return 'A';
    if (val >= 70) return 'B';
    if (val >= 60) return 'C';
    if (val >= 50) return 'D';
    if (val >= 40) return 'E';
    if (val >= 30) return 'F';
    return 'G';
  }

  // 調子 1(絕不調) ~ 5(絕好調) 對應係數
  const CONDITION_MULT = { 1: 0.92, 2: 0.96, 3: 1.00, 4: 1.04, 5: 1.08 };

  // 投手與野手起用法清單
  const PITCHER_USAGE_SP = ['完投', 'スタミナ限界', '調子次第', '球数制限'];
  const PITCHER_USAGE_RP = ['中継ぎエース', '接戦時', 'リード時', 'ビハインドでも', '守護神'];
  const BATTER_USAGE_LIST = ['スタメン固定', '調子次第', '対左先発', '代打の切り札', '代走要員', '守備固め'];

  // 完整 NPB 26 種變化球定義與十字方向（含揮空率與滾飛球傾向）
  // dir: UP(第二直球系) | LEFT(シュート系) | DOWN_LEFT(シンカー系) | DOWN(フォーク/チェンジ) | DOWN_RIGHT(カーブ/ナックル) | RIGHT(スライダー/カット)
  const PITCH_CATALOG = [
    { name: 'ツーシームファスト', dir: 'UP',         baseWhiff: 0.96, gbBonus: 0.08 },
    { name: 'ムービングファスト', dir: 'UP',         baseWhiff: 0.98, gbBonus: 0.07 },
    { name: 'スライダー',         dir: 'RIGHT',      baseWhiff: 1.05, gbBonus: 0.02 },
    { name: 'カットボール',       dir: 'RIGHT',      baseWhiff: 0.99, gbBonus: 0.06 },
    { name: 'Hスライダー',        dir: 'RIGHT',      baseWhiff: 1.13, gbBonus: 0.03 },
    { name: '縦スライダー',       dir: 'DOWN',       baseWhiff: 1.11, gbBonus: 0.03 },
    { name: 'スラーブ',           dir: 'DOWN_RIGHT', baseWhiff: 1.07, gbBonus: 0.02 },
    { name: 'カーブ',             dir: 'DOWN_RIGHT', baseWhiff: 0.96, gbBonus: 0.04 },
    { name: 'スローカーブ',       dir: 'DOWN_RIGHT', baseWhiff: 0.94, gbBonus: 0.03 },
    { name: 'ドロップカーブ',     dir: 'DOWN_RIGHT', baseWhiff: 1.04, gbBonus: 0.05 },
    { name: 'ナックルカーブ',     dir: 'DOWN_RIGHT', baseWhiff: 1.09, gbBonus: 0.05 },
    { name: 'フォーク',           dir: 'DOWN',       baseWhiff: 1.19, gbBonus: 0.06 },
    { name: 'スプリット',         dir: 'DOWN',       baseWhiff: 1.17, gbBonus: 0.07 },
    { name: 'SFF',                dir: 'DOWN',       baseWhiff: 1.16, gbBonus: 0.06 },
    { name: 'Vスライダー',        dir: 'DOWN',       baseWhiff: 1.12, gbBonus: 0.03 },
    { name: 'チェンジアップ',     dir: 'DOWN',       baseWhiff: 1.06, gbBonus: 0.05 },
    { name: 'サークルチェンジ',   dir: 'DOWN',       baseWhiff: 1.09, gbBonus: 0.06 },
    { name: 'パーム',             dir: 'DOWN',       baseWhiff: 1.03, gbBonus: 0.04 },
    { name: 'ナックル',           dir: 'DOWN',       baseWhiff: 1.14, gbBonus: 0.01 },
    { name: 'シンカー',           dir: 'DOWN_LEFT',  baseWhiff: 1.03, gbBonus: 0.09 },
    { name: '高速シンカー',       dir: 'DOWN_LEFT',  baseWhiff: 1.08, gbBonus: 0.10 },
    { name: 'シンキングスプリット', dir: 'DOWN_LEFT', baseWhiff: 1.15, gbBonus: 0.09 },
    { name: 'スクリュー',         dir: 'DOWN_LEFT',  baseWhiff: 1.05, gbBonus: 0.06 },
    { name: 'シュート',           dir: 'LEFT',       baseWhiff: 0.95, gbBonus: 0.08 },
    { name: 'Hシュート',          dir: 'LEFT',       baseWhiff: 1.04, gbBonus: 0.08 },
    { name: 'ワンシーム',         dir: 'LEFT',       baseWhiff: 1.02, gbBonus: 0.09 }
  ];

  // 完整青特・金特・赤特資料庫（統一供應模擬引擎、星數計算與能力卡說明）
  const ABILITY_CATALOG = {
    // 金特
    'アーチスト':         { type: 'gold', role: 'batter',  stars: 30, desc: '高彈道全壘打重砲金特，顯著提高全壘打率與長打力。' },
    '安打製造機':         { type: 'gold', role: 'batter',  stars: 30, desc: '頂尖安打輸出金特，大幅拉升場內擊球安打率 (BABIP)。' },
    '怪物球威':           { type: 'gold', role: 'pitcher', stars: 30, desc: '壓倒性直球球威金特，大幅壓低長打與全壘打並提升三振。' },
    'ドクターK':          { type: 'gold', role: 'pitcher', stars: 28, desc: '三振機器金特，對戰各類型打者時奪三振率顯著提高。' },
    '変幻自在':           { type: 'gold', role: 'pitcher', stars: 28, desc: '配球魔術師金特，顯著放大變化球壓制力與控球穩定度。' },
    // 野手青特
    'パワーヒッター':     { type: 'blue', role: 'batter',  stars: 16, desc: '更容易擊出高角度全壘打，長打與本壘打率上升。' },
    'アベレージヒッター': { type: 'blue', role: 'batter',  stars: 16, desc: '擊球落點精準，安打率與整體打擊率穩定提升。' },
    '広角打法':           { type: 'blue', role: 'batter',  stars: 14, desc: '反方向也能打出強勁飛球，提升全壘打與長打機率。' },
    'プルヒッター':       { type: 'blue', role: 'batter',  stars: 13, desc: '拉打時擊球初速與全壘打威脅提升。' },
    '流し打ち':           { type: 'blue', role: 'batter',  stars: 12, desc: '巧打推打安打率提升，兩好球後不易遭到三振。' },
    'ラインドライブ':     { type: 'blue', role: 'batter',  stars: 13, desc: '平飛球比例上升，二壘打與場內安打率提高。' },
    'インコースヒッター': { type: 'blue', role: 'batter',  stars: 11, desc: '擅長處理內角速球，對抗高球威投手時安打率提升。' },
    'マルチ弾':           { type: 'blue', role: 'batter',  stars: 10, desc: '單場擊出首支全壘打後手感發燙，後續打席開轟率上升。' },
    '初球○':             { type: 'blue', role: 'batter',  stars: 11, desc: '積極進攻第一球，安打率與長打率小幅加成。' },
    '選球眼':             { type: 'blue', role: 'batter',  stars: 13, desc: '極佳好球帶辨識力，額外提升四壞球保送率 (BB%)。' },
    'チャンス':           { type: 'blue', role: 'batter',  stars: 12, desc: '得點圈有人時集中力提升，安打與長打輸出強化。' },
    '代打○':             { type: 'blue', role: 'batter',  stars: 11, desc: '以代打身分上場時打擊能力顯著加成。' },
    'バント○':           { type: 'blue', role: 'batter',  stars: 8,  desc: '犧牲觸擊成功率極高，確實推進壘上跑者。' },
    '盗塁B':              { type: 'blue', role: 'batter',  stars: 11, desc: '起跑時機優異，盜壘企圖與成功率上升。' },
    '走塁B':              { type: 'blue', role: 'batter',  stars: 10, desc: '跑壘判斷佳，安打時額外進壘與三壘打率提升。' },
    '守備職人':           { type: 'blue', role: 'batter',  stars: 13, desc: '頂尖守備範圍與處理穩定度，降低團隊被安打與失誤率。' },
    'レーザービーム':     { type: 'blue', role: 'batter',  stars: 11, desc: '外野長傳精準強勁，壓制跑者推進與失分。' },
    'キャッチャーB':      { type: 'blue', role: 'batter',  stars: 16, desc: '配球引導與接捕極佳，大幅降低本隊投手的失分與保送。' },
    'ムード○':           { type: 'blue', role: 'batter',  stars: 12, desc: '帶動球隊氣勢，在場上時提升全隊打線微幅輸出。' },
    // 投手青特
    '奪三振':             { type: 'blue', role: 'pitcher', stars: 15, desc: '兩好球後決勝球威力強化，三振率顯著提高。' },
    'キレ○':             { type: 'blue', role: 'pitcher', stars: 15, desc: '變化球起變點晚且犀利，全面提高球種壓制力。' },
    'ノビB':              { type: 'blue', role: 'pitcher', stars: 14, desc: '直球尾勁極強，體感球速高於測速，壓制安打與長打。' },
    '対ピンチ':           { type: 'blue', role: 'pitcher', stars: 13, desc: '得點圈危機時控球與球威同步上升。' },
    '対左打者':           { type: 'blue', role: 'pitcher', stars: 11, desc: '面對左打者時變化球與壓制力額外強化。' },
    '打たれ強さ':         { type: 'blue', role: 'pitcher', stars: 11, desc: '被連續安打或失分後不易崩盤，維持原有球威與控球。' },
    'ナチュラルシュート': { type: 'blue', role: 'pitcher', stars: 10, desc: '直球帶有自然內角下沉尾勁，誘發滾地球並減少長打。' },
    'スタミナB':          { type: 'blue', role: 'pitcher', stars: 11, desc: '續航耐力優異，後段局數較不易疲勞掉速。' },
    '緩急○':             { type: 'blue', role: 'pitcher', stars: 12, desc: '速球與慢速變化球搭配得宜，擾亂打者節奏降低安打率。' },
    'クロスファイヤー':   { type: 'blue', role: 'pitcher', stars: 11, desc: '對角線進壘角度犀利，提升三振與壓制力。' },
    // 赤特
    '三振':               { type: 'red',  role: 'batter',  stars: -15, desc: '兩好球後較容易追打壞球揮空，三振率上升。' },
    'チャンスF':          { type: 'red',  role: 'batter',  stars: -14, desc: '得點圈有人時容易緊繃，打擊表現下滑。' },
    'エラー':             { type: 'red',  role: 'batter',  stars: -12, desc: '守備處理較不穩定，發生失誤機率上升。' },
    '併殺':               { type: 'red',  role: 'batter',  stars: -10, desc: '一壘有人時擊出滾地雙殺打的機率提高。' },
    '四球':               { type: 'red',  role: 'pitcher', stars: -16, desc: '控球易出現波動，四壞球保送率明顯上升。' },
    '一発':               { type: 'red',  role: 'pitcher', stars: -16, desc: '失投偏高時容易遭重砲扛出大牆，被全壘打率上升。' },
    '抜け球':             { type: 'red',  role: 'pitcher', stars: -14, desc: '球路偶爾飄高進紅中，被安打與長打機率增加。' },
    'スロースターター':   { type: 'red',  role: 'pitcher', stars: -12, desc: '比賽前兩局尚未熱開，開局球威與控球較不穩定。' }
  };

  // 春季キャンプ／練習設定完整菜單（含基本、球種強化習得、教練特訓與全守位轉向）
  const TRAINING_MENUS = [
    { id: 'auto',             cat: 'basic',   role: 'all',     label: 'おまかせ',             target: 'auto',                  desc: '依選手類型與年齡自動平衡成長。' },
    // 投手基本練習
    { id: 'avgVelocity',      cat: 'basic',   role: 'pitcher', label: '球速練習LV4',          target: 'avgVelocity',           desc: '強化常態均速與危機最速上限。' },
    { id: 'control',          cat: 'basic',   role: 'pitcher', label: '制球練習LV4',          target: 'control',               desc: '提升コントロール，降低四壞球率。' },
    { id: 'stamina',          cat: 'basic',   role: 'pitcher', label: 'スタミナ強化LV4',      target: 'stamina',               desc: '提升續航力與後段局數掉速抗性。' },
    { id: 'pitchUp',          cat: 'basic',   role: 'pitcher', label: '変化球強化LV4',        target: 'pitchUp',               desc: '強化主力變化球的變化量與キレ銳度。' },
    { id: 'forkUp',           cat: 'basic',   role: 'pitcher', label: 'フォーク強化LV4',      target: 'upgrade:フォーク',      desc: '重點打磨縱向決勝球フォーク／スプリット。' },
    { id: 'changeUp',         cat: 'basic',   role: 'pitcher', label: 'サークルチェンジ強化LV4', target: 'upgrade:チェンジアップ', desc: '重點打磨變速球系落差與銳度。' },
    { id: 'coachPitchUp',     cat: 'basic',   role: 'pitcher', label: 'コーチ変化球強化',     target: 'coach:pitchUp',         desc: '配合投手教練指導強化變化球並機率傳授青特。' },
    // 投手特殊練習（球種習得）
    { id: 'learnSlider',      cat: 'special', role: 'pitcher', label: 'スライダー習得',       target: 'learn:スライダー',      desc: '習得右橫向變化球「スライダー」。' },
    { id: 'learnHSlider',     cat: 'special', role: 'pitcher', label: 'Hスライダー習得',      target: 'learn:Hスライダー',     desc: '習得高速銳利橫向球「Hスライダー」。' },
    { id: 'learnCurve',       cat: 'special', role: 'pitcher', label: 'カーブ習得',           target: 'learn:カーブ',          desc: '習得緩急落差球種「カーブ」。' },
    { id: 'learnFork',        cat: 'special', role: 'pitcher', label: 'フォーク習得',         target: 'learn:フォーク',        desc: '習得高揮空率縱向決勝球「フォーク」。' },
    { id: 'learnSplit',       cat: 'special', role: 'pitcher', label: 'スプリット習得',       target: 'learn:スプリット',      desc: '習得高速下墜球「スプリット」。' },
    { id: 'learnChange',      cat: 'special', role: 'pitcher', label: '第2チェンジアップ習得', target: 'learn:サークルチェンジ', desc: '習得擾亂節奏的「サークルチェンジ」。' },
    { id: 'learnShoot',       cat: 'special', role: 'pitcher', label: 'シュート習得',         target: 'learn:シュート',        desc: '習得擠壓內角的「シュート」。' },
    { id: 'learnSinkSplit',   cat: 'special', role: 'pitcher', label: 'シンキングスプリット習得', target: 'learn:シンキングスプリット', desc: '習得兼具下墜與內角位移的決勝球。' },
    // 野手基本練習（四維＋守走＋教練特訓）
    { id: 'contact',          cat: 'basic',   role: 'batter',  label: 'ミート打撃練習LV4',    target: 'contact',               desc: '提升擊球形成安打的效率 (AVG/BABIP)。' },
    { id: 'power',            cat: 'basic',   role: 'batter',  label: 'パワー打撃練習LV4',    target: 'power',                 desc: '強化長打力與全壘打威脅 (ISO/HR)。' },
    { id: 'takuda',           cat: 'basic',   role: 'batter',  label: '巧打控棒練習LV4',      target: 'takuda',                desc: '強化球棒控制與耐三振能力 (降低 K%)。' },
    { id: 'eye',              cat: 'basic',   role: 'batter',  label: '選球眼強化LV4',        target: 'eye',                   desc: '強化好球帶辨識與選保送能力 (提升 BB%)。' },
    { id: 'battingAll',       cat: 'basic',   role: 'batter',  label: '打撃練習LV4',          target: 'battingAll',            desc: '均衡鍛鍊ミート、パワー與巧打。' },
    { id: 'speed',            cat: 'basic',   role: 'batter',  label: '走塁練習LV4',          target: 'speed',                 desc: '強化走力與盜壘成功率。' },
    { id: 'arm',              cat: 'basic',   role: 'batter',  label: '肩力練習LV4',          target: 'arm',                   desc: '強化傳球臂力與阻殺能力。' },
    { id: 'fielding',         cat: 'basic',   role: 'batter',  label: '総合守備練習LV4',      target: 'fielding',              desc: '同時強化守備範圍與捕球安定度。' },
    { id: 'coachPower',       cat: 'basic',   role: 'batter',  label: 'コーチパワー打撃練習', target: 'coach:power',           desc: '由打撃コーチ重點強化長打並機率傳授特能。' },
    { id: 'coachDefense',     cat: 'basic',   role: 'batter',  label: 'コーチ総合守備練習',   target: 'coach:fielding',        desc: '由守備コーチ強化守備並機率傳授守備特能。' },
    // 野手特殊練習（弾道強化＋全守位轉向）
    { id: 'trajUp',           cat: 'special', role: 'batter',  label: '弾道強化練習',         target: 'trajUp',                desc: '調整仰角提升弾道（最高至 4）。' },
    { id: 'conv_C',           cat: 'special', role: 'batter',  label: '捕手転向',             target: 'conv:C',                desc: '學習並提升捕手守備適性。' },
    { id: 'conv_1B',          cat: 'special', role: 'batter',  label: '一塁手転向',           target: 'conv:1B',               desc: '學習並提升一壘手守備適性。' },
    { id: 'conv_2B',          cat: 'special', role: 'batter',  label: '二塁手転向',           target: 'conv:2B',               desc: '學習並提升二壘手守備適性。' },
    { id: 'conv_3B',          cat: 'special', role: 'batter',  label: '三塁手転向',           target: 'conv:3B',               desc: '學習並提升三壘手守備適性。' },
    { id: 'conv_SS',          cat: 'special', role: 'batter',  label: '遊撃手転向',           target: 'conv:SS',               desc: '學習並提升遊擊手守備適性。' },
    { id: 'conv_OF',          cat: 'special', role: 'batter',  label: '外野手転向',           target: 'conv:OF',               desc: '學習並提升左・中・右外野守備適性。' }
  ];

  // 早送り設定 MENU 14 項快捷目標
  const FAST_FORWARD_TARGETS = [
    { id: 'by_date',       col: 'left',  label: '日付で選択',                 desc: '指定特定日期進行早送。' },
    { id: 'interleague_s', col: 'left',  label: 'セ・パ交流戦開幕',           desc: 'セ・パ交流戦の開幕まで日付を送ります。' },
    { id: 'interleague_e', col: 'left',  label: 'セ・パ交流戦終了',           desc: 'セ・パ交流戦の終了まで日付を送ります。' },
    { id: 'allstar',       col: 'left',  label: 'オールスターゲーム開幕',     desc: 'オールスターゲーム開幕日まで日付を送ります。' },
    { id: 'second_half',   col: 'left',  label: '後半戦開幕',                 desc: '後半戦の開幕日まで日付を送ります。' },
    { id: 'season_end',    col: 'left',  label: 'レギュラーシーズン終了',     desc: '例行賽最終戰結束為止快速推進。' },
    { id: 'cs_start',      col: 'left',  label: 'クライマックスシリーズ開幕', desc: 'CS 高潮系列賽開幕為止快速推進。' },
    { id: 'draft',         col: 'right', label: 'ドラフト会議',               desc: '選秀會議當日為止快速推進。' },
    { id: 'js_start',      col: 'right', label: '日本シリーズ開幕',           desc: '日本大賽開幕日為止快速推進。' },
    { id: 'js_end',        col: 'right', label: '日本シリーズ終了',           desc: '日本大賽分出勝負為止快速推進。' },
    { id: 'magic_on',      col: 'right', label: '優勝マジック点灯',           desc: '自軍點亮優勝魔術數字時自動停止。' },
    { id: 'clinch_near',   col: 'right', label: 'リーグ優勝直前',             desc: '魔術數字剩下 M1 時自動停止。' },
    { id: 'clinch',        col: 'right', label: 'リーグ優勝決定',             desc: '所屬聯盟優勝確定時自動停止。' },
    { id: 'starter_day',   col: 'right', label: '指定投手先発予定日',         desc: '推進至指定先發投手輪值登板日為止。' }
  ];

  // 完整單季／生涯統計結構（含犠飛、犠打、死球、雙殺、優質先發）
  function createEmptyStats() {
    return {
      // 野手
      g: 0, pa: 0, ab: 0, h: 0, doubles: 0, triples: 0, hr: 0,
      rbi: 0, r: 0, bb: 0, hbp: 0, so: 0, sh: 0, sf: 0, gdp: 0,
      sb: 0, cs: 0, errors: 0,
      // 投手
      pg: 0, gs: 0, cg: 0, sho: 0, qs: 0, w: 0, l: 0, sv: 0, hld: 0,
      ipOuts: 0, ha: 0, hra: 0, bba: 0, hb: 0, k: 0, er: 0, pitchCount: 0
    };
  }

  // 《プロスピ》式球種加權分數：主戰決勝球 50%、第二球種 30%、其餘 20%（第4球種起邊際遞減）
  function calcPitchRepertoireScore(pitches, hasKire, hasHenkaku) {
    if (!pitches || pitches.length === 0) return 20;
    const weighted = pitches
      .map((pt) => {
        const cat = PITCH_CATALOG.find((c) => c.name === pt.name);
        const whiff = cat ? cat.baseWhiff : 1.0;
        const sharp = pt.sharpness !== undefined ? pt.sharpness : 50 + pt.level * 5;
        return {
          val: (pt.level * 12.5) * whiff * (0.85 + sharp * 0.003),
          level: pt.level
        };
      })
      .sort((a, b) => b.val - a.val);

    const p1 = weighted[0] ? weighted[0].val : 0;
    const p2 = weighted[1] ? weighted[1].val : p1 * 0.45;
    let rest = 0;
    for (let i = 2; i < weighted.length; i++) {
      const decay = i === 2 ? 1.0 : Math.pow(0.55, i - 2);
      rest += weighted[i].val * decay;
    }
    const restScore = Math.min(85, rest);
    const kireBonus = hasKire ? 6.5 : 0;
    const henkakuBonus = hasHenkaku ? 9.5 : 0;
    return clamp(p1 * 0.50 + p2 * 0.30 + restScore * 0.20 + kireBonus + henkakuBonus, 18, 99);
  }

  // 計算球員星數（★1 ~ ★950，直接查 ABILITY_CATALOG 與四維／プロスピ球種）
  function calcStars(p) {
    if (!p) return 100;
    const abilBonus = (p.abilities || []).reduce((acc, a) => {
      const info = ABILITY_CATALOG[a];
      return acc + (info ? info.stars : 10);
    }, 0);

    if (p.isPitcher) {
      const pt = p.pitching;
      const avgV = pt.avgVelocity || pt.velocity || 144;
      const maxV = pt.maxVelocity || (avgV + 5);
      const abils = p.abilities || [];
      const repScore = calcPitchRepertoireScore(pt.pitches, abils.includes('キレ○'), abils.includes('変幻自在'));
      const veloScore = (avgV - 128) * 9.5 + (maxV - avgV) * 2.2;
      const raw = veloScore + pt.control * 2.15 + pt.stamina * 1.45 + repScore * 2.55 + abilBonus;
      return clamp(Math.round(raw), 80, 950);
    } else {
      const b = p.batting;
      const takuda = b.takuda !== undefined ? b.takuda : b.contact;
      const eye = b.eye !== undefined ? b.eye : 50;
      const trajScore = (b.trajectory || 2) * 18;
      const raw =
        trajScore +
        b.contact * 2.05 +
        b.power * 2.15 +
        takuda * 1.10 +
        eye * 0.95 +
        b.speed * 1.25 +
        b.arm * 0.95 +
        b.fielding * 1.20 +
        b.catching * 0.90 +
        abilBonus;
      return clamp(Math.round(raw), 75, 950);
    }
  }

  // 建立 9 守位個別適性分數
  function buildPositionAptitudes(mainPos, subPositions, baseFielding) {
    const map = {};
    const subs = new Set(subPositions || [mainPos]);
    if (subs.has('OF')) { subs.add('LF'); subs.add('CF'); subs.add('RF'); }
    ALL_FIELD_POSITIONS.forEach((pos) => {
      if (pos === mainPos) map[pos] = clamp(baseFielding || 55, 25, 98);
      else if (subs.has(pos)) map[pos] = clamp((baseFielding || 55) - 10, 20, 88);
      else map[pos] = 0;
    });
    return map;
  }

  // 建立個人各能力真實潛力上限（取代隨機估算）
  function buildPotentials(player) {
    const gt = GROWTH_TYPES[player.growthType || '普通'] || GROWTH_TYPES['普通'];
    const room = Math.max(0, (gt.peakAge - player.age) * 3) + randInt(2, 8);
    if (player.isPitcher) {
      const pt = player.pitching;
      return {
        avgVelocity: clamp(pt.avgVelocity + (player.age <= 24 ? randInt(1, 4) : randInt(0, 1)), pt.avgVelocity, 160),
        control:     clamp(pt.control + room, pt.control, 98),
        stamina:     clamp(pt.stamina + Math.round(room * 0.9), pt.stamina, 98)
      };
    }
    const b = player.batting;
    return {
      contact:  clamp(b.contact + room, b.contact, 95),
      power:    clamp(b.power + room, b.power, 98),
      takuda:   clamp((b.takuda ?? b.contact) + room + 2, b.takuda ?? b.contact, 98),
      eye:      clamp((b.eye ?? 50) + room + 2, b.eye ?? 50, 98),
      speed:    clamp(b.speed + Math.round(room * 0.65), b.speed, 98),
      arm:      clamp(b.arm + Math.round(room * 0.65), b.arm, 98),
      fielding: clamp(b.fielding + Math.round(room * 0.85), b.fielding, 98),
      catching: clamp(b.catching + Math.round(room * 0.85), b.catching, 98)
    };
  }

  // 依《プロスピ》嚴格標準生成變化球
  function generateProSpiPitches(tier) {
    const count =
      tier === 'star' ? randInt(3, 5) :
      tier === 'regular' ? randInt(3, 4) : randInt(2, 3);

    const usedDirs = new Set();
    const list = [];
    const shuffled = [...PITCH_CATALOG].sort(() => Math.random() - 0.5);

    for (const item of shuffled) {
      if (list.length >= count) break;
      if (usedDirs.has(item.dir)) continue;
      usedDirs.add(item.dir);

      const idx = list.length;
      let lvl = 2;
      if (idx === 0) {
        lvl = tier === 'star' ? (Math.random() < 0.24 ? 6 : randInt(4, 5)) :
              tier === 'regular' ? randInt(3, 4) : randInt(2, 3);
      } else if (idx === 1) {
        lvl = tier === 'star' ? randInt(3, 4) :
              tier === 'regular' ? randInt(2, 3) : randInt(1, 2);
      } else {
        lvl = tier === 'star' ? randInt(1, 3) : randInt(1, 2);
      }
      list.push({
        name: item.name,
        dir: item.dir,
        level: clamp(lvl, 1, 7),
        sharpness: clamp(46 + lvl * 7 + randInt(-5, 8), 32, 96)
      });
    }
    return list;
  }

  let _uidSeq = 1;

  // 建立完整球員物件
  function createPlayer(opts = {}) {
    const isPitcher = opts.isPitcher !== undefined ? opts.isPitcher : opts.mainPos === 'P';
    const tier = opts.tier || 'regular';
    const mainPos = opts.mainPos || (isPitcher ? 'P' : pick(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']));
    const age = opts.age || (tier === 'prospect' ? randInt(18, 22) : tier === 'star' ? randInt(24, 33) : randInt(22, 34));
    const growthType = opts.growthType || pick(['早熟', '普通', '普通', '晩成', '超晩成']);

    const tierOff =
      tier === 'star' ? 14 :
      tier === 'regular' ? 3 :
      tier === 'bench' ? -6 :
      tier === 'prospect' ? -13 : -20;

    const contactOff =
      tier === 'star' ? 11 :
      tier === 'regular' ? 1 :
      tier === 'bench' ? -7 :
      tier === 'prospect' ? -14 : -22;

    const batting = !isPitcher
      ? {
          trajectory: opts.batting?.trajectory ?? clamp(randInt(2, 3) + (tier === 'star' && Math.random() > 0.5 ? 1 : 0), 1, 4),
          contact:    opts.batting?.contact    ?? clamp(randInt(47, 59) + contactOff, 15, 92),
          power:      opts.batting?.power      ?? clamp(randInt(44, 66) + tierOff, 15, 98),
          takuda:     opts.batting?.takuda     ?? clamp(randInt(44, 65) + Math.round(tierOff * 0.7), 15, 96),
          eye:        opts.batting?.eye        ?? clamp(randInt(44, 64) + Math.round(tierOff * 0.65), 15, 96),
          speed:      opts.batting?.speed      ?? clamp(randInt(45, 72) + Math.round(tierOff * 0.4), 20, 98),
          arm:        opts.batting?.arm        ?? clamp(randInt(46, 70) + Math.round(tierOff * 0.4), 20, 96),
          fielding:   opts.batting?.fielding   ?? clamp(randInt(46, 70) + Math.round(tierOff * 0.4), 20, 96),
          catching:   opts.batting?.catching   ?? clamp(randInt(44, 68) + Math.round(tierOff * 0.4), 20, 96)
        }
      : {
          trajectory: 1, contact: randInt(16, 28), power: randInt(15, 30),
          takuda: randInt(15, 28), eye: randInt(18, 32),
          speed: randInt(28, 46), arm: randInt(58, 76), fielding: randInt(44, 64), catching: randInt(40, 60)
        };

    const roleSlot = opts.roleSlot || (isPitcher ? (Math.random() < 0.46 ? 'SP' : 'RP') : 'POS');
    const isStarterType = roleSlot === 'SP' || roleSlot === 'SP_RP';
    const baseAvgVelo = isStarterType ? randInt(142, 149) : randInt(145, 153);
    const avgVelocity = opts.pitching?.avgVelocity ?? clamp(baseAvgVelo + Math.round(tierOff * 0.25), 132, 158);
    const maxVelocity = opts.pitching?.maxVelocity ?? clamp(avgVelocity + randInt(4, 7), avgVelocity + 3, 165);

    const pitching = isPitcher
      ? {
          avgVelocity,
          maxVelocity,
          velocity: avgVelocity,
          control: opts.pitching?.control ?? clamp(randInt(46, 66) + Math.round(tierOff * 0.8), 20, 96),
          stamina: opts.pitching?.stamina ?? (isStarterType
            ? clamp(randInt(58, 78) + Math.round(tierOff * 0.6), 45, 98)
            : clamp(randInt(32, 48) + Math.round(tierOff * 0.3), 24, 65)),
          pitches: opts.pitching?.pitches
            ? opts.pitching.pitches.map((pt) => {
                const cat = PITCH_CATALOG.find((c) => c.name === pt.name);
                return {
                  name: pt.name,
                  dir: pt.dir || (cat ? cat.dir : 'RIGHT'),
                  level: clamp(pt.level || 2, 1, 7),
                  sharpness: pt.sharpness ?? clamp(48 + (pt.level || 2) * 7, 35, 96)
                };
              })
            : generateProSpiPitches(tier),
          aptitude: opts.pitching?.aptitude || {
            sp: isStarterType ? '◎' : (roleSlot === 'SP_RP' ? '○' : '-'),
            rp: !isStarterType || roleSlot === 'SP_RP' ? '◎' : '△',
            cl: roleSlot === 'CL' ? '◎' : (!isStarterType && tier === 'star' ? '○' : '-')
          },
          usage: opts.pitching?.usage || (
            roleSlot === 'SP' ? (tier === 'star' ? 'スタミナ限界' : '調子次第') :
            roleSlot === 'CL' ? '守護神' :
            tier === 'star' ? '中継ぎエース' : '接戦時'
          )
        }
      : {
          avgVelocity: 125, maxVelocity: 130, velocity: 125, control: 20, stamina: 20,
          pitches: [], aptitude: { sp: '-', rp: '-', cl: '-' }, usage: 'ビハインドでも'
        };

    const subPositions = opts.subPositions || (['LF', 'CF', 'RF', 'OF'].includes(mainPos) ? ['LF', 'CF', 'RF'] : [mainPos]);

    const player = {
      id: opts.id || `P_${Date.now().toString(36)}_${_uidSeq++}`,
      name: opts.name || '無名選手',
      number: opts.number ?? randInt(1, 99),
      teamId: opts.teamId || 'G',
      isPitcher,
      mainPos,
      subPositions,
      positionAptitudes: opts.positionAptitudes || buildPositionAptitudes(mainPos, subPositions, batting.fielding),
      roleSlot,
      batterUsage: opts.batterUsage || (tier === 'star' ? 'スタメン固定' : '調子次第'),
      age,
      yearsPro: opts.yearsPro ?? Math.max(1, age - 18),
      growthType,
      batsThrows: opts.batsThrows || (Math.random() < 0.32 ? '右投左打' : Math.random() < 0.22 ? '左投左打' : '右投右打'),
      form: opts.form || (isPitcher ? `オーバースロー${randInt(1, 40)}` : `スタンダード${randInt(1, 99)}`),
      salary: opts.salary ?? (tier === 'star' ? randInt(12000, 45000) : tier === 'regular' ? randInt(3500, 11000) : randInt(600, 2800)),
      isFirstTeam: opts.isFirstTeam !== undefined ? opts.isFirstTeam : (tier === 'star' || tier === 'regular'),
      locked: false,
      condition: opts.condition ?? 3,
      fatigue: 0,
      injuryDays: 0,
      daysRest: 6,
      practiceMenu: 'auto',
      batting,
      pitching,
      abilities: opts.abilities ? [...opts.abilities] : [],
      gradeTraits: opts.gradeTraits || (isPitcher
        ? { pinch: tier === 'star' ? 'C' : 'D', vsLeft: 'D', poise: 'D', injury: 'D', nobi: tier === 'star' ? 'C' : 'D', quick: 'D', recovery: 'D' }
        : { chance: tier === 'star' ? 'C' : 'D', vsLeft: 'D', injury: 'D', steal: 'D', baserun: 'D', throw: 'D', recovery: 'D' }),
      seasonStats: createEmptyStats(),
      careerStats: createEmptyStats(),
      yearlyHistory: [],
      potentials: null,
      stars: 0
    };

    player.potentials = opts.potentials || buildPotentials(player);
    player.stars = calcStars(player);
    return player;
  }

  // 向下相容舊存檔並補齊所有新增欄位
  function migratePlayerSchema(p) {
    if (!p) return p;
    if (p.batting) {
      if (p.batting.takuda === undefined) p.batting.takuda = p.batting.contact;
      if (p.batting.eye === undefined) p.batting.eye = clamp(Math.round(p.batting.contact * 0.92), 20, 88);
    }
    if (p.pitching) {
      if (p.pitching.avgVelocity === undefined) {
        const oldV = p.pitching.velocity || 145;
        p.pitching.avgVelocity = clamp(oldV - 4, 132, 157);
        p.pitching.maxVelocity = clamp(oldV, p.pitching.avgVelocity + 3, 165);
      }
      p.pitching.velocity = p.pitching.avgVelocity;
      if (!p.pitching.usage) {
        p.pitching.usage = p.roleSlot === 'SP' ? '調子次第' : p.roleSlot === 'CL' ? '守護神' : '接戦時';
      }
      if (!p.pitching.aptitude) {
        p.pitching.aptitude = { sp: p.roleSlot === 'SP' ? '◎' : '-', rp: p.roleSlot !== 'SP' ? '◎' : '△', cl: p.roleSlot === 'CL' ? '◎' : '-' };
      }
      if (Array.isArray(p.pitching.pitches)) {
        p.pitching.pitches.forEach((pt) => {
          const cat = PITCH_CATALOG.find((c) => c.name === pt.name);
          if (pt.sharpness === undefined) pt.sharpness = clamp(48 + (pt.level || 2) * 7, 35, 96);
          if (!pt.dir) pt.dir = cat ? cat.dir : 'RIGHT';
        });
      }
    }
    if (!p.growthType) p.growthType = '普通';
    if (!p.potentials) p.potentials = buildPotentials(p);
    if (!p.positionAptitudes) p.positionAptitudes = buildPositionAptitudes(p.mainPos, p.subPositions, p.batting?.fielding || 55);
    if (!p.batterUsage) p.batterUsage = '調子次第';
    if (!Array.isArray(p.yearlyHistory)) p.yearlyHistory = [];
    if (p.practiceMenu === undefined) p.practiceMenu = 'auto';
    if (p.fatigue === undefined) p.fatigue = 0;
    if (p.injuryDays === undefined) p.injuryDays = 0;
    if (p.daysRest === undefined) p.daysRest = 6;
    if (p.condition === undefined) p.condition = 3;
    if (!p.gradeTraits) {
      p.gradeTraits = p.isPitcher
        ? { pinch: 'D', vsLeft: 'D', poise: 'D', injury: 'D', nobi: 'D', quick: 'D', recovery: 'D' }
        : { chance: 'D', vsLeft: 'D', injury: 'D', steal: 'D', baserun: 'D', throw: 'D', recovery: 'D' };
    }
    // 補齊新統計欄位
    const empty = createEmptyStats();
    p.seasonStats = { ...empty, ...(p.seasonStats || {}) };
    p.careerStats = { ...empty, ...(p.careerStats || {}) };
    p.stars = calcStars(p);
    return p;
  }

  global.PawaData = {
    clamp,
    randInt,
    randFloat,
    pick,
    TEAMS_CONFIG,
    POS_LABEL_JA,
    ALL_FIELD_POSITIONS,
    GROWTH_TYPES,
    CONDITION_MULT,
    PITCHER_USAGE_SP,
    PITCHER_USAGE_RP,
    BATTER_USAGE_LIST,
    PITCH_CATALOG,
    ABILITY_CATALOG,
    TRAINING_MENUS,
    FAST_FORWARD_TARGETS,
    getRank,
    createEmptyStats,
    calcPitchRepertoireScore,
    calcStars,
    buildPositionAptitudes,
    buildPotentials,
    generateProSpiPitches,
    createPlayer,
    migratePlayerSchema
  };
})(window);
