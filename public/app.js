const API_BASE =
  typeof window.__API_BASE__ === 'string'
    ? window.__API_BASE__
    : window.location.hostname.endsWith('.pages.dev')
      ? 'https://boardgamehn-production.up.railway.app'
      : '';

const apiUrl = (path) => `${API_BASE}${path}`;

const socket = API_BASE ? io(API_BASE) : io();

const STORAGE_KEY = 'boardgamehn_session_v1';

let meta = { modes: {}, catalogs: {}, abilities: {}, roles: {}, presets: [], guides: {} };
let currentState = null;
let showPin = false;
let hideRolesOnGM = false;
let gmFilter = 'all';
let activeGuideMode = 'werewolf_classic';
let adminEditing = false;
let cachedRooms = [];
let roomFilter = 'all';
let openOnlyFilter = false;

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
  const res = await fetch(apiUrl('/api/meta'));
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

// Tự động cân bằng bộ vai trò theo chế độ và số người chơi
function computeBalancedCounts(gameType, playerCount) {
  const catalog = meta.catalogs[gameType] || meta.roles;
  const counts = {};
  Object.keys(catalog).forEach((id) => {
    counts[id] = 0;
  });
  if (playerCount <= 0) return { roleCounts: counts };

  if (gameType === 'werewolf_onenight') {
    const totalCards = playerCount + 3;
    counts.on_werewolf = 2;
    counts.on_seer = 1;
    counts.on_robber = 1;
    counts.on_troublemaker = 1;
    if (totalCards >= 7) counts.on_drunk = 1;
    if (totalCards >= 8) counts.on_insomniac = 1;
    if (totalCards >= 10) counts.on_minion = 1;
    const used = Object.values(counts).reduce((a, b) => a + b, 0);
    counts.on_villager = Math.max(0, totalCards - used);
    return { roleCounts: counts };
  }

  if (gameType === 'werewolf_twofaces') {
    const wolves = Math.max(1, Math.floor(playerCount / 4));
    counts.tf_werewolf = wolves;
    counts.tf_villager = Math.max(0, playerCount - wolves);

    const abilityCounts = {};
    Object.keys(meta.abilities).forEach((id) => {
      abilityCounts[id] = 0;
    });
    if (playerCount >= 2) abilityCounts.ab_seer = 1;
    if (playerCount >= 4) abilityCounts.ab_guard = 1;
    if (playerCount >= 6) abilityCounts.ab_witch = 1;
    if (playerCount >= 8) abilityCounts.ab_hunter = 1;
    const usedAb = Object.values(abilityCounts).reduce((a, b) => a + b, 0);
    abilityCounts.ab_none = Math.max(0, playerCount - usedAb);
    return { roleCounts: counts, abilityCounts };
  }

  if (gameType === 'avalon') {
    const evilCount = playerCount <= 6 ? 2 : playerCount <= 9 ? 3 : 4;
    counts.av_assassin = 1;
    if (evilCount >= 2) counts.av_morgana = 1;
    if (evilCount >= 3) counts.av_mordred = 1;
    if (evilCount >= 4) counts.av_oberon = 1;

    const goodCount = Math.max(0, playerCount - evilCount);
    if (goodCount >= 1) counts.av_merlin = 1;
    if (goodCount >= 3) counts.av_percival = 1;
    const usedGood = (counts.av_merlin || 0) + (counts.av_percival || 0);
    counts.av_loyal = Math.max(0, goodCount - usedGood);
    return { roleCounts: counts };
  }

  if (gameType === 'undercover') {
    const mrWhite = playerCount >= 5 ? 1 : 0;
    const undercover = playerCount >= 7 ? 2 : 1;
    counts.uc_mrwhite = mrWhite;
    counts.uc_undercover = undercover;
    counts.uc_civilian = Math.max(0, playerCount - mrWhite - undercover);
    return { roleCounts: counts };
  }

  // Ma Sói Cổ Điển
  if (playerCount <= 4) {
    counts.werewolf = 1;
    if (playerCount >= 3) counts.seer = 1;
    counts.villager = Math.max(0, playerCount - counts.werewolf - counts.seer);
    return { roleCounts: counts };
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
    counts.cupid = 0;
    counts.hunter = 0;
    counts.witch = 0;
  }
  const finalAssigned = Object.values(counts).reduce((a, b) => a + b, 0);
  counts.villager = Math.max(0, playerCount - finalAssigned);
  return { roleCounts: counts };
}

