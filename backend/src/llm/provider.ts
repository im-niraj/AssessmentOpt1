import type { z } from 'zod';
import {
  type AgentFinding,
  type AgentName,
  type DocumentCompletenessOutput,
  type IdentityConsistencyOutput,
  type OnboardingCase,
  type ProblematicDocument,
  type RecommendationOutput,
  type RiskIndicatorOutput,
  type RiskLevel,
  type SupportingDocumentType,
} from '@onboarding/shared';

export interface LLMGenerateRequest<TOut> {
  agentId: AgentName;
  systemPrompt: string;
  userPrompt: string;
  input: unknown;
  outputSchema: z.ZodType<TOut>;
  now?: Date;
}

export interface LLMProvider {
  readonly name: string;
  generateStructured<TOut>(request: LLMGenerateRequest<TOut>): Promise<unknown>;
}

// ============================================================================
// Deterministic Mock LLM Provider (Default)
// ============================================================================

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function evaluateDocumentCompleteness(onboardingCase: OnboardingCase): DocumentCompletenessOutput {
  const requiredDocuments: SupportingDocumentType[] = [
    'GOVERNMENT_ID',
    'PROOF_OF_ADDRESS',
    'PROOF_OF_INCOME',
  ];

  if (onboardingCase.customerProfile.customerType === 'BUSINESS') {
    requiredDocuments.push('COMPANY_REGISTRATION');
  }
  if (
    onboardingCase.basicRiskIndicators.pepStatus ||
    onboardingCase.basicRiskIndicators.declaredRiskTier === 'HIGH'
  ) {
    requiredDocuments.push('SOURCE_OF_WEALTH');
  }

  const docsByType = new Map(
    onboardingCase.supportingDocuments.map((doc) => [doc.type, doc]),
  );

  const missingDocuments: SupportingDocumentType[] = [];
  const problematicDocuments: ProblematicDocument[] = [];
  const findings: AgentFinding[] = [];

  for (const requiredType of requiredDocuments) {
    const doc = docsByType.get(requiredType);
    if (!doc || doc.status === 'MISSING') {
      missingDocuments.push(requiredType);
      findings.push({
        code: `MISSING_DOCUMENT_${requiredType}`,
        severity: requiredType === 'GOVERNMENT_ID' ? 'CRITICAL' : 'HIGH',
        field: `supportingDocuments.${requiredType}`,
        message: `Required document ${requiredType} is missing.`,
      });
    } else if (doc.status !== 'PROVIDED' && doc.status !== 'VERIFIED') {
      const reason = doc.notes ?? `Document status is ${doc.status}.`;
      problematicDocuments.push({
        documentId: doc.id,
        type: doc.type,
        status: doc.status,
        reason,
      });
      findings.push({
        code: `PROBLEMATIC_DOCUMENT_${doc.type}_${doc.status}`,
        severity: doc.status === 'EXPIRED' || doc.status === 'MISMATCH' ? 'HIGH' : 'WARNING',
        field: `supportingDocuments.${doc.id}`,
        message: `${doc.type} (${doc.id}) flagged as ${doc.status}: ${reason}`,
      });
    }
  }

  // Also check any additional uploaded documents that are problematic
  for (const doc of onboardingCase.supportingDocuments) {
    if (
      !requiredDocuments.includes(doc.type) &&
      doc.status !== 'PROVIDED' &&
      doc.status !== 'VERIFIED'
    ) {
      if (doc.status === 'MISSING') {
        missingDocuments.push(doc.type);
      } else {
        const reason = doc.notes ?? `Document status is ${doc.status}.`;
        problematicDocuments.push({
          documentId: doc.id,
          type: doc.type,
          status: doc.status,
          reason,
        });
      }
      findings.push({
        code: `SUPPLEMENTAL_DOCUMENT_${doc.type}_${doc.status}`,
        severity: 'WARNING',
        field: `supportingDocuments.${doc.id}`,
        message: `Supporting document ${doc.type} has status ${doc.status}.`,
      });
    }
  }

  const validRequiredCount =
    requiredDocuments.length -
    missingDocuments.filter((t) => requiredDocuments.includes(t)).length -
    problematicDocuments.filter((d) => requiredDocuments.includes(d.type)).length;

  const completenessScore =
    requiredDocuments.length > 0
      ? Math.max(0, Math.min(1, Number((validRequiredCount / requiredDocuments.length).toFixed(2))))
      : 1;

  const passed = missingDocuments.length === 0 && problematicDocuments.length === 0;

  if (passed) {
    findings.push({
      code: 'DOCUMENTS_COMPLETE',
      severity: 'INFO',
      message: `All ${requiredDocuments.length} required supporting documents are provided and valid.`,
    });
  }

  const summary = passed
    ? `All ${requiredDocuments.length} required documents are complete and acceptable.`
    : `Document check failed: ${missingDocuments.length} missing, ${problematicDocuments.length} problematic.`;

  return {
    passed,
    completenessScore,
    requiredDocuments,
    missingDocuments,
    problematicDocuments,
    findings,
    confidence: passed ? 0.96 : 0.92,
    summary,
  };
}

