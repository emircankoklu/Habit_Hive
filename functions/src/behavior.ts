export interface BehaviorDay {
  dayKey: string;
  adim: number;
  su: number;
  ogun: number;
}

export interface BehaviorMetricAverages {
  adim: number | null;
  su: number | null;
  ogun: number | null;
}

export interface BehaviorWindow {
  kayitliGun: number;
  beklenenGun: number;
  eksikGun: number;
  kayitOrani: number;
  ortalama: BehaviorMetricAverages;
  hedefTamamlama: {
    adim: number | null;
    su: number | null;
    ogun: number | null;
    tumHedefler: number | null;
  };
}

export interface BehavioralProfile {
  schemaVersion: 1;
  analizGunu: string;
  yeterlilik: {
    durum: 'yeterli' | 'yetersiz';
    gerekli7Gun: number;
    gerekli30Gun: number;
    aciklama: string;
  };
  son7Gun: BehaviorWindow;
  son30Gun: BehaviorWindow;
  haftaIciHaftaSonu: {
    durum: 'yeterli' | 'yetersiz';
    haftaIciGun: number;
    haftaSonuGun: number;
    ortalamaFarki: BehaviorMetricAverages;
  };
  oncekiHaftaDegisimi: {
    durum: 'yeterli' | 'yetersiz';
    mevcutHaftaKayitliGun: number;
    oncekiHaftaKayitliGun: number;
    ortalamaFarki: BehaviorMetricAverages;
  };
  mevcutSeri: number | null;
  egzersizTakibi: {
    mevcut: false;
    aciklama: string;
  };
  gecersizKayitSayisi: number;
  gozlemler: string[];
}

const GOALS = { adim: 8_000, su: 8, ogun: 3 } as const;
const MINIMUM_WEEKLY_RECORDS = 5;
const MINIMUM_MONTHLY_RECORDS = 14;
const MINIMUM_COMPARISON_RECORDS = 2;
const MINIMUM_WEEK_CHANGE_RECORDS = 3;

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

