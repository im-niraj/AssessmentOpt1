import type {
  ActionAuditLog,
  AgentName,
  AgentTrace,
  AutonomyMode,
  CreateOnboardingCaseInput,
  HumanDecisionRequest,
  OnboardingCase,
  PolicyGateDecision,
  RecommendationOutput,
  WorkflowRun,
} from '@onboarding/shared';

export interface CaseWithLatestRun extends OnboardingCase {
  latestRun: WorkflowRun | null;
}

export interface HealthResponse {
  status: string;
  aiProvider: string;
}

export interface ReviewRunResponse {
  run: WorkflowRun;
  traces: AgentTrace[];
  auditLogs: ActionAuditLog[];
  policyDecision: PolicyGateDecision;
  recommendation: RecommendationOutput;
  case: OnboardingCase | null;
}

export interface RunDetailResponse {
  run: WorkflowRun;
  traces: AgentTrace[];
  auditLogs: ActionAuditLog[];
  case: OnboardingCase | null;
}

async function handleJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as
    | { error?: string; issues?: Array<{ path: Array<string | number>; message: string }> }
    | null;

  if (!res.ok) {
    if (data?.issues && data.issues.length > 0) {
      const details = data.issues
        .slice(0, 4)
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ');
      throw new Error(`${data.error ?? 'Validation error'}: ${details}`);
    }
    throw new Error(data?.error ?? `Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  return handleJsonResponse<HealthResponse>(res);
}

export async function fetchCases(): Promise<CaseWithLatestRun[]> {
  const res = await fetch('/api/cases');
  const data = await handleJsonResponse<{ cases: CaseWithLatestRun[] }>(res);
  return data.cases;
}

export async function createCase(
  payload: CreateOnboardingCaseInput,
): Promise<OnboardingCase> {
  const res = await fetch('/api/cases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJsonResponse<{ case: OnboardingCase }>(res);
  return data.case;
}

export async function startCaseReview(
  caseId: string,
  options: {
    autonomyMode: AutonomyMode;
    simulateFailureAgent?: AgentName;
  },
): Promise<ReviewRunResponse> {
  const res = await fetch(`/api/cases/${encodeURIComponent(caseId)}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return handleJsonResponse<ReviewRunResponse>(res);
}

export async function fetchRunDetail(runId: string): Promise<RunDetailResponse> {
  const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
  return handleJsonResponse<RunDetailResponse>(res);
}

export async function submitHumanDecision(
  runId: string,
  payload: HumanDecisionRequest,
): Promise<RunDetailResponse> {
  const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJsonResponse<RunDetailResponse>(res);
}