function evaluateIdentityConsistency(
  onboardingCase: OnboardingCase,
  now: Date,
): IdentityConsistencyOutput {
  const { customerProfile, identityDetails, supportingDocuments } = onboardingCase;
  const mismatchedFields: string[] = [];
  const findings: AgentFinding[] = [];

  const profileFullName = normalizeName(
    `${customerProfile.firstName} ${customerProfile.lastName}`,
  );
  const documentFullName = normalizeName(identityDetails.fullNameOnDocument);

  if (profileFullName !== documentFullName) {
    mismatchedFields.push('fullName');
    findings.push({
      code: 'IDENTITY_NAME_MISMATCH',
      severity: 'HIGH',
      field: 'identityDetails.fullNameOnDocument',
      message: `Applicant profile name "${customerProfile.firstName} ${customerProfile.lastName}" does not match identity document name "${identityDetails.fullNameOnDocument}".`,
    });
  }

  if (customerProfile.dateOfBirth !== identityDetails.dateOfBirthOnDocument) {
    mismatchedFields.push('dateOfBirth');
    findings.push({
      code: 'IDENTITY_DOB_MISMATCH',
      severity: 'HIGH',
      field: 'identityDetails.dateOfBirthOnDocument',
      message: `Applicant DOB "${customerProfile.dateOfBirth}" does not match document DOB "${identityDetails.dateOfBirthOnDocument}".`,
    });
  }

  const govIdDoc = supportingDocuments.find((doc) => doc.type === 'GOVERNMENT_ID');
  if (govIdDoc) {
    if (
      govIdDoc.extractedName &&
      normalizeName(govIdDoc.extractedName) !== profileFullName
    ) {
      if (!mismatchedFields.includes('extractedName')) {
        mismatchedFields.push('extractedName');
      }
      findings.push({
        code: 'DOCUMENT_OCR_NAME_MISMATCH',
        severity: 'HIGH',
        field: 'supportingDocuments.GOVERNMENT_ID.extractedName',
        message: `OCR extracted name "${govIdDoc.extractedName}" does not match profile name.`,
      });
    }

    if (
      govIdDoc.extractedDocumentNumber &&
      govIdDoc.extractedDocumentNumber.trim() !== identityDetails.documentNumber.trim()
    ) {
      mismatchedFields.push('documentNumber');
      findings.push({
        code: 'DOCUMENT_NUMBER_MISMATCH',
        severity: 'HIGH',
        field: 'supportingDocuments.GOVERNMENT_ID.extractedDocumentNumber',
        message: `OCR document number "${govIdDoc.extractedDocumentNumber}" does not match declared number "${identityDetails.documentNumber}".`,
      });
    }

    if (govIdDoc.status === 'MISMATCH') {
      if (!mismatchedFields.includes('governmentIdStatus')) {
        mismatchedFields.push('governmentIdStatus');
      }
    }
  }

  const expiryDate = new Date(`${identityDetails.expiryDate}T23:59:59Z`);
  const isExpired =
    Number.isNaN(expiryDate.getTime()) ||
    expiryDate.getTime() < now.getTime() ||
    govIdDoc?.status === 'EXPIRED';

  if (isExpired) {
    findings.push({
      code: 'IDENTITY_DOCUMENT_EXPIRED',
      severity: 'CRITICAL',
      field: 'identityDetails.expiryDate',
      message: `Identity document ${identityDetails.documentType} (${identityDetails.documentNumber}) expired on ${identityDetails.expiryDate}.`,
    });
  }

  const hasMismatch = mismatchedFields.length > 0;
  const passed = !isExpired && !hasMismatch;

  if (passed) {
    findings.push({
      code: 'IDENTITY_CONSISTENT',
      severity: 'INFO',
      message: 'Applicant profile details match unexpired government identity document.',
    });
  }

  const summary = passed
    ? 'Identity details are consistent and identity document is unexpired.'
    : `Identity check failed:${isExpired ? ' expired document;' : ''}${hasMismatch ? ` mismatched fields (${mismatchedFields.join(', ')})` : ''}`.trim();

  return {
    passed,
    isExpired,
    hasMismatch,
    mismatchedFields,
    findings,
    confidence: passed ? 0.95 : 0.93,
    summary,
  };
}

