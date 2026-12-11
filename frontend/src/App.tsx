import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type {
  ActionAuditLog,
  AgentName,
  AgentTrace,
  AutonomyMode,
  CaseReviewStatus,
  CreateOnboardingCaseInput,
  PolicyGateDecision,
  RecommendedDecision,
  WorkflowRun,
} from '@onboarding/shared';
import { AGENT_LIST, AGENT_METADATA } from './agentMeta';
import {
  createCase,
  fetchCases,
  fetchHealth,
  fetchRunDetail,
  startCaseReview,
  submitHumanDecision,
  type CaseWithLatestRun,
  type HealthResponse,
} from './api';
import { CaseDetailsPanel } from './components/CaseDetailsPanel';
import { CreateCaseModal } from './components/CreateCaseModal';
import { DecisionBanner } from './components/DecisionBanner';
import { ExecutionTracePanel } from './components/ExecutionTracePanel';

function getCaseStatusBadgeClass(status: CaseReviewStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'badge badge-success';
    case 'REJECTED':
    case 'ESCALATED':
      return 'badge badge-danger';
    case 'AWAITING_APPROVAL':
    case 'REQUEST_INFO':
      return 'badge badge-warning';
    case 'IN_REVIEW':
      return 'badge badge-info';
    case 'NEW':
      return 'badge badge-neutral';
  }
}

