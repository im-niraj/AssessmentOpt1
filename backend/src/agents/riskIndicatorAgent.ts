import { z } from 'zod';
import {
  OnboardingCaseSchema,
  RiskIndicatorOutputSchema,
  type RiskIndicatorOutput,
} from '@onboarding/shared';
import { StructuredLLMAgent } from './base.js';

export const RiskIndicatorInputSchema = z.object({
  onboardingCase: OnboardingCaseSchema,
});
export type RiskIndicatorInput = z.infer<typeof RiskIndicatorInputSchema>;

export class RiskIndicatorAgent extends StructuredLLMAgent<
  RiskIndicatorInput,
  RiskIndicatorOutput
> {
  readonly id = 'RiskIndicatorAgent' as const;
  readonly name = 'Risk Indicator Agent';
  readonly role = 'AML & Compliance Risk Analyst';
  readonly goal =
    'Evaluate PEP status, sanctions, adverse media, jurisdictional risk, cash-intensive business exposure, and financial profile anomalies to determine risk level and EDD requirements.';
  readonly inputSchema = RiskIndicatorInputSchema;
  readonly outputSchema = RiskIndicatorOutputSchema;

  protected buildUserPrompt(input: RiskIndicatorInput): string {
    return `Analyze AML/KYC risk indicators and expected financial activity for onboarding case ${input.onboardingCase.caseNumber}. Classify risk level and flag any compliance risk indicators.`;
  }
}
