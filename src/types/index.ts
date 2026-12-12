export type UserRole = 'USER' | 'ADMIN';
export type DocumentAccessRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type SharePermission = 'VIEWER' | 'EDITOR';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentItem {
  id: string;
  ownerId: string;
  ownerName?: string;
  ownerEmail?: string;
  title: string;
  description: string;
  originalFilename: string;
  mimeType: string;
  fileExtension: 'pdf' | 'docx' | 'jpg' | 'png';
  fileSizeBytes: number;
  sha256Checksum: string;
  accessRole: DocumentAccessRole;
  sharedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CollaboratorPermission {
  id: string;
  documentId: string;
  userId: string;
  fullName: string;
  email: string;
  permission: SharePermission;
  grantedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedDocumentOverview {
  id: string;
  title: string;
  originalFilename: string;
  fileExtension: 'pdf' | 'docx' | 'jpg' | 'png';
  fileSizeBytes: number;
  createdAt: string;
  collaborators: CollaboratorPermission[];
}

export interface AuditLogItem {
  id: number;
  userId: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  actionType: string;
  documentId: string | null;
  documentTitle?: string | null;
  requestId: string;
  ipAddress?: string | null;
  eventDetails: Record<string, unknown>;
  createdAt: string;
}

export interface DashboardSummary {
  stats: {
    totalUploadedDocuments: number;
    sharedDocuments: number;
    activeCollaboratorGrants: number;
    receivedDocuments: number;
    storageUsedBytes: number;
    storageQuotaBytes: number;
  };
  recentActivities: AuditLogItem[];
}

export interface ProfileSummary {
  user: AuthUser;
  metrics: {
    totalDocuments: number;
    storageUsedBytes: number;
    storageQuotaBytes: number;
    activeSessions: number;
  };
}
