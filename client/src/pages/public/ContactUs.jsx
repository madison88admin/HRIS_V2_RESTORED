import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui';
import { useAuthStore } from '../../store/authStore';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

const INITIAL_FORM = {
  name: '',
  email: '',
  subject: '',
  message: '',
};

const FALLBACK_SETTINGS = {
  siteName: 'Madison 88',
  contactEmail: 'info@madison88.com',
  officeAddress: 'Denver, Colorado, United States',
  officeHours: 'Monday to Friday, 9:00 AM to 6:00 PM',
};

export default function ContactUs() {
  const { user } = useAuthStore();
  const [form, setForm] = useState(INITIAL_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [settings, setSettings] = useState(FALLBACK_SETTINGS);
  const [isSettingsLoading, setIsSettingsLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setIsSettingsLoading(false);
      return;
    }

    const fetchSettings = async () => {
      try {
        const response = await api.get('/settings');
        const data = response?.data?.data || response?.data || {};

        setSettings({
          siteName: data.siteName || FALLBACK_SETTINGS.siteName,
          contactEmail: data.contactEmail || FALLBACK_SETTINGS.contactEmail,
          officeAddress: data.officeAddress || FALLBACK_SETTINGS.officeAddress,
          officeHours: data.officeHours || FALLBACK_SETTINGS.officeHours,
        });
      } catch (err) {
        setSettings(FALLBACK_SETTINGS);
      } finally {
        setIsSettingsLoading(false);
      }
    };

    fetchSettings();
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.name.trim() || !form.email.trim() || !form.subject.trim() || !form.message.trim()) {
      setError('Please complete all fields.');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.post('/inquiries', {
        name: form.name.trim(),
        email: form.email.trim(),
        subject: form.subject.trim(),
        message: form.message.trim(),
      });

      setSuccess('Your inquiry has been submitted. Our team will contact you soon.');
      setForm(INITIAL_FORM);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to submit inquiry. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pt-28 pb-16 px-[6%]">
      <div className="max-w-[1000px] mx-auto grid grid-cols-1 lg:grid-cols-5 gap-10">
        <div className="lg:col-span-2">
          <div className="bg-white border border-gray-200 rounded-sm p-8">
            <div className="flex items-center gap-2 mb-4">
              <span className="w-5 h-px bg-brand-highlight" />
              <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-brand-highlight">
                Contact {settings.siteName}
              </span>
            </div>
            <h1 className="font-serif text-3xl md:text-4xl font-semibold text-brand-primary tracking-tight mb-3">
              Send an Inquiry
            </h1>
            <p className="text-sm text-gray-500 font-light leading-relaxed mb-8">
              Share your concern or question and we will get back to you as soon as possible.
            </p>

            <div className="space-y-4 text-sm text-gray-600">
              {isSettingsLoading ? (
                <p className="text-xs text-gray-500">Loading contact details...</p>
              ) : null}
              <div>
                <p className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-500 mb-1">Email</p>
                <p>{settings.contactEmail}</p>
              </div>
              <div>
                <p className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-500 mb-1">Office</p>
                <p>{settings.officeAddress}</p>
              </div>
              <div>
                <p className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-500 mb-1">Hours</p>
                <p>{settings.officeHours}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3">
          <div className="bg-white border border-gray-200 rounded-sm p-8">
            <div className="flex items-center gap-2 mb-4">
              <span className="w-5 h-px bg-brand-highlight" />
              <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-brand-highlight">
                Contact Form
              </span>
            </div>

            {error ? (
              <div className="mb-4 px-4 py-3 border border-red-200 bg-red-50 text-red-700 text-sm rounded-sm">
                {error}
              </div>
            ) : null}

            {success ? (
              <div className="mb-4 px-4 py-3 border border-green-200 bg-green-50 text-green-700 text-sm rounded-sm">
                {success}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="flex flex-col gap-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-600" htmlFor="contact-name">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    id="contact-name"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="Your full name"
                    className="w-full px-4 py-3 text-sm font-light border border-gray-200 rounded-sm placeholder:text-gray-300 focus:outline-none focus:border-brand-primary transition-colors"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-600" htmlFor="contact-email">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    id="contact-email"
                    name="email"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="your@email.com"
                    className="w-full px-4 py-3 text-sm font-light border border-gray-200 rounded-sm placeholder:text-gray-300 focus:outline-none focus:border-brand-primary transition-colors"
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-600" htmlFor="contact-subject">
                  Subject *
                </label>
                <input
                  type="text"
                  id="contact-subject"
                  name="subject"
                  value={form.subject}
                  onChange={handleChange}
                  placeholder="What is your inquiry about?"
                  className="w-full px-4 py-3 text-sm font-light border border-gray-200 rounded-sm placeholder:text-gray-300 focus:outline-none focus:border-brand-primary transition-colors"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold tracking-[0.08em] uppercase text-gray-600" htmlFor="contact-message">
                  Message *
                </label>
                <textarea
                  id="contact-message"
                  name="message"
                  value={form.message}
                  onChange={handleChange}
                  placeholder="Write your message here"
                  rows={7}
                  className="w-full px-4 py-3 text-sm font-light border border-gray-200 rounded-sm placeholder:text-gray-300 focus:outline-none focus:border-brand-primary transition-colors resize-none"
                  required
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                className="w-full justify-center h-[44px]"
                isLoading={isSubmitting}
                isDisabled={isSubmitting}
              >
                Submit Inquiry
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
