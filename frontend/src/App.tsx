import { AutonomyModeSchema, WorkflowStatusSchema, type AutonomyMode } from '@onboarding/shared';

const DEFAULT_AUTONOMY_MODE: AutonomyMode = AutonomyModeSchema.enum.HUMAN_APPROVAL_REQUIRED;

export default function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: '48rem' }}>
      <h1>Multi-Agent Onboarding Case Reviewer</h1>
      <p>Milestone 1 workspace initialized.</p>
      <p>
        Default autonomy mode: <code>{DEFAULT_AUTONOMY_MODE}</code>
      </p>
      <p>
        Workflow states: <code>{WorkflowStatusSchema.options.join(' -> ')}</code>
      </p>
    </main>
  );
}
