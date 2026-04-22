import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { Button, Modal, PageHeader, StatusBadge, LoadingSpinner, Toast, ScoreInput } from '../../components/ui';
import { Star } from 'lucide-react';

const SURVEY_TYPES = ['pre-joining', 'week-1', '30-day', '90-day', '120-day'];
const SURVEY_LABELS = {
  'pre-joining': 'Pre-Joining',
  'week-1': 'Week 1',
  '30-day': '30-Day',
  '90-day': '90-Day',
  '120-day': '120-Day',
};
const SURVEY_OFFSETS = {
  'pre-joining': -1,
  'week-1': 7,
  '30-day': 30,
  '90-day': 90,
  '120-day': 120,
};

const getHireDateValue = (employee) => employee?.employmentInfo?.hireDate ?? employee?.hireDate ?? employee?.dateOfEmployment ?? employee?.createdAt ?? null;

const getSurveyDueDate = (type, hireDate) => {
  const base = new Date(hireDate);
  if (!base || isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + SURVEY_OFFSETS[type]);
  return base;
};

const getStatus = (dueDateStr, submittedAt) => {
  if (submittedAt) return 'submitted';
  const due = new Date(dueDateStr);
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  if (due < now) return 'overdue';
  if (due < soon) return 'due-soon';
  return 'upcoming';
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
      const res = await api.get('/onboarding/me');
      setData(res.data.data || res.data || { employee: {}, surveys: [] });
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
      const survey = data.surveys.find(s => s.surveyType === selectedType);
      const body = {
        surveyType: selectedType,
        rating,
        responses: { feedback }
      };
      await api.patch(`/onboarding/${survey._id}/survey`, body);
      setToast({ message: 'Survey submitted successfully', type: 'success' });
      setShowModal(false);
      setRating(0);
      setFeedback('');
      await fetchMySurveys();
    } catch (err) {
      setToast({ message: err.response?.data?.error || 'Failed to submit survey', type: 'error' });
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

  const mySurveysMap = SURVEY_TYPES.map(type => {
    const survey = data.surveys.find(s => s.surveyType === type);
    const dueDate = survey?.dueDate || (() => {
      const hire = getHireDateValue(data.employee);
      return hire ? getSurveyDueDate(type, hire).toISOString().split('T')[0] : null;
    })();
    const status = getStatus(dueDate, survey?.submittedAt);
    return { type, survey, dueDate, status };
  }).sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

  if (loading) return <LoadingSpinner />;

  return (
    <div className="w-full px-6 py-8 space-y-6">
      <PageHeader
        title="Onboarding Surveys"
        subtitle="Complete your onboarding surveys on time"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {mySurveysMap.map(({ type, survey, dueDate, status }) => (
          <div key={type} className="bg-white border rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <h3 className="text-lg font-semibold text-brand-primary">{SURVEY_LABELS[type]}</h3>
              <StatusBadge status={status} />
            </div>
            <p className="text-sm text-gray-500 mb-4">Due: {dueDate ? new Date(dueDate).toLocaleDateString('en-PH') : '—'}</p>
            {survey?.submittedAt ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-gray-700">Rating:</span>
                  <div className="flex gap-0.5">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className={`w-5 h-5 ${i < survey.rating ? 'text-amber-400 fill-amber-400' : 'text-gray-200'}`} />
                    ))}
                  </div>
                  <span className="text-sm font-semibold text-success-text">{survey.rating}/5</span>
                </div>
                <p className="text-sm text-gray-700 italic p-3 bg-gray-50 rounded-lg">{survey.responses?.feedback}</p>
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <span>Submitted</span>
                  <span>•</span>
                  <span>{new Date(survey.submittedAt).toLocaleDateString('en-PH')}</span>
                </div>
              </div>
            ) : (
              <Button
                variant="primary"
                className="w-full"
                onClick={() => openSubmitModal(type)}
                disabled={status === 'overdue'}
              >
                {status === 'overdue' ? 'Overdue' : 'Submit Survey'}
              </Button>
            )}
          </div>
        ))}
      </div>

      {/* Submit Modal */}
      {showModal && (
        <Modal isOpen onClose={() => setShowModal(false)} title={`Submit ${SURVEY_LABELS[selectedType]} Survey`}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Rating (1-5 stars) <span className="text-red-500">*</span></label>
              <ScoreInput value={rating} onChange={setRating} max={5} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Feedback <span className="text-red-500">*</span></label>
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
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

