// Định nghĩa các chế độ chơi và vai trò cho BoardgameHN

const GAME_MODES = {
  werewolf_classic: {
    id: 'werewolf_classic',
    name: 'Ma Sói Cổ Điển',
    shortName: 'Ma Sói Cổ Điển',
    icon: '🐺',
    subtitle: '6–30 người • Đêm & Ngày nhiều lượt',
  },
  werewolf_onenight: {
    id: 'werewolf_onenight',
    name: 'Ma Sói 1 Đêm',
    shortName: '1 Đêm',
    icon: '🌒',
    subtitle: '3–10 người • 1 đêm duy nhất • +3 lá giữa bàn',
  },
  werewolf_twofaces: {
    id: 'werewolf_twofaces',
    name: 'Ma Sói 2 Mặt',
    shortName: '2 Mặt',
    icon: '🎭',
    subtitle: 'Mỗi người 2 lá: 1 Vai trò + 1 Chức năng',
  },
  avalon: {
    id: 'avalon',
    name: 'Avalon',
    shortName: 'Avalon',
    icon: '⚔️',
    subtitle: '5–10 người • Phe Thiện vs Phe Ác • 5 Nhiệm vụ',
  },
  undercover: {
    id: 'undercover',
    name: 'Undercover (Gián Điệp)',
    shortName: 'Undercover',
    icon: '🕵️',
    subtitle: '4–12 người • Từ khóa bí mật • Dân vs Gián Điệp',
  },
};

// 1. Vai trò Ma Sói Cổ Điển
const ROLES = {
  werewolf: {
    id: 'werewolf',
    name: 'Ma Sói',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🐺',
    summary: 'Mỗi đêm thức dậy cùng đồng bọn để chọn 1 nạn nhân.',
  },
  alpha_wolf: {
    id: 'alpha_wolf',
    name: 'Sói Trùm',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🩸',
    summary: 'Thủ lĩnh bầy sói. Có thể hóa sói nạn nhân hoặc dẫn dắt cuộc săn (theo luật quản trò).',
  },
  villager: {
    id: 'villager',
    name: 'Dân Làng',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🌾',
    summary: 'Không có năng lực đặc biệt ban đêm. Ban ngày thảo luận và bỏ phiếu tìm Ma Sói.',
  },
  seer: {
    id: 'seer',
    name: 'Tiên Tri',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🔮',
    summary: 'Mỗi đêm được soi 1 người chơi để biết họ thuộc phe Sói hay phe Dân.',
  },
  guard: {
    id: 'guard',
    name: 'Bảo Vệ',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🛡️',
    summary: 'Mỗi đêm chọn 1 người để bảo vệ khỏi nanh vuốt Ma Sói (không bảo vệ trùng 2 đêm liên tiếp).',
  },
  witch: {
    id: 'witch',
    name: 'Phù Thủy',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🧪',
    summary: 'Sở hữu 1 bình thuốc cứu và 1 bình thuốc độc, mỗi loại chỉ dùng 1 lần trong cả ván.',
  },
  hunter: {
    id: 'hunter',
    name: 'Thợ Săn',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🏹',
    summary: 'Khi bị giết hoặc bị treo cổ, có quyền kéo theo 1 người chơi khác chết cùng.',
  },
  cupid: {
    id: 'cupid',
    name: 'Cupid',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '💘',
    summary: 'Đêm đầu tiên ghép đôi 2 người chơi thành Tình Nhân. Nếu 1 người chết, người kia chết theo.',
  },
  elder: {
    id: 'elder',
    name: 'Già Làng',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '📜',
    summary: 'Cần 2 lần bị Sói cắn mới chết. Nếu bị Dân làng treo cổ, cả làng mất năng lực.',
  },
};

