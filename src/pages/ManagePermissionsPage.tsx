import { UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ShareModal } from '../components/ShareModal.tsx';
import { apiRequest, formatBytes, formatDateTime } from '../lib/api.ts';
import type { ManagedDocumentOverview, SharePermission } from '../types/index.ts';

interface ManagePermissionsPageProps {
  refreshSignal: number;
  onNavigate: (path: string) => void;
}

export function ManagePermissionsPage({
  refreshSignal,
  onNavigate,
}: ManagePermissionsPageProps) {
  const [docs, setDocs] = useState<ManagedDocumentOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string } | null>(
    null,
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ documents: ManagedDocumentOverview[] }>(
        '/api/documents/manage/overview',
      );
      setDocs(data.documents);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load access controls.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshSignal]);

  const handlePermissionChange = async (
    docId: string,
    permId: string,
    permission: SharePermission,
  ) => {
    setError(null);
    try {
      await apiRequest(`/api/documents/${docId}/permissions/${permId}`, {
        method: 'PATCH',
        body: JSON.stringify({ permission }),
      });
      setDocs((prev) =>
        prev.map((d) =>
          d.id !== docId
            ? d
            : {
                ...d,
                collaborators: d.collaborators.map((c) =>
                  c.id === permId ? { ...c, permission } : c,
                ),
              },
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to change permission.',
      );
    }
  };

  const handleRevoke = async (docId: string, permId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/documents/${docId}/permissions/${permId}`, {
        method: 'DELETE',
      });
      setDocs((prev) =>
        prev.map((d) =>
          d.id !== docId
            ? d
            : {
                ...d,
                collaborators: d.collaborators.filter((c) => c.id !== permId),
              },
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to revoke permission.',
      );
    }
  };

  if (loading && docs.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Loading access control matrix...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {docs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <p className="text-base font-semibold text-slate-800">
            No owned documents to manage
          </p>
          <p className="text-sm text-slate-500">
            Upload a document first to assign Viewer or Editor permissions to collaborators.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/documents/${doc.id}`)}
                    className="text-base font-semibold text-[#091428] hover:underline truncate block text-left"
                  >
                    {doc.title}
                  </button>
                  <p className="text-xs text-slate-500 truncate">
                    {doc.originalFilename} · {doc.fileExtension.toUpperCase()} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatBytes(doc.fileSizeBytes)}
                    </span>{' '}
                    · Uploaded {formatDateTime(doc.createdAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({ id: doc.id, title: doc.title })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Collaborator
                </button>
              </div>

              {doc.collaborators.length === 0 ? (
                <div className="px-6 py-4 text-xs text-slate-500">
                  Private only — no collaborators currently have access.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {doc.collaborators.map((collab) => (
                    <div
                      key={collab.id}
                      className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {collab.fullName}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {collab.email} · Granted {formatDateTime(collab.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={collab.permission}
                          aria-label={`Permission for ${collab.email}`}
                          onChange={(e) =>
                            void handlePermissionChange(
                              doc.id,
                              collab.id,
                              e.target.value as SharePermission,
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
                        >
                          <option value="VIEWER">Viewer</option>
                          <option value="EDITOR">Editor</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleRevoke(doc.id, collab.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
                        >
                          Revoke Access
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ShareModal
        documentId={shareTarget?.id ?? null}
        documentTitle={shareTarget?.title ?? ''}
        onClose={() => setShareTarget(null)}
        onChanged={() => void loadOverview()}
      />
    </div>
  );
}
