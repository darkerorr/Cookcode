import type {
  ChatRequest,
  ChatResult,
  ModelCapabilities,
  ModelInfo,
  ProtocolId,
  ProviderConfig,
  ProviderError,
  StreamEvent,
} from '@cookcode/shared';
import type { Transport } from './transport';

export interface AdapterContext {
  provider: ProviderConfig;
  transport: Transport;
}

/** Explicit declaration of what an adapter can do. Nothing is implied. */
export interface AdapterFeatures {
  listModels: boolean;
  modelDetails: boolean;
  streaming: boolean;
  systemPrompt: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  /** Number of models seen while testing, when the test used the listing endpoint. */
  modelCount?: number;
  error?: ProviderError;
  /** Human-readable account of what was checked. */
  detail: string;
}

export type DiscoveredModel = Omit<ModelInfo, 'providerId'>;

export interface ProviderAdapter {
  readonly protocol: ProtocolId;
  readonly label: string;
  readonly features: AdapterFeatures;
  /** Default model-listing path relative to the base URL. */
  readonly defaultModelsPath: string;

  testConnection(ctx: AdapterContext): Promise<ConnectionTestResult>;
  listModels(ctx: AdapterContext): Promise<DiscoveredModel[]>;
  getModelDetails(ctx: AdapterContext, modelId: string): Promise<DiscoveredModel | undefined>;
  sendMessage(ctx: AdapterContext, req: ChatRequest, signal?: AbortSignal): Promise<ChatResult>;
  streamMessage(ctx: AdapterContext, req: ChatRequest, signal?: AbortSignal): AsyncIterable<StreamEvent>;
  /** Capabilities inferred for a model id when the listing gave none. Never guesses: returns 'unknown'. */
  getCapabilities(model: Pick<ModelInfo, 'modelId' | 'capabilities'>): ModelCapabilities;
  normalizeError(err: unknown): ProviderError;
}
