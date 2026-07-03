import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Card, LoadingSpinner, PageHeader, PageSkeleton } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import {
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Upload,
  Calendar,
  User,
  Phone,
  GraduationCap,
  ShieldCheck,
  Droplets,
  PhoneCall,
  HeartPulse,
  Briefcase,
  ImageIcon,
  FileText,
  Landmark,
  X,
} from 'lucide-react';

const extractErrorMessage = (error) => {
  if (typeof error?.response?.data?.error === 'string') return error.response.data.error;
  if (typeof error?.response?.data?.message === 'string') return error.response.data.message;
  if (typeof error?.message === 'string') return error.message;
  return 'An error occurred';
};

const maskValue = (value) => {
  if (!value) return '—';
  const strVal = String(value);
  return strVal.length > 4 ? `****-${strVal.slice(-4)}` : '****-****';
};

const formatDisplayDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const getYearsOfService = (hireDateValue) => {
  if (!hireDateValue) return '—';
  const hireDate = new Date(hireDateValue);
  if (Number.isNaN(hireDate.getTime())) return '—';

  const today = new Date();
  let years = today.getFullYear() - hireDate.getFullYear();
  let months = today.getMonth() - hireDate.getMonth();
  let days = today.getDate() - hireDate.getDate();

  if (days < 0) {
    months--;
    const prevMonth = new Date(today.getFullYear(), today.getMonth(), 0);
    days += prevMonth.getDate();
  }
  if (months < 0) {
    years--;
    months += 12;
  }

  if (years === 0 && months === 0 && days === 0) return 'Less than 1 day';
  if (years === 0 && months === 0) return `${days} day${days !== 1 ? 's' : ''}`;
  if (years === 0) return `${months} mo ${days} d`;
  return `${years} yr${years !== 1 ? 's' : ''} ${months} mo ${days} d`;
};

