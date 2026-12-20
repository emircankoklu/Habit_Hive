export type Gender = 'kadın' | 'erkek' | 'belirtmek istemiyorum';

export interface DailyData {
  adim: number;
  su: number;
  ogun: number;
}

export interface StreakData {
  güncel: number;
  enUzun: number;
  sonKayitGunu: string | null;
}

export interface ProfileData {
  ad: string;
  yas: number;
  cinsiyet: Gender;
  admin: boolean;
  streak: StreakData;
}

export interface CompleteProfileInput {
  ad: string;
  yas: number;
  cinsiyet: Gender;
  onaylandi: boolean;
}

export interface SaveDayInput extends DailyData {
  zamanDilimi: string;
}

export interface SaveDayResult {
  ok: boolean;
  gunKey: string;
  streak: StreakData;
  plan: TomorrowPlan;
  planKaynak: 'gemini' | 'sablon';
  yeniRozetler: string[];
  rozetler: BadgeProgress[];
}

export interface PlanItem {
  ad: string;
  sure?: string;
  aciklama: string;
}

export interface TomorrowPlan {
  ozet: string;
  yarinSpor: PlanItem[];
  beslenme: PlanItem[];
  suOnerisi: string;
  motivasyon: string;
  uyari: string;
}

export interface StoredPlan {
  gunKey: string;
  yarinGun: string;
  plan: TomorrowPlan;
  kaynak: 'gemini' | 'sablon';
  durum: 'olusturuluyor' | 'hazir';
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

export interface HiveSummary {
  id: string;
  ad: string;
  kurucuUid: string;
  minStreak: number;
  uyeler: string[];
  davetKodu: string;
}

export interface HiveMember {
  uid: string;
  ad: string;
  streak: number;
  adim: number;
  su: number;
  ogun: number;
  hucreler: {
    adim: number;
    su: number;
    ogun: number;
  };
}

export interface HiveDetails {
  hive: HiveSummary;
  uyeler: HiveMember[];
  ortakBalYuzdesi: number;
}

export interface HiveMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  fotoYolu: string | null;
  createdAt: Date | null;
}
