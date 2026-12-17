import React, { useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { Language, SyncMutation, TeamMember, UserRole } from '../types/textile';
import { t } from '../i18n/translations';

interface TeamRolesViewProps {
  team: TeamMember[];
  activeRole: UserRole;
  isAdminAuthenticated: boolean;
  onChangeActiveRole: (role: UserRole) => void;
  onAddTeamMember: (member: Omit<TeamMember, 'uid'>) => void;
  onUpdateMemberRole: (uid: string, role: UserRole) => void;
  authUser: { uid: string; displayName: string | null; email: string | null } | null;
  onOpenAdminLogin: () => void;
  onSignOut: () => void;
  isOffline: boolean;
  onToggleOfflineSimulation: () => void;
  syncQueue: SyncMutation[];
  onFlushSyncQueue: () => void;
  onClearSyncQueue?: () => void;
  isSyncing: boolean;
  totalStoredRecords: number;
  isClearingStore: boolean;
  onClearAllStoreData: () => Promise<void> | void;
  lang: Language;
}

export const TeamRolesView: React.FC<TeamRolesViewProps> = ({
  team,
  activeRole,
  isAdminAuthenticated,
  onChangeActiveRole,
  onAddTeamMember,
  onUpdateMemberRole,
  authUser,
  onOpenAdminLogin,
  onSignOut,
  isOffline,
  onToggleOfflineSimulation,
  syncQueue,
  onFlushSyncQueue,
  onClearSyncQueue,
  isSyncing,
  totalStoredRecords,
  isClearingStore,
  onClearAllStoreData,
  lang,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [confirmClearStore, setConfirmClearStore] = useState(false);

  const isEffectiveAdmin = isAdminAuthenticated && activeRole === 'admin';

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEffectiveAdmin) return;
    if (!name.trim() || !email.trim()) return;
    onAddTeamMember({
      displayName: name.trim(),
      email: email.trim(),
      role,
      active: true,
    });
    setName('');
    setEmail('');
  };

  const handleConfirmClear = async () => {
    if (!isEffectiveAdmin) return;
    await onClearAllStoreData();
    setConfirmClearStore(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t(lang, 'teamTitle')}</h1>
        <p className="text-xs text-slate-600 mt-1">{t(lang, 'teamSubtitle')}</p>
      </div>

      {/* Admin Login + Offline Sync Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className={`w-4 h-4 ${isAdminAuthenticated ? 'text-emerald-600' : 'text-blue-600'}`} />
                <span>
                  {lang === 'hi' ? 'एडमिन लॉगिन और एक्सेस मोड' : 'Admin Login & Access Mode'}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isAdminAuthenticated && authUser
                  ? lang === 'hi'
                    ? `एडमिन के रूप में लॉगिन: ${authUser.displayName || authUser.email}`
                    : `Signed in as Admin: ${authUser.displayName || authUser.email}`
                  : lang === 'hi'
                  ? 'यह एप्लिकेशन सामान्य उपयोग के लिए बिना लॉगिन के खुला है। लॉगिन केवल एडमिन के लिए है।'
                  : 'Application opens without login for standard mill operations. Login is required for Admin only.'}
              </p>
            </div>
            {isAdminAuthenticated && authUser ? (
              <button
                type="button"
                data-testid="team-admin-logout-btn"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'एडमिन लॉगआउट' : 'Admin Logout'}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="team-admin-login-btn"
                onClick={onOpenAdminLogin}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'एडमिन लॉगिन' : 'Admin Login'}</span>
              </button>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100">
            <label htmlFor="active-role-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t(lang, 'activeRole')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['operator', 'approver', 'accountant', 'admin'] as UserRole[]).map((r) => {
                const isLockedAdmin = r === 'admin' && !isAdminAuthenticated;
                return (
                  <button
                    key={r}
                    type="button"
                    data-testid={`role-switch-${r}`}
                    onClick={() => onChangeActiveRole(r)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border transition-colors ${
                      activeRole === r
                        ? 'bg-[#0F172A] text-white border-[#0F172A]'
                        : isLockedAdmin
                        ? 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {isLockedAdmin && <Lock className="w-3 h-3 shrink-0" />}
                    <span>
                      {r === 'admin'
                        ? t(lang, 'roleAdmin')
                        : r === 'approver'
                        ? t(lang, 'roleApprover')
                        : r === 'operator'
                        ? t(lang, 'roleOperator')
                        : t(lang, 'roleAccountant')}
                    </span>
                  </button>
                );
              })}
            </div>
            {!isAdminAuthenticated && (
              <p className="text-[11px] text-slate-500 mt-2">
                {lang === 'hi'
                  ? 'एडमिन मोड के लिए ऊपर "एडमिन लॉगिन" बटन से साइन इन करें।'
                  : 'Admin role is locked until you sign in with an authorized Admin account.'}
              </p>
            )}
          </div>
        </div>

        {/* Offline Mode & Cloud Sync Queue */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                {isOffline ? (
                  <CloudOff className="w-4 h-4 text-amber-600" />
                ) : (
                  <Cloud className="w-4 h-4 text-emerald-600" />
                )}
                <span>{isOffline ? t(lang, 'offlineMode') : t(lang, 'onlineCloud')}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isOffline
                  ? 'All new entries and approvals are saved locally and queued for automatic cloud upload.'
                  : 'Connectivity active. Queued mutations automatically synchronize to Cloud Firestore.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleOfflineSimulation}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                {isOffline ? t(lang, 'goOnline') : t(lang, 'goOffline')}
              </button>
              <button
                type="button"
                disabled={isOffline || syncQueue.length === 0 || isSyncing}
                onClick={onFlushSyncQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] rounded-md hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{t(lang, 'syncNow')} ({syncQueue.length})</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-xs font-semibold text-slate-600">
                Offline Sync Queue ({syncQueue.length} {t(lang, 'queuedItems')})
              </div>
              {syncQueue.length > 0 && onClearSyncQueue && (
                <button
                  type="button"
                  data-testid="clear-sync-queue-btn"
                  onClick={onClearSyncQueue}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline"
                >
                  {lang === 'hi' ? 'कतार साफ़ करें' : 'Clear Queue'}
                </button>
              )}
            </div>
            {syncQueue.length === 0 ? (
              <p className="text-xs text-slate-500">All local changes are up to date with cloud records.</p>
            ) : (
              <ul className="space-y-1.5 max-h-28 overflow-y-auto text-xs font-mono text-slate-700">
                {syncQueue.map((item) => (
                  <li key={item.id} className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                    <span className="truncate">{item.label}</span>
                    <span className="text-[11px] text-amber-700 shrink-0 ml-2">QUEUED</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Admin Store Data Management */}
      {isEffectiveAdmin && (
        <div
          data-testid="clear-store-data-card"
          className="bg-white border border-rose-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900">
                {lang === 'hi' ? 'स्टोर डेटा प्रबंधन (सभी डेटा साफ़ करें)' : 'Store Data Management'}
              </h2>
              <span
                data-testid="stored-records-count"
                className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200"
              >
                {totalStoredRecords} {lang === 'hi' ? 'रिकॉर्ड' : totalStoredRecords === 1 ? 'record' : 'records'}
              </span>
            </div>
            <p className="text-xs text-slate-600 max-w-2xl">
              {lang === 'hi'
                ? 'सभी पार्टियाँ, इनवर्ड/आउटवर्ड एंट्री, बिल, खर्च, मशीनें, स्टाफ/वेतन, बिजली लोड/बिल और फ़ैक्टरी लेआउट डेटा हटाएँ। मिल यूनिट्स और टीम भूमिकाएँ सुरक्षित रहेंगी।'
                : 'Removes all parties, inward/outward entries, bills, expenditures, machines, staff & payroll, electric load/bills, and factory layouts. Mill units, team roles, and default billing company are preserved.'}
              {authUser && !isOffline
                ? lang === 'hi'
                  ? ' Google Cloud Firestore में सहेजे गए रिकॉर्ड भी हटा दिए जाएँगे।'
                  : ' Cloud Firestore records will also be cleared while signed in.'
                : lang === 'hi'
                ? ' क्लाउड डेटा साफ़ करने के लिए Google से साइन इन करें।'
                : ' Sign in with Google to also wipe any cloud-synced records.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!confirmClearStore ? (
              <button
                type="button"
                data-testid="clear-store-data-btn"
                disabled={isClearingStore}
                onClick={() => setConfirmClearStore(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-300 rounded-md hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'सभी स्टोर डेटा साफ़ करें' : 'Clear All Store Data'}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="cancel-clear-store-data-btn"
                  disabled={isClearingStore}
                  onClick={() => setConfirmClearStore(false)}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  data-testid="confirm-clear-store-data-btn"
                  disabled={isClearingStore}
                  onClick={handleConfirmClear}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {isClearingStore
                      ? lang === 'hi'
                        ? 'साफ़ हो रहा है...'
                        : 'Clearing...'
                      : lang === 'hi'
                      ? 'हाँ, सभी डेटा हटाएँ'
                      : 'Confirm Clear All'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Staff Directory & Role Management */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">Mill Staff & Approval Authority</h2>
        </div>

        {isEffectiveAdmin && (
          <form onSubmit={handleAdd} className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t(lang, 'memberName')}
              className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t(lang, 'memberEmail')}
              className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            />
            <select
              aria-label={t(lang, 'memberRole')}
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="operator">{t(lang, 'roleOperator')}</option>
              <option value="approver">{t(lang, 'roleApprover')}</option>
              <option value="accountant">{t(lang, 'roleAccountant')}</option>
              <option value="admin">{t(lang, 'roleAdmin')}</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{t(lang, 'addMember')}</span>
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 text-left font-semibold">{t(lang, 'memberName')}</th>
                <th className="py-2.5 px-3 text-left font-semibold">{t(lang, 'memberEmail')}</th>
                <th className="py-2.5 px-3 text-left font-semibold">{t(lang, 'memberRole')}</th>
                <th className="py-2.5 px-4 text-left font-semibold">Permissions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {team.map((member) => (
                <tr key={member.uid}>
                  <td className="py-3 px-4 font-semibold text-slate-900">{member.displayName}</td>
                  <td className="py-3 px-3 font-mono text-slate-600">{member.email}</td>
                  <td className="py-3 px-3">
                    {isEffectiveAdmin ? (
                      <select
                        aria-label={`Role for ${member.displayName}`}
                        value={member.role}
                        onChange={(e) => onUpdateMemberRole(member.uid, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                      >
                        <option value="admin">{t(lang, 'roleAdmin')}</option>
                        <option value="approver">{t(lang, 'roleApprover')}</option>
                        <option value="operator">{t(lang, 'roleOperator')}</option>
                        <option value="accountant">{t(lang, 'roleAccountant')}</option>
                      </select>
                    ) : (
                      <span className="font-semibold text-slate-800 uppercase">{member.role}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {member.role === 'admin'
                      ? 'Full system access, entry approval, billing & role management'
                      : member.role === 'approver'
                      ? 'Designated single-approver authority for inward/outward stock reflection'
                      : member.role === 'accountant'
                      ? 'Reconciliation sheets, GST monthly billing, PDF/Excel exports'
                      : 'Inward/outward yarn entry & barcode scanning (requires approval)'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
