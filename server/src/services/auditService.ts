/**
 * Structured Security Audit Trail Service for UbicaDog.
 * Records security-sensitive events (auth attempts, privilege changes, account deletion,
 * blocked bypasses, payment fulfillments, rate limits) with masked PII and bounded memory retention.
 */

export type SecurityEventSeverity = 'info' | 'warn' | 'critical';

export type SecurityEventType =
  | 'AUTH_REGISTER'
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_EMPLOYEE_LOGIN_SUCCESS'
  | 'AUTH_EMPLOYEE_LOGIN_FAILED'
  | 'AUTH_GOOGLE_SUCCESS'
  | 'AUTH_GOOGLE_BLOCKED'
  | 'ACCOUNT_DELETED'
  | 'SUBSCRIPTION_BYPASS_BLOCKED'
  | 'PAYMENT_FULFILLED'
  | 'ADMIN_ROLE_CHANGED'
  | 'ADMIN_BROADCAST'
  | 'RATE_LIMIT_TRIGGERED';

export interface SecurityAuditEntry {
  id: string;
  timestamp: string;
  event: SecurityEventType;
  severity: SecurityEventSeverity;
  actorId?: string;
  actorEmailMasked?: string;
  ip?: string;
  detail?: string;
}

const MAX_RETAINED_EVENTS = 200;
const recentEvents: SecurityAuditEntry[] = [];

/**
 * Masks email addresses in security logs (e.g. "fe***@ubicadog.cl") to satisfy
 * privacy-by-design (Chile Ley 21.719 / GDPR) while preserving forensic traceability.
 */
export function maskEmailForAudit(email?: string | null): string | undefined {
  if (!email || typeof email !== 'string') return undefined;
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const visiblePrefix = local.slice(0, Math.min(2, local.length));
  return `${visiblePrefix}***@${domain}`;
}

export function recordSecurityEvent(params: {
  event: SecurityEventType;
  severity?: SecurityEventSeverity;
  actorId?: string;
  actorEmail?: string | null;
  ip?: string;
  detail?: string;
}): SecurityAuditEntry {
  const entry: SecurityAuditEntry = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    event: params.event,
    severity: params.severity || 'info',
    ...(params.actorId ? { actorId: params.actorId } : {}),
    ...(params.actorEmail ? { actorEmailMasked: maskEmailForAudit(params.actorEmail) } : {}),
    ...(params.ip ? { ip: params.ip } : {}),
    ...(params.detail ? { detail: params.detail.slice(0, 240) } : {}),
  };

  recentEvents.unshift(entry);
  if (recentEvents.length > MAX_RETAINED_EVENTS) {
    recentEvents.length = MAX_RETAINED_EVENTS;
  }

  if (process.env.NODE_ENV !== 'test') {
    const logFn = entry.severity === 'critical' || entry.severity === 'warn' ? console.warn : console.info;
    logFn(`[SECURITY_AUDIT] ${JSON.stringify(entry)}`);
  }

  return entry;
}

export function getRecentSecurityEvents(limit = 30): SecurityAuditEntry[] {
  const safeLimit = Math.max(1, Math.min(limit, MAX_RETAINED_EVENTS));
  return recentEvents.slice(0, safeLimit);
}

export function clearSecurityEvents(): void {
  recentEvents.length = 0;
}
