import type { MemoryScope } from '../config/scope.js';

export interface Memory {
  id: string;
  content: string;
  scope: MemoryScope;
  scopeKey: string;
  tags: string[];
  confidence: number;
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string | null;
  accessCount: number;
  source: string | null;
  forgotten: boolean;
}

export interface CreateMemoryInput {
  content: string;
  scope: MemoryScope;
  scopeKey: string;
  tags?: string[];
  source?: string;
}

export interface RecallQuery {
  query: string;
  scope?: MemoryScope;
  scopeKey?: string;
  tags?: string[];
  limit?: number;
}

export interface RecallResult {
  memory: Memory;
  relevanceScore: number;
  conflictMarker?: ConflictMarker;
}

export interface ConflictMarker {
  conflictsWith: string[];
  reason: string;
}
