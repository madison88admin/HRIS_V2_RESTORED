import React, { useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { Button, Card, PageHeader, StatCard, StepperProgress } from '../../components/ui';

const DownloadIcon = () => (
	<svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
		<path d="M12 2v10M7 15h10M4 20h16" />
	</svg>
);

const FileIcon = () => (
	<svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
		<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
		<path d="M13 2v7h7" />
	</svg>  
);

const CheckmarkIcon = () => (
	<svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
		<path d="M20 6L9 17l-5-5" />
	</svg>
);

const AdminBulkImport = () => {
	const [file, setFile] = useState(null);
	const [isDownloading, setIsDownloading] = useState(false);
	const [bucket, setBucket] = useState('a');
	const [isProcessing, setIsProcessing] = useState(false);
	const [progress, setProgress] = useState(null);
	const [results, setResults] = useState(null);
	const [error, setError] = useState('');
	const [dragOver, setDragOver] = useState(false);
	const pollingTimeoutRef = useRef(null);
	const fileInputRef = useRef(null);

	const extractErrorMessage = (err, fallback) => {
		const data = err?.response?.data;
		const message = data?.error ?? data?.message;
		if (typeof message === 'string') return message;
		return fallback;
	};

	useEffect(() => {
		return () => {
			if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
		};
	}, []);

	const handleFileInputChange = (e) => {
		const f = e.target.files?.[0];
		handleFileSelected(f);
	};

	const handleFileSelected = (selectedFile) => {
		if (!selectedFile) {
			setFile(null);
			setError('');
			return;
		}
		const hasSupportedMime = selectedFile.type === 'text/csv'
			|| selectedFile.type === 'application/vnd.ms-excel'
			|| selectedFile.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
		const hasSupportedExt = selectedFile.name?.toLowerCase().endsWith('.csv')
			|| selectedFile.name?.toLowerCase().endsWith('.xlsx');
		if (!hasSupportedMime && !hasSupportedExt) {
			setError('Please select a CSV or XLSX file');
			setFile(null);
			return;
		}
		setFile({
			name: selectedFile.name,
			type: selectedFile.type,
			size: selectedFile.size,
			blob: selectedFile.slice(0, selectedFile.size, selectedFile.type || selectedFile.name),
		});
		setError('');
		setResults(null);
	};

	const handleDragOver = (e) => { e.preventDefault(); setDragOver(true); };
	const handleDragLeave = (e) => { e.preventDefault(); setDragOver(false); };
	const handleDrop = (e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleFileSelected(f); };

	const selectBucket = (b) => setBucket(b);

	const downloadTemplate = async () => {
		setIsDownloading(true);
		try {
			const res = await api.get('/admin/bulk-import/template', { responseType: 'blob' });
			const blob = new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
			const url = window.URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = 'madison88-employee-import-template.xlsx';
			document.body.appendChild(a);
			a.click();
			a.remove();
			window.URL.revokeObjectURL(url);
		} catch (err) {
			console.error('Failed to download template', err);
			setError('Failed to download template');
		} finally {
			setIsDownloading(false);
		}
	};

	const handleUpload = async () => {
		if (!file) { setError('Please select a CSV or XLSX file'); return; }
		setIsProcessing(true);
		setError('');
		setProgress({ status: 'Uploading file...', percent: 8, message: 'Uploading file...' });

		try {
			const formData = new FormData();
			formData.append('csvFile', file.blob, file.name);
			formData.append('bucket', bucket);

			const response = await api.post('/admin/bulk-import', formData, {
				headers: { 'Content-Type': undefined },
				onUploadProgress: (evt) => {
					const total = evt.total || 1;
					const percent = Math.round((evt.loaded * 100) / total);
					setProgress({ status: 'Uploading file...', percent, message: 'Uploading file...' });
				}
			});

			setProgress({ status: 'Processing migration...', percent: 20, message: 'Processing migration...' });
			const jobId = response.data.jobId;
			await pollProgress(jobId);
		} catch (err) {
			setError(extractErrorMessage(err, 'Upload failed'));
			setIsProcessing(false);
			setProgress(null);
		}
	};

	const pollProgress = async (jobId, attempt = 0) => {
		try {
			const response = await api.get(`/admin/bulk-import/progress/${jobId}`);
			const data = response.data;
			if (data.status === 'completed') {
				setResults(data.results || {});
				setProgress({ status: 'Completed', percent: 100, message: 'Completed' });
				setIsProcessing(false);
			} else if (data.status === 'failed') {
				setError(data.error || 'Migration failed');
				setIsProcessing(false);
				setProgress({ status: 'Failed', percent: data.progress || 0, error: true, message: data.message || 'Failed' });
			} else {
				setProgress({ status: data.message || 'Processing...', percent: data.progress || 50, message: data.message });
				if (data.results) setResults(data.results);
				pollingTimeoutRef.current = setTimeout(() => pollProgress(jobId), 2000);
			}
		} catch (err) {
			if (attempt < 10) {
				pollingTimeoutRef.current = setTimeout(() => pollProgress(jobId, attempt + 1), 2000);
				return;
			}
			setError(extractErrorMessage(err, 'Failed to check progress'));
			setIsProcessing(false);
			setProgress(null);
		}
	};

	const resetForm = () => {
		setFile(null);
		setResults(null);
		setError('');
		setProgress(null);
		setDragOver(false);
		if (pollingTimeoutRef.current) { clearTimeout(pollingTimeoutRef.current); pollingTimeoutRef.current = null; }
		if (fileInputRef.current) fileInputRef.current.value = '';
	};

	const totalProcessed = (results?.created || 0) + (results?.patched || 0) + (results?.skipped || 0) + (results?.errors || 0) + (results?.updated || 0) + (results?.conflicts || 0);

	const steps = ['Upload file', 'Configure', 'Import', 'Results'].map((label, idx) => ({
		key: String(idx + 1),
		label,
		status: 'upcoming',
	}));

	// Determine visual step status without changing logic
	let currentStep = 2;
	if (isProcessing) currentStep = 3;
	if (results && !isProcessing) currentStep = 4;

	const finished = Boolean(results && !isProcessing);
	const stepConfigs = steps.map((s, i) => {
		if (finished) return { ...s, status: 'completed' };
		const stepNumber = i + 1;
		return {
			...s,
			status: stepNumber < currentStep ? 'completed' : (stepNumber === currentStep ? 'current' : 'upcoming'),
		};
	});

	const getProgressClass = (value) => {
		const v = Number(value) || 0;
		if (v >= 100) return 'w-full';
		if (v >= 75) return 'w-3/4';
		if (v >= 50) return 'w-1/2';
		if (v >= 25) return 'w-1/4';
		return 'w-0';
	};

	return (
		<div className="w-full px-6 py-5 flex flex-col gap-4">
			<PageHeader title="Bulk Employee Import" subtitle="Upload a CSV or XLSX to create or update employee accounts. Invite emails are sent for new accounts." compact />

			<Card elevation="flat" padding="lg">
			<StepperProgress steps={stepConfigs} />
		</Card>

		<div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
			<div className="lg:col-span-2 space-y-4">
				<Card className="bg-blue-50 border border-blue-100">
					<div className="flex items-center justify-between gap-4">
						<div className="flex items-start gap-3">
							<div className="text-blue-600 mt-0.5">
								<FileIcon />
							</div>
							<div className="flex-1">
								<div className="text-base font-semibold text-gray-900">Download the required XLSX template</div>
								<div className="text-sm text-gray-600 mt-1">Pre-formatted with all required columns and example data</div>
							</div>
						</div>
						<Button onClick={downloadTemplate} rightIcon={<DownloadIcon />}>Download</Button>
					</div>
				</Card>

				<Card>
					<div className="text-sm font-medium text-gray-700 mb-3">Required columns</div>
					<div className="flex flex-wrap gap-2">
						{['name', 'companyEmail', 'hireDate', 'classification', 'department', 'position', 'personalEmail', 'activeFlag', 'isEvaluator'].map((c) => (
							<span key={c} className="px-3 py-1.5 rounded-sm text-xs font-medium border border-brand-accent text-brand-accent bg-white">{c}</span>
						))}
					</div>					<div className="text-xs text-gray-500 mt-3">
				Required columns: <strong>name, companyEmail, hireDate, classification, department, position, activeFlag</strong> (personalEmail and isEvaluator are optional). <strong>hireDate</strong> accepts only YYYY-MM-DD. <strong>classification</strong> must be "Regular", "Probationary", "Contractual", "Fixed Term", or "Intern". <strong>isEvaluator</strong> and <strong>activeFlag</strong> accept yes/no (also true/false, 1/0).
			</div>
			</Card>

			<Card>
						<div>
<label className="block text-sm font-medium text-gray-700 mb-2">Import File</label>
						<div
							onDragOver={handleDragOver}
							onDragLeave={handleDragLeave}
							onDrop={handleDrop}
							onClick={() => fileInputRef.current?.click()}
							role="button"
							tabIndex={0}
							className={`flex flex-col items-center justify-center gap-2 px-4 py-6 border-2 rounded-lg transition-colors cursor-pointer w-full text-center
								${file ? 'border-success-border bg-success-bg' : 'border-dashed border-gray-300 bg-white hover:border-brand-accent hover:bg-gray-50'}`}
						>
							<div className={`text-gray-400 ${file ? 'text-green-600' : ''}`}>{file ? <CheckmarkIcon /> : <FileIcon />}</div>
							<div className="text-sm text-gray-500">{file ? file.name : 'Drop your CSV or XLSX here or click to browse'}</div>
							<div className="text-xs text-gray-400">{file ? `${(file.size/1024).toFixed(1)} KB — ready to import` : 'Supports .csv or .xlsx files'}</div>
							<input ref={fileInputRef} type="file" accept=".csv,.xlsx" onChange={handleFileInputChange} className="hidden" />
							</div>

							<div className="mt-4">
								<label className="block text-sm font-medium text-gray-700 mb-2">Import Type</label>
								<div className="grid grid-cols-2 gap-3">
									<div role="button" onClick={() => selectBucket('a')} className={`p-4 border rounded-lg cursor-pointer ${bucket === 'a' ? 'border-brand-accent bg-brand-accent/10' : 'border-gray-200 bg-white'}`}>
										<div className="flex items-center justify-between">
											<div className="flex items-center gap-3">
												<div className={`w-4 h-4 rounded-full border ${bucket === 'a' ? 'border-brand-accent bg-brand-accent' : 'border-gray-300'}`} />
												<div className="font-medium">Create New Users</div>
											</div>
											<div className="text-xs px-2 py-0.5 rounded-full bg-gray-50 border border-gray-100 text-gray-600">Bucket A</div>
										</div>
										<div className="text-sm text-gray-500 mt-2">Creates new accounts and updates existing employee records.</div>
									</div>

									<div role="button" onClick={() => selectBucket('b')} className={`p-4 border rounded-lg cursor-pointer ${bucket === 'b' ? 'border-brand-accent bg-brand-accent/10' : 'border-gray-200 bg-white'}`}>
										<div className="flex items-center justify-between">
											<div className="flex items-center gap-3">
												<div className={`w-4 h-4 rounded-full border ${bucket === 'b' ? 'border-brand-accent bg-brand-accent' : 'border-gray-300'}`} />
												<div className="font-medium">Update Existing</div>
											</div>
											<div className="text-xs px-2 py-0.5 rounded-full bg-gray-50 border border-gray-100 text-gray-600">Bucket B</div>
										</div>
										<div className="text-sm text-gray-500 mt-2">Patches only the columns you fill in — empty cells are left unchanged.</div>
									</div>
								</div>
							</div>

							{error ? (<div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-[13px] text-danger-text">{error}</div>) : null}

							<div className="mt-6 flex items-center gap-3">
								<Button onClick={handleUpload} isLoading={isProcessing} isDisabled={!file || isProcessing}>Import Employees</Button>
								<Button onClick={resetForm} variant="ghost" isDisabled={isProcessing}>Reset</Button>
								<div className="text-sm text-gray-500">{file ? `${file.name} · ${(file.size/1024).toFixed(1)} KB` : ''}</div>
							</div>
						</div>
					</Card>
				</div>

				<div className="space-y-6">
					<Card>
						<div>
							<div className="text-lg font-medium">Import Progress</div>
							<div className="flex justify-between items-center mt-1">
								<div className="text-sm text-gray-500">{progress?.status || 'Idle'}</div>
								<div className="text-sm text-gray-500">{progress?.percent ?? 0}%</div>
							</div>
						</div>

						<div className="mt-4">
							<div className="w-full bg-gray-100 rounded h-2">
								<div className={`${getProgressClass(progress?.percent)} bg-brand-accent h-2 rounded`} />
							</div>

							<div className="grid grid-cols-3 gap-3 mt-4">
								<StatCard title="Created" value={results?.created || 0} valueClassName="text-success-text" />
								<StatCard title="Patched" value={results?.patched || 0} valueClassName="text-blue-600" />
								<StatCard title="Skipped" value={results?.skipped || 0} valueClassName="text-amber-600" />
								<StatCard title="Errors" value={results?.errors || 0} valueClassName="text-red-600" />
								<StatCard title="Warnings" value={results?.warnings || 0} valueClassName="text-amber-600" />
								<StatCard title="Updated" value={results?.updated || 0} valueClassName="text-blue-600" />
								<StatCard title="Conflicts" value={results?.conflicts || 0} valueClassName="text-amber-600" />
							</div>

							{results?.errors > 0 && results?.errorItems?.length ? (
								<div className="mt-4">
									<div className="text-sm font-medium text-red-700 mb-2 flex items-center gap-2">
										<svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
											<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
										</svg>
										Rows with errors — fix these in your CSV before retrying
									</div>
									<div className="space-y-2">
										{results.errorItems.map((e, idx) => (
											<div key={idx} className="flex items-start gap-3 p-3 bg-red-50 border border-red-100 rounded-lg">
												<span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-red-50 text-danger-text border-red-200">Row {e.row ?? e.rowNumber ?? '?'}</span>
												<div className="text-sm text-gray-700">{e.message || e.error || JSON.stringify(e)}</div>
											</div>
										))}
									</div>
								</div>
							) : null}

							{results?.warnings > 0 && results?.warningItems?.length ? (
								<div className="mt-4">
									<div className="text-sm font-medium text-amber-700 mb-2 flex items-center gap-2">
										⚠ Rows with extra columns — the extra data was ignored
									</div>
									<div className="space-y-2">
										{results.warningItems.map((w, idx) => (
											<div key={idx} className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-100 rounded-lg">
												<span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-amber-50 text-amber-700 border-amber-200">Row {w.row ?? w.rowNumber ?? '?'}</span>
												<div className="text-sm text-gray-700">{w.message || w.error || JSON.stringify(w)}</div>
											</div>
										))}
									</div>
								</div>
							) : null}

							{results?.conflicts > 0 && results?.conflictDetails?.length ? (
								<div className="mt-4">
									<div className="text-sm font-medium text-amber-700 mb-2">
										⚠ Conflicts — these emails belong to existing admin/hr accounts and were skipped. Promote them from the Admin Console instead.
									</div>
									<div className="space-y-2">
										{results.conflictDetails.map((c, idx) => (
											<div key={idx} className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
												<span className="text-sm font-medium text-amber-800">
													{c.email}
												</span>
												<span className="text-sm text-amber-600">
													{c.reason}
												</span>
											</div>
										))}
									</div>
								</div>
							) : null}
						</div>
					</Card>

					<Card>
						<div className="text-lg font-medium mb-2">Results</div>
						<div>
							{results ? (
								<div className="grid grid-cols-2 sm:grid-cols-2 gap-4">
									<div className="p-3 bg-green-50 rounded">Created: <strong>{results.created || 0}</strong></div>
									<div className="p-3 bg-blue-50 rounded">Patched: <strong>{results.patched || 0}</strong></div>
									<div className="p-3 bg-amber-50 rounded">Skipped: <strong>{results.skipped || 0}</strong></div>
								<div className="p-3 bg-red-50 rounded">Errors: <strong>{results.errors || 0}</strong></div>
								<div className="p-3 bg-amber-50 rounded">Warnings: <strong>{results.warnings || 0}</strong></div>
								<div className="p-3 bg-blue-50 rounded">Updated: <strong>{results.updated || 0}</strong></div>
									<div className="p-3 bg-amber-50 rounded">Conflicts: <strong>{results.conflicts || 0}</strong></div>
								</div>
							) : (
								<div className="text-sm text-gray-500">No results yet. Start an import to see results here.</div>
							)}
							<div className="mt-4"><Button onClick={resetForm} variant="ghost">Import Another File</Button></div>
						</div>
					</Card>
				</div>
			</div>
		</div>
	);
};

export default AdminBulkImport;