function evaluateRiskIndicators(onboardingCase: OnboardingCase): RiskIndicatorOutput {
  const { basicRiskIndicators, employmentInfo } = onboardingCase;
  const flags: string[] = [];
  const findings: AgentFinding[] = [];
  let score = 5;

  if (basicRiskIndicators.sanctionsHit) {
    score += 70;
    flags.push('SANCTIONS_HIT');
    findings.push({
      code: 'RISK_SANCTIONS_HIT',
      severity: 'CRITICAL',
      field: 'basicRiskIndicators.sanctionsHit',
      message: 'Applicant triggered a sanctions watchlist match.',
    });
  }

  if (basicRiskIndicators.pepStatus) {
    score += 40;
    flags.push('PEP_STATUS');
    findings.push({
      code: 'RISK_PEP_STATUS',
      severity: 'HIGH',
      field: 'basicRiskIndicators.pepStatus',
      message: basicRiskIndicators.pepDetails
        ? `Politically Exposed Person (PEP): ${basicRiskIndicators.pepDetails}`
        : 'Applicant is flagged as a Politically Exposed Person (PEP).',
    });
  }

  if (basicRiskIndicators.adverseMediaHit) {
    score += 25;
    flags.push('ADVERSE_MEDIA');
    findings.push({
      code: 'RISK_ADVERSE_MEDIA',
      severity: 'HIGH',
      field: 'basicRiskIndicators.adverseMediaHit',
      message: 'Adverse media screening hit detected.',
    });
  }

  if (basicRiskIndicators.highRiskJurisdiction) {
    score += 20;
    flags.push('HIGH_RISK_JURISDICTION');
    findings.push({
      code: 'RISK_HIGH_RISK_JURISDICTION',
      severity: 'HIGH',
      field: 'basicRiskIndicators.highRiskJurisdiction',
      message: 'Applicant operates in or resides in a high-risk jurisdiction.',
    });
  }

  if (basicRiskIndicators.cashIntensiveBusiness) {
    score += 15;
    flags.push('CASH_INTENSIVE_BUSINESS');
    findings.push({
      code: 'RISK_CASH_INTENSIVE_BUSINESS',
      severity: 'WARNING',
      field: 'basicRiskIndicators.cashIntensiveBusiness',
      message: 'Associated business activity is cash-intensive.',
    });
  }

  const expectedAnnualVolume = employmentInfo.expectedMonthlyVolumeUsd * 12;
  if (
    employmentInfo.annualIncomeUsd > 0 &&
    expectedAnnualVolume > employmentInfo.annualIncomeUsd * 2
  ) {
    score += 15;
    flags.push('VOLUME_INCOME_DISCREPANCY');
    findings.push({
      code: 'RISK_VOLUME_EXCEEDS_INCOME',
      severity: 'WARNING',
      field: 'employmentInfo.expectedMonthlyVolumeUsd',
      message: `Expected annualized volume ($${expectedAnnualVolume.toLocaleString('en-US')}) significantly exceeds declared annual income ($${employmentInfo.annualIncomeUsd.toLocaleString('en-US')}).`,
    });
  }

  if (basicRiskIndicators.declaredRiskTier === 'MEDIUM' && score < 30) {
    score = 30;
  } else if (basicRiskIndicators.declaredRiskTier === 'HIGH' && score < 65) {
    score = 65;
  }

  const riskScore = Math.min(100, score);
  let riskLevel: RiskLevel;
  if (basicRiskIndicators.sanctionsHit || riskScore >= 85) {
    riskLevel = 'CRITICAL';
  } else if (riskScore >= 60) {
    riskLevel = 'HIGH';
  } else if (riskScore >= 30) {
    riskLevel = 'MEDIUM';
  } else {
    riskLevel = 'LOW';
  }

  const requiresEnhancedDueDiligence =
    riskLevel === 'HIGH' || riskLevel === 'CRITICAL' || basicRiskIndicators.pepStatus;

  if (flags.length === 0 && riskLevel === 'LOW') {
    findings.push({
      code: 'RISK_LOW_CLEAR',
      severity: 'INFO',
      message: 'No PEP, sanctions, adverse media, or jurisdictional risk flags detected.',
    });
  }

  const summary =
    flags.length === 0
      ? `Assessed risk level: ${riskLevel} (score ${riskScore}/100) with no adverse risk flags.`
      : `Assessed risk level: ${riskLevel} (score ${riskScore}/100) with flags: ${flags.join(', ')}.`;

  return {
    riskLevel,
    riskScore,
    flags,
    requiresEnhancedDueDiligence,
    findings,
    confidence: 0.94,
    summary,
  };
}

