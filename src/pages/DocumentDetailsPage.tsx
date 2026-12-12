import { ArrowLeft, Download, Save, Share2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ShareModal } from '../components/ShareModal.tsx';
import { ApiError, apiRequest, formatBytes, formatDateTime } from '../lib/api.ts';
import type { DocumentItem } from '../types/index.ts';

interface DocumentDetailsPageProps {
  documentId: string;
  onNavigate: (path: string) => void;
}

export function DocumentDetailsPage({
  documentId,
  onNavigate,
}: DocumentDetailsPageProps) {
  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusStatus, setStatusStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDocument = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ document: DocumentItem }>(
        `/api/documents/${documentId}`,
      );
      setDocument(data.document);
      setTitle(data.document.title);
      setDescription(data.document.description);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError('Access denied (HTTP 403): You do not have permission to view this document.');
      } else if (err instanceof ApiError && err.status === 404) {
        setError('Document not found (HTTP 404).');
      } else {
        setError(
          err instanceof Error ? err.message : 'Unable to load document.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    void loadDocument();
  }, [loadDocument]);

  const handleSaveMetadata = async (e: FormEvent) => {
    e.preventDefault();
    if (!document) return;
    setSaving(true);
    setError(null);
    setStatusStatus(null);
    try {
      const data = await apiRequest<{ document: DocumentItem }>(
        `/api/documents/${document.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ title, description }),
        },
      );
      setDocument(data.document);
      setStatusStatus('Document metadata updated.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update document.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!document) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/documents/${document.id}`, { method: 'DELETE' });
      onNavigate('/documents');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete document.',
      );
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Verifying permissions and loading document details...
      </div>
    );
  }

  if (!document) {
    return (
      <div className="space-y-4">
        <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error ?? 'Unable to display document.'}
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/documents')}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#091428] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Documents
        </button>
      </div>
    );
  }

  const canEdit =
    document.accessRole === 'OWNER' || document.accessRole === 'EDITOR';
  const isOwner = document.accessRole === 'OWNER';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() =>
            onNavigate(isOwner ? '/documents' : '/shared')
          }
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-[#091428]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          {isOwner ? 'Back to My Documents' : 'Back to Shared Documents'}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/documents/${document.id}/download`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] text-white text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download File
          </a>

          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                Manage Access
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {statusStatus && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {statusStatus}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <p className="text-xs text-slate-500">
              Access Level: <span className="font-mono font-semibold text-slate-800">{document.accessRole}</span>
            </p>
            <h2 className="text-xl font-bold text-[#091428] mt-1">
              {document.title}
            </h2>
          </div>

          {canEdit ? (
            <form onSubmit={handleSaveMetadata} className="space-y-4 pt-2 border-t border-slate-200">
              <div>
                <label
                  htmlFor="detail-title"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Document Title
                </label>
                <input
                  id="detail-title"
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="detail-description"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Notes / Description
                </label>
                <textarea
                  id="detail-description"
                  rows={4}
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] disabled:opacity-60 text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          ) : (
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Description
              </p>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {document.description || 'No description provided.'}
              </p>
              <p className="text-xs text-slate-500 pt-2">
                You hold VIEWER access for this document (read and download only).
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Cryptographic & Storage Metadata
          </h3>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Original Filename</dt>
              <dd className="font-medium text-slate-900 text-right truncate max-w-[220px]">
                {document.originalFilename}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">File Type</dt>
              <dd className="font-mono uppercase text-slate-900">
                {document.fileExtension}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">MIME Type</dt>
              <dd className="font-mono text-xs text-slate-700 text-right truncate max-w-[220px]">
                {document.mimeType}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">File Size</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {formatBytes(document.fileSizeBytes)}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Owner</dt>
              <dd className="text-right text-slate-900 truncate max-w-[220px]">
                {document.ownerName ?? 'You'}
                {document.ownerEmail ? ` (${document.ownerEmail})` : ''}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Uploaded</dt>
              <dd className="font-mono tabular-nums text-xs text-slate-700">
                {formatDateTime(document.createdAt)}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Last Updated</dt>
              <dd className="font-mono tabular-nums text-xs text-slate-700">
                {formatDateTime(document.updatedAt)}
              </dd>
            </div>
            <div className="pt-3 space-y-1">
              <dt className="text-xs text-slate-500">SHA-256 Digest</dt>
              <dd className="font-mono text-xs text-slate-700 break-all bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                {document.sha256Checksum}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <ShareModal
        documentId={shareOpen ? document.id : null}
        documentTitle={document.title}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
