/**
 * Spoken announcement for a scripture reference, e.g. "Lc 2,22-40" →
 * "Bài Tin Mừng theo thánh Lu-ca, chương 2, câu 22 đến 40."
 *
 * Used for readings whose full text is not in the app yet (translation rights), so the reader still says
 * which passage is read instead of leaving silence. Returns null for references that are not scripture
 * (e.g. "Lời nguyện nhập lễ (Sách Lễ)").
 */
const BOOKS: Record<string, string> = {
  St: 'sách Sáng thế', Xh: 'sách Xuất hành', Lv: 'sách Lê-vi', Ds: 'sách Dân số', Đnl: 'sách Đệ nhị luật',
  Gs: 'sách Giô-suê', '1 Sm': 'sách Sa-mu-en quyển thứ nhất', '2 Sm': 'sách Sa-mu-en quyển thứ hai',
  '1 V': 'sách Các Vua quyển thứ nhất', '2 V': 'sách Các Vua quyển thứ hai', Hc: 'sách Huấn ca', Gv: 'sách Giảng viên',
  Cn: 'sách Châm ngôn', Kn: 'sách Khôn ngoan', Is: 'sách ngôn sứ I-sai-a', Gr: 'sách ngôn sứ Giê-rê-mi-a',
  Br: 'sách Ba-rúc', Ed: 'sách ngôn sứ Ê-dê-ki-en', Đn: 'sách ngôn sứ Đa-ni-en', Mk: 'sách ngôn sứ Mi-kha',
  Xp: 'sách ngôn sứ Xô-phô-ni-a', Tv: 'Thánh vịnh',
  Cv: 'sách Công vụ Tông đồ', Rm: 'thư gửi tín hữu Rô-ma', '1 Cr': 'thư thứ nhất gửi tín hữu Cô-rin-tô',
  '2 Cr': 'thư thứ hai gửi tín hữu Cô-rin-tô', Gl: 'thư gửi tín hữu Ga-lát', Ep: 'thư gửi tín hữu Ê-phê-xô',
  Pl: 'thư gửi tín hữu Phi-líp-phê', Cl: 'thư gửi tín hữu Cô-lô-xê', Tt: 'thư gửi ông Ti-tô',
  Hr: 'thư gửi tín hữu Híp-ri', Gc: 'thư của thánh Gia-cô-bê', '1 Ga': 'thư thứ nhất của thánh Gio-an',
  Kh: 'sách Khải huyền',
  Mt: 'thánh Mát-thêu', Mc: 'thánh Mác-cô', Lc: 'thánh Lu-ca', Ga: 'thánh Gio-an',
};
const GOSPELS = new Set(['Mt', 'Mc', 'Lc', 'Ga']);

const verses = (v: string) => v.split('.').map(r => {
  const [a, b] = r.split(/[-–]/);
  return b ? `câu ${a} đến ${b}` : `câu ${a}`;
}).join(', ');

/** "15,1-6; 21,1-3" → "chương 15, câu 1 đến 6; chương 21, câu 1 đến 3" ("104" → "104"). */
const passage = (p: string) => p.split(';').map(s => s.trim()).map(s => {
  const [ch, v] = s.split(',');
  return v ? `chương ${ch}, ${verses(v)}` : ch;
}).join('; ');

export function announceRef(ref: string): string | null {
  const m = ref.trim().match(/^((?:\d\s)?[A-ZĐ][a-zđ]*)\s+(\d+(?:\s*[,.;\-–]\s*\d+)*)\s*(?:,\s*(.+))?$/);
  if (!m || !BOOKS[m[1]]) return null;
  const [, code, where, note] = m;
  const book = BOOKS[code];
  const spoken = passage(where.replace(/\s+/g, ''));
  if (GOSPELS.has(code)) return `Bài Tin Mừng theo ${book}, ${spoken}.`;
  if (code === 'Tv') return note ? `${cap(note)}, trích Thánh vịnh ${spoken}.` : `Thánh vịnh ${spoken}.`;
  return note ? `${cap(note)}, trích ${book}, ${spoken}.` : `Bài trích ${book}, ${spoken}.`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