function rounded(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundedRate(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function average(days: BehaviorDay[]): BehaviorMetricAverages {
  if (days.length === 0) {
    return { adim: null, su: null, ogun: null };
  }
  return {
    adim: Math.round(days.reduce((total, day) => total + day.adim, 0) / days.length),
    su: rounded(days.reduce((total, day) => total + day.su, 0) / days.length),
    ogun: rounded(days.reduce((total, day) => total + day.ogun, 0) / days.length),
  };
}

function subtract(left: BehaviorMetricAverages, right: BehaviorMetricAverages): BehaviorMetricAverages {
  return {
    adim: left.adim === null || right.adim === null ? null : left.adim - right.adim,
    su: left.su === null || right.su === null ? null : rounded(left.su - right.su),
    ogun: left.ogun === null || right.ogun === null ? null : rounded(left.ogun - right.ogun),
  };
}

function completionRate(days: BehaviorDay[], key: keyof typeof GOALS): number | null {
  if (days.length === 0) {
    return null;
  }
  const completeDays = days.filter((day) => day[key] >= GOALS[key]).length;
  return roundedRate(completeDays / days.length);
}

function summarizeWindow(days: BehaviorDay[], expectedDays: number): BehaviorWindow {
  const completedAllGoals = days.filter(
    (day) =>
      day.adim >= GOALS.adim &&
      day.su >= GOALS.su &&
      day.ogun >= GOALS.ogun,
  ).length;
  return {
    kayitliGun: days.length,
    beklenenGun: expectedDays,
    eksikGun: expectedDays - days.length,
    kayitOrani: roundedRate(days.length / expectedDays),
    ortalama: average(days),
    hedefTamamlama: {
      adim: completionRate(days, 'adim'),
      su: completionRate(days, 'su'),
      ogun: completionRate(days, 'ogun'),
      tumHedefler: days.length === 0 ? null : rounded(completedAllGoals / days.length),
    },
  };
}

function selectRange(days: BehaviorDay[], from: number, through: number): BehaviorDay[] {
  return days.filter((day) => {
    const number = dayNumber(day.dayKey);
    return number >= from && number <= through;
  });
}

export function calculateBehavioralProfile(
  todayKey: string,
  records: BehaviorDay[],
  currentStreak: number | null,
  invalidRecordCount = 0,
): BehavioralProfile {
  const today = dayNumber(todayKey);
  const uniqueRecords = new Map<string, BehaviorDay>();
  for (const record of records) {
    dayNumber(record.dayKey);
    if (record.dayKey <= todayKey) {
      uniqueRecords.set(record.dayKey, record);
    }
  }
  const days = [...uniqueRecords.values()].sort((left, right) =>
    left.dayKey.localeCompare(right.dayKey),
  );
  const last7 = selectRange(days, today - 6, today);
  const last30 = selectRange(days, today - 29, today);
  const thisWeek = selectRange(days, today - 6, today);
  const previousWeek = selectRange(days, today - 13, today - 7);
  const weekdayDays = last30.filter((day) => {
    const weekday = new Date(dayNumber(day.dayKey) * 86_400_000).getUTCDay();
    return weekday >= 1 && weekday <= 5;
  });
  const weekendDays = last30.filter((day) => {
    const weekday = new Date(dayNumber(day.dayKey) * 86_400_000).getUTCDay();
    return weekday === 0 || weekday === 6;
  });
  const sufficientWeeklyData = last7.length >= MINIMUM_WEEKLY_RECORDS;
  const sufficientMonthlyData = last30.length >= MINIMUM_MONTHLY_RECORDS;
  const sufficientWeekdayComparison =
    weekdayDays.length >= MINIMUM_COMPARISON_RECORDS &&
    weekendDays.length >= MINIMUM_COMPARISON_RECORDS;
  const sufficientWeekChange =
    thisWeek.length >= MINIMUM_WEEK_CHANGE_RECORDS &&
    previousWeek.length >= MINIMUM_WEEK_CHANGE_RECORDS;

  const gozlemler: string[] = [];
  if (sufficientWeeklyData) {
    const stepRate = completionRate(last7, 'adim');
    const waterRate = completionRate(last7, 'su');
    if (stepRate !== null) {
      gozlemler.push(
        `Son 7 günde adım hedefini ${Math.round(stepRate * last7.length)} / ${last7.length} kayıtlı günde tamamladın.`,
      );
    }
    if (waterRate !== null) {
      gozlemler.push(
        `Son 7 günde su hedefini ${Math.round(waterRate * last7.length)} / ${last7.length} kayıtlı günde tamamladın.`,
      );
    }
  }
  if (!sufficientWeeklyData || !sufficientMonthlyData) {
    gozlemler.push(
      `Daha güvenilir bir davranış profili için son 7 günde ${MINIMUM_WEEKLY_RECORDS}, son 30 günde ${MINIMUM_MONTHLY_RECORDS} kayıtlı güne ihtiyaç var.`,
    );
  }

  return {
    schemaVersion: 1,
    analizGunu: todayKey,
    yeterlilik: {
      durum: sufficientWeeklyData && sufficientMonthlyData ? 'yeterli' : 'yetersiz',
      gerekli7Gun: MINIMUM_WEEKLY_RECORDS,
      gerekli30Gun: MINIMUM_MONTHLY_RECORDS,
      aciklama:
        sufficientWeeklyData && sufficientMonthlyData
          ? 'Davranış özeti için yeterli kayıt var. Bu durum tek başına makine öğrenmesi tahmini anlamına gelmez.'
          : `Davranış profili için en az ${MINIMUM_WEEKLY_RECORDS} günlük ve ${MINIMUM_MONTHLY_RECORDS} aylık kayıt gerekli; mevcut kayıtlar ayrı gösterilir.`,
    },
    son7Gun: summarizeWindow(last7, 7),
    son30Gun: summarizeWindow(last30, 30),
    haftaIciHaftaSonu: {
      durum: sufficientWeekdayComparison ? 'yeterli' : 'yetersiz',
      haftaIciGun: weekdayDays.length,
      haftaSonuGun: weekendDays.length,
      ortalamaFarki: sufficientWeekdayComparison
        ? subtract(average(weekendDays), average(weekdayDays))
        : { adim: null, su: null, ogun: null },
    },
    oncekiHaftaDegisimi: {
      durum: sufficientWeekChange ? 'yeterli' : 'yetersiz',
      mevcutHaftaKayitliGun: thisWeek.length,
      oncekiHaftaKayitliGun: previousWeek.length,
      ortalamaFarki: sufficientWeekChange
        ? subtract(average(thisWeek), average(previousWeek))
        : { adim: null, su: null, ogun: null },
    },
    mevcutSeri:
      currentStreak !== null && Number.isSafeInteger(currentStreak) && currentStreak >= 0
        ? currentStreak
        : null,
    egzersizTakibi: {
      mevcut: false,
      aciklama: 'Bu projede tarihsel egzersiz günlüğü henüz tutulmuyor.',
    },
    gecersizKayitSayisi: invalidRecordCount,
    gozlemler: gozlemler.slice(0, 3),
  };
}
