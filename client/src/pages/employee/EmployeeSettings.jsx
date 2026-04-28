import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Card, Toast } from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const m = err?.response?.data?.error;
  if (typeof m === 'string') return m;
  return fallback;
};

const DEFAULT_PREFS = {
  announcements: true,
  trainingReminders: true,
  hrUpdates: true,
};

export default function EmployeeSettings() {
  const { user } = useAuthStore();
  const [preferences, setPreferences] = useState(DEFAULT_PREFS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'success' });

  useEffect(() => {
    const loadSettings = async () => {
      if (!user?.id) {
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError('');
        const res = await api.get(`/employees/${user.id}`);
        const data = res.data?.data || {};
        const prefs = data.notificationPreferences || DEFAULT_PREFS;

        setPreferences({
          announcements: prefs.announcements !== false,
          trainingReminders: prefs.trainingReminders !== false,
          hrUpdates: prefs.hrUpdates !== false,
        });
      } catch (err) {
        setError(extractErrorMessage(err, 'Failed to load settings'));
      } finally {
        setIsLoading(false);
      }
    };

    loadSettings();
  }, [user?.id]);

  const togglePreference = (key) => {
    setPreferences((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const saveSettings = async () => {
    if (!user?.id) return;

    try {
      setIsSaving(true);
      setError('');
      await api.patch(`/employees/${user.id}`, {
        notificationPreferences: preferences,
      });

      setToast({
        message: 'Settings saved successfully',
        type: 'success',
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to save settings'));
      setToast({
        message: extractErrorMessage(err, 'Failed to save settings'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <div>
        <h1 className="text-[20px] font-semibold text-brand-primary">Settings</h1>
        <p className="text-[13px] text-gray-500 mt-1">
          Manage your personal notification preferences.
        </p>
      </div>

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-[13px] text-red-700">
          {error}
        </div>
      ) : (
        <div />
      )}

      {isLoading ? (
        <Card className="border border-gray-200">
          <p className="text-[13px] text-gray-500">Loading your settings...</p>
        </Card>
      ) : (
        <Card className="border border-gray-200">
          <h2 className="text-[16px] font-semibold text-brand-primary mb-4">Notification Preferences</h2>

          <div className="space-y-4">
            <label className="flex items-start justify-between gap-4 p-3 border border-gray-100 rounded-lg">
              <div>
                <p className="text-[14px] font-medium text-gray-900">Announcements</p>
                <p className="text-[12px] text-gray-500">Receive notifications when new announcements are published.</p>
              </div>
              <input
                type="checkbox"
                checked={preferences.announcements}
                onChange={() => togglePreference('announcements')}
                className="mt-1 h-4 w-4"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-3 border border-gray-100 rounded-lg">
              <div>
                <p className="text-[14px] font-medium text-gray-900">Training Reminders</p>
                <p className="text-[12px] text-gray-500">Receive reminders for upcoming or expiring training requirements.</p>
              </div>
              <input
                type="checkbox"
                checked={preferences.trainingReminders}
                onChange={() => togglePreference('trainingReminders')}
                className="mt-1 h-4 w-4"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-3 border border-gray-100 rounded-lg">
              <div>
                <p className="text-[14px] font-medium text-gray-900">HR Updates</p>
                <p className="text-[12px] text-gray-500">Receive updates for HR responses and important policy notices.</p>
              </div>
              <input
                type="checkbox"
                checked={preferences.hrUpdates}
                onChange={() => togglePreference('hrUpdates')}
                className="mt-1 h-4 w-4"
              />
            </label>
          </div>

          <div className="mt-5">
            <button
              onClick={saveSettings}
              className="bg-brand-accent text-white text-[13px] font-medium px-4 py-2 rounded-md hover:bg-brand-primary disabled:opacity-60"
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </Card>
      )}

      {toast.message ? (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'success' })} />
      ) : (
        <div />
      )}
    </div>
  );
}
