const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const {
  GAME_MODES,
  ROLES,
  ONENIGHT_ROLES,
  TWOFACES_ROLES,
  TWOFACES_ABILITIES,
  AVALON_ROLES,
  UNDERCOVER_ROLES,
  PRESETS,
} = require('./roles');
const { loadGuides, saveGuide } = require('./gameGuides');
const gm = require('./gameManager');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Trả về metadata các chế độ chơi, vai trò, preset và hướng dẫn game
app.get('/api/meta', (req, res) => {
  res.json({
    modes: GAME_MODES,
    catalogs: {
      werewolf_classic: ROLES,
      werewolf_onenight: ONENIGHT_ROLES,
      werewolf_twofaces: TWOFACES_ROLES,
      avalon: AVALON_ROLES,
      undercover: UNDERCOVER_ROLES,
    },
    abilities: TWOFACES_ABILITIES,
    roles: ROLES,
    presets: PRESETS,
    guides: loadGuides(),
  });
});

// Xác thực mật khẩu Admin để chỉnh sửa hướng dẫn game
app.post('/api/admin/verify', (req, res) => {
  const { password } = req.body || {};
  if (String(password || '') !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Mật khẩu Admin không chính xác.' });
  }
  res.json({ ok: true });
});

// Cập nhật Bối cảnh, Cốt truyện, Cách chơi, Luật chơi (chỉ Admin)
app.put('/api/guides/:gameType', (req, res) => {
  const { password, ...patch } = req.body || {};
  if (String(password || '') !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Bạn cần nhập đúng mật khẩu Admin để lưu thay đổi.' });
  }
  const result = saveGuide(req.params.gameType, patch);
  if (result.error) {
    return res.status(400).json({ error: result.error });
  }
  const guides = loadGuides();
  io.emit('guides:updated', guides);
  res.json({ ok: true, guide: result.guide, guides });
});

// Tạo mã QR dạng SVG cho link mời vào phòng
app.get('/api/qr', async (req, res) => {
  const text = String(req.query.text || '').trim().slice(0, 300);
  if (!text) return res.status(400).send('Missing text');
  try {
    const svg = await QRCode.toString(text, {
      type: 'svg',
      margin: 2,
      width: 220,
      color: { dark: '#11141a', light: '#ede8df' },
    });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
  } catch {
    res.status(500).send('QR error');
  }
});

// Lấy danh sách tất cả các phòng đang mở
app.get('/api/rooms', (req, res) => {
  res.json({ rooms: gm.listRooms() });
});

// Kiểm tra phòng tồn tại
app.get('/api/rooms/:code', (req, res) => {
  const room = gm.getRoom(req.params.code);
  if (!room) {
    return res.status(404).json({ error: 'Không tìm thấy phòng với mã này.' });
  }
  res.json({
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    gmName: room.gm.name,
    playerCount: room.players.length,
    setupCount: Object.values(room.roleCounts).reduce((a, b) => a + (Number(b) || 0), 0),
    hasPass: Boolean(room.gm.pin),
  });
});

// Tạo phòng mới với tư cách Quản trò
app.post('/api/rooms', (req, res) => {
  const { gmName, gmPin, gameType } = req.body || {};
  const result = gm.createRoom({ gmName, gmPin, gameType });
  if (result.error) {
    return res.status(400).json({ error: result.error });
  }
  io.emit('rooms:updated', gm.listRooms());
  res.json({
    code: result.room.code,
    gmToken: result.gmToken,
    gmPin: result.room.gm.pin,
    hasPass: Boolean(result.room.gm.pin),
    gmName: result.room.gm.name,
  });
});

function broadcastRoomState(room) {
  if (!room) return;
  if (room.gm.socketId) {
    io.to(room.gm.socketId).emit('room:state', gm.serializeRoomForGM(room));
  }
  for (const player of room.players) {
    if (player.socketId) {
      io.to(player.socketId).emit('room:state', gm.serializeRoomForPlayer(room, player.id));
    }
  }
  io.emit('rooms:updated', gm.listRooms());
}

