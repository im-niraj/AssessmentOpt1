import crypto from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import { ZodError } from 'zod';
import {
  CreateOnboardingCaseInputSchema,
  HumanDecisionRequestSchema,
  StartReviewRequestSchema,
  type OnboardingCase,
} from '@onboarding/shared';
import { createLLMProvider, type LLMProvider } from './llm/provider.js';
import {
  CaseNotFoundError,
  InvalidWorkflowStateError,
  ReviewOrchestrator,
  WorkflowRunNotFoundError,
} from './orchestrator.js';
import { OnboardingRepository } from './repository.js';

export interface CreateAppOptions {
  db: Database.Database;
  llm?: LLMProvider;
  maxRetriesPerAgent?: number;
  maxSteps?: number;
  now?: () => Date;
}

function getRouteParam(req: Request, name: string): string | null {
  const value = req.params[name];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function createApp(options: CreateAppOptions): express.Express {
  const app = express();
  const llm = options.llm ?? createLLMProvider();
  const nowFn = options.now ?? (() => new Date());
  const repo = new OnboardingRepository(options.db);
  const orchestrator = new ReviewOrchestrator({
    db: options.db,
    llm,
    maxRetriesPerAgent: options.maxRetriesPerAgent,
    maxSteps: options.maxSteps,
    now: nowFn,
  });

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      aiProvider: llm.name,
    });
  });

  // GET /api/cases
  app.get('/api/cases', (_req: Request, res: Response) => {
    const cases = repo.listCases().map((onboardingCase) => {
      const runs = repo.listWorkflowRunsForCase(onboardingCase.id);
      return {
        ...onboardingCase,
        latestRun: runs[0] ?? null,
      };
    });
    res.json({ cases });
  });

  // POST /api/cases
  app.post('/api/cases', (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = CreateOnboardingCaseInputSchema.parse(req.body);
      const nowIso = nowFn().toISOString();
      const id = input.id ?? `case_${crypto.randomUUID()}`;
      const caseNumber =
        input.caseNumber ??
        `ONB-${nowIso.slice(0, 4)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const newCase: OnboardingCase = {
        id,
        caseNumber,
        status: 'NEW',
        createdAt: nowIso,
        updatedAt: nowIso,
        customerProfile: input.customerProfile,
        identityDetails: input.identityDetails,
        addressDetails: input.addressDetails,
        employmentInfo: input.employmentInfo,
        supportingDocuments: input.supportingDocuments,
        basicRiskIndicators: input.basicRiskIndicators,
      };

      const created = repo.insertCase(newCase);
      repo.insertAuditLog({
        id: `audit_${crypto.randomUUID()}`,
        caseId: created.id,
        workflowRunId: null,
        actorType: 'SYSTEM',
        actorId: 'api',
        action: 'CASE_CREATED',
        previousState: null,
        newState: created.status,
        details: {
          caseNumber: created.caseNumber,
          declaredRiskTier: created.basicRiskIndicators.declaredRiskTier,
        },
        createdAt: nowIso,
      });

      res.status(201).json({ case: created });
    } catch (error) {
      next(error);
    }
  });

  // POST /api/cases/:id/review
  app.post(
    '/api/cases/:id/review',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const caseId = getRouteParam(req, 'id');
        if (!caseId) {
          res.status(400).json({ error: 'Case id is required' });
          return;
        }

        const parsedBody = StartReviewRequestSchema.parse(req.body ?? {});
        const result = await orchestrator.runReview(caseId, {
          autonomyMode: parsedBody.autonomyMode,
          simulateFailureAgent: parsedBody.simulateFailureAgent,
        });

        const updatedCase = repo.getCaseById(caseId);
        res.status(201).json({
          ...result,
          case: updatedCase,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /api/runs/:runId
  app.get('/api/runs/:runId', (req: Request, res: Response, next: NextFunction) => {
    try {
      const runId = getRouteParam(req, 'runId');
      if (!runId) {
        res.status(400).json({ error: 'Run id is required' });
        return;
      }

      const run = repo.getWorkflowRunById(runId);
      if (!run) {
        throw new WorkflowRunNotFoundError(runId);
      }

      const traces = repo.listAgentTracesByRunId(runId);
      const auditLogs = repo.listAuditLogsByRunId(runId);
      const onboardingCase = repo.getCaseById(run.caseId);

      res.json({
        run,
        traces,
        auditLogs,
        case: onboardingCase,
      });
    } catch (error) {
      next(error);
    }
  });

  // POST /api/runs/:runId/decision
  app.post(
    '/api/runs/:runId/decision',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const runId = getRouteParam(req, 'runId');
        if (!runId) {
          res.status(400).json({ error: 'Run id is required' });
          return;
        }

        const parsedBody = HumanDecisionRequestSchema.parse(req.body);
        const result = orchestrator.recordHumanDecision(runId, parsedBody);
        const updatedCase = repo.getCaseById(result.run.caseId);

        res.json({
          ...result,
          case: updatedCase,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        issues: err.issues,
      });
      return;
    }

    if (err instanceof CaseNotFoundError || err instanceof WorkflowRunNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }

    if (err instanceof InvalidWorkflowStateError) {
      res.status(409).json({ error: err.message });
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return app;
}
