import {
  PolicyGateDecisionSchema,
  type AutonomyMode,
  type PolicyGateDecision,
  type RecommendationOutput,
} from '@onboarding/shared';

export const AUTO_APPROVE_MIN_CONFIDENCE = 0.85;

export interface PolicyGateInput {
  autonomyMode: AutonomyMode;
  recommendation: RecommendationOutput;
  hasAgentFailures: boolean;
  hasExceptions: boolean;
}

/**
 * Separates the AI recommendation from the executable workflow action.
 *
 * - HUMAN_APPROVAL_REQUIRED: always pauses at AWAITING_HUMAN_APPROVAL until a human acts.
 * - HUMAN_REVIEW_ON_EXCEPTION: auto-executes APPROVE only when risk is LOW,
 *   there are zero agent failures/exceptions, and confidence >= 0.85;
 *   otherwise escalates to AWAITING_HUMAN_APPROVAL.
 */
export function evaluatePolicyGate(input: PolicyGateInput): PolicyGateDecision {
  const { autonomyMode, recommendation, hasAgentFailures, hasExceptions } = input;

  const isApproveRecommendation = recommendation.decision === 'APPROVE';
  const isLowRisk = recommendation.riskLevel === 'LOW';
  const zeroFailuresAndExceptions =
    !hasAgentFailures && !hasExceptions && recommendation.keyExceptions.length === 0;
  const meetsConfidenceThreshold =
    recommendation.confidence >= AUTO_APPROVE_MIN_CONFIDENCE;

  const checks = {
    autonomyMode,
    isApproveRecommendation,
    isLowRisk,
    zeroFailuresAndExceptions,
    meetsConfidenceThreshold,
  };

  if (autonomyMode === 'HUMAN_APPROVAL_REQUIRED') {
    return PolicyGateDecisionSchema.parse({
      action: 'REQUIRE_HUMAN_APPROVAL',
      executableDecision: null,
      nextWorkflowStatus: 'AWAITING_HUMAN_APPROVAL',
      reason:
        'Autonomy mode is HUMAN_APPROVAL_REQUIRED; all AI recommendations require explicit human approval before execution.',
      checks,
    });
  }

  const canAutoApprove =
    isApproveRecommendation &&
    isLowRisk &&
    zeroFailuresAndExceptions &&
    meetsConfidenceThreshold;

  if (canAutoApprove) {
    return PolicyGateDecisionSchema.parse({
      action: 'AUTO_EXECUTE',
      executableDecision: 'APPROVE',
      nextWorkflowStatus: 'COMPLETED',
      reason: `Auto-executed APPROVE under HUMAN_REVIEW_ON_EXCEPTION (risk=LOW, exceptions=0, confidence=${recommendation.confidence.toFixed(2)} >= ${AUTO_APPROVE_MIN_CONFIDENCE}).`,
      checks,
    });
  }

  const failedReasons: string[] = [];
  if (!isApproveRecommendation) {
    failedReasons.push(`recommendation is ${recommendation.decision} (not APPROVE)`);
  }
  if (!isLowRisk) {
    failedReasons.push(`risk level is ${recommendation.riskLevel} (not LOW)`);
  }
  if (!zeroFailuresAndExceptions) {
    failedReasons.push(
      hasAgentFailures
        ? 'agent execution failure occurred'
        : 'one or more verification exceptions were detected',
    );
  }
  if (!meetsConfidenceThreshold) {
    failedReasons.push(
      `confidence ${recommendation.confidence.toFixed(2)} < ${AUTO_APPROVE_MIN_CONFIDENCE}`,
    );
  }

  return PolicyGateDecisionSchema.parse({
    action: 'REQUIRE_HUMAN_APPROVAL',
    executableDecision: null,
    nextWorkflowStatus: 'AWAITING_HUMAN_APPROVAL',
    reason: `Escalated to human review under HUMAN_REVIEW_ON_EXCEPTION: ${failedReasons.join('; ')}.`,
    checks,
  });
}
