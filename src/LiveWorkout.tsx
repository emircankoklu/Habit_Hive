import { useEffect, useRef, useState, useCallback } from 'react';
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  PoseFilter,
  calculateJointAngles,
  calculateFrameMetrics,
  getFrameGuidance,
  validateLandmarks,
  checkFrameStability,
  type NormalizedLandmark,
} from './computerVision';
import {
  createExerciseStateMachine,
  getExerciseLandmarkIndices,
  getRepetitionPraise,
  type ExerciseDefinition,
  type WorkoutSession,
} from './exerciseState';
import { AudioFeedback } from './audioFeedback';
import { EGZERSIZ_AYARLARI, yasIcinYogunlukAl } from './egzersizAyarlari';
import { getExerciseInfo, type ExerciseBodyRegion } from './exerciseInfo';
import exercisesData from './data/alistirmalar.json';

type WorkoutScreen = 'category-selection' | 'exercise-selection' | 'camera-permission' | 'positioning' | 'live' | 'completion';

interface Category {
  id: string;
  ad: string;
  ikon: string;
  aciklama: string;
}

interface ExerciseData {
  kategoriler: Category[];
  hareketler: ExerciseDefinition[];
}

const exercises: ExerciseData = exercisesData as unknown as ExerciseData;
const framingThresholds = {
  minVisibility: EGZERSIZ_AYARLARI.kadraj.minGorunurlukEsigi,
  minBodyRatio: EGZERSIZ_AYARLARI.kadraj.minBoyOrani,
  maxBodyRatio: EGZERSIZ_AYARLARI.kadraj.maxBoyOrani,
  minHorizontalMargin: EGZERSIZ_AYARLARI.kadraj.minYatayKenar,
  minCenterX: EGZERSIZ_AYARLARI.kadraj.minMerkezX,
  maxCenterX: EGZERSIZ_AYARLARI.kadraj.maxMerkezX,
};
const framingLandmarks = [11, 12, 23, 24, 25, 26, 27, 28];

function getFrameLandmarkIndices(exercise: ExerciseDefinition): number[] {
  return [...new Set([...framingLandmarks, ...getExerciseLandmarkIndices(exercise)])];
}

function WorkoutCategorySelection({ onSelect }: { onSelect: (categoryId: string) => void }) {
  return (
    <section className="workout-screen" aria-labelledby="category-title">
      <div className="workout-hero">
        <span className="workout-hero__icon" aria-hidden="true">🏋️</span>
        <div>
          <p className="eyebrow">CANLI ANTRENMAN MERKEZİ</p>
          <h1 id="category-title">Kategori Seç</h1>
          <p>Hedefine uygun egzersiz kategorisini seç.</p>
        </div>
      </div>
      <div className="category-grid">
        {exercises.kategoriler.map((kategori) => (
          <button
            key={kategori.id}
            className="category-card"
            onClick={() => onSelect(kategori.id)}
            type="button"
          >
            <span className="category-icon" aria-hidden="true">{kategori.ikon}</span>
            <h2>{kategori.ad}</h2>
            <p>{kategori.aciklama}</p>
          </button>
        ))}
      </div>
    </section>
  );
}

function ExerciseBodyMap({ regions }: { regions: ExerciseBodyRegion[] }) {
  const isHighlighted = (region: ExerciseBodyRegion) => regions.includes(region);

  return (
    <svg
      className="exercise-body-map"
      viewBox="0 0 120 150"
      role="img"
      aria-labelledby="exercise-map-title"
    >
      <title id="exercise-map-title">Bu egzersizde kullanılan vücut bölgeleri</title>
      <circle className="exercise-body-map__head" cx="60" cy="16" r="10" />
      <path
        className={`exercise-body-map__region${isHighlighted('neck') ? ' is-active' : ''}`}
        d="M56 27 L64 27 L65 37 L55 37 Z"
      />
      <path
        className={`exercise-body-map__region${isHighlighted('chest') || isHighlighted('upper-back') || isHighlighted('core') ? ' is-active' : ''}`}
        d="M47 36 Q60 31 73 36 L79 68 Q60 77 41 68 Z"
      />
      <path
        className={`exercise-body-map__region exercise-body-map__region--limbs${isHighlighted('shoulders') || isHighlighted('arms') ? ' is-active' : ''}`}
        d="M46 37 L36 41 L27 63 L33 66 L44 50 M74 37 L84 41 L93 63 L87 66 L76 50"
      />
      <path
        className={`exercise-body-map__region${isHighlighted('hips') ? ' is-active' : ''}`}
        d="M42 67 Q60 72 78 67 L76 82 Q60 88 44 82 Z"
      />
      <path
        className={`exercise-body-map__region${isHighlighted('thighs') ? ' is-active' : ''}`}
        d="M46 82 L59 85 L56 112 L48 112 Z M61 85 L74 82 L72 112 L64 112 Z"
      />
      <path
        className={`exercise-body-map__region${isHighlighted('calves') ? ' is-active' : ''}`}
        d="M48 112 L56 112 L54 139 L47 139 Z M64 112 L72 112 L74 139 L67 139 Z"
      />
      <path className="exercise-body-map__outline" d="M47 37 L42 68 L45 82 L48 112 L47 139 M73 37 L78 68 L75 82 L72 112 L74 139" />
    </svg>
  );
}

