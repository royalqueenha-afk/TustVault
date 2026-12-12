import { Search, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest, formatDateTime } from '../lib/api.ts';
import type { AuditLogItem } from '../types/index.ts';

const ACTION_OPTIONS = [
  'ALL',
  'USER_REGISTER',
  'USER_LOGIN',
  'USER_LOGIN_FAILED',
  'USER_LOGOUT',
  'DOC_UPLOAD',
  'DOC_UPLOAD_REJECTED',
  'DOC_DOWNLOAD',
  'DOC_UPDATE',
  'DOC_SHARE',
  'PERMISSION_UPDATE',
  'ACCESS_REVOKE',
  'DOC_DELETE',
  'UNAUTHORIZED_ACCESS',
  'PROFILE_UPDATE',
  'PASSWORD_CHANGE',
];

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [actionType, setActionType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const params = new URLSearchParams();
      if (actionType !== 'ALL') params.set('actionType', actionType);
      if (search.trim()) params.set('search', search.trim());
      params.set('limit', '150');
      const data = await apiRequest<{ logs: AuditLogItem[]; total: number }>(
        `/api/audit-logs?${params.toString()}`,
      );
      setLogs(data.logs);
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      } else {
        setError(
          err instanceof Error ? err.message : 'Unable to load audit trail.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [actionType, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  if (forbidden) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 max-w-xl space-y-3">
        <div className="flex items-center gap-2 text-red-700 font-semibold">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          <span>403 Access Denied — Administrator Privileges Required</span>
        </div>
        <p className="text-sm text-slate-600">
          Security audit logs are restricted exclusively to system administrators. This unauthorized access attempt has been recorded.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-[#091428] text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">Immutable Security Ledger</h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Append-only forensic log enforced by API and PostgreSQL triggers. Records cannot be edited or deleted.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-blue-300 shrink-0">
          {total} matching events
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by actor email, request ID, or event details..."
            className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={actionType}
          onChange={(e) => setActionType(e.target.value)}
          aria-label="Filter by action type"
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          {ACTION_OPTIONS.map((action) => (
            <option key={action} value={action}>
              {action === 'ALL' ? 'All Event Types' : action}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading audit events...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">
            No audit events match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Request ID</th>
                  <th className="py-3 px-4">Event Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {logs.map((entry) => {
                  const isAlert =
                    entry.actionType === 'UNAUTHORIZED_ACCESS' ||
                    entry.actionType === 'USER_LOGIN_FAILED' ||
                    entry.actionType === 'DOC_UPLOAD_REJECTED';
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono font-semibold whitespace-nowrap ${
                          isAlert ? 'text-red-700' : 'text-[#091428]'
                        }`}
                      >
                        {entry.actionType}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-[180px] truncate">
                        {entry.actorEmail ?? (entry.userId ? entry.userId : 'Unauthenticated')}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-[160px] truncate">
                        {entry.documentTitle ?? entry.documentId ?? '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {entry.requestId.slice(0, 12)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 max-w-xs break-all">
                        {JSON.stringify(entry.eventDetails)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
