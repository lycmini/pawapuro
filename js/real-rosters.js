/* =========================================================
 * js/real-rosters.js
 * NPB 12 球團現役陣容與能力資料庫（含旅日台灣選手）：
 * - 野手四維：contact(ミート) / power(パワー) / takuda(巧打) / eye(選球)
 * - 投手物理：avgVelocity(均速) / maxVelocity(最速) / pitches(プロスピ分級)
 * ========================================================= */
(function (global) {
  'use strict';

  const D = () => global.PawaData;

  // 各隊精選主力與核心輪值／打線名單
  const REAL_ROSTER_SPECS = {
    // ==================== セ・リーグ ====================
    G: [
      { name: '戸郷翔征', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 26, num: 13, bats: '右投右打',
        velo: [148, 155], ctrl: 72, stam: 84, pitches: [{ name: 'フォーク', dir: 'DOWN', level: 5 }, { name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 3 }], abil: ['奪三振', 'キレ○'] },
      { name: '山崎伊織', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 28, num: 19, bats: '右投左打',
        velo: [147, 153], ctrl: 78, stam: 80, pitches: [{ name: 'カットボール', dir: 'RIGHT', level: 4 }, { name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'シンカー', dir: 'DOWN_LEFT', level: 2 }], abil: ['対ピンチ'] },
      { name: '赤星優志', isP: true, pos: 'P', role: 'SP', tier: 'regular', first: true, age: 27, num: 31, bats: '右投右打',
        velo: [146, 152], ctrl: 68, stam: 74, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'フォーク', dir: 'DOWN', level: 3 }], abil: [] },
      { name: '大勢', isP: true, pos: 'P', role: 'CL', tier: 'star', first: true, age: 27, num: 15, bats: '右投右打',
        velo: [154, 161], ctrl: 62, stam: 36, pitches: [{ name: 'カットボール', dir: 'RIGHT', level: 5 }, { name: 'フォーク', dir: 'DOWN', level: 4 }], abil: ['奪三振', 'ノビB'] },
      { name: '中川皓太', isP: true, pos: 'P', role: 'RP', tier: 'regular', first: true, age: 32, num: 41, bats: '左投左打',
        velo: [145, 151], ctrl: 70, stam: 35, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'チェンジアップ', dir: 'DOWN', level: 3 }], abil: ['対左打者'] },
      { name: '岡本和真', isP: false, pos: '3B', tier: 'star', first: true, age: 30, num: 25, bats: '右投右打',
        bat: { traj: 4, con: 66, pow: 88, tak: 68, eye: 74, spd: 46, arm: 74, fld: 68, cat: 56 }, abil: ['パワーヒッター', '広角打法'] },
      { name: '吉川尚輝', isP: false, pos: '2B', tier: 'star', first: true, age: 31, num: 2, bats: '右投左打',
        bat: { traj: 2, con: 70, pow: 54, tak: 74, eye: 64, spd: 82, arm: 68, fld: 78, cat: 56 }, abil: ['流し打ち', '盗塁B'] },
      { name: '坂本勇人', isP: false, pos: 'SS', tier: 'regular', first: true, age: 38, num: 6, bats: '右投右打',
        bat: { traj: 3, con: 62, pow: 68, tak: 72, eye: 70, spd: 45, arm: 66, fld: 65, cat: 52 }, abil: ['チャンス', '流し打ち'] },
      { name: '丸佳浩', isP: false, pos: 'RF', tier: 'regular', first: true, age: 37, num: 8, bats: '左投左打',
        bat: { traj: 3, con: 64, pow: 72, tak: 66, eye: 82, spd: 52, arm: 66, fld: 72, cat: 52 }, abil: ['選球眼'] },
      { name: '甲斐拓也', isP: false, pos: 'C', tier: 'regular', first: true, age: 34, num: 10, bats: '右投右打',
        bat: { traj: 2, con: 48, pow: 56, tak: 50, eye: 58, spd: 42, arm: 86, fld: 78, cat: 82 }, abil: ['キャッチャーB'] }
    ],

    T: [
      { name: '才木浩人', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 28, num: 35, bats: '右投右打',
        velo: [148, 155], ctrl: 72, stam: 82, pitches: [{ name: 'フォーク', dir: 'DOWN', level: 5 }, { name: 'スライダー', dir: 'RIGHT', level: 3 }], abil: ['奪三振'] },
      { name: '村上頌樹', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 28, num: 41, bats: '右投右打',
        velo: [144, 150], ctrl: 80, stam: 82, pitches: [{ name: 'カットボール', dir: 'RIGHT', level: 4 }, { name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 3 }], abil: ['キレ○'] },
      { name: '石井大智', isP: true, pos: 'P', role: 'RP', tier: 'star', first: true, age: 29, num: 69, bats: '右投右打',
        velo: [150, 157], ctrl: 74, stam: 35, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'フォーク', dir: 'DOWN', level: 4 }], abil: ['対ピンチ', 'ノビB'] },
      { name: '岩崎優', isP: true, pos: 'P', role: 'CL', tier: 'regular', first: true, age: 35, num: 13, bats: '左投左打',
        velo: [142, 148], ctrl: 74, stam: 36, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 5 }, { name: 'スライダー', dir: 'RIGHT', level: 3 }], abil: ['対左打者'] },
      { name: '佐藤輝明', isP: false, pos: '3B', tier: 'star', first: true, age: 27, num: 8, bats: '左投左打',
        bat: { traj: 4, con: 60, pow: 86, tak: 54, eye: 68, spd: 68, arm: 82, fld: 66, cat: 54 }, abil: ['パワーヒッター', 'プルヒッター'] },
      { name: '森下翔太', isP: false, pos: 'RF', tier: 'star', first: true, age: 26, num: 1, bats: '右投右打',
        bat: { traj: 3, con: 68, pow: 78, tak: 68, eye: 70, spd: 66, arm: 76, fld: 70, cat: 54 }, abil: ['チャンス', '広角打法'] },
      { name: '近本光司', isP: false, pos: 'CF', tier: 'star', first: true, age: 32, num: 5, bats: '左投左打',
        bat: { traj: 2, con: 72, pow: 52, tak: 76, eye: 74, spd: 84, arm: 64, fld: 82, cat: 56 }, abil: ['アベレージヒッター', '盗塁B'] },
      { name: '中野拓夢', isP: false, pos: '2B', tier: 'regular', first: true, age: 30, num: 51, bats: '右投左打',
        bat: { traj: 2, con: 65, pow: 44, tak: 75, eye: 66, spd: 76, arm: 66, fld: 78, cat: 56 }, abil: ['流し打ち', 'バント○'] },
      { name: '大山悠輔', isP: false, pos: '1B', tier: 'regular', first: true, age: 32, num: 3, bats: '右投右打',
        bat: { traj: 3, con: 64, pow: 74, tak: 66, eye: 78, spd: 44, arm: 66, fld: 72, cat: 54 }, abil: ['選球眼'] }
    ],

    DB: [
      { name: '東克樹', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 31, num: 11, bats: '左投左打',
        velo: [144, 150], ctrl: 85, stam: 84, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 6 }, { name: 'カットボール', dir: 'RIGHT', level: 4 }, { name: 'スライダー', dir: 'RIGHT', level: 3 }], abil: ['キレ○', '打たれ強さ'] },
      { name: 'ケイ', isP: true, pos: 'P', role: 'SP', tier: 'regular', first: true, age: 31, num: 18, bats: '左投左打',
        velo: [149, 156], ctrl: 62, stam: 76, pitches: [{ name: 'カットボール', dir: 'RIGHT', level: 4 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 4 }], abil: ['奪三振'] },
      { name: '牧秀悟', isP: false, pos: '2B', tier: 'star', first: true, age: 28, num: 2, bats: '右投右打',
        bat: { traj: 3, con: 70, pow: 80, tak: 72, eye: 64, spd: 54, arm: 70, fld: 74, cat: 56 }, abil: ['チャンス', '広角打法'] },
      { name: '宮崎敏郎', isP: false, pos: '3B', tier: 'star', first: true, age: 38, num: 51, bats: '右投右打',
        bat: { traj: 3, con: 74, pow: 70, tak: 84, eye: 76, spd: 38, arm: 62, fld: 66, cat: 50 }, abil: ['アベレージヒッター', '流し打ち'] },
      { name: '佐野恵太', isP: false, pos: 'LF', tier: 'regular', first: true, age: 32, num: 7, bats: '左投左打',
        bat: { traj: 3, con: 68, pow: 68, tak: 76, eye: 68, spd: 46, arm: 60, fld: 64, cat: 50 }, abil: ['流し打ち'] },
      { name: '桑原将志', isP: false, pos: 'CF', tier: 'regular', first: true, age: 33, num: 1, bats: '右投右打',
        bat: { traj: 2, con: 62, pow: 56, tak: 66, eye: 66, spd: 74, arm: 74, fld: 82, cat: 54 }, abil: ['チャンス'] }
    ],

    C: [
      { name: '森下暢仁', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 29, num: 18, bats: '右投右打',
        velo: [145, 152], ctrl: 76, stam: 82, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 5 }, { name: 'カットボール', dir: 'RIGHT', level: 4 }], abil: ['対ピンチ'] },
      { name: '床田寛樹', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 31, num: 28, bats: '左投左打',
        velo: [143, 149], ctrl: 75, stam: 82, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 5 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 4 }], abil: ['打たれ強さ'] },
      { name: '栗林良吏', isP: true, pos: 'P', role: 'CL', tier: 'regular', first: true, age: 30, num: 20, bats: '右投右打',
        velo: [147, 153], ctrl: 72, stam: 35, pitches: [{ name: 'フォーク', dir: 'DOWN', level: 5 }, { name: 'カットボール', dir: 'RIGHT', level: 3 }], abil: [] },
      { name: '小園海斗', isP: false, pos: 'SS', tier: 'star', first: true, age: 26, num: 51, bats: '右投左打',
        bat: { traj: 2, con: 70, pow: 60, tak: 76, eye: 64, spd: 78, arm: 76, fld: 76, cat: 56 }, abil: ['アベレージヒッター'] },
      { name: '末包昇大', isP: false, pos: 'RF', tier: 'regular', first: true, age: 30, num: 52, bats: '右投右打',
        bat: { traj: 3, con: 58, pow: 76, tak: 56, eye: 64, spd: 48, arm: 72, fld: 64, cat: 52 }, abil: ['パワーヒッター'] }
    ],

    S: [
      { name: '高橋奎二', isP: true, pos: 'P', role: 'SP', tier: 'regular', first: true, age: 29, num: 47, bats: '左投左打',
        velo: [145, 152], ctrl: 62, stam: 74, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'スライダー', dir: 'RIGHT', level: 4 }], abil: [] },
      { name: '村上宗隆', isP: false, pos: '3B', tier: 'star', first: true, age: 26, num: 55, bats: '右投左打',
        bat: { traj: 4, con: 65, pow: 92, tak: 56, eye: 84, spd: 58, arm: 70, fld: 60, cat: 52 }, abil: ['アーチスト', '選球眼', '三振'] },
      { name: '山田哲人', isP: false, pos: '2B', tier: 'regular', first: true, age: 34, num: 1, bats: '右投右打',
        bat: { traj: 3, con: 58, pow: 74, tak: 58, eye: 68, spd: 66, arm: 64, fld: 66, cat: 52 }, abil: [] },
      { name: '長岡秀樹', isP: false, pos: 'SS', tier: 'regular', first: true, age: 25, num: 7, bats: '右投左打',
        bat: { traj: 2, con: 68, pow: 54, tak: 76, eye: 64, spd: 68, arm: 72, fld: 76, cat: 56 }, abil: ['流し打ち'] },
      { name: 'オスナ', isP: false, pos: '1B', tier: 'regular', first: true, age: 33, num: 13, bats: '右投右打',
        bat: { traj: 3, con: 62, pow: 76, tak: 62, eye: 62, spd: 46, arm: 68, fld: 68, cat: 52 }, abil: ['チャンス'] }
    ],

    D: [
      { name: '高橋宏斗', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 24, num: 19, bats: '右投右打',
        velo: [151, 158], ctrl: 76, stam: 84, pitches: [{ name: 'スプリット', dir: 'DOWN', level: 6 }, { name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'シュート', dir: 'LEFT', level: 3 }], abil: ['奪三振', 'キレ○', 'ノビB'] },
      { name: '松山晋也', isP: true, pos: 'P', role: 'CL', tier: 'star', first: true, age: 26, num: 218, bats: '右投左打',
        velo: [151, 158], ctrl: 72, stam: 38, pitches: [{ name: 'フォーク', dir: 'DOWN', level: 5 }, { name: 'スライダー', dir: 'RIGHT', level: 4 }], abil: ['奪三振', '対ピンチ'] },
      { name: '細川成也', isP: false, pos: 'RF', tier: 'star', first: true, age: 28, num: 55, bats: '右投右打',
        bat: { traj: 4, con: 64, pow: 82, tak: 60, eye: 66, spd: 46, arm: 76, fld: 66, cat: 52 }, abil: ['パワーヒッター', 'プルヒッター'] },
      { name: '石川昂弥', isP: false, pos: '3B', tier: 'regular', first: true, age: 25, num: 2, bats: '右投右打',
        bat: { traj: 3, con: 60, pow: 72, tak: 62, eye: 62, spd: 48, arm: 70, fld: 66, cat: 52 }, abil: [] },
      { name: '岡林勇希', isP: false, pos: 'CF', tier: 'regular', first: true, age: 24, num: 1, bats: '右投左打',
        bat: { traj: 2, con: 68, pow: 44, tak: 78, eye: 64, spd: 82, arm: 72, fld: 80, cat: 54 }, abil: ['流し打ち', '盗塁B'] }
    ],

    // ==================== パ・リーグ ====================
    H: [
      { name: '有原航平', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 34, num: 17, bats: '右投右打',
        velo: [145, 151], ctrl: 78, stam: 84, pitches: [{ name: 'カットボール', dir: 'RIGHT', level: 4 }, { name: 'シンカー', dir: 'DOWN_LEFT', level: 4 }, { name: 'フォーク', dir: 'DOWN', level: 3 }], abil: ['打たれ強さ'] },
      { name: 'モイネロ', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 31, num: 35, bats: '左投左打',
        velo: [150, 157], ctrl: 74, stam: 78, pitches: [{ name: 'カーブ', dir: 'DOWN_RIGHT', level: 5 }, { name: 'チェンジアップ', dir: 'DOWN', level: 5 }], abil: ['奪三振', 'キレ○'] },
      { name: 'オスナ', isP: true, pos: 'P', role: 'CL', tier: 'star', first: true, age: 31, num: 44, bats: '右投右打',
        velo: [149, 156], ctrl: 76, stam: 36, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 5 }, { name: 'チェンジアップ', dir: 'DOWN', level: 3 }], abil: ['対ピンチ'] },
      { name: '近藤健介', isP: false, pos: 'LF', tier: 'star', first: true, age: 33, num: 3, bats: '右投左打',
        bat: { traj: 2, con: 78, pow: 72, tak: 86, eye: 88, spd: 52, arm: 64, fld: 66, cat: 52 }, abil: ['安打製造機', '選球眼', '広角打法'] },
      { name: '栗原陵矢', isP: false, pos: '3B', tier: 'star', first: true, age: 30, num: 24, bats: '右投左打',
        bat: { traj: 3, con: 68, pow: 76, tak: 70, eye: 72, spd: 58, arm: 72, fld: 70, cat: 56 }, abil: ['チャンス'] },
      { name: '柳田悠岐', isP: false, pos: 'RF', tier: 'star', first: true, age: 38, num: 9, bats: '右投左打',
        bat: { traj: 4, con: 68, pow: 82, tak: 66, eye: 78, spd: 56, arm: 80, fld: 66, cat: 52 }, abil: ['パワーヒッター', '選球眼'] },
      { name: '今宮健太', isP: false, pos: 'SS', tier: 'regular', first: true, age: 35, num: 6, bats: '右投右打',
        bat: { traj: 2, con: 62, pow: 56, tak: 72, eye: 64, spd: 64, arm: 82, fld: 84, cat: 56 }, abil: ['守備職人'] }
    ],

    F: [
      { name: '伊藤大海', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 29, num: 17, bats: '右投右打',
        velo: [147, 154], ctrl: 78, stam: 88, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 5 }, { name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 3 }], abil: ['スタミナB', '打たれ強さ'] },
      { name: '古林睿煬', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 26, num: 21, bats: '右投左打',
        velo: [149, 156], ctrl: 68, stam: 78, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 5 }, { name: 'スライダー', dir: 'RIGHT', level: 4 }], abil: ['奪三振', 'キレ○'] },
      { name: '孫易磊', isP: true, pos: 'P', role: 'RP', tier: 'prospect', first: true, age: 21, num: 196, bats: '右投左打',
        velo: [148, 155], ctrl: 64, stam: 42, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'チェンジアップ', dir: 'DOWN', level: 3 }], abil: ['ノビB'] },
      { name: '万波中正', isP: false, pos: 'RF', tier: 'star', first: true, age: 26, num: 66, bats: '右投右打',
        bat: { traj: 4, con: 62, pow: 84, tak: 56, eye: 66, spd: 68, arm: 90, fld: 76, cat: 54 }, abil: ['パワーヒッター', 'レーザービーム'] },
      { name: '清宮幸太郎', isP: false, pos: '1B', tier: 'regular', first: true, age: 27, num: 21, bats: '右投左打',
        bat: { traj: 3, con: 64, pow: 76, tak: 64, eye: 70, spd: 48, arm: 64, fld: 62, cat: 50 }, abil: ['プルヒッター'] },
      { name: 'レイエス', isP: false, pos: '1B', tier: 'star', first: true, age: 31, num: 99, bats: '両投両打',
        bat: { traj: 4, con: 64, pow: 85, tak: 58, eye: 66, spd: 46, arm: 68, fld: 62, cat: 50 }, abil: ['パワーヒッター'] }
    ],

    M: [
      { name: '種市篤暉', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 28, num: 16, bats: '右投右打',
        velo: [148, 155], ctrl: 66, stam: 82, pitches: [{ name: 'フォーク', dir: 'DOWN', level: 6 }, { name: 'スライダー', dir: 'RIGHT', level: 3 }], abil: ['奪三振'] },
      { name: '小島和哉', isP: true, pos: 'P', role: 'SP', tier: 'regular', first: true, age: 30, num: 14, bats: '左投左打',
        velo: [142, 148], ctrl: 76, stam: 80, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'カットボール', dir: 'RIGHT', level: 3 }], abil: [] },
      { name: '益田直也', isP: true, pos: 'P', role: 'CL', tier: 'regular', first: true, age: 37, num: 52, bats: '右投右打',
        velo: [143, 149], ctrl: 72, stam: 35, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'フォーク', dir: 'DOWN', level: 4 }], abil: [] },
      { name: '藤原恭大', isP: false, pos: 'CF', tier: 'regular', first: true, age: 26, num: 2, bats: '左投左打',
        bat: { traj: 2, con: 62, pow: 62, tak: 64, eye: 64, spd: 82, arm: 72, fld: 74, cat: 54 }, abil: ['走塁B'] },
      { name: 'ポランコ', isP: false, pos: '1B', tier: 'star', first: true, age: 35, num: 22, bats: '左投左打',
        bat: { traj: 4, con: 60, pow: 84, tak: 54, eye: 68, spd: 44, arm: 66, fld: 60, cat: 50 }, abil: ['パワーヒッター', '三振'] }
    ],

    E: [
      { name: '早川隆久', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 28, num: 21, bats: '左投左打',
        velo: [146, 153], ctrl: 72, stam: 82, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 5 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 4 }, { name: 'スライダー', dir: 'RIGHT', level: 3 }], abil: ['キレ○'] },
      { name: '宋家豪', isP: true, pos: 'P', role: 'RP', tier: 'regular', first: true, age: 34, num: 43, bats: '左投左打',
        velo: [146, 152], ctrl: 68, stam: 38, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 4 }, { name: 'フォーク', dir: 'DOWN', level: 3 }], abil: ['対ピンチ'] },
      { name: '浅村栄斗', isP: false, pos: '2B', tier: 'star', first: true, age: 36, num: 3, bats: '右投右打',
        bat: { traj: 3, con: 64, pow: 78, tak: 64, eye: 82, spd: 44, arm: 66, fld: 64, cat: 52 }, abil: ['選球眼', 'チャンス'] },
      { name: '小深田大翔', isP: false, pos: 'SS', tier: 'regular', first: true, age: 31, num: 0, bats: '右投左打',
        bat: { traj: 2, con: 62, pow: 48, tak: 72, eye: 68, spd: 80, arm: 68, fld: 74, cat: 54 }, abil: ['盗塁B'] },
      { name: '辰己涼介', isP: false, pos: 'CF', tier: 'star', first: true, age: 29, num: 8, bats: '右投左打',
        bat: { traj: 2, con: 66, pow: 64, tak: 70, eye: 68, spd: 80, arm: 76, fld: 84, cat: 56 }, abil: ['守備職人', '走塁B'] }
    ],

    Bs: [
      { name: '宮城大弥', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 25, num: 13, bats: '左投左打',
        velo: [146, 153], ctrl: 76, stam: 82, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 5 }, { name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'カーブ', dir: 'DOWN_RIGHT', level: 3 }], abil: ['キレ○', '対ピンチ'] },
      { name: '曽谷龍平', isP: true, pos: 'P', role: 'SP', tier: 'regular', first: true, age: 26, num: 17, bats: '左投左打',
        velo: [147, 154], ctrl: 66, stam: 76, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 4 }, { name: 'スライダー', dir: 'RIGHT', level: 3 }], abil: [] },
      { name: '紅林弘太郎', isP: false, pos: 'SS', tier: 'regular', first: true, age: 24, num: 24, bats: '右投右打',
        bat: { traj: 3, con: 64, pow: 68, tak: 66, eye: 62, spd: 56, arm: 76, fld: 74, cat: 54 }, abil: [] },
      { name: '太田椋', isP: false, pos: '2B', tier: 'regular', first: true, age: 25, num: 1, bats: '右投右打',
        bat: { traj: 2, con: 66, pow: 62, tak: 70, eye: 64, spd: 66, arm: 68, fld: 72, cat: 54 }, abil: ['流し打ち'] },
      { name: '西川龍馬', isP: false, pos: 'LF', tier: 'star', first: true, age: 32, num: 7, bats: '右投左打',
        bat: { traj: 2, con: 74, pow: 64, tak: 82, eye: 66, spd: 62, arm: 64, fld: 62, cat: 50 }, abil: ['アベレージヒッター', '流し打ち'] }
    ],

    L: [
      { name: '今井達也', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 28, num: 48, bats: '右投右打',
        velo: [151, 159], ctrl: 68, stam: 82, pitches: [{ name: 'スライダー', dir: 'RIGHT', level: 5 }, { name: 'チェンジアップ', dir: 'DOWN', level: 4 }], abil: ['奪三振', 'ノビB'] },
      { name: '隅田知一郎', isP: true, pos: 'P', role: 'SP', tier: 'star', first: true, age: 27, num: 16, bats: '左投左打',
        velo: [144, 150], ctrl: 74, stam: 80, pitches: [{ name: 'チェンジアップ', dir: 'DOWN', level: 5 }, { name: 'スライダー', dir: 'RIGHT', level: 4 }], abil: [] },
      { name: '外崎修汰', isP: false, pos: '2B', tier: 'regular', first: true, age: 34, num: 5, bats: '右投右打',
        bat: { traj: 3, con: 62, pow: 68, tak: 66, eye: 72, spd: 68, arm: 74, fld: 76, cat: 56 }, abil: [] },
      { name: '源田壮亮', isP: false, pos: 'SS', tier: 'star', first: true, age: 33, num: 6, bats: '右投左打',
        bat: { traj: 2, con: 64, pow: 44, tak: 76, eye: 68, spd: 76, arm: 76, fld: 88, cat: 56 }, abil: ['守備職人', 'バント○'] }
    ]
  };

  const FILL_SURNAMES = [
    '相沢', '青柳', '秋山', '浅野', '安達', '荒木', '有吉', '飯田', '五十嵐', '石橋',
    '磯村', '市川', '稲葉', '岩田', '上田', '内田', '梅野', '大島', '大野', '大竹'
  ];

  function getTeamRoster(teamId) {
    const specs = REAL_ROSTER_SPECS[teamId] || [];
    const roster = specs.map((sp, idx) => {
      const p = D().createPlayer({
        name: sp.name,
        teamId,
        isPitcher: sp.isP,
        mainPos: sp.isP ? 'P' : sp.pos,
        roleSlot: sp.role || (sp.isP ? 'SP' : 'POS'),
        tier: sp.tier || 'regular',
        isFirstTeam: sp.first !== undefined ? sp.first : true,
        age: sp.age || 27,
        number: sp.num || (10 + idx),
        batsThrows: sp.bats || '右投右打',
        abilities: sp.abil || [],
        batting: sp.bat ? {
          trajectory: sp.bat.traj ?? 2,
          contact: sp.bat.con ?? 55,
          power: sp.bat.pow ?? 55,
          takuda: sp.bat.tak ?? 55,
          eye: sp.bat.eye ?? 55,
          speed: sp.bat.spd ?? 55,
          arm: sp.bat.arm ?? 55,
          fielding: sp.bat.fld ?? 55,
          catching: sp.bat.cat ?? 52
        } : undefined,
        pitching: sp.isP ? {
          avgVelocity: sp.velo?.[0] ?? 145,
          maxVelocity: sp.velo?.[1] ?? 151,
          control: sp.ctrl ?? 65,
          stamina: sp.stam ?? 60,
          pitches: sp.pitches || []
        } : undefined
      });
      return p;
    });

    // 補足一二軍深度至至少 48 人，確保 143 場例行賽輪值、牛棚與板凳調度充裕
    let p1Count = roster.filter((x) => x.isPitcher && x.isFirstTeam).length;
    let b1Count = roster.filter((x) => !x.isPitcher && x.isFirstTeam).length;
    let seq = 1;

    while (p1Count < 13) {
      const isSp = p1Count < 6;
      roster.push(D().createPlayer({
        name: FILL_SURNAMES[seq % FILL_SURNAMES.length] + '投手',
        teamId, isPitcher: true, mainPos: 'P',
        roleSlot: isSp ? 'SP' : 'RP', tier: isSp ? 'regular' : 'bench',
        isFirstTeam: true, number: 50 + seq++
      }));
      p1Count++;
    }

    const needPos = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    while (b1Count < 15) {
      const pos = needPos[b1Count % needPos.length];
      roster.push(D().createPlayer({
        name: FILL_SURNAMES[(seq + 4) % FILL_SURNAMES.length] + '打者',
        teamId, isPitcher: false, mainPos: pos,
        tier: b1Count < 9 ? 'regular' : 'bench',
        isFirstTeam: true, number: 60 + seq++
      }));
      b1Count++;
    }

    while (roster.length < 48) {
      const isP = roster.filter((x) => x.isPitcher).length < 22;
      roster.push(D().createPlayer({
        name: FILL_SURNAMES[(seq + 8) % FILL_SURNAMES.length] + (isP ? '育成投' : '育成野'),
        teamId, isPitcher: isP, mainPos: isP ? 'P' : needPos[seq % needPos.length],
        tier: 'prospect', isFirstTeam: false, number: 100 + seq++
      }));
    }

    return roster;
  }

  global.PawaRealRosters = {
    getTeamRoster
  };
})(window);
