export type CheckType = "live" | "google" | "ahrefs";

export type CheckStatus = "passed" | "failed" | "error" | "unknown";

export interface CheckResult {
  status: CheckStatus;
  evidence: Record<string, unknown>;
}

export interface PlacementToCheck {
  id: string;
  sourceUrl: string;
  normalizedSourceUrl: string;
  targetUrl: string | null;
  normalizedTargetUrl: string | null;
  anchor: string | null;
  liveStatus: string;
  googleStatus: string;
  ahrefsStatus: string;
  lastCheckedAt: Date | null;
}

export interface VerificationProgress {
  total: number;
  completed: number;
  passed: number;
  failed: number;
  errors: number;
  checkType: CheckType;
}
