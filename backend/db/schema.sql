PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  case_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL CHECK (customer_type IN ('INDIVIDUAL', 'BUSINESS')),
  status TEXT NOT NULL CHECK (
    status IN (
      'NEW',
      'IN_REVIEW',
      'AWAITING_APPROVAL',
      'APPROVED',
      'REJECTED',
      'ESCALATED',
      'REQUEST_INFO'
    )
  ),
  declared_risk_tier TEXT NOT NULL CHECK (declared_risk_tier IN ('LOW', 'MEDIUM', 'HIGH')),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (
    status IN (
      'PENDING',
      'RUNNING',
      'AWAITING_HUMAN_APPROVAL',
      'COMPLETED',
      'FAILED'
    )
  ),
  autonomy_mode TEXT NOT NULL CHECK (
    autonomy_mode IN (
      'HUMAN_APPROVAL_REQUIRED',
      'HUMAN_REVIEW_ON_EXCEPTION'
    )
  ),
  recommended_decision TEXT CHECK (
    recommended_decision IS NULL OR recommended_decision IN (
      'APPROVE',
      'REJECT',
      'REFER_FOR_MANUAL_REVIEW'
    )
  ),
  final_decision TEXT CHECK (
    final_decision IS NULL OR final_decision IN (
      'APPROVE',
      'REJECT',
      'REFER_FOR_MANUAL_REVIEW'
    )
  ),
  risk_level TEXT CHECK (
    risk_level IS NULL OR risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
  ),
  confidence REAL CHECK (confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)),
  policy_action TEXT CHECK (
    policy_action IS NULL OR policy_action IN ('AUTO_EXECUTE', 'REQUIRE_HUMAN_APPROVAL')
  ),
  summary TEXT,
  error_message TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_traces (
  id TEXT PRIMARY KEY,
  workflow_run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  agent_name TEXT NOT NULL CHECK (
    agent_name IN (
      'DocumentCompletenessAgent',
      'IdentityConsistencyAgent',
      'RiskIndicatorAgent',
      'RecommendationAgent'
    )
  ),
  status TEXT NOT NULL CHECK (status IN ('STARTED', 'COMPLETED', 'FAILED')),
  input_json TEXT NOT NULL,
  output_json TEXT,
  findings_json TEXT NOT NULL DEFAULT '[]',
  confidence REAL CHECK (confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)),
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  error_message TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS action_audit_log (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  workflow_run_id TEXT REFERENCES workflow_runs(id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('SYSTEM', 'AGENT', 'HUMAN')),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_state TEXT,
  new_state TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_case_id ON workflow_runs(case_id);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_status ON workflow_runs(status);
CREATE INDEX IF NOT EXISTS idx_agent_traces_workflow_run_id ON agent_traces(workflow_run_id);
CREATE INDEX IF NOT EXISTS idx_agent_traces_case_id ON agent_traces(case_id);
CREATE INDEX IF NOT EXISTS idx_action_audit_log_case_id ON action_audit_log(case_id);
CREATE INDEX IF NOT EXISTS idx_action_audit_log_workflow_run_id ON action_audit_log(workflow_run_id);
