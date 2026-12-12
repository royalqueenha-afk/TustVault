import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuditLogsPage } from './pages/AuditLogsPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { DocumentDetailsPage } from './pages/DocumentDetailsPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ManagePermissionsPage } from './pages/ManagePermissionsPage.tsx';
import { MyDocumentsPage } from './pages/MyDocumentsPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { SharedDocumentsPage } from './pages/SharedDocumentsPage.tsx';

function TrustVaultRouter() {
  const { user, loading } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>(() => {
    return window.location.pathname || '/';
  });
  const [uploadOpen, setUploadOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setCurrentPath(nextPath);
    window.scrollTo(0, 0);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#091428] text-white flex items-center justify-center text-sm">
        Verifying secure session...
      </div>
    );
  }

  if (currentPath === '/') {
    return <HomePage onNavigate={navigate} />;
  }

  if (currentPath === '/register') {
    if (user) {
      return (
        <AppShell
          currentPath="/dashboard"
          pageTitle="Security Dashboard"
          breadcrumb="TrustVault / Dashboard"
          onNavigate={navigate}
          onQuickUpload={() => setUploadOpen(true)}
        >
          <DashboardPage
            refreshSignal={refreshSignal}
            onNavigate={navigate}
            onQuickUpload={() => setUploadOpen(true)}
          />
          <UploadModal
            open={uploadOpen}
            onClose={() => setUploadOpen(false)}
            onUploaded={() => setRefreshSignal((c) => c + 1)}
          />
        </AppShell>
      );
    }
    return <RegisterPage onNavigate={navigate} />;
  }

  if (currentPath === '/login') {
    if (user) {
      return (
        <AppShell
          currentPath="/dashboard"
          pageTitle="Security Dashboard"
          breadcrumb="TrustVault / Dashboard"
          onNavigate={navigate}
          onQuickUpload={() => setUploadOpen(true)}
        >
          <DashboardPage
            refreshSignal={refreshSignal}
            onNavigate={navigate}
            onQuickUpload={() => setUploadOpen(true)}
          />
          <UploadModal
            open={uploadOpen}
            onClose={() => setUploadOpen(false)}
            onUploaded={() => setRefreshSignal((c) => c + 1)}
          />
        </AppShell>
      );
    }
    return <LoginPage onNavigate={navigate} />;
  }

  // Protected workspace routes require active session
  if (!user) {
    return <LoginPage onNavigate={navigate} />;
  }

  const documentMatch = currentPath.match(/^\/documents\/([0-9a-f-]+)$/i);
  let pageTitle = 'Security Dashboard';
  let breadcrumb = 'TrustVault / Dashboard';
  let content = (
    <DashboardPage
      refreshSignal={refreshSignal}
      onNavigate={navigate}
      onQuickUpload={() => setUploadOpen(true)}
    />
  );

  if (documentMatch) {
    pageTitle = 'Document Details';
    breadcrumb = 'TrustVault / Documents / Details';
    content = (
      <DocumentDetailsPage
        documentId={documentMatch[1]}
        onNavigate={navigate}
      />
    );
  } else if (currentPath === '/documents') {
    pageTitle = 'My Documents';
    breadcrumb = 'TrustVault / My Documents';
    content = (
      <MyDocumentsPage
        refreshSignal={refreshSignal}
        onNavigate={navigate}
        onQuickUpload={() => setUploadOpen(true)}
      />
    );
  } else if (currentPath === '/shared') {
    pageTitle = 'Shared Documents';
    breadcrumb = 'TrustVault / Shared Documents';
    content = <SharedDocumentsPage onNavigate={navigate} />;
  } else if (currentPath === '/manage-access') {
    pageTitle = 'Manage Permissions';
    breadcrumb = 'TrustVault / Manage Access';
    content = (
      <ManagePermissionsPage
        refreshSignal={refreshSignal}
        onNavigate={navigate}
      />
    );
  } else if (currentPath === '/audit-logs') {
    pageTitle = 'Security Audit Logs';
    breadcrumb = 'TrustVault / Administration / Audit Logs';
    content = <AuditLogsPage />;
  } else if (currentPath === '/profile') {
    pageTitle = 'User Profile';
    breadcrumb = 'TrustVault / Profile';
    content = <ProfilePage />;
  }

  return (
    <>
      <AppShell
        currentPath={currentPath}
        pageTitle={pageTitle}
        breadcrumb={breadcrumb}
        onNavigate={navigate}
        onQuickUpload={() => setUploadOpen(true)}
      >
        {content}
      </AppShell>
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setRefreshSignal((c) => c + 1)}
      />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TrustVaultRouter />
    </AuthProvider>
  );
}
