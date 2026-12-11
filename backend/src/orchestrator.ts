import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  canTransitionWorkflowStatus,
  type ActionAuditLog,
  type AgentFinding,
  type AgentName,
  type AgentTrace,
  type AutonomyMode,
  type CaseReviewStatus,
  type DocumentCompletenessOutput,
  type HumanDecisionRequest,
  type IdentityConsistencyOutput,
  type PolicyGateDecision,
  type RecommendationOutput,
  type RecommendedDecision,
  type RiskIndicatorOutput,
  type RiskLevel,
  type WorkflowRun,
  type WorkflowStatus,
} from '@onboarding/shared';
import {
  DocumentCompletenessAgent,
  IdentityConsistencyAgent,
  RecommendationAgent,
  RiskIndicatorAgent,
  type Agent,
  type AgentExecutionContext,
} from './agents/index.js';
import type { LLMProvider } from './llm/provider.js';
import { evaluatePolicyGate } from './policyGate.js';
import { OnboardingRepository } from './repository.js';

export const DEFAULT_MAX_RETRIES_PER_AGENT = 2;
export const DEFAULT_MAX_STEPS = 12;

export class CaseNotFoundError extends Error {
  constructor(caseId: string) {
    super(`Onboarding case "${caseId}" not found`);
    this.name = 'CaseNotFoundError';
  }
}

export class WorkflowRunNotFoundError extends Error {
  constructor(runId: string) {
    super(`Workflow run "${runId}" not found`);
    this.name = 'WorkflowRunNotFoundError';
  }
}

export class InvalidWorkflowStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidWorkflowStateError';
  }
}

export class MaxStepsExceededError extends Error {
  constructor(maxSteps: number) {
    super(`Supervisor terminated workflow: max step limit (${maxSteps}) exceeded`);
    this.name = 'MaxStepsExceededError';
  }
}

export interface OrchestratorOptions {
  db: Database.Database;
  llm: LLMProvider;
  maxRetriesPerAgent?: number;
  maxSteps?: number;
  now?: () => Date;
}

export interface ReviewRunOptions {
  autonomyMode?: AutonomyMode;
  simulateFailureAgent?: AgentName;
}

export interface ReviewRunResult {
  run: WorkflowRun;
  traces: AgentTrace[];
  auditLogs: ActionAuditLog[];
  policyDecision: PolicyGateDecision;
  recommendation: RecommendationOutput;
}

interface AgentExecutionAttemptResult<TOut> {
  ok: true;
  output: TOut;
  attemptsUsed: number;
}

interface AgentExecutionFailureResult {
  ok: false;
  agentName: AgentName;
  attemptsUsed: number;
  errorMessage: string;
}

type AgentExecutionOutcome<TOut> =
  | AgentExecutionAttemptResult<TOut>
  | AgentExecutionFailureResult;

function mapDecisionToCaseStatus(decision: RecommendedDecision): CaseReviewStatus {
  switch (decision) {
    case 'APPROVE':
      return 'APPROVED';
    case 'REJECT':
      return 'REJECTED';
    case 'REFER_FOR_MANUAL_REVIEW':
      return 'ESCALATED';
  }
}

function extractFindingsAndConfidence(output: unknown): {
  findings: AgentFinding[];
  confidence: number | null;
} {
  if (typeof output !== 'object' || output === null) {
    return { findings: [], confidence: null };
  }
  const record = output as Record<string, unknown>;
  const findings = Array.isArray(record['findings'])
    ? (record['findings'] as AgentFinding[])
    : [];
  const confidence =
    typeof record['confidence'] === 'number' ? record['confidence'] : null;
  return { findings, confidence };
}

export class ReviewOrchestrator {
  private readonly repo: OnboardingRepository;
  private readonly llm: LLMProvider;
  private readonly maxRetriesPerAgent: number;
  private readonly maxSteps: number;
  private readonly nowFn: () => Date;

  private readonly documentAgent = new DocumentCompletenessAgent();
  private readonly identityAgent = new IdentityConsistencyAgent();
  private readonly riskAgent = new RiskIndicatorAgent();
  private readonly recommendationAgent = new RecommendationAgent();

