import { Upload, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api.ts';
import type { DocumentItem } from '../types/index.ts';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (doc: DocumentItem) => void;
}

export function UploadModal({ open, onClose, onUploaded }: UploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!file) {
      setError('Please select a PDF, DOCX, JPG, or PNG file.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (title.trim()) formData.append('title', title.trim());
      if (description.trim()) formData.append('description', description.trim());

      const response = await fetch('/api/documents', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TrustVault',
        },
        body: formData,
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new ApiError(payload?.error ?? 'Upload failed.', response.status);
      }

      setFile(null);
      setTitle('');
      setDescription('');
      onUploaded(payload.document);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to upload document.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 bg-[#091428] text-white flex items-center justify-between">
          <h2 id="upload-modal-title" className="text-base font-semibold">
            Upload Private Document
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="vault-file-input"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Select File (PDF, DOCX, JPG, PNG · Max 10 MB)
            </label>
            <input
              id="vault-file-input"
              type="file"
              accept=".pdf,.docx,.jpg,.jpeg,.png"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-700 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100 cursor-pointer"
            />
          </div>

          <div>
            <label
              htmlFor="vault-doc-title"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Document Title (optional)
            </label>
            <input
              id="vault-doc-title"
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Defaults to sanitized filename"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="vault-doc-desc"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              Notes / Classification Summary (optional)
            </label>
            <textarea
              id="vault-doc-desc"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the contents or handling instructions..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {submitting ? 'Validating & Storing...' : 'Upload to Vault'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