export default function EmployeeProfile() {
  const { user } = useAuthStore();
  const { toast } = useToast();
  const [employee, setEmployee] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [revealedFields, setRevealedFields] = useState({});
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  const [isEditingPersonal, setIsEditingPersonal] = useState(false);
  const [personalForm, setPersonalForm] = useState({});
  const [isEditingContact, setIsEditingContact] = useState(false);
  const [contactForm, setContactForm] = useState({});
  const [isEditingEducation, setIsEditingEducation] = useState(false);
  const [educationForm, setEducationForm] = useState({});
  const [isEditingLicense, setIsEditingLicense] = useState(false);
  const [licenseForm, setLicenseForm] = useState([]);
  const [isEditingBloodType, setIsEditingBloodType] = useState(false);
  const [bloodTypeForm, setBloodTypeForm] = useState({});
  const [isEditingEmergency, setIsEditingEmergency] = useState(false);
  const [emergencyForm, setEmergencyForm] = useState({});
  const [isEditingHMO, setIsEditingHMO] = useState(false);
  const [hmoForm, setHmoForm] = useState({});
  const [isEditingGovIDs, setIsEditingGovIDs] = useState(false);
  const [govIDsForm, setGovIDsForm] = useState({});
  const [isEditingBankDetails, setIsEditingBankDetails] = useState(false);
  const [bankDetailsForm, setBankDetailsForm] = useState({});
  const [isSavingSection, setIsSavingSection] = useState('');
  const [isUploadingProfilePic, setIsUploadingProfilePic] = useState(false);
  const [isUploadingDocument, setIsUploadingDocument] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        setIsLoading(true);
        setError('');
        const response = await api.get(`/employees/${user?.id}`);
        setEmployee(response.data.data);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };
    loadProfile();
  }, [user?.id]);

  const startEditSection = (section) => {
    if (!employee) return;
    switch (section) {
      case 'personal':
        setPersonalForm({
          firstName: employee.personalInfo?.firstName || '',
          lastName: employee.personalInfo?.lastName || '',
          middleName: employee.personalInfo?.middleName || '',
          suffix: employee.personalInfo?.suffix || '',
          birthdate: employee.personalInfo?.dateOfBirth || '',
          gender: employee.personalInfo?.sex || '',
          civilStatus: employee.personalInfo?.civilStatus || '',
          religion: employee.personalInfo?.religion || '',
        });
        setIsEditingPersonal(true);
        break;
      case 'contact':
        setContactForm({
          personalEmail: employee.contactInfo?.personalEmail || '',
          companyEmail: employee.contactInfo?.companyEmail || '',
          mainPhone: employee.contactInfo?.mainPhone || employee.contactInfo?.mainContactNo || '',
          altPhone: employee.contactInfo?.altPhone || employee.contactInfo?.emergencyContactNo || '',
          addressLine: employee.contactInfo?.address?.addressLine || '',
          city: employee.contactInfo?.address?.city || '',
          province: employee.contactInfo?.address?.province || '',
          zipCode: employee.contactInfo?.address?.zipCode || '',
          country: employee.contactInfo?.address?.country || '',
        });
        setIsEditingContact(true);
        break;
      case 'education':
        setEducationForm({
          attainment: employee.education?.attainment || '',
          school: employee.education?.school || employee.education?.schoolName || '',
          degree: employee.education?.degree || employee.education?.course || '',
          yearStarted: employee.education?.yearGraduated ? employee.education.yearGraduated.split(' - ')[0] : '',
          yearEnded: employee.education?.yearGraduated ? employee.education.yearGraduated.split(' - ')[1] : '',
        });
        setIsEditingEducation(true);
        break;
      case 'license':
        setLicenseForm(employee.licenses || []);
        setIsEditingLicense(true);
        break;
      case 'bloodType':
        setBloodTypeForm({
          bloodType: employee.hmoInfo?.bloodType || '',
          bloodDonorConsent: employee.hmoInfo?.bloodDonationConsent || false,
        });
        setIsEditingBloodType(true);
        break;
      case 'emergency':
        setEmergencyForm({
          emergencyContactName: employee.emergencyContact?.name || '',
          emergencyContactRelationship: employee.emergencyContact?.relationship || '',
          emergencyContactPhone: employee.emergencyContact?.phone || employee.emergencyContact?.contact || '',
          emergencyContactAddress: employee.emergencyContact?.address?.addressLine || '',
        });
        setIsEditingEmergency(true);
        break;
      case 'hmo':
        setHmoForm({
          hmoProvider: employee.hmoInfo?.provider || '',
          hmoCardNumber: employee.hmoInfo?.cardNumber || '',
          hmoDependents: employee.hmoInfo?.dependents || [],
        });
        setIsEditingHMO(true);
        break;
      case 'govIDs':
        setGovIDsForm({
          ssn: employee.governmentIds?.ssn || '',
          tin: employee.governmentIds?.tin || '',
          philHealth: employee.governmentIds?.philhealth || employee.governmentIds?.philHealth || '',
          sss: employee.governmentIds?.sss || '',
          hdmf: employee.governmentIds?.pagIbig || employee.governmentIds?.hdmf || '',
        });
        setIsEditingGovIDs(true);
        break;
      case 'bankDetails':
        setBankDetailsForm({
          bankName: employee.payrollInfo?.bankName || '',
          accountNumber: employee.payrollInfo?.accountNumber || '',
          accountName: employee.payrollInfo?.accountName || '',
          accountType: employee.payrollInfo?.accountType || '',
          bankBranch: employee.payrollInfo?.bankBranch || '',
        });
        setIsEditingBankDetails(true);
        break;
      default:
        break;
    }
  };

  const cancelEdit = (section) => {
    switch (section) {
      case 'personal':      setIsEditingPersonal(false); break;
      case 'contact':       setIsEditingContact(false); break;
      case 'education':     setIsEditingEducation(false); break;
      case 'license':       setIsEditingLicense(false); break;
      case 'bloodType':     setIsEditingBloodType(false); break;
      case 'emergency':     setIsEditingEmergency(false); break;
      case 'hmo':           setIsEditingHMO(false); break;
      case 'govIDs':        setIsEditingGovIDs(false); break;
      case 'bankDetails':   setIsEditingBankDetails(false); break;
      default:              break;
    }
  };

  const saveSection = async (section, data) => {
    try {
      setIsSavingSection(section);
      const response = await api.patch(`/employees/${user?.id}`, data);
      setEmployee(response.data.data);
      toast({ type: 'success', message: `${section.charAt(0).toUpperCase() + section.slice(1)} updated successfully` });
      cancelEdit(section);
    } catch (err) {
      toast({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setIsSavingSection('');
    }
  };

  const handleProfilePicUpload = async (e) => {
    try {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        toast({ type: 'error', message: 'File size must be less than 2MB' });
        return;
      }
      setIsUploadingProfilePic(true);
      const formData = new FormData();
      formData.append('photo', file);
      const response = await api.post('/upload/profile-pic', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setEmployee((prev) => ({ ...prev, profilePicUrl: response.data.data.profilePicUrl }));
      toast({ type: 'success', message: 'Profile picture updated successfully' });
    } catch (err) {
      toast({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setIsUploadingProfilePic(false);
    }
  };

  const handleDocumentUpload = async (e) => {
    try {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        toast({ type: 'error', message: 'File size must be less than 2MB' });
        return;
      }
      setIsUploadingDocument(true);
      const formData = new FormData();
      formData.append('document', file);
      const response = await api.post('/upload/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setEmployee((prev) => ({
        ...prev,
        documents: [...(prev.documents || []), response.data.data.documentUrl],
      }));
      toast({ type: 'success', message: 'Document uploaded successfully' });
    } catch (err) {
      toast({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setIsUploadingDocument(false);
    }
  };

  const deleteDocument = async (docUrl) => {
    try {
      setEmployee((prev) => ({
        ...prev,
        documents: prev.documents?.filter((doc) => {
          const currentUrl = typeof doc === 'string'
            ? doc
            : (doc?.documentUrl || doc?.url || doc?.fileUrl || '');
          return currentUrl !== docUrl && doc !== docUrl;
        }) || [],
      }));
      toast({ type: 'success', message: 'Document removed' });
    } catch (err) {
      toast({ type: 'error', message: extractErrorMessage(err) });
    }
  };

  const handleChangePassword = async () => {
    try {
      if (!passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
        toast({ type: 'error', message: 'All password fields are required' });
        return;
      }
      if (passwordForm.newPassword !== passwordForm.confirmPassword) {
        toast({ type: 'error', message: 'New passwords do not match' });
        return;
      }
      if (passwordForm.newPassword.length < 8) {
        toast({ type: 'error', message: 'New password must be at least 8 characters' });
        return;
      }
      setPasswordLoading(true);
      await api.patch('/auth/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      toast({ type: 'success', message: 'Password changed successfully' });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setShowPasswordSection(false);
    } catch (err) {
      toast({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setPasswordLoading(false);
    }
  };

  if (isLoading) return <PageSkeleton variant="profile" />;

  const isAdmin = user?.role === 'admin' || user?.role === 'super-admin';

  const profile = employee || {};
  const initials =
    (employee?.personalInfo?.firstName?.[0] || employee?.firstName?.[0] || 'E') +
    (employee?.personalInfo?.lastName?.[0] || employee?.lastName?.[0] || '');

  const profileFieldValues = [
    employee?.personalInfo?.firstName,
    employee?.personalInfo?.lastName,
    employee?.personalInfo?.dateOfBirth,
    employee?.personalInfo?.sex,
    employee?.contactInfo?.personalEmail,
    employee?.contactInfo?.mainPhone || employee?.contactInfo?.mainContactNo,
    employee?.contactInfo?.address?.addressLine,
    employee?.employmentInfo?.department,
    employee?.employmentInfo?.position,
    employee?.employmentInfo?.employeeId,
    employee?.employmentInfo?.hireDate,
  ];
  const filledCount = profileFieldValues.filter(Boolean).length;
  const completion = Math.round((filledCount / profileFieldValues.length) * 100) || 0;

  const yearsOfService = getYearsOfService(employee?.employmentInfo?.hireDate || employee?.hireDate);

  const labelClass = 'text-[11px] font-semibold uppercase tracking-widest text-gray-400 mb-0.5';
  const valueClass = 'text-[13px] text-gray-800 font-medium';
  const sectionHeaderButtonClass =
    'text-[12px] text-brand-accent border border-gray-200 rounded-md px-3 h-[28px] bg-white hover:bg-blue-50 transition-colors';

  const inputClass =
    'w-full px-3 py-2 text-[13px] border border-gray-200 rounded-md bg-white text-gray-800 outline-none focus:border-brand-accent focus:ring-2 focus:ring-[#185FA5]/10';

  // Reusable drawer field label
  const drawerLabelClass = 'text-[11px] font-medium text-gray-400 uppercase tracking-wider';

  // Reusable section divider inside drawers
  const DrawerDivider = ({ label }) => (
    <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wider pb-2 border-b border-gray-100">
      {label}
    </p>
  );

  const renderDrawerShell = (section, IconComp, title, content) => {
    const closeSection = () => {
      if (section === 'password') setShowPasswordSection(false);
      else cancelEdit(section);
    };
    return (
      <>
        <div className="fixed inset-0 bg-black/25 z-30" onClick={closeSection} />
        <div className="fixed right-0 top-0 h-full w-[380px] bg-white z-40 flex flex-col border-l border-gray-100">
          <div className="px-5 py-4 border-b flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <IconComp size={16} className="text-brand-accent flex-shrink-0" />
              <h2 className="text-[14px] font-medium text-gray-800">{title}</h2>
            </div>
            <button
              onClick={closeSection}
              className="w-7 h-7 flex items-center justify-center rounded-md bg-gray-100 text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition-colors"
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
            {content}
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="w-full min-h-screen bg-gray-50">
      <div className="w-full px-5 py-5 flex flex-col gap-4">
        <PageHeader title="My Profile" subtitle="Manage your personal and employment information" />

        {/* Hero card */}
        <Card className="bg-brand-primary text-white border-0 shadow-md overflow-hidden">
          <div className="flex items-center justify-between gap-6 p-6 min-h-[140px]">
            <div className="flex items-center gap-6 flex-1">
              <div className="w-16 h-16 rounded-full bg-white/20 border-2 border-white/30 flex items-center justify-center text-2xl font-bold text-white flex-shrink-0">
                {initials}
              </div>
              <div className="flex-1">
                <div className="text-2xl font-bold text-white">
                  {profile?.personalInfo?.firstName || profile?.firstName || ''}{' '}
                  {profile?.personalInfo?.lastName || profile?.lastName || ''}
                </div>
                <div className="text-sm text-white/75 mt-1">
                  {profile?.employmentInfo?.position || profile?.position || '—'} ·{' '}
                  {profile?.employmentInfo?.department || profile?.department || '—'}
                </div>
                <div className="mt-3 flex items-center gap-3 text-xs text-white/60">
                  <div className="flex items-center gap-2 font-medium">
                    <Calendar className="w-4 h-4" />
                    <span>
                      Hired{' '}
                      {profile?.employmentInfo?.hireDate
                        ? new Date(profile.employmentInfo.hireDate).toLocaleDateString()
                        : '—'}
                    </span>
                  </div>
                  <span>•</span>
                  <span>{yearsOfService}</span>
                  <span>•</span>
                  <span>{profile?.employmentInfo?.employeeId || profile?.employeeId || '—'}</span>
                </div>
              </div>
            </div>
            <span className="px-4 py-1.5 rounded-full bg-white/20 text-white border border-white/30 text-xs font-semibold flex-shrink-0 whitespace-nowrap">
              {profile?.employmentInfo?.classification || profile?.classification || 'Regular'} Employee
            </span>
          </div>
          <div className="bg-white/10 rounded-b-xl px-6 py-3 flex items-center gap-4">
            <div className="text-xs text-white/70 whitespace-nowrap">Profile completion</div>
            <div className="flex-1 bg-white/20 rounded-full h-1.5 overflow-hidden">
              <div
                className="h-1.5 bg-white rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, completion)}%` }}
              />
            </div>
            <div className="text-sm font-bold text-white">{completion}%</div>
          </div>
        </Card>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* ── Section 1: Personal Info ── */}
        <Card className="border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <User size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Personal Information</h2>
            </div>
            {!isEditingPersonal && (
              <button onClick={() => startEditSection('personal')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingPersonal
            ? renderDrawerShell('personal', User, 'Personal information', (
                <div className="flex flex-col gap-4">
                  <DrawerDivider label="Name" />
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>First name</label>
                      <input type="text" placeholder="First Name" value={personalForm.firstName}
                        onChange={(e) => setPersonalForm({ ...personalForm, firstName: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Last name</label>
                      <input type="text" placeholder="Last Name" value={personalForm.lastName}
                        onChange={(e) => setPersonalForm({ ...personalForm, lastName: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Middle name</label>
                      <input type="text" placeholder="Middle Name" value={personalForm.middleName}
                        onChange={(e) => setPersonalForm({ ...personalForm, middleName: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Suffix</label>
                      <input type="text" placeholder="Suffix" value={personalForm.suffix}
                        onChange={(e) => setPersonalForm({ ...personalForm, suffix: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <DrawerDivider label="Details" />
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Birthdate</label>
                      <input type="date" value={personalForm.birthdate}
                        onChange={(e) => setPersonalForm({ ...personalForm, birthdate: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Gender</label>
                      <select value={personalForm.gender}
                        onChange={(e) => setPersonalForm({ ...personalForm, gender: e.target.value })}
                        className={inputClass}>
                        <option value="">Select Gender</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Civil status</label>
                      <select value={personalForm.civilStatus}
                        onChange={(e) => setPersonalForm({ ...personalForm, civilStatus: e.target.value })}
                        className={inputClass}>
                        <option value="">Select Civil Status</option>
                        <option value="Single">Single</option>
                        <option value="Married">Married</option>
                        <option value="Widowed">Widowed</option>
                        <option value="Separated">Separated</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Religion</label>
                      <input type="text" placeholder="Religion" value={personalForm.religion}
                        onChange={(e) => setPersonalForm({ ...personalForm, religion: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('personal', {
                          personalInfo: {
                            firstName: personalForm.firstName,
                            lastName: personalForm.lastName,
                            middleName: personalForm.middleName,
                            suffix: personalForm.suffix,
                            dateOfBirth: personalForm.birthdate,
                            sex: personalForm.gender,
                            civilStatus: personalForm.civilStatus,
                            religion: personalForm.religion,
                          },
                        })
                      }
                      disabled={isSavingSection === 'personal'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'personal' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('personal')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 grid grid-cols-2 gap-x-8 gap-y-4">
                {[
                  { label: 'First Name',   value: employee?.personalInfo?.firstName },
                  { label: 'Last Name',    value: employee?.personalInfo?.lastName },
                  { label: 'Middle Name',  value: employee?.personalInfo?.middleName },
                  { label: 'Suffix',       value: employee?.personalInfo?.suffix },
                  { label: 'Birthdate',    value: employee?.personalInfo?.dateOfBirth
                      ? new Date(employee.personalInfo.dateOfBirth).toLocaleDateString() : null },
                  { label: 'Gender',       value: employee?.personalInfo?.sex },
                  { label: 'Civil Status', value: employee?.personalInfo?.civilStatus },
                  { label: 'Religion',     value: employee?.personalInfo?.religion },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <p className={labelClass}>{label}</p>
                    <p className={valueClass}>{value || '—'}</p>
                  </div>
                ))}
              </div>
            )}
        </Card>

        {/* ── Section 2: Contact ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Phone size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Contact Information</h2>
            </div>
            {!isEditingContact && (
              <button onClick={() => startEditSection('contact')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingContact
            ? renderDrawerShell('contact', Phone, 'Contact information', (
                <div className="flex flex-col gap-4">
                  <DrawerDivider label="Email" />
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Personal email</label>
                    <input type="email" placeholder="Personal Email" value={contactForm.personalEmail}
                      onChange={(e) => setContactForm({ ...contactForm, personalEmail: e.target.value })}
                      className={inputClass} />
                  </div>
                  <DrawerDivider label="Phone" />
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Main phone</label>
                      <input type="tel" placeholder="Main Phone" value={contactForm.mainPhone}
                        onChange={(e) => setContactForm({ ...contactForm, mainPhone: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Alt phone</label>
                      <input type="tel" placeholder="Alt Phone" value={contactForm.altPhone}
                        onChange={(e) => setContactForm({ ...contactForm, altPhone: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <DrawerDivider label="Address" />
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Street address</label>
                    <textarea placeholder="Address" value={contactForm.addressLine} rows={3}
                      onChange={(e) => setContactForm({ ...contactForm, addressLine: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>City</label>
                      <input type="text" placeholder="City" value={contactForm.city}
                        onChange={(e) => setContactForm({ ...contactForm, city: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Province</label>
                      <input type="text" placeholder="Province" value={contactForm.province}
                        onChange={(e) => setContactForm({ ...contactForm, province: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>ZIP code</label>
                      <input type="text" placeholder="ZIP Code" value={contactForm.zipCode}
                        onChange={(e) => setContactForm({ ...contactForm, zipCode: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Country</label>
                      <input type="text" placeholder="Country" value={contactForm.country}
                        onChange={(e) => setContactForm({ ...contactForm, country: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('contact', {
                          contactInfo: {
                            personalEmail: contactForm.personalEmail,
                            companyEmail: contactForm.companyEmail,
                            mainContactNo: contactForm.mainPhone,
                            emergencyContactNo: contactForm.altPhone,
                            address: {
                              addressLine: contactForm.addressLine,
                              city: contactForm.city,
                              province: contactForm.province,
                              zipCode: contactForm.zipCode,
                              country: contactForm.country,
                            },
                          },
                        })
                      }
                      disabled={isSavingSection === 'contact'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'contact' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('contact')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 space-y-4">
                <div>
                  <p className={labelClass}>Personal Email</p>
                  <p className={valueClass}>{employee?.contactInfo?.personalEmail || '—'}</p>
                </div>
                <div>
                  <p className={labelClass}>Company Email (Admin-Set)</p>
                  <p className={valueClass}>{employee?.contactInfo?.companyEmail || employee?.email || '—'}</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className={labelClass}>Main Phone</p>
                    <p className={valueClass}>{employee?.contactInfo?.mainPhone || employee?.contactInfo?.mainContactNo || '—'}</p>
                  </div>
                  <div>
                    <p className={labelClass}>Emergency Phone</p>
                    <p className={valueClass}>{employee?.contactInfo?.altPhone || employee?.contactInfo?.emergencyContactNo || '—'}</p>
                  </div>
                </div>
                <div>
                  <p className={labelClass}>Address</p>
                  <p className={valueClass}>{employee?.contactInfo?.address?.addressLine || '—'}</p>
                </div>
              </div>
            )}
        </Card>

        {/* ── Section 3: Education ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <GraduationCap size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Education</h2>
            </div>
            {!isEditingEducation && (
              <button onClick={() => startEditSection('education')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingEducation
            ? renderDrawerShell('education', GraduationCap, 'Education', (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Attainment</label>
                    <select value={educationForm.attainment}
                      onChange={(e) => setEducationForm({ ...educationForm, attainment: e.target.value })}
                      className={inputClass}>
                      <option value="">Select Attainment</option>
                      <option value="High School">High School</option>
                      <option value="Vocational">Vocational</option>
                      <option value="Associate">Associate</option>
                      <option value="Bachelor's">Bachelor's</option>
                      <option value="Master's">Master's</option>
                      <option value="Doctoral">Doctoral</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>School / University</label>
                    <input type="text" placeholder="School/University" value={educationForm.school}
                      onChange={(e) => setEducationForm({ ...educationForm, school: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Degree</label>
                    <input type="text" placeholder="Degree" value={educationForm.degree}
                      onChange={(e) => setEducationForm({ ...educationForm, degree: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Year started</label>
                      <input type="number" placeholder="Year Started" value={educationForm.yearStarted}
                        onChange={(e) => setEducationForm({ ...educationForm, yearStarted: e.target.value })}
                        className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>Year ended</label>
                      <input type="number" placeholder="Year Ended" value={educationForm.yearEnded}
                        onChange={(e) => setEducationForm({ ...educationForm, yearEnded: e.target.value })}
                        className={inputClass} />
                    </div>
                  </div>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() => {
                        if (!educationForm.attainment || !educationForm.school || !educationForm.degree) {
                          toast({ type: 'error', message: 'Please fill in all required education fields' });
                          return;
                        }
                        const yearGrad =
                          educationForm.yearStarted && educationForm.yearEnded
                            ? `${educationForm.yearStarted} - ${educationForm.yearEnded}`
                            : '';
                        saveSection('education', {
                          education: {
                            attainment: educationForm.attainment,
                            schoolName: educationForm.school,
                            course: educationForm.degree,
                            yearGraduated: yearGrad,
                          },
                        });
                      }}
                      disabled={isSavingSection === 'education'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'education' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('education')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 grid grid-cols-2 gap-x-8 gap-y-4">
                {[
                  { label: 'Attainment',     value: employee?.education?.attainment },
                  { label: 'School',         value: employee?.education?.school || employee?.education?.schoolName },
                  { label: 'Degree',         value: employee?.education?.degree || employee?.education?.course },
                  { label: 'Year Graduated', value: employee?.education?.yearGraduated },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <p className={labelClass}>{label}</p>
                    <p className={valueClass}>{value || '—'}</p>
                  </div>
                ))}
              </div>
            )}
        </Card>

        {/* ── Section 4: Licenses ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Licenses</h2>
            </div>
            {!isEditingLicense && (
              <button onClick={() => startEditSection('license')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingLicense
            ? renderDrawerShell('license', FileText, 'Licenses', (
                <div className="flex flex-col gap-4">
                  {licenseForm.map((lic, idx) => (
                    <div key={idx} className="flex gap-2 items-end">
                      <div className="flex flex-col gap-1 flex-1">
                        <label className={drawerLabelClass}>License name</label>
                        <input type="text" placeholder="License Name" value={lic.name}
                          onChange={(e) => {
                            const next = [...licenseForm];
                            next[idx].name = e.target.value;
                            setLicenseForm(next);
                          }}
                          className={inputClass} />
                      </div>
                      <div className="flex flex-col gap-1 flex-1">
                        <label className={drawerLabelClass}>Date obtained</label>
                        <input type="date" value={lic.dateObtained}
                          onChange={(e) => {
                            const next = [...licenseForm];
                            next[idx].dateObtained = e.target.value;
                            setLicenseForm(next);
                          }}
                          className={inputClass} />
                      </div>
                      <button onClick={() => setLicenseForm(licenseForm.filter((_, i) => i !== idx))}
                        className="p-2 bg-red-50 text-red-600 rounded hover:bg-red-100 mb-0.5">
                        <Trash2 size={18} />
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => setLicenseForm([...licenseForm, { name: '', dateObtained: '' }])}
                    className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
                  >
                    <Plus size={18} /> Add License
                  </button>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button onClick={() => saveSection('license', { licenses: licenseForm })}
                      disabled={isSavingSection === 'license'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50">
                      {isSavingSection === 'license' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('license')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 flex flex-col gap-4">
                {employee?.licenses?.length > 0
                  ? employee.licenses.map((lic, idx) => (
                      <div key={idx} className="flex justify-between">
                        <div>
                          <p className={valueClass}>{lic.name}</p>
                          <p className="text-sm text-gray-600">
                            {lic.dateObtained ? new Date(lic.dateObtained).toLocaleDateString() : '—'}
                          </p>
                        </div>
                      </div>
                    ))
                  : <p className="text-gray-500">No licenses added</p>}
              </div>
            )}
        </Card>

        {/* ── Section 5: Blood Type ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Droplets size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Blood Type</h2>
            </div>
            {!isEditingBloodType && (
              <button onClick={() => startEditSection('bloodType')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingBloodType
            ? renderDrawerShell('bloodType', Droplets, 'Blood type', (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Blood type</label>
                    <select value={bloodTypeForm.bloodType}
                      onChange={(e) => setBloodTypeForm({ ...bloodTypeForm, bloodType: e.target.value })}
                      className={inputClass}>
                      <option value="">Select Blood Type</option>
                      {['A+','A-','B+','B-','O+','O-','AB+','AB-'].map((bt) => (
                        <option key={bt} value={bt}>{bt}</option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={bloodTypeForm.bloodDonorConsent || false}
                      onChange={(e) => setBloodTypeForm({ ...bloodTypeForm, bloodDonorConsent: e.target.checked })}
                      className="w-4 h-4 border border-gray-300 rounded focus:ring-2 focus:ring-brand-accent" />
                    <span className="text-gray-700">Blood Donor Consent</span>
                  </label>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('bloodType', {
                          hmoInfo: {
                            bloodType: bloodTypeForm.bloodType,
                            bloodDonationConsent: bloodTypeForm.bloodDonorConsent,
                          },
                        })
                      }
                      disabled={isSavingSection === 'bloodType'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'bloodType' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('bloodType')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 flex flex-col gap-4">
                <div>
                  <p className={labelClass}>Blood Type</p>
                  <p className={valueClass}>{employee?.hmoInfo?.bloodType || '—'}</p>
                </div>
                <div>
                  <p className={labelClass}>Blood Donor Consent</p>
                  <p className={valueClass}>{employee?.hmoInfo?.bloodDonationConsent ? 'Yes' : 'No'}</p>
                </div>
              </div>
            )}
        </Card>

        {/* ── Section 6: Emergency Contact ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <PhoneCall size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Emergency Contact</h2>
            </div>
            {!isEditingEmergency && (
              <button onClick={() => startEditSection('emergency')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingEmergency
            ? renderDrawerShell('emergency', PhoneCall, 'Emergency contact', (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Full name</label>
                    <input type="text" placeholder="Full Name" value={emergencyForm.emergencyContactName}
                      onChange={(e) => setEmergencyForm({ ...emergencyForm, emergencyContactName: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Relationship</label>
                    <input type="text" placeholder="Relationship" value={emergencyForm.emergencyContactRelationship}
                      onChange={(e) => setEmergencyForm({ ...emergencyForm, emergencyContactRelationship: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Phone</label>
                    <input type="tel" placeholder="Phone" value={emergencyForm.emergencyContactPhone}
                      onChange={(e) => setEmergencyForm({ ...emergencyForm, emergencyContactPhone: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Address</label>
                    <textarea placeholder="Address" value={emergencyForm.emergencyContactAddress} rows={3}
                      onChange={(e) => setEmergencyForm({ ...emergencyForm, emergencyContactAddress: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('emergency', {
                          emergencyContact: {
                            name: emergencyForm.emergencyContactName,
                            relationship: emergencyForm.emergencyContactRelationship,
                            contact: emergencyForm.emergencyContactPhone,
                            address: { addressLine: emergencyForm.emergencyContactAddress },
                          },
                        })
                      }
                      disabled={isSavingSection === 'emergency'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'emergency' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('emergency')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 grid grid-cols-2 gap-x-8 gap-y-4">
                {[
                  { label: 'Name',         value: employee?.emergencyContact?.name },
                  { label: 'Relationship', value: employee?.emergencyContact?.relationship },
                  { label: 'Phone',        value: employee?.emergencyContact?.contact },
                  { label: 'Address',      value: employee?.emergencyContact?.address?.addressLine },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <p className={labelClass}>{label}</p>
                    <p className={valueClass}>{value || '—'}</p>
                  </div>
                ))}
              </div>
            )}
        </Card>

        {/* ── Section 7: HMO ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <HeartPulse size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">HMO Information</h2>
            </div>
            {!isEditingHMO && (
              <button onClick={() => startEditSection('hmo')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingHMO
            ? renderDrawerShell('hmo', HeartPulse, 'HMO / Medical', (
                <div className="flex flex-col gap-4">
                  <DrawerDivider label="Coverage" />
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Provider</label>
                    <input type="text" placeholder="Provider" value={hmoForm.hmoProvider}
                      onChange={(e) => setHmoForm({ ...hmoForm, hmoProvider: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Card number</label>
                    <input type="text" placeholder="Card Number" value={hmoForm.hmoCardNumber}
                      onChange={(e) => setHmoForm({ ...hmoForm, hmoCardNumber: e.target.value })}
                      className={inputClass} />
                  </div>
                  <DrawerDivider label="Dependents" />
                  <div>
                    {hmoForm.hmoDependents?.map((dep, idx) => (
                      <div key={idx} className="flex gap-2 items-end mb-2">
                        <div className="flex flex-col gap-1 flex-1">
                          <label className={drawerLabelClass}>Dependent name</label>
                          <input type="text" placeholder="Dependent Name" value={dep.name}
                            onChange={(e) => {
                              const next = [...(hmoForm.hmoDependents || [])];
                              next[idx].name = e.target.value;
                              setHmoForm({ ...hmoForm, hmoDependents: next });
                            }}
                            className={inputClass} />
                        </div>
                        <div className="flex flex-col gap-1 flex-1">
                          <label className={drawerLabelClass}>Relationship</label>
                          <input type="text" placeholder="Relationship" value={dep.relationship}
                            onChange={(e) => {
                              const next = [...(hmoForm.hmoDependents || [])];
                              next[idx].relationship = e.target.value;
                              setHmoForm({ ...hmoForm, hmoDependents: next });
                            }}
                            className={inputClass} />
                        </div>
                        <button
                          onClick={() =>
                            setHmoForm({
                              ...hmoForm,
                              hmoDependents: hmoForm.hmoDependents.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-2 bg-red-50 text-red-600 rounded hover:bg-red-100 mb-0.5"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() =>
                        setHmoForm({
                          ...hmoForm,
                          hmoDependents: [...(hmoForm.hmoDependents || []), { name: '', relationship: '' }],
                        })
                      }
                      className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 mt-2"
                    >
                      <Plus size={18} /> Add Dependent
                    </button>
                  </div>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('hmo', {
                          hmoInfo: {
                            provider: hmoForm.hmoProvider,
                            cardNumber: hmoForm.hmoCardNumber,
                            dependents: hmoForm.hmoDependents,
                          },
                        })
                      }
                      disabled={isSavingSection === 'hmo'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'hmo' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('hmo')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 space-y-4">
                <div>
                  <p className={labelClass}>Provider</p>
                  <p className={valueClass}>{employee?.hmoInfo?.provider || '—'}</p>
                </div>
                <div>
                  <p className={labelClass}>Card Number</p>
                  <p className={valueClass}>{employee?.hmoInfo?.cardNumber || '—'}</p>
                </div>
                <div>
                  <p className={labelClass}>Dependents</p>
                  {employee?.hmoInfo?.dependents?.length > 0
                    ? (
                      <div className="space-y-1">
                        {employee.hmoInfo.dependents.map((dep, idx) => (
                          <p key={idx} className={valueClass}>{dep.name} ({dep.relationship})</p>
                        ))}
                      </div>
                    )
                    : <p className="text-gray-500">No dependents</p>}
                </div>
              </div>
            )}
        </Card>

        {/* ── Section 8: Government IDs ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Government IDs</h2>
            </div>
            {!isEditingGovIDs && (
              <button onClick={() => startEditSection('govIDs')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingGovIDs
            ? renderDrawerShell('govIDs', Landmark, 'Government IDs', (
                <div className="flex flex-col gap-4">
                  {[
                    { key: 'ssn',        placeholder: 'SSN',           label: 'SSN' },
                    { key: 'tin',        placeholder: 'TIN',           label: 'TIN' },
                    { key: 'philHealth', placeholder: 'PhilHealth',    label: 'PhilHealth' },
                    { key: 'sss',        placeholder: 'SSS',           label: 'SSS' },
                    { key: 'hdmf',       placeholder: 'HDMF / PAG-IBIG', label: 'HDMF / PAG-IBIG' },
                  ].map(({ key, placeholder, label }) => (
                    <div key={key} className="flex flex-col gap-1">
                      <label className={drawerLabelClass}>{label}</label>
                      <input type="text" placeholder={placeholder} value={govIDsForm[key]}
                        onChange={(e) => setGovIDsForm({ ...govIDsForm, [key]: e.target.value })}
                        className={inputClass} />
                    </div>
                  ))}
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('govIDs', {
                          governmentIds: {
                            ssn: govIDsForm.ssn,
                            tin: govIDsForm.tin,
                            philhealth: govIDsForm.philHealth,
                            sss: govIDsForm.sss,
                            pagIbig: govIDsForm.hdmf,
                          },
                        })
                      }
                      disabled={isSavingSection === 'govIDs'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'govIDs' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('govIDs')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 flex flex-col gap-3">
                {[
                  { key: 'ssn',      label: 'Social Security' },
                  { key: 'tin',      label: 'TIN' },
                  { key: 'philhealth', label: 'PhilHealth' },
                  { key: 'sss',      label: 'SSS' },
                  { key: 'pagIbig',  label: 'PAG-IBIG' },
                ].map((field) => (
                  <div key={field.key} className="flex items-center justify-between">
                    <div>
                      <p className={labelClass}>{field.label}</p>
                      <p className={valueClass}>
                        {revealedFields[field.key] || isAdmin
                          ? employee?.governmentIds?.[field.key] || '—'
                          : maskValue(employee?.governmentIds?.[field.key])}
                      </p>
                    </div>
                    {!isAdmin && (
                      <button
                        onClick={() =>
                          setRevealedFields({ ...revealedFields, [field.key]: !revealedFields[field.key] })
                        }
                        className="p-2 text-gray-400 hover:text-gray-700"
                        aria-label={revealedFields[field.key] ? 'Hide value' : 'Show value'}
                      >
                        {revealedFields[field.key] ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
        </Card>

        {/* ── Section 9: Employment Info (read-only) ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
            <Briefcase size={18} className="text-brand-accent" />
            <h2 className="text-base font-semibold text-gray-900">Employment Information</h2>
          </div>
          <div className="px-5 py-4 grid grid-cols-2 gap-x-8 gap-y-4">
            {[
              { label: 'Department',      value: employee?.employmentInfo?.department },
              { label: 'Position',        value: employee?.employmentInfo?.position },
              { label: 'Classification',  value: employee?.employmentInfo?.classification },
              { label: 'Role',            value: employee?.role
                  ? employee.role.charAt(0).toUpperCase() + employee.role.slice(1) : null },
              { label: 'Hire Date',       value: formatDisplayDate(employee?.employmentInfo?.hireDate) },
              { label: 'Years of Service',value: getYearsOfService(employee?.employmentInfo?.hireDate || employee?.hireDate) },
            ].map(({ label, value }) => (
              <div key={label}>
                <p className={labelClass}>{label}</p>
                <p className={valueClass}>{value || '—'}</p>
              </div>
            ))}
          </div>
        </Card>

        {/* ── Section 10: Profile Picture ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
            <ImageIcon size={18} className="text-brand-accent" />
            <h2 className="text-base font-semibold text-gray-900">Profile Picture</h2>
          </div>
          <div className="px-5 py-4 flex flex-col items-center">
            <img
              src={employee?.profilePicUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.name || 'user'}`}
              alt="Profile"
              className="w-32 h-32 rounded-full border-4 border-gray-200 object-cover"
              loading="lazy"
            />
            <label className="mt-4 px-4 py-2 bg-brand-accent text-white rounded hover:bg-brand-primary cursor-pointer">
              {isUploadingProfilePic ? 'Uploading...' : 'Change Picture'}
              <input type="file" accept="image/jpeg,image/png" onChange={handleProfilePicUpload}
                disabled={isUploadingProfilePic} className="hidden" />
            </label>
            <p className="text-sm text-gray-500 mt-2">Max 2MB, JPEG or PNG only</p>
          </div>
        </Card>

        {/* ── Section 11: Documents ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Documents</h2>
            </div>
            <label className="px-3 py-1 text-sm bg-info-bg text-brand-accent rounded hover:bg-blue-100 cursor-pointer flex items-center gap-2">
              <Upload size={16} />
              {isUploadingDocument ? 'Uploading...' : 'Upload'}
              <input type="file" onChange={handleDocumentUpload} disabled={isUploadingDocument} className="hidden" />
            </label>
          </div>

          <div className="px-5 py-4 flex flex-col gap-2">
            {employee?.documents?.length > 0
              ? employee.documents.map((doc, idx) => {
                  const docUrl = typeof doc === 'string'
                    ? doc
                    : (doc?.documentUrl || doc?.url || doc?.fileUrl || '');
                  const docName = typeof doc === 'string'
                    ? (doc.split('/').pop() || 'Document')
                    : (doc?.name || doc?.fileName || doc?.filename || docUrl.split('/').pop() || 'Document');
                  const ext = (docUrl || docName).split('.').pop()?.toLowerCase();
                  const extLabel = { pdf: 'PDF', png: 'IMG', jpg: 'IMG', jpeg: 'IMG', jfif: 'IMG', webp: 'IMG' }[ext] || 'DOC';
                  const typeLabel = { pdf: 'PDF Document', png: 'PNG Image', jpg: 'JPEG Image', jpeg: 'JPEG Image',
                    jfif: 'Image', webp: 'WebP Image', doc: 'Word Document', docx: 'Word Document' }[ext] || `${ext?.toUpperCase() || ''} File`;

                  let displayName = 'Document';
                  try {
                    const filename = docName.split('/').pop() || docName;
                    const decoded = decodeURIComponent(filename);
                    const noTimestamp = decoded.replace(/^\d+[-_]/, '');
                    const noExt = noTimestamp.replace(/\.[^/.]+$/, '');
                    const spaced = noExt.replace(/[-_%]/g, ' ').replace(/\s+/g, ' ').trim();
                    const clean = spaced.replace(/\s\d{2}\s/g, ' ').trim();
                    displayName = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Document';
                  } catch { displayName = docName || 'Document'; }

                  return (
                    <div key={docUrl || idx}
                      className="flex items-center justify-between px-3 py-2.5 border border-gray-200 rounded-md bg-white hover:bg-gray-50 transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded bg-brand-primary/10 flex items-center justify-center flex-shrink-0">
                          <span className="text-[10px] font-bold text-brand-primary">{extLabel}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">{displayName}</p>
                          <p className="text-xs text-gray-400">{typeLabel}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                        {docUrl && (
                          <a href={docUrl} target="_blank" rel="noreferrer"
                            className="text-xs text-brand-primary hover:underline">
                            View
                          </a>
                        )}
                        <button onClick={() => deleteDocument(docUrl || doc)}
                          className="p-1 text-red-500 hover:bg-red-50 rounded">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })
              : <p className="text-gray-500">No documents uploaded</p>}
          </div>
        </Card>

        {/* ── Section 12: Bank Details ── */}
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Landmark size={18} className="text-brand-accent" />
              <h2 className="text-base font-semibold text-gray-900">Bank Details</h2>
            </div>
            {!isEditingBankDetails && (
              <button onClick={() => startEditSection('bankDetails')} className={sectionHeaderButtonClass}>
                Edit
              </button>
            )}
          </div>

          {isEditingBankDetails
            ? renderDrawerShell('bankDetails', Landmark, 'Bank details', (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Bank name</label>
                    <input type="text" placeholder="Bank Name" value={bankDetailsForm.bankName}
                      onChange={(e) => setBankDetailsForm({ ...bankDetailsForm, bankName: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Account number</label>
                    <input type="text" placeholder="Account Number" value={bankDetailsForm.accountNumber}
                      onChange={(e) => setBankDetailsForm({ ...bankDetailsForm, accountNumber: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Account name</label>
                    <input type="text" placeholder="Account Name" value={bankDetailsForm.accountName}
                      onChange={(e) => setBankDetailsForm({ ...bankDetailsForm, accountName: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Account type</label>
                    <select value={bankDetailsForm.accountType}
                      onChange={(e) => setBankDetailsForm({ ...bankDetailsForm, accountType: e.target.value })}
                      className={inputClass}>
                      <option value="">Select Account Type</option>
                      <option value="Savings">Savings</option>
                      <option value="Checking">Checking</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className={drawerLabelClass}>Bank branch</label>
                    <input type="text" placeholder="Bank Branch" value={bankDetailsForm.bankBranch}
                      onChange={(e) => setBankDetailsForm({ ...bankDetailsForm, bankBranch: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                    <button
                      onClick={() =>
                        saveSection('bankDetails', {
                          payrollInfo: {
                            bankName: bankDetailsForm.bankName,
                            accountNumber: bankDetailsForm.accountNumber,
                            accountName: bankDetailsForm.accountName,
                            accountType: bankDetailsForm.accountType,
                            bankBranch: bankDetailsForm.bankBranch,
                          },
                        })
                      }
                      disabled={isSavingSection === 'bankDetails'}
                      className="flex-1 h-[34px] text-[13px] font-medium bg-brand-accent text-white rounded-md hover:bg-brand-primary disabled:opacity-50"
                    >
                      {isSavingSection === 'bankDetails' ? 'Saving...' : 'Save'}
                    </button>
                    <button onClick={() => cancelEdit('bankDetails')}
                      className="h-[34px] px-4 text-[13px] text-gray-500 border border-gray-200 rounded-md hover:bg-gray-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ))
            : (
              <div className="px-5 py-4 flex flex-col gap-3">
                {[
                  { key: 'bankName',      label: 'Bank Name',       masked: false },
                  { key: 'accountNumber', label: 'Account Number',  masked: true  },
                  { key: 'accountName',   label: 'Account Name',    masked: true  },
                  { key: 'accountType',   label: 'Account Type',    masked: false },
                  { key: 'bankBranch',    label: 'Bank Branch',     masked: false },
                ].map((field) => {
                  const rawValue = employee?.payrollInfo?.[field.key];
                  const hasValue = Boolean(rawValue);
                  const isRevealed = Boolean(revealedFields[field.key]);
                  const shouldMask = field.masked && !isAdmin;
                  const displayValue = shouldMask && !isRevealed ? maskValue(rawValue) : (rawValue || '—');

                  return (
                    <div key={field.key} className="flex items-center justify-between">
                      <div>
                        <p className={labelClass}>{field.label}</p>
                        <p className={valueClass}>{displayValue}</p>
                      </div>
                      {!isAdmin && field.masked && hasValue && (
                        <button
                          onClick={() =>
                            setRevealedFields({ ...revealedFields, [field.key]: !revealedFields[field.key] })
                          }
                          className="p-2 text-gray-400 hover:text-gray-700"
                          aria-label={isRevealed ? 'Hide value' : 'Show value'}
                        >
                          {isRevealed ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
        </Card>

        {/* ── Change Password ── */}
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#1a3a5c]">Change Password</h2>
            <button
              onClick={() => setShowPasswordSection((s) => !s)}
              className="text-[12px] text-[#185FA5] border border-gray-200 rounded-md px-3 h-[28px] bg-white hover:bg-gray-50"
            >
              {showPasswordSection ? 'Cancel' : 'Change'}
            </button>
          </div>

          {showPasswordSection &&
            renderDrawerShell('password', ShieldCheck, 'Change password', (
              <div className="flex flex-col gap-3">
                <div>
                  <label className="text-[11px] font-medium text-gray-400 uppercase tracking-wider mb-1 block">
                    Current password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPw ? 'text' : 'password'}
                      value={passwordForm.currentPassword}
                      onChange={(e) => setPasswordForm((f) => ({ ...f, currentPassword: e.target.value }))}
                      className="w-full h-[36px] px-3 pr-10 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                      placeholder="Enter current password"
                    />
                    <button type="button" onClick={() => setShowCurrentPw((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                      {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-gray-400 uppercase tracking-wider mb-1 block">
                    New password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      value={passwordForm.newPassword}
                      onChange={(e) => setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))}
                      className="w-full h-[36px] px-3 pr-10 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                      placeholder="Min 8 characters"
                    />
                    <button type="button" onClick={() => setShowNewPw((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                      {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-gray-400 uppercase tracking-wider mb-1 block">
                    Confirm new password
                  </label>
                  <input
                    type="password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                    className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                    placeholder="Re-enter new password"
                  />
                </div>
                <div className="sticky bottom-0 bg-white border-t border-gray-100 pt-3 mt-1 flex gap-2">
                  <button
                    onClick={handleChangePassword}
                    disabled={passwordLoading}
                    className="h-[36px] px-4 bg-brand-accent text-white rounded-md text-[13px] font-medium hover:bg-brand-primary disabled:opacity-70 disabled:cursor-not-allowed flex-1"
                  >
                    {passwordLoading ? 'Changing...' : 'Change password'}
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}