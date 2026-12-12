const crypto = require('crypto');
const {
  GAME_MODES,
  TWOFACES_ABILITIES,
  UNDERCOVER_WORDS,
  getRoleCatalog,
  getDefaultCounts,
} = require('./roles');

const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sumCounts(counts) {
  if (!counts) return 0;
  return Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
}

function sanitizeCounts(input, catalog) {
  const sanitized = {};
  for (const id of Object.keys(catalog)) {
    const val = parseInt(input?.[id], 10);
    sanitized[id] = Number.isFinite(val) && val >= 0 ? Math.min(val, 30) : 0;
  }
  return sanitized;
}

function buildDeck(counts) {
  const deck = [];
  for (const [id, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i++) deck.push(id);
  }
  return shuffleArray(deck);
}

function createRoom({ gmName, gmPin, gameType = 'werewolf_classic' }) {
  const cleanName = (gmName || '').trim().slice(0, 24);
  if (!cleanName) {
    return { error: 'Vui lòng nhập tên Quản trò.' };
  }

  const mode = GAME_MODES[gameType] ? gameType : 'werewolf_classic';
  const defaults = getDefaultCounts(mode);
  const roleCounts = mode === 'werewolf_twofaces' ? { ...defaults.roleCounts } : { ...defaults };
  const abilityCounts = mode === 'werewolf_twofaces' ? { ...defaults.abilityCounts } : null;

  const code = generateRoomCode();
  const pin = (gmPin || '').trim();
  const gmToken = crypto.randomUUID();

  const room = {
    code,
    gameType: mode,
    status: 'lobby', // 'lobby' | 'playing'
    phase: 'night', // 'night' | 'day'
    dayCount: 1,
    createdAt: Date.now(),
    gm: {
      name: cleanName,
      pin,
      token: gmToken,
      socketId: null,
      connected: false,
    },
    roleCounts,
    abilityCounts,
    centerCards: [], // Dùng cho Ma Sói 1 Đêm (3 lá giữa bàn)
    quests: [null, null, null, null, null], // Dùng cho Avalon ('success' | 'fail' | null)
    undercoverPair: null, // Dùng cho Undercover: { civilian, undercover }
    customWords: null,
    timerEndAt: null,
    players: [],
  };

  rooms.set(code, room);
  return { room, gmToken };
}

function getRoom(code) {
  if (!code) return null;
  return rooms.get(String(code).trim().toUpperCase()) || null;
}

function joinAsGM({ code, pin, gmToken }) {
  const room = getRoom(code);
  if (!room) {
    return { error: 'Không tìm thấy phòng với mã này.' };
  }
  const hasPass = Boolean(room.gm.pin);
  const validByToken = gmToken && gmToken === room.gm.token;
  const validByPin = !hasPass || (pin !== undefined && String(pin).trim() === room.gm.pin);

  if (!validByToken && !validByPin) {
    return { error: 'Mã PIN / Mật khẩu Quản trò không chính xác.' };
  }

  return { room, gmToken: room.gm.token };
}

function joinAsPlayer({ code, name, pin, playerToken }) {
  const room = getRoom(code);
  if (!room) {
    return { error: 'Không tìm thấy phòng. Vui lòng kiểm tra lại mã phòng.' };
  }

  if (playerToken) {
    const existingByToken = room.players.find((p) => p.token === playerToken);
    if (existingByToken) {
      return { room, player: existingByToken, restored: true };
    }
  }

  if (room.gm.pin && String(pin || '').trim() !== room.gm.pin) {
    return {
      error: 'Phòng này có đặt mật khẩu. Vui lòng nhập đúng mã PIN/pass phòng.',
      needPass: true,
    };
  }

  const cleanName = (name || '').trim().slice(0, 24);
  if (!cleanName) {
    return { error: 'Vui lòng nhập tên người chơi để tham gia.' };
  }

  const duplicate = room.players.find(
    (p) => p.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    if (duplicate.connected) {
      return { error: `Tên "${cleanName}" đã có người dùng trong phòng. Hãy chọn tên khác.` };
    }
    return { room, player: duplicate, restored: true };
  }

  if (room.status === 'playing') {
    return { error: 'Ván đấu đã bắt đầu. Hãy đợi ván sau hoặc nhờ Quản trò reset phòng.' };
  }

  const player = {
    id: crypto.randomUUID(),
    token: crypto.randomUUID(),
    name: cleanName,
    ready: false,
    alive: true,
    roleId: null,
    abilityId: null,
    socketId: null,
    connected: false,
    joinedAt: Date.now(),
  };

  room.players.push(player);
  return { room, player, restored: false };
}