interface RecommendationInputPayload {
  onboardingCase: OnboardingCase;
  documentCompleteness: DocumentCompletenessOutput;
  identityConsistency: IdentityConsistencyOutput;
  riskIndicator: RiskIndicatorOutput;
}

function evaluateRecommendation(payload: RecommendationInputPayload): RecommendationOutput {
  const { onboardingCase, documentCompleteness, identityConsistency, riskIndicator } = payload;
  const keyExceptions: string[] = [];
  const findings: AgentFinding[] = [];

  if (!documentCompleteness.passed) {
    if (documentCompleteness.missingDocuments.length > 0) {
      keyExceptions.push(
        `Missing required documents: ${documentCompleteness.missingDocuments.join(', ')}`,
      );
    }
    if (documentCompleteness.problematicDocuments.length > 0) {
      keyExceptions.push(
        `Problematic documents: ${documentCompleteness.problematicDocuments
          .map((d) => `${d.type} (${d.status})`)
          .join(', ')}`,
      );
    }
  }

  if (identityConsistency.isExpired) {
    keyExceptions.push('Government identity document is expired');
  }
  if (identityConsistency.hasMismatch) {
    keyExceptions.push(
      `Identity mismatch detected on: ${identityConsistency.mismatchedFields.join(', ')}`,
    );
  }
  if (riskIndicator.flags.length > 0) {
    keyExceptions.push(`Risk indicators flagged: ${riskIndicator.flags.join(', ')}`);
  }

  const avgConfidence = Number(
    (
      (documentCompleteness.confidence +
        identityConsistency.confidence +
        riskIndicator.confidence) /
      3
    ).toFixed(2),
  );

  // Hard rejection conditions: sanctions hit, or critical risk + expired ID
  if (onboardingCase.basicRiskIndicators.sanctionsHit) {
    findings.push({
      code: 'RECOMMENDATION_REJECT_SANCTIONS',
      severity: 'CRITICAL',
      message: 'Sanctions hit mandates rejection.',
    });
    return {
      decision: 'REJECT',
      riskLevel: 'CRITICAL',
      rationale: `Recommend REJECT for ${onboardingCase.caseNumber} due to confirmed sanctions hit.`,
      confidence: 0.98,
      keyExceptions,
      findings,
    };
  }

  // Clean low-risk approval
  if (
    documentCompleteness.passed &&
    identityConsistency.passed &&
    riskIndicator.riskLevel === 'LOW' &&
    riskIndicator.flags.length === 0
  ) {
    findings.push({
      code: 'RECOMMENDATION_APPROVE_CLEAN',
      severity: 'INFO',
      message: 'All verification checks passed with low risk and zero exceptions.',
    });
    return {
      decision: 'APPROVE',
      riskLevel: 'LOW',
      rationale: `Recommend APPROVE for ${onboardingCase.caseNumber}: complete documentation, consistent unexpired identity, and low risk profile.`,
      confidence: Math.max(0.92, avgConfidence),
      keyExceptions: [],
      findings,
    };
  }

  // High/critical risk or expired/mismatched/missing docs -> manual compliance review
  findings.push({
    code: 'RECOMMENDATION_MANUAL_REVIEW',
    severity:
      riskIndicator.riskLevel === 'CRITICAL' || riskIndicator.riskLevel === 'HIGH'
        ? 'CRITICAL'
        : 'HIGH',
    message: `Case requires human compliance review due to ${keyExceptions.length} exception(s).`,
  });

  return {
    decision: 'REFER_FOR_MANUAL_REVIEW',
    riskLevel: riskIndicator.riskLevel,
    rationale: `Recommend REFER_FOR_MANUAL_REVIEW for ${onboardingCase.caseNumber}: ${keyExceptions.join('; ')}.`,
    confidence: Math.min(0.9, avgConfidence),
    keyExceptions,
    findings,
  };
}

