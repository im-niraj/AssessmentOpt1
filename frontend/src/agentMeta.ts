import type { AgentName } from '@onboarding/shared';

export interface AgentMetadata {
  id: AgentName;
  displayName: string;
  role: string;
  goal: string;
}

export const AGENT_METADATA: Record<AgentName, AgentMetadata> = {
  DocumentCompletenessAgent: {
    id: 'DocumentCompletenessAgent',
    displayName: 'Document Completeness Agent',
    role: 'KYC Document Intake Specialist',
    goal: 'Verify that all mandatory onboarding supporting documents are present, readable, unexpired, and free of discrepancies.',
  },
  IdentityConsistencyAgent: {
    id: 'IdentityConsistencyAgent',
    displayName: 'Identity Consistency Agent',
    role: 'Identity Verification Specialist',
    goal: 'Cross-check applicant profile data against government identity document fields, OCR extractions, and expiry dates to detect mismatches or expired credentials.',
  },
  RiskIndicatorAgent: {
    id: 'RiskIndicatorAgent',
    displayName: 'Risk Indicator Agent',
    role: 'AML & Compliance Risk Analyst',
    goal: 'Evaluate PEP status, sanctions, adverse media, jurisdictional risk, cash-intensive business exposure, and financial profile anomalies to determine risk level and EDD requirements.',
  },
  RecommendationAgent: {
    id: 'RecommendationAgent',
    displayName: 'Recommendation Agent',
    role: 'Senior Onboarding Decision Synthesizer',
    goal: 'Synthesize document completeness, identity consistency, and risk indicator evaluations into a single structured onboarding recommendation with rationale and confidence.',
  },
};

export const AGENT_LIST: AgentName[] = [
  'DocumentCompletenessAgent',
  'IdentityConsistencyAgent',
  'RiskIndicatorAgent',
  'RecommendationAgent',
];
