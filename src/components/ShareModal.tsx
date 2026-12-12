import { UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest, formatDateTime } from '../lib/api.ts';
import type { CollaboratorPermission, SharePermission } from '../types/index.ts';

interface ShareModalProps {
  documentId: string | null;
  documentTitle: string;
  onClose: () => void;
  onChanged?: () => void;
}

export function ShareModal({
  documentId,
  documentTitle,
  onClose,
  onChanged,
}: ShareModalProps) {
  const [collaborators, setCollaborators] = useState<CollaboratorPermission[]>([]);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [permission, setPermission] = useState<SharePermission>('VIEWER');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadPermissions = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ permissions: CollaboratorPermission[] }>(
        `/api/documents/${documentId}/permissions`,
      );
      setCollaborators(data.permissions);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load access list.',
      );
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    if (documentId) {
      void loadPermissions();
    }
  }, [documentId, loadPermissions]);

  if (!documentId) return null;

  const handleShare = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<{ permission: CollaboratorPermission }>(
        `/api/documents/${documentId}/permissions`,
        {
          method: 'POST',
          body: JSON.stringify({ email, permission }),
        },
      );
      setCollaborators((prev) => [data.permission, ...prev]);
      setEmail('');
      setStatusMessage(`Granted ${permission} access to ${data.permission.email}.`);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share document.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (
    permId: string,
    newPermission: SharePermission,
  ) => {
    setError(null);
    setStatusMessage(null);
    try {
      const data = await apiRequest<{ permission: CollaboratorPermission }>(
        `/api/documents/${documentId}/permissions/${permId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ permission: newPermission }),
        },
      );
      setCollaborators((prev) =>
        prev.map((item) => (item.id === permId ? data.permission : item)),
      );
      setStatusMessage(`Updated ${data.permission.email} to ${newPermission}.`);
      onChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update permission.',
      );
    }
  };

  const handleRevoke = async (permId: string, targetEmail: string) => {
    setError(null);
    setStatusMessage(null);
    try {
      await apiRequest(`/api/documents/${documentId}/permissions/${permId}`, {
        method: 'DELETE',
      });
      setCollaborators((prev) => prev.filter((item) => item.id !== permId));
      setStatusMessage(`Revoked access for ${targetEmail}.`);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke access.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden">
        <div className="px-6 py-4 bg-[#091428] text-white flex items-center justify-between">
          <div className="min-w-0 pr-4">
            <h2 id="share-modal-title" className="text-base font-semibold truncate">
              Share Document Access
            </h2>
            <p className="text-xs text-slate-300 truncate">{documentTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}
          {statusMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {statusMessage}
            </div>
          )}

          <form onSubmit={handleShare} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Registered user email"
              className="sm:col-span-6 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <select
              value={permission}
              onChange={(e) => setPermission(e.target.value as SharePermission)}
              aria-label="Permission level"
              className="sm:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="VIEWER">Viewer</option>
              <option value="EDITOR">Editor</option>
            </select>
            <button
              type="submit"
              disabled={submitting}
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              {submitting ? 'Sharing...' : 'Grant'}
            </button>
          </form>

          <div>
            <h3 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
              Authorized Collaborators
            </h3>
            {loading ? (
              <p className="text-sm text-slate-500 py-4">Loading permissions...</p>
            ) : collaborators.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 border-t border-slate-100">
                No external collaborators have access to this document yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border-t border-slate-200 max-h-64 overflow-y-auto">
                {collaborators.map((collab) => (
                  <div
                    key={collab.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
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
                        aria-label={`Change role for ${collab.email}`}
                        onChange={(e) =>
                          void handleRoleChange(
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
                        onClick={() => void handleRevoke(collab.id, collab.email)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 border border-red-200 rounded-md whitespace-nowrap"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