type ActiveTab = 'overview' | 'trace' | 'details';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cases, setCases] = useState<CaseWithLatestRun[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  const [activeRun, setActiveRun] = useState<WorkflowRun | null>(null);
  const [traces, setTraces] = useState<AgentTrace[]>([]);
  const [auditLogs, setAuditLogs] = useState<ActionAuditLog[]>([]);
  const [policyDecision, setPolicyDecision] = useState<PolicyGateDecision | null>(null);

  const [autonomyMode, setAutonomyMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED');
  const [simulateFailureAgent, setSimulateFailureAgent] = useState<AgentName | ''>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const [loadingCases, setLoadingCases] = useState(true);
  const [runningReview, setRunningReview] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadRunForCase = useCallback(async (onboardingCase: CaseWithLatestRun | undefined) => {
    if (!onboardingCase?.latestRun) {
      setActiveRun(null);
      setTraces([]);
      setAuditLogs([]);
      setPolicyDecision(null);
      return;
    }
    try {
      const detail = await fetchRunDetail(onboardingCase.latestRun.id);
      setActiveRun(detail.run);
      setTraces(detail.traces);
      setAuditLogs(detail.auditLogs);
      setPolicyDecision(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load workflow run');
    }
  }, []);

  const refreshCases = useCallback(
    async (preferredCaseId?: string) => {
      setLoadingCases(true);
      try {
        const list = await fetchCases();
        setCases(list);
        const nextId =
          preferredCaseId ??
          (selectedCaseId && list.some((c) => c.id === selectedCaseId)
            ? selectedCaseId
            : list[0]?.id ?? null);
        setSelectedCaseId(nextId);
        return { list, nextId };
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to load cases');
        return { list: [] as CaseWithLatestRun[], nextId: null };
      } finally {
        setLoadingCases(false);
      }
    },
    [selectedCaseId],
  );

  useEffect(() => {
    void fetchHealth()
      .then(setHealth)
      .catch(() => setHealth(null));

    void (async () => {
      const { list, nextId } = await refreshCases();
      const initialCase = list.find((c) => c.id === nextId);
      await loadRunForCase(initialCase);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedCase = cases.find((c) => c.id === selectedCaseId) ?? null;

  async function handleSelectCase(caseItem: CaseWithLatestRun) {
    setSelectedCaseId(caseItem.id);
    setErrorBanner(null);
    setInfoBanner(null);
    await loadRunForCase(caseItem);
  }

  async function handleRunReview() {
    if (!selectedCase) return;
    setRunningReview(true);
    setErrorBanner(null);
    setInfoBanner(null);

    try {
      const result = await startCaseReview(selectedCase.id, {
        autonomyMode,
        simulateFailureAgent: simulateFailureAgent || undefined,
      });

      setActiveRun(result.run);
      setTraces(result.traces);
      setAuditLogs(result.auditLogs);
      setPolicyDecision(result.policyDecision);

      const list = await fetchCases();
      setCases(list);
      setInfoBanner(
        result.run.status === 'COMPLETED'
          ? `Review completed and auto-executed (${result.run.finalDecision}).`
          : `Review completed and paused at AWAITING_HUMAN_APPROVAL (AI recommended ${result.run.recommendedDecision}).`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to run review');
    } finally {
      setRunningReview(false);
    }
  }

  async function handleHumanDecision(
    decision: RecommendedDecision,
    reviewerId: string,
    notes: string,
  ) {
    if (!activeRun) return;
    setSubmittingDecision(true);
    setErrorBanner(null);
    setInfoBanner(null);

    try {
      const result = await submitHumanDecision(activeRun.id, {
        decision,
        reviewerId,
        notes: notes || undefined,
      });
      setActiveRun(result.run);
      setTraces(result.traces);
      setAuditLogs(result.auditLogs);
      setPolicyDecision(null);

      const list = await fetchCases();
      setCases(list);
      setInfoBanner(`Human decision "${decision}" recorded by ${reviewerId}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to submit decision');
    } finally {
      setSubmittingDecision(false);
    }
  }

  async function handleCreateCase(payload: CreateOnboardingCaseInput) {
    setErrorBanner(null);
    setInfoBanner(null);
    const created = await createCase(payload);
    const { list } = await refreshCases(created.id);
    const createdItem = list.find((c) => c.id === created.id);
    await loadRunForCase(createdItem);
    setInfoBanner(`Created new onboarding case ${created.caseNumber}.`);
  }

  async function handleJsonUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorBanner(null);
    setInfoBanner(null);

    try {
      const rawText = await file.text();
      const parsed: unknown = JSON.parse(rawText);
      const items = Array.isArray(parsed) ? parsed : [parsed];

      if (items.length === 0) {
        throw new Error('Uploaded JSON file contains no cases.');
      }

      let lastCreatedId: string | undefined;
      for (const item of items) {
        if (typeof item !== 'object' || item === null) {
          throw new Error('Each item in uploaded JSON must be an onboarding case object.');
        }
        const rawObj = { ...(item as Record<string, unknown>) };
        // Remove conflicting id/caseNumber if re-uploading an existing sample so it creates cleanly
        if (typeof rawObj['id'] === 'string' && cases.some((c) => c.id === rawObj['id'])) {
          delete rawObj['id'];
          delete rawObj['caseNumber'];
        }
        const created = await createCase(rawObj as CreateOnboardingCaseInput);
        lastCreatedId = created.id;
      }

      const { list } = await refreshCases(lastCreatedId);
      const selected = list.find((c) => c.id === lastCreatedId);
      await loadRunForCase(selected);
      setInfoBanner(
        `Imported ${items.length} case${items.length > 1 ? 's' : ''} from ${file.name}.`,
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? `JSON upload failed: ${err.message}` : 'Failed to import JSON file',
      );
    }
  }

  return (
    <div>
      <header className="topbar">
        <div className="topbar-title">
          <div className="topbar-logo">MA</div>
          <div>
            <h1>Multi-Agent Onboarding Case Reviewer</h1>
            <p className="topbar-subtitle">
              KYC / AML Multi-Agent Supervisor &bull; Policy-Gated Human-in-the-Loop Workbench
            </p>
          </div>
        </div>
        <div className="topbar-meta">
          <span className="status-pill">
            <span className={`status-dot ${health ? '' : 'offline'}`} />
            {health ? `API Online (${health.aiProvider})` : 'API Disconnected'}
          </span>
          <span className="status-pill">{cases.length} Cases</span>
        </div>
      </header>

      <div className="workspace">
        {/* LEFT PANEL */}
        <aside className="sidebar">
          <div className="card">
            <div className="card-header">
              <h2>Onboarding Cases</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void refreshCases()}
                disabled={loadingCases}
              >
                Refresh
              </button>
            </div>
            <div className="card-body">
              <div className="case-actions-row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowCreateModal(true)}
                >
                  + New Case
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleJsonUpload}
                />
              </div>

              {loadingCases && cases.length === 0 ? (
                <p className="form-hint">Loading cases...</p>
              ) : cases.length === 0 ? (
                <p className="form-hint">
                  No cases found. Create a case, upload JSON, or run <code>npm run db:seed</code>.
                </p>
              ) : (
                <div className="case-list">
                  {cases.map((item) => {
                    const isSelected = item.id === selectedCaseId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`case-item ${isSelected ? 'active' : ''}`}
                        onClick={() => void handleSelectCase(item)}
                      >
                        <div className="case-item-top">
                          <span className="case-item-number">{item.caseNumber}</span>
                          <span className={getCaseStatusBadgeClass(item.status)}>
                            {item.status}
                          </span>
                        </div>
                        <div className="case-item-name">
                          {item.customerProfile.firstName} {item.customerProfile.lastName}
                        </div>
                        <div className="case-item-meta">
                          <span className="badge badge-neutral">
                            {item.customerProfile.customerType}
                          </span>
                          <span
                            className={`badge ${
                              item.basicRiskIndicators.declaredRiskTier === 'HIGH'
                                ? 'badge-danger'
                                : item.basicRiskIndicators.declaredRiskTier === 'MEDIUM'
                                  ? 'badge-warning'
                                  : 'badge-success'
                            }`}
                          >
                            Risk: {item.basicRiskIndicators.declaredRiskTier}
                          </span>
                          {item.latestRun && (
                            <span className="badge badge-info">
                              Run: {item.latestRun.status}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>Review Execution Controls</h2>
            </div>
            <div className="card-body">
              <div className="form-field">
                <span className="form-label">Autonomy Mode (Policy Gate)</span>
                <label
                  className={`autonomy-option ${
                    autonomyMode === 'HUMAN_APPROVAL_REQUIRED' ? 'selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="autonomyMode"
                    value="HUMAN_APPROVAL_REQUIRED"
                    checked={autonomyMode === 'HUMAN_APPROVAL_REQUIRED'}
                    onChange={() => setAutonomyMode('HUMAN_APPROVAL_REQUIRED')}
                  />
                  <div>
                    <div className="autonomy-option-title">HUMAN_APPROVAL_REQUIRED</div>
                    <div className="autonomy-option-desc">
                      Always pauses at AWAITING_HUMAN_APPROVAL until a human compliance officer
                      acts.
                    </div>
                  </div>
                </label>

                <label
                  className={`autonomy-option ${
                    autonomyMode === 'HUMAN_REVIEW_ON_EXCEPTION' ? 'selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="autonomyMode"
                    value="HUMAN_REVIEW_ON_EXCEPTION"
                    checked={autonomyMode === 'HUMAN_REVIEW_ON_EXCEPTION'}
                    onChange={() => setAutonomyMode('HUMAN_REVIEW_ON_EXCEPTION')}
                  />
                  <div>
                    <div className="autonomy-option-title">HUMAN_REVIEW_ON_EXCEPTION</div>
                    <div className="autonomy-option-desc">
                      Auto-executes APPROVE only when Low Risk, zero exceptions/failures, and
                      confidence &ge; 85%.
                    </div>
                  </div>
                </label>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="simulate-failure-select">
                  Simulate Agent Failure (Optional)
                </label>
                <select
                  id="simulate-failure-select"
                  className="select"
                  value={simulateFailureAgent}
                  onChange={(e) => setSimulateFailureAgent(e.target.value as AgentName | '')}
                >
                  <option value="">None (Normal Execution)</option>
                  {AGENT_LIST.map((agentId) => (
                    <option key={agentId} value={agentId}>
                      {AGENT_METADATA[agentId].displayName}
                    </option>
                  ))}
                </select>
                <span className="form-hint">
                  Triggers retries (up to 2x) and graceful fallback to REFER_FOR_MANUAL_REVIEW.
                </span>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={!selectedCase || runningReview}
                onClick={() => void handleRunReview()}
              >
                {runningReview ? 'Running 4-Agent Review...' : 'Run Multi-Agent Review'}
              </button>
            </div>
          </div>
        </aside>

        {/* RIGHT PANEL */}
        <main className="main-panel">
          {errorBanner && <div className="alert alert-error">{errorBanner}</div>}
          {infoBanner && <div className="alert alert-info">{infoBanner}</div>}

          {!selectedCase ? (
            <div className="card">
              <div className="empty-state">
                <h3>Select an Onboarding Case</h3>
                <p>
                  Choose a synthetic case from the left panel, create a new case, or upload a JSON
                  case file to begin.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Case Header */}
              <div className="card">
                <div className="card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#2563eb' }}>
                      {selectedCase.caseNumber} &bull; ID: <code>{selectedCase.id}</code>
                    </div>
                    <h2 style={{ margin: '0.15rem 0 0', fontSize: '1.25rem' }}>
                      {selectedCase.customerProfile.firstName}{' '}
                      {selectedCase.customerProfile.lastName}
                    </h2>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="badge badge-neutral">
                      {selectedCase.customerProfile.customerType}
                    </span>
                    <span className={getCaseStatusBadgeClass(selectedCase.status)}>
                      Case Status: {selectedCase.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* AI Recommendation vs Executed Action Banner */}
              {activeRun && (
                <DecisionBanner
                  run={activeRun}
                  policyDecision={policyDecision}
                  submittingDecision={submittingDecision}
                  onHumanDecision={handleHumanDecision}
                />
              )}

              {/* Tabbed Trace & Case Details Card */}
              <div className="card">
                <div className="tabs">
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
                    onClick={() => setActiveTab('overview')}
                  >
                    Full View (Trace + Case Details)
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'trace' ? 'active' : ''}`}
                    onClick={() => setActiveTab('trace')}
                  >
                    Execution Trace ({traces.length})
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'details' ? 'active' : ''}`}
                    onClick={() => setActiveTab('details')}
                  >
                    Case Details (6 Sections)
                  </button>
                </div>

                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  {(activeTab === 'overview' || activeTab === 'trace') && (
                    <div>
                      <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.95rem' }}>
                        Multi-Agent Execution Trace Timeline
                      </h3>
                      <ExecutionTracePanel traces={traces} auditLogs={auditLogs} />
                    </div>
                  )}

                  {(activeTab === 'overview' || activeTab === 'details') && (
                    <div>
                      <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.95rem' }}>
                        Onboarding Case Record (All 6 Sections)
                      </h3>
                      <CaseDetailsPanel onboardingCase={selectedCase} />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {showCreateModal && (
        <CreateCaseModal
          onClose={() => setShowCreateModal(false)}
          onSubmit={handleCreateCase}
        />
      )}
    </div>
  );
}
