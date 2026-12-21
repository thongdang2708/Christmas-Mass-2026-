import { describe, expect, it } from 'vitest';
import { announceRef } from '../../src/content/refs';
import { spokenText } from '../../src/types';

describe('announceRef: spoken announcement for a reading placeholder', () => {
  it.each([
    ['Lc 2,22-40', 'Bài Tin Mừng theo thánh Lu-ca, chương 2, câu 22 đến 40.'],
    ['St 15,1-6; 21,1-3', 'Bài trích sách Sáng thế, chương 15, câu 1 đến 6; chương 21, câu 1 đến 3.'],
    ['Hr 11,8.11-12.17-19', 'Bài trích thư gửi tín hữu Híp-ri, chương 11, câu 8, câu 11 đến 12, câu 17 đến 19.'],
    ['Tv 104, các câu xướng', 'Các câu xướng, trích Thánh vịnh 104.'],
    ['Hr 1,1-2, câu tung hô', 'Câu tung hô, trích thư gửi tín hữu Híp-ri, chương 1, câu 1 đến 2.'],
  ])('%s', (ref, spoken) => expect(announceRef(ref)).toBe(spoken));

  it('is null for references that are not scripture', () => {
    expect(announceRef('Lời nguyện nhập lễ (Sách Lễ)')).toBeNull();
    expect(announceRef('Xyz 1,2')).toBeNull();
  });
});

describe('spokenText: stage directions are shown but not read', () => {
  it('drops parenthesised directions', () => {
    expect(spokenText('Các mục đồng hối hả ra đi…  (Ca nhập lễ, Lc 2,16)')).toBe('Các mục đồng hối hả ra đi…');
    expect(spokenText('(Ca đoàn hát ca tiến lễ)')).toBe('');
    expect(spokenText('Ha-lê-lui-a. Ha-lê-lui-a.')).toBe('Ha-lê-lui-a. Ha-lê-lui-a.');
  });

  it('"Maria" is read Ma-ri-a, not "Ma-ri-ơ" (Vietnamese spelling reads "ia" as "iơ")', () => {
    expect(spokenText('Đức Bà Maria trọn đời đồng trinh')).toBe('Đức Bà Ma-ri-a trọn đời đồng trinh');
    expect(spokenText('Trinh Nữ Maria, và')).toBe('Trinh Nữ Ma-ri-a, và');
    expect(spokenText('Đức Ma-ri-a')).toBe('Đức Ma-ri-a');
  });
});
