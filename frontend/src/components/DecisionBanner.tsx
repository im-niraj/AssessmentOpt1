import { useState } from 'react';
import type {
  PolicyGateDecision,
  RecommendedDecision,
  RiskLevel,
  WorkflowRun,
} from '@onboarding/shared';

function getDecisionBadgeClass(decision: RecommendedDecision | null): string {
  switch (decision) {
    case 'APPROVE':
      return 'badge badge-success';
    case 'REJECT':
      return 'badge badge-danger';
    case 'REFER_FOR_MANUAL_REVIEW':
      return 'badge badge-warning';
    default:
      return 'badge badge-neutral';
  }
}

function getRiskBadgeClass(risk: RiskLevel | null): string {
  switch (risk) {
    case 'LOW':
      return 'badge badge-success';
    case 'MEDIUM':
      return 'badge badge-warning';
    case 'HIGH':
    case 'CRITICAL':
      return 'badge badge-danger';
    default:
      return 'badge badge-neutral';
  }
}

interface DecisionBannerProps {
  run: WorkflowRun;
  policyDecision: PolicyGateDecision | null;
  submittingDecision: boolean;
  onHumanDecision: (
    decision: RecommendedDecision,
    reviewerId: string,
    notes: string,
  ) => Promise<void>;
}

export function DecisionBanner({
  run,
  policyDecision,
  submittingDecision,
  onHumanDecision,
}: DecisionBannerProps) {
  const [reviewerId, setReviewerId] = useState('compliance-officer');
  const [notes, setNotes] = useState('');

  const headerClass =
    run.status === 'COMPLETED'
      ? 'status-completed'
      : run.status === 'AWAITING_HUMAN_APPROVAL'
        ? 'status-awaiting'
        : run.status === 'FAILED'
          ? 'status-failed'
          : '';

  const isPaused = run.status === 'AWAITING_HUMAN_APPROVAL';

  async function handleAction(decision: RecommendedDecision) {
    await onHumanDecision(decision, reviewerId.trim() || 'compliance-officer', notes.trim());
    setNotes('');
  }

  return (
    <div className="decision-banner">
      <div className={`decision-banner-header ${headerClass}`}>
        <div>
          <strong style={{ fontSize: '0.92rem' }}>Workflow Run:</strong>{' '}
          <code style={{ fontSize: '0.82rem' }}>{run.id}</code>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
          <span className="badge badge-neutral">Mode: {run.autonomyMode}</span>
          <span
            className={`badge ${
              run.status === 'COMPLETED'
                ? 'badge-success'
                : run.status === 'AWAITING_HUMAN_APPROVAL'
                  ? 'badge-warning'
                  : run.status === 'FAILED'
                    ? 'badge-danger'
                    : 'badge-info'
            }`}
          >
            Workflow: {run.status}
          </span>
        </div>
      </div>

      {/* Explicit separation: AI Recommendation vs Executed Action */}
      <div className="decision-comparison">
        <div className="decision-box">
          <div className="decision-box-label">AI Recommendation (Advisory)</div>
          <div className="decision-box-value">
            <span className={getDecisionBadgeClass(run.recommendedDecision)}>
              {run.recommendedDecision ?? 'NONE'}
            </span>
            {run.riskLevel && (
              <span className={getRiskBadgeClass(run.riskLevel)}>
                Risk: {run.riskLevel}
              </span>
            )}
            {run.confidence !== null && (
              <span className="badge badge-info">
                Confidence: {Math.round(run.confidence * 100)}%
              </span>
            )}
          </div>
          <p className="decision-box-summary">
            {run.summary ?? 'No recommendation rationale recorded.'}
          </p>
        </div>

        <div className="decision-box">
          <div className="decision-box-label">Executed Action (Policy-Gated)</div>
          <div className="decision-box-value">
            {run.finalDecision ? (
              <>
                <span className={getDecisionBadgeClass(run.finalDecision)}>
                  EXECUTED: {run.finalDecision}
                </span>
                {run.policyAction === 'AUTO_EXECUTE' ? (
                  <span className="badge badge-success">Auto-Executed by Policy Gate</span>
                ) : (
                  <span className="badge badge-info">Executed by Human Reviewer</span>
                )}
              </>
            ) : (
              <>
                <span className="badge badge-warning">NOT YET EXECUTED — PAUSED</span>
                <span className="badge badge-neutral">Awaiting Human Approval</span>
              </>
            )}
          </div>
          <p className="decision-box-summary">
            {policyDecision
              ? policyDecision.reason
              : run.finalDecision
                ? `Completed at ${run.completedAt ?? run.updatedAt}.`
                : 'Policy gate withheld execution until a human compliance officer reviews and decides.'}
          </p>

          {policyDecision && (
            <div className="policy-checks">
              <span
                className={`badge ${policyDecision.checks.isApproveRecommendation ? 'badge-success' : 'badge-neutral'}`}
              >
                {policyDecision.checks.isApproveRecommendation ? '✓' : '✕'} Approve Rec
              </span>
              <span
                className={`badge ${policyDecision.checks.isLowRisk ? 'badge-success' : 'badge-danger'}`}
              >
                {policyDecision.checks.isLowRisk ? '✓' : '✕'} Low Risk
              </span>
              <span
                className={`badge ${policyDecision.checks.zeroFailuresAndExceptions ? 'badge-success' : 'badge-danger'}`}
              >
                {policyDecision.checks.zeroFailuresAndExceptions ? '✓' : '✕'} Zero Exceptions
              </span>
              <span
                className={`badge ${policyDecision.checks.meetsConfidenceThreshold ? 'badge-success' : 'badge-warning'}`}
              >
                {policyDecision.checks.meetsConfidenceThreshold ? '✓' : '✕'} Confidence &ge; 85%
              </span>
            </div>
          )}
        </div>
      </div>

      {isPaused && (
        <div className="human-action-panel">
          <h4>Human Compliance Decision Required</h4>
          <div className="human-action-grid">
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="reviewer-id-input">
                Reviewer ID
              </label>
              <input
                id="reviewer-id-input"
                className="input"
                value={reviewerId}
                onChange={(e) => setReviewerId(e.target.value)}
                placeholder="e.g., officer_jane"
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="reviewer-note-input">
                Reviewer Note (recorded in audit log)
              </label>
              <input
                id="reviewer-note-input"
                className="input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional rationale for approval, rejection, or escalation..."
              />
            </div>
          </div>

          <div className="human-action-buttons">
            <button
              type="button"
              className="btn btn-success"
              disabled={submittingDecision}
              onClick={() => handleAction('APPROVE')}
            >
              {submittingDecision ? 'Submitting...' : 'Approve Case'}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={submittingDecision}
              onClick={() => handleAction('REJECT')}
            >
              Reject Case
            </button>
            <button
              type="button"
              className="btn btn-warning"
              disabled={submittingDecision}
              onClick={() => handleAction('REFER_FOR_MANUAL_REVIEW')}
            >
              Escalate / Manual EDD
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