function updateSettings(room, { roleCounts, abilityCounts, customWords }) {
  if (room.status !== 'lobby') {
    return { error: 'Chỉ có thể chỉnh cài đặt vai trò khi đang ở phòng chờ.' };
  }
  const catalog = getRoleCatalog(room.gameType);
  if (roleCounts && typeof roleCounts === 'object') {
    room.roleCounts = sanitizeCounts(roleCounts, catalog);
  }
  if (room.gameType === 'werewolf_twofaces' && abilityCounts && typeof abilityCounts === 'object') {
    room.abilityCounts = sanitizeCounts(abilityCounts, TWOFACES_ABILITIES);
  }
  if (room.gameType === 'undercover' && customWords !== undefined) {
    const w1 = String(customWords?.civilian || '').trim().slice(0, 40);
    const w2 = String(customWords?.undercover || '').trim().slice(0, 40);
    room.customWords = w1 && w2 ? { civilian: w1, undercover: w2 } : null;
  }
  return { ok: true };
}

function startGame(room, { force = false } = {}) {
  if (room.status !== 'lobby') {
    return { error: 'Ván đấu đang diễn ra rồi.' };
  }
  if (room.players.length === 0) {
    return { error: 'Chưa có người chơi nào trong phòng.' };
  }

  const playerCount = room.players.length;
  const totalRoles = sumCounts(room.roleCounts);

  if (room.gameType === 'werewolf_onenight') {
    if (totalRoles !== playerCount + 3) {
      return {
        error: `Ma Sói 1 Đêm cần số lá bài (${totalRoles}) bằng số người chơi + 3 lá giữa bàn (${playerCount + 3}).`,
      };
    }
  } else if (totalRoles !== playerCount) {
    return {
      error: `Số vai trò đã cài đặt (${totalRoles}) phải bằng số người chơi trong phòng (${playerCount}).`,
    };
  }

  if (room.gameType === 'werewolf_twofaces') {
    const totalAbilities = sumCounts(room.abilityCounts);
    if (totalAbilities !== playerCount) {
      return {
        error: `Số lá Chức năng (${totalAbilities}) phải bằng số người chơi (${playerCount}).`,
      };
    }
  }

  if (!force) {
    const notReady = room.players.filter((p) => !p.ready);
    if (notReady.length > 0) {
      const names = notReady.map((p) => p.name).join(', ');
      return { error: `Còn ${notReady.length} người chơi chưa sẵn sàng: ${names}.` };
    }
  }

  const roleDeck = buildDeck(room.roleCounts);
  const abilityDeck =
    room.gameType === 'werewolf_twofaces' ? buildDeck(room.abilityCounts) : null;

  if (room.gameType === 'undercover') {
    if (room.customWords) {
      room.undercoverPair = { ...room.customWords };
    } else {
      const pair = UNDERCOVER_WORDS[crypto.randomInt(0, UNDERCOVER_WORDS.length)];
      const flip = crypto.randomInt(0, 2) === 1;
      room.undercoverPair = {
        civilian: flip ? pair[1] : pair[0],
        undercover: flip ? pair[0] : pair[1],
      };
    }
  } else {
    room.undercoverPair = null;
  }

  room.players.forEach((player, idx) => {
    player.roleId = roleDeck[idx];
    player.abilityId = abilityDeck ? abilityDeck[idx] : null;
    player.secretWord =
      room.gameType === 'undercover'
        ? player.roleId === 'uc_civilian'
          ? room.undercoverPair.civilian
          : player.roleId === 'uc_undercover'
            ? room.undercoverPair.undercover
            : null
        : null;
    player.alive = true;
  });

  room.centerCards = room.gameType === 'werewolf_onenight' ? roleDeck.slice(playerCount) : [];
  room.quests = room.gameType === 'avalon' ? [null, null, null, null, null] : room.quests;
  room.status = 'playing';
  room.phase = room.gameType === 'avalon' || room.gameType === 'undercover' ? 'day' : 'night';
  room.dayCount = 1;

  return { ok: true };
}

