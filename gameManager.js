const crypto = require('crypto');
const { ROLES, DEFAULT_ROLE_COUNTS } = require('./roles');

const rooms = new Map();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function generatePin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createRoom({ gmName, gmPin, gameType = 'werewolf' }) {
  const cleanName = (gmName || '').trim().slice(0, 24);
  if (!cleanName) {
    return { error: 'Vui lòng nhập tên Quản trò.' };
  }

  const code = generateRoomCode();
  const pin = (gmPin || '').trim();
  const gmToken = crypto.randomUUID();

  const room = {
    code,
    gameType,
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
    roleCounts: { ...DEFAULT_ROLE_COUNTS },
    players: [], // { id, token, name, ready, alive, roleId, socketId, connected, joinedAt }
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

  // Khôi phục phiên nếu có playerToken hợp lệ
  if (playerToken) {
    const existingByToken = room.players.find((p) => p.token === playerToken);
    if (existingByToken) {
      return { room, player: existingByToken, restored: true };
    }
  }

  // Kiểm tra mật khẩu nếu phòng có đặt pass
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
    // Nếu người chơi cũ bị rớt mạng, cho phép nhận lại chỗ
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
    socketId: null,
    connected: false,
    joinedAt: Date.now(),
  };

  room.players.push(player);
  return { room, player, restored: false };
}

function getTotalConfiguredRoles(roleCounts) {
  return Object.values(roleCounts).reduce((sum, n) => sum + (Number(n) || 0), 0);
}

function updateSettings(room, roleCounts) {
  if (!roleCounts || typeof roleCounts !== 'object') {
    return { error: 'Dữ liệu cài đặt vai trò không hợp lệ.' };
  }
  if (room.status !== 'lobby') {
    return { error: 'Chỉ có thể chỉnh cài đặt vai trò khi đang ở phòng chờ.' };
  }

  const sanitized = {};
  for (const roleId of Object.keys(ROLES)) {
    const val = parseInt(roleCounts[roleId], 10);
    sanitized[roleId] = Number.isFinite(val) && val >= 0 ? Math.min(val, 30) : 0;
  }
  room.roleCounts = sanitized;
  return { ok: true };
}

function startGame(room, { force = false } = {}) {
  if (room.status !== 'lobby') {
    return { error: 'Ván đấu đang diễn ra rồi.' };
  }
  if (room.players.length === 0) {
    return { error: 'Chưa có người chơi nào trong phòng.' };
  }

  const totalRoles = getTotalConfiguredRoles(room.roleCounts);
  if (totalRoles !== room.players.length) {
    return {
      error: `Số vai trò đã cài đặt (${totalRoles}) phải bằng số người chơi trong phòng (${room.players.length}).`,
    };
  }

  if (!force) {
    const notReady = room.players.filter((p) => !p.ready);
    if (notReady.length > 0) {
      const names = notReady.map((p) => p.name).join(', ');
      return {
        error: `Còn ${notReady.length} người chơi chưa sẵn sàng: ${names}.`,
      };
    }
  }

  // Tạo bộ bài vai trò theo cấu hình và trộn ngẫu nhiên
  const deck = [];
  for (const [roleId, count] of Object.entries(room.roleCounts)) {
    for (let i = 0; i < count; i++) {
      deck.push(roleId);
    }
  }
  const shuffledDeck = shuffleArray(deck);

  room.players.forEach((player, idx) => {
    player.roleId = shuffledDeck[idx];
    player.alive = true;
  });

  room.status = 'playing';
  room.phase = 'night';
  room.dayCount = 1;

  return { ok: true };
}

function resetToLobby(room) {
  room.status = 'lobby';
  room.phase = 'night';
  room.dayCount = 1;
  room.players.forEach((p) => {
    p.ready = false;
    p.alive = true;
    p.roleId = null;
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

function kickPlayer(room, playerId) {
  const idx = room.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return { error: 'Không tìm thấy người chơi.' };
  const [removed] = room.players.splice(idx, 1);
  return { ok: true, removed };
}

function listRooms() {
  return Array.from(rooms.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((room) => ({
      code: room.code,
      gameType: room.gameType,
      gmName: room.gm.name,
      status: room.status,
      playerCount: room.players.length,
      setupCount: getTotalConfiguredRoles(room.roleCounts),
      hasPass: Boolean(room.gm.pin),
      createdAt: room.createdAt,
    }));
}

function serializeRoomForGM(room) {
  return {
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    phase: room.phase,
    dayCount: room.dayCount,
    viewerRole: 'gm',
    gm: {
      name: room.gm.name,
      pin: room.gm.pin,
      hasPass: Boolean(room.gm.pin),
      connected: room.gm.connected,
    },
    roleCounts: room.roleCounts,
    totalRoles: getTotalConfiguredRoles(room.roleCounts),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      ready: p.ready,
      alive: p.alive,
      connected: p.connected,
      role: p.roleId ? ROLES[p.roleId] : null,
    })),
  };
}

function serializeRoomForPlayer(room, playerId) {
  const self = room.players.find((p) => p.id === playerId);
  return {
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    phase: room.phase,
    dayCount: room.dayCount,
    viewerRole: 'player',
    selfId: playerId,
    selfRole: self && self.roleId ? ROLES[self.roleId] : null,
    gm: {
      name: room.gm.name,
      connected: room.gm.connected,
    },
    roleCounts: room.roleCounts,
    totalRoles: getTotalConfiguredRoles(room.roleCounts),
    // Tuyệt đối không gửi roleId của người chơi khác xuống client người chơi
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
  kickPlayer,
  serializeRoomForGM,
  serializeRoomForPlayer,
};
