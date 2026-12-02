import React, { useRef, useState } from 'react';
import api from '../../lib/api';

const base = '/performance/administrative-closeouts';
export default function AdministrativeCloseout({ onChanged }) {
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('');
  const [approval, setApproval] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [batch, setBatch] = useState(null);
  const [lookupId, setLookupId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(null);
  async function run(fn) {
    setBusy(true); setMessage('');
    try { await fn(); } catch (err) { setMessage(err.response?.data?.message || err.response?.data?.error || err.message); }
    finally { setBusy(false); }
  }
  const loadPreview = () => run(async () => {
    const { data } = await api.get(`${base}/preview`);
    setPreview(data); request.current = null; setConfirmation('');
  });
  const close = () => run(async () => {
    // Keep the same payload on a lost-response retry: never silently create a second batch.
    if (!request.current) request.current = { batchId: crypto.randomUUID(), previewHash: preview.previewHash, reason, approvalReference: approval };
    sessionStorage.setItem('hris_admin_closeout_batch', request.current.batchId);
    const { data } = await api.post(base, request.current);
    setBatch(data); setLookupId(data.batchId); setPreview(null);
    setMessage(`Administratively closed ${data.affectedEvaluations} evaluations. Ratings and approvals preserved.`);
    onChanged?.();
  });
  const lookup = () => run(async () => {
    const id = lookupId.trim() || sessionStorage.getItem('hris_admin_closeout_batch');
    const { data } = await api.get(`${base}/${encodeURIComponent(id || '')}`);
    setBatch(data); setLookupId(data.batchId);
  });
  const rollback = () => run(async () => {
    const { data } = await api.post(`${base}/${batch.batchId}/rollback`, { reason });
    setBatch(data); setMessage('Rollback completed. Original statuses restored; ratings and approvals preserved.');
    onChanged?.();
  });
  return (
    <details className="rounded-xl border border-gray-300 bg-white p-4">
      <summary className="cursor-pointer font-semibold">HR administrative closeout — approved Manila roster (47 employees)</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm">Separate from employee acknowledgment. Does not set ratings, approvals, dispositions, PIP, or regularization. Joseph is excluded. Completed and acknowledged evaluations remain untouched.</p>
        <button type="button" disabled={busy} onClick={loadPreview} className="rounded border px-3 py-2">Review exact scope</button>
        {preview && <>
          <p>{preview.scopeCount} employees · {preview.pendingCount} evaluations to close · {preview.preservedCount} preserved</p>
          <div className="max-h-72 overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th>Email</th><th>Evaluation ID</th><th>Type</th><th>Status</th><th>Action</th></tr></thead><tbody>
            {preview.evaluations.map(row => <tr key={row.evaluationId}><td>{row.email}</td><td>{row.evaluationId}</td><td>{row.evaluationType}</td><td>{row.status}</td><td>{row.action}</td></tr>)}
          </tbody></table></div>
        </>}
        <label className="block">Reason (also required for rollback)<textarea disabled={busy} className="block w-full rounded border p-2" value={reason} onChange={e => setReason(e.target.value)} maxLength={2000} /></label>
        <label className="block">HR approval reference<input disabled={busy} className="block w-full rounded border p-2" value={approval} onChange={e => setApproval(e.target.value)} maxLength={500} /></label>
        {preview && <>
          <label className="block">Type CLOSE 47 to confirm this roster<input disabled={busy} className="block rounded border p-2" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
          <button type="button" className="rounded border px-3 py-2" disabled={busy || confirmation !== 'CLOSE 47' || reason.trim().length < 15 || !approval.trim() || !preview.pendingCount} onClick={close}>Administratively close pending evaluations</button>
          {request.current && <p className="text-sm">Retry batch: {request.current.batchId}. Reuse this request after a network failure, or look up its audit record before taking further action.</p>}
        </>}
        <label className="block">Existing closeout batch ID<input disabled={busy} className="block w-full rounded border p-2" value={lookupId} onChange={e => setLookupId(e.target.value)} /></label>
        <button type="button" disabled={busy} onClick={lookup} className="rounded border px-3 py-2">Load audit record</button>
        {batch && <div className="rounded border p-3 text-sm">
          <p>Batch: {batch.batchId} · State: {batch.state} · Evaluations: {batch.affectedEvaluations}</p>
          <p>Executed by: {batch.actor?.email} · HR approval: {batch.approvalReference}</p>
          <p>Closeout reason: {batch.reason}</p>
          {batch.state === 'closed' && <button type="button" disabled={busy || reason.trim().length < 15 || confirmation !== `ROLLBACK ${batch.batchId}`} onClick={rollback} className="rounded border px-3 py-2">Rollback this batch</button>}
          {batch.state === 'closed' && <label className="block">Type ROLLBACK {batch.batchId}<input disabled={busy} className="block w-full rounded border p-2" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>}
        </div>}
        {message && <p role="status" className="break-words text-sm">{message}</p>}
      </div>
    </details>
  );
}