// 2. Vai trò Ma Sói 1 Đêm (One Night)
const ONENIGHT_ROLES = {
  on_werewolf: {
    id: 'on_werewolf',
    name: 'Ma Sói',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🐺',
    summary: 'Thức dậy cùng Sói khác. Nếu chỉ có 1 Sói, được xem 1 lá bài ở giữa bàn.',
  },
  on_minion: {
    id: 'on_minion',
    name: 'Tay Sai',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🦇',
    summary: 'Biết ai là Ma Sói nhưng Sói không biết bạn. Thắng cùng phe Sói.',
  },
  on_seer: {
    id: 'on_seer',
    name: 'Tiên Tri',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🔮',
    summary: 'Được xem bài của 1 người chơi khác hoặc 2 lá bài ở giữa bàn.',
  },
  on_robber: {
    id: 'on_robber',
    name: 'Đạo Tặc',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🧤',
    summary: 'Đổi bài của mình với 1 người chơi khác và xem lá bài mới nhận.',
  },
  on_troublemaker: {
    id: 'on_troublemaker',
    name: 'Kẻ Gây Rối',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🃏',
    summary: 'Hoán đổi bài của 2 người chơi khác (không được xem bài của họ).',
  },
  on_drunk: {
    id: 'on_drunk',
    name: 'Say Rượu',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🍺',
    summary: 'Đổi bài của mình lấy 1 lá ngẫu nhiên ở giữa bàn mà không được xem.',
  },
  on_insomniac: {
    id: 'on_insomniac',
    name: 'Mất Ngủ',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '👁️',
    summary: 'Cuối đêm được xem lại lá bài trước mặt mình để biết có bị đổi không.',
  },
  on_tanner: {
    id: 'on_tanner',
    name: 'Kẻ Chán Đời',
    faction: 'neutral',
    factionLabel: 'Phe Trung Lập',
    icon: '🪢',
    summary: 'Chỉ thắng nếu bạn bị cả làng bỏ phiếu treo cổ vào ban ngày.',
  },
  on_villager: {
    id: 'on_villager',
    name: 'Dân Làng',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🌾',
    summary: 'Ngủ suốt đêm. Ban ngày suy luận xem ai đã đổi bài và tìm Ma Sói.',
  },
};

// 3. Ma Sói 2 Mặt: Bộ Vai trò (Phe) + Bộ Chức năng (Năng lực)
const TWOFACES_ROLES = {
  tf_werewolf: {
    id: 'tf_werewolf',
    name: 'Ma Sói',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🐺',
    summary: 'Thuộc phe Ma Sói. Đêm dậy cắn người cùng bầy sói, kết hợp thêm lá Chức năng.',
  },
  tf_alpha_wolf: {
    id: 'tf_alpha_wolf',
    name: 'Sói Trùm',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🩸',
    summary: 'Thủ lĩnh phe Ma Sói. Kết hợp cùng lá Chức năng để gây nhiễu hoặc phản công.',
  },
  tf_traitor: {
    id: 'tf_traitor',
    name: 'Kẻ Phản Bội',
    faction: 'werewolf',
    factionLabel: 'Phe Ma Sói',
    icon: '🗡️',
    summary: 'Theo phe Ma Sói nhưng khi bị Tiên Tri soi sẽ hiện là Dân Làng.',
  },
  tf_villager: {
    id: 'tf_villager',
    name: 'Dân Làng',
    faction: 'village',
    factionLabel: 'Phe Dân Làng',
    icon: '🌾',
    summary: 'Thuộc phe Dân Làng, thắng khi tiêu diệt hết phe Ma Sói.',
  },
};

const TWOFACES_ABILITIES = {
  ab_none: {
    id: 'ab_none',
    name: 'Không Chức Năng',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '➖',
    summary: 'Không có kỹ năng đặc biệt; chỉ dùng năng lực của lá Vai trò.',
  },
  ab_seer: {
    id: 'ab_seer',
    name: 'Tiên Tri',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '🔮',
    summary: 'Mỗi đêm được soi phe (lá Vai trò) của 1 người chơi.',
  },
  ab_guard: {
    id: 'ab_guard',
    name: 'Bảo Vệ',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '🛡️',
    summary: 'Mỗi đêm bảo vệ 1 người khỏi bị Sói cắn.',
  },
  ab_witch: {
    id: 'ab_witch',
    name: 'Phù Thủy',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '🧪',
    summary: 'Có 1 bình cứu và 1 bình độc dùng trong ván.',
  },
  ab_hunter: {
    id: 'ab_hunter',
    name: 'Thợ Săn',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '🏹',
    summary: 'Khi chết được kéo theo 1 người chơi khác.',
  },
  ab_silencer: {
    id: 'ab_silencer',
    name: 'Câm Lặng',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '🤐',
    summary: 'Mỗi đêm chọn 1 người bị mất quyền phát biểu vào ngày hôm sau.',
  },
  ab_cupid: {
    id: 'ab_cupid',
    name: 'Cupid',
    faction: 'neutral',
    factionLabel: 'Năng lực',
    icon: '💘',
    summary: 'Đêm đầu ghép đôi 2 người thành Tình Nhân sống chết có nhau.',
  },
};

