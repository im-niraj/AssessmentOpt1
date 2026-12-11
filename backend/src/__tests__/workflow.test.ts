import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '../../db/database.js';
import { loadSampleCases } from '../../db/seed.js';
import { createApp } from '../app.js';
import { MockLLMProvider } from '../llm/provider.js';
import { OnboardingRepository } from '../repository.js';

const FIXED_NOW = new Date('2026-12-11T12:00:00Z');

describe('Multi-Agent Onboarding Review Workflow', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    initializeDatabase(db);

    const repo = new OnboardingRepository(db);
    for (const sampleCase of loadSampleCases()) {
      repo.insertCase(sampleCase);
    }
  });

  afterEach(() => {
    db.close();
  });

  it('auto-executes APPROVE for a clean low-risk case in HUMAN_REVIEW_ON_EXCEPTION mode', async () => {
    const app = createApp({
      db,
      llm: new MockLLMProvider(),
      now: () => FIXED_NOW,
    });

    const casesRes = await request(app).get('/api/cases').expect(200);
    expect(casesRes.body.cases).toHaveLength(3);

    const reviewRes = await request(app)
      .post('/api/cases/case_clean_001/review')
      .send({ autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION' })
      .expect(201);

    expect(reviewRes.body.run.status).toBe('COMPLETED');
    expect(reviewRes.body.run.autonomyMode).toBe('HUMAN_REVIEW_ON_EXCEPTION');
    expect(reviewRes.body.run.recommendedDecision).toBe('APPROVE');
    expect(reviewRes.body.run.finalDecision).toBe('APPROVE');
    expect(reviewRes.body.run.riskLevel).toBe('LOW');
    expect(reviewRes.body.run.confidence).toBeGreaterThanOrEqual(0.85);
    expect(reviewRes.body.policyDecision.action).toBe('AUTO_EXECUTE');
    expect(reviewRes.body.case.status).toBe('APPROVED');

    // Verify all 4 specialized agents ran and persisted traces cleanly
    const runId: string = reviewRes.body.run.id;
    const runDetailRes = await request(app).get(`/api/runs/${runId}`).expect(200);

    expect(runDetailRes.body.traces).toHaveLength(4);
    expect(
      runDetailRes.body.traces.map((t: { agentName: string }) => t.agentName),
    ).toEqual([
      'DocumentCompletenessAgent',
      'IdentityConsistencyAgent',
      'RiskIndicatorAgent',
      'RecommendationAgent',
    ]);
    expect(
      runDetailRes.body.traces.every(
        (t: { status: string; attempt: number }) =>
          t.status === 'COMPLETED' && t.attempt === 1,
      ),
    ).toBe(true);

    const auditActions = runDetailRes.body.auditLogs.map(
      (l: { action: string }) => l.action,
    );
    expect(auditActions).toContain('POLICY_GATE_EVALUATED');
    expect(auditActions).toContain('ACTION_AUTO_EXECUTED');
  });

  it('pauses at AWAITING_HUMAN_APPROVAL in HUMAN_APPROVAL_REQUIRED mode until human decides', async () => {
    const app = createApp({
      db,
      llm: new MockLLMProvider(),
      now: () => FIXED_NOW,
    });

    const reviewRes = await request(app)
      .post('/api/cases/case_clean_001/review')
      .send({ autonomyMode: 'HUMAN_APPROVAL_REQUIRED' })
      .expect(201);

    // AI recommends APPROVE, but policy gate withholds execution until human acts
    expect(reviewRes.body.run.status).toBe('AWAITING_HUMAN_APPROVAL');
    expect(reviewRes.body.run.recommendedDecision).toBe('APPROVE');
    expect(reviewRes.body.run.finalDecision).toBeNull();
    expect(reviewRes.body.policyDecision.action).toBe('REQUIRE_HUMAN_APPROVAL');
    expect(reviewRes.body.policyDecision.executableDecision).toBeNull();
    expect(reviewRes.body.case.status).toBe('AWAITING_APPROVAL');

    const runId: string = reviewRes.body.run.id;

    // Human reviewer approves the paused workflow run
    const decisionRes = await request(app)
      .post(`/api/runs/${runId}/decision`)
      .send({
        decision: 'APPROVE',
        reviewerId: 'compliance_officer_01',
        notes: 'Reviewed agent traces and approved onboarding.',
      })
      .expect(200);

    expect(decisionRes.body.run.status).toBe('COMPLETED');
    expect(decisionRes.body.run.finalDecision).toBe('APPROVE');
    expect(decisionRes.body.case.status).toBe('APPROVED');

    const humanAudit = decisionRes.body.auditLogs.find(
      (l: { action: string }) => l.action === 'HUMAN_DECISION_EXECUTED',
    );
    expect(humanAudit).toBeDefined();
    expect(humanAudit.actorType).toBe('HUMAN');
    expect(humanAudit.actorId).toBe('compliance_officer_01');

    // Re-submitting a decision on a completed run is rejected with 409
    await request(app)
      .post(`/api/runs/${runId}/decision`)
      .send({ decision: 'REJECT', reviewerId: 'compliance_officer_01' })
      .expect(409);
  });

  it('retries failed agent up to 2 times and falls back gracefully to REFER_FOR_MANUAL_REVIEW', async () => {
    const app = createApp({
      db,
      llm: new MockLLMProvider(),
      now: () => FIXED_NOW,
    });

    const reviewRes = await request(app)
      .post('/api/cases/case_clean_001/review')
      .send({
        autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION',
        simulateFailureAgent: 'IdentityConsistencyAgent',
      })
      .expect(201);

    // Even in HUMAN_REVIEW_ON_EXCEPTION mode, agent failure forces fallback + human review
    expect(reviewRes.body.run.status).toBe('AWAITING_HUMAN_APPROVAL');
    expect(reviewRes.body.run.recommendedDecision).toBe('REFER_FOR_MANUAL_REVIEW');
    expect(reviewRes.body.run.finalDecision).toBeNull();
    expect(reviewRes.body.run.confidence).toBe(0);
    expect(reviewRes.body.policyDecision.action).toBe('REQUIRE_HUMAN_APPROVAL');
    expect(reviewRes.body.case.status).toBe('AWAITING_APPROVAL');

    const runId: string = reviewRes.body.run.id;
    const runDetailRes = await request(app).get(`/api/runs/${runId}`).expect(200);

    // DocumentCompletenessAgent completed once, then IdentityConsistencyAgent failed 3 times (1 + 2 retries)
    const traces = runDetailRes.body.traces as Array<{
      agentName: string;
      status: string;
      attempt: number;
      errorMessage: string | null;
    }>;

    const docTraces = traces.filter((t) => t.agentName === 'DocumentCompletenessAgent');
    const idTraces = traces.filter((t) => t.agentName === 'IdentityConsistencyAgent');

    expect(docTraces).toHaveLength(1);
    expect(docTraces[0]?.status).toBe('COMPLETED');

    expect(idTraces).toHaveLength(3);
    expect(idTraces.map((t) => t.attempt)).toEqual([1, 2, 3]);
    expect(idTraces.every((t) => t.status === 'FAILED')).toBe(true);
    expect(
      idTraces.every((t) =>
        t.errorMessage?.includes('Simulated failure triggered for IdentityConsistencyAgent'),
      ),
    ).toBe(true);

    const auditActions = runDetailRes.body.auditLogs.map(
      (l: { action: string }) => l.action,
    );
    expect(auditActions.filter((a: string) => a === 'AGENT_STEP_FAILED_RETRYING')).toHaveLength(2);
    expect(auditActions).toContain('AGENT_STEP_FAILED');
    expect(auditActions).toContain('AGENT_FALLBACK_TRIGGERED');
  });
});