// Chọn game/chế độ ở Sảnh chính đồng bộ với form tạo phòng Quản trò
function setSelectedMode(mode) {
  $('gm-game-type').value = mode;
  document.querySelectorAll('#game-shelf .game-tile').forEach((tile) => {
    const active = tile.dataset.mode === mode;
    tile.classList.toggle('active-game', active);
    tile.setAttribute('aria-pressed', String(active));
  });
}

document.querySelectorAll('#game-shelf .game-tile').forEach((tile) => {
  tile.addEventListener('click', () => setSelectedMode(tile.dataset.mode));
});

$('gm-game-type').addEventListener('change', (e) => {
  setSelectedMode(e.target.value);
});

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
  const gameType = $('gm-game-type').value;
  if (!gmName) return;

  try {
    const resp = await fetch(apiUrl('/api/rooms'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gmName, gmPin, gameType }),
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
  if (!code) return;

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
  delete document.body.dataset.phase;
  $('mobile-bottom-bar').classList.add('hidden');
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
  const balanced = computeBalancedCounts(currentState.gameType, count);
  socket.emit('gm:update_settings', balanced, (res) => {
    if (res?.error) showToast(res.error, 'error');
    else showToast(`Đã tự động cân bằng cho ${count} người chơi.`, 'success');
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
function syncAvalonIntelVisibility() {
  const intelBox = $('player-avalon-intel');
  if (!intelBox) return;
  const revealed = $('secret-role-card').classList.contains('revealed');
  const hasIntel = Boolean(currentState?.avalonIntel && currentState?.status === 'playing');
  intelBox.classList.toggle('hidden', !(revealed && hasIntel));
}

$('secret-role-card').addEventListener('click', () => {
  const card = $('secret-role-card');
  const revealed = card.classList.toggle('revealed');
  card.setAttribute('aria-pressed', String(revealed));
  syncAvalonIntelVisibility();
});

$('secret-ability-card').addEventListener('click', () => {
  const card = $('secret-ability-card');
  const revealed = card.classList.toggle('revealed');
  card.setAttribute('aria-pressed', String(revealed));
});

// Nhận state phòng từ server
socket.on('room:state', (state) => {
  const prevStatus = currentState?.status;
  currentState = state;

  if (state.status === 'playing') {
    document.body.dataset.phase = state.phase || 'night';
  } else {
    delete document.body.dataset.phase;
  }
  updateTimerDisplays();

  if (state.viewerRole === 'gm') {
    showScreen('screen-gm');
    renderGMView(state);
  } else {
    showScreen('screen-player');
    if (prevStatus !== 'playing' && state.status === 'playing') {
      $('secret-role-card').classList.remove('revealed');
      $('secret-role-card').setAttribute('aria-pressed', 'false');
      $('secret-ability-card').classList.remove('revealed');
      $('secret-ability-card').setAttribute('aria-pressed', 'false');
    }
    renderPlayerView(state);
  }
});

socket.on('room:kicked', ({ reason }) => {
  showToast(reason || 'Bạn đã bị mời khỏi phòng.', 'error');
  leaveRoom();
});

function getModeInfo(gameType) {
  return meta.modes[gameType] || { name: 'Ma Sói', shortName: 'Ma Sói', icon: '🐺' };
}

function renderCounterList(container, catalog, counts, onUpdate) {
  container.innerHTML = '';
  Object.values(catalog).forEach((item) => {
    const count = counts?.[item.id] || 0;
    const isEvil = item.faction === 'werewolf' || item.faction === 'evil';
    const row = document.createElement('div');
    row.className = 'role-config-item';
    row.innerHTML = `
      <div class="role-config-info">
        <span class="role-config-icon">${item.icon}</span>
        <div>
          <span class="role-config-name">${item.name}</span>
          <span class="role-config-faction ${isEvil ? 'wolf' : ''}">${item.factionLabel}</span>
        </div>
      </div>
      <div class="stepper">
        <button type="button" data-action="dec" data-id="${item.id}" aria-label="Giảm ${item.name}">-</button>
        <span>${count}</span>
        <button type="button" data-action="inc" data-id="${item.id}" aria-label="Tăng ${item.name}">+</button>
      </div>
    `;
    container.appendChild(row);
  });

  container.querySelectorAll('button[data-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const delta = btn.dataset.action === 'inc' ? 1 : -1;
      const next = { ...counts };
      next[id] = Math.max(0, (next[id] || 0) + delta);
      onUpdate(next);
    });
  });
}

