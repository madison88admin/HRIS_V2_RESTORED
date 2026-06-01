import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { Button, Toast, PageHeader, LoadingSpinner } from '../../components/ui';
import { Eye, EyeOff } from 'lucide-react';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  if (typeof message?.message === 'string') return message.message;
  return fallback;
};

export default function AdminSettings() {
  const [formData, setFormData] = useState({
    siteName: '',
    contactEmail: '',
    officeAddress: '',
    officeHours: '',
    allowRegistration: true,
    maxUploadSizeMB: 50,
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [isPasswordLoading, setIsPasswordLoading] = useState(false);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  /**
   * Fetch settings on component mount
   */
  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      setIsLoading(true);
      const response = await api.get('/settings');
      const settings = response.data?.data || response.data || {};
      setFormData({
        siteName: settings.siteName || '',
        contactEmail: settings.contactEmail || '',
        officeAddress: settings.officeAddress || '',
        officeHours: settings.officeHours || '',
        allowRegistration: settings.allowRegistration !== false,
        maxUploadSizeMB: settings.maxUploadSizeMB || 50,
      });
    } catch (err) {
      const errorMsg = extractErrorMessage(err, 'Failed to load settings');
      setToast({ message: errorMsg, type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle form field changes
   */
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData({
      ...formData,
      [name]: type === 'checkbox' ? checked : type === 'number' ? parseInt(value) || 0 : value,
    });
  };

  /**
   * Save settings via PATCH /api/settings
   */
  const handleSave = async () => {
    try {
      setIsSaving(true);
      await api.patch('/settings', formData);
      setToast({ message: 'Settings saved successfully', type: 'success' });
    } catch (err) {
      const errorMsg = extractErrorMessage(err, 'Failed to save settings');
      setToast({ message: errorMsg, type: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (
      !passwordForm.currentPassword ||
      !passwordForm.newPassword ||
      !passwordForm.confirmPassword
    ) {
      setToast({ message: 'All password fields are required', type: 'error' });
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setToast({ message: 'New passwords do not match', type: 'error' });
      return;
    }

    if (passwordForm.newPassword.length < 8) {
      setToast({ message: 'New password must be at least 8 characters', type: 'error' });
      return;
    }

    try {
      setIsPasswordLoading(true);
      await api.patch('/auth/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });

      setToast({ message: 'Password changed successfully', type: 'success' });
      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      setShowCurrentPw(false);
      setShowNewPw(false);
    } catch (err) {
      setToast({
        message: extractErrorMessage(err, 'Failed to change password'),
        type: 'error',
      });
    } finally {
      setIsPasswordLoading(false);
    }
  };

  if (isLoading) return <div className="py-12"><LoadingSpinner /></div>;

  return (
    <div className="w-full min-h-screen bg-gray-50 px-6 py-5">
      {/* Header */}
      <PageHeader title="Settings" subtitle="Manage application settings" />

      {/* Form Container */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 mt-6 w-full">
        <div className="space-y-6">
          {/* Site Name */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-700 mb-2">
              Site Name
            </label>
            <input
              type="text"
              name="siteName"
              value={formData.siteName}
              onChange={handleChange}
              placeholder="Madison 88 HRIS"
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
            />
          </div>

          {/* Contact Email */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-700 mb-2">
              Contact Email
            </label>
            <input
              type="email"
              name="contactEmail"
              value={formData.contactEmail}
              onChange={handleChange}
              placeholder="support@madison88.com"
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
            />
          </div>

          {/* Office Address */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-700 mb-2">
              Office Address
            </label>
            <textarea
              name="officeAddress"
              value={formData.officeAddress}
              onChange={handleChange}
              placeholder="Main office address"
              rows={3}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
            />
          </div>

          {/* Office Hours */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-700 mb-2">
              Office Hours
            </label>
            <input
              type="text"
              name="officeHours"
              value={formData.officeHours}
              onChange={handleChange}
              placeholder="08:00 AM - 05:00 PM"
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
            />
          </div>

          {/* Max Upload Size */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-700 mb-2">
              Max Upload Size (MB)
            </label>
            <input
              type="number"
              name="maxUploadSizeMB"
              value={formData.maxUploadSizeMB}
              onChange={handleChange}
              min="1"
              max="100"
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
            />
            <p className="text-[12px] text-gray-500 mt-1">Allowed range: 1-100 MB</p>
          </div>

          {/* Allow Registration Toggle */}
          <div className="flex items-center gap-3 pt-2">
            <input
              type="checkbox"
              id="allowRegistration"
              name="allowRegistration"
              checked={formData.allowRegistration}
              onChange={handleChange}
              className="w-4 h-4 text-brand-accent border-gray-300 rounded focus:ring-2 focus:ring-brand-accent"
            />
            <label htmlFor="allowRegistration" className="text-[13px] text-gray-700">
              Allow New User Registration
            </label>
          </div>

          {/* Save Button */}
          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
            <Button
              onClick={handleSave}
              isLoading={isSaving}
              isDisabled={isSaving}
            >
              Save Changes
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-6 w-full rounded-[28px] border border-white/70 bg-white/95 p-6 shadow-[0_30px_80px_rgba(26,58,92,0.12)] backdrop-blur sm:p-8">
        <header className="mb-8">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Change Password</h2>
          <p className="mt-1 text-sm text-slate-500">Update the password used to access the workspace.</p>
        </header>

        <div className="space-y-5">
          <div className="space-y-2">
            <label className="ml-1 block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Current Password
            </label>
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                value={passwordForm.currentPassword}
                onChange={(e) =>
                  setPasswordForm((prev) => ({
                    ...prev,
                    currentPassword: e.target.value,
                  }))
                }
                className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-4 pr-12 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
                placeholder="Enter current password"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 transition hover:text-brand-accent"
              >
                {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="ml-1 block text-xs font-semibold uppercase tracking-wider text-slate-700">
              New Password
            </label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                value={passwordForm.newPassword}
                onChange={(e) =>
                  setPasswordForm((prev) => ({
                    ...prev,
                    newPassword: e.target.value,
                  }))
                }
                className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-4 pr-12 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
                placeholder="Min 8 characters"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 transition hover:text-brand-accent"
              >
                {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="ml-1 block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Confirm New Password
            </label>
            <input
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(e) =>
                setPasswordForm((prev) => ({
                  ...prev,
                  confirmPassword: e.target.value,
                }))
              }
              className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 px-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
              placeholder="Re-enter new password"
            />
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <Button onClick={handleChangePassword} isLoading={isPasswordLoading} isDisabled={isPasswordLoading}>
              Change Password
            </Button>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}
    </div>
  );
}
