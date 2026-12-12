const socket = io();

const STORAGE_KEY = 'boardgamehn_session_v1';

let meta = { roles: {}, presets: [] };
let currentState = null;
let showPin = false;
let hideRolesOnGM = false;
let gmFilter = 'all';

const $ = (id) => document.getElementById(id);

function showToast(message, type = 'info') {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(screenId).classList.add('active');
}

function saveSession(session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

// Khởi tạo metadata vai trò từ server
async function fetchMeta() {
  const res = await fetch('/api/meta');
  meta = await res.json();
  renderPresets();
}

function renderPresets() {
  const row = $('presets-row');
  row.innerHTML = '';
  meta.presets.forEach((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      socket.emit('gm:update_settings', { roleCounts: preset.counts }, (res) => {
        if (res?.error) showToast(res.error, 'error');
        else showToast(`Đã áp dụng bộ ${preset.label}`, 'success');
      });
    });
    row.appendChild(btn);
  });
}

// Tự động cân bằng bộ vai trò theo đúng số người chơi đang có trong phòng
function computeBalancedCounts(playerCount) {
  const counts = {};
  Object.keys(meta.roles).forEach((id) => {
    counts[id] = 0;
  });

  if (playerCount <= 0) return counts;

  if (playerCount <= 4) {
    counts.werewolf = 1;
    if (playerCount >= 3) counts.seer = 1;
    counts.villager = Math.max(0, playerCount - counts.werewolf - counts.seer);
    return counts;
  }

  const wolves = Math.max(1, Math.floor(playerCount / 4));
  counts.werewolf = wolves;
  counts.seer = 1;
  counts.guard = 1;
  if (playerCount >= 7) counts.witch = 1;
  if (playerCount >= 9) counts.hunter = 1;
  if (playerCount >= 11) counts.cupid = 1;

  const assigned = Object.values(counts).reduce((a, b) => a + b, 0);
  if (assigned > playerCount) {
    // Giảm bớt vai trò phụ nếu vượt quá
    counts.cupid = 0;
    counts.hunter = 0;
    counts.witch = 0;
  }
  const finalAssigned = Object.values(counts).reduce((a, b) => a + b, 0);
  counts.villager = Math.max(0, playerCount - finalAssigned);
  return counts;
}

// Tab chuyển Tạo phòng / Đăng nhập cho Quản trò
document.querySelectorAll('[data-gm-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-gm-tab]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.gmTab;
    $('form-create-gm').classList.toggle('hidden', tab !== 'create');
    $('form-login-gm').classList.toggle('hidden', tab !== 'login');
  });
});

// Người chơi tham gia
function submitPlayerJoin({ code, name, pin }) {
  const existing = loadSession();
  const playerToken =
    existing && existing.role === 'player' && existing.code === code
      ? existing.playerToken
      : undefined;

  socket.emit('auth:join_player', { code, name, pin, playerToken }, (res) => {
    if (res?.error) {
      showToast(res.error, 'error');
      if (res.needPass) {
        $('player-room-pin').focus();
      }
      return;
    }
    saveSession({
      role: 'player',
      code: res.code,
      playerToken: res.playerToken,
      name,
    });
    updateUrlRoomParam(res.code);
    showToast(`Chào mừng ${name} vào phòng ${res.code}!`, 'success');
  });
}

$('form-join-player').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('player-name').value.trim();
  const code = $('player-room-code').value.trim().toUpperCase();
  const pin = $('player-room-pin').value.trim();
  if (!name || !code) return;
  submitPlayerJoin({ code, name, pin });
});

// Quản trò tạo phòng mới
$('form-create-gm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const gmName = $('gm-create-name').value.trim();
  const gmPin = $('gm-create-pin').value.trim();
  if (!gmName) return;

  try {
    const resp = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gmName, gmPin, gameType: 'werewolf' }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      showToast(data.error || 'Không thể tạo phòng.', 'error');
      return;
    }

    socket.emit('auth:join_gm', { code: data.code, gmToken: data.gmToken }, (res) => {
      if (res?.error) {
        showToast(res.error, 'error');
        return;
      }
      saveSession({
        role: 'gm',
        code: data.code,
        gmToken: data.gmToken,
        name: data.gmName,
      });
      updateUrlRoomParam(data.code);
      const passMsg = data.hasPass ? `Mật khẩu phòng: ${data.gmPin}` : 'Phòng mở (không có pass)';
      showToast(`Đã tạo phòng ${data.code}. ${passMsg}`, 'success');
    });
  } catch {
    showToast('Lỗi kết nối tới máy chủ.', 'error');
  }
});

