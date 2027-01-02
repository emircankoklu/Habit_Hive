import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FirebaseError } from 'firebase/app';
import type { User } from 'firebase/auth';
import {
  analyzeBehavior,
  createWhatIfScenario,
  getWhatIfScenario,
  listWhatIfScenarios,
  recordWhatIfOutcome,
  startWhatIfExperiment,
} from './cloudFunctions';
import type {
  BehavioralMetricAverages,
  BehavioralProfile,
  WhatIfScenario,
  WhatIfScenarioDetails,
} from './contracts';
import type { SavedDayHistoryItem } from './ProgressTwin';

const suggestedGoals = [5_000, 8_000, 10_000];
const supportedDurations = [7, 14] as const;
const sections = [
  { id: 'twin', label: 'İkizim' },
  { id: 'whatif', label: 'What If?' },
  { id: 'future', label: 'Geleceğim' },
  { id: 'insights', label: 'İçgörüler' },
  { id: 'experiments', label: 'Deneylerim' },
] as const;

type HoneyTwinSection = (typeof sections)[number]['id'];

function errorText(error: unknown): string {
  if (error instanceof FirebaseError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'İşlem tamamlanamadı. Lütfen yeniden dene.';
}

function formatSteps(value: number | null): string {
  return value === null
    ? '—'
    : `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(value)} adım`;
}

function formatDifference(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${new Intl.NumberFormat('tr-TR').format(value)} adım`;
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(timestamp);
}

function dayOrdinal(dayKey: string): number {
  const [year, month, day] = dayKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

function shiftDay(dayKey: string, offset: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

function formatBehaviorValue(
  value: number | null,
  metric: keyof BehavioralMetricAverages,
): string {
  if (value === null) {
    return '—';
  }
  const formatted = new Intl.NumberFormat('tr-TR', {
    maximumFractionDigits: metric === 'adim' ? 0 : 1,
  }).format(value);
  return metric === 'adim' ? `${formatted} adım` : metric === 'su' ? `${formatted} bardak` : `${formatted} öğün`;
}

function formatHistoricalCompletion(rate: number | null, days: number): string {
  return rate === null ? '—' : `${Math.round(rate * days)} / ${days} kayıtlı gün`;
}

function formatBehaviorDelta(
  value: number | null,
  metric: keyof BehavioralMetricAverages,
): string {
  if (value === null) {
    return '—';
  }
  const formatted = formatBehaviorValue(Math.abs(value), metric);
  return value > 0 ? `+${formatted}` : value < 0 ? `−${formatted}` : formatted;
}

function InsightComparison({
  title,
  sufficient,
  firstCount,
  secondCount,
  firstLabel,
  secondLabel,
  values,
  insufficientNote,
}: {
  title: string;
  sufficient: boolean;
  firstCount: number;
  secondCount: number;
  firstLabel: string;
  secondLabel: string;
  values: BehavioralMetricAverages;
  insufficientNote: string;
}) {
  return (
    <article className="what-if-insight-card">
      <h3>{title}</h3>
      {sufficient ? (
        <>
          <p>{firstLabel}: {firstCount} gün · {secondLabel}: {secondCount} gün</p>
          <div className="what-if-insight-values">
            {(['adim', 'su', 'ogun'] as const).map((metric) => (
              <div key={metric}>
                <span>{metric === 'adim' ? 'Adım' : metric === 'su' ? 'Su' : 'Öğün'}</span>
                <strong>{formatBehaviorDelta(values[metric], metric)}</strong>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="feature-note">{insufficientNote}</p>
      )}
    </article>
  );
}

function scenarioSummary(scenario: WhatIfScenarioDetails): WhatIfScenario {
  return {
    id: scenario.id,
    schemaVersion: scenario.schemaVersion,
    type: scenario.type,
    createdAtMs: scenario.createdAtMs,
    stepGoal: scenario.stepGoal,
    durationDays: scenario.durationDays,
    baseline: scenario.baseline,
    comparison: scenario.comparison,
    planDays: scenario.planDays,
    predictionStatus: scenario.predictionStatus,
    experiment: scenario.experiment,
  };
}

function buildSparkBehaviorProfile(
  history: SavedDayHistoryItem[],
  todayKey: string,
): BehavioralProfile {
  const sorted = [...history].sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  const last7 = sorted.slice(-7);
  const last30 = sorted.slice(-30);
  const windowProfile = (items: SavedDayHistoryItem[], expected: number) => {
    const count = items.length;
    const average = (key: 'adim' | 'su') =>
      count > 0 ? Math.round(items.reduce((sum, item) => sum + item[key], 0) / count) : null;
    return {
      kayitliGun: count,
      beklenenGun: expected,
      eksikGun: Math.max(0, expected - count),
      kayitOrani: expected > 0 ? count / expected : 0,
      ortalama: { adim: average('adim'), su: average('su'), ogun: null },
      hedefTamamlama: {
        adim: count > 0 ? items.filter((item) => item.adim >= 8_000).length / count : null,
        su: count > 0 ? items.filter((item) => item.su >= 8).length / count : null,
        ogun: null,
        tumHedefler: count > 0
          ? items.filter((item) => item.adim >= 8_000 && item.su >= 8).length / count
          : null,
      },
    };
  };
  const currentStreak = (() => {
    let streak = 0;
    let cursor = todayKey;
    const keys = new Set(sorted.map((item) => item.dayKey));
    while (keys.has(cursor)) {
      streak += 1;
      const date = new Date(`${cursor}T12:00:00`);
      date.setDate(date.getDate() - 1);
      cursor = date.toISOString().slice(0, 10);
    }
    return streak;
  })();
  return {
    schemaVersion: 1,
    analizGunu: todayKey,
    yeterlilik: {
      durum: last7.length >= 5 || last30.length >= 14 ? 'yeterli' : 'yetersiz',
      gerekli7Gun: 5,
      gerekli30Gun: 14,
      aciklama: 'Spark demo verilerinden yerel profil oluşturuldu.',
    },
    son7Gun: windowProfile(last7, 7),
    son30Gun: windowProfile(last30, 30),
    haftaIciHaftaSonu: {
      durum: 'yetersiz',
      haftaIciGun: 0,
      haftaSonuGun: 0,
      ortalamaFarki: { adim: null, su: null, ogun: null },
    },
    oncekiHaftaDegisimi: {
      durum: 'yetersiz',
      mevcutHaftaKayitliGun: 0,
      oncekiHaftaKayitliGun: 0,
      ortalamaFarki: { adim: null, su: null, ogun: null },
    },
    mevcutSeri: currentStreak,
    egzersizTakibi: { mevcut: false, aciklama: 'Egzersiz geçmişi bu demo verisinde tutulmuyor.' },
    gecersizKayitSayisi: 0,
    gozlemler: last7.length === 0
      ? ['Henüz kaydedilmiş günlük veri yok. İlk günü kaydettiğinde profil oluşmaya başlar.']
      : ['Bu profil Spark demo verilerinden yerel olarak oluşturuldu; sunucu modeli kullanılmadı.'],
  };
}

export default function HoneyTwin({
  user,
  todayKey,
  history = [],
  sparkDemoMode = false,
}: {
  user: User;
  todayKey: string;
  history?: SavedDayHistoryItem[];
  sparkDemoMode?: boolean;
}) {
  const [stepGoal, setStepGoal] = useState(8_000);
  const [durationDays, setDurationDays] = useState<7 | 14>(7);
  const [scenarios, setScenarios] = useState<WhatIfScenario[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<WhatIfScenarioDetails | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<HoneyTwinSection>('twin');
  const [behaviorProfile, setBehaviorProfile] = useState<BehavioralProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setProfileLoading(true);
    void listWhatIfScenarios()
      .then((items) => {
        if (active) {
          setScenarios(items);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(errorText(loadError));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    void (sparkDemoMode
      ? Promise.resolve(buildSparkBehaviorProfile(history, todayKey))
      : analyzeBehavior())
      .then((profile) => {
        if (active) {
          setBehaviorProfile(profile);
          setProfileError('');
        }
      })
      .catch((analysisError: unknown) => {
        if (active) {
          setProfileError(errorText(analysisError));
        }
      })
      .finally(() => {
        if (active) {
          setProfileLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [history, sparkDemoMode, todayKey, user.uid]);

  const comparedScenarios = useMemo(
    () => compareIds
      .map((id) => scenarios.find((scenario) => scenario.id === id))
      .filter((scenario): scenario is WhatIfScenario => scenario !== undefined),
    [compareIds, scenarios],
  );

  async function createScenario(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const scenario = await createWhatIfScenario(stepGoal, durationDays);
      setScenarios((current) => [scenarioSummary(scenario), ...current]);
      setSelectedScenario(scenario);
    } catch (createError) {
      setError(errorText(createError));
    } finally {
      setBusy(false);
    }
  }

  async function openScenario(id: string) {
    setBusy(true);
    setError('');
    try {
      setSelectedScenario(await getWhatIfScenario(id));
    } catch (openError) {
      setError(errorText(openError));
    } finally {
      setBusy(false);
    }
  }

  async function beginExperiment() {
    if (!selectedScenario) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const scenario = await startWhatIfExperiment(selectedScenario.id);
      setSelectedScenario(scenario);
      setScenarios((current) => current.map((item) =>
        item.id === scenario.id ? scenarioSummary(scenario) : item,
      ));
    } catch (startError) {
      setError(errorText(startError));
    } finally {
      setBusy(false);
    }
  }

  async function saveActualOutcome(dayIndex: number) {
    if (!selectedScenario) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await recordWhatIfOutcome(selectedScenario.id, dayIndex);
      setSelectedScenario(result.scenario);
      setScenarios((current) => current.map((item) =>
        item.id === result.scenario.id ? scenarioSummary(result.scenario) : item,
      ));
    } catch (outcomeError) {
      setError(errorText(outcomeError));
    } finally {
      setBusy(false);
    }
  }

  function toggleComparison(id: string, selected: boolean) {
    setCompareIds((current) => {
      if (selected) {
        return current.length < 2 && !current.includes(id) ? [...current, id] : current;
      }
      return current.filter((item) => item !== id);
    });
  }

  const experiment = selectedScenario?.experiment ?? null;
  const activeExperiments = scenarios.filter((scenario) => scenario.experiment !== null);
  const currentGoal = selectedScenario?.baseline.stepGoal ?? 8_000;
  const chartMaximum = selectedScenario
    ? Math.max(currentGoal, selectedScenario.stepGoal)
    : currentGoal;

  return (
    <section className="what-if-page honey-twin-page" aria-labelledby="honey-twin-title">
      <header className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">🐝</span>
        <div>
          <p className="eyebrow">KİŞİSEL ALIŞKANLIK İKİZİN</p>
          <h1 id="honey-twin-title">HoneyTwin</h1>
          <p>Alışkanlık geçmişini gör, varsayımsal hedef planlarını karşılaştır.</p>
        </div>
      </header>

      <nav className="honey-twin-tabs" aria-label="HoneyTwin bölümleri" role="tablist">
        {sections.map((section) => (
          <button
            aria-controls="honey-twin-panel"
            aria-selected={activeSection === section.id}
            className={activeSection === section.id ? 'is-active' : ''}
            id={`honey-twin-tab-${section.id}`}
            key={section.id}
            onClick={() => setActiveSection(section.id)}
            role="tab"
            type="button"
          >
            {section.label}
          </button>
        ))}
      </nav>

      <div
        aria-labelledby={`honey-twin-tab-${activeSection}`}
        className="honey-twin-panel"
        id="honey-twin-panel"
        role="tabpanel"
        tabIndex={0}
      >
        {error && <p className="what-if-error" role="alert">{error}</p>}

        {activeSection === 'twin' && (
          <section className="what-if-card" aria-labelledby="my-twin-title">
            <div className="what-if-section-heading">
              <div>
                <p className="eyebrow">MY TWIN</p>
                <h2 id="my-twin-title">Alışkanlık profilin</h2>
              </div>
              {behaviorProfile && (
                <span className="plan-source">
                  Veri {behaviorProfile.yeterlilik.durum === 'yeterli' ? 'yeterli' : 'yetersiz'}
                </span>
              )}
            </div>
            {profileLoading ? (
              <p className="feature-note">Davranış profilin analiz ediliyor…</p>
            ) : profileError ? (
              <p className="what-if-error" role="alert">{profileError}</p>
            ) : behaviorProfile ? (
              <>
                <p className="what-if-disclaimer">{behaviorProfile.yeterlilik.aciklama}</p>
                <div className="what-if-metrics">
                  <div>
                    <span>Son analiz günü</span>
                    <strong>{behaviorProfile.analizGunu}</strong>
                  </div>
                  <div>
                    <span>Mevcut günlük seri</span>
                    <strong>{behaviorProfile.mevcutSeri === null ? '—' : `${behaviorProfile.mevcutSeri} gün`}</strong>
                  </div>
                  <div>
                    <span>Son 7 gün adım ortalaması</span>
                    <strong>{formatBehaviorValue(behaviorProfile.son7Gun.ortalama.adim, 'adim')}</strong>
                    <small>{behaviorProfile.son7Gun.kayitliGun} / 7 kayıtlı gün</small>
                  </div>
                  <div>
                    <span>Son 30 gün adım ortalaması</span>
                    <strong>{formatBehaviorValue(behaviorProfile.son30Gun.ortalama.adim, 'adim')}</strong>
                    <small>{behaviorProfile.son30Gun.kayitliGun} / 30 kayıtlı gün</small>
                  </div>
                  <div>
                    <span>Son 7 gün su ortalaması</span>
                    <strong>{formatBehaviorValue(behaviorProfile.son7Gun.ortalama.su, 'su')}</strong>
                  </div>
                  <div>
                    <span>Son 7 gün öğün ortalaması</span>
                    <strong>{formatBehaviorValue(behaviorProfile.son7Gun.ortalama.ogun, 'ogun')}</strong>
                  </div>
                </div>
                <div className="what-if-plan">
                  <h3>Öğrenilen alışkanlıklar</h3>
                  {behaviorProfile.gozlemler.length > 0 ? (
                    <ul className="honey-twin-observations">
                      {behaviorProfile.gozlemler.map((observation) => (
                        <li key={observation}>{observation}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="feature-note">Kişisel örüntüleri göstermek için daha fazla kayıt gerekiyor.</p>
                  )}
                  <p className="feature-note">{behaviorProfile.egzersizTakibi.aciklama}</p>
                </div>
              </>
            ) : (
              <p className="feature-note">Davranış profili şu anda yüklenemedi.</p>
            )}
          </section>
        )}

        {activeSection === 'whatif' && (
          <>
      <section className="what-if-card" aria-labelledby="scenario-form-title">
        <div>
          <p className="eyebrow">VARSAYIMSAL PLAN</p>
          <h2 id="scenario-form-title">Bir adım hedefi seç</h2>
        </div>
        <form className="what-if-form" onSubmit={(event) => void createScenario(event)}>
          <div className="what-if-presets" aria-label="Önerilen adım hedefleri">
            {suggestedGoals.map((goal) => (
              <button
                aria-pressed={stepGoal === goal}
                className={`what-if-preset${stepGoal === goal ? ' is-selected' : ''}`}
                key={goal}
                onClick={() => setStepGoal(goal)}
                type="button"
              >
                {new Intl.NumberFormat('tr-TR').format(goal)}
              </button>
            ))}
          </div>
          <label className="what-if-field">
            Günlük adım hedefi
            <input
              max={100_000}
              min={1}
              onChange={(event) => setStepGoal(Number(event.target.value))}
              required
              step={1}
              type="number"
              value={stepGoal}
            />
          </label>
          <fieldset className="what-if-duration">
            <legend>Plan süresi</legend>
            {supportedDurations.map((days) => (
              <button
                aria-pressed={durationDays === days}
                className={`what-if-preset${durationDays === days ? ' is-selected' : ''}`}
                key={days}
                onClick={() => setDurationDays(days)}
                type="button"
              >
                {days} gün
              </button>
            ))}
          </fieldset>
          <button className="primary-button" disabled={busy || stepGoal < 1} type="submit">
            {busy ? 'Kaydediliyor…' : 'Senaryoyu kaydet'}
          </button>
        </form>
        <p className="what-if-disclaimer">
          Gösterilen farklar kayıtlı geçmişe ve seçtiğin hedefe dayalı aritmetik karşılaştırmalardır.
          Başarı olasılığı veya tahmin içermez.
        </p>
      </section>

      <section className="what-if-card" aria-labelledby="saved-scenarios-title">
        <div className="what-if-section-heading">
          <div>
            <p className="eyebrow">KAYITLI PLANLAR</p>
            <h2 id="saved-scenarios-title">Senaryolarım</h2>
          </div>
          {loading && <span className="plan-source">Yükleniyor…</span>}
        </div>
        {!loading && scenarios.length === 0 ? (
          <p className="feature-note">Henüz senaryo yok. Bir hedef seçip ilk planını kaydedebilirsin.</p>
        ) : (
          <div className="what-if-scenario-list">
            {scenarios.map((scenario) => (
              <article className="what-if-scenario-row" key={scenario.id}>
                <button
                  aria-pressed={selectedScenario?.id === scenario.id}
                  className="what-if-open-button"
                  disabled={busy}
                  onClick={() => void openScenario(scenario.id)}
                  type="button"
                >
                  <strong>
                    {new Intl.NumberFormat('tr-TR').format(scenario.stepGoal)} adım · {scenario.durationDays} gün
                  </strong>
                  <span>{formatDate(scenario.createdAtMs)}</span>
                </button>
                <label className="what-if-compare-check">
                  <input
                    checked={compareIds.includes(scenario.id)}
                    disabled={!compareIds.includes(scenario.id) && compareIds.length >= 2}
                    onChange={(event) => toggleComparison(scenario.id, event.target.checked)}
                    type="checkbox"
                  />
                  Karşılaştır
                </label>
              </article>
            ))}
          </div>
        )}
      </section>

      {comparedScenarios.length === 2 && (
        <section className="what-if-card" aria-labelledby="scenario-comparison-title">
          <p className="eyebrow">İKİ PLAN ARASINDA</p>
          <h2 id="scenario-comparison-title">Sayısal karşılaştırma</h2>
          <div className="what-if-comparison">
            {comparedScenarios.map((scenario) => (
              <div key={scenario.id}>
                <strong>
                  {new Intl.NumberFormat('tr-TR').format(scenario.stepGoal)} adım · {scenario.durationDays} gün
                </strong>
                <span>Plan toplamı: {formatSteps(scenario.comparison.scenarioPlanStepTotal)}</span>
              </div>
            ))}
          </div>
          <p className="what-if-disclaimer">
            Plan toplamı farkı:{' '}
            {formatDifference(
              comparedScenarios[1].comparison.scenarioPlanStepTotal -
                comparedScenarios[0].comparison.scenarioPlanStepTotal,
            )}. Bu bir hedef toplamıdır; gerçekleşecek adım sayısı değildir.
          </p>
        </section>
      )}
          </>
        )}

      {activeSection === 'future' && (
        selectedScenario ? (
          <section className="what-if-card" aria-labelledby="scenario-detail-title">
            <div className="what-if-section-heading">
              <div>
                <p className="eyebrow">VARSAYIMSAL HEDEF PLANI</p>
                <h2 id="scenario-detail-title">
                  {new Intl.NumberFormat('tr-TR').format(selectedScenario.stepGoal)} adım · {selectedScenario.durationDays} gün
                </h2>
              </div>
              <span className="plan-source">Tahmin değil</span>
            </div>
            <p className="what-if-disclaimer">
              Gelecek görünümü seçtiğin hedef planını ve geçmiş ölçümleri karşılaştırır. Gerçekleşecek adımları tahmin etmez.
            </p>
            <div
              aria-label="Mevcut ve seçilen günlük adım hedeflerinin karşılaştırması"
              className="what-if-goal-chart"
              role="img"
            >
              <div className="what-if-goal-row">
                <span>Mevcut hedef</span>
                <div className="what-if-goal-track">
                  <span
                    className="what-if-goal-bar is-baseline"
                    style={{ width: `${(currentGoal / chartMaximum) * 100}%` }}
                  />
                </div>
                <strong>{formatSteps(currentGoal)}</strong>
              </div>
              <div className="what-if-goal-row">
                <span>Seçilen hedef</span>
                <div className="what-if-goal-track">
                  <span
                    className="what-if-goal-bar is-alternative"
                    style={{ width: `${(selectedScenario.stepGoal / chartMaximum) * 100}%` }}
                  />
                </div>
                <strong>{formatSteps(selectedScenario.stepGoal)}</strong>
              </div>
            </div>
            <div className="what-if-metrics">
              <div>
                <span>Günlük hedef farkı</span>
                <strong>{formatDifference(selectedScenario.comparison.dailyGoalDifference)}</strong>
              </div>
              <div>
                <span>{selectedScenario.durationDays} günlük plan hedef toplamı farkı</span>
                <strong>{formatDifference(selectedScenario.comparison.planStepTotalDifference)}</strong>
              </div>
              <div>
                <span>Son 7 gün kayıtlı adım ortalaması</span>
                <strong>{formatSteps(selectedScenario.baseline.averageSteps7d)}</strong>
                <small>{selectedScenario.baseline.recordedDays7d} kayıtlı gün</small>
              </div>
              <div>
                <span>Son 7 günde seçilen eşiğe ulaşan gün</span>
                <strong>
                  {selectedScenario.baseline.historicalDaysAtScenarioGoal7d} / {selectedScenario.baseline.recordedDays7d} kayıtlı gün
                </strong>
                <small>Yalnızca geçmiş ölçüm; gelecek olasılığı değildir.</small>
              </div>
            </div>
            <div className="what-if-plan">
              <h3>{selectedScenario.durationDays} günlük hedef zaman çizelgesi</h3>
              <ol>
                {selectedScenario.planDays.map((day) => (
                  <li key={day.dayIndex}>
                    <span>Gün {day.dayIndex}</span>
                    <strong>{formatSteps(day.stepGoal)}</strong>
                  </li>
                ))}
              </ol>
            </div>
            <p className="feature-note">
              Model belirsizliği hesaplanmıyor; doğrulanmış ve sunulabilir bir tahmin modeli henüz etkin değil.
            </p>
          </section>
        ) : (
          <section className="what-if-card">
            <p className="eyebrow">MY FUTURE</p>
            <h2>Önce bir hedef planı seç</h2>
            <p className="feature-note">Gelecek görünümü yalnızca kaydedilmiş varsayımsal planları karşılaştırır.</p>
            <button
              className="primary-button"
              onClick={() => setActiveSection('whatif')}
              type="button"
            >
              What If? bölümüne git
            </button>
          </section>
        )
      )}

      {activeSection === 'insights' && (
        <section className="what-if-card" aria-labelledby="insights-title">
          <div className="what-if-section-heading">
            <div>
              <p className="eyebrow">TWIN INSIGHTS</p>
              <h2 id="insights-title">Kayıtlardan görülen örüntüler</h2>
            </div>
            {behaviorProfile && (
              <span className="plan-source">
                {behaviorProfile.yeterlilik.durum === 'yeterli' ? 'Veri yeterli' : 'Veri yetersiz'}
              </span>
            )}
          </div>
          {profileLoading ? (
            <p className="feature-note">İçgörüler hazırlanıyor…</p>
          ) : profileError ? (
            <p className="what-if-error" role="alert">{profileError}</p>
          ) : behaviorProfile ? (
            <>
              <p className="what-if-disclaimer">{behaviorProfile.yeterlilik.aciklama}</p>
              {behaviorProfile.gozlemler.length > 0 ? (
                <ul className="honey-twin-observations">
                  {behaviorProfile.gozlemler.map((observation) => (
                    <li key={observation}>{observation}</li>
                  ))}
                </ul>
              ) : (
                <p className="feature-note">Henüz yeterli örüntü oluşmadı; eksik günler sıfır kabul edilmez.</p>
              )}
              <InsightComparison
                title="Hafta sonu − hafta içi ortalama farkı"
                sufficient={behaviorProfile.haftaIciHaftaSonu.durum === 'yeterli'}
                firstCount={behaviorProfile.haftaIciHaftaSonu.haftaIciGun}
                secondCount={behaviorProfile.haftaIciHaftaSonu.haftaSonuGun}
                firstLabel="Hafta içi"
                secondLabel="Hafta sonu"
                values={behaviorProfile.haftaIciHaftaSonu.ortalamaFarki}
                insufficientNote="Hafta içi ve hafta sonu karşılaştırması için yeterli kayıt yok."
              />
              <InsightComparison
                title="Bu hafta − önceki hafta ortalama farkı"
                sufficient={behaviorProfile.oncekiHaftaDegisimi.durum === 'yeterli'}
                firstCount={behaviorProfile.oncekiHaftaDegisimi.oncekiHaftaKayitliGun}
                secondCount={behaviorProfile.oncekiHaftaDegisimi.mevcutHaftaKayitliGun}
                firstLabel="Önceki hafta"
                secondLabel="Bu hafta"
                values={behaviorProfile.oncekiHaftaDegisimi.ortalamaFarki}
                insufficientNote="Haftalık değişim için iki haftada da yeterli kayıt yok."
              />
              <div className="what-if-metrics">
                {(['adim', 'su', 'ogun'] as const).map((metric) => (
                  <div key={metric}>
                    <span>{metric === 'adim' ? 'Adım' : metric === 'su' ? 'Su hedefi' : 'Öğün hedefi'} · son 7 gün</span>
                    <strong>
                      {formatHistoricalCompletion(
                        behaviorProfile.son7Gun.hedefTamamlama[metric],
                        behaviorProfile.son7Gun.kayitliGun,
                      )}
                    </strong>
                  </div>
                ))}
              </div>
              <p className="feature-note">
                Bu bölümlerdeki farklar geçmiş kayıtların özetidir; nedensel sonuç veya gelecek tahmini değildir.
              </p>
            </>
          ) : (
            <p className="feature-note">İçgörüler şu anda yüklenemedi.</p>
          )}
        </section>
      )}

      {activeSection === 'experiments' && (
        <section className="what-if-card" aria-labelledby="experiments-title">
          <div>
            <p className="eyebrow">MY EXPERIMENTS</p>
            <h2 id="experiments-title">Denemelerim</h2>
          </div>
          {activeExperiments.length > 0 ? (
            <div className="what-if-scenario-list">
              {activeExperiments.map((scenario) => (
                <article className="what-if-scenario-row" key={scenario.id}>
                  <button
                    aria-pressed={selectedScenario?.id === scenario.id}
                    className="what-if-open-button"
                    disabled={busy}
                    onClick={() => void openScenario(scenario.id)}
                    type="button"
                  >
                    <strong>
                      {new Intl.NumberFormat('tr-TR').format(scenario.stepGoal)} adım · {scenario.durationDays} gün
                    </strong>
                    <span>Başlangıç: {scenario.experiment?.startDayKey}</span>
                  </button>
                  <span className="plan-source">Deneme başladı</span>
                </article>
              ))}
            </div>
          ) : (
            <p className="feature-note">Henüz başlatılmış bir deneme yok.</p>
          )}

          {selectedScenario && experiment ? (
            <>
              <p className="what-if-disclaimer">
                Gerçekleşen sonuçlar, kaydedilmiş günlük adım verisinden doğrulanır. Model tahmini bulunmadığı için tahmin-gerçek farkı hesaplanmaz.
              </p>
              <ol className="what-if-experiment-days">
                {selectedScenario.planDays.map((day) => {
                  const outcome = selectedScenario.actualOutcomes.find(
                    (item) => item.dayIndex === day.dayIndex,
                  );
                  const canRecordOutcome =
                    dayOrdinal(shiftDay(experiment.startDayKey, day.dayIndex - 1)) <= dayOrdinal(todayKey);
                  return (
                    <li key={day.dayIndex}>
                      <span>Gün {day.dayIndex}</span>
                      <strong>{formatSteps(day.stepGoal)}</strong>
                      {outcome ? (
                        <span className="what-if-outcome">
                          Gerçekleşen: {outcome.stepCompleted ? 'hedefe ulaşıldı' : 'hedefe ulaşılamadı'}
                        </span>
                      ) : canRecordOutcome ? (
                        <button
                          className="what-if-record-button"
                          disabled={busy}
                          onClick={() => void saveActualOutcome(day.dayIndex)}
                          type="button"
                        >
                          Günlük kaydı doğrula
                        </button>
                      ) : (
                        <span className="what-if-experiment-pending">Henüz başlamadı</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          ) : selectedScenario ? (
            <>
              <p className="feature-note">Seçili plan henüz denenmedi. Gerçek günlük kayıtları sonradan karşılaştırılmak üzere deneyde saklanır.</p>
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => void beginExperiment()}
                type="button"
              >
                Planı denemeye başla
              </button>
            </>
          ) : scenarios.length > 0 ? (
            <p className="feature-note">Bir senaryoyu açıp denemeyi başlat; günlük sonuçlar yalnızca HabitHive kayıtlarından eklenir.</p>
          ) : (
            <button
              className="primary-button"
              onClick={() => setActiveSection('whatif')}
              type="button"
            >
              İlk planı oluştur
            </button>
          )}
        </section>
      )}
      </div>
    </section>
  );
}