function resetToLobby(room) {
  room.status = 'lobby';
  room.phase = 'night';
  room.dayCount = 1;
  room.centerCards = [];
  room.quests = [null, null, null, null, null];
  room.undercoverPair = null;
  room.timerEndAt = null;
  room.players.forEach((p) => {
    p.ready = false;
    p.alive = true;
    p.roleId = null;
    p.abilityId = null;
    p.secretWord = null;
  });
  return { ok: true };
}

function toggleAlive(room, playerId) {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { error: 'Không tìm thấy người chơi.' };
  player.alive = !player.alive;
  return { ok: true, player };
}

function nextPhase(room) {
  if (room.status !== 'playing') return { error: 'Ván đấu chưa bắt đầu.' };
  if (room.phase === 'night') {
    room.phase = 'day';
  } else {
    room.phase = 'night';
    room.dayCount += 1;
  }
  return { ok: true };
}

function setQuestResult(room, index, result) {
  if (room.gameType !== 'avalon' || room.status !== 'playing') {
    return { error: 'Chỉ áp dụng cho ván Avalon đang diễn ra.' };
  }
  if (index < 0 || index >= 5) return { error: 'Nhiệm vụ không hợp lệ.' };
  if (![null, 'success', 'fail'].includes(result)) {
    return { error: 'Kết quả nhiệm vụ không hợp lệ.' };
  }
  room.quests[index] = result;
  return { ok: true };
}

function setTimer(room, seconds) {
  if (room.status !== 'playing') return { error: 'Ván đấu chưa bắt đầu.' };
  const sec = Number(seconds);
  if (!Number.isFinite(sec) || sec <= 0) {
    room.timerEndAt = null;
  } else {
    room.timerEndAt = Date.now() + Math.min(sec, 1800) * 1000;
  }
  return { ok: true };
}

function kickPlayer(room, playerId) {
  const idx = room.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return { error: 'Không tìm thấy người chơi.' };
  const [removed] = room.players.splice(idx, 1);
  return { ok: true, removed };
}

function computeAvalonIntel(room, self) {
  if (room.gameType !== 'avalon' || room.status !== 'playing' || !self?.roleId) return null;
  const catalog = getRoleCatalog('avalon');

  if (self.roleId === 'av_merlin') {
    const seen = room.players
      .filter((p) => p.id !== self.id && catalog[p.roleId]?.faction === 'evil' && p.roleId !== 'av_mordred')
      .map((p) => p.name);
    return {
      title: 'Tầm nhìn của Merlin',
      hint: seen.length
        ? `Những người thuộc Phe Ác (trừ Mordred): ${seen.join(', ')}`
        : 'Không phát hiện người thuộc Phe Ác nào (có thể Mordred đang ẩn thân).',
    };
  }

  if (self.roleId === 'av_percival') {
    const seen = room.players
      .filter((p) => p.roleId === 'av_merlin' || p.roleId === 'av_morgana')
      .map((p) => p.name);
    return {
      title: 'Tầm nhìn của Percival',
      hint: seen.length
        ? `Merlin / Morgana nằm trong số: ${seen.join(', ')}`
        : 'Không có Merlin hay Morgana trong ván này.',
    };
  }

  if (catalog[self.roleId]?.faction === 'evil' && self.roleId !== 'av_oberon') {
    const allies = room.players
      .filter((p) => p.id !== self.id && catalog[p.roleId]?.faction === 'evil' && p.roleId !== 'av_oberon')
      .map((p) => p.name);
    return {
      title: 'Đồng bọn Phe Ác',
      hint: allies.length
        ? `Đồng đội của bạn (trừ Oberon): ${allies.join(', ')}`
        : 'Bạn là Phe Ác duy nhất lộ diện (hoặc đồng bọn là Oberon).',
    };
  }

  return null;
}

