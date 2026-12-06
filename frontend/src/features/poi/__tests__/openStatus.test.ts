import { getOpenStatus } from '../index';
import type { TimeSlot } from '@/types/content';

const poi = (openingHours: TimeSlot[]) => ({ openingHours });
// 2026-12-07 adalah hari Senin (day 1).
const at = (day: number, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 11, 6 + day, h, m);
};

describe('getOpenStatus (ringkasan jam operasional)', () => {
  const weekday = poi([
    { day: 1, open: '10:00', close: '14:00' },
    { day: 1, open: '17:00', close: '22:00' },
    { day: 3, open: '10:00', close: '22:00' },
  ]);

  it('saat buka menampilkan jam tutup slot aktif', () => {
    expect(getOpenStatus(weekday, at(1, '12:00'))).toEqual({ open: true, label: 'Tutup pukul 14:00' });
  });

  it('jeda siang menampilkan jam buka berikutnya di hari yang sama', () => {
    expect(getOpenStatus(weekday, at(1, '15:00'))).toEqual({ open: false, label: 'Buka pukul 17:00' });
  });

  it('setelah tutup menampilkan hari buka berikutnya', () => {
    expect(getOpenStatus(weekday, at(1, '23:00')).label).toBe('Buka Rabu pukul 10:00');
    expect(getOpenStatus(weekday, at(2, '09:00')).label).toBe('Buka besok pukul 10:00');
  });

  it('slot lewat tengah malam tetap dianggap buka', () => {
    const late = poi([{ day: 5, open: '18:00', close: '02:00' }]);
    expect(getOpenStatus(late, at(6, '01:00'))).toEqual({ open: true, label: 'Tutup pukul 02:00' });
  });

  it('tanpa jadwal', () => {
    expect(getOpenStatus(poi([]), at(1, '12:00'))).toEqual({ open: false, label: 'Jam belum tersedia' });
  });
});
