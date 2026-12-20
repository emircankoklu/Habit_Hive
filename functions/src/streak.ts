export interface StreakState {
  güncel: number;
  enUzun: number;
  sonKayitGunu: string | null;
}

export function getDayKeyForTime(
  timestamp: Date,
  timeZone: string = 'Europe/Istanbul',
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(timestamp);

  const values = new Map(parts.map((part) => [part.type, part.value]));
  const year = values.get('year');
  const month = values.get('month');
  const day = values.get('day');

  if (!year || !month || !day) {
    throw new Error('Gün anahtarı oluşturulamadı.');
  }

  return `${year}-${month}-${day}`;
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

export function calculateNextStreak(
  previous: StreakState | undefined,
  currentDay: string,
): StreakState {
  const currentDayNumber = dayNumber(currentDay);
  const previousBest = previous?.enUzun ?? 0;

  if (!previous?.sonKayitGunu) {
    return {
      güncel: 1,
      enUzun: Math.max(previousBest, 1),
      sonKayitGunu: currentDay,
    };
  }

  const difference = currentDayNumber - dayNumber(previous.sonKayitGunu);

  if (difference === 0) {
    return previous;
  }

  const güncel = difference === 1 ? previous.güncel + 1 : 1;
  return {
    güncel,
    enUzun: Math.max(previousBest, güncel),
    sonKayitGunu: currentDay,
  };
}
