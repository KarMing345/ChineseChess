// ============================================================
// i18n.js — one language at a time (zh / en) instead of every label in
// both languages side by side (U-05). Short UI strings live here; long
// screens (About, How to play) use [data-lang] blocks in index.html.
// ============================================================
const STR = {
  'lan.title': ['本地联机', 'Local multiplayer'],
  'lan.instructions': ['两台设备连接同一个 Wi-Fi。建房方分享本机网址和房间码，另一方打开该网址后加入。', 'Connect both devices to the same Wi-Fi. Share the host address and room code, then join from the second device.'],
  'lan.create': ['创建房间（红方）', 'Create room (Red)'],
  'lan.join': ['加入（黑方）', 'Join (Black)'],
  'lan.code': ['房间码', 'Room code'],
  'lan.wait': ['等待黑方加入…', 'Waiting for Black to join…'],
  'lan.invite': ['把以下网址和房间码发给对方。', 'Share this address and room code.'],
  'lan.noAddress': ['请在主机终端查看 Network 网址。', 'Check the Network address in the host terminal.'],
  'lan.loopback': ['当前服务器只接受本机连接。和另一台设备联机时，请用 LAN 启动文件重新打开游戏。', 'This server accepts connections from this device only. Use the LAN launcher to play with another device.'],
  'lan.room': ['房间 {code}', 'Room {code}'],
  'lan.side.r': ['红方', 'Red'],
  'lan.side.b': ['黑方', 'Black'],
  'lan.captured.r': ['红方吃子', 'Captured by Red'],
  'lan.captured.b': ['黑方吃子', 'Captured by Black'],
  'lan.you': ['你执{side}', 'You play {side}'],
  'lan.theirMove': ['等待对方走棋', 'Waiting for opponent'],
  'lan.moving': ['正在落子', 'Moving piece'],
  'lan.check': ['将军！{side}必须应将', 'Check! {side} must respond'],
  'lan.connection': ['连接中断，正在重试…', 'Connection lost. Retrying…'],
  'lan.unavailable': ['连接不到联机服务器。请在主机启动 LAN 版。', 'LAN server unavailable. Start the LAN version on the host.'],
  'lan.missing': ['房间不存在或已关闭。', 'The room does not exist or has closed.'],
  'lan.full': ['这个房间已有两人或已经结束。', 'This room is full or has ended.'],
  'lan.illegal': ['这一步不合法。', 'That move is illegal.'],
  'lan.stale': ['棋局已更新，请重新选子。', 'The position changed. Select a piece again.'],
  'lan.leave': ['离开房间', 'Leave room'],
  'lan.leaveTitle': ['离开联机对局？', 'Leave the match?'],
  'lan.leaveBody': ['离开正在进行的对局会判负。', 'Leaving a match in progress counts as a loss.'],
  'lan.resign': ['对局因认输结束。', 'The match ended by resignation.'],
  'lan.draw': ['和棋', 'Draw'],
  'lan.winner': ['{side}获胜', '{side} wins'],
  'lan.resultDetail': ['房间 {code} · 共 {n} 步', 'Room {code} · {n} moves'],
  // menu
  'menu.title': ['楚河汉界', 'Chu River · Han Border'],
  'menu.subtitle': ['公园老王的挑战', "Uncle Wang's Park Challenge"],
  'menu.tag': ['老王在公园棋桌坐镇四十年。五关，从早茶下到灯笼夜。', 'Uncle Wang has ruled the park chess table for forty years. Five levels, from morning tea to lantern night.'],
  'menu.continue': ['继续对局', 'Continue'],
  'menu.play': ['开始对局', 'Play'],
  'menu.levels': ['选择关卡', 'Level select'],
  'menu.tutorial': ['新手教学', 'Tutorial'],
  'menu.help': ['玩法说明', 'How to play'],
  'menu.achievements': ['成就', 'Achievements'],
  'menu.settings': ['设置', 'Settings'],
  'menu.about': ['关于此游戏', 'About this game'],
  'menu.stats': ['最高分 {best} · 胜场 {wins} · 成就 {ach}', 'Best {best} · Wins {wins} · Achievements {ach}'],
  'menu.continueInfo': ['第 {lv} 关 · 第 {moves} 回合', 'Level {lv} · move {moves}'],
  back: ['返回', 'Back'],
  close: ['关闭', 'Close'],
  // levels
  'levels.title': ['选择关卡', 'Choose a level'],
  'level.locked': ['未解锁', 'Locked'],
  'level.unlock': ['战胜第 {n} 关解锁', 'Beat level {n} to unlock'],
  'level.best': ['最高分', 'Best'],
  'level.status': ['进度', 'Status'],
  'level.done': ['已通关', 'Cleared'],
  'level.notDone': ['未通关', 'Not cleared'],
  'level.limit': ['步时', 'Move limit'],
  'level.noLimit': ['不限时', 'No limit'],
  'level.undo': ['悔棋', 'Undo'],
  'level.undoYes': ['可以', 'Allowed'],
  'level.undoNo': ['不可', 'Not allowed'],
  'level.play': ['开始', 'Play'],
  'level.difficulty': ['难度', 'Difficulty'],
  // per-level descriptions (name, time of day, Uncle's look)
  'lv1.name': ['新手老王', 'Rookie Uncle'], 'lv1.look': ['清晨 · 自信满满，常常失误', 'Early morning · overconfident, blunders'],
  'lv2.name': ['公园老王', 'Park Uncle'], 'lv2.look': ['上午 · 边喝茶边下，鸽子围观', 'Morning · sips tea, pigeons watching'],
  'lv3.name': ['棋社老王', 'Club Uncle'], 'lv3.look': ['下午 · 推眼镜、捋胡子，开始计时', 'Afternoon · adjusts glasses, strokes beard, clock on'],
  'lv4.name': ['大师老王', 'Master Uncle'], 'lv4.look': ['黄昏 · 一脸严肃，落子如雷', 'Dusk · deadly serious, thunderous slams'],
  'lv5.name': ['棋圣老王', 'Grandmaster Uncle'], 'lv5.look': ['夜晚 · 封印解除，四十年功力', 'Night · the seal is broken: forty years of skill'],
  // HUD
  'hud.level': ['第 {n} 关', 'Level {n}'],
  'hud.you': ['你（红方）', 'You (Red)'],
  'hud.uncle': ['老王（黑方）', 'Uncle (Black)'],
  'hud.yourMove': ['轮到你走', 'Your move'],
  'hud.thinking': ['老王思考中…', 'Uncle is thinking…'],
  'hud.moving': ['老王落子中', 'Uncle is moving'],
  'hud.waiting': ['等待中', 'Waiting'],
  'hud.time': ['用时', 'Time'],
  'hud.clock': ['步时', 'Move'],
  'hud.score': ['分数', 'Score'],
  'hud.best': ['最高', 'Best'],
  'hud.capturedYou': ['你吃掉的', 'You captured'],
  'hud.capturedUncle': ['老王吃掉的', 'Uncle captured'],
  'hud.situation': ['局势', 'Situation'],
  'hud.moves': ['棋谱', 'Moves'],
  'hud.mood': ['老王心态', "Uncle's composure"],
  'hud.undo': ['悔棋', 'Undo'], 'hud.hint': ['提示', 'Hint'], 'hud.camera': ['视角', 'Camera'], 'hud.settings': ['设置', 'Settings'],
  'hud.pause': ['暂停', 'Pause'], 'hud.free': ['自由手', 'Free hand'], 'hud.slap': ['打脸', 'Slap'], 'hud.music': ['音乐', 'Music'], 'hud.voice': ['语音', 'Voice'],
  'hud.drawerCaps': ['吃子', 'Captures'], 'hud.drawerMoves': ['棋谱', 'Moves'],
  'hud.check': ['将军！你的帅正被攻击——必须应将', 'CHECK! Your General is under attack — you must respond'],
  'hud.checkUncle': ['你将军了！老王必须应将', 'Check! Uncle must respond'],
  'hud.selected': ['已选：{p} · {n} 个落点', 'Selected: {p} · {n} moves'],
  'hud.noMoves': ['这个棋子走不了', 'This piece has no legal moves'],
  'hud.undoDisabled': ['本关不能悔棋', 'No undo on this level'],
  'sit.even': ['势均力敌', 'Even'], 'sit.ahead': ['你占优 +{n}', 'You lead +{n}'], 'sit.behind': ['老王占优 +{n}', 'Uncle leads +{n}'],
  'legend.title': ['棋盘标记', 'Board markers'],
  'legend.move': ['● 圆点 = 可走', '● dot = legal move'],
  'legend.capture': ['⌖ 准星 = 可吃', '⌖ crosshair = capture'],
  'legend.last': ['◇ 菱形 = 上一步', '◇ diamond = last move'],
  'legend.hint': ['⋯ 虚线圈 = 提示', '⋯ dashed ring = hint'],
  'legend.check': ['✸ 尖刺圈 = 被将军', '✸ spiked ring = in check'],
  // pause
  'pause.title': ['暂停', 'Paused'],
  'pause.resume': ['继续', 'Resume'],
  'pause.restart': ['重新开始', 'Restart'],
  'pause.menu': ['返回主菜单', 'Main menu'],
  'pause.flip': ['掀桌认输', 'Flip the table (forfeit)'],
  // dialogs
  'dlg.cancel': ['取消', 'Cancel'],
  'dlg.restart.t': ['重新开始？', 'Restart this match?'], 'dlg.restart.b': ['当前对局的进度会丢失。', 'The current match will be lost.'], 'dlg.restart.ok': ['重新开始', 'Restart'],
  'dlg.menu.t': ['返回主菜单？', 'Back to the main menu?'], 'dlg.menu.b': ['对局会保存，可以从「继续对局」接着下。', 'The match is saved — you can resume it with “Continue”.'], 'dlg.menu.ok': ['返回菜单', 'Main menu'],
  'dlg.flip.t': ['真的要掀桌吗？', 'Really flip the table?'], 'dlg.flip.b': ['掀桌等于认输，本局判负。', 'Flipping the table forfeits the match.'], 'dlg.flip.ok': ['掀！', 'Flip it!'],
  'dlg.reset.t': ['清除所有进度？', 'Reset all progress?'], 'dlg.reset.b': ['解锁的关卡、最高分、成就和存档都会被删除，不能恢复。', 'Unlocked levels, best scores, achievements and the saved match will be deleted. This cannot be undone.'], 'dlg.reset.ok': ['全部清除', 'Delete everything'],
  'dlg.newGame.t': ['开始新对局？', 'Start a new match?'], 'dlg.newGame.b': ['已保存的对局会被覆盖。', 'Your saved match will be replaced.'], 'dlg.newGame.ok': ['开始', 'Start'],
  // result
  'over.win': ['胜', 'Win'], 'over.lose': ['负', 'Loss'], 'over.draw': ['和', 'Draw'],
  'over.winSub': ['你赢了老王！', 'You beat Uncle Wang!'], 'over.loseSub': ['老王赢了', 'Uncle Wang wins'], 'over.drawSub': ['和棋', 'A draw'],
  'over.next': ['下一关', 'Next level'], 'over.retry': ['再来一盘', 'Play again'], 'over.flip': ['不服！掀桌', 'Unfair! Flip the table'], 'over.menu': ['主菜单', 'Main menu'],
  'over.cert': ['老王认证书', "Uncle Wang's Certificate"],
  'over.certBody': ['兹证明 你在第 {lv} 关「{name}」中 战胜本人。<br>老王 不服，但 认了。', 'This certifies that you defeated me on level {lv}, “{name}”.<br>Uncle Wang does not accept it — but admits it.'],
  'reason.checkmate': ['将死', 'Checkmate'], 'reason.stalemate': ['困毙（无子可走）', 'Stalemate (no legal move)'], 'reason.timeout': ['超时', 'Out of time'],
  'reason.repetition': ['三次重复局面', 'Threefold repetition'], 'reason.rage': ['把老王惹毛了，他掀桌判你负', 'Uncle rage-quit — you lose'], 'reason.nocapture': ['60 回合无吃子', '60-move rule'], 'reason.flip': ['掀桌认输', 'Table flipped (forfeit)'],
  'over.line': ['第 {lv} 关 · {name} · 用时 {t} · {m} 回合', 'Level {lv} · {name} · {t} · {m} moves'],
  'over.captures': ['吃子 +{c} · 失子 −{l}', 'Captures +{c} · Lost −{l}'],
  'over.pen': ['提示 −{h} · 悔棋 −{u}', 'Hints −{h} · Undos −{u}'],
  'over.bonus': ['胜利奖励 +{w} · 时间奖励 +{tb}', 'Win bonus +{w} · Time bonus +{tb}'],
  'over.score': ['分数 {s} · 最高 {b}', 'Score {s} · Best {b}'],
  'over.newBest': ['新纪录！', 'New best!'],
  // settings
  'set.title': ['设置', 'Settings'],
  'set.audio': ['声音', 'Audio'], 'set.master': ['总音量', 'Master volume'], 'set.music': ['音乐', 'Music'], 'set.sfx': ['音效', 'Sound effects'], 'set.voice': ['语音音量', 'Voice volume'], 'set.voiceOn': ['老王说话（关闭后立即停止；字幕始终显示）', 'Uncle speaks (stops at once when off; subtitles always on)'],
  'set.camera': ['镜头', 'Camera'], 'set.cameraFollow': ['镜头跟随落子', 'Camera follows moves'], 'set.cameraShake': ['镜头震动', 'Camera shake'],
  'set.motion': ['动画', 'Motion'], 'set.animSpeed': ['动画速度', 'Animation speed'], 'set.reducedMotion': ['减少动态效果（无震动、无慢动作）', 'Reduce motion (no shake, no slow-motion)'],
  'set.display': ['显示', 'Display'], 'set.lang': ['语言', 'Language'], 'set.quality': ['画质', 'Graphics'], 'set.qHigh': ['电影级', 'Cinematic'], 'set.qFast': ['流畅', 'Fast'], 'set.readability': ['高对比棋盘标记', 'High-contrast board markers'],
  'set.data': ['数据', 'Data'], 'set.reset': ['清除所有进度…', 'Reset all progress…'], 'set.resetDone': ['进度已清除', 'Progress reset'],
  // achievements
  'ach.title': ['成就', 'Achievements'], 'ach.count': ['已获得 {n} / {t}', '{n} of {t} unlocked'], 'ach.hidden': ['隐藏成就', 'Hidden achievement'], 'ach.unlocked': ['成就解锁', 'Achievement unlocked'],
  // toasts
  'toast.level': ['第 {n} 关', 'Level {n}'], 'toast.check': ['将军！', 'Check!'], 'toast.hintWait': ['提示计算中…', 'Thinking of a hint…'],
  'toast.view': ['视角：{v}', 'View: {v}'], 'toast.follow': ['镜头跟随：{v}', 'Follow camera: {v}'], 'on': ['开', 'on'], 'off': ['关', 'off'],
  'cam.0': ['玩家视角', 'Player view'], 'cam.1': ['俯视', 'Top-down'], 'cam.2': ['电影视角', 'Cinematic'], 'cam.3': ['自由视角', 'Free camera'],
  'skip': ['跳过 ▸', 'Skip ▸'],
  'loading': ['加载中…', 'Loading…'],
  'loadFailed': ['棋子模型加载失败，请刷新页面', 'Could not load the piece models. Please reload the page.'],
};

