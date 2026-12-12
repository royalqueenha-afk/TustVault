import { ArrowRight, FileCheck2, Lock, ScrollText, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-lg font-bold tracking-tight text-[#091428] whitespace-nowrap shrink-0"
          >
            TrustVault
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#controls"
              className="hover:text-[#091428] transition-colors whitespace-nowrap shrink-0"
            >
              Access Control
            </a>
            <a
              href="#storage"
              className="hover:text-[#091428] transition-colors whitespace-nowrap shrink-0"
            >
              Private Storage
            </a>
            <a
              href="#audit"
              className="hover:text-[#091428] transition-colors whitespace-nowrap shrink-0"
            >
              Audit Trail
            </a>
            {!user && (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="hover:text-[#091428] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(user ? '/dashboard' : '/register')}
              className="px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Create Account'}
            </button>
          </div>
        </div>
      </header>

      {/* Dark Navy Hero */}
      <section className="bg-[#091428] text-white">
        <div className="max-w-7xl mx-auto px-6 py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-medium tracking-wide text-blue-300">
              Enterprise Security Architecture · PostgreSQL · Session Authentication
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-balance">
              Private document sharing governed by strict backend authorization.
            </h1>
            <p className="text-base lg:text-lg text-slate-300 leading-relaxed max-w-2xl">
              TrustVault stores sensitive PDF, DOCX, JPG, and PNG files outside public web directories, validates every request against live PostgreSQL permissions, and records all activity in an immutable audit log.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate(user ? '/dashboard' : '/register')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {user ? 'Go to Security Dashboard' : 'Register Secure Account'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="px-5 py-3 rounded-lg border border-white/25 hover:bg-white/10 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In to Vault
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#0f1f3d] border border-white/10 rounded-xl p-6 space-y-5">
            <h2 className="text-sm font-semibold text-white">
              Enforced Security Guarantees
            </h2>
            <div className="divide-y divide-white/10 text-sm">
              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-white">Session-Bound Identity</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    bcrypt password hashing with HttpOnly, Secure, SameSite=None cookies
                  </p>
                </div>
                <span className="font-mono text-xs text-blue-300 shrink-0">HTTP 401</span>
              </div>
              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-white">IDOR & Role Protection</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Server-verified Owner, Editor, and Viewer checks on every endpoint
                  </p>
                </div>
                <span className="font-mono text-xs text-blue-300 shrink-0">HTTP 403</span>
              </div>
              <div className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-white">Magic-Byte File Screening</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Binary signature verification and SHA-256 integrity digests
                  </p>
                </div>
                <span className="font-mono text-xs text-blue-300 shrink-0">10 MB MAX</span>
              </div>
              <div className="pt-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-white">Append-Only Audit Trail</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Tamper-protected PostgreSQL event ledger restricted to admins
                  </p>
                </div>
                <span className="font-mono text-xs text-blue-300 shrink-0">IMMUTABLE</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div id="controls" className="border border-slate-200 rounded-xl p-6 bg-white space-y-3">
          <ShieldCheck className="w-5 h-5 text-[#091428]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Role-Based Access Control
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Assign Viewer or Editor access to registered collaborators. Revoking access invalidates permissions on the next request immediately.
          </p>
        </div>

        <div id="storage" className="border border-slate-200 rounded-xl p-6 bg-white space-y-3">
          <Lock className="w-5 h-5 text-[#091428]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Isolated Private Storage
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Files are renamed with random UUID keys inside private server storage and streamed only after authorization passes.
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl p-6 bg-white space-y-3">
          <FileCheck2 className="w-5 h-5 text-[#091428]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Upload Content Validation
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every PDF, DOCX, JPG, and PNG upload undergoes extension, MIME, size, and binary header signature inspection before storage.
          </p>
        </div>

        <div id="audit" className="border border-slate-200 rounded-xl p-6 bg-white space-y-3">
          <ScrollText className="w-5 h-5 text-[#091428]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Forensic Audit Logging
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Authentication, downloads, shares, revocations, and denied access attempts are recorded with request IDs and timestamps.
          </p>
        </div>
      </section>

      <footer className="mt-auto border-t border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>TrustVault · Secure Document Sharing System</span>
          <span>PostgreSQL · Express · React · Tailwind CSS</span>
        </div>
      </footer>
    </div>
  );
}
