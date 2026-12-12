import { Download, Eye, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatBytes, formatDateTime } from '../lib/api.ts';
import type { DocumentItem } from '../types/index.ts';

interface SharedDocumentsPageProps {
  onNavigate: (path: string) => void;
}

const FILE_TYPES = [
  { value: 'all', label: 'All Types' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
];

export function SharedDocumentsPage({ onNavigate }: SharedDocumentsPageProps) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [search, setSearch] = useState('');
  const [fileType, setFileType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSharedDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (fileType !== 'all') params.set('type', fileType);
      const query = params.toString() ? `?${params.toString()}` : '';
      const data = await apiRequest<{ documents: DocumentItem[] }>(
        `/api/documents/shared${query}`,
      );
      setDocuments(data.documents);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load shared documents.',
      );
    } finally {
      setLoading(false);
    }
  }, [search, fileType]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSharedDocuments();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadSharedDocuments]);

  return (
    <div className="space-y-5">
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
            placeholder="Search by title, filename, or owner..."
            className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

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

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading shared documents...</div>
        ) : documents.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-base font-semibold text-slate-800">
              No shared documents available
            </p>
            <p className="text-sm text-slate-500">
              Documents shared with your account by other TrustVault users will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Permission</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Size</th>
                  <th className="py-3 px-4">Shared</th>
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
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-800 truncate">
                        {doc.ownerName ?? 'Owner'}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {doc.ownerEmail}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono font-medium text-slate-800 whitespace-nowrap">
                      {doc.accessRole}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono uppercase text-slate-700 whitespace-nowrap">
                      {doc.fileExtension}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBytes(doc.fileSizeBytes)}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(doc.sharedAt ?? doc.createdAt)}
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
