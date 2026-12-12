import {
  FileText,
  FolderLock,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Share2,
  Shield,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext.tsx';

export type NavRoute =
  | '/dashboard'
  | '/documents'
  | '/shared'
  | '/manage-access'
  | '/audit-logs'
  | '/profile';

interface AppShellProps {
  currentPath: string;
  pageTitle: string;
  breadcrumb: string;
  onNavigate: (path: string) => void;
  onQuickUpload: () => void;
  children: ReactNode;
}

export function AppShell({
  currentPath,
  pageTitle,
  breadcrumb,
  onNavigate,
  onQuickUpload,
  children,
}: AppShellProps) {
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{
    path: NavRoute;
    label: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
  }> = [
    { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/documents', label: 'My Documents', icon: FileText },
    { path: '/shared', label: 'Shared Documents', icon: Share2 },
    { path: '/manage-access', label: 'Manage Access', icon: Users },
    { path: '/audit-logs', label: 'Audit Logs', icon: ScrollText, adminOnly: true },
    { path: '/profile', label: 'Profile', icon: UserCheck },
  ];

  const visibleNavItems = navItems.filter(
    (item) => !item.adminOnly || user?.role === 'ADMIN',
  );

  const handleLogout = async () => {
    await logout();
    onNavigate('/login');
  };

  const handleNavClick = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar (Dark Navy Blue) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#091428] text-white border-r border-slate-800/80">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-white/10">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={() => handleNavClick('/dashboard')}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
          >
            TrustVault
          </button>
        </div>

        <nav aria-label="Primary Sidebar" className="flex-1 px-3 py-5 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              currentPath === item.path ||
              (item.path === '/documents' &&
                currentPath.startsWith('/documents/') &&
                currentPath !== '/documents');
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNavClick(item.path)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  isActive
                    ? 'bg-[#162848] text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-sm font-medium text-white truncate">
              {user?.fullName}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {user?.email} · {user?.role === 'ADMIN' ? 'Administrator' : 'Member'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="lg:hidden bg-[#091428] text-white border-b border-white/10 px-4 h-14 flex items-center justify-between sticky top-0 z-30">
        <button
          type="button"
          onClick={() => handleNavClick('/dashboard')}
          className="flex items-center gap-2.5 font-bold text-base text-white whitespace-nowrap shrink-0"
        >
          <FolderLock className="w-5 h-5 text-blue-400" aria-hidden="true" />
          TrustVault
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onQuickUpload}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            Upload
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="p-2 rounded-lg text-slate-200 hover:bg-white/10"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#091428] text-white border-b border-white/10 px-4 py-3 space-y-1 z-20">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPath === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNavClick(item.path)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#162848] text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div className="pt-2 mt-2 border-t border-white/10 flex items-center justify-between px-2">
            <span className="text-xs text-slate-300 truncate">{user?.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="text-xs font-medium text-slate-200 hover:text-white underline whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="hidden lg:flex h-16 bg-white border-b border-slate-200 px-8 items-center justify-between gap-8 sticky top-0 z-20">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 truncate">{breadcrumb}</p>
            <h1 className="text-lg font-semibold text-slate-900 truncate">
              {pageTitle}
            </h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onQuickUpload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Upload Document
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
