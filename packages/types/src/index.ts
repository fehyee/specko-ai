export type UserRole = 'USER' | 'ADMIN';

export type AdminTier = 'SUPER' | 'OPERATIONS' | 'SUPPORT';

export type UserStatus = 'ACTIVE' | 'SUSPENDED';

export type InvestigationStatus =
  | 'PENDING'
  | 'COLLECTING'
  | 'ANALYZING'
  | 'COMPLETED'
  | 'FAILED'
  | 'PARTIAL';

export type InvestigationType =
  | 'WALLET'
  | 'TOKEN'
  | 'TRANSACTION'
  | 'CONTRACT'
  | 'COMPARE'
  | 'GENERAL';

export type FindingSeverity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ConfidenceLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  code: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface User {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface Investigation {
  id: string;
  userId: string;
  title: string;
  type: InvestigationType;
  status: InvestigationStatus;
  query: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceItem {
  id: string;
  investigationId: string;
  provider: string;
  domain: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  collectedAt: string;
}

export interface Finding {
  id: string;
  investigationId: string;
  title: string;
  summary: string;
  severity: FindingSeverity;
  confidence: ConfidenceLevel;
  evidenceIds: string[];
  createdAt: string;
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
}
