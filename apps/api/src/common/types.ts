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

export interface HealthStatus {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  /** Deploy fingerprint — clients/ops can verify Railway is on the expected build. */
  build?: string;
}
