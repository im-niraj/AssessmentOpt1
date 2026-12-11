import { z } from 'zod';

// ============================================================================
// Common Primitives
// ============================================================================

const IsoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const IsoDateSchema = z
  .string()
  .regex(IsoDateRegex, 'Expected ISO date string in YYYY-MM-DD format');

export const IsoDateTimeSchema = z.string().datetime({ offset: true });

// ============================================================================
// Onboarding Case Schemas
// ============================================================================

export const CustomerTypeSchema = z.enum(['INDIVIDUAL', 'BUSINESS']);
export type CustomerType = z.infer<typeof CustomerTypeSchema>;

export const CaseReviewStatusSchema = z.enum([
  'NEW',
  'IN_REVIEW',
  'AWAITING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'ESCALATED',
  'REQUEST_INFO',
]);
export type CaseReviewStatus = z.infer<typeof CaseReviewStatusSchema>;

export const CustomerProfileSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  dateOfBirth: IsoDateSchema,
  email: z.string().email(),
  phone: z.string().min(5),
  nationality: z.string().min(2).max(64),
  countryOfResidence: z.string().min(2).max(64),
  customerType: CustomerTypeSchema,
});
export type CustomerProfile = z.infer<typeof CustomerProfileSchema>;

export const IdentityDocumentTypeSchema = z.enum([
  'PASSPORT',
  'NATIONAL_ID',
  'DRIVERS_LICENSE',
]);
export type IdentityDocumentType = z.infer<typeof IdentityDocumentTypeSchema>;

export const IdentityDetailsSchema = z.object({
  documentType: IdentityDocumentTypeSchema,
  documentNumber: z.string().min(3),
  issuingCountry: z.string().min(2).max(64),
  issueDate: IsoDateSchema,
  expiryDate: IsoDateSchema,
  fullNameOnDocument: z.string().min(1),
  dateOfBirthOnDocument: IsoDateSchema,
  taxId: z.string().min(3).optional(),
});
export type IdentityDetails = z.infer<typeof IdentityDetailsSchema>;

export const ProofOfAddressTypeSchema = z.enum([
  'UTILITY_BILL',
  'BANK_STATEMENT',
  'TAX_NOTICE',
  'LEASE_AGREEMENT',
]);
export type ProofOfAddressType = z.infer<typeof ProofOfAddressTypeSchema>;

export const AddressDetailsSchema = z.object({
  line1: z.string().min(1),
  line2: z.string().min(1).optional(),
  city: z.string().min(1),
  stateOrProvince: z.string().min(1).optional(),
  postalCode: z.string().min(2),
  country: z.string().min(2).max(64),
  residencySince: IsoDateSchema.optional(),
  proofOfAddressType: ProofOfAddressTypeSchema.optional(),
});
export type AddressDetails = z.infer<typeof AddressDetailsSchema>;

export const EmploymentStatusSchema = z.enum([
  'EMPLOYED',
  'SELF_EMPLOYED',
  'BUSINESS_OWNER',
  'STUDENT',
  'RETIRED',
  'UNEMPLOYED',
]);
export type EmploymentStatus = z.infer<typeof EmploymentStatusSchema>;

export const EmploymentCompanyInfoSchema = z.object({
  employmentStatus: EmploymentStatusSchema,
  occupation: z.string().min(1),
  employerOrCompanyName: z.string().min(1),
  industry: z.string().min(1),
  companyRegistrationNumber: z.string().min(2).optional(),
  annualIncomeUsd: z.number().nonnegative(),
  sourceOfFunds: z.string().min(1),
  expectedMonthlyVolumeUsd: z.number().nonnegative(),
});
export type EmploymentCompanyInfo = z.infer<typeof EmploymentCompanyInfoSchema>;

export const SupportingDocumentTypeSchema = z.enum([
  'GOVERNMENT_ID',
  'PROOF_OF_ADDRESS',
  'PROOF_OF_INCOME',
  'COMPANY_REGISTRATION',
  'SELFIE_VERIFICATION',
  'SOURCE_OF_WEALTH',
]);
export type SupportingDocumentType = z.infer<typeof SupportingDocumentTypeSchema>;

export const SupportingDocumentStatusSchema = z.enum([
  'PROVIDED',
  'MISSING',
  'UNREADABLE',
  'EXPIRED',
  'VERIFIED',
  'MISMATCH',
]);
export type SupportingDocumentStatus = z.infer<typeof SupportingDocumentStatusSchema>;

export const SupportingDocumentSchema = z.object({
  id: z.string().min(1),
  type: SupportingDocumentTypeSchema,
  fileName: z.string().min(1).optional(),
  status: SupportingDocumentStatusSchema,
  uploadedAt: IsoDateTimeSchema.optional(),
  extractedName: z.string().min(1).optional(),
  extractedDocumentNumber: z.string().min(1).optional(),
  notes: z.string().optional(),
});
export type SupportingDocument = z.infer<typeof SupportingDocumentSchema>;

export const DeclaredRiskTierSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type DeclaredRiskTier = z.infer<typeof DeclaredRiskTierSchema>;

