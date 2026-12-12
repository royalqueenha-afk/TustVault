import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, formatBytes, formatDateTime } from '../lib/api.ts';
import type { AuthUser, ProfileSummary } from '../types/index.ts';

export function ProfilePage() {
  const { setUser } = useAuth();
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [fullName, setFullName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ProfileSummary>('/api/profile');
      setProfile(data);
      setFullName(data.user.fullName);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to load profile.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMessage(null);
    setSavingProfile(true);
    try {
      const data = await apiRequest<{ user: AuthUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
      setUser(data.user);
      setProfile((prev) => (prev ? { ...prev, user: data.user } : prev));
      setProfileMessage('Profile name updated successfully.');
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to update profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await apiRequest('/api/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage(
        'Password updated. Other active sessions have been signed out.',
      );
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Unable to update password.',
      );
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading && !profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Loading account profile...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#091428]">
            Account Identity
          </h2>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900 truncate">
                {profile?.user.email}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">System Role</dt>
              <dd className="font-mono font-semibold text-[#091428]">
                {profile?.user.role}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Owned Documents</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {profile?.metrics.totalDocuments ?? 0}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Storage Used</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {formatBytes(profile?.metrics.storageUsedBytes ?? 0)} /{' '}
                {formatBytes(profile?.metrics.storageQuotaBytes ?? 104857600)}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Active Sessions</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {profile?.metrics.activeSessions ?? 1}
              </dd>
            </div>
            <div className="pt-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Member Since</dt>
              <dd className="font-mono tabular-nums text-xs text-slate-700">
                {profile ? formatDateTime(profile.user.createdAt) : ''}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="lg:col-span-7 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#091428]">
            Update Display Name
          </h2>
          {profileError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {profileError}
            </div>
          )}
          {profileMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {profileMessage}
            </div>
          )}
          <form onSubmit={handleProfileSave} className="space-y-4">
            <div>
              <label
                htmlFor="profile-name"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] disabled:opacity-60 text-white text-xs font-semibold"
            >
              {savingProfile ? 'Saving...' : 'Save Name'}
            </button>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#091428]">
            Change Account Password
          </h2>
          {passwordError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {passwordError}
            </div>
          )}
          {passwordMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {passwordMessage}
            </div>
          )}
          <form onSubmit={handlePasswordChange} className="space-y-4">
            <div>
              <label
                htmlFor="current-pw"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Current Password
              </label>
              <input
                id="current-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-pw"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  New Password
                </label>
                <input
                  id="new-pw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-pw"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="confirm-pw"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 rounded-lg bg-[#091428] hover:bg-[#132544] disabled:opacity-60 text-white text-xs font-semibold"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
