import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { LoadingSpinner, AuthModal, ApplyModal } from '../../components/ui';
import heroImage from '../../components/images/madison88ltd_cover.png';

const SearchIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.5" />
    <path d="m13 13 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const DepartmentIcon = () => (
  <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M4 6h12v8H4V6Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M7 6V4.5h6V6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LocationIcon = () => (
  <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 17s4-3.8 4-7.3A4 4 0 106 9.7C6 13.2 10 17 10 17Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx="10" cy="9" r="1.5" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

const BriefcaseIcon = () => (
  <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M5 6.5h10a1 1 0 011 1V15H4V7.5a1 1 0 011-1Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M8 6.5V5.25A1.25 1.25 0 019.25 4h1.5A1.25 1.25 0 0112 5.25V6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M4 10.25h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const ArrowIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M4 10h11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="m11 6 4 4-4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function Careers() {
  const { user } = useAuthStore();
  const currentUserId = user?.id || user?._id || null;
  const [jobs, setJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('All');
  const [filterLocation, setFilterLocation] = useState('All');
  const [departments, setDepartments] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [pendingJob, setPendingJob] = useState(null);
  const [employeeBlockMessage, setEmployeeBlockMessage] = useState('');
  const [appliedJobIds, setAppliedJobIds] = useState([]);

  useEffect(() => {
    fetchJobs();
  }, []);

  useEffect(() => {
    if (currentUserId && (user?.role === 'applicant' || user?.role === 'employee')) {
      fetchUserJobData();
    }
  }, [currentUserId, user?.role]);

  const fetchUserJobData = async () => {
    try {
      const appliedRes = await api.get('/applications/my');
      if (appliedRes.status === 200) {
        const applied = appliedRes.data.data || [];
        const ids = applied
          .map((application) => {
            if (typeof application.jobId === 'object' && application.jobId?._id) {
              return String(application.jobId._id);
            }
            if (typeof application.jobId === 'string') {
              return String(application.jobId);
            }
            return null;
          })
          .filter(Boolean);
        setAppliedJobIds(ids);
      }
    } catch (err) {
      // Silent fail
    }
  };

  const fetchJobs = async () => {
    try {
      setIsLoading(true);
      setError('');
      const response = await api.get('/jobs?status=active');
      const jobList = response.data?.data || [];
      const visibleJobs = jobList.filter((job) => {
        const totalSlots = Number(job?.slots) || 0;
        const filledSlots = Number(job?.slotsFilled) || 0;
        return totalSlots > 0 && filledSlots < totalSlots;
      });
      setJobs(visibleJobs);

      const uniqueDepartments = [...new Set(visibleJobs.map((job) => job.department).filter(Boolean))];
      const uniqueLocations = [...new Set(visibleJobs.map((job) => job.country).filter(Boolean))];
      setDepartments(uniqueDepartments);
      setLocations(uniqueLocations);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load jobs');
      setJobs([]);
      setDepartments([]);
      setLocations([]);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredJobs = jobs.filter((job) => {
    const jobTitle = job.title || '';
    const matchSearch = jobTitle.toLowerCase().includes(search.toLowerCase());
    const matchDept = filterDept === 'All' || job.department === filterDept;
    const matchLocation = filterLocation === 'All' || job.country === filterLocation;
    return matchSearch && matchDept && matchLocation;
  });

  const handleAuthSuccess = () => {
    setAuthModalOpen(false);
    if (pendingJob) {
      setSelectedJob(pendingJob);
      setApplyModalOpen(true);
      setPendingJob(null);
    }
  };

  const handleApplySuccess = () => {
    setApplyModalOpen(false);
    if (selectedJob) {
      setAppliedJobIds((prev) => [...prev, String(selectedJob._id)]);
    }
    setSelectedJob(null);
    fetchUserJobData();
  };

  const selectedJobDetails = selectedJob
    ? [
        { label: selectedJob.department || 'General', icon: <DepartmentIcon /> },
        { label: selectedJob.country || 'Multiple Locations', icon: <LocationIcon /> },
        { label: `${selectedJob.slots} slot${selectedJob.slots !== 1 ? 's' : ''}`, icon: <BriefcaseIcon /> },
      ]
    : [];

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900">
      <section className="px-3 pt-3 sm:px-4 sm:pt-4">
        <div className="relative overflow-hidden rounded-[14px] bg-brand-primary text-white shadow-[0_18px_50px_rgba(11,45,74,0.18)]">
          <div className="absolute inset-0">
            <img src={heroImage} alt="Madison 88 careers" className="h-full w-full object-cover opacity-25" loading="eager" />
            <div className="absolute inset-0 bg-gradient-to-r from-brand-primary to-brand-primary/80" />
          </div>

          <div className="relative flex min-h-[300px] items-end justify-start px-6 py-8 sm:min-h-[340px] sm:px-7 sm:py-10">
            <div className="max-w-[520px]">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-white/50">
                Careers at Madison 88
              </p>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Careers at Madison 88</h1>
              <p className="mt-2 max-w-[420px] text-[12px] leading-5 text-white/70 sm:text-sm">
                Join a team of architects, curators, and digital builders shaping enterprise talent management.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="px-3 pt-4 sm:px-4 sm:pt-5">
        <div className="rounded-[12px] border border-slate-200 bg-white px-3 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.05)]">
          <div className="flex w-full items-end gap-2 overflow-x-auto">
            <div className="min-w-[240px] flex-[1.8]">
              <label className="sr-only" htmlFor="careers-search">Search</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <SearchIcon />
                </span>
                <input
                  id="careers-search"
                  type="text"
                  placeholder="Job title..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-10 rounded-[8px] border border-slate-200 bg-slate-100 pl-10 pr-4 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-brand-accent focus:ring-2 focus:ring-brand-accent/20"
                />
              </div>
            </div>

            <div className="min-w-[180px] flex-1">
              <label className="sr-only" htmlFor="careers-department">Department</label>
              <select
                id="careers-department"
                value={filterDept}
                onChange={(e) => setFilterDept(e.target.value)}
                className="w-full h-10 rounded-[8px] border border-slate-200 bg-slate-100 px-4 text-sm text-slate-700 outline-none focus:border-brand-accent focus:ring-2 focus:ring-brand-accent/20 appearance-none cursor-pointer"
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none'%3E%3Cpath d='M7 8l3 3 3-3' stroke='%23666' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`,
                  backgroundRepeat: 'no-repeat',
                  backgroundPosition: 'right 0.5rem center',
                  backgroundSize: '1.5em 1.5em',
                  paddingRight: '2.5rem',
                }}
              >
                <option value="All">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            <div className="min-w-[180px] flex-1">
              <label className="sr-only" htmlFor="careers-location">Location</label>
              <select
                id="careers-location"
                value={filterLocation}
                onChange={(e) => setFilterLocation(e.target.value)}
                className="w-full h-10 rounded-[8px] border border-slate-200 bg-slate-100 px-4 text-sm text-slate-700 outline-none focus:border-brand-accent focus:ring-2 focus:ring-brand-accent/20 appearance-none cursor-pointer"
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none'%3E%3Cpath d='M7 8l3 3 3-3' stroke='%23666' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`,
                  backgroundRepeat: 'no-repeat',
                  backgroundPosition: 'right 0.5rem center',
                  backgroundSize: '1.5em 1.5em',
                  paddingRight: '2.5rem',
                }}
              >
                <option value="All">All Locations</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            <div className="flex min-w-[210px] gap-2">
              <button
                type="button"
                onClick={fetchJobs}
                style={{ backgroundColor: '#1a3a5c', color: '#ffffff' }}
                className="inline-flex h-10 flex-1 items-center justify-center rounded-[8px] px-5 text-sm font-semibold transition-all hover:bg-brand-accent"
              >
                Filter
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterDept('All');
                  setFilterLocation('All');
                }}
                className="inline-flex h-10 flex-1 items-center justify-center rounded-[8px] border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="px-3 py-6 sm:px-4 sm:py-8">
        <div className="mx-auto max-w-[1100px]">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <LoadingSpinner />
            </div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-red-500">{error}</div>
          ) : filteredJobs.length === 0 ? (
            <div className="rounded-[14px] border border-slate-200 bg-white py-20 text-center shadow-[0_8px_24px_rgba(15,23,42,0.05)]">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <SearchIcon />
              </div>
              <p className="mb-2 text-2xl font-bold text-slate-900">No positions found</p>
              <p className="text-sm font-light text-slate-400">Try a different search or department filter</p>
            </div>
          ) : (
            <>
              <div className="mb-8 flex items-center justify-between">
                <p className="text-base font-bold text-slate-900">
                  {filteredJobs.length} Position{filteredJobs.length !== 1 ? 's' : ''} Available
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilterDept('All');
                    setFilterLocation('All');
                  }}
                  className="text-sm font-semibold text-slate-600 hover:text-brand-accent"
                >
                  Reset All
                </button>
              </div>

              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {filteredJobs.map((job) => {
                  const isSelected = selectedJob?._id === job._id;
                  return (
                    <article
                      key={job._id}
                      className={`flex flex-col rounded-lg border-2 bg-white p-5 transition-all ${isSelected ? 'border-brand-accent shadow-lg' : 'border-slate-200 shadow-sm hover:shadow-md'}`}
                    >
                      <div className="mb-4 flex items-start justify-between gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 flex-shrink-0">
                          <DepartmentIcon />
                        </div>
                        <span className="inline-flex items-center rounded-full border-2 border-brand-accent bg-blue-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-brand-accent">
                          Open
                        </span>
                      </div>

                      <h3 className="text-lg font-bold leading-6 text-slate-900 mb-2">{job.title}</h3>
                      <p className="text-sm leading-5 text-slate-700 mb-4 flex-grow">
                        {job.description ? job.description.slice(0, 100) : 'A full-time opening with growth opportunities.'}
                        {job.description && job.description.length > 100 ? '...' : ''}
                      </p>

                      <div className="mb-4 space-y-2 border-t border-slate-200 pt-3">
                        <div className="flex items-center gap-2 text-sm text-slate-700">
                          <DepartmentIcon />
                          <span className="font-medium">{job.department || 'General'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-slate-700">
                          <LocationIcon />
                          <span className="font-medium">{job.country || 'Multiple Locations'}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        style={{ backgroundColor: '#1a3a5c', color: '#ffffff' }}
                        className="mt-auto inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-all bg-brand-primary text-white hover:bg-brand-accent"
                      >
                        <span>View Details</span>
                        <span>→</span>
                      </button>
                    </article>
                  );
                })}
              </div>

              {selectedJob ? (
                <div className="mt-10 rounded-lg border-2 border-slate-200 bg-white p-8 shadow-md">
                  <div className="mb-6 flex items-start justify-between gap-6">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-slate-600 mb-2">Job Details</p>
                      <h2 className="text-3xl font-bold text-slate-900 mb-2">{selectedJob.title}</h2>
                      <p className="text-lg font-semibold text-brand-accent">{selectedJob.department || 'General'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedJob(null)}
                      className="text-lg font-bold text-slate-500 hover:text-slate-700"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="mb-8 grid gap-4 sm:grid-cols-3 border-b border-slate-200 pb-6">
                    {selectedJobDetails.map((detail) => (
                      <div key={detail.label} className="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3">
                        <span className="text-slate-700 text-lg">{detail.icon}</span>
                        <span className="text-sm font-semibold text-slate-700">{detail.label}</span>
                      </div>
                    ))}
                  </div>

                  {selectedJob.description ? (
                    <div className="mb-8">
                      <h3 className="text-lg font-bold uppercase tracking-wider text-slate-900 mb-3">Description</h3>
                      <p className="text-base leading-7 text-slate-700">{selectedJob.description}</p>
                    </div>
                  ) : null}

                  {selectedJob.requirements && selectedJob.requirements.length > 0 ? (
                    <div className="mb-8">
                      <h3 className="text-lg font-bold uppercase tracking-wider text-slate-900 mb-4">Requirements</h3>
                      <ul className="space-y-2 list-disc pl-6">
                        {selectedJob.requirements.map((req, idx) => (
                          <li key={idx} className="text-base text-slate-700">{req}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-4 pt-6 border-t border-slate-200 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => {
                        const blockedAdminRoles = ['admin', 'super-admin', 'hr'];
                        if (user && blockedAdminRoles.includes(user.role)) return;
                        if (user?.role === 'employee') {
                          setEmployeeBlockMessage('You are already an employee. Contact HR for internal transfers.');
                          return;
                        }
                        if (!user) {
                          setPendingJob(selectedJob);
                          setAuthModalOpen(true);
                        } else {
                          setApplyModalOpen(true);
                        }
                      }}
                      style={{ backgroundColor: '#1a3a5c', color: '#ffffff' }}
                      className="flex-1 inline-flex h-14 items-center justify-center rounded-lg px-6 text-lg font-bold tracking-wide transition-all hover:opacity-90"
                    >
                      Apply Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedJob(null)}
                      className="inline-flex h-14 items-center justify-center rounded-lg border-2 border-slate-300 bg-white px-8 text-lg font-bold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>

      {authModalOpen ? (
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => {
            setAuthModalOpen(false);
            setPendingJob(null);
          }}
          onSuccess={handleAuthSuccess}
        />
      ) : null}

      {applyModalOpen ? (
        <ApplyModal
          isOpen={applyModalOpen}
          onClose={() => {
            setApplyModalOpen(false);
            setSelectedJob(null);
          }}
          job={selectedJob}
          alreadyApplied={selectedJob ? appliedJobIds.includes(String(selectedJob._id)) : false}
          onSuccess={handleApplySuccess}
        />
      ) : null}

      {employeeBlockMessage !== '' ? (
        <div className="fixed bottom-4 right-4 z-40 max-w-sm rounded-lg bg-yellow-600 px-4 py-3 text-sm text-white shadow-lg">
          {employeeBlockMessage}
          <button onClick={() => setEmployeeBlockMessage('')} className="ml-3 font-bold hover:opacity-70">
            ✕
          </button>
        </div>
      ) : null}
    </div>
  );
}
