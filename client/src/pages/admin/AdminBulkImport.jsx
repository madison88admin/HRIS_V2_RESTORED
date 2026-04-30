import React, { useState, useRef } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui';

const AdminBulkImport = () => {
  const [file, setFile] = useState(null);
  const [bucket, setBucket] = useState('a');
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile && selectedFile.type !== 'text/csv') {
      setError('Please select a CSV file');
      return;
    }
    setFile(selectedFile);
    setError('');
    setResults(null);
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Please select a CSV file');
      return;
    }

    setIsProcessing(true);
    setError('');
    setProgress({ status: 'Uploading file...', percent: 10 });

    try {
      const formData = new FormData();
      formData.append('csvFile', file);
      formData.append('bucket', bucket);

      const response = await api.post('/admin/bulk-import', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (progressEvent) => {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setProgress({ status: 'Uploading file...', percent });
        },
      });

      setProgress({ status: 'Processing migration...', percent: 50 });

      // Poll for progress updates
      const jobId = response.data.jobId;
      await pollProgress(jobId);

    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed');
      setIsProcessing(false);
      setProgress(null);
    }
  };

  const pollProgress = async (jobId, attempt = 0) => {
    try {
      const response = await api.get(`/admin/bulk-import/progress/${jobId}`);

      if (response.data.status === 'completed') {
        setResults(response.data.results);
        setProgress({ status: 'Completed', percent: 100 });
        setIsProcessing(false);
      } else if (response.data.status === 'failed') {
        setError(response.data.error || 'Migration failed');
        setIsProcessing(false);
        setProgress(null);
      } else {
        setProgress({
          status: response.data.message || 'Processing...',
          percent: response.data.progress || 50
        });
        // Continue polling
        setTimeout(() => pollProgress(jobId), 2000);
      }
    } catch (err) {
      // During dev, nodemon restarts can briefly refuse connections.
      // Retry a few times before showing a hard error.
      if (attempt < 10) {
        setTimeout(() => pollProgress(jobId, attempt + 1), 2000);
        return;
      }
      setError(err.response?.data?.error || 'Failed to check progress');
      setIsProcessing(false);
      setProgress(null);
    }
  };

  const resetForm = () => {
    setFile(null);
    setResults(null);
    setError('');
    setProgress(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Bulk Employee Import</h1>
        <p className="text-gray-600">
          Upload a CSV file to automatically create or update employee accounts and send invite emails.
        </p>
      </div>

      {/* File Upload Section */}
      <div className="bg-white rounded-lg shadow-sm border p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Upload CSV File</h2>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              CSV File
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              disabled={isProcessing}
            />
            <p className="mt-1 text-sm text-gray-500">
              Required columns: name, companyEmail/personalEmail, hireDate, department, position, classification
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Import Type
            </label>
            <select
              value={bucket}
              onChange={(e) => setBucket(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
              disabled={isProcessing}
            >
              <option value="a">Create New Users (Bucket A) - No existing accounts</option>
              <option value="b">Update Existing Users (Bucket B) - Patch missing fields</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-md">
            <p className="text-sm text-red-600">{error}</p>
          </div>
        )}

        <div className="mt-6 flex space-x-3">
          <Button
            onClick={handleUpload}
            isLoading={isProcessing}
            disabled={!file || isProcessing}
            className="bg-blue-600 hover:bg-blue-700"
          >
            Import Employees
          </Button>
          <Button
            onClick={resetForm}
            variant="secondary"
            disabled={isProcessing}
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Progress Section */}
      {progress && (
        <div className="bg-white rounded-lg shadow-sm border p-6 mb-6">
          <h2 className="text-lg font-semibold mb-4">Import Progress</h2>

          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span>{progress.status}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              ></div>
            </div>
          </div>
        </div>
      )}

      {/* Results Section */}
      {results && (
        <div className="bg-white rounded-lg shadow-sm border p-6">
          <h2 className="text-lg font-semibold mb-4">Import Results</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="bg-green-50 p-4 rounded-lg">
              <div className="text-2xl font-bold text-green-600">{results.created || 0}</div>
              <div className="text-sm text-green-600">Users Created</div>
            </div>
            <div className="bg-blue-50 p-4 rounded-lg">
              <div className="text-2xl font-bold text-blue-600">{results.patched || 0}</div>
              <div className="text-sm text-blue-600">Users Updated</div>
            </div>
            <div className="bg-yellow-50 p-4 rounded-lg">
              <div className="text-2xl font-bold text-yellow-600">{results.emailsQueued || 0}</div>
              <div className="text-sm text-yellow-600">Emails Sent</div>
            </div>
          </div>

          {(results.errors > 0 || results.skipped > 0) && (
            <div className="space-y-2">
              {results.errors > 0 && (
                <p className="text-sm text-red-600">⚠ {results.errors} errors occurred</p>
              )}
              {results.skipped > 0 && (
                <p className="text-sm text-orange-600">⚠ {results.skipped} records skipped</p>
              )}
            </div>
          )}

          <div className="mt-6">
            <Button
              onClick={resetForm}
              variant="secondary"
            >
              Import Another File
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBulkImport;