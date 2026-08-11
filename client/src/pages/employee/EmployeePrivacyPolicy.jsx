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
        <p key={`p-${key}`} className="mb-3 leading-relaxed text-gray-500 text-[13px]">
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
        <h3 key={`h-${index}`} className="text-[11px] font-medium text-gray-400 mt-5 mb-1.5 uppercase tracking-wider">
          {trimmed}
        </h3>
      );
      return;
    }

    if (trimmed.endsWith(':') && trimmed.length < 50) {
      flushParagraph(index);
      elements.push(
        <h4 key={`h4-${index}`} className="text-[13px] font-medium text-gray-700 mt-3 mb-1">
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
    <div className="space-y-4 sm:space-y-6 p-4 sm:p-6">
      <PageHeader title="Privacy Policy" subtitle="Review the active policy and your consent history." />

      {toastMessage && (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      )}

      {/* Current Policy Section */}
      <Card>
        <div className="px-5 py-3.5 border-b border-gray-100">
          <h2 className="text-[15px] font-semibold text-brand-primary">Current policy</h2>
          <p className="text-[12px] text-gray-400 mt-0.5">
            Active privacy policy you have consented to.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 px-4 sm:px-5 py-3 border-b border-gray-100">
          {[
            { label: 'Version', value: currentPolicy?.version || '—' },
            { label: 'Effective date', value: formatDate(currentPolicy?.effectiveDate) },
            { label: 'Last updated', value: formatDateTime(currentPolicy?.updatedAt) },
          ].map(({ label, value }) => (
            <div key={label} className="bg-gray-50 rounded-lg px-3 py-2.5">
              <p className="text-[11px] text-gray-400">{label}</p>
              <p className="text-[13px] font-medium text-gray-800 mt-0.5">{value}</p>
            </div>
          ))}
        </div>

        <div className="px-5 py-4 max-h-[450px] overflow-y-auto">
          <div className="space-y-1 text-[13px]">
            {renderPolicyContent(currentPolicy?.content)}
          </div>
        </div>
      </Card>

      {/* Consent History Section */}
      <Card>
        <div className="px-5 py-3.5 border-b border-gray-100">
          <h2 className="text-[15px] font-semibold text-brand-primary">Consent history</h2>
          <p className="text-[12px] text-gray-400 mt-0.5">
            A record of each time you agreed to a policy version.
          </p>
        </div>

        <div className="px-5 divide-y divide-gray-100">
          {myConsents.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-gray-400">
              No consent recorded yet.
            </div>
          ) : (
            myConsents.map((consent, idx) => (
              <div key={idx} className="flex items-start gap-3 py-3">
                <div className="w-8 h-8 rounded-full bg-green-50 flex items-center justify-center flex-shrink-0">
                  <span className="text-green-600 text-[12px]">✓</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-gray-800">
                    Policy version {consent.policyVersion}
                  </p>
                  <p className="text-[12px] text-gray-400 mt-0.5">
                    Agreed {formatDateTime(consent.agreedAt)}
                  </p>
                </div>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#E6F1FB] text-[#0C447C] whitespace-nowrap flex-shrink-0">
                  {consent.consentType}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
