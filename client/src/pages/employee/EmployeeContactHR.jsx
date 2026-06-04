import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import {
  StatusBadge,
  Button,
  Card,
  LoadingSpinner,
  PageSkeleton,
  Toast,
  PageHeader,
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import {
  FileText,
  Clock,
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Inbox,
} from 'lucide-react';

const MEETING_TYPES = [
  'performance',
  'grievance',
  'general',
  'onboarding',
  'other',
];

const TARF_EMPLOYMENT_TYPES = [
  'full-time',
  'part-time',
  'contract',
  'remote',
  'hybrid',
];

const OSHA_INCIDENT_TYPES = [
  'injury',
  'near-miss',
  'property-damage',
  'other',
];

const extractErrorMessage = (error, fallback) => {
  if (typeof error?.response?.data?.error === 'string') {
    return error.response.data.error;
  }
  if (typeof error?.response?.data?.message === 'string') {
    return error.response.data.message;
  }
  if (typeof error?.message === 'string') {
    return error.message;
  }
  return fallback;
};

export default function ContactHR() {
  // TODO: Review for inconsistent employee field usage (status, department, etc.)
  const [activeTab, setActiveTab] = useState('meeting');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const [myRequests, setMyRequests] = useState([]);
  const [isLoadingReqs, setIsLoadingReqs] = useState(false);
  const [reqError, setReqError] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');

  // Meeting Request State
  const [meetingForm, setMeetingForm] = useState({
    type: 'general',
    preferredDate: '',
    preferredTime: '',
    location: 'MS Teams',
    subject: '',
    agenda: '',
    preparation: '',
    otherType: '',
  });

  // TARF Request State
  const [tarfForm, setTarfForm] = useState({
    reportingTo: '',
    department: '',
    positionTitle: '',
    headcountNeeded: '1',
    employmentType: 'full-time',
    roleDescription: '',
    targetStartDate: '',
  });

  // OSHA Report State
  const [oshaForm, setOshaForm] = useState({
    incidentType: 'injury',
    incidentDate: '',
    incidentTime: '',
    location: '',
    description: '',
    employeesInvolved: '',
    injuries: '',
    immediateActions: '',
    reporterName: '',
    reporterContact: '',
    otherIncidentType: '',
  });

  // Incident Report State
  const [incidentForm, setIncidentForm] = useState({
    incidentType: 'injury',
    incidentDate: '',
    incidentTime: '',
    location: '',
    description: '',
    witnesses: '',
    severity: 'low',
    affectedAreas: '',
    immediateActions: '',
    preventiveMeasures: '',
    reporterName: '',
    reporterContact: '',
    otherIncidentType: '',
  });

  const fetchMyRequests = useCallback(async () => {
    try {
      setIsLoadingReqs(true);
      setReqError('');
      const res = await api.get('/requests/my');
      setMyRequests(res.data.data || []);
    } catch (err) {
      setReqError(extractErrorMessage(err, 'Failed to load your requests'));
    } finally {
      setIsLoadingReqs(false);
    }
  }, []);

  useEffect(() => {
    fetchMyRequests();
  }, [fetchMyRequests]);

  const handleMeetingSubmit = async (e) => {
    e.preventDefault();
    if (!meetingForm.subject.trim()) {
      setToastMessage('Subject is required');
      setToastType('error');
      return;
    }
    if (!meetingForm.preferredDate) {
      setToastMessage('Preferred date is required');
      setToastType('error');
      return;
    }
    if (!meetingForm.preferredTime) {
      setToastMessage('Preferred time is required');
      setToastType('error');
      return;
    }
    if (!meetingForm.agenda.trim()) {
      setToastMessage('Agenda is required');
      setToastType('error');
      return;
    }
    if (meetingForm.type === 'other' && !meetingForm.otherType.trim()) {
      setToastMessage('Please specify the meeting type');
      setToastType('error');
      return;
    }

    try {
      setIsSubmitting(true);
      const meetingTypeLabel = meetingForm.type === 'other'
        ? `Other: ${meetingForm.otherType.trim()}`
        : meetingForm.type;
      await api.post('/requests', {
        type: 'meeting',
        subject: `Meeting Request - ${meetingTypeLabel} - ${meetingForm.preferredDate}`,
        message: `Meeting Type: ${meetingTypeLabel}\nLocation: ${meetingForm.location}\nAgenda: ${meetingForm.agenda || meetingForm.subject}\n${meetingForm.preparation ? `Preparation: ${meetingForm.preparation}` : ''}`.trim(),
        date: meetingForm.preferredDate || undefined,
        priority: 'normal',
      });

      setToastType('success');
      setToastMessage('Meeting request submitted successfully');
      fetchMyRequests();
      setMeetingForm({
        type: 'general',
        preferredDate: '',
        preferredTime: '',
        location: 'MS Teams',
        subject: '',
        agenda: '',
        preparation: '',
        otherType: '',
      });
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to submit meeting request'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTARFSubmit = async (e) => {
    e.preventDefault();
    if (!tarfForm.reportingTo.trim()) {
      setToastMessage('Reporting To is required');
      setToastType('error');
      return;
    }
    if (!tarfForm.department.trim()) {
      setToastMessage('Department is required');
      setToastType('error');
      return;
    }
    if (!tarfForm.positionTitle.trim()) {
      setToastMessage('Position Title is required');
      setToastType('error');
      return;
    }
    if (!tarfForm.targetStartDate) {
      setToastMessage('Target start date is required');
      setToastType('error');
      return;
    }
    if (!tarfForm.roleDescription.trim()) {
      setToastMessage('Role Description is required');
      setToastType('error');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.post('/requests', {
        type: 'talent',
        subject: `TARF Request - ${tarfForm.positionTitle} - ${tarfForm.targetStartDate}`,
        message: tarfForm.roleDescription,
        date: tarfForm.targetStartDate || undefined,
        priority: 'normal',
      });

      setToastType('success');
      setToastMessage('TARF request submitted successfully');
      fetchMyRequests();
      setTarfForm({
        reportingTo: '',
        department: '',
        positionTitle: '',
        headcountNeeded: '1',
        employmentType: 'full-time',
        roleDescription: '',
        targetStartDate: '',
      });
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to submit TARF request'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOshaSubmit = async (e) => {
    e.preventDefault();
    if (!oshaForm.incidentDate || !oshaForm.incidentTime || !oshaForm.location.trim() || !oshaForm.incidentType || !oshaForm.description.trim()) {
      setToastMessage('Please fill in all required fields');
      setToastType('error');
      return;
    }

    if (oshaForm.description.trim().length < 50) {
      setToastMessage('Description must be at least 50 characters');
      setToastType('error');
      return;
    }
    if (!oshaForm.injuries.trim()) {
      setToastMessage('Injuries field is required');
      setToastType('error');
      return;
    }
    if (!oshaForm.immediateActions.trim()) {
      setToastMessage('Corrective/Immediate Actions are required');
      setToastType('error');
      return;
    }
    if (!oshaForm.reporterName.trim()) {
      setToastMessage('Reported To name is required');
      setToastType('error');
      return;
    }
    if (!oshaForm.reporterContact.trim()) {
      setToastMessage('Contact Information is required');
      setToastType('error');
      return;
    }
    if (oshaForm.incidentType === 'other' && !oshaForm.otherIncidentType.trim()) {
      setToastMessage('Please specify the OSHA incident type');
      setToastType('error');
      return;
    }

    try {
      setIsSubmitting(true);
      const oshaTypeLabel = oshaForm.incidentType === 'other'
        ? `Other: ${oshaForm.otherIncidentType.trim()}`
        : oshaForm.incidentType;
      await api.post('/requests', {
        type: 'incident',
        subject: `OSHA Report - ${oshaTypeLabel} - ${oshaForm.incidentDate}`,
        message: `Incident Type: ${oshaTypeLabel}\nLocation: ${oshaForm.location}\nDescription: ${oshaForm.description}\nEmployees Involved: ${oshaForm.employeesInvolved || 'N/A'}\nInjuries: ${oshaForm.injuries}\nImmediate Actions: ${oshaForm.immediateActions}\nReported To: ${oshaForm.reporterName}\nContact: ${oshaForm.reporterContact}`,
        date: oshaForm.incidentDate || undefined,
        priority: 'urgent',
      });

      setToastType('success');
      setToastMessage('OSHA report submitted successfully');
      fetchMyRequests();
      setOshaForm({
        incidentType: 'injury',
        incidentDate: '',
        incidentTime: '',
        location: '',
        description: '',
        employeesInvolved: '',
        injuries: '',
        immediateActions: '',
        reporterName: '',
        reporterContact: '',
        otherIncidentType: '',
      });
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to submit OSHA report'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleIncidentSubmit = async (e) => {
    e.preventDefault();
    if (!incidentForm.incidentDate || !incidentForm.incidentTime || !incidentForm.location.trim() || !incidentForm.incidentType || !incidentForm.severity || !incidentForm.description.trim() || !incidentForm.immediateActions.trim()) {
      setToastMessage('Please fill in all required fields');
      setToastType('error');
      return;
    }
    if (incidentForm.incidentType === 'other' && !incidentForm.otherIncidentType.trim()) {
      setToastMessage('Please specify the incident type');
      setToastType('error');
      return;
    }

    try {
      setIsSubmitting(true);
      const incidentTypeLabel = incidentForm.incidentType === 'other'
        ? `Other: ${incidentForm.otherIncidentType.trim()}`
        : incidentForm.incidentType;
      await api.post('/requests', {
        type: 'incident',
        subject: `Incident Report - ${incidentTypeLabel} - ${incidentForm.incidentDate}`,
        message: `Incident Type: ${incidentTypeLabel}\nSeverity: ${incidentForm.severity}\nLocation: ${incidentForm.location}\nDescription: ${incidentForm.description}\nWitnesses: ${incidentForm.witnesses || 'N/A'}\nImmediate Actions: ${incidentForm.immediateActions}\nReported To: ${incidentForm.reporterName || 'N/A'}\nContact: ${incidentForm.reporterContact || 'N/A'}`,
        date: incidentForm.incidentDate || undefined,
        priority: incidentForm.severity === 'critical' || incidentForm.severity === 'high' ? 'urgent' : 'normal',
      });

      setToastType('success');
      setToastMessage('Incident report submitted successfully');
      fetchMyRequests();
      setIncidentForm({
        incidentType: 'injury',
        incidentDate: '',
        incidentTime: '',
        location: '',
        description: '',
        witnesses: '',
        severity: 'low',
        affectedAreas: '',
        immediateActions: '',
        preventiveMeasures: '',
        reporterName: '',
        reporterContact: '',
        otherIncidentType: '',
      });
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to submit incident report'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Contact HR</h1>
        <p className="text-gray-600 mt-2">
          Submit meeting requests, talent acquisition forms, and incident reports
        </p>
      </div>

      {toastMessage && (
        <Toast
          message={toastMessage}
          type={toastType}
          onClose={() => setToastMessage('')}
        />
      )}

      <Card>
        {/* Tab Navigation */}
        <div className="border-b border-gray-200">
          <div className="flex flex-wrap">
            {[
              { id: 'meeting', label: 'Meeting Request', icon: FileText },
              { id: 'tarf', label: 'TARF Request', icon: FileText },
              { id: 'osha', label: 'OSHA Report', icon: AlertTriangle },
              { id: 'incident', label: 'Incident Report', icon: AlertCircle },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-6 py-4 font-medium border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-brand-accent text-brand-accent'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <tab.icon size={18} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Content */}
        <div className="p-6">
          {/* Meeting Request Tab */}
          {activeTab === 'meeting' && (
            <form onSubmit={handleMeetingSubmit} className="space-y-6 w-full">
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-3">
                  <p className="text-xs font-medium uppercase tracking-widest text-gray-400 border-b border-gray-100 pb-2 mb-4">
                    Meeting details
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Meeting Type *
                  </label>
                  <select
                    value={meetingForm.type}
                    onChange={(e) =>
                      setMeetingForm({ ...meetingForm, type: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  >
                    {MEETING_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                {meetingForm.type === 'other' ? (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                      Specify Meeting Type *
                    </label>
                    <input
                      type="text"
                      value={meetingForm.otherType}
                      onChange={(e) => setMeetingForm({ ...meetingForm, otherType: e.target.value })}
                      placeholder="Enter the meeting type"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    />
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Location *
                  </label>
                  <select
                    value={meetingForm.location}
                    onChange={(e) =>
                      setMeetingForm({
                        ...meetingForm,
                        location: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  >
                    <option value="MS Teams">MS Teams</option>
                    <option value="In-person">In-person</option>
                    <option value="Phone Call">Phone Call</option>
                  </select>
                </div>

                <div className={meetingForm.type === 'other' ? 'col-span-3' : undefined}>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Subject *
                  </label>
                  <input
                    type="text"
                    value={meetingForm.subject}
                    onChange={(e) =>
                      setMeetingForm({ ...meetingForm, subject: e.target.value })
                    }
                    placeholder="What is the meeting about?"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>

              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Preferred Date *
                  </label>
                  <input
                    type="date"
                    value={meetingForm.preferredDate}
                    onChange={(e) =>
                      setMeetingForm({
                        ...meetingForm,
                        preferredDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Preferred Time *
                  </label>
                  <input
                    type="time"
                    value={meetingForm.preferredTime}
                    onChange={(e) =>
                      setMeetingForm({
                        ...meetingForm,
                        preferredTime: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Agenda *
                  </label>
                  <textarea
                    value={meetingForm.agenda}
                    onChange={(e) =>
                      setMeetingForm({ ...meetingForm, agenda: e.target.value })
                    }
                    placeholder="Describe what you want to discuss"
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Preparation (Optional)
                  </label>
                  <textarea
                    value={meetingForm.preparation}
                    onChange={(e) =>
                      setMeetingForm({
                        ...meetingForm,
                        preparation: e.target.value,
                      })
                    }
                    placeholder="Any materials or information needed before the meeting?"
                    rows={3}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                  <p className="text-xs text-gray-400 mt-1">Optional</p>
                </div>

              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="bg-brand-accent text-white px-6 py-2 rounded-md hover:bg-brand-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? 'Submitting...' : 'Submit Meeting Request'}
              </button>
            </form>
          )}

          {/* TARF Request Tab */}
          {activeTab === 'tarf' && (
            <form onSubmit={handleTARFSubmit} className="space-y-6 w-full">
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-3">
                  <p className="text-xs font-medium uppercase tracking-widest text-gray-400 border-b border-gray-100 pb-2 mb-4">
                    TARF request details
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Reporting To *
                  </label>
                  <input
                    type="text"
                    value={tarfForm.reportingTo}
                    onChange={(e) =>
                      setTarfForm({ ...tarfForm, reportingTo: e.target.value })
                    }
                    placeholder="Manager name"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Department *
                  </label>
                  <input
                    type="text"
                    value={tarfForm.department}
                    onChange={(e) =>
                      setTarfForm({ ...tarfForm, department: e.target.value })
                    }
                    placeholder="e.g., Engineering, Sales"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Position Title *
                  </label>
                  <input
                    type="text"
                    value={tarfForm.positionTitle}
                    onChange={(e) =>
                      setTarfForm({ ...tarfForm, positionTitle: e.target.value })
                    }
                    placeholder="Job title"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Headcount Needed *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={tarfForm.headcountNeeded}
                    onChange={(e) =>
                      setTarfForm({
                        ...tarfForm,
                        headcountNeeded: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Employment Type *
                  </label>
                  <select
                    value={tarfForm.employmentType}
                    onChange={(e) =>
                      setTarfForm({
                        ...tarfForm,
                        employmentType: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  >
                    {TARF_EMPLOYMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Role Description *
                  </label>
                  <textarea
                    value={tarfForm.roleDescription}
                    onChange={(e) =>
                      setTarfForm({
                        ...tarfForm,
                        roleDescription: e.target.value,
                      })
                    }
                    placeholder="Describe the role responsibilities and requirements"
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Target Start Date *
                  </label>
                  <input
                    type="date"
                    value={tarfForm.targetStartDate}
                    onChange={(e) =>
                      setTarfForm({
                        ...tarfForm,
                        targetStartDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="bg-brand-accent text-white px-6 py-2 rounded-md hover:bg-brand-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? 'Submitting...' : 'Submit TARF Request'}
              </button>
            </form>
          )}

          {/* OSHA Report Tab */}
          {activeTab === 'osha' && (
            <form onSubmit={handleOshaSubmit} className="space-y-6 w-full">
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-3">
                  <p className="text-xs font-medium uppercase tracking-widest text-gray-400 border-b border-gray-100 pb-2 mb-4">
                    OSHA report
                  </p>
                </div>

                <div className="col-span-3">
                  <div className="flex gap-3 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-5">
                    <AlertTriangle size={16} className="text-amber-600 mt-0.5 shrink-0" />
                    <p className="text-sm text-amber-800">OSHA reports are treated as urgent and reviewed within 24 hours.</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Type *
                  </label>
                  <select
                    value={oshaForm.incidentType}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, incidentType: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  >
                    <option value="injury">Equipment Injury</option>
                    <option value="near-miss">Near Miss</option>
                    <option value="property-damage">Property Damage</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                {oshaForm.incidentType === 'other' ? (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                      Specify OSHA Incident Type *
                    </label>
                    <input
                      type="text"
                      value={oshaForm.otherIncidentType}
                      onChange={(e) => setOshaForm({ ...oshaForm, otherIncidentType: e.target.value })}
                      placeholder="Enter the incident type"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    />
                  </div>
                ) : null}

                <div className={oshaForm.incidentType === 'other' ? undefined : 'col-span-2'}>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Location *
                  </label>
                  <input
                    type="text"
                    value={oshaForm.location}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, location: e.target.value })
                    }
                    placeholder="Where did the incident occur?"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Date *
                  </label>
                  <input
                    type="date"
                    value={oshaForm.incidentDate}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, incidentDate: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Time *
                  </label>
                  <input
                    type="time"
                    value={oshaForm.incidentTime}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, incidentTime: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Description of Incident * (min. 50 characters)
                  </label>
                  <textarea
                    value={oshaForm.description}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, description: e.target.value })
                    }
                    placeholder="Describe what happened in detail..."
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Corrective/Immediate Actions Taken *
                  </label>
                  <textarea
                    value={oshaForm.immediateActions}
                    onChange={(e) =>
                      setOshaForm({
                        ...oshaForm,
                        immediateActions: e.target.value,
                      })
                    }
                    placeholder="What was done to address the incident?"
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Witnesses/Employees Involved - Optional
                  </label>
                  <input
                    type="text"
                    value={oshaForm.employeesInvolved}
                    onChange={(e) =>
                      setOshaForm({
                        ...oshaForm,
                        employeesInvolved: e.target.value,
                      })
                    }
                    placeholder="Names or employee IDs"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                  <p className="text-xs text-gray-400 mt-1">Optional</p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Injuries (if any) *
                  </label>
                  <input
                    type="text"
                    value={oshaForm.injuries}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, injuries: e.target.value })
                    }
                    placeholder="Describe injuries if any"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Reported To (Name) *
                  </label>
                  <input
                    type="text"
                    value={oshaForm.reporterName}
                    onChange={(e) =>
                      setOshaForm({ ...oshaForm, reporterName: e.target.value })
                    }
                    placeholder="Manager or supervisor name"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Contact Information *
                  </label>
                  <input
                    type="text"
                    value={oshaForm.reporterContact}
                    onChange={(e) =>
                      setOshaForm({
                        ...oshaForm,
                        reporterContact: e.target.value,
                      })
                    }
                    placeholder="Phone or email"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="bg-red-700 hover:bg-red-800 text-white px-6 py-2 rounded-md disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? 'Submitting...' : 'Submit OSHA Report'}
              </button>
            </form>
          )}
          {/* Incident Report Tab */}
          {activeTab === 'incident' && (
            <form onSubmit={handleIncidentSubmit} className="space-y-6 w-full">
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-3">
                  <p className="text-xs font-medium uppercase tracking-widest text-gray-400 border-b border-gray-100 pb-2 mb-4">
                    Incident report
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Type *
                  </label>
                  <select
                    value={incidentForm.incidentType}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        incidentType: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  >
                    <option value="injury">Workplace Violence</option>
                    <option value="near-miss">Harassment</option>
                    <option value="property-damage">Property Damage</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                {incidentForm.incidentType === 'other' ? (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                      Specify Incident Type *
                    </label>
                    <input
                      type="text"
                      value={incidentForm.otherIncidentType}
                      onChange={(e) => setIncidentForm({ ...incidentForm, otherIncidentType: e.target.value })}
                      placeholder="Enter the incident type"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    />
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Severity Level *
                  </label>
                  <select
                    value={incidentForm.severity}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        severity: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                <div className={incidentForm.incidentType === 'other' ? 'col-span-3' : undefined}>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Location *
                  </label>
                  <input
                    type="text"
                    value={incidentForm.location}
                    onChange={(e) =>
                      setIncidentForm({ ...incidentForm, location: e.target.value })
                    }
                    placeholder="Where did the incident occur?"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Date *
                  </label>
                  <input
                    type="date"
                    value={incidentForm.incidentDate}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        incidentDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Time *
                  </label>
                  <input
                    type="time"
                    value={incidentForm.incidentTime}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        incidentTime: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Incident Description *
                  </label>
                  <textarea
                    value={incidentForm.description}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        description: e.target.value,
                      })
                    }
                    placeholder="Describe what happened in detail..."
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Witnesses - Optional
                  </label>
                  <textarea
                    value={incidentForm.witnesses}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        witnesses: e.target.value,
                      })
                    }
                    placeholder="Names of witnesses"
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                  <p className="text-xs text-gray-400 mt-1">Optional</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Immediate Actions Taken *
                  </label>
                  <textarea
                    value={incidentForm.immediateActions}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        immediateActions: e.target.value,
                      })
                    }
                    placeholder="What was done immediately?"
                    rows={3}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1.5">
                    Reported To (Name/Title) - Optional
                  </label>
                  <input
                    type="text"
                    value={incidentForm.reporterName}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        reporterName: e.target.value,
                      })
                    }
                    placeholder="Manager or HR contact"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                  <p className="text-xs text-gray-400 mt-1">Optional</p>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="bg-brand-accent text-white px-6 py-2 rounded-md hover:bg-brand-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? 'Submitting...' : 'Submit Incident Report'}
              </button>
            </form>
          )}
        </div>
      </Card>

      <div className="mt-8">
        <h2 className="text-xl font-bold text-gray-900 mb-4">My Submissions</h2>

        {isLoadingReqs ? (
          <PageSkeleton variant="submissions" bare />
        ) : reqError ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700 text-sm">
            {reqError}
          </div>
        ) : myRequests.length === 0 ? (
          <div className="text-center py-8">
            <Inbox size={28} className="text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-400">No requests submitted yet</p>
          </div>
        ) : (
          <div className="space-y-3">
            {myRequests.map((req) => (
              <div key={req._id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <div
                  className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50"
                  onClick={() => setExpandedId(expandedId === req._id ? null : req._id)}
                >
                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${
                      req.status === 'approved' ? 'bg-green-100 text-green-800'
                      : req.status === 'rejected' ? 'bg-red-100 text-red-800'
                      : req.status === 'reviewed' ? 'bg-blue-100 text-blue-800'
                      : 'bg-yellow-100 text-yellow-800'
                    }`}>
                      {req.status || 'pending'}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-gray-800">{req.subject}</p>
                      <p className="text-xs text-gray-400">
                        {req.type} · {new Date(req.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  {expandedId === req._id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>

                {expandedId === req._id ? (
                  <div className="px-4 pb-4 border-t border-gray-100 pt-3">
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{req.message}</p>
                    {req.adminNote ? (
                      <div className="mt-3 bg-blue-50 border border-blue-100 rounded-lg p-3">
                        <p className="text-xs font-semibold text-blue-700 mb-1">HR Response</p>
                        <p className="text-sm text-blue-800">{req.adminNote}</p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
