import { addDoc, collection, serverTimestamp, type Firestore } from 'firebase/firestore';
import type { WorkoutSession } from './exerciseState';

export async function logWorkoutSession(
  db: Firestore,
  userId: string,
  session: WorkoutSession
): Promise<void> {
  try {
    await addDoc(collection(db, 'users', userId, 'workoutSessions'), {
      exerciseId: session.exerciseId,
      exerciseName: session.exerciseName,
      targetRepetitions: session.targetRepetitions,
      completedRepetitions: session.completedRepetitions,
      durationMs: session.durationMs,
      startTime: new Date(session.startTime),
      endTime: session.endTime ? new Date(session.endTime) : null,
      completed: session.completed,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.error('Antrenman oturumu kaydedilemedi:', error);
    throw error;
  }
}

export async function getRecentWorkoutSessions(
  _db: Firestore,
  _userId: string,
  _limit: number = 10
): Promise<WorkoutSession[]> {
  // This would fetch recent sessions from Firestore
  // For now, return empty array as this is a placeholder
  return [];
}
