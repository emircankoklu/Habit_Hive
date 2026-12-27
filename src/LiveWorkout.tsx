import { useEffect, useRef, useState, useCallback } from 'react';
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  PoseFilter,
  calculateJointAngles,
  calculateFrameMetrics,
  validateLandmarks,
  checkFrameStability,
  type NormalizedLandmark,
} from './computerVision';
import {
  createExerciseStateMachine,
  type ExerciseDefinition,
  type WorkoutSession,
} from './exerciseState';
import { AudioFeedback } from './audioFeedback';
import { EGZERSIZ_AYARLARI, yasIcinYogunlukAl } from './egzersizAyarlari';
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

function ExerciseSelection({
  categoryId,
  onSelect,
  onBack,
}: {
  categoryId: string;
  onSelect: (exercise: ExerciseDefinition) => void;
  onBack: () => void;
}) {
  const categoryExercises = exercises.hareketler.filter((e) => e.kategori === categoryId);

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
          <button
            key={exercise.id}
            className={`exercise-card${exercise.tamAyarli ? ' is-fully-configured' : ''}`}
            onClick={() => onSelect(exercise)}
            type="button"
          >
            <div className="exercise-card__header">
              <h2>{exercise.ad}</h2>
              {!exercise.tamAyarli && <span className="exercise-badge">Beta</span>}
            </div>
            <p>{exercise.aciklama}</p>
            <p className="exercise-meta">
              {exercise.varsayilanTekrar} tekrar · {exercise.kameraYonu === 'on' ? 'Ön görünüş' : 'Yan görünüş'}
            </p>
          </button>
        ))}
      </div>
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
  const requiredStabilityFrames = Math.floor(EGZERSIZ_AYARLARI.kadraj.kararlilikSuresiMs / 50);
  const stabilityFramesRef = useRef(0);
  const countdownRef = useRef<number | null>(null);
  const audioRef = useRef<AudioFeedback | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const filterRef = useRef<PoseFilter | null>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    audioRef.current = new AudioFeedback();
    
    async function setupCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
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
    };
  }, []);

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

          const frameMetrics = calculateFrameMetrics(landmarks);

          const thresholds = {
            minVisibility: EGZERSIZ_AYARLARI.kadraj.minGorunurlukEsigi,
            minBodyRatio: EGZERSIZ_AYARLARI.kadraj.minBoyOrani,
            maxBodyRatio: EGZERSIZ_AYARLARI.kadraj.maxBoyOrani,
            minHorizontalMargin: EGZERSIZ_AYARLARI.kadraj.minYatayKenar,
            minCenterX: EGZERSIZ_AYARLARI.kadraj.minMerkezX,
            maxCenterX: EGZERSIZ_AYARLARI.kadraj.maxMerkezX,
          };

          const stable = checkFrameStability(frameMetrics, thresholds);

          if (stable) {
            stabilityFramesRef.current++;
            if (stabilityFramesRef.current >= requiredStabilityFrames && countdownRef.current === null) {
              // Stabil pozisyon sağlandı - geri sayımı başlat
              setIsStable(true);
              countdownRef.current = 3;
              setCountdown(3);
              setFeedbackMessage('Pozisyon doğru! Başlıyor...');
              audioRef.current?.speak('Harika! Üç, iki, bir, başla!');
            }
          } else {
            stabilityFramesRef.current = 0;
            setIsStable(false);
            if (countdownRef.current !== null) {
              countdownRef.current = null;
              setCountdown(null);
            }
            
            // Kullanıcıya ne yapması gerektiğini söyle
            if (frameMetrics.bodyVisibility < thresholds.minVisibility) {
              setFeedbackMessage('Tamamen kadraja gir');
            } else if (frameMetrics.bodyRatio < thresholds.minBodyRatio) {
              setFeedbackMessage('Kameradan biraz uzaklaş');
            } else if (frameMetrics.bodyRatio > thresholds.maxBodyRatio) {
              setFeedbackMessage('Kameraya biraz yaklaş');
            } else if (frameMetrics.centerX < thresholds.minCenterX) {
              setFeedbackMessage('Sağa kaydır');
            } else if (frameMetrics.centerX > thresholds.maxCenterX) {
              setFeedbackMessage('Sola kaydır');
            } else {
              setFeedbackMessage('Kadraja gir ve sabitle...');
            }
          }
        } else {
          // Hiç kişi algılanmadı
          stabilityFramesRef.current = 0;
          setIsStable(false);
          if (countdownRef.current !== null) {
            countdownRef.current = null;
            setCountdown(null);
          }
          setFeedbackMessage('Kadraja gir');
        }
      }

      animationRef.current = requestAnimationFrame(detect);
    };

    detect();
  }, [requiredStabilityFrames]);

  // Geri sayım efekti
  useEffect(() => {
    if (countdown === null) return;

    if (countdown === 0) {
      setTimeout(() => {
        onReady();
      }, 500);
      return;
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
                <p>{feedbackMessage}</p>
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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [motivationPopup, setMotivationPopup] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const filterRef = useRef<PoseFilter | null>(null);
  const stateMachineRef = useRef<ReturnType<typeof createExerciseStateMachine> | null>(null);
  const audioRef = useRef<AudioFeedback | null>(null);
  const animationRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const pausedTimeRef = useRef<number>(0);
  const lastRepCount = useRef<number>(0);

  const ageIntensity = yasIcinYogunlukAl(userAge);

  useEffect(() => {
    audioRef.current = new AudioFeedback(
      EGZERSIZ_AYARLARI.geriBildirim.sesDili,
      EGZERSIZ_AYARLARI.geriBildirim.sesHizi
    );

    return () => {
      audioRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    async function setupCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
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
    };
  }, [exercise, ageIntensity]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isPaused) {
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
      if (video.readyState >= 2 && !isPaused) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const results = landmarkerRef.current!.detectForVideo(video, performance.now());

        if (results.landmarks && results.landmarks[0]) {
          const landmarks = results.landmarks[0] as NormalizedLandmark[];

          const isValid = validateLandmarks(
            landmarks,
            exercise.gerekenNoktalar,
            EGZERSIZ_AYARLARI.performans.minAlgilamaGuveni
          );

          if (isValid && filterRef.current) {
            const filtered = filterRef.current.filterLandmarks(landmarks, performance.now());
            const angles = calculateJointAngles(filtered);

            if (stateMachineRef.current) {
              const state = stateMachineRef.current.update(angles, performance.now());

              setReps(state.count);
              setFeedback(state.feedbackMessage);

              // Yeni tekrar tamamlandı
              if (state.count > lastRepCount.current) {
                lastRepCount.current = state.count;
                showMotivation();
                
                if (audioRef.current && audioEnabled) {
                  const motivations = [
                    'Müthiş! Yağlar eriyor!',
                    'Harika! Devam et!',
                    'Süpersin! Bir tane daha!',
                    'Bravo! Mükemmel gidiyorsun!',
                    'Efsane! Durulamıyorsun!',
                  ];
                  const msg = motivations[Math.floor(Math.random() * motivations.length)];
                  audioRef.current.speak(msg, true);
                }
              }

              if (audioRef.current && audioEnabled) {
                if (state.formErrors.length > 0) {
                  audioRef.current.speak(state.formErrors[0]);
                }
              }

              if (state.count >= exercise.varsayilanTekrar) {
                finishWorkout();
                return;
              }
            }

            drawSkeleton(ctx, filtered, canvas.width, canvas.height);
          }
        }
      }

      animationRef.current = requestAnimationFrame(detect);
    };

    detect();
  }, [isPaused, exercise, audioEnabled]);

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

  const showMotivation = () => {
    const messages = [
      '🔥 MÜTHIŞ!',
      '💪 HARIKA!',
      '⚡ SÜPER!',
      '🌟 BRAVO!',
      '🚀 EFSANE!',
    ];
    const msg = messages[Math.floor(Math.random() * messages.length)];
    setMotivationPopup(msg);
    setTimeout(() => setMotivationPopup(null), 1500);
  };

  const togglePause = () => {
    if (isPaused) {
      pausedTimeRef.current += Date.now() - (pausedTimeRef.current || Date.now());
      audioRef.current?.resume();
    } else {
      pausedTimeRef.current = Date.now();
      audioRef.current?.pause();
    }
    setIsPaused(!isPaused);
  };

  const finishWorkout = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }

    const session: WorkoutSession = {
      exerciseId: exercise.id,
      exerciseName: exercise.ad,
      targetRepetitions: exercise.varsayilanTekrar,
      startTime: startTimeRef.current,
      endTime: Date.now(),
      completedRepetitions: reps,
      durationMs: Date.now() - startTimeRef.current,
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
            <div className="motivation-popup">
              <span className="motivation-text">{motivationPopup}</span>
              <div className="motivation-burst"></div>
            </div>
          )}

          <div className="workout-overlay">
            <div className="workout-stats-top">
              <div className="stat-bubble">
                <span className="stat-label">Tekrar</span>
                <span className="stat-value">{reps}/{exercise.varsayilanTekrar}</span>
              </div>
              <div className="stat-bubble">
                <span className="stat-label">Süre</span>
                <span className="stat-value">{formatTime(elapsed)}</span>
              </div>
            </div>

            {feedback && (
              <div className="feedback-bubble">
                {feedback}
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
            {isPaused ? '▶️' : '⏸️'}
          </button>
          <button
            className="control-button control-button--audio"
            onClick={() => {
              setAudioEnabled(!audioEnabled);
              audioRef.current?.setEnabled(!audioEnabled);
            }}
            type="button"
            aria-label={audioEnabled ? 'Sesi kapat' : 'Sesi aç'}
          >
            {audioEnabled ? '🔊' : '🔇'}
          </button>
          <button
            className="control-button control-button--cancel"
            onClick={onCancel}
            type="button"
            aria-label="İptal"
          >
            ⏹️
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
