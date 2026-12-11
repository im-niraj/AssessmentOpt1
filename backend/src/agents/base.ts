import type { z } from 'zod';
import type { AgentName } from '@onboarding/shared';
import type { LLMProvider } from '../llm/provider.js';

export interface AgentExecutionContext {
  runId: string;
  caseId: string;
  llm: LLMProvider;
  attempt: number;
  now: Date;
  simulateFailureAgent?: AgentName;
}

export interface Agent<TIn, TOut> {
  readonly id: AgentName;
  readonly name: string;
  readonly role: string;
  readonly goal: string;
  readonly inputSchema: z.ZodType<TIn>;
  readonly outputSchema: z.ZodType<TOut>;
  execute(input: TIn, ctx: AgentExecutionContext): Promise<TOut>;
}

export abstract class StructuredLLMAgent<TIn, TOut> implements Agent<TIn, TOut> {
  abstract readonly id: AgentName;
  abstract readonly name: string;
  abstract readonly role: string;
  abstract readonly goal: string;
  abstract readonly inputSchema: z.ZodType<TIn>;
  abstract readonly outputSchema: z.ZodType<TOut>;

  protected buildSystemPrompt(): string {
    return `You are ${this.name}. Role: ${this.role}. Goal: ${this.goal}`;
  }

  protected abstract buildUserPrompt(input: TIn): string;

  async execute(input: TIn, ctx: AgentExecutionContext): Promise<TOut> {
    if (ctx.simulateFailureAgent === this.id) {
      throw new Error(
        `Simulated failure triggered for ${this.id} (run ${ctx.runId}, attempt ${ctx.attempt})`,
      );
    }

    const validatedInput = this.inputSchema.parse(input);
    const rawOutput = await ctx.llm.generateStructured({
      agentId: this.id,
      systemPrompt: this.buildSystemPrompt(),
      userPrompt: this.buildUserPrompt(validatedInput),
      input: validatedInput,
      outputSchema: this.outputSchema,
      now: ctx.now,
    });

    return this.outputSchema.parse(rawOutput);
  }
}
