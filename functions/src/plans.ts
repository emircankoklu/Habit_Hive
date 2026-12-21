export interface DailyMetrics {
  adim: number;
  su: number;
  ogun: number;
}

export function calculateDailyScore(today: DailyMetrics): number {
  const stepProgress = Math.min(Math.max(today.adim, 0), 8_000) / 8_000;
  const waterProgress = Math.min(Math.max(today.su, 0), 8) / 8;
  const mealProgress = Math.min(Math.max(today.ogun, 0), 3) / 3;
  return Math.round(((stepProgress + waterProgress + mealProgress) / 3) * 100);
}

export interface PlanItem {
  ad: string;
  sure?: string;
  aciklama: string;
}

export interface TomorrowPlan {
  ozet: string;
  yarinSpor: [PlanItem, PlanItem] | [PlanItem, PlanItem, PlanItem];
  beslenme: [PlanItem, PlanItem] | [PlanItem, PlanItem, PlanItem];
  suOnerisi: string;
  motivasyon: string;
  uyari: string;
}

const unsafeLanguage =
  /kalori|kilo|ceza|utand|şişman|zayıfla|aç kal|oruç|başarısız|zorundasın/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireShortText(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  return text.length > 0 && text.length <= maximum ? text : null;
}

function parseItems(value: unknown, includeDuration: boolean): PlanItem[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3) {
    return null;
  }

  const items: PlanItem[] = [];
  for (const candidate of value) {
    if (!isRecord(candidate)) {
      return null;
    }
    const ad = requireShortText(candidate.ad, 60);
    const aciklama = requireShortText(candidate.aciklama, 180);
    if (!ad || !aciklama) {
      return null;
    }
    if (includeDuration) {
      const sure = requireShortText(candidate.sure, 40);
      if (!sure) {
        return null;
      }
      items.push({ ad, sure, aciklama });
    } else {
      items.push({ ad, aciklama });
    }
  }
  return items;
}

export function parseTomorrowPlan(value: unknown, age: number): TomorrowPlan | null {
  if (!isRecord(value)) {
    return null;
  }

  const ozet = requireShortText(value.ozet, 240);
  const yarinSpor = parseItems(value.yarinSpor, true);
  const beslenme = parseItems(value.beslenme, false);
  const suOnerisi = requireShortText(value.suOnerisi, 180);
  const motivasyon = requireShortText(value.motivasyon, 180);
  const modelWarning = requireShortText(value.uyari, 180);
  const text = [
    ozet,
    suOnerisi,
    motivasyon,
    modelWarning,
    ...(yarinSpor ?? []).flatMap((item) => [item.ad, item.sure, item.aciklama]),
    ...(beslenme ?? []).flatMap((item) => [item.ad, item.aciklama]),
  ].join(' ');

  if (
    !ozet ||
    !yarinSpor ||
    !beslenme ||
    !suOnerisi ||
    !motivasyon ||
    !modelWarning ||
    unsafeLanguage.test(text)
  ) {
    return null;
  }

  const ageNotice =
    age < 18
      ? 'Kendini iyi hissetmediğinde güvendiğin bir yetişkine danış.'
      : 'Kendini iyi hissetmediğinde bir sağlık uzmanına danış.';
  const disclaimer = 'Bu öneriler genel bilgilendirmedir; tıbbi tavsiye değildir.';
  const warningParts = [modelWarning];
  if (!/tıbbi tavsiye değildir/i.test(modelWarning)) {
    warningParts.push(disclaimer);
  }
  if (
    age < 18
      ? !/güvendiğin bir yetişkine danış/i.test(modelWarning)
      : !/sağlık uzmanına danış/i.test(modelWarning)
  ) {
    warningParts.push(ageNotice);
  }
  const uyari = warningParts.join(' ');

  return {
    ozet,
    yarinSpor: yarinSpor as TomorrowPlan['yarinSpor'],
    beslenme: beslenme as TomorrowPlan['beslenme'],
    suOnerisi,
    motivasyon,
    uyari: uyari.slice(0, 360),
  };
}

export function createFallbackPlan(age: number, today: DailyMetrics): TomorrowPlan {
  const gentle = age < 18 || today.adim < 2_000 || today.su < 2 || today.ogun === 0;
  const spor: TomorrowPlan['yarinSpor'] = gentle
    ? [
        { ad: 'Rahat yürüyüş', sure: '10–15 dakika', aciklama: 'Kendini iyi hissettiğin tempoda, kısa bir yürüyüş yap.' },
        { ad: 'Esneme molası', sure: '5 dakika', aciklama: 'Zorlamadan, rahat hissettiğin birkaç esneme hareketi seç.' },
      ]
    : [
        { ad: 'Keyifli yürüyüş', sure: '15–20 dakika', aciklama: 'Konuşabilecek kadar rahat bir tempoda hareket et.' },
        { ad: 'Hareket molası', sure: '5–10 dakika', aciklama: 'Gün içinde oturmaya kısa bir hareket molası ekle.' },
      ];
  const warning =
    age < 18
      ? 'Hareketi kendini iyi hissettiğin ölçüde seç. Bu öneriler genel bilgilendirmedir; tıbbi tavsiye değildir. Kendini iyi hissetmediğinde güvendiğin bir yetişkine danış.'
      : 'Hareketi kendini iyi hissettiğin ölçüde seç. Bu öneriler genel bilgilendirmedir; tıbbi tavsiye değildir. Kendini iyi hissetmediğinde bir sağlık uzmanına danış.';

  return {
    ozet: 'Yarın için küçük ve sürdürülebilir adımlar yeterli.',
    yarinSpor: spor,
    beslenme: [
      { ad: 'Renkli tabak', aciklama: 'Öğünlerine sevdiğin sebze veya meyvelerden eklemeyi deneyebilirsin.' },
      { ad: 'Düzenli öğün', aciklama: 'Gün içinde sana iyi gelen, dengeli öğünler seç.' },
    ],
    suOnerisi: 'Suyu gün içine yayarak, susadıkça içmeyi hatırla.',
    motivasyon: 'Bugün yaptığın küçük bir şey bile ilerlemedir. Yarın kendi ritminde devam edebilirsin.',
    uyari: warning,
  };
}
