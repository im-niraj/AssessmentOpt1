import type { ActionAuditLog, AgentTrace, FindingSeverity } from '@onboarding/shared';
import { AGENT_METADATA } from '../agentMeta';

function getSeverityBadgeClass(severity: FindingSeverity): string {
  switch (severity) {
    case 'INFO':
      return 'badge badge-info';
    case 'WARNING':
      return 'badge badge-warning';
    case 'HIGH':
    case 'CRITICAL':
      return 'badge badge-danger';
  }
}

interface ExecutionTracePanelProps {
  traces: AgentTrace[];
  auditLogs: ActionAuditLog[];
}

export function ExecutionTracePanel({ traces, auditLogs }: ExecutionTracePanelProps) {
  if (traces.length === 0) {
    return (
      <div className="empty-state">
        <h3>No Execution Traces Yet</h3>
        <p>Select an autonomy mode on the left and click &ldquo;Run Multi-Agent Review&rdquo;.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="timeline">
        {traces.map((trace) => {
          const meta = AGENT_METADATA[trace.agentName];
          const isFailed = trace.status === 'FAILED';
          const isRetry = trace.attempt > 1;
          const summaryText =
            trace.output && typeof trace.output['summary'] === 'string'
              ? trace.output['summary']
              : trace.output && typeof trace.output['rationale'] === 'string'
                ? trace.output['rationale']
                : null;

          return (
            <article
              key={trace.id}
              className={`trace-card ${isFailed ? 'failed' : 'completed'}`}
            >
              <div className="trace-header">
                <div className="trace-title-group">
                  <span className="trace-agent-name">
                    Step {trace.stepOrder}: {meta.displayName}{' '}
                    <code style={{ fontSize: '0.75rem', fontWeight: 500, color: '#64748b' }}>
                      ({trace.agentName})
                    </code>
                  </span>
                  <span className="trace-agent-role">Role: {meta.role}</span>
                </div>

                <div className="trace-metrics">
                  <span className={`badge ${isFailed ? 'badge-danger' : 'badge-success'}`}>
                    {trace.status}
                  </span>
                  <span className={`badge ${isRetry ? 'badge-warning' : 'badge-neutral'}`}>
                    Attempt #{trace.attempt}
                    {isRetry ? ` (Retry ${trace.attempt - 1})` : ''}
                  </span>
                  {trace.durationMs !== null && (
                    <span className="badge badge-neutral">{trace.durationMs} ms</span>
                  )}
                  {trace.confidence !== null && (
                    <span className="badge badge-info">
                      Conf: {Math.round(trace.confidence * 100)}%
                    </span>
                  )}
                </div>
              </div>

              <p className="trace-agent-goal">
                <strong>Goal:</strong> {meta.goal}
              </p>

              {summaryText && (
                <p style={{ margin: '0 0 0.55rem', fontSize: '0.84rem', color: '#1e293b' }}>
                  {summaryText}
                </p>
              )}

              {trace.errorMessage && (
                <div className="alert alert-error" style={{ marginBottom: '0.5rem' }}>
                  <strong>Agent Error:</strong> {trace.errorMessage}
                </div>
              )}

              {trace.findings.length > 0 && (
                <div className="findings-list">
                  {trace.findings.map((finding, idx) => (
                    <div key={`${trace.id}-f-${idx}`} className="finding-row">
                      <span className={getSeverityBadgeClass(finding.severity)}>
                        {finding.severity}
                      </span>
                      <div>
                        <code style={{ fontSize: '0.75rem', marginRight: '0.4rem' }}>
                          {finding.code}
                        </code>
                        <span>{finding.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <details className="trace-json-details">
                <summary>Inspect Zod-validated Input / Output JSON</summary>
                <div style={{ marginTop: '0.5rem' }}>
                  <div className="form-label" style={{ marginBottom: '0.25rem' }}>
                    Output Payload
                  </div>
                  <pre className="trace-json-pre">
                    {JSON.stringify(trace.output, null, 2)}
                  </pre>
                  <div className="form-label" style={{ margin: '0.5rem 0 0.25rem' }}>
                    Input Payload
                  </div>
                  <pre className="trace-json-pre">
                    {JSON.stringify(trace.input, null, 2)}
                  </pre>
                </div>
              </details>
            </article>
          );
        })}
      </div>

      {/* Action Audit Log */}
      {auditLogs.length > 0 && (
        <section className="detail-section">
          <h4>Action Audit Trail ({auditLogs.length} events)</h4>
          <table className="audit-table">
            <thead>
              <tr>
                <th>Actor</th>
                <th>Action</th>
                <th>State Transition</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <span className="badge badge-neutral" style={{ marginRight: '0.35rem' }}>
                      {log.actorType}
                    </span>
                    <code>{log.actorId}</code>
                  </td>
                  <td>
                    <strong>{log.action}</strong>
                    {typeof log.details['notes'] === 'string' && log.details['notes'] && (
                      <div style={{ color: '#475569', fontSize: '0.76rem', marginTop: '0.15rem' }}>
                        Note: {log.details['notes']}
                      </div>
                    )}
                  </td>
                  <td>
                    {log.previousState || log.newState ? (
                      <code>
                        {log.previousState ?? '—'} &rarr; {log.newState ?? '—'}
                      </code>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap', color: '#64748b' }}>
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