function ExerciseInfoDialog({
  exercise,
  onClose,
}: {
  exercise: ExerciseDefinition;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const info = getExerciseInfo(exercise.id);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  const regionLabels: Record<ExerciseBodyRegion, string> = {
    neck: 'Boyun',
    shoulders: 'Omuzlar',
    arms: 'Kollar',
    chest: 'Göğüs',
    'upper-back': 'Üst sırt',
    core: 'Gövde',
    hips: 'Kalça',
    thighs: 'Uyluklar',
    calves: 'Baldırlar',
  };

  return (
    <div className="exercise-info-backdrop" onClick={onClose}>
      <section
        className="exercise-info-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-info-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onClose();
          } else if (event.key === 'Tab') {
            event.preventDefault();
            closeButtonRef.current?.focus();
          }
        }}
      >
        <div className="exercise-info-dialog__header">
          <div>
            <p className="eyebrow">HAREKET REHBERİ</p>
            <h2 id="exercise-info-title">{exercise.ad}</h2>
          </div>
          <button
            ref={closeButtonRef}
            className="exercise-info-close"
            onClick={onClose}
            type="button"
            aria-label="Bilgi penceresini kapat"
          >
            ×
          </button>
        </div>
        <div className="exercise-info-dialog__content">
          <ExerciseBodyMap regions={info.regions} />
          <div className="exercise-info-details">
            <h3>Çalışan bölgeler</h3>
            <ul className="exercise-info-regions">
              {info.regions.map((region) => <li key={region}>{regionLabels[region]}</li>)}
            </ul>
            <h3>Hareketin odağı</h3>
            <p>{info.purpose}</p>
          </div>
        </div>
        <p className="exercise-info-note">
          Genel egzersiz bilgilendirmesidir; tıbbi tavsiye değildir. Rahatsızlık hissedersen hareketi bırak.
        </p>
      </section>
    </div>
  );
}

function ExerciseSelection({
  categoryId,
  onSelect,
  onBack,
}: {
  categoryId: string;
  onSelect: (exercise: ExerciseDefinition) => void;
  onBack: () => void;
}) {
  const [infoExercise, setInfoExercise] = useState<ExerciseDefinition | null>(null);
  const infoTriggerRef = useRef<HTMLButtonElement | null>(null);
  const categoryExercises = exercises.hareketler.filter((e) => e.kategori === categoryId);

  const closeExerciseInfo = () => {
    setInfoExercise(null);
    requestAnimationFrame(() => infoTriggerRef.current?.focus());
  };

  return (
    <section className="workout-screen" aria-labelledby="exercise-title">
      <div className="workout-hero">
        <span className="workout-hero__icon" aria-hidden="true">🎯</span>
        <div>
          <p className="eyebrow">CANLI ANTRENMAN MERKEZİ</p>
          <h1 id="exercise-title">Egzersiz Seç</h1>
          <p>Bugün hangi hareketi yapmak istersin?</p>
        </div>
      </div>
      <button className="text-button back-button" onClick={onBack} type="button">
        ← Kategorilere dön
      </button>
      <div className="exercise-list">
        {categoryExercises.map((exercise) => (
          <article
            key={exercise.id}
            className={`exercise-card${exercise.tamAyarli ? ' is-fully-configured' : ''}`}
          >
            <button className="exercise-card__select" onClick={() => onSelect(exercise)} type="button">
              <span className="exercise-card__header">
                <span className="exercise-card__title">{exercise.ad}</span>
                {!exercise.tamAyarli && <span className="exercise-badge">Beta</span>}
              </span>
              <span className="exercise-card__description">{exercise.aciklama}</span>
              <span className="exercise-meta">
                {exercise.varsayilanTekrar} tekrar · {exercise.kameraYonu === 'on' ? 'Ön görünüş' : 'Yan görünüş'}
              </span>
            </button>
            <button
              className="exercise-info-trigger"
              onClick={(event) => {
                infoTriggerRef.current = event.currentTarget;
                setInfoExercise(exercise);
              }}
              type="button"
              aria-label={`${exercise.ad} hakkında bilgi`}
            >
              Hareket hakkında
            </button>
          </article>
        ))}
      </div>
      {infoExercise && (
        <ExerciseInfoDialog exercise={infoExercise} onClose={closeExerciseInfo} />
      )}
    </section>
  );
}

