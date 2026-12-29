import React, { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import { UserCircle, Shield, ShieldAlert, Copy, UserPlus, Mail, CheckCircle2, Trash2, AlertTriangle, X } from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { adminRequest } from '../../lib/customerApi';

export default function AdminUsers() {
  const { user } = useAdminAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [resendingUid, setResendingUid] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);
  const [setupLink, setSetupLink] = useState('');
  const [invitedEmailNotice, setInvitedEmailNotice] = useState('');
  const [deliveryMeta, setDeliveryMeta] = useState<{
    deliveryMethod?: string;
    provider?: string;
    fallbackReason?: string | null;
  } | null>(null);

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const result = await adminRequest<{ users: any[] }>('/api/admin/users');
      setUsers(result.users || []);
    } catch (error) {
      console.error('Error fetching users:', error);
      toast.error('Failed to load users');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (user?.role !== 'Super Admin') return;
    setIsInviting(true);
    setSetupLink('');
    setInvitedEmailNotice('');
    setDeliveryMeta(null);
    try {
      const result = await adminRequest<{
        setupLink?: string | null;
        emailSent?: boolean;
        email: string;
        deliveryMethod?: string;
        provider?: string;
        fallbackReason?: string | null;
      }>('/api/admin/users/invite', 'POST', {
        name: inviteName.trim(),
        email: inviteEmail.trim(),
      });
      setDeliveryMeta({
        deliveryMethod: result.deliveryMethod,
        provider: result.provider,
        fallbackReason: result.fallbackReason || null,
      });
      if (result.emailSent) {
        setInvitedEmailNotice(result.email);
        if (result.setupLink) {
          setSetupLink(result.setupLink);
        }
        toast.success(
          result.deliveryMethod === 'branded_email'
            ? `Invitation emailed directly to ${result.email}.`
            : `Fallback password setup email requested for ${result.email}.`
        );
      } else if (result.setupLink) {
        setSetupLink(result.setupLink);
        toast.success('Admin account created. Copy the setup link and share it securely.');
      }
      setInviteName('');
      setInviteEmail('');
      await fetchUsers();
    } catch (error) {
      console.error('Error inviting administrator:', error);
      toast.error(error instanceof Error ? error.message : 'Could not create invitation');
    } finally {
      setIsInviting(false);
    }
  };

  const handleResendInvite = async (targetUser: any) => {
    if (user?.role !== 'Super Admin') return;
    setResendingUid(targetUser.id);
    setSetupLink('');
    setInvitedEmailNotice('');
    setDeliveryMeta(null);
    try {
      const result = await adminRequest<{
        setupLink?: string | null;
        emailSent?: boolean;
        email: string;
        deliveryMethod?: string;
        provider?: string;
        fallbackReason?: string | null;
      }>(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}/resend-invite`,
        'POST'
      );
      setDeliveryMeta({
        deliveryMethod: result.deliveryMethod,
        provider: result.provider,
        fallbackReason: result.fallbackReason || null,
      });
      if (result.emailSent) {
        setInvitedEmailNotice(result.email);
        if (result.setupLink) {
          setSetupLink(result.setupLink);
        }
        toast.success(
          result.deliveryMethod === 'branded_email'
            ? `Invitation email resent directly to ${result.email}.`
            : `Fallback password setup email requested for ${result.email}.`
        );
      } else if (result.setupLink) {
        setSetupLink(result.setupLink);
        toast.success('New setup link created. Copy and share it privately.');
      }
    } catch (error) {
      console.error('Error resending invitation:', error);
      toast.error(error instanceof Error ? error.message : 'Could not resend invitation');
    } finally {
      setResendingUid(null);
    }
  };

  const copySetupLink = async () => {
    try {
      await navigator.clipboard.writeText(setupLink);
      toast.success('Setup link copied');
    } catch {
      toast.error('Could not copy the link. Select and copy it manually.');
    }
  };

  const handleRoleChange = async (userId: string, currentRole: string) => {
    if (userId === user?.id) {
      toast.error("You cannot change your own role.");
      return;
    }

    const newRole = currentRole === 'Super Admin' ? 'Admin' : 'Super Admin';

    try {
      await adminRequest(`/api/admin/users/${encodeURIComponent(userId)}/role`, 'PATCH', { role: newRole });
      toast.success(`Role updated to ${newRole}`);
      fetchUsers();
    } catch (error) {
      console.error('Error updating role:', error);
      toast.error('Failed to update role');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || user?.role !== 'Super Admin') return;
    if (deleteTarget.id === user?.id) {
      toast.error('You cannot delete your own account.');
      setDeleteTarget(null);
      return;
    }
    setDeletingUid(deleteTarget.id);
    try {
      await adminRequest(`/api/admin/users/${encodeURIComponent(deleteTarget.id)}`, 'DELETE');
      toast.success(`Deleted admin account ${deleteTarget.email || deleteTarget.name}.`);
      setDeleteTarget(null);
      await fetchUsers();
    } catch (error) {
      console.error('Error deleting administrator:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to delete administrator account');
    } finally {
      setDeletingUid(null);
    }
  };

  const superAdminCount = users.filter((item) => item.role === 'Super Admin').length;

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gold-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Admin Users</h2>
      </div>
      {user?.role === 'Super Admin' && (
        <section className="bg-white dark:bg-gray-800 shadow rounded-lg border border-gray-200 dark:border-gray-700 p-5 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2"><UserPlus className="w-5 h-5" /> Invite an administrator</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">New invitations are always assigned the Admin role and the password setup link is emailed directly to the invited person.</p>
          </div>
          <form onSubmit={handleInvite} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input value={inviteName} onChange={(event) => setInviteName(event.target.value)} required minLength={2} maxLength={120} placeholder="Full name" className="rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2 text-sm text-gray-900 dark:text-white" />
            <input type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} required maxLength={160} placeholder="Email address" className="rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2 text-sm text-gray-900 dark:text-white" />
            <button type="submit" disabled={isInviting} className="inline-flex items-center justify-center gap-2 rounded-md bg-gold-600 px-4 py-2 text-sm font-semibold text-white hover:bg-gold-700 disabled:opacity-50">
              <Mail className="w-4 h-4" /> {isInviting ? 'Sending...' : 'Send Admin Invitation'}
            </button>
          </form>
          {invitedEmailNotice && deliveryMeta?.deliveryMethod !== 'auth_email' && (
            <div className="rounded-md border border-green-300 bg-green-50 dark:bg-green-900/20 dark:border-green-700 p-4 space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-green-900 dark:text-green-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Invitation email sent to {invitedEmailNotice}
                  {deliveryMeta?.provider === 'resend' ? ' (via Resend)' : deliveryMeta?.provider === 'gmail' ? ' (via Gmail SMTP)' : ''}
                </p>
                <p className="text-xs text-green-800 dark:text-green-300">
                  The branded password setup link has been emailed directly to <strong>{invitedEmailNotice}</strong> (ask them to check Inbox or Spam). Once they set their password and sign in at /smc-dashboard, their Admin account activates automatically.
                </p>
              </div>
              {setupLink && (
                <div className="pt-2 border-t border-green-200 dark:border-green-800 space-y-1.5">
                  <p className="text-xs font-medium text-green-900 dark:text-green-200">Backup setup link (optional):</p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input readOnly value={setupLink} className="min-w-0 flex-1 rounded-md border border-green-300 bg-white px-3 py-2 text-xs text-gray-700" />
                    <button type="button" onClick={copySetupLink} className="inline-flex items-center justify-center gap-2 rounded-md border border-green-400 px-3 py-2 text-sm font-medium text-green-900 dark:text-green-200">
                      <Copy className="w-4 h-4" /> Copy link
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {invitedEmailNotice && deliveryMeta?.deliveryMethod === 'auth_email' && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 p-4 space-y-2">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Sent via Firebase fallback email to {invitedEmailNotice}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Your custom Resend/SMTP mailer did not accept this message, so Firebase&apos;s default password-reset email was triggered instead (check Spam/Junk).
              </p>
              {deliveryMeta.fallbackReason && (
                <p className="text-xs font-mono text-amber-900 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-900/40 rounded px-2.5 py-1.5 break-words">
                  Mailer details: {deliveryMeta.fallbackReason}
                </p>
              )}
            </div>
          )}
          {!invitedEmailNotice && setupLink && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 p-4 space-y-2">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">Setup link created — automatic email delivery failed.</p>
              {deliveryMeta?.fallbackReason && (
                <p className="text-xs font-mono text-amber-900 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-900/40 rounded px-2.5 py-1.5 break-words">
                  Mailer details: {deliveryMeta.fallbackReason}
                </p>
              )}
              <p className="text-xs text-amber-800 dark:text-amber-300">Share this link privately with the invited person so they can set their password.</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input readOnly value={setupLink} className="min-w-0 flex-1 rounded-md border border-amber-300 bg-white px-3 py-2 text-xs text-gray-700" />
                <button type="button" onClick={copySetupLink} className="inline-flex items-center justify-center gap-2 rounded-md border border-amber-400 px-3 py-2 text-sm font-medium text-amber-900 dark:text-amber-200">
                  <Copy className="w-4 h-4" /> Copy link
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <div className="bg-white dark:bg-gray-800 shadow rounded-lg border border-gray-200 dark:border-gray-700 overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Action</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">User</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Email</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Role</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Manage</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
            {users.map((u) => {
              const isSelf = u.id === user?.id;
              const isLastSuperAdmin = u.role === 'Super Admin' && superAdminCount <= 1;
              const canDelete = user?.role === 'Super Admin' && !isSelf && !isLastSuperAdmin;
              const deleteDisabledReason = isSelf
                ? 'You cannot delete your own account'
                : isLastSuperAdmin
                  ? 'At least one Super Admin must remain active'
                  : 'Only a Super Admin can delete accounts';

              return (
                <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                  <td className="px-4 py-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => canDelete && setDeleteTarget(u)}
                      disabled={!canDelete || deletingUid === u.id}
                      title={canDelete ? `Delete ${u.name || u.email}` : deleteDisabledReason}
                      aria-label={`Delete ${u.name || u.email}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 hover:border-red-300 dark:border-red-900/60 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{deletingUid === u.id ? 'Deleting...' : 'Delete'}</span>
                    </button>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 h-10 w-10 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center overflow-hidden">
                        {u.avatar_url || u.avatarUrl ? (
                          <img src={u.avatar_url || u.avatarUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <UserCircle className="h-6 w-6 text-gray-400" />
                        )}
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-2">
                          {u.name || u.full_name || 'Admin User'}
                          {u.invitationStatus === 'pending' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                              Pending
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-500 dark:text-gray-400">{u.email}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      u.role === 'Super Admin' 
                        ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400'
                        : 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
                    }`}>
                      {u.role === 'Super Admin' ? <ShieldAlert className="w-3 h-3 mr-1" /> : <Shield className="w-3 h-3 mr-1" />}
                      {u.role || 'Unassigned'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-4">
                    {user?.role === 'Super Admin' && u.invitationStatus === 'pending' && u.status !== 'suspended' && (
                      <button
                        type="button"
                        onClick={() => handleResendInvite(u)}
                        disabled={resendingUid === u.id}
                        className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium disabled:opacity-50"
                      >
                        {resendingUid === u.id ? 'Sending...' : 'Resend Invite'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRoleChange(u.id, u.role)}
                      disabled={isSelf || user?.role !== 'Super Admin' || !['Admin', 'Super Admin'].includes(u.role)}
                      className="text-gold-600 hover:text-gold-700 dark:text-gold-500 dark:hover:text-gold-400 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Change Role
                    </button>
                  </td>
                </tr>
              );
            })}
            {users.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-admin-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-gray-800 shadow-2xl border border-gray-200 dark:border-gray-700 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="delete-admin-title" className="text-lg font-semibold text-gray-900 dark:text-white">
                    Delete Admin Account
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    This revokes dashboard access immediately.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !deletingUid && setDeleteTarget(null)}
                aria-label="Close confirmation dialog"
                className="rounded-md p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700 p-3.5 text-sm space-y-1">
              <p className="font-semibold text-gray-900 dark:text-white">
                {deleteTarget.name || deleteTarget.full_name || 'Admin User'}
              </p>
              <p className="text-gray-600 dark:text-gray-300">{deleteTarget.email}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Role: {deleteTarget.role || 'Unassigned'}
                {deleteTarget.invitationStatus === 'pending' ? ' (Pending Invitation)' : ''}
              </p>
            </div>

            <p className="text-sm text-gray-600 dark:text-gray-300">
              Are you sure you want to permanently remove this administrator account?
            </p>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={Boolean(deletingUid)}
                className="rounded-md border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingUid)}
                className="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {deletingUid ? 'Deleting...' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
