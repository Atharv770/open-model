export type ModelStatus = 'New' | 'Active' | 'Legacy / Deprecated';
export type ModelCategory = 'text' | 'coding' | 'image' | 'vision';

export interface AIModel {
  id: string;
  name: string;
  provider: string;
  category: ModelCategory;
  status: ModelStatus;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  imageLimits?: string;
  freeTierQuota: string;
  isFree: boolean;
  codingOptimized: boolean;
  capabilities: string[];
  releaseDate: string;
  docsUrl: string;
}

export interface ModelsPayload {
  lastSynced: string;
  models: AIModel[];
}

export interface PlatformEntry {
  id: string;
  name: string;
  type: 'CLI Agent' | 'Desktop App' | 'API Router' | 'Local Runner';
  license: string;
  freeTierDetails: string;
  supportedModels: string;
  url: string;
  repoUrl?: string;
}
