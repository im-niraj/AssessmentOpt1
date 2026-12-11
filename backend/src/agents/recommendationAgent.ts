import { z } from 'zod';
import {
  DocumentCompletenessOutputSchema,
  IdentityConsistencyOutputSchema,
  OnboardingCaseSchema,
  RecommendationOutputSchema,
  RiskIndicatorOutputSchema,
  type RecommendationOutput,
} from '@onboarding/shared';
import { StructuredLLMAgent } from './base.js';

export const RecommendationInputSchema = z.object({
  onboardingCase: OnboardingCaseSchema,
  documentCompleteness: DocumentCompletenessOutputSchema,
  identityConsistency: IdentityConsistencyOutputSchema,
  riskIndicator: RiskIndicatorOutputSchema,
});
export type RecommendationInput = z.infer<typeof RecommendationInputSchema>;

export class RecommendationAgent extends StructuredLLMAgent<
  RecommendationInput,
  RecommendationOutput
> {
  readonly id = 'RecommendationAgent' as const;
  readonly name = 'Recommendation Agent';
  readonly role = 'Senior Onboarding Decision Synthesizer';
  readonly goal =
    'Synthesize document completeness, identity consistency, and risk indicator evaluations into a single structured onboarding recommendation (APPROVE, REJECT, or REFER_FOR_MANUAL_REVIEW) with rationale and confidence.';
  readonly inputSchema = RecommendationInputSchema;
  readonly outputSchema = RecommendationOutputSchema;

  protected buildUserPrompt(input: RecommendationInput): string {
    return `Synthesize specialist agent assessments for onboarding case ${input.onboardingCase.caseNumber} into a final recommendation (APPROVE, REJECT, or REFER_FOR_MANUAL_REVIEW) with concise rationale, confidence score, and key exceptions.`;
  }
}
