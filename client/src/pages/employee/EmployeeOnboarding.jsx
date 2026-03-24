import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Card, Toast } from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const m = err?.response?.data?.error;
  if (typeof m === 'string') return m;
  return fallback;
};

const STATUS_ORDER = ['pending', 'in-progress', 'completed'];

const STATUS_LABELS = {
  pending: 'Pending',
  'in-progress': 'In Progress',
  completed: 'Completed',
};

export default function EmployeeOnboarding() {
  const { user } = useAuthStore();
  const [status, setStatus] = useState('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'success' });

  useEffect(() => {
    const loadOnboarding = async () => {
      if (!user?.id) {
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError('');
        const res = await api.get(`/employees/${user.id}`);
        const profile = res.data?.data || {};
        setStatus(profile.onboardingStatus || 'pending');
      } catch (err) {
        setError(extractErrorMessage(err, 'Failed to load onboarding status'));
      } finally {
        setIsLoading(false);
      }
    };

    loadOnboarding();
  }, [user?.id]);

  const updateStatus = async (newStatus) => {
    if (!user?.id || newStatus === status) return;

    try {
      setIsSaving(true);
      setError('');
      await api.patch(`/employees/${user.id}`, {
        onboardingStatus: newStatus,
      });
      setStatus(newStatus);
      setToast({
        message: `Onboarding marked as ${STATUS_LABELS[newStatus]}.`,
        type: 'success',
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update onboarding status'));
      setToast({
        message: extractErrorMessage(err, 'Failed to update onboarding status'),
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold text-[#1a3a5c]">Onboarding</h1>
        <p className="text-[13px] text-gray-500 mt-1">
          Track your onboarding progress after hire.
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
          <p className="text-[13px] text-gray-500">Loading onboarding status...</p>
        </Card>
      ) : (
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-[#1a3a5c]">Current Status</h2>
              <p className="text-[13px] text-gray-500 mt-1">{STATUS_LABELS[status] || 'Pending'}</p>
            </div>
            <span className="text-[12px] font-medium px-3 py-1 rounded-full bg-[#e8f1fb] text-[#185FA5]">
              {STATUS_LABELS[status] || 'Pending'}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
            {STATUS_ORDER.map((item) => {
              const isCurrent = item === status;
              const currentIndex = STATUS_ORDER.indexOf(status);
              const itemIndex = STATUS_ORDER.indexOf(item);
              const isCompleted = itemIndex < currentIndex;

              return (
                <div
                  key={item}
                  className={`border rounded-lg p-3 ${isCurrent ? 'border-[#185FA5] bg-[#f4f9ff]' : 'border-gray-200 bg-white'}`}
                >
                  <p className="text-[12px] text-gray-500">Step {itemIndex + 1}</p>
                  <p className="text-[14px] font-medium text-gray-900 mt-1">{STATUS_LABELS[item]}</p>
                  <p className="text-[12px] mt-2 text-gray-500">
                    {isCurrent ? 'Current step' : isCompleted ? 'Completed' : 'Upcoming'}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <button
              onClick={() => updateStatus('pending')}
              disabled={isSaving || status === 'pending'}
              className="border border-gray-300 text-gray-700 text-[13px] px-3 py-2 rounded-md hover:bg-gray-50 disabled:opacity-50"
            >
              Set Pending
            </button>
            <button
              onClick={() => updateStatus('in-progress')}
              disabled={isSaving || status === 'in-progress'}
              className="border border-[#185FA5] text-[#185FA5] text-[13px] px-3 py-2 rounded-md hover:bg-[#f4f9ff] disabled:opacity-50"
            >
              Mark In Progress
            </button>
            <button
              onClick={() => updateStatus('completed')}
              disabled={isSaving || status === 'completed'}
              className="bg-[#185FA5] text-white text-[13px] px-3 py-2 rounded-md hover:bg-[#154e87] disabled:opacity-50"
            >
              Mark Completed
            </button>
          </div>
        </Card>
      )}

      <Card className="border border-gray-200">
        <h3 className="text-[15px] font-semibold text-[#1a3a5c]">Need Help?</h3>
        <p className="text-[13px] text-gray-600 mt-2">
          If you are blocked on any onboarding requirement, contact HR so they can assist your next steps.
        </p>
        <a
          href="/employee/contact-hr"
          className="inline-block mt-3 text-[13px] text-[#185FA5] hover:underline"
        >
          Contact HR
        </a>
      </Card>

      {toast.message ? (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: '', type: 'success' })} />
      ) : (
        <div />
      )}
    </div>
  );
}
