import { describe, it, expect } from 'vitest';
import { computeRankScore, rankByScore, type RankableItem } from '../../src/domain/ranking.js';

describe('computeRankScore', () => {
  it('computes weighted combination of relevance and confidence', () => {
    const score = computeRankScore({ relevanceScore: 1.0, currentConfidence: 1.0 });
    expect(score).toBeCloseTo(1.0, 5);
  });

  it('weights relevance at 0.7 and confidence at 0.3', () => {
    const score = computeRankScore({ relevanceScore: 0.5, currentConfidence: 0.0 });
    expect(score).toBeCloseTo(0.35, 5);
  });
});

describe('rankByScore', () => {
  it('higher relevance + higher confidence ranks first', () => {
    const items: RankableItem[] = [
      { relevanceScore: 0.5, currentConfidence: 0.5 },
      { relevanceScore: 0.9, currentConfidence: 0.9 },
    ];

    const ranked = rankByScore(items);
    expect(ranked[0].relevanceScore).toBe(0.9);
  });

  it('when relevance is equal, higher confidence wins', () => {
    const items: RankableItem[] = [
      { relevanceScore: 0.8, currentConfidence: 0.3 },
      { relevanceScore: 0.8, currentConfidence: 0.9 },
    ];

    const ranked = rankByScore(items);
    expect(ranked[0].currentConfidence).toBe(0.9);
  });

  it('when confidence is equal, higher relevance wins', () => {
    const items: RankableItem[] = [
      { relevanceScore: 0.5, currentConfidence: 0.8 },
      { relevanceScore: 0.9, currentConfidence: 0.8 },
    ];

    const ranked = rankByScore(items);
    expect(ranked[0].relevanceScore).toBe(0.9);
  });

  it('stale memory (decayed confidence) ranks below fresh memory with similar relevance', () => {
    const stale: RankableItem = { relevanceScore: 0.8, currentConfidence: 0.2 };
    const fresh: RankableItem = { relevanceScore: 0.8, currentConfidence: 1.0 };

    const ranked = rankByScore([stale, fresh]);
    expect(ranked[0]).toBe(fresh);
    expect(ranked[1]).toBe(stale);
  });
});
