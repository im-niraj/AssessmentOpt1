import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { SampleCasesFileSchema, type OnboardingCase } from '@onboarding/shared';
import { initializeDatabase, openDatabase, REPO_ROOT, resolveDbPath } from './database.js';

dotenv.config({ path: path.resolve(REPO_ROOT, '.env') });

const SAMPLE_CASES_PATH = path.resolve(REPO_ROOT, 'data', 'sample-cases.json');

export function loadSampleCases(filePath: string = SAMPLE_CASES_PATH): OnboardingCase[] {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsedJson: unknown = JSON.parse(raw);
  return SampleCasesFileSchema.parse(parsedJson);
}

export function seedDatabase(configuredDbPath?: string): { seededCount: number; dbPath: string } {
  const dbPath = resolveDbPath(configuredDbPath);
  const db = openDatabase(dbPath);

  try {
    initializeDatabase(db);
    const sampleCases = loadSampleCases();

    const upsertCaseStmt = db.prepare(`
      INSERT INTO cases (
        id,
        case_number,
        customer_name,
        customer_type,
        status,
        declared_risk_tier,
        payload_json,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @case_number,
        @customer_name,
        @customer_type,
        @status,
        @declared_risk_tier,
        @payload_json,
        @created_at,
        @updated_at
      )
      ON CONFLICT(id) DO UPDATE SET
        case_number = excluded.case_number,
        customer_name = excluded.customer_name,
        customer_type = excluded.customer_type,
        status = excluded.status,
        declared_risk_tier = excluded.declared_risk_tier,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at
    `);

    const insertSeedAuditStmt = db.prepare(`
      INSERT OR IGNORE INTO action_audit_log (
        id,
        case_id,
        workflow_run_id,
        actor_type,
        actor_id,
        action,
        previous_state,
        new_state,
        details_json,
        created_at
      ) VALUES (
        @id,
        @case_id,
        NULL,
        'SYSTEM',
        'seed-script',
        'CASE_SEEDED',
        NULL,
        @new_state,
        @details_json,
        @created_at
      )
    `);

    const runSeed = db.transaction((cases: OnboardingCase[]) => {
      for (const onboardingCase of cases) {
        const customerName = `${onboardingCase.customerProfile.firstName} ${onboardingCase.customerProfile.lastName}`;
        upsertCaseStmt.run({
          id: onboardingCase.id,
          case_number: onboardingCase.caseNumber,
          customer_name: customerName,
          customer_type: onboardingCase.customerProfile.customerType,
          status: onboardingCase.status,
          declared_risk_tier: onboardingCase.basicRiskIndicators.declaredRiskTier,
          payload_json: JSON.stringify(onboardingCase),
          created_at: onboardingCase.createdAt,
          updated_at: onboardingCase.updatedAt,
        });

        insertSeedAuditStmt.run({
          id: `audit_seed_${onboardingCase.id}`,
          case_id: onboardingCase.id,
          new_state: onboardingCase.status,
          details_json: JSON.stringify({
            source: 'data/sample-cases.json',
            caseNumber: onboardingCase.caseNumber,
            declaredRiskTier: onboardingCase.basicRiskIndicators.declaredRiskTier,
          }),
          created_at: onboardingCase.createdAt,
        });
      }
    });

    runSeed(sampleCases);
    return { seededCount: sampleCases.length, dbPath };
  } finally {
    db.close();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  const { seededCount, dbPath } = seedDatabase();
  console.log(`Seeded ${seededCount} synthetic onboarding cases into ${dbPath}`);
}