export const BasicRiskIndicatorsSchema = z.object({
  pepStatus: z.boolean(),
  pepDetails: z.string().min(1).optional(),
  sanctionsHit: z.boolean(),
  adverseMediaHit: z.boolean(),
  highRiskJurisdiction: z.boolean(),
  cashIntensiveBusiness: z.boolean(),
  declaredRiskTier: DeclaredRiskTierSchema,
  watchlistsCheckedAt: IsoDateTimeSchema.optional(),
});
export type BasicRiskIndicators = z.infer<typeof BasicRiskIndicatorsSchema>;

export const OnboardingCaseSchema = z.object({
  id: z.string().min(1),
  caseNumber: z.string().min(1),
  status: CaseReviewStatusSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  customerProfile: CustomerProfileSchema,
  identityDetails: IdentityDetailsSchema,
  addressDetails: AddressDetailsSchema,
  employmentInfo: EmploymentCompanyInfoSchema,
  supportingDocuments: z.array(SupportingDocumentSchema),
  basicRiskIndicators: BasicRiskIndicatorsSchema,
});
export type OnboardingCase = z.infer<typeof OnboardingCaseSchema>;

export const SampleCasesFileSchema = z.array(OnboardingCaseSchema).min(1);

// ============================================================================
// Workflow State Machine & Autonomy Modes
// ============================================================================

export const WorkflowStatusSchema = z.enum([
  'PENDING',
  'RUNNING',
  'AWAITING_HUMAN_APPROVAL',
  'COMPLETED',
  'FAILED',
]);
export type WorkflowStatus = z.infer<typeof WorkflowStatusSchema>;

export const AutonomyModeSchema = z.enum([
  'HUMAN_APPROVAL_REQUIRED',
  'HUMAN_REVIEW_ON_EXCEPTION',
]);
export type AutonomyMode = z.infer<typeof AutonomyModeSchema>;

export const WORKFLOW_STATE_TRANSITIONS: Readonly<
  Record<WorkflowStatus, readonly WorkflowStatus[]>
> = {
  PENDING: ['RUNNING', 'FAILED'],
  RUNNING: ['AWAITING_HUMAN_APPROVAL', 'COMPLETED', 'FAILED'],
  AWAITING_HUMAN_APPROVAL: ['RUNNING', 'COMPLETED', 'FAILED'],
  COMPLETED: [],
  FAILED: [],
} as const;

export function canTransitionWorkflowStatus(
  from: WorkflowStatus,
  to: WorkflowStatus,
): boolean {
  return WORKFLOW_STATE_TRANSITIONS[from].includes(to);
}

export function isTerminalWorkflowStatus(status: WorkflowStatus): boolean {
  return status === 'COMPLETED' || status === 'FAILED';
}

// ============================================================================
// Multi-Agent Execution, Traces & Audit Log Schemas
// ============================================================================

export const RiskLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const RecommendedDecisionSchema = z.enum([
  'APPROVE',
  'REJECT',
  'REFER_FOR_MANUAL_REVIEW',
]);
export type RecommendedDecision = z.infer<typeof RecommendedDecisionSchema>;

export const AgentNameSchema = z.enum([
  'DocumentCompletenessAgent',
  'IdentityConsistencyAgent',
  'RiskIndicatorAgent',
  'RecommendationAgent',
]);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const AgentTraceStatusSchema = z.enum(['STARTED', 'COMPLETED', 'FAILED']);
export type AgentTraceStatus = z.infer<typeof AgentTraceStatusSchema>;

export const FindingSeveritySchema = z.enum(['INFO', 'WARNING', 'HIGH', 'CRITICAL']);
export type FindingSeverity = z.infer<typeof FindingSeveritySchema>;

export const AgentFindingSchema = z.object({
  code: z.string().min(1),
  severity: FindingSeveritySchema,
  field: z.string().min(1).optional(),
  message: z.string().min(1),
});
export type AgentFinding = z.infer<typeof AgentFindingSchema>;

// ============================================================================
// Specialized Agent Output Contracts
// ============================================================================

export const ProblematicDocumentSchema = z.object({
  documentId: z.string().min(1),
  type: SupportingDocumentTypeSchema,
  status: SupportingDocumentStatusSchema,
  reason: z.string().min(1),
});
export type ProblematicDocument = z.infer<typeof ProblematicDocumentSchema>;

export const DocumentCompletenessOutputSchema = z.object({
  passed: z.boolean(),
  completenessScore: z.number().min(0).max(1),
  requiredDocuments: z.array(SupportingDocumentTypeSchema),
  missingDocuments: z.array(SupportingDocumentTypeSchema),
  problematicDocuments: z.array(ProblematicDocumentSchema),
  findings: z.array(AgentFindingSchema),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1),
});
export type DocumentCompletenessOutput = z.infer<typeof DocumentCompletenessOutputSchema>;

export const IdentityConsistencyOutputSchema = z.object({
  passed: z.boolean(),
  isExpired: z.boolean(),
  hasMismatch: z.boolean(),
  mismatchedFields: z.array(z.string()),
  findings: z.array(AgentFindingSchema),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1),
});
export type IdentityConsistencyOutput = z.infer<typeof IdentityConsistencyOutputSchema>;

