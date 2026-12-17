export type AiProviderId = 'gemini' | 'anthropic' | 'openai' | 'deepseek' | 'ollama';

export type AiRoutingMode = 'multi_provider' | 'single_provider';

export type AiTaskCategory =
  | 'agronomy_deep'
  | 'daily_assistant'
  | 'document_ocr'
  | 'data_calculation'
  | 'chat_analysis'
  | 'feedback_agent';

export type NetworkTransportMode = 'CLOUD' | 'LAN';
export type AiExecutionEngine = 'CLOUD_API' | 'LOCAL_OLLAMA';
export type OllamaModelOption = 'gemma2:9b' | 'qwen2.5:14b' | 'llama3.2-vision:11b';

export interface AiTaskRouteRule {
  task: AiTaskCategory;
  labelKa: string;
  labelEn: string;
  primaryProvider: AiProviderId;
  primaryModelLabel: string;
  primaryModelApi: string;
  fallbackProvider: AiProviderId;
  fallbackModelLabel: string;
  fallbackModelApi: string;
  isFreeSystemService?: boolean;
  baseCreditWeight: number;
}

export interface AiRouterConfig {
  routingMode: AiRoutingMode;
  singleProvider: AiProviderId;
  singleProviderModelLabel?: string;
  allowEmergencyFallback: boolean;
  markupMultiplier: number; // e.g., 2.5 = 2.5x real token cost
  freeTierDailyLimit: number; // e.g., 4 requests/day
  routes: Record<AiTaskCategory, AiTaskRouteRule>;
  updatedAt: string;
  updatedBy?: string;
}

export interface AiProviderHealth {
  provider: AiProviderId;
  displayName: string;
  configuredOnServer: boolean;
  envVarName?: string;
  keySource?: string | null;
  maskedKey?: string | null;
  requestsSucceeded: number;
  requestsFailed: number;
  fallbacksTriggered: number;
  avgLatencyMs: number;
  lastError?: string | null;
  lastUsedAt?: string | null;
}

export type AiDiagnosticErrorCategory =
  | 'OK'
  | 'MISSING_SECRET'
  | 'PREPAYMENT_DEPLETED_402'
  | 'INVALID_KEY_401'
  | 'PERMISSION_DENIED_403'
  | 'QUOTA_EXCEEDED_429'
  | 'MODEL_NOT_FOUND_404'
  | 'NETWORK_ERROR'
  | 'UPSTREAM_ERROR';

export interface AiProviderDiagnosticResult {
  ok: boolean;
  provider: AiProviderId;
  displayName: string;
  envVarName: string;
  keySource: string | null;
  maskedKey: string | null;
  modelTested: string;
  statusCode: number;
  errorCategory: AiDiagnosticErrorCategory;
  reason: string;
  reasonKa: string;
  nextStep: string;
  nextStepKa: string;
  rawError?: string | null;
  latencyMs: number;
  preview?: string | null;
  testedAt: string;
}

export interface AiBillingMeter {
  providerUsed: AiProviderId;
  modelUsed: string;
  fallbackTriggered: boolean;
  fallbackFrom?: AiProviderId | null;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  rawCostUsd: number;
  markupMultiplier: number;
  billedCredits: number;
  isFreeSystemService: boolean;
}

export interface FeedbackContextSnapshot {
  orgId: string;
  orgName?: string;
  userId: string;
  userUniqueId?: string;
  userName?: string;
  userEmail?: string;
  currentModule: string;
  deviceType: string;
  viewport?: string;
  lastSystemLog?: string;
  lastErrorCode?: string;
  capturedAt: string;
}

export type FeedbackTicketType = 'Bug' | 'Feature Request' | 'UX Improvement';
export type FeedbackTicketPriority = 'Low' | 'Medium' | 'Critical';
export type FeedbackTicketStatus = 'open' | 'in_review' | 'resolved';

export interface FeedbackTicketBridgeState {
  status: 'not_sent' | 'queued' | 'dispatched' | 'failed';
  targetAgent?: string;
  dispatchedAt?: string;
  httpStatus?: number;
  remoteTicketId?: string;
  lastError?: string;
}

export interface FeedbackTicket {
  id: string;
  organizationId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  type: FeedbackTicketType;
  priority: FeedbackTicketPriority;
  status: FeedbackTicketStatus;
  title: string;
  userTranscript: string;
  aiSummary: string;
  technicalResolutionPath: string;
  module: string;
  deviceType: string;
  lastErrorLog?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedBy?: string;
  agentsBridge?: FeedbackTicketBridgeState;
}

export interface AgrimapAgentsBridgeConfig {
  webhookUrl: string;
  targetAgent: string;
  autoForward: boolean;
  hasApiKeyConfigured: boolean;
  source: 'env' | 'runtime' | 'unconfigured';
  pullEndpointPath: string;
  updatedAt?: string;
}

export interface CompanyPooledWallet {
  id: string; // e.g., Comp-XXXXX or orgId
  walletType: 'individual' | 'company_pooled';
  ownerCode: string; // I-XXXXX or Comp-XXXXX
  organizationId?: string;
  userId?: string;
  balanceCredits: number;
  totalPurchasedCredits: number;
  totalConsumedCredits: number;
  dailyFreeUsed: number;
  dailyFreeDate: string; // YYYY-MM-DD
  dailyFreeLimit: number;
  markupMultiplier: number;
  updatedAt: string;
  employeeUsage: Record<
    string,
    {
      userId: string;
      userName: string;
      userCode?: string;
      creditsUsed: number;
      requestsCount: number;
      lastModule: string;
      lastUsedAt: string;
    }
  >;
}

export interface ZeroLagKnowledgeRecord {
  id: string;
  organizationId: string;
  region?: string;
  crop?: string;
  variety?: string;
  fertilizerUsed?: string;
  yieldKgPerHa?: number;
  sourceModule: 'soil' | 'spraying' | 'harvest' | 'communicator' | 'agronomy' | 'protocol';
  categoryTag: string; // e.g., #მორწყვა, /სექტორი-4, *protocol
  title: string;
  compactIndexText: string; // Strictly <= 1800 bytes lightweight index
  problemSummary?: string;
  solutionProtocol?: string;
  linkedModuleRef?: string;
  authorId: string;
  authorName: string;
  authorCode?: string;
  createdAt: string;
  synthesizedAt?: string;
  sizeBytes: number;
}

export interface PrivateAiInstallRequest {
  id: string;
  organizationId: string;
  organizationName: string;
  requesterUserId: string;
  requesterName: string;
  requesterEmail: string;
  contactPhone?: string;
  preferredModel: OllamaModelOption;
  hardwareTier: '32GB_CPU' | '64GB_GPU_RTX' | 'ENTERPRISE_A100';
  networkMode: NetworkTransportMode;
  notes?: string;
  status: 'requested' | 'scheduled' | 'installed';
  createdAt: string;
}

export const ROOT_SUPER_ADMIN_EMAILS = [
  'giorgi.nishno@gmail.com',
  'giorgi@agrimap.pro',
  'nishno@agrimap.pro',
  'admin@agrimap.io'
] as const;

export function isRootSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (ROOT_SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}