// Quản trò đăng nhập lại phòng cũ
$('form-login-gm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('gm-login-code').value.trim().toUpperCase();
  const pin = $('gm-login-pin').value.trim();
  if (!code || !pin) return;

  socket.emit('auth:join_gm', { code, pin }, (res) => {
    if (res?.error) {
      showToast(res.error, 'error');
      return;
    }
    saveSession({
      role: 'gm',
      code: res.code,
      gmToken: res.gmToken,
    });
    updateUrlRoomParam(res.code);
    showToast(`Đăng nhập Quản trò phòng ${res.code} thành công!`, 'success');
  });
});

function updateUrlRoomParam(code) {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState({}, '', url.toString());
}

function leaveRoom() {
  clearSession();
  currentState = null;
  updateUrlRoomParam(null);
  socket.disconnect();
  socket.connect();
  showScreen('screen-home');
}

$('gm-leave-btn').addEventListener('click', leaveRoom);
$('player-leave-btn').addEventListener('click', leaveRoom);

// Copy link mời
$('gm-copy-invite').addEventListener('click', async () => {
  if (!currentState) return;
  const inviteUrl = `${window.location.origin}/?room=${currentState.code}`;
  try {
    await navigator.clipboard.writeText(inviteUrl);
    showToast(`Đã sao chép link mời phòng ${currentState.code}!`, 'success');
  } catch {
    showToast(`Mã phòng của bạn là: ${currentState.code}`, 'info');
  }
});

// Hiện / ẩn PIN Quản trò
$('btn-toggle-pin').addEventListener('click', () => {
  showPin = !showPin;
  $('btn-toggle-pin').textContent = showPin ? 'Ẩn' : 'Hiện';
  if (currentState?.gm?.pin) {
    $('gm-room-pin').textContent = showPin ? currentState.gm.pin : '****';
  }
});

// Cân bằng theo số người
$('btn-auto-balance').addEventListener('click', () => {
  if (!currentState) return;
  const count = currentState.players.length;
  if (count === 0) {
    showToast('Chưa có người chơi nào trong phòng để cân bằng.', 'error');
    return;
  }
  const balanced = computeBalancedCounts(count);
  socket.emit('gm:update_settings', { roleCounts: balanced }, (res) => {
    if (res?.error) showToast(res.error, 'error');
    else showToast(`Đã tự động cân bằng vai trò cho ${count} người chơi.`, 'success');
  });
});

// Bắt đầu ván đấu
$('btn-start-game').addEventListener('click', () => {
  socket.emit('gm:start_game', { force: false }, (res) => {
    if (res?.error) showToast(res.error, 'error');
    else showToast('Đã phân vai tự động và bắt đầu ván đấu!', 'success');
  });
});

$('btn-force-start').addEventListener('click', () => {
  socket.emit('gm:start_game', { force: true }, (res) => {
    if (res?.error) showToast(res.error, 'error');
    else showToast('Đã ép bắt đầu ván đấu và phân vai!', 'success');
  });
});

// Chuyển pha Ngày / Đêm
$('btn-next-phase').addEventListener('click', () => {
  socket.emit('gm:next_phase', null, (res) => {
    if (res?.error) showToast(res.error, 'error');
  });
});

// Ẩn / hiện vai trò trên màn hình Quản trò
$('btn-toggle-hide-roles').addEventListener('click', () => {
  hideRolesOnGM = !hideRolesOnGM;
  $('btn-toggle-hide-roles').textContent = hideRolesOnGM ? 'Hiện vai trò' : 'Ẩn vai trò';
  if (currentState) renderGMView(currentState);
});

