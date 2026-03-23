import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { Button, Toast, PageHeader, LoadingSpinner } from '../../components/ui';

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

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="w-full min-h-screen bg-gray-50 px-6 py-5">
      {/* Header */}
      <PageHeader title="Settings" subtitle="Manage application settings" />

      {/* Form Container */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 mt-6 max-w-2xl">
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
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5] focus:ring-1 focus:ring-[#185FA5]"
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
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5] focus:ring-1 focus:ring-[#185FA5]"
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
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5] focus:ring-1 focus:ring-[#185FA5]"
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
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5] focus:ring-1 focus:ring-[#185FA5]"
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
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5] focus:ring-1 focus:ring-[#185FA5]"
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
              className="w-4 h-4 text-[#185FA5] border-gray-300 rounded focus:ring-2 focus:ring-[#185FA5]"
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
