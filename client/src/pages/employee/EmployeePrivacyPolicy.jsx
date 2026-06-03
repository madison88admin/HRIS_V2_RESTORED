import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import {
  Button,
  Card,
  LoadingSpinner,
  PageHeader,
  PageSkeleton,
  Toast,
} from '../../components/ui';

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
};

const renderPolicyContent = (content) => {
  if (!content) return <p className="text-gray-500 italic">No policy content is available.</p>;

  const lines = content.split('\n');
  const elements = [];
  let paragraph = [];

  const flushParagraph = (key) => {
    if (paragraph.length > 0) {
      elements.push(
        <p key={`p-${key}`} className="mb-4 leading-relaxed text-gray-700">
          {paragraph.join(' ')}
        </p>
      );
      paragraph = [];
    }
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph(index);
      return;
    }

    if (trimmed === trimmed.toUpperCase() && trimmed.length > 3 && !trimmed.includes(' ')) {
      flushParagraph(index);
      elements.push(
        <h3 key={`h-${index}`} className="text-lg font-semibold text-gray-900 mt-6 mb-3 uppercase">
          {trimmed}
        </h3>
      );
      return;
    }

    if (trimmed.endsWith(':') && trimmed.length < 50) {
      flushParagraph(index);
      elements.push(
        <h4 key={`h4-${index}`} className="text-base font-semibold text-gray-900 mt-4 mb-2">
          {trimmed}
        </h4>
      );
      return;
    }

    paragraph.push(trimmed);
  });

  flushParagraph(lines.length);
  return elements;
};

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

export default function EmployeePrivacyPolicy() {
  const [currentPolicy, setCurrentPolicy] = useState(null);
  const [myConsents, setMyConsents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');

  const fetchPolicy = useCallback(async () => {
    try {
      const res = await api.get('/privacy/policy');
      setCurrentPolicy(res.data?.data || null);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to load privacy policy'));
    }
  }, []);

  const fetchMyConsents = useCallback(async () => {
    try {
      const res = await api.get('/privacy/consent/me/history');
      setMyConsents(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to load consent history'));
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        setIsLoading(true);
        await Promise.all([fetchPolicy(), fetchMyConsents()]);
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [fetchPolicy, fetchMyConsents]);

  if (isLoading) {
    return <PageSkeleton variant="privacy" />;
  }

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Privacy Policy" />

      {toastMessage && (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      )}

      {/* Current Policy Section */}
      <Card>
        <div className="p-6 border-b border-gray-200">
          <div className="space-y-3">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">Current Policy</h3>
              <p className="text-sm text-gray-600 mt-1">
                Review the active privacy policy and your consent status.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-gray-500">Version</p>
                <p className="text-sm font-medium text-gray-900">{currentPolicy?.version || '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-gray-500">Effective Date</p>
                <p className="text-sm font-medium text-gray-900">{formatDate(currentPolicy?.effectiveDate)}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-gray-500">Last updated</p>
                <p className="text-sm font-medium text-gray-900">{formatDateTime(currentPolicy?.updatedAt)}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 bg-gray-50">
          <div className="prose prose-gray max-w-none">
            {renderPolicyContent(currentPolicy?.content)}
          </div>
        </div>
      </Card>

      {/* Consent History Section */}
      <Card>
        <div className="p-6 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">Your Consent History</h3>
        </div>

        <div className="p-6">
          {myConsents.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500">No consent recorded yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {myConsents.map((consent, idx) => (
                <div
                  key={idx}
                  className="p-4 border border-gray-200 rounded-md bg-white hover:bg-gray-50"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-gray-900">
                        Policy Version {consent.policyVersion}
                      </p>
                      <p className="text-xs text-gray-600 mt-1">
                        Agreed: {formatDateTime(consent.agreedAt)}
                      </p>
                      <p className="text-xs text-gray-600">
                        Type:{' '}
                        <span className="inline-block px-2 py-0.5 bg-blue-100 text-blue-800 rounded text-xs font-medium ml-1">
                          {consent.consentType}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