function renderQuestNodes(container, quests, interactive) {
  container.innerHTML = '';
  (quests || [null, null, null, null, null]).forEach((q, idx) => {
    const btn = document.createElement(interactive ? 'button' : 'div');
    if (interactive) btn.type = 'button';
    btn.className = `quest-node ${q || ''} ${interactive ? '' : 'readonly'}`;
    const label = q === 'success' ? 'Thành công' : q === 'fail' ? 'Thất bại' : 'Chưa làm';
    const icon = q === 'success' ? '✓' : q === 'fail' ? '✕' : '•';
    btn.innerHTML = `<span>NV ${idx + 1}</span><strong>${icon} ${label}</strong>`;
    if (interactive) {
      btn.addEventListener('click', () => {
        const nextResult = q === null ? 'success' : q === 'success' ? 'fail' : null;
        socket.emit('gm:set_quest', { index: idx, result: nextResult }, (res) => {
          if (res?.error) showToast(res.error, 'error');
        });
      });
    }
    container.appendChild(btn);
  });
}

function renderGMView(state) {
  const mode = getModeInfo(state.gameType);
  $('gm-mode-badge').textContent = `${mode.icon} ${mode.shortName}`;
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
  const isClassic = state.gameType === 'werewolf_classic';
  const isTwoFaces = state.gameType === 'werewolf_twofaces';
  const isOneNight = state.gameType === 'werewolf_onenight';
  const isUndercover = state.gameType === 'undercover';

  $('presets-row').classList.toggle('hidden', !isClassic);
  $('ability-config-section').classList.toggle('hidden', !isTwoFaces);
  $('gm-total-abilities-wrap').classList.toggle('hidden', !isTwoFaces);
  $('undercover-words-section').classList.toggle('hidden', !isUndercover);

  if (isUndercover) {
    $('uc-word-civilian').value = state.customWords?.civilian || '';
    $('uc-word-undercover').value = state.customWords?.undercover || '';
  }

  const catalog = meta.catalogs[state.gameType] || meta.roles;
  renderCounterList($('role-config-list'), catalog, state.roleCounts, (nextRoles) => {
    socket.emit('gm:update_settings', { roleCounts: nextRoles }, (res) => {
      if (res?.error) showToast(res.error, 'error');
    });
  });

  if (isTwoFaces) {
    renderCounterList($('ability-config-list'), meta.abilities, state.abilityCounts, (nextAb) => {
      socket.emit('gm:update_settings', { abilityCounts: nextAb }, (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
  }

  const playerCount = state.players.length;
  const readyCount = state.players.filter((p) => p.ready).length;
  const expectedRoles = isOneNight ? playerCount + 3 : playerCount;

  $('gm-total-roles-label').textContent = isOneNight
    ? `Lá bài đã chọn (cần ${expectedRoles}):`
    : 'Vai trò đã chọn:';

  const rolesEl = $('gm-total-roles');
  rolesEl.textContent = state.totalRoles;
  rolesEl.className = state.totalRoles === expectedRoles && playerCount > 0 ? 'match' : 'mismatch';

  if (isTwoFaces) {
    const abEl = $('gm-total-abilities');
    abEl.textContent = state.totalAbilities;
    abEl.className = state.totalAbilities === playerCount && playerCount > 0 ? 'match' : 'mismatch';
  }

  $('gm-total-players').textContent = playerCount;
  $('gm-ready-count').textContent = `${readyCount}/${playerCount}`;
  $('gm-lobby-player-count').textContent = playerCount;

  // Gợi ý trực tiếp tại nút Bắt đầu
  const hintEl = $('gm-start-hint');
  const startBtn = $('btn-start-game');
  let hintText = '';
  let canStart = false;
  if (playerCount === 0) {
    hintText = 'Hãy mời ít nhất 1 người chơi vào phòng.';
  } else if (state.totalRoles !== expectedRoles) {
    const diff = expectedRoles - state.totalRoles;
    hintText =
      diff > 0
        ? `Cần thêm ${diff} lá bài nữa (hoặc bấm "Cân bằng theo số người").`
        : `Đang dư ${Math.abs(diff)} lá bài so với yêu cầu (${expectedRoles}).`;
  } else if (isTwoFaces && state.totalAbilities !== playerCount) {
    const diffAb = playerCount - state.totalAbilities;
    hintText =
      diffAb > 0
        ? `Cần thêm ${diffAb} lá Chức năng nữa.`
        : `Đang dư ${Math.abs(diffAb)} lá Chức năng.`;
  } else if (readyCount < playerCount) {
    hintText = `Còn ${playerCount - readyCount} người chơi chưa bấm Sẵn sàng.`;
  } else {
    hintText = 'Tất cả đã sẵn sàng! Bấm để phân vai tự động.';
    canStart = true;
  }
  hintEl.textContent = hintText;
  hintEl.className = `start-hint ${canStart ? 'ready' : ''}`;
  startBtn.disabled = !canStart;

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
  const isAvalon = state.gameType === 'avalon';
  const isOneNight = state.gameType === 'werewolf_onenight';
  const isTwoFaces = state.gameType === 'werewolf_twofaces';
  const isUndercover = state.gameType === 'undercover';
  const isNight = state.phase === 'night';

  const badge = $('gm-phase-badge');
  if (isAvalon || isUndercover) {
    badge.className = 'phase-badge day';
    badge.textContent = isAvalon ? '⚔️ Ván Avalon' : '🕵️ Ván Undercover';
    $('btn-next-phase').classList.add('hidden');
  } else {
    $('btn-next-phase').classList.remove('hidden');
    badge.className = `phase-badge ${state.phase}`;
    badge.textContent = isNight ? `🌙 Đêm ${state.dayCount}` : `☀️ Ngày ${state.dayCount}`;
    $('btn-next-phase').textContent = isNight
      ? `Chuyển sang Ngày ${state.dayCount}`
      : `Chuyển sang Đêm ${state.dayCount + 1}`;
  }

  const evilCount = state.players.filter(
    (p) => p.alive && (p.role?.faction === 'werewolf' || p.role?.faction === 'evil')
  ).length;
  const goodCount = state.players.filter(
    (p) => p.alive && (p.role?.faction === 'village' || p.role?.faction === 'good')
  ).length;

  $('gm-faction-stats').innerHTML = isAvalon
    ? `<span>⚔️ Phe Thiện: <strong>${goodCount}</strong></span><span>🗡️ Phe Ác: <strong>${evilCount}</strong></span>`
    : isUndercover
      ? `<span>🗣️ Dân còn sống: <strong>${goodCount}</strong></span><span>🕵️ Gián Điệp: <strong>${evilCount}</strong></span>`
      : `<span>🐺 Sói còn sống: <strong>${evilCount}</strong></span><span>🌾 Dân còn sống: <strong>${goodCount}</strong></span>`;

  $('gm-undercover-box').classList.toggle('hidden', !isUndercover);
  if (isUndercover && state.undercoverPair) {
    $('gm-undercover-words').innerHTML = hideRolesOnGM
      ? '<span>Từ khóa đã ẩn</span>'
      : `<span>🗣️ Dân: <strong>${escapeHtml(state.undercoverPair.civilian)}</strong></span><span>🕵️ Gián Điệp: <strong>${escapeHtml(state.undercoverPair.undercover)}</strong></span>`;
  }

  // 3 lá giữa bàn cho Ma Sói 1 Đêm
  $('gm-center-cards-box').classList.toggle('hidden', !isOneNight);
  if (isOneNight) {
    const centerList = $('gm-center-cards-list');
    centerList.innerHTML = '';
    (state.centerCards || []).forEach((c, idx) => {
      if (!c) return;
      const chip = document.createElement('div');
      chip.className = 'center-card-chip';
      chip.textContent = hideRolesOnGM ? `Lá ${idx + 1}: ••••••` : `Lá ${idx + 1}: ${c.icon} ${c.name}`;
      centerList.appendChild(chip);
    });
  }

  // 5 nhiệm vụ cho Avalon
  $('gm-avalon-quests-box').classList.toggle('hidden', !isAvalon);
  if (isAvalon) {
    const ok = state.quests.filter((q) => q === 'success').length;
    const fail = state.quests.filter((q) => q === 'fail').length;
    $('gm-avalon-score').innerHTML = `<span>Thiện: <strong>${ok}/3</strong></span><span>Ác: <strong>${fail}/3</strong></span>`;
    renderQuestNodes($('gm-avalon-quests'), state.quests, true);
  }

  $('filter-evil-btn').textContent = isAvalon ? 'Phe Ác' : isUndercover ? 'Gián Điệp' : 'Phe Sói';
  $('filter-good-btn').textContent = isAvalon ? 'Phe Thiện' : isUndercover ? 'Phe Dân' : 'Phe Dân';
  $('gm-th-ability').classList.toggle('hidden', !(isTwoFaces || isUndercover));

  renderGMPlayingTable(state);
}

function renderGMPlayingTable(state) {
  const tbody = $('gm-playing-table-body');
  tbody.innerHTML = '';
  const isTwoFaces = state.gameType === 'werewolf_twofaces';
  const isUndercover = state.gameType === 'undercover';

  const filtered = state.players.filter((p) => {
    const f = p.role?.faction;
    if (gmFilter === 'evil') return f === 'werewolf' || f === 'evil';
    if (gmFilter === 'good') return f === 'village' || f === 'good';
    if (gmFilter === 'dead') return !p.alive;
    return true;
  });

  filtered.forEach((p) => {
    const tr = document.createElement('tr');
    if (!p.alive) tr.className = 'is-dead';
    const roleText = hideRolesOnGM
      ? '••••••'
      : `${p.role?.icon || ''} ${p.role?.name || 'Chưa chia'}`;
    const extraColText = hideRolesOnGM
      ? '••••••'
      : isTwoFaces
        ? `${p.ability?.icon || ''} ${p.ability?.name || '--'}`
        : isUndercover
          ? p.secretWord
            ? `🔑 ${escapeHtml(p.secretWord)}`
            : '❔ Không có từ'
          : '';
    const factionText = hideRolesOnGM ? '•••' : p.role?.factionLabel || '--';
    const isEvil = p.role?.faction === 'werewolf' || p.role?.faction === 'evil';
    const factionClass = !hideRolesOnGM && isEvil ? 'faction-wolf' : 'faction-village';

    tr.innerHTML = `
      <td>
        <span class="dot ${p.connected ? 'online' : 'offline'}" style="display:inline-block;margin-right:8px;"></span>
        <strong>${escapeHtml(p.name)}</strong>
      </td>
      <td><span class="role-cell">${roleText}</span></td>
      ${isTwoFaces || isUndercover ? `<td><span class="role-cell">${extraColText}</span></td>` : ''}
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
  const mode = getModeInfo(state.gameType);

  $('player-mode-badge').textContent = `${mode.icon} ${mode.shortName}`;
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

  // Đồng bộ thanh thao tác đáy màn hình Mobile (ở phòng chờ)
  const mobileBar = $('mobile-bottom-bar');
  const mobileBtn = $('mobile-bottom-btn');
  mobileBar.classList.remove('hidden');
  mobileBtn.textContent = readyBtn.textContent;
  mobileBtn.className = readyBtn.className;

  $('player-total-roles').textContent = state.totalRoles;
  const catalog = meta.catalogs[state.gameType] || meta.roles;
  const chips = $('player-deck-chips');
  chips.innerHTML = '';

  Object.entries(state.roleCounts).forEach(([roleId, count]) => {
    if (!count || !catalog[roleId]) return;
    const r = catalog[roleId];
    const chip = document.createElement('span');
    chip.className = 'deck-chip';
    chip.textContent = `${r.icon} ${r.name} ×${count}`;
    chips.appendChild(chip);
  });

  if (state.gameType === 'werewolf_twofaces' && state.abilityCounts) {
    Object.entries(state.abilityCounts).forEach(([abId, count]) => {
      if (!count || !meta.abilities[abId]) return;
      const ab = meta.abilities[abId];
      const chip = document.createElement('span');
      chip.className = 'deck-chip';
      chip.textContent = `${ab.icon} ${ab.name} ×${count}`;
      chips.appendChild(chip);
    });
  }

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
  const isAvalon = state.gameType === 'avalon';
  const isTwoFaces = state.gameType === 'werewolf_twofaces';
  const isUndercover = state.gameType === 'undercover';
  const isNight = state.phase === 'night';

  const phaseBadge = $('player-phase-badge');
  if (isAvalon || isUndercover) {
    phaseBadge.className = 'phase-badge day';
    phaseBadge.textContent = isAvalon ? '⚔️ Ván Avalon' : '🕵️ Ván Undercover';
  } else {
    phaseBadge.className = `phase-badge ${state.phase}`;
    phaseBadge.textContent = isNight ? `🌙 Đêm ${state.dayCount}` : `☀️ Ngày ${state.dayCount}`;
  }

  const aliveBadge = $('player-alive-badge');
  const isAlive = self ? self.alive : true;
  aliveBadge.className = `status-pill ${isAlive ? 'alive' : 'dead'}`;
  aliveBadge.textContent = isAlive ? 'Còn sống' : 'Đã bị loại';

  const role = state.selfRole;
  const front = $('role-card-front');
  if (isUndercover) {
    front.className = `role-card-face role-card-front ${state.isMrWhite ? 'wolf' : 'village'}`;
    $('card-faction').textContent = state.isMrWhite ? 'Kẻ Trắng Tay' : 'Từ khóa bí mật';
    $('card-icon').textContent = state.isMrWhite ? '❔' : '🔑';
    $('card-name').textContent = state.isMrWhite ? 'Mr. White' : state.selfWord || '--';
    $('card-summary').textContent = state.isMrWhite
      ? 'Bạn không có từ khóa! Hãy lắng nghe mọi người mô tả và ứng biến.'
      : 'Mô tả từ khóa này khéo léo bằng 1 câu ngắn để tìm ra Gián Điệp.';
  } else if (role) {
    const isEvil = role.faction === 'werewolf' || role.faction === 'evil';
    front.className = `role-card-face role-card-front ${isEvil ? 'wolf' : 'village'}`;
    $('card-faction').textContent = role.factionLabel;
    $('card-icon').textContent = role.icon;
    $('card-name').textContent = role.name;
    $('card-summary').textContent = role.summary;
  }

  // Thẻ thứ 2 (Chức năng) cho Ma Sói 2 Mặt
  $('secret-ability-card').classList.toggle('hidden', !isTwoFaces);
  if (isTwoFaces && state.selfAbility) {
    $('ability-faction').textContent = state.selfAbility.factionLabel;
    $('ability-icon').textContent = state.selfAbility.icon;
    $('ability-name').textContent = state.selfAbility.name;
    $('ability-summary').textContent = state.selfAbility.summary;
  }

  // Thông tin Avalon (chỉ hiện khi thẻ bài đang lật) + 5 Nhiệm vụ
  if (state.avalonIntel) {
    $('avalon-intel-title').textContent = state.avalonIntel.title;
    $('avalon-intel-hint').textContent = state.avalonIntel.hint;
  }
  syncAvalonIntelVisibility();

  $('player-avalon-quests-wrap').classList.toggle('hidden', !isAvalon);
  if (isAvalon) {
    renderQuestNodes($('player-avalon-quests'), state.quests, false);
  }

  $('player-playing-count').textContent = state.players.length;

  // Đồng bộ thanh thao tác đáy màn hình Mobile (ở màn hình đang chơi)
  const mobileBar = $('mobile-bottom-bar');
  const mobileBtn = $('mobile-bottom-btn');
  mobileBar.classList.remove('hidden');
  mobileBtn.textContent = 'Nhấn giữ để hé xem bài';
  mobileBtn.className = 'btn btn-secondary btn-xl';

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

  const filtered = (rooms || []).filter((r) => {
    if (roomFilter === 'werewolf' && !String(r.gameType).startsWith('werewolf')) return false;
    if (roomFilter === 'avalon' && r.gameType !== 'avalon') return false;
    if (roomFilter === 'undercover' && r.gameType !== 'undercover') return false;
    if (openOnlyFilter && (r.status !== 'lobby' || r.hasPass)) return false;
    return true;
  });

  countEl.textContent = filtered.length;
  list.innerHTML = '';

  if (filtered.length === 0) {
    list.innerHTML =
      '<p class="public-room-empty">Không có phòng nào khớp bộ lọc. Hãy thử chọn "Tất cả" hoặc tạo phòng mới.</p>';
    return;
  }

  filtered.forEach((r) => {
    const card = document.createElement('article');
    card.className = 'room-card-item';
    const isLobby = r.status === 'lobby';
    card.innerHTML = `
      <div class="room-card-top">
        <span class="room-card-code">${escapeHtml(r.code)} <small style="font-weight:500;color:var(--muted);">• ${escapeHtml(r.modeName || 'Ma Sói')}</small></span>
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
    const res = await fetch(apiUrl('/api/rooms'));
    const data = await res.json();
    if (Array.isArray(data.rooms)) {
      cachedRooms = data.rooms;
      renderPublicRooms(cachedRooms);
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
    cachedRooms = rooms;
    renderPublicRooms(cachedRooms);
  }
});

// Bộ lọc danh sách phòng công khai
$('public-room-filters').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-room-filter]');
  if (!btn) return;
  document.querySelectorAll('[data-room-filter]').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  roomFilter = btn.dataset.roomFilter;
  renderPublicRooms(cachedRooms);
});

$('filter-open-only').addEventListener('change', (e) => {
  openOnlyFilter = e.target.checked;
  renderPublicRooms(cachedRooms);
});

// Mobile Entry Tabs
document.querySelectorAll('[data-entry-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-entry-tab]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.entryTab;
    document.querySelectorAll('[data-entry-panel]').forEach((panel) => {
      panel.classList.toggle('mobile-entry-hidden', panel.dataset.entryPanel !== tab);
    });
  });
});