function listRooms() {
  return Array.from(rooms.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((room) => {
      const totalRoles = sumCounts(room.roleCounts);
      const setupCount = room.gameType === 'werewolf_onenight' ? Math.max(0, totalRoles - 3) : totalRoles;
      return {
        code: room.code,
        gameType: room.gameType,
        modeName: GAME_MODES[room.gameType]?.shortName || 'Ma Sói',
        gmName: room.gm.name,
        status: room.status,
        playerCount: room.players.length,
        setupCount,
        hasPass: Boolean(room.gm.pin),
        createdAt: room.createdAt,
      };
    });
}

function serializeRoomForGM(room) {
  const catalog = getRoleCatalog(room.gameType);
  return {
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    phase: room.phase,
    dayCount: room.dayCount,
    timerEndAt: room.timerEndAt,
    viewerRole: 'gm',
    gm: {
      name: room.gm.name,
      pin: room.gm.pin,
      hasPass: Boolean(room.gm.pin),
      connected: room.gm.connected,
    },
    roleCounts: room.roleCounts,
    abilityCounts: room.abilityCounts,
    totalRoles: sumCounts(room.roleCounts),
    totalAbilities: sumCounts(room.abilityCounts),
    centerCards: room.centerCards.map((id) => catalog[id] || null),
    quests: room.quests,
    undercoverPair: room.undercoverPair,
    customWords: room.customWords,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      ready: p.ready,
      alive: p.alive,
      connected: p.connected,
      secretWord: p.secretWord || null,
      role: p.roleId ? catalog[p.roleId] : null,
      ability: p.abilityId ? TWOFACES_ABILITIES[p.abilityId] : null,
    })),
  };
}

function serializeRoomForPlayer(room, playerId) {
  const catalog = getRoleCatalog(room.gameType);
  const self = room.players.find((p) => p.id === playerId);
  const isUndercover = room.gameType === 'undercover';
  return {
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    phase: room.phase,
    dayCount: room.dayCount,
    timerEndAt: room.timerEndAt,
    viewerRole: 'player',
    selfId: playerId,
    // Undercover: ẩn tên vai trò để người chơi tự suy luận qua từ khóa (trừ Mr. White không có từ)
    selfRole: !isUndercover && self && self.roleId ? catalog[self.roleId] : null,
    selfWord: isUndercover && self ? self.secretWord : null,
    isMrWhite: isUndercover && self ? self.roleId === 'uc_mrwhite' : false,
    selfAbility: self && self.abilityId ? TWOFACES_ABILITIES[self.abilityId] : null,
    avalonIntel: computeAvalonIntel(room, self),
    gm: {
      name: room.gm.name,
      connected: room.gm.connected,
    },
    roleCounts: room.roleCounts,
    abilityCounts: room.abilityCounts,
    totalRoles: sumCounts(room.roleCounts),
    totalAbilities: sumCounts(room.abilityCounts),
    quests: room.quests,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      ready: p.ready,
      alive: p.alive,
      connected: p.connected,
    })),
  };
}

module.exports = {
  createRoom,
  getRoom,
  listRooms,
  joinAsGM,
  joinAsPlayer,
  updateSettings,
  startGame,
  resetToLobby,
  toggleAlive,
  nextPhase,
  setQuestResult,
  setTimer,
  kickPlayer,
  serializeRoomForGM,
  serializeRoomForPlayer,
};