  constructor(options: OrchestratorOptions) {
    this.repo = new OnboardingRepository(options.db);
    this.llm = options.llm;
    this.maxRetriesPerAgent = options.maxRetriesPerAgent ?? DEFAULT_MAX_RETRIES_PER_AGENT;
    this.maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
    this.nowFn = options.now ?? (() => new Date());
  }

  async runReview(
    caseId: string,
    options: ReviewRunOptions = {},
  ): Promise<ReviewRunResult> {
    const onboardingCase = this.repo.getCaseById(caseId);
    if (!onboardingCase) {
      throw new CaseNotFoundError(caseId);
    }

    const autonomyMode: AutonomyMode =
      options.autonomyMode ?? 'HUMAN_APPROVAL_REQUIRED';
    const runId = `run_${crypto.randomUUID()}`;
    const createdAt = this.nowFn().toISOString();

    let run: WorkflowRun = this.repo.insertWorkflowRun({
      id: runId,
      caseId,
      status: 'PENDING',
      autonomyMode,
      recommendedDecision: null,
      finalDecision: null,
      riskLevel: null,
      confidence: null,
      policyAction: null,
      summary: null,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt,
      updatedAt: createdAt,
    });

    this.logAudit({
      caseId,
      workflowRunId: runId,
      actorType: 'SYSTEM',
      actorId: 'orchestrator',
      action: 'WORKFLOW_CREATED',
      previousState: null,
      newState: 'PENDING',
      details: {
        autonomyMode,
        llmProvider: this.llm.name,
        simulateFailureAgent: options.simulateFailureAgent ?? null,
      },
    });

    try {
      // Transition PENDING -> RUNNING
      const startedAt = this.nowFn().toISOString();
      run = this.transitionRun(run, 'RUNNING', {
        startedAt,
      });
      this.repo.updateCaseStatus(caseId, 'IN_REVIEW', startedAt);

      const stepCounter = { count: 0 };
      let docOutput: DocumentCompletenessOutput | null = null;
      let idOutput: IdentityConsistencyOutput | null = null;
      let riskOutput: RiskIndicatorOutput | null = null;
      let recommendation: RecommendationOutput | null = null;
      let failureInfo: AgentExecutionFailureResult | null = null;

      // 1. Document Completeness Agent
      const docResult = await this.executeAgentWithRetries(
        this.documentAgent,
        { onboardingCase },
        run,
        stepCounter,
        options.simulateFailureAgent,
      );
      if (docResult.ok) {
        docOutput = docResult.output;
      } else {
        failureInfo = docResult;
      }

      // 2. Identity Consistency Agent
      if (!failureInfo) {
        const idResult = await this.executeAgentWithRetries(
          this.identityAgent,
          { onboardingCase },
          run,
          stepCounter,
          options.simulateFailureAgent,
        );
        if (idResult.ok) {
          idOutput = idResult.output;
        } else {
          failureInfo = idResult;
        }
      }

      // 3. Risk Indicator Agent
      if (!failureInfo) {
        const riskResult = await this.executeAgentWithRetries(
          this.riskAgent,
          { onboardingCase },
          run,
          stepCounter,
          options.simulateFailureAgent,
        );
        if (riskResult.ok) {
          riskOutput = riskResult.output;
        } else {
          failureInfo = riskResult;
        }
      }

      // 4. Recommendation Agent (Zod-validated handoff of the 3 specialist outputs)
      if (!failureInfo && docOutput && idOutput && riskOutput) {
        const recResult = await this.executeAgentWithRetries(
          this.recommendationAgent,
          {
            onboardingCase,
            documentCompleteness: docOutput,
            identityConsistency: idOutput,
            riskIndicator: riskOutput,
          },
          run,
          stepCounter,
          options.simulateFailureAgent,
        );
        if (recResult.ok) {
          recommendation = recResult.output;
        } else {
          failureInfo = recResult;
        }
      }

      // Graceful fallback on unrecoverable agent failure
      let hasAgentFailures = false;
      let fallbackError: string | null = null;
      if (failureInfo || !recommendation) {
        hasAgentFailures = true;
        const failedAgent = failureInfo?.agentName ?? 'RecommendationAgent';
        const attemptsUsed = failureInfo?.attemptsUsed ?? 1;
        const errorDetail =
          failureInfo?.errorMessage ?? 'Recommendation output unavailable';
        fallbackError = `${failedAgent} failed after ${attemptsUsed} attempt(s): ${errorDetail}`;

        const fallbackRiskLevel: RiskLevel = riskOutput?.riskLevel ?? 'HIGH';
        recommendation = {
          decision: 'REFER_FOR_MANUAL_REVIEW',
          riskLevel: fallbackRiskLevel,
          rationale: `Graceful fallback to REFER_FOR_MANUAL_REVIEW: ${fallbackError}`,
          confidence: 0,
          keyExceptions: [`AGENT_FAILURE:${failedAgent}`],
          findings: [
            {
              code: 'AGENT_FAILURE_FALLBACK',
              severity: 'CRITICAL',
              message: fallbackError,
            },
          ],
        };

        this.logAudit({
          caseId,
          workflowRunId: runId,
          actorType: 'SYSTEM',
          actorId: 'orchestrator',
          action: 'AGENT_FALLBACK_TRIGGERED',
          previousState: 'RUNNING',
          newState: 'RUNNING',
          details: {
            failedAgent,
            attemptsUsed,
            errorMessage: errorDetail,
            fallbackDecision: recommendation.decision,
          },
        });
      }

      const hasExceptions =
        hasAgentFailures ||
        (docOutput !== null && !docOutput.passed) ||
        (idOutput !== null && !idOutput.passed) ||
        (riskOutput !== null &&
          (riskOutput.riskLevel !== 'LOW' || riskOutput.flags.length > 0)) ||
        recommendation.keyExceptions.length > 0;

      // Evaluate Policy Gate (separates AI recommendation from executable action)
      const policyDecision = evaluatePolicyGate({
        autonomyMode,
        recommendation,
        hasAgentFailures,
        hasExceptions,
      });

      this.logAudit({
        caseId,
        workflowRunId: runId,
        actorType: 'SYSTEM',
        actorId: 'policy-gate',
        action: 'POLICY_GATE_EVALUATED',
        previousState: run.status,
        newState: policyDecision.nextWorkflowStatus,
        details: {
          policyDecision,
          recommendedDecision: recommendation.decision,
          riskLevel: recommendation.riskLevel,
          confidence: recommendation.confidence,
        },
      });

      const finishedAt = this.nowFn().toISOString();

      if (
        policyDecision.action === 'AUTO_EXECUTE' &&
        policyDecision.executableDecision !== null
      ) {
        run = this.transitionRun(run, 'COMPLETED', {
          recommendedDecision: recommendation.decision,
          finalDecision: policyDecision.executableDecision,
          riskLevel: recommendation.riskLevel,
          confidence: recommendation.confidence,
          policyAction: policyDecision.action,
          summary: recommendation.rationale,
          errorMessage: null,
          completedAt: finishedAt,
        });

        const nextCaseStatus = mapDecisionToCaseStatus(
          policyDecision.executableDecision,
        );
        this.repo.updateCaseStatus(caseId, nextCaseStatus, finishedAt);

        this.logAudit({
          caseId,
          workflowRunId: runId,
          actorType: 'SYSTEM',
          actorId: 'policy-gate',
          action: 'ACTION_AUTO_EXECUTED',
          previousState: 'IN_REVIEW',
          newState: nextCaseStatus,
          details: {
            executedDecision: policyDecision.executableDecision,
            reason: policyDecision.reason,
          },
        });
      } else {
        run = this.transitionRun(run, 'AWAITING_HUMAN_APPROVAL', {
          recommendedDecision: recommendation.decision,
          finalDecision: null,
          riskLevel: recommendation.riskLevel,
          confidence: recommendation.confidence,
          policyAction: policyDecision.action,
          summary: recommendation.rationale,
          errorMessage: fallbackError,
        });

        this.repo.updateCaseStatus(caseId, 'AWAITING_APPROVAL', finishedAt);

        this.logAudit({
          caseId,
          workflowRunId: runId,
          actorType: 'SYSTEM',
          actorId: 'policy-gate',
          action: 'WORKFLOW_PAUSED_FOR_HUMAN_APPROVAL',
          previousState: 'IN_REVIEW',
          newState: 'AWAITING_APPROVAL',
          details: {
            recommendedDecision: recommendation.decision,
            reason: policyDecision.reason,
          },
        });
      }

      return {
        run,
        traces: this.repo.listAgentTracesByRunId(runId),
        auditLogs: this.repo.listAuditLogsByRunId(runId),
        policyDecision,
        recommendation,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      if (canTransitionWorkflowStatus(run.status, 'FAILED')) {
        const failedAt = this.nowFn().toISOString();
        run = this.transitionRun(run, 'FAILED', {
          errorMessage,
          completedAt: failedAt,
        });
        this.logAudit({
          caseId,
          workflowRunId: runId,
          actorType: 'SYSTEM',
          actorId: 'orchestrator',
          action: 'WORKFLOW_FAILED',
          previousState: 'RUNNING',
          newState: 'FAILED',
          details: { errorMessage },
        });
      }
      throw error;
    }
  }

  recordHumanDecision(
    runId: string,
    request: HumanDecisionRequest,
  ): { run: WorkflowRun; traces: AgentTrace[]; auditLogs: ActionAuditLog[] } {
    const existingRun = this.repo.getWorkflowRunById(runId);
    if (!existingRun) {
      throw new WorkflowRunNotFoundError(runId);
    }

    if (existingRun.status !== 'AWAITING_HUMAN_APPROVAL') {
      throw new InvalidWorkflowStateError(
        `Workflow run "${runId}" is in state "${existingRun.status}" and cannot accept a human decision (expected "AWAITING_HUMAN_APPROVAL").`,
      );
    }

    const completedAt = this.nowFn().toISOString();
    const updatedRun = this.transitionRun(existingRun, 'COMPLETED', {
      finalDecision: request.decision,
      completedAt,
    });

    const nextCaseStatus = mapDecisionToCaseStatus(request.decision);
    this.repo.updateCaseStatus(existingRun.caseId, nextCaseStatus, completedAt);

    this.logAudit({
      caseId: existingRun.caseId,
      workflowRunId: runId,
      actorType: 'HUMAN',
      actorId: request.reviewerId,
      action: 'HUMAN_DECISION_EXECUTED',
      previousState: 'AWAITING_HUMAN_APPROVAL',
      newState: 'COMPLETED',
      details: {
        humanDecision: request.decision,
        recommendedDecision: existingRun.recommendedDecision,
        overrodeRecommendation:
          existingRun.recommendedDecision !== null &&
          existingRun.recommendedDecision !== request.decision,
        notes: request.notes ?? null,
        caseStatus: nextCaseStatus,
      },
    });

    return {
      run: updatedRun,
      traces: this.repo.listAgentTracesByRunId(runId),
      auditLogs: this.repo.listAuditLogsByRunId(runId),
    };
  }

  private async executeAgentWithRetries<TIn, TOut>(
    agent: Agent<TIn, TOut>,
    rawInput: TIn,
    run: WorkflowRun,
    stepCounter: { count: number },
    simulateFailureAgent?: AgentName,
  ): Promise<AgentExecutionOutcome<TOut>> {
    const maxAttempts = this.maxRetriesPerAgent + 1;
    let lastError = 'Unknown agent error';
    let attemptsUsed = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (stepCounter.count >= this.maxSteps) {
        const maxStepsErr = new MaxStepsExceededError(this.maxSteps);
        lastError = maxStepsErr.message;
        return {
          ok: false,
          agentName: agent.id,
          attemptsUsed,
          errorMessage: lastError,
        };
      }

      stepCounter.count += 1;
      attemptsUsed = attempt;
      const stepOrder = stepCounter.count;
      const startTime = Date.now();
      const traceId = `trace_${crypto.randomUUID()}`;
      const createdAt = this.nowFn().toISOString();

      try {
        // Strict Zod-validated handoff input
        const validatedInput = agent.inputSchema.parse(rawInput);

        const ctx: AgentExecutionContext = {
          runId: run.id,
          caseId: run.caseId,
          llm: this.llm,
          attempt,
          now: this.nowFn(),
          simulateFailureAgent,
        };

        const rawOutput = await agent.execute(validatedInput, ctx);
        // Strict Zod-validated handoff output
        const validatedOutput = agent.outputSchema.parse(rawOutput);
        const durationMs = Math.max(0, Date.now() - startTime);
        const { findings, confidence } = extractFindingsAndConfidence(validatedOutput);

        this.repo.insertAgentTrace({
          id: traceId,
          workflowRunId: run.id,
          caseId: run.caseId,
          stepOrder,
          attempt,
          agentName: agent.id,
          status: 'COMPLETED',
          input: validatedInput as Record<string, unknown>,
          output: validatedOutput as Record<string, unknown>,
          findings,
          confidence,
          durationMs,
          errorMessage: null,
          createdAt,
        });

        this.logAudit({
          caseId: run.caseId,
          workflowRunId: run.id,
          actorType: 'AGENT',
          actorId: agent.id,
          action: 'AGENT_STEP_COMPLETED',
          previousState: null,
          newState: 'COMPLETED',
          details: {
            stepOrder,
            attempt,
            durationMs,
            confidence,
            findingCount: findings.length,
          },
        });

        return {
          ok: true,
          output: validatedOutput,
          attemptsUsed,
        };
      } catch (error) {
        const durationMs = Math.max(0, Date.now() - startTime);
        lastError = error instanceof Error ? error.message : String(error);

        this.repo.insertAgentTrace({
          id: traceId,
          workflowRunId: run.id,
          caseId: run.caseId,
          stepOrder,
          attempt,
          agentName: agent.id,
          status: 'FAILED',
          input: (typeof rawInput === 'object' && rawInput !== null
            ? rawInput
            : { rawInput }) as Record<string, unknown>,
          output: null,
          findings: [],
          confidence: null,
          durationMs,
          errorMessage: lastError,
          createdAt,
        });

        this.logAudit({
          caseId: run.caseId,
          workflowRunId: run.id,
          actorType: 'AGENT',
          actorId: agent.id,
          action: attempt < maxAttempts ? 'AGENT_STEP_FAILED_RETRYING' : 'AGENT_STEP_FAILED',
          previousState: null,
          newState: 'FAILED',
          details: {
            stepOrder,
            attempt,
            maxAttempts,
            durationMs,
            errorMessage: lastError,
          },
        });
      }
    }

    return {
      ok: false,
      agentName: agent.id,
      attemptsUsed,
      errorMessage: lastError,
    };
  }

