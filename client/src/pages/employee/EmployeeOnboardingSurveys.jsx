import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import api from '../../lib/api';
import {
  Button,
  Modal,
  PageHeader,
  StatusBadge,
  LoadingSpinner,
  Toast,
  ScoreInput,
} from '../../components/ui';

const SURVEY_LABELS = {
  'pre-joining': 'Pre-Joining',
  'week-1': 'Week 1',
  '30-day': '30-Day',
  '90-day': '90-Day',
  '120-day': '120-Day',
};

const SUBMIT_ENDPOINTS = {
  'pre-joining': '/onboarding/feedback/pre-joining',
  'week-1': '/onboarding/survey/week-1',
  '30-day': '/onboarding/survey/30-day',
  '90-day': '/onboarding/survey/90-day',
  '120-day': '/onboarding/survey/120-day',
};

const getStatus = (dueDateValue, submittedAt) => {
  if (submittedAt) return 'submitted';
  if (!dueDateValue) return 'pending';
  const dueDate = new Date(dueDateValue);
  if (Number.isNaN(dueDate.getTime())) return 'pending';
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  if (dueDate < now) return 'overdue';
  if (dueDate < soon) return 'due-soon';
  return 'upcoming';
};

const getSurveyAvailability = (survey) => {
  const dueDateValue = survey?.dueDate ? new Date(survey.dueDate) : null;
  if (!dueDateValue || Number.isNaN(dueDateValue.getTime())) {
    return { available: true, label: 'Submit Survey' };
  }

  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const surveyDue = new Date(dueDateValue.getFullYear(), dueDateValue.getMonth(), dueDateValue.getDate()).getTime();

  if (surveyDue > startOfToday) {
    return {
      available: false,
      label: `Available on ${dueDateValue.toLocaleDateString('en-PH')}`,
    };
  }

  return { available: true, label: 'Submit Survey' };
};

export default function EmployeeOnboardingSurveys() {
  const [data, setData] = useState({ employee: {}, surveys: [] });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [selectedType, setSelectedType] = useState('');
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [toast, setToast] = useState(null);

  const fetchMySurveys = async () => {
    try {
      setLoading(true);
      const res = await api.get('/onboarding/my-surveys');
      setData(res.data.data || { employee: {}, surveys: [] });
    } catch (err) {
      setToast({ message: 'Failed to load surveys', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMySurveys();
  }, []);

  const handleSubmitSurvey = async () => {
    if (!rating || !feedback.trim()) {
      setToast({ message: 'Rating and feedback required', type: 'error' });
      return;
    }

    try {
      setSubmitting(true);
      const endpoint = SUBMIT_ENDPOINTS[selectedType];
      if (!endpoint) {
        throw new Error('Unsupported survey type');
      }

      await api.post(endpoint, {
        rating,
        responses: { feedback },
      });

      setToast({ message: 'Survey submitted successfully', type: 'success' });
      setShowModal(false);
      setRating(0);
      setFeedback('');
      await fetchMySurveys();
    } catch (err) {
      setToast({ message: err.response?.data?.error || err.message || 'Failed to submit survey', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const openSubmitModal = (type) => {
    setSelectedType(type);
    setRating(0);
    setFeedback('');
    setShowModal(true);
  };

  const mySurveys = [...(data.surveys || [])]
    .map((survey) => ({
      ...survey,
      status: getStatus(survey?.dueDate, survey?.submittedAt),
    }))
    .sort((left, right) => {
      const leftValue = left?.dueDate ? new Date(left.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const rightValue = right?.dueDate ? new Date(right.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return leftValue - rightValue;
    });

  if (loading) return <LoadingSpinner />;

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Onboarding Surveys"
        subtitle="Complete your assigned onboarding surveys on time"
      />

      {mySurveys.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
          No onboarding surveys have been assigned to you yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {mySurveys.map((survey) => (
            <div key={survey._id} className="bg-white border rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-4 gap-3">
                <h3 className="text-lg font-semibold text-brand-primary">
                  {SURVEY_LABELS[survey.surveyType] || survey.surveyType}
                </h3>
                <StatusBadge status={survey.status} />
              </div>

              <p className="text-sm text-gray-500 mb-4">
                Due: {survey.dueDate ? new Date(survey.dueDate).toLocaleDateString('en-PH') : '—'}
              </p>

              {survey.submittedAt ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-700">Rating:</span>
                    <div className="flex gap-0.5">
                      {[...Array(5)].map((_, idx) => (
                        <Star
                          key={idx}
                          className={`w-5 h-5 ${idx < (survey.rating || 0) ? 'text-amber-400 fill-amber-400' : 'text-gray-200'}`}
                        />
                      ))}
                    </div>
                    <span className="text-sm font-semibold text-success-text">{survey.rating || 0}/5</span>
                  </div>

                  <p className="text-sm text-gray-700 italic p-3 bg-gray-50 rounded-lg">
                    {survey.responses?.feedback || 'No feedback provided.'}
                  </p>

                  <div className="flex items-center gap-2 text-xs text-gray-500">
                    <span>Submitted</span>
                    <span>•</span>
                    <span>{new Date(survey.submittedAt).toLocaleDateString('en-PH')}</span>
                  </div>
                </div>
              ) : (() => {
                const availability = getSurveyAvailability(survey);
                return (
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => availability.available && openSubmitModal(survey.surveyType)}
                    isDisabled={!availability.available}
                  >
                    {availability.label}
                  </Button>
                );
              })()}
            </div>
          ))}
        </div>
      )}

      {showModal ? (
        <Modal isOpen onClose={() => setShowModal(false)} title={`Submit ${SURVEY_LABELS[selectedType]} Survey`}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Rating (1-5 stars) <span className="text-red-500">*</span>
              </label>
              <ScoreInput
                name="surveyRating"
                value={rating}
                onChange={(e) => setRating(Number(e.target.value) || 0)}
                maxScore={5}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Feedback <span className="text-red-500">*</span>
              </label>
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Share your onboarding experience..."
                className="w-full p-3 border border-gray-200 rounded-lg resize-vertical min-h-[120px] focus:ring-2 focus:ring-brand-accent"
                rows={4}
              />
            </div>

            <div className="flex gap-3 pt-2 justify-end">
              <Button variant="secondary" onClick={() => setShowModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmitSurvey}
                isLoading={submitting}
                disabled={!rating || !feedback.trim() || submitting}
              >
                Submit Survey
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {toast ? <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} /> : null}
    </div>
  );
}