io.on('connection', (socket) => {
  socket.emit('rooms:updated', gm.listRooms());

  socket.on('rooms:list', (_, ack) => {
    ack?.({ rooms: gm.listRooms() });
  });

  socket.on('auth:join_gm', (payload, ack) => {
    const result = gm.joinAsGM(payload || {});
    if (result.error) {
      return ack?.({ error: result.error });
    }
    const { room, gmToken } = result;
    room.gm.socketId = socket.id;
    room.gm.connected = true;

    socket.data = { roomCode: room.code, role: 'gm' };
    socket.join(`room:${room.code}`);

    ack?.({ ok: true, gmToken, code: room.code });
    broadcastRoomState(room);
  });

  socket.on('auth:join_player', (payload, ack) => {
    const result = gm.joinAsPlayer(payload || {});
    if (result.error) {
      return ack?.({ error: result.error, needPass: Boolean(result.needPass) });
    }
    const { room, player } = result;
    player.socketId = socket.id;
    player.connected = true;

    socket.data = { roomCode: room.code, role: 'player', playerId: player.id };
    socket.join(`room:${room.code}`);

    ack?.({ ok: true, playerToken: player.token, playerId: player.id, code: room.code });
    broadcastRoomState(room);
  });

  socket.on('player:toggle_ready', (_, ack) => {
    const { roomCode, role, playerId } = socket.data || {};
    if (role !== 'player') return ack?.({ error: 'Chỉ người chơi mới có thể chọn Sẵn sàng.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });
    if (room.status !== 'lobby') return ack?.({ error: 'Ván đấu đã bắt đầu.' });

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return ack?.({ error: 'Không tìm thấy người chơi.' });

    player.ready = !player.ready;
    ack?.({ ok: true, ready: player.ready });
    broadcastRoomState(room);
  });

  socket.on('gm:update_settings', (payload, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới được chỉnh cài đặt.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const res = gm.updateSettings(room, payload || {});
    if (res.error) return ack?.({ error: res.error });
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:set_quest', ({ index, result } = {}, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới có quyền này.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const res = gm.setQuestResult(room, index, result);
    if (res.error) return ack?.({ error: res.error });
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:start_game', ({ force } = {}, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới được bắt đầu ván.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const res = gm.startGame(room, { force: Boolean(force) });
    if (res.error) return ack?.({ error: res.error });
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:toggle_alive', ({ playerId }, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới có quyền này.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const res = gm.toggleAlive(room, playerId);
    if (res.error) return ack?.({ error: res.error });
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:next_phase', (_, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới có quyền này.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const res = gm.nextPhase(room);
    if (res.error) return ack?.({ error: res.error });
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:set_timer', ({ seconds } = {}, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới có quyền này.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const res = gm.setTimer(room, seconds);
    if (res.error) return ack?.({ error: res.error });
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:reset_lobby', (_, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới có quyền này.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    gm.resetToLobby(room);
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('gm:kick_player', ({ playerId }, ack) => {
    const { roomCode, role } = socket.data || {};
    if (role !== 'gm') return ack?.({ error: 'Chỉ Quản trò mới có quyền này.' });
    const room = gm.getRoom(roomCode);
    if (!room) return ack?.({ error: 'Phòng không tồn tại.' });

    const player = room.players.find((p) => p.id === playerId);
    const targetSocketId = player?.socketId;

    const res = gm.kickPlayer(room, playerId);
    if (res.error) return ack?.({ error: res.error });

    if (targetSocketId) {
      io.to(targetSocketId).emit('room:kicked', { reason: 'Quản trò đã mời bạn ra khỏi phòng.' });
    }
    ack?.({ ok: true });
    broadcastRoomState(room);
  });

  socket.on('disconnect', () => {
    const { roomCode, role, playerId } = socket.data || {};
    const room = gm.getRoom(roomCode);
    if (!room) return;

    if (role === 'gm' && room.gm.socketId === socket.id) {
      room.gm.connected = false;
      room.gm.socketId = null;
      broadcastRoomState(room);
    } else if (role === 'player') {
      const player = room.players.find((p) => p.id === playerId);
      if (player && player.socketId === socket.id) {
        player.connected = false;
        player.socketId = null;
        broadcastRoomState(room);
      }
    }
  });
});

// Fallback về index.html cho các đường dẫn phòng
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Boardgame Hub server đang chạy tại http://localhost:${PORT}`);
});
