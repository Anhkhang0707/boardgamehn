const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const GUIDES_FILE = path.join(DATA_DIR, 'gameGuides.json');

const DEFAULT_GUIDES = {
  werewolf_classic: {
    title: 'Ma Sói Cổ Điển (Werewolf)',
    setting: 'Ngôi làng Sương Mù yên bình bỗng bị nguyền rủa bởi bầy Ma Sói ẩn mình trong lớp vỏ bọc dân thường.',
    story: 'Mỗi khi màn đêm buông xuống, những con sói khát máu thức dậy đi săn. Bình minh ló rạng, dân làng bàng hoàng phát hiện người mất tích và phải cùng nhau suy luận, tranh biện để tìm ra kẻ thủ ác trước khi cả ngôi làng bị xóa sổ.',
    howToPlay: 'Quản trò điều phối vòng lặp Đêm → Ngày. Ban đêm mọi người nhắm mắt, Quản trò gọi lần lượt từng chức năng thức dậy hành động bí mật. Ban ngày cả làng mở mắt, nghe thông báo đêm qua, thảo luận và bỏ phiếu treo cổ 1 người nghi là Sói.',
    rules: '• Phe Dân Làng thắng khi toàn bộ Ma Sói bị tiêu diệt.\n• Phe Ma Sói thắng khi số lượng Sói bằng hoặc nhiều hơn số Dân Làng còn sống.\n• Không được để lộ thẻ bài vai trò của mình cho người khác xem.',
  },
  werewolf_onenight: {
    title: 'Ma Sói 1 Đêm (One Night)',
    setting: 'Một đêm trăng tròn duy nhất tại thị trấn cổ, nơi các phép thuật hoán đổi thân phận diễn ra chớp nhoáng.',
    story: 'Không có thời gian cho nhiều đêm dài: chỉ trong một đêm duy nhất, Tiên Tri soi bài, Đạo Tặc tráo thân phận, Kẻ Gây Rối đảo lộn vị trí. Sáng hôm sau, chẳng ai còn chắc mình đang giữ lá bài gì!',
    howToPlay: 'Bộ bài luôn gồm (Số người chơi + 3 lá úp giữa bàn). Ban đêm mỗi chức năng thức dậy đúng 1 lần để xem hoặc tráo bài. Sáng hôm sau mọi người chỉ có vài phút tranh luận rồi bỏ phiếu cùng lúc.',
    rules: '• Phe Dân thắng nếu ít nhất 1 Ma Sói bị treo cổ (hoặc không có Sói nào ở người chơi và không ai bị treo cổ).\n• Phe Sói thắng nếu không có Ma Sói nào bị treo cổ.\n• Kẻ Chán Đời thắng một mình nếu chính bản thân bị treo cổ.',
  },
  werewolf_twofaces: {
    title: 'Ma Sói 2 Mặt (Vai trò + Chức năng)',
    setting: 'Ngôi làng nơi mỗi cư dân đều mang hai lớp mặt nạ: bản chất thật sự và một kỹ năng bí ẩn.',
    story: 'Một Dân Làng bình thường có thể sở hữu bình thuốc của Phù Thủy, nhưng một con Ma Sói khát máu cũng có thể nắm giữ quyền năng Bảo Vệ hoặc Tiên Tri. Ranh giới thiện ác trở nên khó lường hơn bao giờ hết.',
    howToPlay: 'Mỗi người chơi nhận 2 thẻ bài bí mật: 1 lá Vai trò (quyết định phe Dân hay phe Sói) và 1 lá Chức năng (quyết định năng lực ban đêm). Diễn biến Đêm/Ngày giống Ma Sói Cổ Điển.',
    rules: '• Phe thắng thua tính theo lá Vai trò (Phe).\n• Khi bị Tiên Tri soi, kết quả trả về dựa trên lá Vai trò (trừ Kẻ Phản Bội).\n• Người chơi sử dụng kỹ năng theo lá Chức năng mình sở hữu.',
  },
  avalon: {
    title: 'Avalon (Cuộc Chiến Arthur & Mordred)',
    setting: 'Vương quốc Camelot thời vua Arthur đang đứng trước nguy cơ sụp đổ bởi gián điệp của Mordred.',
    story: 'Những hiệp sĩ trung thành của Arthur phải hoàn thành 5 nhiệm vụ cao cả để bảo vệ vương quốc. Tuy nhiên, tay sai của Mordred đã trà trộn vào hàng ngũ để ngầm phá hoại, đồng thời truy lùng danh tính thật của pháp sư Merlin.',
    howToPlay: 'Đầu game, Merlin thấy Phe Ác (trừ Mordred), Percival thấy Merlin & Morgana, Phe Ác thấy nhau (trừ Oberon). Mỗi lượt, Đội trưởng đề cử nhóm đi làm nhiệm vụ; cả bàn bỏ phiếu duyệt đội, sau đó nhóm đi nhiệm vụ bỏ phiếu kín Thành công hoặc Thất bại.',
    rules: '• Phe Thiện thắng khi hoàn thành 3/5 nhiệm vụ Thành công và Merlin không bị ám sát.\n• Phe Ác thắng nếu 3/5 nhiệm vụ Thất bại, hoặc đoán đúng Merlin ở pha Ám Sát cuối ván.\n• Phe Thiện chỉ được bỏ phiếu Thành công khi đi nhiệm vụ.',
  },
  undercover: {
    title: 'Undercover (Ai Là Gián Điệp)',
    setting: 'Một tổ chức mật vụ đang họp kín, nhưng trong phòng có kẻ đang nắm giữ mật mã sai lệch.',
    story: 'Mỗi người nhận được một từ khóa bí mật. Đa số (Dân Thường) có cùng một từ, Gián Điệp có từ gần nghĩa đánh lừa, còn Mr. White không nhận được từ nào và phải ứng biến hoàn toàn bằng trí nhớ và khả năng diễn xuất.',
    howToPlay: 'Lần lượt từng người mô tả từ khóa của mình bằng 1 cụm từ hoặc 1 câu ngắn (không nói thẳng từ khóa). Sau mỗi vòng mô tả, cả nhóm thảo luận và bỏ phiếu loại 1 người đáng ngờ nhất.',
    rules: '• Phe Dân Thường thắng khi loại hết Gián Điệp và Mr. White.\n• Gián Điệp thắng khi trụ lại đến cuối cùng (còn 2 người mà vẫn có Gián Điệp).\n• Mr. White nếu bị loại có 1 cơ hội đoán đúng từ khóa của Phe Dân để lật kèo thắng ngay lập tức.',
  },
};

function loadGuides() {
  try {
    if (fs.existsSync(GUIDES_FILE)) {
      const raw = JSON.parse(fs.readFileSync(GUIDES_FILE, 'utf8'));
      return { ...DEFAULT_GUIDES, ...raw };
    }
  } catch {
    // Fallback về mặc định nếu file bị lỗi
  }
  return { ...DEFAULT_GUIDES };
}

function saveGuide(gameType, patch) {
  if (!DEFAULT_GUIDES[gameType]) {
    return { error: 'Chế độ game không hợp lệ.' };
  }
  const guides = loadGuides();
  guides[gameType] = {
    ...guides[gameType],
    title: String(patch.title || guides[gameType].title).trim().slice(0, 80),
    setting: String(patch.setting || '').trim().slice(0, 1000),
    story: String(patch.story || '').trim().slice(0, 1500),
    howToPlay: String(patch.howToPlay || '').trim().slice(0, 1500),
    rules: String(patch.rules || '').trim().slice(0, 1500),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(GUIDES_FILE, JSON.stringify(guides, null, 2), 'utf8');
  return { ok: true, guide: guides[gameType] };
}

module.exports = { loadGuides, saveGuide, DEFAULT_GUIDES };