// Đồng hồ đếm ngược thảo luận
function updateTimerDisplays() {
  const gmEl = $('gm-timer-display');
  const plEl = $('player-timer-display');
  const endAt = currentState?.timerEndAt;
  if (!endAt || currentState?.status !== 'playing') {
    gmEl.classList.add('hidden');
    plEl.classList.add('hidden');
    return;
  }
  const remain = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
  const mm = String(Math.floor(remain / 60)).padStart(2, '0');
  const ss = String(remain % 60).padStart(2, '0');
  const text = remain === 0 ? '⏰ Hết giờ' : `⏱ ${mm}:${ss}`;
  [gmEl, plEl].forEach((el) => {
    el.classList.remove('hidden');
    el.classList.toggle('expired', remain === 0);
    el.textContent = text;
  });
}
setInterval(updateTimerDisplays, 500);

document.querySelectorAll('[data-timer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    socket.emit('gm:set_timer', { seconds: Number(btn.dataset.timer) }, (res) => {
      if (res?.error) showToast(res.error, 'error');
    });
  });
});

// Hold-to-Peek (Nhấn giữ để hé xem bài, thả tay tự úp)
function setCardsPeek(reveal) {
  const roleCard = $('secret-role-card');
  const abCard = $('secret-ability-card');
  roleCard.classList.toggle('revealed', reveal);
  roleCard.setAttribute('aria-pressed', String(reveal));
  if (!abCard.classList.contains('hidden')) {
    abCard.classList.toggle('revealed', reveal);
    abCard.setAttribute('aria-pressed', String(reveal));
  }
  syncAvalonIntelVisibility();
}

