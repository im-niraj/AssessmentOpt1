import { z } from 'zod';
import {
  IdentityConsistencyOutputSchema,
  OnboardingCaseSchema,
  type IdentityConsistencyOutput,
} from '@onboarding/shared';
import { StructuredLLMAgent } from './base.js';

export const IdentityConsistencyInputSchema = z.object({
  onboardingCase: OnboardingCaseSchema,
});
export type IdentityConsistencyInput = z.infer<typeof IdentityConsistencyInputSchema>;

export class IdentityConsistencyAgent extends StructuredLLMAgent<
  IdentityConsistencyInput,
  IdentityConsistencyOutput
> {
  readonly id = 'IdentityConsistencyAgent' as const;
  readonly name = 'Identity Consistency Agent';
  readonly role = 'Identity Verification Specialist';
  readonly goal =
    'Cross-check applicant profile data against government identity document fields, OCR extractions, and expiry dates to detect mismatches or expired credentials.';
  readonly inputSchema = IdentityConsistencyInputSchema;
  readonly outputSchema = IdentityConsistencyOutputSchema;

  protected buildUserPrompt(input: IdentityConsistencyInput): string {
    return `Verify identity consistency and document validity for onboarding case ${input.onboardingCase.caseNumber}. Check name, date of birth, document number, and expiry date across profile and document records.`;
  }
}