let lang = 'zh';
const listeners = [];

export function setLang(l) {
  lang = l === 'en' ? 'en' : 'zh';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.body && document.body.classList.toggle('lang-en', lang === 'en');
    document.body && document.body.classList.toggle('lang-zh', lang === 'zh');
    applyI18n(document);
  }
  for (const fn of listeners) fn(lang);
}
export function getLang() { return lang; }
export function onLang(fn) { listeners.push(fn); }

/** translate; vars replace {name}. Unknown keys return the key (visible in tests). */
export function t(key, vars) {
  const e = STR[key];
  let s = e ? e[lang === 'en' ? 1 : 0] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** pick a [zh, en] pair (used for Uncle's lines and achievement data) */
export function pickLang(pair) { return Array.isArray(pair) ? pair[lang === 'en' ? 1 : 0] : pair; }

/** fill [data-i18n] text and [data-i18n-label] aria-label/title */
export function applyI18n(root) {
  if (!root || !root.querySelectorAll) return;
  for (const el of root.querySelectorAll('[data-i18n]')) el.innerHTML = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-label]')) { const s = t(el.dataset.i18nLabel); el.setAttribute('aria-label', s); el.title = s; }
}

export const I18N_KEYS = Object.keys(STR);
export const I18N_TABLE = STR;
