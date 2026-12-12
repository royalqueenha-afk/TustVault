import { ArrowRight, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatBytes, formatDateTime } from '../lib/api.ts';
import type { DashboardSummary } from '../types/index.ts';

interface DashboardPageProps {
  refreshSignal: number;
  onNavigate: (path: string) => void;
  onQuickUpload: () => void;
}

export function DashboardPage({
  refreshSignal,
  onNavigate,
  onQuickUpload,
}: DashboardPageProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<DashboardSummary>('/api/profile/dashboard');
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load dashboard metrics.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshSignal]);

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
        {error}
      </div>
    );
  }

  const stats = summary?.stats;
  const usagePercent = stats
    ? Math.min(100, Math.round((stats.storageUsedBytes / stats.storageQuotaBytes) * 100))
    : 0;

  return (
    <div className="space-y-6">
      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Uploaded Documents</p>
          <p className="text-2xl font-bold text-[#091428] font-mono tabular-nums">
            {stats?.totalUploadedDocuments ?? 0}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/documents')}
            className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 pt-1"
          >
            View My Documents <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Shared by You</p>
          <p className="text-2xl font-bold text-[#091428] font-mono tabular-nums">
            {stats?.sharedDocuments ?? 0}
          </p>
          <p className="text-xs text-slate-500 pt-1 tabular-nums">
            {stats?.activeCollaboratorGrants ?? 0} active collaborator grants
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Received Documents</p>
          <p className="text-2xl font-bold text-[#091428] font-mono tabular-nums">
            {stats?.receivedDocuments ?? 0}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/shared')}
            className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 pt-1"
          >
            Open Shared Inbox <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Private Storage Usage</p>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {usagePercent}%
            </span>
          </div>
          <p className="text-lg font-bold text-[#091428] font-mono tabular-nums">
            {formatBytes(stats?.storageUsedBytes ?? 0)}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {formatBytes(stats?.storageQuotaBytes ?? 104857600)}
            </span>
          </p>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#091428] transition-all"
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Quick Upload Banner + Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-[#091428] text-white rounded-xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-2">
            <h2 className="text-base font-semibold">Quick Secure Upload</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Store PDF, DOCX, JPG, or PNG files up to 10 MB inside isolated server storage with magic-byte validation and SHA-256 verification.
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={onQuickUpload}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Upload New Document
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/manage-access')}
              className="w-full px-4 py-2 rounded-lg border border-white/20 hover:bg-white/10 text-xs font-medium text-white transition-colors"
            >
              Manage Collaborator Access
            </button>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Security & Document Activity
            </h2>
            <span className="text-xs text-slate-500">Latest 10 events</span>
          </div>

          {summary && summary.recentActivities.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                No recorded events yet.
              </p>
              <p className="text-xs text-slate-500">
                Upload a document or share access to generate traceable audit events.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary?.recentActivities.map((event) => (
                <div
                  key={event.id}
                  className="px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {event.actionType}
                      {event.documentTitle ? ` · ${event.documentTitle}` : ''}
                    </p>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      Req {event.requestId.slice(0, 8)}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
                    {formatDateTime(event.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
