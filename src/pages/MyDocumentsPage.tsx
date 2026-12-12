import { Download, Eye, Search, Share2, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ShareModal } from '../components/ShareModal.tsx';
import { apiRequest, formatBytes, formatDateTime } from '../lib/api.ts';
import type { DocumentItem } from '../types/index.ts';

interface MyDocumentsPageProps {
  refreshSignal: number;
  onNavigate: (path: string) => void;
  onQuickUpload: () => void;
}

const FILE_TYPES = [
  { value: 'all', label: 'All Types' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
];

export function MyDocumentsPage({
  refreshSignal,
  onNavigate,
  onQuickUpload,
}: MyDocumentsPageProps) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [search, setSearch] = useState('');
  const [fileType, setFileType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [confirmDelete, setConfirmDelete] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (fileType !== 'all') params.set('type', fileType);
      const query = params.toString() ? `?${params.toString()}` : '';
      const data = await apiRequest<{ documents: DocumentItem[] }>(
        `/api/documents${query}`,
      );
      setDocuments(data.documents);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load documents.',
      );
    } finally {
      setLoading(false);
    }
  }, [search, fileType]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDocuments();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadDocuments, refreshSignal]);

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/documents/${confirmDelete.id}`, {
        method: 'DELETE',
      });
      setDocuments((prev) => prev.filter((doc) => doc.id !== confirmDelete.id));
      setConfirmDelete(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete document.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, filename, or notes..."
            className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {FILE_TYPES.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setFileType(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  fileType === tab.value
                    ? 'bg-white text-[#091428] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Documents Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading your vault documents...</div>
        ) : documents.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-base font-semibold text-slate-800">
              No documents found
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {search || fileType !== 'all'
                ? 'Try clearing your search or type filter to view all documents.'
                : 'Upload your first PDF, DOCX, JPG, or PNG file to store it securely.'}
            </p>
            {!search && fileType === 'all' && (
              <button
                type="button"
                onClick={onQuickUpload}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#091428] text-white text-xs font-semibold hover:bg-[#132544]"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload First Document
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Size</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 max-w-xs">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/documents/${doc.id}`)}
                        className="font-semibold text-[#091428] hover:underline text-left truncate block w-full"
                      >
                        {doc.title}
                      </button>
                      <p className="text-xs text-slate-500 truncate">
                        {doc.originalFilename}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono uppercase text-slate-700 whitespace-nowrap">
                      {doc.fileExtension}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBytes(doc.fileSizeBytes)}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(doc.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/documents/${doc.id}`)}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="View Details"
                          aria-label={`View details for ${doc.title}`}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <a
                          href={`/api/documents/${doc.id}/download`}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Download"
                          aria-label={`Download ${doc.title}`}
                        >
                          <Download className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setShareTarget({ id: doc.id, title: doc.title })
                          }
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Share Access"
                          aria-label={`Share ${doc.title}`}
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(doc)}
                          className="p-1.5 rounded-md text-red-600 hover:bg-red-50"
                          title="Delete"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ShareModal
        documentId={shareTarget?.id ?? null}
        documentTitle={shareTarget?.title ?? ''}
        onClose={() => setShareTarget(null)}
      />

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Delete Private Document
            </h2>
            <p className="text-sm text-slate-600">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-slate-900">
                {confirmDelete.title}
              </span>
              ? All collaborator permissions for this file will also be removed.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
