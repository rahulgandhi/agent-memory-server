import type { MemoryRepository, UpdateMemoryInput } from '../storage/memoryRepository.js';
import type { RetrievalService } from '../search/retrievalService.js';
import type { EmbeddingProvider } from '../embeddings/embeddingProvider.js';
import type { CreateMemoryInput, Memory, RecallQuery, RecallResult } from './types.js';
import { computeConfidence } from './confidence.js';
import { rankByScore } from './ranking.js';
import { annotateConflicts } from './conflicts.js';

/**
 * Domain service that orchestrates remember, recall, forget, confirm, and update
 * operations across the storage and retrieval layers, applying confidence decay,
 * ranking, and conflict detection.
 */
export class MemoryService {
  private repo: MemoryRepository;
  private retrieval: RetrievalService;

  constructor(repo: MemoryRepository, retrieval: RetrievalService, _provider: EmbeddingProvider) {
    this.repo = repo;
    this.retrieval = retrieval;
  }

  /**
   * Store a new memory and index it for retrieval.
   */
  async remember(input: CreateMemoryInput): Promise<Memory> {
    const memory = this.repo.create(input);
    await this.retrieval.indexMemory(memory.id, memory.content);
    return memory;
  }

  /**
   * Recall memories matching a query, with confidence decay, ranking, and conflict annotation.
   */
  async recall(query: RecallQuery): Promise<RecallResult[]> {
    const retrievalResults = await this.retrieval.recall(query);

    if (retrievalResults.length === 0) {
      return [];
    }

    const now = new Date();
    const results: RecallResult[] = [];

    for (const rr of retrievalResults) {
      const memory = this.repo.getById(rr.memoryId);
      if (!memory) continue;

      const currentConfidence = computeConfidence(memory, now);

      results.push({
        memory: { ...memory, confidence: currentConfidence },
        relevanceScore: rr.relevanceScore,
      });
    }

    // Rank by combined score
    const ranked = rankByScore(
      results.map((r) => ({
        ...r,
        currentConfidence: r.memory.confidence,
      })),
    );

    // Annotate conflicts using the minimum returned relevance as threshold
    // (retrieval service already filtered for relevance)
    const minRelevance = Math.min(...ranked.map((r) => r.relevanceScore));
    const annotated = annotateConflicts(ranked, minRelevance);

    // Mark all returned memories as accessed
    for (const result of annotated) {
      this.repo.markAccessed(result.memory.id);
    }

    return annotated;
  }

  /**
   * Soft-delete a memory and remove it from the vector index.
   */
  async forget(id: string): Promise<void> {
    this.repo.forget(id);
    this.retrieval.removeMemory(id);
  }

  /**
   * Confirm a memory, resetting its confidence to 1.0.
   */
  async confirm(id: string): Promise<Memory> {
    return this.repo.confirm(id);
  }

  /**
   * Update a memory's content and/or tags. Re-indexes if content changed.
   */
  async update(id: string, input: { content?: string; tags?: string[] }): Promise<Memory> {
    const updated = this.repo.update(id, input);
    if (input.content) {
      this.retrieval.removeMemory(id);
      await this.retrieval.indexMemory(id, updated.content);
    }
    return updated;
  }

  /**
   * Get a single memory by ID with current confidence applied.
   */
  getById(id: string): Memory | null {
    const memory = this.repo.getById(id);
    if (!memory) return null;
    const currentConfidence = computeConfidence(memory);
    return { ...memory, confidence: currentConfidence };
  }
}
