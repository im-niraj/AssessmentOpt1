import { z } from 'zod';
import {
  DocumentCompletenessOutputSchema,
  OnboardingCaseSchema,
  type DocumentCompletenessOutput,
} from '@onboarding/shared';
import { StructuredLLMAgent } from './base.js';

export const DocumentCompletenessInputSchema = z.object({
  onboardingCase: OnboardingCaseSchema,
});
export type DocumentCompletenessInput = z.infer<typeof DocumentCompletenessInputSchema>;

export class DocumentCompletenessAgent extends StructuredLLMAgent<
  DocumentCompletenessInput,
  DocumentCompletenessOutput
> {
  readonly id = 'DocumentCompletenessAgent' as const;
  readonly name = 'Document Completeness Agent';
  readonly role = 'KYC Document Intake Specialist';
  readonly goal =
    'Verify that all mandatory onboarding supporting documents are present, readable, unexpired, and free of discrepancies.';
  readonly inputSchema = DocumentCompletenessInputSchema;
  readonly outputSchema = DocumentCompletenessOutputSchema;

  protected buildUserPrompt(input: DocumentCompletenessInput): string {
    return `Assess document completeness for onboarding case ${input.onboardingCase.caseNumber} (${input.onboardingCase.customerProfile.customerType}). Identify any missing or problematic documents and return structured findings.`;
  }
}
