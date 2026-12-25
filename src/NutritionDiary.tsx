import { useState } from 'react';
import type {
  BodyProfile,
  DailyData,
  DailyNutritionLog,
  ExerciseEntry,
  FoodEntry,
  MealType,
} from './contracts';
import { EXERCISE_CATALOG, estimateExerciseBurnKcal } from './foodCatalog';
import { MEAL_META, summarizeNutritionDay } from './nutrition';

const MEAL_ORDER: MealType[] = ['sabah', 'ogle', 'aksam', 'atistirmalik'];

export function NutritionDiary({
  bodyProfile,
  habits,
  nutrition,
  stepIncrement,
  onOpenFoodLogger,
  onRemoveFood,
  onAddExercise,
  onRemoveExercise,
  onChangeSteps,
  onSetWater,
  onChangeVeggie,
  onChangeFruit,
  onUpdateWeight,
}: {
  bodyProfile: BodyProfile;
  habits: DailyData;
  nutrition: DailyNutritionLog;
  stepIncrement: number;
  onOpenFoodLogger: (meal: MealType, initialTab?: 'ai' | 'ready' | 'quick' | 'barcode') => void;
  onRemoveFood: (id: string) => void;
  onAddExercise: (entry: ExerciseEntry) => void;
  onRemoveExercise: (id: string) => void;
  onChangeSteps: (direction: 1 | -1) => void;
  onSetWater: (glasses: number) => void;
  onChangeVeggie: (delta: 1 | -1) => void;
  onChangeFruit: (delta: 1 | -1) => void;
  onUpdateWeight: (kg: number) => void;
}) {
  const [exerciseOpen, setExerciseOpen] = useState(false);
  const [selectedExId, setSelectedExId] = useState(EXERCISE_CATALOG[0].id);
  const [exerciseMinutes, setExerciseMinutes] = useState('30');
  const [weightDraft, setWeightDraft] = useState(
    String(nutrition.kiloKg ?? bodyProfile.kiloKg),
  );

  const summary = summarizeNutritionDay(
    nutrition,
    habits.adim,
    bodyProfile.gunlukKaloriHedefi,
  );
  const totalBudget = bodyProfile.gunlukKaloriHedefi + summary.burnedKcal;
  const ringProgress = totalBudget > 0 ? Math.min(1, summary.consumedKcal / totalBudget) : 0;
  const circumference = 2 * Math.PI * 66;
  const dashOffset = circumference * (1 - ringProgress);
  const overBudget = summary.remainingKcal < 0;

  const macroCards = [
    {
      key: 'karb',
      label: 'Karbonhidrat',
      value: summary.carbsG,
      target: bodyProfile.makroHedefleri.karb,
      tone: 'carbs',
    },
    {
      key: 'protein',
      label: 'Protein',
      value: summary.proteinG,
      target: bodyProfile.makroHedefleri.protein,
      tone: 'protein',
    },
    {
      key: 'yag',
      label: 'Yağ',
      value: summary.fatG,
      target: bodyProfile.makroHedefleri.yag,
      tone: 'fat',
    },
  ];

  function handleAddSelectedExercise() {
    const template =
      EXERCISE_CATALOG.find((item) => item.id === selectedExId) ?? EXERCISE_CATALOG[0];
    const mins = Math.max(5, Math.min(300, Math.round(Number(exerciseMinutes) || template.varsayilanDk)));
    const burned = estimateExerciseBurnKcal(template.met, mins, bodyProfile.kiloKg);
    onAddExercise({
      id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ad: `${template.ikon} ${template.ad}`,
      sureDk: mins,
      yakilanKcal: burned,
      eklenmeZamani: Date.now(),
    });
    setExerciseOpen(false);
  }

  return (
    <div className="lifesum-diary">
      <section className="calorie-hero-card" aria-label="Günlük kalori ve makro özeti">
        <div className="calorie-ring-row">
          <div className="calorie-side-stat">
            <span className="calorie-side-stat__value">{summary.consumedKcal.toLocaleString('tr-TR')}</span>
            <span className="calorie-side-stat__label">Alınan</span>
          </div>

          <div className="calorie-ring-wrap">
            <svg className="calorie-ring-svg" viewBox="0 0 160 160" aria-hidden="true">
              <circle className="calorie-ring-track" cx="80" cy="80" r="66" />
              <circle
                className={`calorie-ring-progress${overBudget ? ' is-over' : ''}`}
                cx="80"
                cy="80"
                r="66"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="calorie-ring-center">
              <span className="calorie-ring-center__caption">
                {overBudget ? 'Fazla' : 'Kalan'}
              </span>
              <strong className={overBudget ? 'is-over' : ''}>
                {Math.abs(summary.remainingKcal).toLocaleString('tr-TR')}
              </strong>
              <span className="calorie-ring-center__goal">
                Hedef {bodyProfile.gunlukKaloriHedefi.toLocaleString('tr-TR')} kcal
              </span>
            </div>
          </div>

          <div className="calorie-side-stat">
            <span className="calorie-side-stat__value">{summary.burnedKcal.toLocaleString('tr-TR')}</span>
            <span className="calorie-side-stat__label">Yakılan</span>
          </div>
        </div>

        <div className="macro-grid">
          {macroCards.map((macro) => {
            const pct = Math.min(100, Math.round((macro.value / Math.max(1, macro.target)) * 100));
            return (
              <div className="macro-card" key={macro.key}>
                <div className="macro-card__top">
                  <span>{macro.label}</span>
                  <strong>
                    {macro.value}/{macro.target} g
                  </strong>
                </div>
                <div className="macro-bar">
                  <span className={`macro-bar__fill is-${macro.tone}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="ai-promo-strip">
          <div>
            <strong>AI ile saniyeler içinde takip et</strong>
            <p>Yediğini yaz, fotoğrafını çek veya barkod okut; kalori ve makrolar hesaplansın.</p>
          </div>
          <div className="ai-promo-strip__actions">
            <button
              className="primary-button compact-btn"
              type="button"
              onClick={() => onOpenFoodLogger('ogle', 'ai')}
            >
              ✨ AI ile Ekle
            </button>
            <button
              className="secondary-button compact-btn"
              type="button"
              onClick={() => onOpenFoodLogger('atistirmalik', 'barcode')}
            >
              📷 Barkod
            </button>
          </div>
        </div>
      </section>

      <section className="meals-section" aria-label="Öğünler">
        <div className="section-heading">
          <div>
            <p className="eyebrow">GÜNLÜK BESLENME</p>
            <h2>Öğünler</h2>
          </div>
          <span className="date-chip">🔥 {summary.consumedKcal} kcal</span>
        </div>

        <div className="meal-cards-list">
          {MEAL_ORDER.map((mealKey) => {
            const meta = MEAL_META[mealKey];
            const items = summary.mealsByType[mealKey];
            const kcal = summary.mealCalories[mealKey];
            return (
              <article className="meal-card" key={mealKey}>
                <div className="meal-card__header">
                  <div className="meal-card__title-group">
                    <span className="meal-card__icon" aria-hidden="true">{meta.icon}</span>
                    <div>
                      <h3>{meta.label}</h3>
                      <p>
                        {items.length > 0
                          ? `${items.length} kayıt · ${kcal.toLocaleString('tr-TR')} kcal`
                          : meta.hint}
                      </p>
                    </div>
                  </div>
                  <div className="meal-card__actions">
                    <button
                      className="meal-add-btn"
                      type="button"
                      aria-label={`${meta.label} öğününe yemek ekle`}
                      onClick={() => onOpenFoodLogger(mealKey, 'ai')}
                    >
                      +
                    </button>
                  </div>
                </div>

                {items.length > 0 && (
                  <ul className="meal-entry-list">
                    {items.map((item: FoodEntry) => (
                      <li className="meal-entry-item" key={item.id}>
                        <div className="meal-entry-item__copy">
                          <strong>{item.ad}</strong>
                          <span>
                            {item.porsiyon} · K:{item.karb}g · P:{item.protein}g · Y:{item.yag}g
                          </span>
                        </div>
                        <div className="meal-entry-item__right">
                          <strong>{item.kalori} kcal</strong>
                          <button
                            className="icon-delete-btn"
                            type="button"
                            aria-label={`${item.ad} kaydını sil`}
                            onClick={() => onRemoveFood(item.id)}
                          >
                            ×
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="meal-card__quick-links">
                  <button type="button" onClick={() => onOpenFoodLogger(mealKey, 'ready')}>
                    🍽️ Hazır Yemekler
                  </button>
                  <button type="button" onClick={() => onOpenFoodLogger(mealKey, 'quick')}>
                    ⚡ Hızlı Ekle
                  </button>
                  <button type="button" onClick={() => onOpenFoodLogger(mealKey, 'barcode')}>
                    📷 Barkod
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="trackers-section" aria-label="Günlük takipçiler">
        <div className="section-heading">
          <div>
            <p className="eyebrow">DAILY WINS</p>
            <h2>Günlük Takipçiler</h2>
          </div>
          <span className="date-chip">VKİ {bodyProfile.vki} ({bodyProfile.vkiKategori})</span>
        </div>

        <div className="tracker-grid">
          <article className="tracker-card">
            <div className="tracker-card__head">
              <div>
                <p className="eyebrow">AKTİVİTE</p>
                <h3>{summary.burnedKcal} kcal yakıldı</h3>
              </div>
              <button
                className="secondary-button compact-btn"
                type="button"
                onClick={() => setExerciseOpen((open) => !open)}
              >
                {exerciseOpen ? 'Kapat' : '+ Egzersiz'}
              </button>
            </div>
            <p className="tracker-subcopy">
              Adımlardan ~{summary.stepBurnedKcal} kcal · Antrenmandan {summary.exerciseBurnedKcal} kcal
            </p>
            <div className="tracker-step-row">
              <span>👣 {habits.adim.toLocaleString('tr-TR')} / 8.000 adım</span>
              <div className="mini-stepper">
                <button type="button" onClick={() => onChangeSteps(-1)} aria-label="Adım azalt">−</button>
                <span>±{stepIncrement}</span>
                <button type="button" onClick={() => onChangeSteps(1)} aria-label="Adım artır">+</button>
              </div>
            </div>

            {exerciseOpen && (
              <div className="exercise-inline-form">
                <select value={selectedExId} onChange={(e) => setSelectedExId(e.target.value)}>
                  {EXERCISE_CATALOG.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.ikon} {ex.ad}
                    </option>
                  ))}
                </select>
                <div className="exercise-inline-form__row">
                  <input
                    type="number"
                    min="5"
                    max="300"
                    value={exerciseMinutes}
                    onChange={(e) => setExerciseMinutes(e.target.value)}
                    aria-label="Egzersiz süresi (dakika)"
                  />
                  <span>dk</span>
                  <button className="primary-button compact-btn" type="button" onClick={handleAddSelectedExercise}>
                    Ekle
                  </button>
                </div>
              </div>
            )}

            {nutrition.egzersizler.length > 0 && (
              <ul className="exercise-mini-list">
                {nutrition.egzersizler.map((ex) => (
                  <li key={ex.id}>
                    <span>{ex.ad} · {ex.sureDk} dk</span>
                    <div>
                      <strong>−{ex.yakilanKcal} kcal</strong>
                      <button
                        className="icon-delete-btn"
                        type="button"
                        onClick={() => onRemoveExercise(ex.id)}
                        aria-label={`${ex.ad} sil`}
                      >
                        ×
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className="tracker-card">
            <div className="tracker-card__head">
              <div>
                <p className="eyebrow">SU TAKİBİ</p>
                <h3>{habits.su} / 8 bardak ({(habits.su * 0.25).toFixed(2)} L)</h3>
              </div>
            </div>
            <div className="water-glasses-row" role="group" aria-label="Su bardakları">
              {Array.from({ length: 8 }, (_, idx) => {
                const glassNumber = idx + 1;
                const filled = habits.su >= glassNumber;
                return (
                  <button
                    key={glassNumber}
                    type="button"
                    className={`water-glass-btn${filled ? ' is-filled' : ''}`}
                    onClick={() => onSetWater(habits.su === glassNumber ? glassNumber - 1 : glassNumber)}
                    aria-label={`${glassNumber}. su bardağı`}
                  >
                    💧
                  </button>
                );
              })}
            </div>
          </article>

          <article className="tracker-card tracker-card--compact">
            <div className="tracker-card__head">
              <div>
                <p className="eyebrow">SEBZE TAKİPÇİSİ</p>
                <h3>{nutrition.sebzePorsiyon} / 3 porsiyon</h3>
              </div>
              <div className="mini-stepper">
                <button type="button" onClick={() => onChangeVeggie(-1)} aria-label="Sebze azalt">−</button>
                <button type="button" onClick={() => onChangeVeggie(1)} aria-label="Sebze artır">+</button>
              </div>
            </div>
            <div className="produce-icons" aria-hidden="true">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={i < nutrition.sebzePorsiyon ? 'is-active' : ''}>🥦</span>
              ))}
            </div>
          </article>

          <article className="tracker-card tracker-card--compact">
            <div className="tracker-card__head">
              <div>
                <p className="eyebrow">MEYVE TAKİPÇİSİ</p>
                <h3>{nutrition.meyvePorsiyon} / 2 porsiyon</h3>
              </div>
              <div className="mini-stepper">
                <button type="button" onClick={() => onChangeFruit(-1)} aria-label="Meyve azalt">−</button>
                <button type="button" onClick={() => onChangeFruit(1)} aria-label="Meyve artır">+</button>
              </div>
            </div>
            <div className="produce-icons" aria-hidden="true">
              {Array.from({ length: 4 }, (_, i) => (
                <span key={i} className={i < nutrition.meyvePorsiyon ? 'is-active' : ''}>🍎</span>
              ))}
            </div>
          </article>

          <article className="tracker-card tracker-card--compact">
            <div className="tracker-card__head">
              <div>
                <p className="eyebrow">GÜNCEL KİLO</p>
                <h3>{nutrition.kiloKg ?? bodyProfile.kiloKg} kg → Hedef {bodyProfile.hedefKiloKg} kg</h3>
              </div>
            </div>
            <div className="weight-checkin-row">
              <input
                type="number"
                step="0.1"
                min="25"
                max="300"
                value={weightDraft}
                onChange={(e) => setWeightDraft(e.target.value)}
                aria-label="Bugünkü kilon (kg)"
              />
              <button
                className="secondary-button compact-btn"
                type="button"
                onClick={() => {
                  const parsed = Number(weightDraft);
                  if (Number.isFinite(parsed) && parsed >= 25 && parsed <= 300) {
                    onUpdateWeight(Math.round(parsed * 10) / 10);
                  }
                }}
              >
                Güncelle
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
