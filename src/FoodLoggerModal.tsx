import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { FoodEntry, MealType } from './contracts';
import {
  lookupBarcode,
  READY_MEALS,
  readyMealToFoodEntry,
  type BarcodeProductResult,
  type ReadyMealItem,
} from './foodCatalog';
import {
  analyzeFoodWithGemini,
  fileToBase64,
  getActiveGeminiKeyCount,
  type AnalyzedFoodResult,
} from './geminiService';
import { MEAL_META } from './nutrition';

type LoggerTab = 'ai' | 'ready' | 'quick' | 'barcode';

declare class BarcodeDetector {
  constructor(options?: { formats?: string[] });
  detect(source: HTMLVideoElement | ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

export function FoodLoggerModal({
  initialMeal,
  initialTab = 'ai',
  onClose,
  onAddFood,
  onOpenGeminiSettings,
}: {
  initialMeal: MealType;
  initialTab?: LoggerTab;
  onClose: () => void;
  onAddFood: (entry: FoodEntry) => void;
  onOpenGeminiSettings: () => void;
}) {
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [tab, setTab] = useState<LoggerTab>(initialTab);

  // AI Track state
  const [aiQuery, setAiQuery] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<AnalyzedFoodResult | null>(null);
  const [aiMultiplier, setAiMultiplier] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Ready Meals state
  const [readySearch, setReadySearch] = useState('');
  const [selectedReady, setSelectedReady] = useState<ReadyMealItem | null>(null);

  // Quick Track state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCalories, setQuickCalories] = useState('');
  const [quickCarbs, setQuickCarbs] = useState('');
  const [quickProtein, setQuickProtein] = useState('');
  const [quickFat, setQuickFat] = useState('');
  const [quickError, setQuickError] = useState('');

  // Barcode state
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeBusy, setBarcodeBusy] = useState(false);
  const [barcodeError, setBarcodeError] = useState('');
  const [barcodeResult, setBarcodeResult] = useState<BarcodeProductResult | null>(null);
  const [barcodeAiReport, setBarcodeAiReport] = useState<AnalyzedFoodResult | null>(null);
  const [barcodeAiError, setBarcodeAiError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const barcodePhotoRef = useRef<HTMLInputElement | null>(null);

  const keyCount = getActiveGeminiKeyCount();

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      stopCamera();
    };
  }, []);

  function stopCamera() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function handleAiAnalyzeText(event?: FormEvent) {
    event?.preventDefault();
    if (!aiQuery.trim()) {
      return;
    }
    setAiBusy(true);
    setAiError('');
    setAiResult(null);
    try {
      const result = await analyzeFoodWithGemini({ text: aiQuery, mealType: meal });
      setAiResult(result);
      setAiMultiplier(1);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'AI analizi yapılamadı.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleAiPhotoSelected(file: File) {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(URL.createObjectURL(file));
    setAiBusy(true);
    setAiError('');
    setAiResult(null);
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const result = await analyzeFoodWithGemini({
        text: aiQuery.trim() || undefined,
        imageBase64: base64,
        mimeType,
        mealType: meal,
      });
      setAiResult(result);
      setAiMultiplier(1);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Fotoğraf analiz edilemedi.');
    } finally {
      setAiBusy(false);
    }
  }

  function confirmAiResult() {
    if (!aiResult) {
      return;
    }
    const factor = aiMultiplier;
    onAddFood({
      id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ad: factor === 1 ? aiResult.ad : `${aiResult.ad} (${factor}x)`,
      ogun: meal,
      porsiyon: aiResult.porsiyon,
      kalori: Math.round(aiResult.kalori * factor),
      karb: Math.round(aiResult.karb * factor),
      protein: Math.round(aiResult.protein * factor),
      yag: Math.round(aiResult.yag * factor),
      lif: Math.round(aiResult.lif * factor),
      kaynak: 'ai',
      saglikPuani: aiResult.saglikPuani,
      degerlendirme: aiResult.degerlendirme,
      eklenmeZamani: Date.now(),
    });
    onClose();
  }

  function submitQuickTrack(event: FormEvent) {
    event.preventDefault();
    const title = quickTitle.trim();
    const kcal = Math.round(Number(quickCalories));
    if (!title || !Number.isFinite(kcal) || kcal <= 0 || kcal > 5000) {
      setQuickError('Yemek adını ve 1–5000 arası kalori değerini gir.');
      return;
    }
    const carbs = Math.max(0, Math.round(Number(quickCarbs) || 0));
    const protein = Math.max(0, Math.round(Number(quickProtein) || 0));
    const fat = Math.max(0, Math.round(Number(quickFat) || 0));
    onAddFood({
      id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ad: title,
      ogun: meal,
      porsiyon: '1 porsiyon',
      kalori: kcal,
      karb: carbs,
      protein,
      yag: fat,
      lif: 0,
      kaynak: 'hizli',
      eklenmeZamani: Date.now(),
    });
    onClose();
  }

  async function searchBarcode(codeOverride?: string) {
    const code = (codeOverride ?? barcodeInput).replace(/[^0-9]/g, '').trim();
    if (code.length < 6) {
      setBarcodeError('Geçerli bir barkod numarası gir (en az 6 rakam).');
      return;
    }
    setBarcodeBusy(true);
    setBarcodeError('');
    setBarcodeResult(null);
    setBarcodeAiReport(null);
    setBarcodeAiError('');
    try {
      const result = await lookupBarcode(code);
      setBarcodeResult(result);
      if (result.found && keyCount > 0) {
        try {
          const report = await analyzeFoodWithGemini({
            text:
              `Barkod ${result.barcode} ürününü incele. Barkod veritabanından gelen bilgiler: ` +
              `${result.name}, marka ${result.brand ?? 'belirsiz'}, porsiyon ${result.servingLabel}, ` +
              `${result.kalori} kcal, K:${result.karb}g P:${result.protein}g Y:${result.yag}g L:${result.lif}g. ` +
              'Bu gerçek barkod verilerini kullan. Ürün yiyecek değilse veya güvenilir ürün adı yoksa ad alanını "Yenilmez ürün" yap ve kalori 0 ver. ' +
              'Tahmin üretme; eksik veri varsa bunu değerlendirmede belirt.',
            mealType: meal,
          });
          setBarcodeAiReport(report);
        } catch (error) {
          setBarcodeAiError(error instanceof Error ? error.message : 'AI ürün raporu oluşturulamadı.');
        }
      }
    } catch (error) {
      setBarcodeError(error instanceof Error ? error.message : 'Barkod sorgusu başarısız oldu.');
    } finally {
      setBarcodeBusy(false);
    }
  }

  async function startLiveBarcodeScanner() {
    setBarcodeError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setBarcodeError('Bu cihazda canlı kamera akışı desteklenmiyor; barkodu yazabilir veya etiket fotoğrafı çekebilirsin.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        if (typeof BarcodeDetector === 'undefined') {
          setBarcodeError(
            'Canlı barkod algılayıcı bu tarayıcıda yok; etiket fotoğrafı çekebilir veya barkod numarasını girebilirsin.',
          );
          return;
        }

        const detector = new BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
        });

        const scanFrame = async () => {
          if (!streamRef.current || !videoRef.current) {
            return;
          }
          try {
            const codes = await detector.detect(videoRef.current);
            const foundCode = codes.find((c) => c.rawValue)?.rawValue;
            if (foundCode) {
              setBarcodeInput(foundCode);
              stopCamera();
              void searchBarcode(foundCode);
              return;
            }
          } catch {
            // Continue scanning frames.
          }
          if (streamRef.current) {
            window.setTimeout(() => void scanFrame(), 400);
          }
        };
        void scanFrame();
      }, 100);
    } catch {
      setBarcodeError('Kamera izni verilmedi. Barkod numarasını elle girebilir veya fotoğraf yükleyebilirsin.');
    }
  }

  async function handleBarcodePhoto(file: File) {
    setBarcodeBusy(true);
    setBarcodeError('');
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const ai = await analyzeFoodWithGemini({
        text: 'Bu ürün ambalajındaki barkod numarasını veya besin değerleri tablosunu oku.',
        imageBase64: base64,
        mimeType,
        mealType: meal,
      });
      if (ai.detectedBarcode) {
        setBarcodeInput(ai.detectedBarcode);
        await searchBarcode(ai.detectedBarcode);
        return;
      }
      setTab('ai');
      setAiResult(ai);
    } catch (error) {
      setBarcodeError(error instanceof Error ? error.message : 'Etiket/barkod fotoğrafı okunamadı.');
    } finally {
      setBarcodeBusy(false);
    }
  }

  const filteredReadyMeals = READY_MEALS.filter((item) => {
    const matchesMeal = readySearch.trim().length > 0 || item.ogun === meal;
    const q = readySearch.trim().toLocaleLowerCase('tr-TR');
    const matchesQuery =
      !q ||
      item.ad.toLocaleLowerCase('tr-TR').includes(q) ||
      item.kategori.toLocaleLowerCase('tr-TR').includes(q) ||
      item.malzemeler.some((m) => m.toLocaleLowerCase('tr-TR').includes(q));
    return matchesMeal && matchesQuery;
  });

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          stopCamera();
          onClose();
        }
      }}
    >
      <section className="food-logger-dialog" role="dialog" aria-modal="true" aria-label="Öğün ekle">
        <header className="food-logger-dialog__head">
          <div>
            <p className="eyebrow">ÖĞÜN EKLE</p>
            <div className="meal-selector-pills">
              {(['sabah', 'ogle', 'aksam', 'atistirmalik'] as MealType[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={
                    barcodeAiReport?.ad.toLocaleLowerCase('tr-TR').includes('yenilmez') ||
                    (barcodeAiReport?.kalori === 0 && barcodeAiReport.ad.toLocaleLowerCase('tr-TR').includes('yenilmez'))
                  }
                  className={meal === item ? 'is-selected' : ''}
                  onClick={() => setMeal(item)}
                >
                  {MEAL_META[item].icon} {MEAL_META[item].label}
                </button>
              ))}
            </div>
          </div>
          {barcodeAiReport && (
            <div className="barcode-ai-report">
              <p className="eyebrow">AI ÜRÜN RAPORU</p>
              <h4>{barcodeAiReport.ad}</h4>
              <p>{barcodeAiReport.degerlendirme}</p>
              <span>Sağlık puanı: <strong>{barcodeAiReport.saglikPuani}/5</strong></span>
              {barcodeAiReport.ad.toLocaleLowerCase('tr-TR').includes('yenilmez') && (
                <p className="form-error" role="alert">
                  AI bu barkodu yenilmez/uygunsuz ürün olarak işaretledi. Öğüne ekleme engellendi.
                </p>
              )}
            </div>
          )}
          {!keyCount && (
            <p className="field-hint">AI raporu için Profil → Gemini API anahtarlarını ekle.</p>
          )}
          {barcodeAiError && <p className="form-error" role="alert">{barcodeAiError}</p>}
          <button
            className="dialog-close"
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Kapat"
          >
            ×
          </button>
        </header>

        <div className="logger-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ai'}
            className={tab === 'ai' ? 'is-active' : ''}
            onClick={() => {
              stopCamera();
              setTab('ai');
            }}
          >
            ✨ AI Takip
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ready'}
            className={tab === 'ready' ? 'is-active' : ''}
            onClick={() => {
              stopCamera();
              setTab('ready');
            }}
          >
            🥗 Hazır Yemekler
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'quick'}
            className={tab === 'quick' ? 'is-active' : ''}
            onClick={() => {
              stopCamera();
              setTab('quick');
            }}
          >
            ⚡ Quick Track
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'barcode'}
            className={tab === 'barcode' ? 'is-active' : ''}
            onClick={() => setTab('barcode')}
          >
            📷 Barkod
          </button>
        </div>

        <div className="logger-body">
          {tab === 'ai' && (
            <div className="logger-ai-pane">
              {keyCount === 0 && (
                <div className="gemini-missing-banner">
                  <span>Gemini API anahtarı henüz girilmemiş.</span>
                  <button type="button" onClick={() => { onClose(); onOpenGeminiSettings(); }}>
                    Anahtar Ekle
                  </button>
                </div>
              )}

              <form className="ai-input-card" onSubmit={(e) => void handleAiAnalyzeText(e)}>
                <label>
                  Ne yedin? (Doğal dil veya fotoğraf)
                  <textarea
                    rows={2}
                    placeholder="Örn: 2 haşlanmış yumurta, 1 dilim tam buğday ekmek, 5 zeytin ve domates"
                    value={aiQuery}
                    onChange={(e) => setAiQuery(e.target.value)}
                  />
                </label>
                <div className="ai-input-card__actions">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleAiPhotoSelected(file);
                      }
                    }}
                  />
                  <button
                    className="secondary-button compact-btn"
                    type="button"
                    disabled={aiBusy}
                    onClick={() => photoInputRef.current?.click()}
                  >
                    📸 Fotoğraf Çek / Seç
                  </button>
                  <button
                    className="primary-button compact-btn"
                    type="submit"
                    disabled={aiBusy || !aiQuery.trim()}
                  >
                    {aiBusy ? 'Analiz ediliyor…' : '✨ Hesapla'}
                  </button>
                </div>
              </form>

              <div className="ai-quick-chips">
                {[
                  '2 yumurtalı menemen ve 1 dilim ekmek',
                  '150 g ızgara tavuk, bulgur pilavı ve salata',
                  '1 kase mercimek çorbası ve yoğurt',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setAiQuery(sample)}
                  >
                    {sample}
                  </button>
                ))}
              </div>

              {previewUrl && (
                <div className="ai-photo-preview">
                  <img src={previewUrl} alt="Seçilen yemek" />
                </div>
              )}

              {aiError && <p className="form-error" role="alert">{aiError}</p>}

              {aiResult && (
                <article className="ai-result-card">
                  <div className="ai-result-card__head">
                    <div>
                      <span className="food-rating-pill">
                        ⭐ {aiResult.saglikPuani}/5 Besin Skoru
                      </span>
                      <h3>{aiResult.ad}</h3>
                      <p>{aiResult.porsiyon}</p>
                    </div>
                    <strong className="ai-result-kcal">
                      {Math.round(aiResult.kalori * aiMultiplier)} kcal
                    </strong>
                  </div>

                  <div className="ai-macro-pills">
                    <span>Karb: <strong>{Math.round(aiResult.karb * aiMultiplier)} g</strong></span>
                    <span>Protein: <strong>{Math.round(aiResult.protein * aiMultiplier)} g</strong></span>
                    <span>Yağ: <strong>{Math.round(aiResult.yag * aiMultiplier)} g</strong></span>
                    <span>Lif: <strong>{Math.round(aiResult.lif * aiMultiplier)} g</strong></span>
                  </div>

                  <p className="ai-result-note">{aiResult.degerlendirme}</p>

                  <div className="portion-row">
                    <span>Porsiyon:</span>
                    {[0.5, 1, 1.5, 2].map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        className={aiMultiplier === mult ? 'is-active' : ''}
                        onClick={() => setAiMultiplier(mult)}
                      >
                        {mult}x
                      </button>
                    ))}
                  </div>

                  <button className="primary-button form-submit" type="button" onClick={confirmAiResult}>
                    {MEAL_META[meal].label} Öğününe Ekle
                  </button>
                </article>
              )}
            </div>
          )}

          {tab === 'ready' && (
            <div className="logger-ready-pane">
              <input
                className="ready-search-input"
                type="search"
                placeholder="Yemek, tarif veya malzeme ara…"
                value={readySearch}
                onChange={(e) => setReadySearch(e.target.value)}
              />

              {selectedReady ? (
                <article className="ready-detail-card">
                  <button
                    className="secondary-button compact-btn"
                    type="button"
                    onClick={() => setSelectedReady(null)}
                  >
                    ← Listeye dön
                  </button>
                  <h3>{selectedReady.ad}</h3>
                  <p className="ready-detail-meta">
                    {selectedReady.porsiyon} · ⏱ {selectedReady.hazirlikDk} dk · <strong>{selectedReady.kalori} kcal</strong>
                  </p>
                  <div className="ai-macro-pills">
                    <span>Karb: <strong>{selectedReady.karb} g</strong></span>
                    <span>Protein: <strong>{selectedReady.protein} g</strong></span>
                    <span>Yağ: <strong>{selectedReady.yag} g</strong></span>
                    <span>Lif: <strong>{selectedReady.lif} g</strong></span>
                  </div>
                  <div className="ready-ingredients">
                    <strong>Malzemeler:</strong>
                    <ul>
                      {selectedReady.malzemeler.map((ing) => (
                        <li key={ing}>{ing}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    className="primary-button form-submit"
                    type="button"
                    onClick={() => {
                      onAddFood(readyMealToFoodEntry(selectedReady, meal));
                      onClose();
                    }}
                  >
                    {MEAL_META[meal].label} Öğününe Ekle
                  </button>
                </article>
              ) : (
                <div className="ready-meal-list">
                  {filteredReadyMeals.map((item) => (
                    <article className="ready-meal-row" key={item.id}>
                      <div
                        className="ready-meal-row__copy"
                        onClick={() => setSelectedReady(item)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') setSelectedReady(item);
                        }}
                      >
                        <span className="ready-meal-tag">{item.kategori}</span>
                        <strong>{item.ad}</strong>
                        <p>
                          {item.kalori} kcal · K:{item.karb}g P:{item.protein}g Y:{item.yag}g
                        </p>
                      </div>
                      <button
                        className="meal-add-btn"
                        type="button"
                        aria-label={`${item.ad} ekle`}
                        onClick={() => {
                          onAddFood(readyMealToFoodEntry(item, meal));
                          onClose();
                        }}
                      >
                        +
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'quick' && (
            <form className="quick-track-form" onSubmit={submitQuickTrack}>
              <label>
                Yemek / Ürün Adı
                <input
                  required
                  maxLength={80}
                  placeholder="Örn: Tam buğday tost"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                />
              </label>
              <label>
                Kalori (kcal)
                <input
                  required
                  type="number"
                  min="0"
                  max="5000"
                  inputMode="numeric"
                  placeholder="Örn: 285"
                  value={quickCalories}
                  onChange={(e) => setQuickCalories(e.target.value)}
                />
              </label>
              <div className="quick-macros-row">
                <label>
                  Karb (g)
                  <input
                    type="number"
                    min="0"
                    max="500"
                    inputMode="numeric"
                    placeholder="25"
                    value={quickCarbs}
                    onChange={(e) => setQuickCarbs(e.target.value)}
                  />
                </label>
                <label>
                  Protein (g)
                  <input
                    type="number"
                    min="0"
                    max="500"
                    inputMode="numeric"
                    placeholder="12"
                    value={quickProtein}
                    onChange={(e) => setQuickProtein(e.target.value)}
                  />
                </label>
                <label>
                  Yağ (g)
                  <input
                    type="number"
                    min="0"
                    max="500"
                    inputMode="numeric"
                    placeholder="8"
                    value={quickFat}
                    onChange={(e) => setQuickFat(e.target.value)}
                  />
                </label>
              </div>
              {quickError && <p className="form-error" role="alert">{quickError}</p>}
              <button className="primary-button form-submit" type="submit">
                {MEAL_META[meal].label} Öğününe Kaydet
              </button>
            </form>
          )}

          {tab === 'barcode' && (
            <div className="logger-barcode-pane">
              <div className="barcode-actions-row">
                <button
                  className="primary-button compact-btn"
                  type="button"
                  onClick={() => (cameraActive ? stopCamera() : void startLiveBarcodeScanner())}
                >
                  {cameraActive ? 'Kamerayı Durdur' : '📷 Canlı Barkod Tara'}
                </button>
                <input
                  ref={barcodePhotoRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleBarcodePhoto(file);
                  }}
                />
                <button
                  className="secondary-button compact-btn"
                  type="button"
                  onClick={() => barcodePhotoRef.current?.click()}
                >
                  🏷️ Etiket Fotoğrafı
                </button>
              </div>

              {cameraActive && (
                <div className="barcode-camera-box">
                  <video ref={videoRef} playsInline muted />
                  <div className="barcode-reticle" aria-hidden="true" />
                </div>
              )}

              <div className="barcode-manual-row">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Barkod numarası gir (ör. 8690504016120)"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                />
                <button
                  className="primary-button compact-btn"
                  type="button"
                  disabled={barcodeBusy}
                  onClick={() => void searchBarcode()}
                >
                  {barcodeBusy ? 'Aranıyor…' : 'Ara'}
                </button>
              </div>

              {barcodeError && <p className="form-error" role="alert">{barcodeError}</p>}

              {barcodeResult && (
                barcodeResult.found ? (
                  <article className="ai-result-card">
                    <div className="ai-result-card__head">
                      <div>
                        <span className="food-rating-pill">Barkod #{barcodeResult.barcode}</span>
                        <h3>{barcodeResult.name}</h3>
                        <p>{barcodeResult.servingLabel}</p>
                      </div>
                      <strong className="ai-result-kcal">{barcodeResult.kalori} kcal</strong>
                    </div>
                    <div className="ai-macro-pills">
                      <span>Karb: <strong>{barcodeResult.karb} g</strong></span>
                      <span>Protein: <strong>{barcodeResult.protein} g</strong></span>
                      <span>Yağ: <strong>{barcodeResult.yag} g</strong></span>
                      <span>Lif: <strong>{barcodeResult.lif} g</strong></span>
                    </div>
                    <button
                      className="primary-button form-submit"
                      type="button"
                      onClick={() => {
                        onAddFood({
                          id: `barcode-${Date.now()}`,
                          ad: barcodeResult.name,
                          ogun: meal,
                          porsiyon: barcodeResult.servingLabel,
                          kalori: barcodeResult.kalori,
                          karb: barcodeResult.karb,
                          protein: barcodeResult.protein,
                          yag: barcodeResult.yag,
                          lif: barcodeResult.lif,
                          kaynak: 'barkod',
                          barkod: barcodeResult.barcode,
                          eklenmeZamani: Date.now(),
                        });
                        onClose();
                      }}
                    >
                      {MEAL_META[meal].label} Öğününe Ekle
                    </button>
                  </article>
                ) : (
                  <div className="barcode-not-found">
                    <strong>Barkod veritabanında bulunamadı</strong>
                    <p>Bu ürünü Quick Track ile manuel ekleyebilir veya etiket fotoğrafını AI ile okutabilirsin.</p>
                    <button
                      className="secondary-button compact-btn"
                      type="button"
                      onClick={() => {
                        setQuickTitle(`Ürün (${barcodeResult.barcode})`);
                        setTab('quick');
                      }}
                    >
                      Quick Track ile Ekle
                    </button>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