function CameraPermission({ onGrant, onBack }: { onGrant: () => void; onBack: () => void }) {
  return (
    <section className="workout-screen workout-permission" aria-labelledby="permission-title">
      <div className="workout-hero">
        <span className="workout-hero__icon" aria-hidden="true">📷</span>
        <div>
          <p className="eyebrow">CANLI ANTRENMAN MERKEZİ</p>
          <h1 id="permission-title">Kamera İzni</h1>
        </div>
      </div>
      <div className="permission-content">
        <p className="permission-text">
          Kameran sadece hareketlerini algılamak için kullanılacak. Görüntüler kaydedilmez veya sunucuya gönderilmez.
        </p>
        <p className="permission-warning">
          {EGZERSIZ_AYARLARI.guvenlik.tibbiUyari}
        </p>
        <p className="privacy-note">
          {EGZERSIZ_AYARLARI.guvenlik.gizlilikMetni}
        </p>
      </div>
      <div className="permission-actions">
        <button className="primary-button" onClick={onGrant} type="button">
          Kamerayı başlat
        </button>
        <button className="secondary-button" onClick={onBack} type="button">
          Geri dön
        </button>
      </div>
    </section>
  );
}

function PositioningWizard({
  exercise,
  onReady,
  onCancel,
}: {
  exercise: ExerciseDefinition;
  onReady: () => void;
  onCancel: () => void;
}) {
  const [isStable, setIsStable] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string>('Kadraja gir ve sabitle...');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const stabilityStartTimeRef = useRef<number | null>(null);
  const countdownRef = useRef<number | null>(null);
  const audioRef = useRef<AudioFeedback | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const filterRef = useRef<PoseFilter | null>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    audioRef.current = new AudioFeedback();
    audioRef.current.setMinSpeakInterval(EGZERSIZ_AYARLARI.geriBildirim.sesliBildirimBeklemeMs);
    
    async function setupCamera() {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: EGZERSIZ_AYARLARI.performans.kameraGenislik },
            height: { ideal: EGZERSIZ_AYARLARI.performans.kameraYukseklik },
            facingMode: 'user',
          },
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const vision = await FilesetResolver.forVisionTasks(
          EGZERSIZ_AYARLARI.performans.wasmKokYolu
        );

        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: EGZERSIZ_AYARLARI.performans.modelYolu,
          },
          runningMode: 'VIDEO',
          minTrackingConfidence: EGZERSIZ_AYARLARI.performans.minIzlemeGuveni,
        });

        landmarkerRef.current = landmarker;

        filterRef.current = new PoseFilter(
          EGZERSIZ_AYARLARI.yumusatma.minCutoff,
          EGZERSIZ_AYARLARI.yumusatma.beta,
          EGZERSIZ_AYARLARI.yumusatma.dCutoff
        );

        startDetection();
      } catch (error) {
        console.error('Kamera başlatılamadı:', error);
        stream?.getTracks().forEach(track => track.stop());
        setCameraError('Kamera başlatılamadı. İzinleri kontrol edip yeniden deneyin.');
      }
    }

    setupCamera();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      if (videoRef.current?.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
      landmarkerRef.current?.close();
      audioRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (audioEnabled && feedbackMessage && countdown === null) {
      audioRef.current?.speak(feedbackMessage, true);
    }
  }, [audioEnabled, countdown, feedbackMessage]);

  const startDetection = useCallback(() => {
    if (!videoRef.current || !landmarkerRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    if (!ctx) return;

    const detect = async () => {
      if (video.readyState >= 2) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        // Kamerayı ayna gibi göster
        ctx.save();
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        const results = landmarkerRef.current!.detectForVideo(video, performance.now());

        if (results.landmarks && results.landmarks[0]) {
          const landmarks = results.landmarks[0] as NormalizedLandmark[];
          
          // Landmark'ları çiz
          ctx.save();
          ctx.scale(-1, 1);
          ctx.translate(-canvas.width, 0);
          
          // İskelet çiz
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 3;
          const connections = [
            [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
            [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]
          ];
          
          connections.forEach(([start, end]) => {
            const startLm = landmarks[start];
            const endLm = landmarks[end];
            if (startLm && endLm) {
              ctx.beginPath();
              ctx.moveTo(startLm.x * canvas.width, startLm.y * canvas.height);
              ctx.lineTo(endLm.x * canvas.width, endLm.y * canvas.height);
              ctx.stroke();
            }
          });
          
          // Eklem noktalarını çiz
          ctx.fillStyle = '#fbbf24';
          landmarks.forEach((lm) => {
            if (lm.visibility && lm.visibility > 0.5) {
              ctx.beginPath();
              ctx.arc(lm.x * canvas.width, lm.y * canvas.height, 5, 0, 2 * Math.PI);
              ctx.fill();
            }
          });
          
          ctx.restore();

          const frameMetrics = calculateFrameMetrics(landmarks, getFrameLandmarkIndices(exercise));
          const guidance = getFrameGuidance(frameMetrics, framingThresholds, exercise.kameraYonu);
          const requiredPointsVisible = validateLandmarks(
            landmarks,
            getExerciseLandmarkIndices(exercise),
            EGZERSIZ_AYARLARI.performans.minAlgilamaGuveni
          );
          const stable = checkFrameStability(frameMetrics, framingThresholds) &&
            guidance === null &&
            requiredPointsVisible;

          if (stable) {
            const timestamp = performance.now();
            if (stabilityStartTimeRef.current === null) {
              stabilityStartTimeRef.current = timestamp;
            }
            if (
              timestamp - stabilityStartTimeRef.current >= EGZERSIZ_AYARLARI.kadraj.kararlilikSuresiMs &&
              countdownRef.current === null
            ) {
              // Stabil pozisyon sağlandı - geri sayımı başlat
              setIsStable(true);
              countdownRef.current = 3;
              setCountdown(3);
              setFeedbackMessage('Pozisyon doğru! Başlıyor...');
              audioRef.current?.speak('Harika! Üç, iki, bir, başla!', true);
            }
          } else {
            stabilityStartTimeRef.current = null;
            setIsStable(false);
            if (countdownRef.current !== null) {
              countdownRef.current = null;
              setCountdown(null);
            }
            
            setFeedbackMessage(guidance ?? 'Hareket için gereken eklemleri tamamen kadraja alın.');
          }
        } else {
          stabilityStartTimeRef.current = null;
          setIsStable(false);
          if (countdownRef.current !== null) {
            countdownRef.current = null;
            setCountdown(null);
          }
          const frameMetrics = calculateFrameMetrics([], getFrameLandmarkIndices(exercise));
          setFeedbackMessage(
            getFrameGuidance(frameMetrics, framingThresholds, exercise.kameraYonu) ??
            'Kadraja gir ve sabitle...'
          );
        }
      }

      animationRef.current = requestAnimationFrame(detect);
    };

    detect();
  }, [exercise]);

  // Geri sayım efekti
  useEffect(() => {
    if (countdown === null) return;

    if (countdown === 0) {
      const timer = setTimeout(() => {
        onReady();
      }, 500);
      return () => clearTimeout(timer);
    }

    const timer = setTimeout(() => {
      const next = countdown - 1;
      countdownRef.current = next;
      setCountdown(next);
    }, 1000);

    return () => clearTimeout(timer);
  }, [countdown, onReady]);

  return (
    <section className="workout-screen workout-positioning" aria-labelledby="positioning-title">
      <div className="workout-hero">
        <span className="workout-hero__icon" aria-hidden="true">📐</span>
        <div>
          <p className="eyebrow">CANLI ANTRENMAN MERKEZİ</p>
          <h1 id="positioning-title">Konumlandırma</h1>
          <p>Kamerayı doğru pozisyona getir.</p>
        </div>
      </div>
      <div className="positioning-content">
        <div className="camera-preview-container">
          <video ref={videoRef} className="camera-preview" playsInline muted />
          <canvas ref={canvasRef} className="camera-canvas" />
          <div className={`positioning-overlay${isStable ? ' is-ready' : ''}`}>
            {countdown !== null ? (
              <div className="positioning-status positioning-status--countdown">
                <span className="countdown-number" aria-live="polite">{countdown === 0 ? 'BAŞLA!' : countdown}</span>
              </div>
            ) : isStable ? (
              <div className="positioning-status positioning-status--success">
                <span className="status-icon" aria-hidden="true">✓</span>
                <p>{feedbackMessage}</p>
              </div>
            ) : (
              <div className="positioning-status positioning-status--waiting">
                <span className="status-icon" aria-hidden="true">⟳</span>
                <p aria-live="polite">{cameraError ?? feedbackMessage}</p>
              </div>
            )}
          </div>
        </div>
        <div className="positioning-instructions">
          <h3>Nasıl durmalısın?</h3>
          <p>{exercise.aciklama}</p>
          <p className="camera-instruction">
            {EGZERSIZ_AYARLARI.guvenlik.kameraTalimat}
          </p>
          <button
            className="secondary-button workout-audio-toggle"
            onClick={() => {
              const nextEnabled = !audioEnabled;
              setAudioEnabled(nextEnabled);
              audioRef.current?.setEnabled(nextEnabled);
            }}
            type="button"
            aria-pressed={audioEnabled}
          >
            {audioEnabled ? '🔊 Sesli yönlendirme açık' : '🔇 Sesli yönlendirme kapalı'}
          </button>
          {exercise.kameraYonu === 'yan' && (
            <p className="view-instruction">Kameraya yan dön.</p>
          )}
          {exercise.kameraYonu === 'on' && (
            <p className="view-instruction">Kameraya yüzünü dön.</p>
          )}
        </div>
      </div>
      <div className="positioning-actions">
        <button className="secondary-button" onClick={onCancel} type="button">
          İptal
        </button>
      </div>
    </section>
  );
}