export const RiskIndicatorOutputSchema = z.object({
  riskLevel: RiskLevelSchema,
  riskScore: z.number().min(0).max(100),
  flags: z.array(z.string()),
  requiresEnhancedDueDiligence: z.boolean(),
  findings: z.array(AgentFindingSchema),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1),
});
export type RiskIndicatorOutput = z.infer<typeof RiskIndicatorOutputSchema>;

export const RecommendationOutputSchema = z.object({
  decision: RecommendedDecisionSchema,
  riskLevel: RiskLevelSchema,
  rationale: z.string().min(1),
  confidence: z.number().min(0).max(1),
  keyExceptions: z.array(z.string()),
  findings: z.array(AgentFindingSchema),
});
export type RecommendationOutput = z.infer<typeof RecommendationOutputSchema>;

// ============================================================================
// Policy Gate & API Request/Response Schemas
// ============================================================================

export const PolicyGateActionSchema = z.enum([
  'AUTO_EXECUTE',
  'REQUIRE_HUMAN_APPROVAL',
]);
export type PolicyGateAction = z.infer<typeof PolicyGateActionSchema>;

export const PolicyGateDecisionSchema = z.object({
  action: PolicyGateActionSchema,
  executableDecision: RecommendedDecisionSchema.nullable(),
  nextWorkflowStatus: z.enum(['COMPLETED', 'AWAITING_HUMAN_APPROVAL']),
  reason: z.string().min(1),
  checks: z.object({
    autonomyMode: AutonomyModeSchema,
    isApproveRecommendation: z.boolean(),
    isLowRisk: z.boolean(),
    zeroFailuresAndExceptions: z.boolean(),
    meetsConfidenceThreshold: z.boolean(),
  }),
});
export type PolicyGateDecision = z.infer<typeof PolicyGateDecisionSchema>;

export const CreateOnboardingCaseInputSchema = z.object({
  id: z.string().min(1).optional(),
  caseNumber: z.string().min(1).optional(),
  customerProfile: CustomerProfileSchema,
  identityDetails: IdentityDetailsSchema,
  addressDetails: AddressDetailsSchema,
  employmentInfo: EmploymentCompanyInfoSchema,
  supportingDocuments: z.array(SupportingDocumentSchema),
  basicRiskIndicators: BasicRiskIndicatorsSchema,
});
export type CreateOnboardingCaseInput = z.infer<typeof CreateOnboardingCaseInputSchema>;

export const StartReviewRequestSchema = z.object({
  autonomyMode: AutonomyModeSchema.default('HUMAN_APPROVAL_REQUIRED'),
  simulateFailureAgent: AgentNameSchema.optional(),
});
export type StartReviewRequest = z.infer<typeof StartReviewRequestSchema>;

export const HumanDecisionRequestSchema = z.object({
  decision: RecommendedDecisionSchema,
  reviewerId: z.string().min(1).default('compliance-officer'),
  notes: z.string().optional(),
});
export type HumanDecisionRequest = z.infer<typeof HumanDecisionRequestSchema>;

export const WorkflowRunSchema = z.object({
  id: z.string().min(1),
  caseId: z.string().min(1),
  status: WorkflowStatusSchema,
  autonomyMode: AutonomyModeSchema,
  recommendedDecision: RecommendedDecisionSchema.nullable(),
  finalDecision: RecommendedDecisionSchema.nullable(),
  riskLevel: RiskLevelSchema.nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  policyAction: PolicyGateActionSchema.nullable(),
  summary: z.string().nullable(),
  errorMessage: z.string().nullable(),
  startedAt: IsoDateTimeSchema.nullable(),
  completedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type WorkflowRun = z.infer<typeof WorkflowRunSchema>;

export const AgentTraceSchema = z.object({
  id: z.string().min(1),
  workflowRunId: z.string().min(1),
  caseId: z.string().min(1),
  stepOrder: z.number().int().nonnegative(),
  attempt: z.number().int().positive(),
  agentName: AgentNameSchema,
  status: AgentTraceStatusSchema,
  input: z.record(z.unknown()),
  output: z.record(z.unknown()).nullable(),
  findings: z.array(AgentFindingSchema),
  confidence: z.number().min(0).max(1).nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AgentTrace = z.infer<typeof AgentTraceSchema>;

export const AuditActorTypeSchema = z.enum(['SYSTEM', 'AGENT', 'HUMAN']);
export type AuditActorType = z.infer<typeof AuditActorTypeSchema>;

export const ActionAuditLogSchema = z.object({
  id: z.string().min(1),
  caseId: z.string().min(1),
  workflowRunId: z.string().min(1).nullable(),
  actorType: AuditActorTypeSchema,
  actorId: z.string().min(1),
  action: z.string().min(1),
  previousState: z.string().nullable(),
  newState: z.string().nullable(),
  details: z.record(z.unknown()),
  createdAt: IsoDateTimeSchema,
});
export type ActionAuditLog = z.infer<typeof ActionAuditLogSchema>;
