import type { BodyProfile, MealType, OnboardingOverview, RichDailySummary } from './contracts';
import { calculateBMI, GOAL_LABELS } from './nutrition';

export function OnboardingOverviewModal({
  name,
  bodyProfile,
  overview,
  onClose,
}: {
  name: string;
  bodyProfile: BodyProfile;
  overview: OnboardingOverview;
  onClose: () => void;
}) {
  const { healthyMinKg, healthyMaxKg } = calculateBMI(bodyProfile.kiloKg, bodyProfile.boyCm);
  const bmiPositionPct = Math.min(100, Math.max(4, ((bodyProfile.vki - 15) / 22) * 100));

  return (
    <div className="dialog-backdrop celebration-backdrop" role="presentation">
      <section
        className="celebration-modal celebration-modal--onboarding"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-overview-title"
      >
        <div className="celebration-confetti" aria-hidden="true">
          <span>🐝</span><span>✨</span><span>🥗</span><span>🍯</span><span>🌿</span>
        </div>

        <p className="eyebrow">KİŞİYE BAKIŞ ÖZETİ · {overview.kaynak === 'gemini' ? 'GEMINI AI' : 'AKILLI ANALİZ'}</p>
        <h2 id="onboarding-overview-title">{overview.baslik || `Hoş geldin, ${name}!`}</h2>

        <div className="bmi-card">
          <div className="bmi-card__top">
            <div>
              <span>Vücut Kitle İndeksin (VKİ)</span>
              <strong>{bodyProfile.vki}</strong>
            </div>
            <span className="bmi-badge">{bodyProfile.vkiKategori}</span>
          </div>
          <div className="bmi-scale">
            <div className="bmi-scale__bar" />
            <span className="bmi-scale__pin" style={{ left: `${bmiPositionPct}%` }} />
          </div>
          <p className="bmi-range-text">
            {bodyProfile.boyCm} cm boy için sağlıklı aralık: {healthyMinKg}–{healthyMaxKg} kg · Hedef: {GOAL_LABELS[bodyProfile.hedefTipi]} ({bodyProfile.hedefKiloKg} kg)
          </p>
        </div>

        <div className="overview-targets-grid">
          <div>
            <span>Günlük Kalori</span>
            <strong>{bodyProfile.gunlukKaloriHedefi.toLocaleString('tr-TR')} kcal</strong>
          </div>
          <div>
            <span>Protein</span>
            <strong>{bodyProfile.makroHedefleri.protein} g</strong>
          </div>
          <div>
            <span>Karb</span>
            <strong>{bodyProfile.makroHedefleri.karb} g</strong>
          </div>
          <div>
            <span>Yağ</span>
            <strong>{bodyProfile.makroHedefleri.yag} g</strong>
          </div>
        </div>

        <div className="overview-ai-box">
          <p>{overview.vkiYorumu}</p>
          <p>{overview.kaloriStratejisi}</p>
          <ul>
            {overview.ilkAdimlar.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
          <p className="overview-motivation">“{overview.motivasyon}”</p>
        </div>

        <button className="primary-button form-submit" type="button" onClick={onClose}>
          Kovanıma ve Günlüğüme Başla →
        </button>
      </section>
    </div>
  );
}

export function DailySummaryModal({
  summary,
  streakDays,
  onClose,
}: {
  summary: RichDailySummary;
  streakDays: number;
  onClose: () => void;
}) {
  const circumference = 2 * Math.PI * 52;
  const dashOffset = circumference * (1 - Math.min(100, Math.max(0, summary.skor)) / 100);

  return (
    <div
      className="dialog-backdrop celebration-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="celebration-modal celebration-modal--summary"
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-summary-modal-title"
      >
        <button className="dialog-close" type="button" onClick={onClose} aria-label="Kapat">
          ×
        </button>

        <div className="celebration-confetti" aria-hidden="true">
          <span>🎉</span><span>🐝</span><span>🌟</span><span>🌼</span><span>🥗</span>
        </div>

        <div className="summary-modal-hero">
          <div className="summary-score-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle className="summary-score-ring__track" cx="60" cy="60" r="52" />
              <circle
                className="summary-score-ring__fill"
                cx="60"
                cy="60"
                r="52"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div>
              <strong>{summary.skor}</strong>
              <span>/100</span>
            </div>
          </div>
          <div>
            <p className="eyebrow">
              GÜNÜN ÖZETİ · {summary.kaynak === 'gemini' ? 'GEMINI AI' : summary.kaynak === 'n8n' ? 'N8N CLOUD' : 'AKILLI ÖZET'}
            </p>
            <h2 id="daily-summary-modal-title">Harika bir gün, {streakDays} günlük seri!</h2>
            <p className="summary-modal-calories">
              Alınan: <strong>{summary.kaloriOzeti.alinan}</strong> kcal · Yakılan: <strong>{summary.kaloriOzeti.yakilan}</strong> kcal · Kalan: <strong>{summary.kaloriOzeti.kalan}</strong> kcal
            </p>
          </div>
        </div>

        <div className="summary-macro-strip">
          <span>Karb: <strong>{summary.makroOzeti.karb}g</strong></span>
          <span>Protein: <strong>{summary.makroOzeti.protein}g</strong></span>
          <span>Yağ: <strong>{summary.makroOzeti.yag}g</strong></span>
        </div>

        <article className="summary-ai-panel">
          <h3>Bugünün Değerlendirmesi</h3>
          <p>{summary.gununAnalizi}</p>
          {summary.gucluYanlar.length > 0 && (
            <ul className="summary-strengths">
              {summary.gucluYanlar.map((item) => (
                <li key={item}>✓ {item}</li>
              ))}
            </ul>
          )}
          <p className="summary-tip"><strong>Gelişim Fırsatı:</strong> {summary.gelisimOnerisi}</p>
        </article>

        <article className="summary-tomorrow-panel">
          <div className="summary-tomorrow-panel__head">
            <h3>Yarının Akıllı Planı ({summary.yarinGun})</h3>
          </div>
          <p>{summary.plan.ozet}</p>
          <div className="plan-columns">
            <div className="plan-group">
              <h4>Hareket</h4>
              {summary.plan.yarinSpor.map((item) => (
                <div className="plan-item" key={`${item.ad}-${item.sure}`}>
                  <strong>{item.ad}</strong>
                  {item.sure && <span>{item.sure}</span>}
                  <p>{item.aciklama}</p>
                </div>
              ))}
            </div>
            <div className="plan-group">
              <h4>Yarın Öğün Önerileri</h4>
              {summary.plan.beslenme.map((item) => (
                <div className="plan-item" key={item.ad}>
                  <strong>{item.ad}</strong>
                  <p>{item.aciklama}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="plan-footer">
            <p><strong>Su:</strong> {summary.plan.suOnerisi}</p>
            <p><strong>Motivasyon:</strong> {summary.plan.motivasyon}</p>
          </div>
          <p className="plan-warning">{summary.plan.uyari}</p>
        </article>

        <button className="primary-button form-submit" type="button" onClick={onClose}>
          Harika, Günlüğe Dön
        </button>
      </section>
    </div>
  );
}

export function QuickActionSheet({
  onClose,
  onSelectMeal,
  onQuickWater,
  onOpenBarcode,
}: {
  onClose: () => void;
  onSelectMeal: (meal: MealType) => void;
  onQuickWater: () => void;
  onOpenBarcode: () => void;
}) {
  const actions = [
    { label: 'Kahvaltı', icon: '🌅', onClick: () => onSelectMeal('sabah') },
    { label: 'Öğle', icon: '🥗', onClick: () => onSelectMeal('ogle') },
    { label: 'Akşam', icon: '🍽️', onClick: () => onSelectMeal('aksam') },
    { label: 'Atıştırmalık', icon: '🍏', onClick: () => onSelectMeal('atistirmalik') },
    { label: 'Barkod', icon: '📷', onClick: onOpenBarcode },
    { label: '+1 Su', icon: '💧', onClick: onQuickWater },
  ];

  return (
    <div
      className="quick-sheet-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="quick-sheet-grid" role="dialog" aria-modal="true" aria-label="Hızlı ekle">
        {actions.map((act) => (
          <button
            key={act.label}
            type="button"
            className="quick-sheet-item"
            onClick={() => {
              onClose();
              act.onClick();
            }}
          >
            <span aria-hidden="true">{act.icon}</span>
            <strong>{act.label}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