  private transitionRun(
    current: WorkflowRun,
    nextStatus: WorkflowStatus,
    patch: Partial<WorkflowRun> = {},
  ): WorkflowRun {
    if (!canTransitionWorkflowStatus(current.status, nextStatus)) {
      throw new InvalidWorkflowStateError(
        `Invalid workflow state transition: ${current.status} -> ${nextStatus}`,
      );
    }

    const updatedAt = this.nowFn().toISOString();
    const updated: WorkflowRun = {
      ...current,
      ...patch,
      status: nextStatus,
      updatedAt,
    };

    this.repo.updateWorkflowRun(updated);
    this.logAudit({
      caseId: current.caseId,
      workflowRunId: current.id,
      actorType: 'SYSTEM',
      actorId: 'orchestrator',
      action: 'WORKFLOW_STATE_TRANSITION',
      previousState: current.status,
      newState: nextStatus,
      details: {
        from: current.status,
        to: nextStatus,
      },
    });

    return updated;
  }

  private logAudit(params: {
    caseId: string;
    workflowRunId: string | null;
    actorType: ActionAuditLog['actorType'];
    actorId: string;
    action: string;
    previousState: string | null;
    newState: string | null;
    details: Record<string, unknown>;
  }): void {
    this.repo.insertAuditLog({
      id: `audit_${crypto.randomUUID()}`,
      caseId: params.caseId,
      workflowRunId: params.workflowRunId,
      actorType: params.actorType,
      actorId: params.actorId,
      action: params.action,
      previousState: params.previousState,
      newState: params.newState,
      details: params.details,
      createdAt: this.nowFn().toISOString(),
    });
  }
}
