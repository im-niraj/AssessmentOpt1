import type Database from 'better-sqlite3';
import {
  ActionAuditLogSchema,
  AgentTraceSchema,
  OnboardingCaseSchema,
  WorkflowRunSchema,
  type ActionAuditLog,
  type AgentTrace,
  type CaseReviewStatus,
  type OnboardingCase,
  type WorkflowRun,
} from '@onboarding/shared';

interface CaseRow {
  id: string;
  case_number: string;
  customer_name: string;
  customer_type: string;
  status: string;
  declared_risk_tier: string;
  payload_json: string;
  created_at: string;
  updated_at: string;
}

interface WorkflowRunRow {
  id: string;
  case_id: string;
  status: string;
  autonomy_mode: string;
  recommended_decision: string | null;
  final_decision: string | null;
  risk_level: string | null;
  confidence: number | null;
  policy_action: string | null;
  summary: string | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface AgentTraceRow {
  id: string;
  workflow_run_id: string;
  case_id: string;
  step_order: number;
  attempt: number;
  agent_name: string;
  status: string;
  input_json: string;
  output_json: string | null;
  findings_json: string;
  confidence: number | null;
  duration_ms: number | null;
  error_message: string | null;
  created_at: string;
}

interface ActionAuditLogRow {
  id: string;
  case_id: string;
  workflow_run_id: string | null;
  actor_type: string;
  actor_id: string;
  action: string;
  previous_state: string | null;
  new_state: string | null;
  details_json: string;
  created_at: string;
}

export class OnboardingRepository {
  constructor(private readonly db: Database.Database) {}

  listCases(): OnboardingCase[] {
    const rows = this.db
      .prepare('SELECT * FROM cases ORDER BY created_at DESC')
      .all() as CaseRow[];
    return rows.map((row) => this.mapCaseRow(row));
  }

  getCaseById(caseId: string): OnboardingCase | null {
    const row = this.db
      .prepare('SELECT * FROM cases WHERE id = ?')
      .get(caseId) as CaseRow | undefined;
    return row ? this.mapCaseRow(row) : null;
  }

  insertCase(onboardingCase: OnboardingCase): OnboardingCase {
    const validated = OnboardingCaseSchema.parse(onboardingCase);
    const customerName = `${validated.customerProfile.firstName} ${validated.customerProfile.lastName}`;
    this.db
      .prepare(
        `
        INSERT INTO cases (
          id,
          case_number,
          customer_name,
          customer_type,
          status,
          declared_risk_tier,
          payload_json,
          created_at,
          updated_at
        ) VALUES (
          @id,
          @case_number,
          @customer_name,
          @customer_type,
          @status,
          @declared_risk_tier,
          @payload_json,
          @created_at,
          @updated_at
        )
      `,
      )
      .run({
        id: validated.id,
        case_number: validated.caseNumber,
        customer_name: customerName,
        customer_type: validated.customerProfile.customerType,
        status: validated.status,
        declared_risk_tier: validated.basicRiskIndicators.declaredRiskTier,
        payload_json: JSON.stringify(validated),
        created_at: validated.createdAt,
        updated_at: validated.updatedAt,
      });

    return validated;
  }

  updateCaseStatus(caseId: string, status: CaseReviewStatus, updatedAt: string): void {
    const existing = this.getCaseById(caseId);
    if (!existing) {
      return;
    }
    const updatedCase: OnboardingCase = {
      ...existing,
      status,
      updatedAt,
    };
    this.db
      .prepare(
        `
        UPDATE cases
        SET status = @status,
            payload_json = @payload_json,
            updated_at = @updated_at
        WHERE id = @id
      `,
      )
      .run({
        id: caseId,
        status,
        payload_json: JSON.stringify(updatedCase),
        updated_at: updatedAt,
      });
  }