// 4. Nhân vật Avalon
const AVALON_ROLES = {
  av_merlin: {
    id: 'av_merlin',
    name: 'Merlin',
    faction: 'good',
    factionLabel: 'Phe Thiện',
    icon: '🧙',
    summary: 'Biết toàn bộ Phe Ác (trừ Mordred). Phải dẫn dắt khéo léo để không bị Ám Sát cuối game.',
  },
  av_percival: {
    id: 'av_percival',
    name: 'Percival',
    faction: 'good',
    factionLabel: 'Phe Thiện',
    icon: '🛡️',
    summary: 'Nhìn thấy Merlin và Morgana (không biết ai là thật). Có nhiệm vụ bảo vệ Merlin.',
  },
  av_loyal: {
    id: 'av_loyal',
    name: 'Trung Thần',
    faction: 'good',
    factionLabel: 'Phe Thiện',
    icon: '⚜️',
    summary: 'Bề tôi trung thành của vua Arthur. Suy luận qua các lượt đi nhiệm vụ để bảo vệ phe Thiện.',
  },
  av_assassin: {
    id: 'av_assassin',
    name: 'Sát Thủ (Assassin)',
    faction: 'evil',
    factionLabel: 'Phe Ác',
    icon: '🗡️',
    summary: 'Nếu Phe Thiện thắng 3 nhiệm vụ, Sát Thủ được ám sát 1 người; trúng Merlin thì Phe Ác thắng.',
  },
  av_morgana: {
    id: 'av_morgana',
    name: 'Morgana',
    faction: 'evil',
    factionLabel: 'Phe Ác',
    icon: '🕯️',
    summary: 'Giả dạng thành Merlin trước mặt Percival để đánh lừa Phe Thiện.',
  },
  av_mordred: {
    id: 'av_mordred',
    name: 'Mordred',
    faction: 'evil',
    factionLabel: 'Phe Ác',
    icon: '👑',
    summary: 'Thủ lĩnh Phe Ác, ẩn thân hoàn toàn trước tầm nhìn của Merlin.',
  },
  av_oberon: {
    id: 'av_oberon',
    name: 'Oberon',
    faction: 'evil',
    factionLabel: 'Phe Ác',
    icon: '🌫️',
    summary: 'Thuộc Phe Ác nhưng không biết đồng bọn và đồng bọn cũng không biết Oberon.',
  },
  av_minion: {
    id: 'av_minion',
    name: 'Tay Sai Mordred',
    faction: 'evil',
    factionLabel: 'Phe Ác',
    icon: '💀',
    summary: 'Biết đồng bọn Phe Ác (trừ Oberon) và tìm cách phá hoại các nhiệm vụ.',
  },
};

// 5. Vai trò Undercover (Ai Là Gián Điệp)
const UNDERCOVER_ROLES = {
  uc_civilian: {
    id: 'uc_civilian',
    name: 'Dân Thường',
    faction: 'good',
    factionLabel: 'Phe Dân',
    icon: '🗣️',
    summary: 'Nhận từ khóa chính. Mô tả khéo để đồng đội nhận ra và tìm Gián Điệp.',
  },
  uc_undercover: {
    id: 'uc_undercover',
    name: 'Gián Điệp',
    faction: 'evil',
    factionLabel: 'Phe Gián Điệp',
    icon: '🕵️',
    summary: 'Nhận từ khóa gần nghĩa. Hãy hòa nhập và tránh bị phát hiện.',
  },
  uc_mrwhite: {
    id: 'uc_mrwhite',
    name: 'Mr. White',
    faction: 'neutral',
    factionLabel: 'Kẻ Trắng Tay',
    icon: '❔',
    summary: 'Không có từ khóa nào! Nghe người khác mô tả để ứng biến và đoán từ khóa.',
  },
};