function LiveExercise({
  exercise,
  userAge,
  onComplete,
  onCancel,
}: {
  exercise: ExerciseDefinition;
  userAge: number | null;
  onComplete: (session: WorkoutSession) => void;
  onCancel: () => void;
}) {
  const [reps, setReps] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [feedback, setFeedback] = useState<string>('Kadraja gir ve tüm vücudunu göster.');
  const [isPaused, setIsPaused] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [motivationPopup, setMotivationPopup] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const filterRef = useRef<PoseFilter | null>(null);
  const stateMachineRef = useRef<ReturnType<typeof createExerciseStateMachine> | null>(null);
  const audioRef = useRef<AudioFeedback | null>(null);
  const animationRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const pausedTimeRef = useRef<number>(0);
  const pauseStartedAtRef = useRef<number | null>(null);
  const isPausedRef = useRef(false);
  const finishedRef = useRef(false);
  const motivationTimeoutRef = useRef<number | null>(null);
  const lastSpokenFeedbackRef = useRef<string | null>(null);
  const lastRepCount = useRef<number>(0);

  const ageIntensity = yasIcinYogunlukAl(userAge);

  useEffect(() => {
    audioRef.current = new AudioFeedback(
      EGZERSIZ_AYARLARI.geriBildirim.sesDili,
      EGZERSIZ_AYARLARI.geriBildirim.sesHizi
    );
    audioRef.current.setMinSpeakInterval(EGZERSIZ_AYARLARI.geriBildirim.sesliBildirimBeklemeMs);

    return () => {
      audioRef.current?.cancel();
      if (motivationTimeoutRef.current !== null) {
        window.clearTimeout(motivationTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    async function setupCamera() {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: EGZERSIZ_AYARLARI.performans.kameraGenislik },
            height: { ideal: EGZERSIZ_AYARLARI.performans.kameraYukseklik },
            facingMode: 'user',
          },
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const vision = await FilesetResolver.forVisionTasks(
          EGZERSIZ_AYARLARI.performans.wasmKokYolu
        );

        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: EGZERSIZ_AYARLARI.performans.modelYolu,
          },
          runningMode: 'VIDEO',
          minTrackingConfidence: EGZERSIZ_AYARLARI.performans.minIzlemeGuveni,
        });

        landmarkerRef.current = landmarker;

        filterRef.current = new PoseFilter(
          EGZERSIZ_AYARLARI.yumusatma.minCutoff,
          EGZERSIZ_AYARLARI.yumusatma.beta,
          EGZERSIZ_AYARLARI.yumusatma.dCutoff
        );

        stateMachineRef.current = createExerciseStateMachine(
          exercise,
          ageIntensity.aciToleransi
        );

        startDetection();
      } catch (error) {
        console.error('Kamera başlatılamadı:', error);
        stream?.getTracks().forEach(track => track.stop());
        setCameraError('Kamera veya poz algılama başlatılamadı. İzinleri kontrol edip yeniden deneyin.');
      }
    }

    setupCamera();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      if (videoRef.current?.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
      landmarkerRef.current?.close();
    };
  }, [ageIntensity, exercise]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isPausedRef.current) {
        setElapsed(Math.floor((Date.now() - startTimeRef.current - pausedTimeRef.current) / 1000));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isPaused]);

  const startDetection = useCallback(() => {
    if (!videoRef.current || !landmarkerRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    if (!ctx) return;

    const detect = async () => {
      if (video.readyState >= 2 && !isPausedRef.current && !finishedRef.current) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const results = landmarkerRef.current!.detectForVideo(video, performance.now());

        if (results.landmarks && results.landmarks[0]) {
          const landmarks = results.landmarks[0] as NormalizedLandmark[];
          const frameMetrics = calculateFrameMetrics(landmarks, getFrameLandmarkIndices(exercise));
          const guidance = getFrameGuidance(frameMetrics, framingThresholds, exercise.kameraYonu);
          const isValid = validateLandmarks(
            landmarks,
            getExerciseLandmarkIndices(exercise),
            EGZERSIZ_AYARLARI.performans.minAlgilamaGuveni
          );

          if (guidance) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            setFeedback(guidance);
            if (guidance !== lastSpokenFeedbackRef.current) {
              lastSpokenFeedbackRef.current = guidance;
              audioRef.current?.speak(guidance, true);
            }
          } else if (!isValid || !filterRef.current) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const cue = 'Hareket için gereken eklemleri tamamen kadraja alın.';
            setFeedback(cue);
            if (cue !== lastSpokenFeedbackRef.current) {
              lastSpokenFeedbackRef.current = cue;
              audioRef.current?.speak(cue, true);
            }
          } else {
            const filtered = filterRef.current.filterLandmarks(landmarks, performance.now());
            const angles = calculateJointAngles(filtered);

            if (stateMachineRef.current) {
              const state = stateMachineRef.current.update(angles, performance.now());

              setReps(state.count);

              if (state.count > lastRepCount.current) {
                lastRepCount.current = state.count;
                const praise = getRepetitionPraise(state.count, exercise.varsayilanTekrar);
                setFeedback(praise);
                showMotivation(praise);
                if (state.count < exercise.varsayilanTekrar) {
                  audioRef.current?.speak(praise, true);
                }
                lastSpokenFeedbackRef.current = praise;
              } else {
                const message = state.formErrors[0] ?? state.feedbackMessage ?? 'Hedef pozisyona gel';
                setFeedback(message);
                if (message !== lastSpokenFeedbackRef.current) {
                  lastSpokenFeedbackRef.current = message;
                  audioRef.current?.speak(message, state.formErrors.length > 0);
                }
              }

              if (state.count >= exercise.varsayilanTekrar) {
                finishWorkout(state.count);
                return;
              }
            }

            drawSkeleton(ctx, filtered, canvas.width, canvas.height);
          }
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const frameMetrics = calculateFrameMetrics([], getFrameLandmarkIndices(exercise));
          const cue = getFrameGuidance(frameMetrics, framingThresholds, exercise.kameraYonu) ??
            'Kadraja gir ve tüm vücudunu göster.';
          setFeedback(cue);
          if (cue !== lastSpokenFeedbackRef.current) {
            lastSpokenFeedbackRef.current = cue;
            audioRef.current?.speak(cue, true);
          }
        }
      }

      animationRef.current = requestAnimationFrame(detect);
    };

    detect();
  }, [exercise]);

  const drawSkeleton = (
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number; z?: number }[],
    width: number,
    height: number
  ) => {
    ctx.clearRect(0, 0, width, height);

    // Ayna modu için flip
    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-width, 0);

    const connections = [
      [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
      [11, 23], [12, 24], [23, 24], [23, 25], [24, 26],
      [25, 27], [26, 28],
    ];

    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 4;

    for (const [start, end] of connections) {
      const p1 = landmarks[start];
      const p2 = landmarks[end];

      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1.x * width, p1.y * height);
        ctx.lineTo(p2.x * width, p2.y * height);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#fbbf24';
    for (const lm of landmarks) {
      ctx.beginPath();
      ctx.arc(lm.x * width, lm.y * height, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  const showMotivation = (message: string) => {
    if (motivationTimeoutRef.current !== null) {
      window.clearTimeout(motivationTimeoutRef.current);
    }
    setMotivationPopup(message);
    motivationTimeoutRef.current = window.setTimeout(() => {
      setMotivationPopup(null);
      motivationTimeoutRef.current = null;
    }, 1900);
  };

  const togglePause = () => {
    if (isPaused) {
      if (pauseStartedAtRef.current !== null) {
        pausedTimeRef.current += Date.now() - pauseStartedAtRef.current;
        pauseStartedAtRef.current = null;
      }
      isPausedRef.current = false;
      audioRef.current?.resume();
    } else {
      pauseStartedAtRef.current = Date.now();
      isPausedRef.current = true;
      audioRef.current?.pause();
    }
    setIsPaused(!isPaused);
  };

  const finishWorkout = (completedRepetitions: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }

    const endTime = Date.now();
    const session: WorkoutSession = {
      exerciseId: exercise.id,
      exerciseName: exercise.ad,
      targetRepetitions: exercise.varsayilanTekrar,
      startTime: startTimeRef.current,
      endTime,
      completedRepetitions,
      durationMs: endTime - startTimeRef.current - pausedTimeRef.current,
      completed: true,
    };

    audioRef.current?.speakWorkoutComplete();
    onComplete(session);
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <section className="workout-screen workout-live-fullscreen" aria-labelledby="live-title">
      <div className="workout-live-container">
        <div className="camera-fullscreen">
          <video ref={videoRef} className="live-camera" playsInline muted />
          <canvas ref={canvasRef} className="live-canvas" />
          
          {motivationPopup && (
            <div className="motivation-popup" role="status" aria-live="assertive">
              <span className="motivation-text">{motivationPopup}</span>
              <div className="motivation-burst"></div>
            </div>
          )}

          <div className="workout-overlay">
            <div className="workout-live-title">
              <h1 id="live-title">{exercise.ad}</h1>
              <span>{cameraError ?? (isPaused ? 'Duraklatıldı' : `Hedef ${exercise.varsayilanTekrar} tekrar`)}</span>
            </div>
            <div className="workout-stats-top">
              <div className="stat-bubble">
                <span className="stat-label">Tekrar</span>
                <span className="stat-value">{reps}<span aria-hidden="true"> / </span>{exercise.varsayilanTekrar}</span>
              </div>
              <div className="stat-bubble">
                <span className="stat-label">Süre</span>
                <span className="stat-value">{formatTime(elapsed)}</span>
              </div>
            </div>

            {feedback && (
              <div className="feedback-bubble" aria-live="polite">
                {cameraError ?? (isPaused ? 'Duraklatıldı' : feedback)}
              </div>
            )}
          </div>
        </div>

        <div className="workout-controls-bottom">
          <button
            className={`control-button${isPaused ? ' is-paused' : ''}`}
            onClick={togglePause}
            type="button"
            aria-label={isPaused ? 'Devam et' : 'Duraklat'}
          >
            <span aria-hidden="true">{isPaused ? '▶️' : '⏸️'}</span>
            <span className="control-label">{isPaused ? 'Devam et' : 'Duraklat'}</span>
          </button>
          <button
            className="control-button control-button--audio"
            onClick={() => {
              const nextEnabled = !audioEnabled;
              setAudioEnabled(nextEnabled);
              audioRef.current?.setEnabled(nextEnabled);
            }}
            type="button"
            aria-label={audioEnabled ? 'Sesi kapat' : 'Sesi aç'}
          >
            <span aria-hidden="true">{audioEnabled ? '🔊' : '🔇'}</span>
            <span className="control-label">{audioEnabled ? 'Sesi kapat' : 'Sesi aç'}</span>
          </button>
          <button
            className="control-button control-button--cancel"
            onClick={onCancel}
            type="button"
            aria-label="İptal"
          >
            <span aria-hidden="true">⏹️</span>
            <span className="control-label">İptal</span>
          </button>
        </div>
      </div>
    </section>
  );
}

function WorkoutCompletion({
  session,
  onReturn,
}: {
  session: WorkoutSession;
  onReturn: () => void;
}) {
  return (
    <section className="workout-screen workout-completion" aria-labelledby="completion-title">
      <div className="workout-hero">
        <span className="workout-hero__icon" aria-hidden="true">🎉</span>
        <div>
          <p className="eyebrow">CANLI ANTRENMAN MERKEZİ</p>
          <h1 id="completion-title">Tebrikler!</h1>
          <p>Antrenmanını başarıyla tamamladın.</p>
        </div>
      </div>
      <div className="completion-summary">
        <div className="summary-item">
          <span className="summary-label">Egzersiz</span>
          <span className="summary-value">{session.exerciseName}</span>
        </div>
        <div className="summary-item">
          <span className="summary-label">Tamamlanan tekrar</span>
          <span className="summary-value">{session.completedRepetitions} / {session.targetRepetitions}</span>
        </div>
        <div className="summary-item">
          <span className="summary-label">Süre</span>
          <span className="summary-value">{Math.floor(session.durationMs / 1000)} saniye</span>
        </div>
      </div>
      <p className="workout-finish-quote">“You came, you saw, you do your sport!”</p>
      <button className="primary-button" onClick={onReturn} type="button">
        Ana ekrana dön
      </button>
    </section>
  );
}

export function LiveWorkoutCenter({ userAge, onSessionComplete }: { userAge: number | null; onSessionComplete: (session: WorkoutSession) => void }) {
  const [screen, setScreen] = useState<WorkoutScreen>('category-selection');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedExercise, setSelectedExercise] = useState<ExerciseDefinition | null>(null);
  const [completedSession, setCompletedSession] = useState<WorkoutSession | null>(null);

  const handleCategorySelect = (categoryId: string) => {
    setSelectedCategory(categoryId);
    setScreen('exercise-selection');
  };

  const handleExerciseSelect = (exercise: ExerciseDefinition) => {
    setSelectedExercise(exercise);
    setScreen('camera-permission');
  };

  const handlePermissionGrant = () => {
    setScreen('positioning');
  };

  const handlePositioningReady = () => {
    setScreen('live');
  };

  const handleWorkoutComplete = (session: WorkoutSession) => {
    setCompletedSession(session);
    setScreen('completion');
    onSessionComplete(session);
  };

  const handleBack = () => {
    if (screen === 'exercise-selection') {
      setScreen('category-selection');
    } else if (screen === 'camera-permission') {
      setScreen('exercise-selection');
    } else if (screen === 'positioning') {
      setScreen('camera-permission');
    }
  };

  const handleCancel = () => {
    setScreen('category-selection');
    setSelectedCategory('');
    setSelectedExercise(null);
  };

  const handleReturn = () => {
    setScreen('category-selection');
    setSelectedCategory('');
    setSelectedExercise(null);
    setCompletedSession(null);
  };

  return (
    <div className="live-workout-center">
      {screen === 'category-selection' && (
        <WorkoutCategorySelection onSelect={handleCategorySelect} />
      )}
      {screen === 'exercise-selection' && selectedCategory && (
        <ExerciseSelection
          categoryId={selectedCategory}
          onSelect={handleExerciseSelect}
          onBack={handleBack}
        />
      )}
      {screen === 'camera-permission' && (
        <CameraPermission onGrant={handlePermissionGrant} onBack={handleBack} />
      )}
      {screen === 'positioning' && selectedExercise && (
        <PositioningWizard
          exercise={selectedExercise}
          onReady={handlePositioningReady}
          onCancel={handleCancel}
        />
      )}
      {screen === 'live' && selectedExercise && (
        <LiveExercise
          exercise={selectedExercise}
          userAge={userAge}
          onComplete={handleWorkoutComplete}
          onCancel={handleCancel}
        />
      )}
      {screen === 'completion' && completedSession && (
        <WorkoutCompletion session={completedSession} onReturn={handleReturn} />
      )}
    </div>
  );
}