  insertWorkflowRun(run: WorkflowRun): WorkflowRun {
    const validated = WorkflowRunSchema.parse(run);
    this.db
      .prepare(
        `
        INSERT INTO workflow_runs (
          id,
          case_id,
          status,
          autonomy_mode,
          recommended_decision,
          final_decision,
          risk_level,
          confidence,
          policy_action,
          summary,
          error_message,
          started_at,
          completed_at,
          created_at,
          updated_at
        ) VALUES (
          @id,
          @case_id,
          @status,
          @autonomy_mode,
          @recommended_decision,
          @final_decision,
          @risk_level,
          @confidence,
          @policy_action,
          @summary,
          @error_message,
          @started_at,
          @completed_at,
          @created_at,
          @updated_at
        )
      `,
      )
      .run({
        id: validated.id,
        case_id: validated.caseId,
        status: validated.status,
        autonomy_mode: validated.autonomyMode,
        recommended_decision: validated.recommendedDecision,
        final_decision: validated.finalDecision,
        risk_level: validated.riskLevel,
        confidence: validated.confidence,
        policy_action: validated.policyAction,
        summary: validated.summary,
        error_message: validated.errorMessage,
        started_at: validated.startedAt,
        completed_at: validated.completedAt,
        created_at: validated.createdAt,
        updated_at: validated.updatedAt,
      });
    return validated;
  }

  updateWorkflowRun(run: WorkflowRun): WorkflowRun {
    const validated = WorkflowRunSchema.parse(run);
    this.db
      .prepare(
        `
        UPDATE workflow_runs
        SET status = @status,
            recommended_decision = @recommended_decision,
            final_decision = @final_decision,
            risk_level = @risk_level,
            confidence = @confidence,
            policy_action = @policy_action,
            summary = @summary,
            error_message = @error_message,
            started_at = @started_at,
            completed_at = @completed_at,
            updated_at = @updated_at
        WHERE id = @id
      `,
      )
      .run({
        id: validated.id,
        status: validated.status,
        recommended_decision: validated.recommendedDecision,
        final_decision: validated.finalDecision,
        risk_level: validated.riskLevel,
        confidence: validated.confidence,
        policy_action: validated.policyAction,
        summary: validated.summary,
        error_message: validated.errorMessage,
        started_at: validated.startedAt,
        completed_at: validated.completedAt,
        updated_at: validated.updatedAt,
      });
    return validated;
  }

  getWorkflowRunById(runId: string): WorkflowRun | null {
    const row = this.db
      .prepare('SELECT * FROM workflow_runs WHERE id = ?')
      .get(runId) as WorkflowRunRow | undefined;
    return row ? this.mapWorkflowRunRow(row) : null;
  }

  listWorkflowRunsForCase(caseId: string): WorkflowRun[] {
    const rows = this.db
      .prepare('SELECT * FROM workflow_runs WHERE case_id = ? ORDER BY created_at DESC')
      .all(caseId) as WorkflowRunRow[];
    return rows.map((row) => this.mapWorkflowRunRow(row));
  }

  insertAgentTrace(trace: AgentTrace): AgentTrace {
    const validated = AgentTraceSchema.parse(trace);
    this.db
      .prepare(
        `
        INSERT INTO agent_traces (
          id,
          workflow_run_id,
          case_id,
          step_order,
          attempt,
          agent_name,
          status,
          input_json,
          output_json,
          findings_json,
          confidence,
          duration_ms,
          error_message,
          created_at
        ) VALUES (
          @id,
          @workflow_run_id,
          @case_id,
          @step_order,
          @attempt,
          @agent_name,
          @status,
          @input_json,
          @output_json,
          @findings_json,
          @confidence,
          @duration_ms,
          @error_message,
          @created_at
        )
      `,
      )
      .run({
        id: validated.id,
        workflow_run_id: validated.workflowRunId,
        case_id: validated.caseId,
        step_order: validated.stepOrder,
        attempt: validated.attempt,
        agent_name: validated.agentName,
        status: validated.status,
        input_json: JSON.stringify(validated.input),
        output_json: validated.output ? JSON.stringify(validated.output) : null,
        findings_json: JSON.stringify(validated.findings),
        confidence: validated.confidence,
        duration_ms: validated.durationMs,
        error_message: validated.errorMessage,
        created_at: validated.createdAt,
      });
    return validated;
  }

