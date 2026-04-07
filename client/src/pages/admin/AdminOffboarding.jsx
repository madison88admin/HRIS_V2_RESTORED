import { useState, useEffect } from 'react'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import Table from '../../components/ui/Table'
import StatusBadge from '../../components/ui/StatusBadge'
import PageHeader from '../../components/ui/PageHeader'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import FiltersBar from '../../components/ui/FiltersBar'
import PaginationBar from '../../components/ui/PaginationBar'
import Toast from '../../components/ui/Toast'

export default function AdminOffboarding() {
  const { user } = useAuthStore()
  const [offboardings, setOffboardings] = useState([])
  const [loading, setLoading]           = useState(true)
  const [pagination, setPagination]     = useState(null)
  const [page, setPage]                 = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [employees, setEmployees]       = useState([])
  const [showInitModal, setShowInitModal] = useState(false)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [selected, setSelected]         = useState(null)
  const [toast, setToast]               = useState(null)
  const [saving, setSaving]             = useState(false)

  // Initiate form
  const [initForm, setInitForm] = useState({
    employeeId: '',
    reason: '',
    lastDay: '',
    notes: '',
  })

  const fetchOffboardings = async () => {
    try {
      setLoading(true)
      const res = await api.get('/offboarding', {
        params: {
          status: statusFilter || undefined,
          page, limit: 20
        }
      })
      setOffboardings(res.data.offboardings ?? [])
      setPagination(res.data.pagination ?? null)
    } catch (err) {
      setOffboardings([])
      console.error('Offboarding fetch failed:', err)
    }
    finally { setLoading(false) }
  }

  const fetchEmployees = async () => {
    try {
      const res = await api.get('/employees',
        { params: { limit: 200 } }
      )
      setEmployees(res.data.data?.employees ?? [])
    } catch (err) {
      setEmployees([])
      console.error('Employee fetch failed:', err)
    }
  }

  useEffect(() => { fetchOffboardings() },
    [page, statusFilter])
  useEffect(() => { fetchEmployees() }, [])
  useEffect(() => { setPage(1) }, [statusFilter])

  const getEmpName = (emp) => {
    if (!emp) return '—'
    if (typeof emp === 'string') return emp
    const full = emp.personalInfo?.fullName
    const first = emp.personalInfo?.firstName ?? ''
    const last  = emp.personalInfo?.lastName  ?? ''
    return full || `${first} ${last}`.trim() ||
      emp.email || '—'
  }

  const handleInitiate = async () => {
    try {
      if (!initForm.employeeId) {
        setToast({ message: 'Please select an employee', type: 'warning' })
        return
      }
      if (!initForm.reason) {
        setToast({ message: 'Please select a reason', type: 'warning' })
        return
      }
      if (!initForm.lastDay) {
        setToast({ message: 'Please set the last day', type: 'warning' })
        return
      }
      setSaving(true)
      await api.post('/offboarding', initForm)
      setToast({ message: 'Offboarding initiated successfully', type: 'success' })
      setShowInitModal(false)
      setInitForm({
        employeeId: '', reason: '',
        lastDay: '', notes: ''
      })
      fetchOffboardings()
    } catch (err) {
      let msg = err.response?.data?.error ?? 'Failed to initiate offboarding';
      if (typeof msg === 'object') {
        msg = msg.message || msg.status || JSON.stringify(msg);
      }
      setToast({ message: msg, type: 'error' });
    } finally { setSaving(false) }
  }

  const handleAssetToggle = async (
    offboardingId, assetId, currentReturned
  ) => {
    try {
      const res = await api.patch(
        `/offboarding/${offboardingId}/asset`,
        { assetId, returned: !currentReturned }
      )
      setSelected(res.data.data)
      fetchOffboardings()
    } catch {
      setToast({ message: 'Failed to update asset', type: 'error' })
    }
  }

  const handleClearanceToggle = async (
    offboardingId, clearanceId, currentCleared
  ) => {
    try {
      const res = await api.patch(
        `/offboarding/${offboardingId}/clearance`,
        { clearanceId, cleared: !currentCleared }
      )
      setSelected(res.data.data)
      fetchOffboardings()
    } catch {
      setToast({ message: 'Failed to update clearance', type: 'error' })
    }
  }

  const handleSystemAccess = async (
    offboardingId, field, value
  ) => {
    try {
      const res = await api.patch(
        `/offboarding/${offboardingId}/system-access`,
        { [field]: value }
      )
      setSelected(res.data.data)
      fetchOffboardings()
    } catch {
      setToast({ message: 'Failed to update system access', type: 'error' })
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm(
      'Delete this offboarding record?'
    )) return

    const previousOffboardings = offboardings
    const previousPagination = pagination

    // Optimistic UI: remove row immediately for faster feedback.
    setOffboardings((prev) => prev.filter((row) => row._id !== id))
    setPagination((prev) => {
      if (!prev) return prev
      const nextTotal = Math.max(0, (prev.total ?? 0) - 1)
      const safeLimit = prev.limit || 20
      return {
        ...prev,
        total: nextTotal,
        totalPages: Math.max(1, Math.ceil(nextTotal / safeLimit)),
      }
    })

    if (selected?._id === id) {
      setShowDetailModal(false)
      setSelected(null)
    }

    try {
      await api.delete(`/offboarding/${id}`)
      setToast({ message: 'Offboarding record deleted', type: 'success' })
      // Silent sync in background to ensure server/client consistency.
      fetchOffboardings()
    } catch {
      // Roll back optimistic update on failure.
      setOffboardings(previousOffboardings)
      setPagination(previousPagination)
      setToast({ message: 'Failed to delete', type: 'error' })
    }
  }

  const getProgress = (ob) => {
    const total =
      ob.assets.length +
      ob.clearances.length + 2
    const done =
      ob.assets.filter(a => a.returned).length +
      ob.clearances.filter(c => c.cleared).length +
      (ob.exitInterview.conducted ? 1 : 0) +
      (ob.systemAccess.emailDisabled &&
       ob.systemAccess.systemsRevoked ? 1 : 0)
    return Math.round((done / total) * 100)
  }

  const columns = [
    {
      key: 'employee',
      label: 'Employee',
      render: row => (
        <div>
          <p className="text-[13px] font-medium text-brand-primary">
            {getEmpName(row.employeeId)}
          </p>
          <p className="text-[11px] text-gray-400">
            {row.employeeId?.department ?? '—'}
          </p>
        </div>
      )
    },
    {
      key: 'reason',
      label: 'Reason',
      render: row => (
        <span className="text-[12px] text-gray-700 capitalize">
          {row.exitInterview?.reason ?? '—'}
        </span>
      )
    },
    {
      key: 'lastDay',
      label: 'Last Day',
      render: row => row.exitInterview?.lastDay
        ? new Date(row.exitInterview.lastDay).toLocaleDateString('en-PH')
        : '—'
    },
    {
      key: 'status',
      label: 'Status',
      render: row => (
        <StatusBadge status={row.status} />
      )
    },
    {
      key: 'progress',
      label: 'Progress',
      render: row => {
        const pct = getProgress(row)
        return (
          <div className="flex items-center gap-2">
            <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-brand-accent rounded-full"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-[11px] text-gray-500">
              {pct}%
            </span>
          </div>
        )
      }
    },
    {
      key: 'actions',
      label: 'Actions',
      render: row => (
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="action-blue"
            onClick={() => {
              setSelected(row)
              setShowDetailModal(true)
            }}
          >
            Manage
          </Button>
          <Button
            size="sm"
            variant="danger-outline"
            onClick={() => handleDelete(row._id)}
          >
            Delete
          </Button>
        </div>
      )
    },
  ]

  const initiatedCount = offboardings.filter((row) => row.status === 'initiated').length
  const inProgressCount = offboardings.filter((row) => row.status === 'in-progress').length
  const completedCount = offboardings.filter((row) => row.status === 'completed').length

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      {/* Header */}
      <PageHeader
        title="Offboarding"
        subtitle="Manage employee exit processes and clearances."
        action={
          <Button variant="primary" onClick={() => setShowInitModal(true)}>
            + Initiate Offboarding
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total</div>
          <div className="text-2xl font-bold text-brand-primary">{offboardings.length}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Initiated</div>
          <div className="text-2xl font-bold text-brand-primary">{initiatedCount}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">In Progress</div>
          <div className="text-2xl font-bold text-brand-primary">{inProgressCount}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Completed</div>
          <div className="text-2xl font-bold text-brand-primary">{completedCount}</div>
        </div>
      </div>

      {/* Toast */}
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}

      {/* Filters */}
      <FiltersBar onReset={() => setStatusFilter('')}>
        <div className="min-w-[180px]">
          <Select
            label=""
            name="offboardingStatus"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'initiated', label: 'Initiated' },
              { value: 'in-progress', label: 'In Progress' },
              { value: 'completed', label: 'Completed' },
            ]}
          />
        </div>
      </FiltersBar>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <Table
          columns={columns}
          data={offboardings}
          isLoading={loading}
          emptyMessage="No offboarding records found"
        />
      </div>

      {/* Pagination */}
      {pagination ? (
        <PaginationBar pagination={pagination} onPageChange={setPage} compact />
      ) : null}

      {/* Initiate Modal */}
      {showInitModal ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md shadow-xl">
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-brand-primary">Initiate Offboarding</h2>
              <button
                onClick={() => setShowInitModal(false)}
                className="text-gray-400 hover:text-gray-600 text-[20px] leading-none"
              >×</button>
            </div>
            <div className="px-5 py-4 flex flex-col gap-3">
              {/* Employee */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                  Employee
                  <span className="text-red-500 ml-1">*</span>
                </label>
                <select
                  value={initForm.employeeId}
                  onChange={e => setInitForm(f => ({ ...f, employeeId: e.target.value }))}
                  className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                >
                  <option value="">Select employee</option>
                  {employees.map(emp => (
                    <option key={emp._id} value={emp._id}>
                      {getEmpName(emp)}
                      {emp.department ? ` — ${emp.department}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {/* Reason */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                  Reason
                  <span className="text-red-500 ml-1">*</span>
                </label>
                <select
                  value={initForm.reason}
                  onChange={e => setInitForm(f => ({ ...f, reason: e.target.value }))}
                  className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                >
                  <option value="">Select reason</option>
                  <option value="resignation">Resignation</option>
                  <option value="termination">Termination</option>
                  <option value="end-of-contract">End of Contract</option>
                  <option value="retirement">Retirement</option>
                  <option value="redundancy">Redundancy</option>
                  <option value="other">Other</option>
                </select>
              </div>
              {/* Last day */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-widests text-gray-500 mb-1">
                  Last Day
                  <span className="text-red-500 ml-1">*</span>
                </label>
                <input
                  type="date"
                  value={initForm.lastDay}
                  onChange={e => setInitForm(f => ({ ...f, lastDay: e.target.value }))}
                  className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                />
              </div>
              {/* Notes */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                  Notes
                </label>
                <textarea
                  value={initForm.notes}
                  onChange={e => setInitForm(f => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  placeholder="Additional notes..."
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent resize-none"
                />
              </div>
            </div>
            <div className="px-5 py-4 border-t border-gray-200 flex justify-end gap-2">
              <button
                onClick={() => setShowInitModal(false)}
                className="h-[36px] px-4 border border-gray-200 rounded-md text-[13px] text-gray-600 bg-white hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleInitiate}
                disabled={saving}
                className="h-[36px] px-4 bg-brand-accent text-white rounded-md text-[13px] font-medium hover:bg-brand-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Initiating...' : 'Initiate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