function bindHoldPeek(el) {
  el.addEventListener('pointerdown', (e) => {
    if (currentState?.status !== 'playing') return;
    e.preventDefault();
    setCardsPeek(true);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => {
    el.addEventListener(ev, () => {
      if (currentState?.status !== 'playing') return;
      setCardsPeek(false);
    });
  });
}

bindHoldPeek($('btn-hold-peek'));

// Thanh thao tác đáy màn hình Mobile
const mobileBottomBtn = $('mobile-bottom-btn');
mobileBottomBtn.addEventListener('click', () => {
  if (currentState?.status === 'lobby') {
    socket.emit('player:toggle_ready', null, (res) => {
      if (res?.error) showToast(res.error, 'error');
    });
  }
});
bindHoldPeek(mobileBottomBtn);

// QR Modal
$('btn-gm-qr').addEventListener('click', () => {
  if (!currentState) return;
  const inviteUrl = `${window.location.origin}/?room=${currentState.code}`;
  $('qr-image').src = apiUrl(`/api/qr?text=${encodeURIComponent(inviteUrl)}`);
  $('qr-room-code').textContent = currentState.code;
  $('qr-modal').classList.remove('hidden');
});

$('btn-close-qr').addEventListener('click', () => $('qr-modal').classList.add('hidden'));
$('qr-modal').addEventListener('click', (e) => {
  if (e.target === $('qr-modal')) $('qr-modal').classList.add('hidden');
});
$('btn-qr-copy').addEventListener('click', () => $('gm-copy-invite').click());

socket.on('guides:updated', (guides) => {
  if (guides) {
    meta.guides = guides;
    if (!$('guide-modal').classList.contains('hidden')) {
      renderGuideModal();
    }
  }
});

// Cập nhật cặp từ khóa Undercover tùy chỉnh
function syncUndercoverWords() {
  if (!currentState || currentState.gameType !== 'undercover') return;
  socket.emit('gm:update_settings', {
    customWords: {
      civilian: $('uc-word-civilian').value.trim(),
      undercover: $('uc-word-undercover').value.trim(),
    },
  });
}
$('uc-word-civilian').addEventListener('change', syncUndercoverWords);
$('uc-word-undercover').addEventListener('change', syncUndercoverWords);

// Modal Bối cảnh, Cốt truyện, Cách chơi, Luật chơi & Chỉnh sửa Admin
function openGuideModal(modeId, startAdmin = false) {
  activeGuideMode = modeId || currentState?.gameType || $('gm-game-type').value || 'werewolf_classic';
  adminEditing = startAdmin;
  $('guide-modal').classList.remove('hidden');
  renderGuideModal();
}

function closeGuideModal() {
  $('guide-modal').classList.add('hidden');
  adminEditing = false;
}

function renderGuideModal() {
  const tabs = $('guide-tabs');
  tabs.innerHTML = '';
  Object.values(meta.modes).forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `guide-tab-btn ${m.id === activeGuideMode ? 'active' : ''}`;
    btn.textContent = `${m.icon} ${m.shortName}`;
    btn.addEventListener('click', () => {
      activeGuideMode = m.id;
      renderGuideModal();
    });
    tabs.appendChild(btn);
  });

  const guide = meta.guides?.[activeGuideMode] || {};
  $('guide-view-body').classList.toggle('hidden', adminEditing);
  $('guide-edit-form').classList.toggle('hidden', !adminEditing);

  if (!adminEditing) {
    $('guide-modal-title').textContent = guide.title || 'Bối cảnh, Cốt truyện & Luật chơi';
    $('guide-setting-text').textContent = guide.setting || '';
    $('guide-story-text').textContent = guide.story || '';
    $('guide-howto-text').textContent = guide.howToPlay || '';
    $('guide-rules-text').textContent = guide.rules || '';
  } else {
    $('guide-modal-title').textContent = `Chỉnh sửa (Admin): ${guide.title || activeGuideMode}`;
    $('edit-guide-title').value = guide.title || '';
    $('edit-guide-setting').value = guide.setting || '';
    $('edit-guide-story').value = guide.story || '';
    $('edit-guide-howto').value = guide.howToPlay || '';
    $('edit-guide-rules').value = guide.rules || '';
  }
}