const UNDERCOVER_WORDS = [
  ['Cà phê', 'Trà sữa'],
  ['Phở bò', 'Bún bò Huế'],
  ['Con mèo', 'Con hổ'],
  ['Xe máy', 'Xe đạp'],
  ['Mùa hè', 'Mùa xuân'],
  ['Bóng đá', 'Bóng rổ'],
  ['Sân bay', 'Nhà ga'],
  ['Bãi biển', 'Hồ bơi'],
  ['Bánh mì', 'Xôi xéo'],
  ['Kính râm', 'Kính cận'],
  ['Đàn guitar', 'Đàn piano'],
  ['Bệnh viện', 'Phòng khám'],
  ['Rạp chiếu phim', 'Sân khấu kịch'],
  ['Mưa rào', 'Bão tố'],
  ['Kem ốc quế', 'Sữa chua'],
  ['Đồng hồ', 'La bàn'],
  ['Áo khoác', 'Áo mưa'],
  ['Máy tính bảng', 'Laptop'],
  ['Sách giấy', 'Truyện tranh'],
  ['Trà chanh', 'Nước mía'],
  ['Lẩu thái', 'Đồ nướng'],
  ['Con ong', 'Con bướm'],
  ['Mặt trăng', 'Ngôi sao'],
  ['Công viên', 'Thảo cầm viên'],
  ['Thư viện', 'Hiệu sách'],
  ['Gối ôm', 'Chăn bông'],
  ['Bàn phím', 'Chuột máy tính'],
  ['Cầu vồng', 'Hoàng hôn'],
  ['Hành lý', 'Ba lô'],
  ['Pháo hoa', 'Đèn lồng'],
];

function getRoleCatalog(gameType) {
  if (gameType === 'werewolf_onenight') return ONENIGHT_ROLES;
  if (gameType === 'werewolf_twofaces') return TWOFACES_ROLES;
  if (gameType === 'avalon') return AVALON_ROLES;
  if (gameType === 'undercover') return UNDERCOVER_ROLES;
  return ROLES;
}

function getDefaultCounts(gameType) {
  if (gameType === 'werewolf_onenight') {
    return {
      on_werewolf: 2,
      on_minion: 0,
      on_seer: 1,
      on_robber: 1,
      on_troublemaker: 1,
      on_drunk: 1,
      on_insomniac: 0,
      on_tanner: 0,
      on_villager: 2,
    };
  }
  if (gameType === 'werewolf_twofaces') {
    return {
      roleCounts: { tf_werewolf: 2, tf_alpha_wolf: 0, tf_traitor: 0, tf_villager: 6 },
      abilityCounts: { ab_none: 3, ab_seer: 1, ab_guard: 1, ab_witch: 1, ab_hunter: 1, ab_silencer: 1, ab_cupid: 0 },
    };
  }
  if (gameType === 'avalon') {
    return {
      av_merlin: 1,
      av_percival: 1,
      av_loyal: 2,
      av_assassin: 1,
      av_morgana: 1,
      av_mordred: 0,
      av_oberon: 0,
      av_minion: 0,
    };
  }
  if (gameType === 'undercover') {
    return {
      uc_civilian: 4,
      uc_undercover: 1,
      uc_mrwhite: 1,
    };
  }
  return {
    werewolf: 2,
    alpha_wolf: 0,
    seer: 1,
    guard: 1,
    witch: 1,
    hunter: 0,
    cupid: 0,
    elder: 0,
    villager: 3,
  };
}

const PRESETS = [
  {
    id: 'p6',
    label: '6 người (Cơ bản)',
    counts: { werewolf: 2, alpha_wolf: 0, seer: 1, guard: 1, witch: 0, hunter: 0, cupid: 0, elder: 0, villager: 2 },
  },
  {
    id: 'p8',
    label: '8 người (Tiêu chuẩn)',
    counts: { werewolf: 2, alpha_wolf: 0, seer: 1, guard: 1, witch: 1, hunter: 0, cupid: 0, elder: 0, villager: 3 },
  },
  {
    id: 'p10',
    label: '10 người (Mở rộng)',
    counts: { werewolf: 2, alpha_wolf: 1, seer: 1, guard: 1, witch: 1, hunter: 1, cupid: 0, elder: 0, villager: 3 },
  },
  {
    id: 'p12',
    label: '12 người (Đầy đủ)',
    counts: { werewolf: 3, alpha_wolf: 1, seer: 1, guard: 1, witch: 1, hunter: 1, cupid: 1, elder: 0, villager: 3 },
  },
];

module.exports = {
  GAME_MODES,
  ROLES,
  ONENIGHT_ROLES,
  TWOFACES_ROLES,
  TWOFACES_ABILITIES,
  AVALON_ROLES,
  UNDERCOVER_ROLES,
  UNDERCOVER_WORDS,
  PRESETS,
  getRoleCatalog,
  getDefaultCounts,
};
