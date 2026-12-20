import type { DailyMetrics } from './plans';

export interface BadgeDay extends DailyMetrics {
  gunKey: string;
}

export interface BadgeProgress {
  id: string;
  donem: 'haftalik' | 'aylik';
  donemAnahtari: string;
  ad: string;
  aciklama: string;
  ilerleme: number;
  hedef: number;
  kazanildi: boolean;
}

function dayNumber(dayKey: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) {
    throw new Error('Gün YYYY-AA-GG biçiminde olmalıdır.');
  }
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error('Geçersiz gün değeri.');
  }
  return date.getTime() / 86_400_000;
}

export function getWeekStartKey(dayKey: string): string {
  const number = dayNumber(dayKey);
  const date = new Date(number * 86_400_000);
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return date.toISOString().slice(0, 10);
}

export function getMonthKey(dayKey: string): string {
  dayNumber(dayKey);
  return dayKey.slice(0, 7);
}

function longestConsecutiveRun(days: BadgeDay[]): number {
  const sorted = [...new Set(days.map((day) => day.gunKey))].sort();
  let longest = 0;
  let current = 0;
  let previous: number | null = null;
  for (const key of sorted) {
    const currentDay = dayNumber(key);
    current = previous !== null && currentDay === previous + 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = currentDay;
  }
  return longest;
}

function makeBadge(
  id: string,
  periodType: BadgeProgress['donem'],
  periodKey: string,
  name: string,
  description: string,
  progress: number,
  target: number,
): BadgeProgress {
  const clampedProgress = Math.min(target, Math.max(0, progress));
  return {
    id: `${id}_${periodKey}`,
    donem: periodType,
    donemAnahtari: periodKey,
    ad: name,
    aciklama: description,
    ilerleme: clampedProgress,
    hedef: target,
    kazanildi: clampedProgress >= target,
  };
}

export function calculateBadgeProgress(
  currentDay: string,
  records: BadgeDay[],
  currentStreak: number,
): BadgeProgress[] {
  const weekStart = getWeekStartKey(currentDay);
  const monthKey = getMonthKey(currentDay);
  const weekRecords = records.filter((day) => day.gunKey >= weekStart && day.gunKey <= currentDay);
  const monthRecords = records.filter(
    (day) => day.gunKey.startsWith(monthKey) && day.gunKey <= currentDay,
  );
  const weeklyWaterDays = weekRecords.filter((day) => day.su >= 8).length;
  const weeklyStepDays = weekRecords.filter((day) => day.adim >= 8_000).length;
  const fullHiveDays = monthRecords.filter(
    (day) => day.adim >= 8_000 && day.su >= 8 && day.ogun >= 3,
  ).length;

  return [
    makeBadge(
      'weekly-streak',
      'haftalik',
      weekStart,
      'Haftanın istikrarlısı',
      'Pazartesiden pazara 7 gün üst üste kayıt yap.',
      longestConsecutiveRun(weekRecords),
      7,
    ),
    makeBadge(
      'weekly-water',
      'haftalik',
      weekStart,
      'Su dostu',
      'Bu hafta 5 gün su hedefini tamamla.',
      weeklyWaterDays,
      5,
    ),
    makeBadge(
      'weekly-steps',
      'haftalik',
      weekStart,
      'Adım adım',
      'Bu hafta 5 gün adım hedefini tamamla.',
      weeklyStepDays,
      5,
    ),
    makeBadge(
      'monthly-streak',
      'aylik',
      monthKey,
      'Bir ayın ritmi',
      '30 günlük seriye ulaş.',
      currentStreak,
      30,
    ),
    makeBadge(
      'monthly-full-hive',
      'aylik',
      monthKey,
      'Petek ustası',
      'Bu ay 20 gün 12 petek hücresinin tamamını doldur.',
      fullHiveDays,
      20,
    ),
  ];
}
