const RELEVANCE_WEIGHT = 0.7;
const CONFIDENCE_WEIGHT = 0.3;

export interface RankableItem {
  relevanceScore: number;
  currentConfidence: number;
}

/**
 * Compute a combined ranking score from relevance and confidence.
 */
export function computeRankScore(item: RankableItem): number {
  return item.relevanceScore * RELEVANCE_WEIGHT + item.currentConfidence * CONFIDENCE_WEIGHT;
}

/**
 * Sort items by combined rank score descending. Returns a new sorted array.
 */
export function rankByScore<T extends RankableItem>(items: T[]): T[] {
  return [...items].sort((a, b) => computeRankScore(b) - computeRankScore(a));
}
