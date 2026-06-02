import type { Memory } from './types.js';

const DEFAULT_DECAY_RATE = 0.05; // half-life ~14 days
const CONFIDENCE_FLOOR = 0.1;

/**
 * Compute the current confidence of a memory using continuous exponential decay.
 * Decay is based on days since last activity (max of lastAccessedAt, updatedAt, createdAt).
 * Confidence never drops below CONFIDENCE_FLOOR.
 */
export function computeConfidence(memory: Memory, now?: Date): number {
  const currentTime = now ?? new Date();
  const lastActivity = getLastActivityDate(memory);
  const daysSince = (currentTime.getTime() - lastActivity.getTime()) / (1000 * 60 * 60 * 24);

  if (daysSince <= 0) {
    return Math.max(memory.confidence, CONFIDENCE_FLOOR);
  }

  const decayed = memory.confidence * Math.exp(-DEFAULT_DECAY_RATE * daysSince);
  return Math.max(decayed, CONFIDENCE_FLOOR);
}

/**
 * Get the most recent activity date for a memory.
 */
function getLastActivityDate(memory: Memory): Date {
  const candidates = [new Date(memory.createdAt), new Date(memory.updatedAt)];
  if (memory.lastAccessedAt) {
    candidates.push(new Date(memory.lastAccessedAt));
  }
  return new Date(Math.max(...candidates.map((d) => d.getTime())));
}