// Chơi ván mới
$('btn-reset-lobby').addEventListener('click', () => {
  socket.emit('gm:reset_lobby', null, (res) => {
    if (res?.error) showToast(res.error, 'error');
    else showToast('Đã đưa phòng về trạng thái chờ để chuẩn bị ván mới.', 'success');
  });
});

// Bộ lọc bảng Quản trò
$('gm-role-filters').addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  gmFilter = btn.dataset.filter;
  if (currentState) renderGMPlayingTable(currentState);
});

// Nút Sẵn sàng của Người chơi
$('btn-toggle-ready').addEventListener('click', () => {
  socket.emit('player:toggle_ready', null, (res) => {
    if (res?.error) showToast(res.error, 'error');
  });
});

// Lật thẻ bài bí mật
$('secret-role-card').addEventListener('click', () => {
  const card = $('secret-role-card');
  const revealed = card.classList.toggle('revealed');
  card.setAttribute('aria-pressed', String(revealed));
});

// Nhận state phòng từ server
socket.on('room:state', (state) => {
  const prevStatus = currentState?.status;
  currentState = state;

  if (state.viewerRole === 'gm') {
    showScreen('screen-gm');
    renderGMView(state);
  } else {
    showScreen('screen-player');
    if (prevStatus !== 'playing' && state.status === 'playing') {
      // Đảm bảo thẻ bài luôn úp khi ván mới bắt đầu
      $('secret-role-card').classList.remove('revealed');
      $('secret-role-card').setAttribute('aria-pressed', 'false');
    }
    renderPlayerView(state);
  }
});

socket.on('room:kicked', ({ reason }) => {
  showToast(reason || 'Bạn đã bị mời khỏi phòng.', 'error');
  leaveRoom();
});

function renderGMView(state) {
  $('gm-room-code').textContent = state.code;
  const hasPass = Boolean(state.gm.hasPass);
  $('btn-toggle-pin').classList.toggle('hidden', !hasPass);
  $('gm-room-pin').textContent = hasPass ? (showPin ? state.gm.pin : '****') : 'Không pass';
  $('gm-display-name').textContent = state.gm.name;

  const isLobby = state.status === 'lobby';
  $('gm-lobby-section').classList.toggle('hidden', !isLobby);
  $('gm-playing-section').classList.toggle('hidden', isLobby);

  if (isLobby) {
    renderGMLobby(state);
  } else {
    renderGMPlaying(state);
  }
}

function renderGMLobby(state) {
  const roleList = $('role-config-list');
  roleList.innerHTML = '';

  Object.values(meta.roles).forEach((role) => {
    const count = state.roleCounts[role.id] || 0;
    const item = document.createElement('div');
    item.className = 'role-config-item';
    item.innerHTML = `
      <div class="role-config-info">
        <span class="role-config-icon">${role.icon}</span>
        <div>
          <span class="role-config-name">${role.name}</span>
          <span class="role-config-faction ${role.faction === 'werewolf' ? 'wolf' : ''}">${role.factionLabel}</span>
        </div>
      </div>
      <div class="stepper">
        <button type="button" data-action="dec" data-role="${role.id}" aria-label="Giảm ${role.name}">-</button>
        <span>${count}</span>
        <button type="button" data-action="inc" data-role="${role.id}" aria-label="Tăng ${role.name}">+</button>
      </div>
    `;
    roleList.appendChild(item);
  });

  roleList.querySelectorAll('button[data-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const roleId = btn.dataset.role;
      const delta = btn.dataset.action === 'inc' ? 1 : -1;
      const nextCounts = { ...state.roleCounts };
      nextCounts[roleId] = Math.max(0, (nextCounts[roleId] || 0) + delta);
      socket.emit('gm:update_settings', { roleCounts: nextCounts }, (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
  });

  const playerCount = state.players.length;
  const readyCount = state.players.filter((p) => p.ready).length;
  const totalRoles = state.totalRoles;

  const rolesEl = $('gm-total-roles');
  rolesEl.textContent = totalRoles;
  rolesEl.className = totalRoles === playerCount && playerCount > 0 ? 'match' : 'mismatch';

  $('gm-total-players').textContent = playerCount;
  $('gm-ready-count').textContent = `${readyCount}/${playerCount}`;
  $('gm-lobby-player-count').textContent = playerCount;

  const list = $('gm-lobby-player-list');
  list.innerHTML = '';
  if (playerCount === 0) {
    list.innerHTML = '<li class="player-row"><span style="color:var(--muted)">Chưa có người chơi nào vào phòng.</span></li>';
    return;
  }

  state.players.forEach((p) => {
    const li = document.createElement('li');
    li.className = 'player-row';
    li.innerHTML = `
      <div class="player-row-left">
        <span class="dot ${p.connected ? 'online' : 'offline'}"></span>
        <span class="player-name">${escapeHtml(p.name)}</span>
      </div>
      <div class="player-row-right">
        <span class="status-pill ${p.ready ? 'ready' : 'waiting'}">
          ${p.ready ? 'Đã sẵn sàng' : 'Đang chờ'}
        </span>
        <button type="button" class="btn btn-ghost btn-sm" data-kick="${p.id}">Mời ra</button>
      </div>
    `;
    list.appendChild(li);
  });

  list.querySelectorAll('button[data-kick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.emit('gm:kick_player', { playerId: btn.dataset.kick }, (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
  });
}

