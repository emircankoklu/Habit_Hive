import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FirebaseError } from 'firebase/app';
import type { User } from 'firebase/auth';
import {
  createWhatIfScenario,
  getWhatIfScenario,
  listWhatIfScenarios,
  recordWhatIfOutcome,
  startWhatIfExperiment,
} from './cloudFunctions';
import type { WhatIfScenario, WhatIfScenarioDetails } from './contracts';

const suggestedGoals = [5_000, 8_000, 10_000];
const supportedDurations = [7, 14] as const;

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

export default function HoneyTwin({ user, todayKey }: { user: User; todayKey: string }) {
  const [stepGoal, setStepGoal] = useState(8_000);
  const [durationDays, setDurationDays] = useState<7 | 14>(7);
  const [scenarios, setScenarios] = useState<WhatIfScenario[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<WhatIfScenarioDetails | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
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
    return () => {
      active = false;
    };
  }, [user.uid]);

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
  const experimentDayIndex = experiment
    ? dayOrdinal(todayKey) - dayOrdinal(experiment.startDayKey) + 1
    : null;
  const todayOutcome = experimentDayIndex === null
    ? undefined
    : selectedScenario?.actualOutcomes.find(
        (outcome) => outcome.dayIndex === experimentDayIndex,
      );

  return (
    <section className="what-if-page" aria-labelledby="what-if-title">
      <header className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">🐝</span>
        <div>
          <p className="eyebrow">HONEYTWIN · WHAT IF?</p>
          <h1 id="what-if-title">Kendi rutinini planla</h1>
          <p>Hedefleri ve plan toplamlarını karşılaştır; bu ekran gelecek tahmini yapmaz.</p>
        </div>
      </header>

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

      {error && <p className="what-if-error" role="alert">{error}</p>}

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

      {selectedScenario && (
        <section className="what-if-card" aria-labelledby="scenario-detail-title">
          <div className="what-if-section-heading">
            <div>
              <p className="eyebrow">GEÇMİŞE GÖRE KARŞILAŞTIRMA</p>
              <h2 id="scenario-detail-title">
                {new Intl.NumberFormat('tr-TR').format(selectedScenario.stepGoal)} adım · {selectedScenario.durationDays} gün
              </h2>
            </div>
            <span className="plan-source">Tahmin değil</span>
          </div>
          <div className="what-if-metrics">
            <div>
              <span>Mevcut günlük hedef</span>
              <strong>{formatSteps(selectedScenario.baseline.stepGoal)}</strong>
            </div>
            <div>
              <span>Seçilen günlük hedef</span>
              <strong>{formatSteps(selectedScenario.stepGoal)}</strong>
            </div>
            <div>
              <span>Günlük hedef farkı</span>
              <strong>{formatDifference(selectedScenario.comparison.dailyGoalDifference)}</strong>
            </div>
            <div>
              <span>Plan hedef toplamı farkı</span>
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
              <small>Geçmiş ölçüm; gelecek olasılığı değildir.</small>
            </div>
          </div>

          <div className="what-if-plan">
            <h3>{selectedScenario.durationDays} günlük hedef planı</h3>
            <ol>
              {selectedScenario.planDays.map((day) => (
                <li key={day.dayIndex}>
                  <span>Gün {day.dayIndex}</span>
                  <strong>{formatSteps(day.stepGoal)}</strong>
                  {selectedScenario.actualOutcomes.some((outcome) => outcome.dayIndex === day.dayIndex) && (
                    <span className="what-if-outcome">
                      {selectedScenario.actualOutcomes.find((outcome) => outcome.dayIndex === day.dayIndex)
                        ?.stepCompleted
                        ? 'Gerçekleşen: hedefe ulaşıldı'
                        : 'Gerçekleşen: hedefe ulaşılamadı'}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>

          {experiment ? (
            <div className="what-if-experiment">
              <p className="feature-note">
                Deneme {experiment.startDayKey} tarihinde başlatıldı. Günlük sonuçlar mevcut HabitHive kayıtlarından doğrulanır.
              </p>
              {experimentDayIndex !== null &&
                experimentDayIndex >= 1 &&
                experimentDayIndex <= selectedScenario.durationDays &&
                !todayOutcome && (
                  <button
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => void saveActualOutcome(experimentDayIndex)}
                    type="button"
                  >
                    Bugünün gerçek sonucunu kaydet
                  </button>
                )}
              {todayOutcome && (
                <p className="what-if-outcome" role="status">
                  Bugünkü kayıt: {todayOutcome.stepCompleted ? 'hedefe ulaşıldı' : 'hedefe ulaşılamadı'}.
                </p>
              )}
            </div>
          ) : (
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => void beginExperiment()}
              type="button"
            >
              Planı denemeye başla
            </button>
          )}
        </section>
      )}
    </section>
  );
}