$('btn-open-guide-home').addEventListener('click', () => openGuideModal($('gm-game-type').value, false));
$('btn-open-admin-home').addEventListener('click', () => openGuideModal($('gm-game-type').value, true));
$('gm-guide-btn').addEventListener('click', () => openGuideModal(currentState?.gameType, false));
$('player-guide-btn').addEventListener('click', () => openGuideModal(currentState?.gameType, false));
$('btn-close-guide').addEventListener('click', closeGuideModal);
$('guide-modal').addEventListener('click', (e) => {
  if (e.target === $('guide-modal')) closeGuideModal();
});

$('btn-enter-admin-edit').addEventListener('click', () => {
  adminEditing = true;
  renderGuideModal();
});

$('btn-cancel-admin-edit').addEventListener('click', () => {
  adminEditing = false;
  renderGuideModal();
});

$('guide-edit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = $('admin-password-input').value;
  try {
    const resp = await fetch(apiUrl(`/api/guides/${activeGuideMode}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password,
        title: $('edit-guide-title').value,
        setting: $('edit-guide-setting').value,
        story: $('edit-guide-story').value,
        howToPlay: $('edit-guide-howto').value,
        rules: $('edit-guide-rules').value,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      showToast(data.error || 'Không thể lưu thay đổi.', 'error');
      return;
    }
    meta.guides = data.guides;
    adminEditing = false;
    renderGuideModal();
    showToast('Đã lưu nội dung hướng dẫn với quyền Admin!', 'success');
  } catch {
    showToast('Lỗi kết nối khi lưu hướng dẫn.', 'error');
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