function renderGMPlaying(state) {
  const isNight = state.phase === 'night';
  const badge = $('gm-phase-badge');
  badge.className = `phase-badge ${state.phase}`;
  badge.textContent = isNight ? `🌙 Đêm ${state.dayCount}` : `☀️ Ngày ${state.dayCount}`;

  $('btn-next-phase').textContent = isNight
    ? `Chuyển sang Ngày ${state.dayCount}`
    : `Chuyển sang Đêm ${state.dayCount + 1}`;

  const aliveWolves = state.players.filter(
    (p) => p.alive && p.role?.faction === 'werewolf'
  ).length;
  const aliveVillagers = state.players.filter(
    (p) => p.alive && p.role?.faction === 'village'
  ).length;

  $('gm-faction-stats').innerHTML = `
    <span>🐺 Sói còn sống: <strong>${aliveWolves}</strong></span>
    <span>🌾 Dân còn sống: <strong>${aliveVillagers}</strong></span>
  `;

  renderGMPlayingTable(state);
}

function renderGMPlayingTable(state) {
  const tbody = $('gm-playing-table-body');
  tbody.innerHTML = '';

  const filtered = state.players.filter((p) => {
    if (gmFilter === 'werewolf') return p.role?.faction === 'werewolf';
    if (gmFilter === 'village') return p.role?.faction === 'village';
    if (gmFilter === 'dead') return !p.alive;
    return true;
  });

  filtered.forEach((p) => {
    const tr = document.createElement('tr');
    if (!p.alive) tr.className = 'is-dead';
    const roleText = hideRolesOnGM
      ? '••••••'
      : `${p.role?.icon || ''} ${p.role?.name || 'Chưa chia'}`;
    const factionText = hideRolesOnGM ? '•••' : p.role?.factionLabel || '--';
    const factionClass =
      !hideRolesOnGM && p.role?.faction === 'werewolf' ? 'faction-wolf' : 'faction-village';

    tr.innerHTML = `
      <td>
        <span class="dot ${p.connected ? 'online' : 'offline'}" style="display:inline-block;margin-right:8px;"></span>
        <strong>${escapeHtml(p.name)}</strong>
      </td>
      <td><span class="role-cell">${roleText}</span></td>
      <td><span class="${hideRolesOnGM ? '' : factionClass}">${factionText}</span></td>
      <td>
        <span class="status-pill ${p.alive ? 'alive' : 'dead'}">
          ${p.alive ? 'Còn sống' : 'Đã chết'}
        </span>
      </td>
      <td>
        <button type="button" class="btn btn-secondary btn-sm" data-toggle-alive="${p.id}">
          ${p.alive ? 'Đánh dấu chết' : 'Hồi sinh'}
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('button[data-toggle-alive]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.emit('gm:toggle_alive', { playerId: btn.dataset.toggleAlive }, (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
  });
}

function renderPlayerView(state) {
  const self = state.players.find((p) => p.id === state.selfId);

  $('player-room-display').textContent = state.code;
  $('player-gm-name').textContent = state.gm.name + (state.gm.connected ? '' : ' (Offline)');
  $('player-display-name').textContent = self ? self.name : '';

  const isLobby = state.status === 'lobby';
  $('player-lobby-section').classList.toggle('hidden', !isLobby);
  $('player-playing-section').classList.toggle('hidden', isLobby);

  if (isLobby) {
    renderPlayerLobby(state, self);
  } else {
    renderPlayerPlaying(state, self);
  }
}

function renderPlayerLobby(state, self) {
  const readyBtn = $('btn-toggle-ready');
  const isReady = Boolean(self?.ready);
  readyBtn.textContent = isReady ? 'Đã sẵn sàng (Bấm để hủy)' : 'Sẵn sàng';
  readyBtn.className = isReady ? 'btn btn-ready-active btn-xl' : 'btn btn-primary btn-xl';

  $('player-total-roles').textContent = state.totalRoles;
  const chips = $('player-deck-chips');
  chips.innerHTML = '';
  Object.entries(state.roleCounts).forEach(([roleId, count]) => {
    if (!count || !meta.roles[roleId]) return;
    const r = meta.roles[roleId];
    const chip = document.createElement('span');
    chip.className = 'deck-chip';
    chip.textContent = `${r.icon} ${r.name} ×${count}`;
    chips.appendChild(chip);
  });

  $('player-lobby-count').textContent = state.players.length;
  const list = $('player-lobby-list');
  list.innerHTML = '';
  state.players.forEach((p) => {
    const li = document.createElement('li');
    li.className = 'player-row';
    li.innerHTML = `
      <div class="player-row-left">
        <span class="dot ${p.connected ? 'online' : 'offline'}"></span>
        <span class="player-name">${escapeHtml(p.name)}${p.id === state.selfId ? ' (Bạn)' : ''}</span>
      </div>
      <span class="status-pill ${p.ready ? 'ready' : 'waiting'}">
        ${p.ready ? 'Đã sẵn sàng' : 'Đang chờ'}
      </span>
    `;
    list.appendChild(li);
  });
}

function renderPlayerPlaying(state, self) {
  const isNight = state.phase === 'night';
  const phaseBadge = $('player-phase-badge');
  phaseBadge.className = `phase-badge ${state.phase}`;
  phaseBadge.textContent = isNight ? `🌙 Đêm ${state.dayCount}` : `☀️ Ngày ${state.dayCount}`;

  const aliveBadge = $('player-alive-badge');
  const isAlive = self ? self.alive : true;
  aliveBadge.className = `status-pill ${isAlive ? 'alive' : 'dead'}`;
  aliveBadge.textContent = isAlive ? 'Còn sống' : 'Đã bị loại';

  const role = state.selfRole;
  const front = $('role-card-front');
  if (role) {
    front.className = `role-card-face role-card-front ${role.faction === 'werewolf' ? 'wolf' : 'village'}`;
    $('card-faction').textContent = role.factionLabel;
    $('card-icon').textContent = role.icon;
    $('card-name').textContent = role.name;
    $('card-summary').textContent = role.summary;
  }

  $('player-playing-count').textContent = state.players.length;
  const list = $('player-playing-list');
  list.innerHTML = '';
  state.players.forEach((p) => {
    const li = document.createElement('li');
    li.className = 'player-row';
    li.innerHTML = `
      <div class="player-row-left">
        <span class="dot ${p.connected ? 'online' : 'offline'}"></span>
        <span class="player-name">${escapeHtml(p.name)}${p.id === state.selfId ? ' (Bạn)' : ''}</span>
      </div>
      <span class="status-pill ${p.alive ? 'alive' : 'dead'}">
        ${p.alive ? 'Còn sống' : 'Đã chết'}
      </span>
    `;
    list.appendChild(li);
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Danh sách phòng công khai ở sảnh chính
function renderPublicRooms(rooms) {
  const list = $('public-rooms-list');
  const countEl = $('public-rooms-count');
  if (!list || !countEl) return;

  countEl.textContent = rooms.length;
  list.innerHTML = '';

  if (rooms.length === 0) {
    list.innerHTML =
      '<p class="public-room-empty">Hiện chưa có phòng nào được tạo. Quản trò hãy tạo phòng mới ở phía trên.</p>';
    return;
  }

  rooms.forEach((r) => {
    const card = document.createElement('article');
    card.className = 'room-card-item';
    const isLobby = r.status === 'lobby';
    card.innerHTML = `
      <div class="room-card-top">
        <span class="room-card-code">${escapeHtml(r.code)}</span>
        <span class="status-pill ${isLobby ? 'ready' : 'dead'}">
          ${isLobby ? 'Đang chờ' : 'Đang chơi'}
        </span>
      </div>
      <div class="room-card-meta">
        <span>Quản trò: <strong>${escapeHtml(r.gmName)}</strong></span>
        <span>Hiện có: <strong>${r.playerCount} người</strong></span>
        <span>Quản trò set up: <strong>${r.setupCount} người</strong></span>
      </div>
      <div class="room-card-footer">
        <span class="pass-tag ${r.hasPass ? 'locked' : 'open'}">
          ${r.hasPass ? '🔒 Có pass' : '🔓 Không pass'}
        </span>
        <button type="button" class="btn btn-primary btn-sm" data-join-code="${escapeHtml(r.code)}" data-has-pass="${r.hasPass ? '1' : '0'}">
          ${isLobby ? 'Tham gia' : 'Đã bắt đầu'}
        </button>
      </div>
    `;
    list.appendChild(card);
  });

  list.querySelectorAll('button[data-join-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.joinCode;
      const hasPass = btn.dataset.hasPass === '1';
      $('player-room-code').value = code;

      const name = $('player-name').value.trim();
      if (!name) {
        showToast(`Đã chọn phòng ${code}. Hãy nhập tên của bạn để vào phòng.`, 'info');
        $('player-name').focus();
        return;
      }

      const pin = $('player-room-pin').value.trim();
      if (hasPass && !pin) {
        showToast(`Phòng ${code} có mật khẩu. Vui lòng nhập mật khẩu phòng rồi bấm Vào phòng.`, 'info');
        $('player-room-pin').focus();
        return;
      }

      submitPlayerJoin({ code, name, pin });
    });
  });
}

async function fetchRooms() {
  try {
    const res = await fetch('/api/rooms');
    const data = await res.json();
    if (Array.isArray(data.rooms)) {
      renderPublicRooms(data.rooms);
    }
  } catch {
    // Bỏ qua nếu mạng chập chờn, socket sẽ cập nhật lại
  }
}

$('btn-refresh-rooms').addEventListener('click', () => {
  fetchRooms();
  showToast('Đã làm mới danh sách phòng.', 'info');
});

socket.on('rooms:updated', (rooms) => {
  if (Array.isArray(rooms)) {
    renderPublicRooms(rooms);
  }
});

// Tự động điền mã phòng từ URL (?room=XXXXXX) & khôi phục phiên nếu có
async function bootstrap() {
  await Promise.all([fetchMeta(), fetchRooms()]);

  const params = new URLSearchParams(window.location.search);
  const urlRoom = (params.get('room') || '').trim().toUpperCase();
  if (urlRoom) {
    $('player-room-code').value = urlRoom;
  }

  const session = loadSession();
  if (session && (!urlRoom || session.code === urlRoom)) {
    if (session.role === 'gm' && session.gmToken) {
      socket.emit('auth:join_gm', { code: session.code, gmToken: session.gmToken }, (res) => {
        if (res?.error) clearSession();
      });
    } else if (session.role === 'player' && session.playerToken) {
      socket.emit(
        'auth:join_player',
        { code: session.code, name: session.name, playerToken: session.playerToken },
        (res) => {
          if (res?.error) clearSession();
        }
      );
    }
  }
}

bootstrap();
