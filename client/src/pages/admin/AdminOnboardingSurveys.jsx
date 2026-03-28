import { useState, useEffect } from 'react'
import api from '../../lib/api'
import Table from '../../components/ui/Table'

const SURVEY_TYPES = ['pre-joining', 'week-1', '30-day', '90-day', '120-day']
const SURVEY_LABELS = {
  'pre-joining': 'Pre-Joining',
  'week-1':      'Week 1',
  '30-day':      '30-Day',
  '90-day':      '90-Day',
  '120-day':     '120-Day',
}

export default function AdminOnboardingSurveys() {
  const [employees, setEmployees]   = useState([])
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [selected, setSelected]     = useState(null)
  const [showModal, setShowModal]   = useState(false)

  const fetchData = async () => {
    try {
      setLoading(true)
      const res = await api.get('/onboarding')
      setEmployees(res.data.data ?? [])
    } catch {
      setEmployees([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchData() }, [])

  const getEmpName = (emp) => {
    if (!emp) return '—'
    const info = emp.personalInfo ?? emp.employeeId?.personalInfo
    if (!info) return emp.email ?? '—'
    const fn = info.fullName
    const first = info.firstName ?? ''
    const last = info.lastName ?? ''
    return fn || `${first} ${last}`.trim() || emp.email || '—'
  }

  const getSurveys = (emp) => emp.surveyResponses ?? emp.surveys ?? []
  const getSurveyCount = (emp) => getSurveys(emp).length
  const hasSurvey = (emp, type) =>
    getSurveys(emp).some(s => s.surveyType === type || s.type === type)
  const getSurveyRating = (emp, type) => {
    const s = getSurveys(emp).find(s => s.surveyType === type || s.type === type)
    return s?.rating ?? null
  }

  const filtered = employees.filter(emp => {
    const name = getEmpName(emp).toLowerCase()
    const matchSearch = !search || name.includes(search.toLowerCase())
    const matchType = !typeFilter || hasSurvey(emp, typeFilter)
    return matchSearch && matchType
  })

  const columns = [
    {
      key: 'employee',
      label: 'Employee',
      render: row => (
        <div>
          <p className="text-[13px] font-medium text-[#1a3a5c]">{getEmpName(row)}</p>
          <p className="text-[11px] text-gray-400">{row.department ?? row.employeeId?.department ?? '—'}</p>
        </div>
      )
    },
    {
      key: 'surveys',
      label: 'Surveys Submitted',
      render: row => (
        <div className="flex items-center gap-1 flex-wrap">
          {SURVEY_TYPES.map(type => (
            <span key={type} className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${hasSurvey(row, type) ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
              {SURVEY_LABELS[type]}
            </span>
          ))}
        </div>
      )
    },
    {
      key: 'count',
      label: 'Count',
      render: row => (
        <span className="text-[13px] text-gray-700 font-medium">
          {getSurveyCount(row)} / {SURVEY_TYPES.length}
        </span>
      )
    },
    {
      key: 'actions',
      label: 'Actions',
      render: row => getSurveyCount(row) > 0 ? (
        <button onClick={() => { setSelected(row); setShowModal(true) }} className="text-[12px] text-[#185FA5] border border-gray-200 rounded-md px-3 h-[28px] bg-white hover:bg-gray-50">
          View Responses
        </button>
      ) : (
        <span className="text-[12px] text-gray-400">No responses</span>
      )
    },
  ]

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <div>
        <h1 className="text-[20px] font-semibold text-[#1a3a5c]">Onboarding Surveys</h1>
        <p className="text-[13px] text-gray-500 mt-0.5">View submitted onboarding survey responses from employees.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {SURVEY_TYPES.map(type => {
          const count = employees.filter(e => hasSurvey(e, type)).length
          return (
            <div key={type} className="bg-white border border-gray-200 rounded-lg px-4 py-3">
              <p className="text-[11px] text-gray-500 font-medium uppercase tracking-widest">{SURVEY_LABELS[type]}</p>
              <p className="text-[22px] font-bold text-[#1a3a5c] mt-1">{count}</p>
              <p className="text-[11px] text-gray-400">submitted</p>
            </div>
          )
        })}
      </div>

      <div className="bg-white border border-gray-200 rounded-lg px-4 py-3 flex items-center gap-3 flex-wrap">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Filters</span>
        <input type="text" placeholder="Search employee..." value={search} onChange={e => setSearch(e.target.value)} className="h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5] min-w-[200px]" />
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5]">
          <option value="">All Survey Types</option>
          {SURVEY_TYPES.map(t => <option key={t} value={t}>{SURVEY_LABELS[t]}</option>)}
        </select>
        <button onClick={() => { setSearch(''); setTypeFilter('') }} className="text-[12px] text-[#185FA5] border border-gray-200 rounded-md px-3 h-[30px] bg-white hover:bg-gray-50">Reset</button>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <Table columns={columns} data={filtered} isLoading={loading} emptyMessage="No survey responses found" />
      </div>

      {showModal && selected ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-xl shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1a3a5c]">Survey Responses — {getEmpName(selected)}</h2>
                <p className="text-[11px] text-gray-400 mt-0.5">{getSurveyCount(selected)} of {SURVEY_TYPES.length} surveys submitted</p>
              </div>
              <button onClick={() => { setShowModal(false); setSelected(null) }} className="text-gray-400 hover:text-gray-600 text-[20px] leading-none">×</button>
            </div>
            <div className="px-5 py-4 flex flex-col gap-4">
              {SURVEY_TYPES.map(type => {
                const submitted = hasSurvey(selected, type)
                const rating = getSurveyRating(selected, type)
                const survey = getSurveys(selected).find(s => s.surveyType === type || s.type === type)
                return (
                  <div key={type} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[13px] font-semibold text-[#1a3a5c]">{SURVEY_LABELS[type]} Survey</p>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${submitted ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                        {submitted ? 'Submitted' : 'Not submitted'}
                      </span>
                    </div>
                    {submitted ? (
                      <div className="flex flex-col gap-1">
                        {rating !== null ? (
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] text-gray-500">Rating:</span>
                            <div className="flex items-center gap-0.5">
                              {[1,2,3,4,5].map(n => <span key={n} className={`text-[14px] ${n <= rating ? 'text-amber-400' : 'text-gray-200'}`}>★</span>)}
                            </div>
                            <span className="text-[12px] text-gray-600 font-medium">{rating}/5</span>
                          </div>
                        ) : null}
                        {survey?.submittedAt ? (
                          <p className="text-[11px] text-gray-400">Submitted: {new Date(survey.submittedAt).toLocaleDateString('en-PH')}</p>
                        ) : null}
                        {survey?.responses && Object.keys(survey.responses).length > 0 ? (
                          <div className="mt-2 flex flex-col gap-1">
                            {Object.entries(survey.responses).map(([key, val]) => (
                              <div key={key} className="text-[12px]">
                                <span className="text-gray-500 capitalize">{key.replace(/_/g, ' ')}: </span>
                                <span className="text-gray-700">{String(val)}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-[12px] text-gray-400 italic">Employee has not submitted this survey yet.</p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}