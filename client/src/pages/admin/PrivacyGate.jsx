import React, { useEffect, useState } from 'react';
import PolicyRenderer from '../../components/ui/PolicyRenderer.jsx';

import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui';

export default function PrivacyGate({ children }) {
  const { user } = useAuthStore();
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPolicy, setCurrentPolicy] = useState(null);
  const [agreedPolicy, setAgreedPolicy] = useState(false);
  const [agreedRights, setAgreedRights] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Check if user has already agreed to current policy
  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return;
    }

    const checkConsent = async () => {
      try {
        const response = await api.get('/privacy/consent/me');
        if (response.data?.data?.hasAgreed) {
          setHasAgreed(true);
          setIsLoading(false);
          return;
        }

        // If not agreed, fetch current policy
        const policyResponse = await api.get('/privacy/policy');
        setCurrentPolicy(policyResponse.data?.data);
        setIsLoading(false);
      } catch (error) {
        console.error('Privacy check error:', error);
        // If consent check fails, default to showing policy modal instead of blocking
        // This prevents auth errors from logging out the user
        setHasAgreed(false);
        setIsLoading(false);
      }
    };

    checkConsent();
  }, [user]);

  const handleAgree = async () => {
    if (!agreedPolicy || !agreedRights || !currentPolicy) {
      return;
    }

    setIsSubmitting(true);
    try {
      await api.post('/privacy/consent', {
        policyId: currentPolicy._id,
        policyVersion: currentPolicy.version,
        consentType: 'login',
      });

      setHasAgreed(true);
      setAgreedPolicy(false);
      setAgreedRights(false);
    } catch (error) {
      console.error('Consent submission error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // User has agreed or no policy exists
  if (hasAgreed || !user) {
    return <>{children}</>;
  }

  // Still loading
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <LoadingSpinner />
      </div>
    );
  }

  // Policy not agreed - show modal
  if (!hasAgreed && currentPolicy) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
          {/* Header */}
          <div className="border-b border-gray-200 px-6 py-4 bg-brand-primary">
            <h2 className="text-xl font-semibold text-white">Privacy Policy Agreement</h2>
          </div>

          {/* Policy Content */}
          <div className="flex-1 overflow-y-auto px-6 py-4 bg-gray-50 max-h-[40vh]">
            <PolicyRenderer content={currentPolicy.content} />
          </div>

          {/* Checkboxes */}
          <div className="px-6 py-4 bg-white border-t border-gray-200 space-y-4">
            <label className="flex items-start gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={agreedPolicy}
                onChange={(e) => setAgreedPolicy(e.target.checked)}
                className="w-5 h-5 mt-1 rounded border-gray-300 text-brand-accent focus:ring-brand-accent shrink-0"
              />
              <span className="text-xs text-gray-700 group-hover:text-gray-900">
                I have read and fully understood Madison 88's Data Privacy Policy. I
                voluntarily consent to the collection, processing, use, and retention of my
                personal and sensitive information by Madison 88 for the legitimate business,
                recruitment, and employment purposes outlined in this policy.
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={agreedRights}
                onChange={(e) => setAgreedRights(e.target.checked)}
                className="w-5 h-5 mt-1 rounded border-gray-300 text-brand-accent focus:ring-brand-accent shrink-0"
              />
              <span className="text-xs text-gray-700 group-hover:text-gray-900">
                I acknowledge that I have been comprehensively informed of my rights under
                applicable data protection laws, including the Data Privacy Act of 2012
                (Philippines), the Colorado Privacy Act and relevant U.S. federal laws, and
                Indonesia's Personal Data Protection Law No. 27 of 2022. I understand precisely
                how my data will be used, stored, and shared by Madison 88 in accordance with
                these laws.
              </span>
            </label>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 bg-white border-t border-gray-200 flex justify-end gap-3">
            <button
              onClick={handleAgree}
              disabled={!agreedPolicy || !agreedRights || isSubmitting}
              className={`px-6 py-2 rounded-md font-medium transition-colors ${
                agreedPolicy && agreedRights && !isSubmitting
                  ? 'bg-brand-accent text-white hover:bg-brand-accent/90 cursor-pointer'
                  : 'bg-gray-200 text-gray-500 cursor-not-allowed'
              }`}
            >
              {isSubmitting ? 'Processing...' : 'Agree & Continue'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
