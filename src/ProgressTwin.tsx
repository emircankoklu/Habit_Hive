import { useState } from 'react';
import type { BodyProfile, DailyNutritionLog, MacroRatios } from './contracts';
import { calculateBMI, calculateMacroTargets, GOAL_LABELS, summarizeNutritionDay } from './nutrition';

export interface SavedDayHistoryItem {
  dayKey: string;
  skor: number;
  kaloriAlinan?: number;
  adim: number;
  su: number;
}

export function ProgressTwin({
  bodyProfile,
  nutrition,
  steps,
  history,
  onUpdateMacroRatios,
}: {
  bodyProfile: BodyProfile;
  nutrition: DailyNutritionLog;
  steps: number;
  history: SavedDayHistoryItem[];
  onUpdateMacroRatios: (ratios: MacroRatios) => void;
}) {
  const [karbPct, setKarbPct] = useState(bodyProfile.makroOranlari.karbPct);
  const [proteinPct, setProteinPct] = useState(bodyProfile.makroOranlari.proteinPct);
  const yagPct = Math.max(10, 100 - karbPct - proteinPct);

  const { bmi, category, healthyMinKg, healthyMaxKg } = calculateBMI(
    nutrition.kiloKg ?? bodyProfile.kiloKg,
    bodyProfile.boyCm,
  );
  const summary = summarizeNutritionDay(nutrition, steps, bodyProfile.gunlukKaloriHedefi);
  const previewMacros = calculateMacroTargets(bodyProfile.gunlukKaloriHedefi, {
    karbPct,
    proteinPct,
    yagPct,
  });

  const sortedHistory = [...history].sort((a, b) => a.dayKey.localeCompare(b.dayKey)).slice(-7);
  const weeklyAverage = (key: 'adim' | 'su' | 'kaloriAlinan') => {
    const values = sortedHistory
      .map((item) => item[key])
      .filter((value): value is number => typeof value === 'number');
    return values.length > 0
      ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
      : null;
  };
  const weightDiff = Math.round(((nutrition.kiloKg ?? bodyProfile.kiloKg) - bodyProfile.hedefKiloKg) * 10) / 10;

  return (
    <section className="week-two-page progress-twin-page">
      <div className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">📈</span>
        <div>
          <p className="eyebrow">İLERLEME & BESLENME İKİZİ</p>
          <h1>İlerleme ve Programın</h1>
          <p>{GOAL_LABELS[bodyProfile.hedefTipi]} · Günlük {bodyProfile.gunlukKaloriHedefi.toLocaleString('tr-TR')} kcal hedefi</p>
        </div>
      </div>

      <div className="progress-overview-grid">
        <article className="progress-stat-card">
          <p className="eyebrow">VKİ & VÜCUT DENGESİ</p>
          <h2>{bmi} · {category}</h2>
          <p>
            Boy: {bodyProfile.boyCm} cm · Güncel: {nutrition.kiloKg ?? bodyProfile.kiloKg} kg · Hedef: {bodyProfile.hedefKiloKg} kg
          </p>
          <span className="progress-pill">
            {weightDiff > 0
              ? `Hedefe ${weightDiff} kg kaldı`
              : weightDiff < 0
                ? `Hedefe +${Math.abs(weightDiff)} kg`
                : 'Hedef kilondasın!'}
          </span>
          <p className="field-hint">Sağlıklı aralık: {healthyMinKg}–{healthyMaxKg} kg</p>
        </article>

        <article className="progress-stat-card">
          <p className="eyebrow">BUGÜNKÜ MAKRO DENGEN</p>
          <h2>{summary.consumedKcal} / {bodyProfile.gunlukKaloriHedefi} kcal</h2>
          <p>
            Karb: {summary.carbsG}g · Protein: {summary.proteinG}g · Yağ: {summary.fatG}g · Lif: {summary.fiberG}g
          </p>
          <span className="progress-pill">
            Yakılan: {summary.burnedKcal} kcal · Kalan: {summary.remainingKcal} kcal
          </span>
        </article>
      </div>

      <article className="macro-adjuster-card">
        <div className="macro-adjuster-card__head">
          <div>
            <p className="eyebrow">MAKRO ORANLARINI ÖZELLEŞTİR</p>
            <h2>Karbonhidrat / Protein / Yağ Dağılımı</h2>
          </div>
          <strong>%100</strong>
        </div>

        <div className="macro-sliders">
          <label>
            <span>Karbonhidrat: %{karbPct} ({previewMacros.karb} g)</span>
            <input
              type="range"
              min="15"
              max="65"
              value={karbPct}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (next + proteinPct <= 90) {
                  setKarbPct(next);
                }
              }}
            />
          </label>
          <label>
            <span>Protein: %{proteinPct} ({previewMacros.protein} g)</span>
            <input
              type="range"
              min="15"
              max="50"
              value={proteinPct}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (karbPct + next <= 90) {
                  setProteinPct(next);
                }
              }}
            />
          </label>
          <p className="macro-fat-readonly">
            Sağlıklı Yağ (otomatik denge): <strong>%{yagPct}</strong> ({previewMacros.yag} g)
          </p>
        </div>

        <button
          className="primary-button compact-btn"
          type="button"
          onClick={() => onUpdateMacroRatios({ karbPct, proteinPct, yagPct })}
        >
          Makro Hedeflerini Kaydet
        </button>
      </article>

      <article className="history-chart-card">
        <p className="eyebrow">SON 7 KAYITLI GÜN</p>
        <h2>Günlük Skor & Alışkanlık Grafiği</h2>
        {sortedHistory.length === 0 ? (
          <p className="field-hint">Henüz kayıtlı gün yok. Bugün sekmesinden “Günü kaydet”e basarak grafiğini başlat.</p>
        ) : (
          <>
            <div className="progress-weekly-grid">
              <div>
                <span>Günlük skor ort.</span>
                <strong>{Math.round(sortedHistory.reduce((sum, item) => sum + item.skor, 0) / sortedHistory.length)}</strong>
              </div>
              <div>
                <span>Adım ort.</span>
                <strong>{weeklyAverage('adim')?.toLocaleString('tr-TR') ?? '—'}</strong>
              </div>
              <div>
                <span>Su ort.</span>
                <strong>{weeklyAverage('su') ?? '—'} bardak</strong>
              </div>
              <div>
                <span>Kalori ort.</span>
                <strong>{weeklyAverage('kaloriAlinan')?.toLocaleString('tr-TR') ?? '—'} kcal</strong>
              </div>
            </div>
            <div className="history-bars">
            {sortedHistory.map((item) => (
              <div className="history-bar-col" key={item.dayKey}>
                <span className="history-bar-score">{item.skor}</span>
                <div className="history-bar-track">
                  <span style={{ height: `${Math.max(8, item.skor)}%` }} />
                </div>
                <span className="history-bar-date">{item.dayKey.slice(5)}</span>
              </div>
            ))}
            </div>
          </>
        )}
      </article>
    </section>
  );
}