export class MockLLMProvider implements LLMProvider {
  readonly name = 'mock';

  async generateStructured<TOut>(request: LLMGenerateRequest<TOut>): Promise<unknown> {
    const now = request.now ?? new Date();

    switch (request.agentId) {
      case 'DocumentCompletenessAgent': {
        const { onboardingCase } = request.input as { onboardingCase: OnboardingCase };
        return evaluateDocumentCompleteness(onboardingCase);
      }
      case 'IdentityConsistencyAgent': {
        const { onboardingCase } = request.input as { onboardingCase: OnboardingCase };
        return evaluateIdentityConsistency(onboardingCase, now);
      }
      case 'RiskIndicatorAgent': {
        const { onboardingCase } = request.input as { onboardingCase: OnboardingCase };
        return evaluateRiskIndicators(onboardingCase);
      }
      case 'RecommendationAgent': {
        return evaluateRecommendation(request.input as RecommendationInputPayload);
      }
    }
  }
}

// ============================================================================
// Optional OpenAI Adapter
// ============================================================================

export interface OpenAIProviderOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

interface OpenAIChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

export class OpenAILLMProvider implements LLMProvider {
  readonly name = 'openai';
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(options: OpenAIProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('OpenAILLMProvider requires a non-empty OPENAI_API_KEY');
    }
    this.apiKey = options.apiKey;
    this.model = options.model ?? 'gpt-4o-mini';
    this.baseUrl = (options.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  }

  async generateStructured<TOut>(request: LLMGenerateRequest<TOut>): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `${request.systemPrompt}\nRespond ONLY with valid JSON matching the required schema.`,
          },
          {
            role: 'user',
            content: `${request.userPrompt}\n\nInput JSON:\n${JSON.stringify(request.input)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI API request failed (${response.status}): ${errorText}`);
    }

    const body = (await response.json()) as OpenAIChatCompletionResponse;
    const rawContent = body.choices?.[0]?.message?.content;
    if (!rawContent) {
      throw new Error('OpenAI API returned an empty completion content');
    }

    return JSON.parse(rawContent) as unknown;
  }
}

export function createLLMProvider(
  env: Record<string, string | undefined> = process.env,
): LLMProvider {
  const provider = (env['AI_PROVIDER'] ?? 'mock').trim().toLowerCase();

  if (provider === 'openai') {
    const apiKey = env['OPENAI_API_KEY'] ?? '';
    return new OpenAILLMProvider({
      apiKey,
      model: env['OPENAI_MODEL'] || 'gpt-4o-mini',
      baseUrl: env['OPENAI_BASE_URL'],
    });
  }

  if (provider !== 'mock') {
    throw new Error(`Unsupported AI_PROVIDER "${provider}". Expected "mock" or "openai".`);
  }

  return new MockLLMProvider();
}