  listAgentTracesByRunId(runId: string): AgentTrace[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM agent_traces WHERE workflow_run_id = ? ORDER BY step_order ASC, attempt ASC',
      )
      .all(runId) as AgentTraceRow[];
    return rows.map((row) => this.mapAgentTraceRow(row));
  }

  insertAuditLog(log: ActionAuditLog): ActionAuditLog {
    const validated = ActionAuditLogSchema.parse(log);
    this.db
      .prepare(
        `
        INSERT INTO action_audit_log (
          id,
          case_id,
          workflow_run_id,
          actor_type,
          actor_id,
          action,
          previous_state,
          new_state,
          details_json,
          created_at
        ) VALUES (
          @id,
          @case_id,
          @workflow_run_id,
          @actor_type,
          @actor_id,
          @action,
          @previous_state,
          @new_state,
          @details_json,
          @created_at
        )
      `,
      )
      .run({
        id: validated.id,
        case_id: validated.caseId,
        workflow_run_id: validated.workflowRunId,
        actor_type: validated.actorType,
        actor_id: validated.actorId,
        action: validated.action,
        previous_state: validated.previousState,
        new_state: validated.newState,
        details_json: JSON.stringify(validated.details),
        created_at: validated.createdAt,
      });
    return validated;
  }

  listAuditLogsByRunId(runId: string): ActionAuditLog[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM action_audit_log WHERE workflow_run_id = ? ORDER BY rowid ASC',
      )
      .all(runId) as ActionAuditLogRow[];
    return rows.map((row) => this.mapAuditLogRow(row));
  }

  listAuditLogsByCaseId(caseId: string): ActionAuditLog[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM action_audit_log WHERE case_id = ? ORDER BY rowid ASC',
      )
      .all(caseId) as ActionAuditLogRow[];
    return rows.map((row) => this.mapAuditLogRow(row));
  }

  private mapCaseRow(row: CaseRow): OnboardingCase {
    const parsedPayload: unknown = JSON.parse(row.payload_json);
    const onboardingCase = OnboardingCaseSchema.parse(parsedPayload);
    return {
      ...onboardingCase,
      status: row.status as CaseReviewStatus,
      updatedAt: row.updated_at,
    };
  }

  private mapWorkflowRunRow(row: WorkflowRunRow): WorkflowRun {
    return WorkflowRunSchema.parse({
      id: row.id,
      caseId: row.case_id,
      status: row.status,
      autonomyMode: row.autonomy_mode,
      recommendedDecision: row.recommended_decision,
      finalDecision: row.final_decision,
      riskLevel: row.risk_level,
      confidence: row.confidence,
      policyAction: row.policy_action,
      summary: row.summary,
      errorMessage: row.error_message,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  private mapAgentTraceRow(row: AgentTraceRow): AgentTrace {
    return AgentTraceSchema.parse({
      id: row.id,
      workflowRunId: row.workflow_run_id,
      caseId: row.case_id,
      stepOrder: row.step_order,
      attempt: row.attempt,
      agentName: row.agent_name,
      status: row.status,
      input: JSON.parse(row.input_json) as Record<string, unknown>,
      output: row.output_json
        ? (JSON.parse(row.output_json) as Record<string, unknown>)
        : null,
      findings: JSON.parse(row.findings_json) as unknown[],
      confidence: row.confidence,
      durationMs: row.duration_ms,
      errorMessage: row.error_message,
      createdAt: row.created_at,
    });
  }

  private mapAuditLogRow(row: ActionAuditLogRow): ActionAuditLog {
    return ActionAuditLogSchema.parse({
      id: row.id,
      caseId: row.case_id,
      workflowRunId: row.workflow_run_id,
      actorType: row.actor_type,
      actorId: row.actor_id,
      action: row.action,
      previousState: row.previous_state,
      newState: row.new_state,
      details: JSON.parse(row.details_json) as Record<string, unknown>,
      createdAt: row.created_at,
    });
  }
}
