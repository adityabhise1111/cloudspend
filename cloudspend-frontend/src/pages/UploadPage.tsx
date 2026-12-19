import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ErrorAlert,
  LoadingState,
} from '../components/Primitives';
import { extractApiErrorMessage, useApiClient } from '../config/api';
import { formatCurrency, formatDate } from '../utils/format';
import type {
  CsvPreviewResult,
  ImportCsvResult,
  ImportHistoryItem,
} from '../types/api';

const MAX_FILE_BYTES = 20 * 1024 * 1024;

export function UploadPage() {
  const api = useApiClient();
  const queryClient = useQueryClient();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [importResult, setImportResult] = useState<ImportCsvResult | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const importsQuery = useQuery({
    queryKey: ['billing', 'imports'],
    queryFn: () => api.get<ImportHistoryItem[]>('/billing/imports'),
  });

  const previewMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return api.postForm<CsvPreviewResult>('/billing/preview', formData, setUploadProgress);
    },
    onSuccess: (data) => {
      setPreview(data);
      setImportResult(null);
      setClientError(null);
    },
  });

  const importMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return api.postForm<ImportCsvResult>('/billing/import', formData, setUploadProgress);
    },
    onSuccess: (data) => {
      setImportResult(data);
      setPreview(null);
      setSelectedFile(null);
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['anomalies'] });
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (importId: string) => api.del(`/billing/imports/${importId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['anomalies'] });
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    },
  });

  function handleFileSelection(file: File | undefined | null) {
    if (!file) return;
    setImportResult(null);
    setPreview(null);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setClientError('Only .csv files are supported.');
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setClientError('File exceeds maximum size of 20 MB.');
      setSelectedFile(null);
      return;
    }

    setClientError(null);
    setSelectedFile(file);
    setUploadProgress(0);
    previewMutation.mutate(file);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    handleFileSelection(file);
  }

  const activeError =
    clientError ||
    (previewMutation.isError ? extractApiErrorMessage(previewMutation.error) : null) ||
    (importMutation.isError ? extractApiErrorMessage(importMutation.error) : null) ||
    (deleteMutation.isError ? extractApiErrorMessage(deleteMutation.error) : null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Upload Billing CSV</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Upload FOCUS-formatted cloud billing exports (max 20 MB). Preview records before confirming import.
        </p>
      </div>

      {activeError && <ErrorAlert message={activeError} />}

      {importResult && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <p className="font-semibold">
              Import completed: {importResult.fileName}
            </p>
            <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
              Inserted {importResult.insertedRows} records · Duplicates skipped:{' '}
              {importResult.duplicateRows} · Rejected: {importResult.rejectedRows}
            </p>
          </div>
        </div>
      )}

      {/* Dropzone */}
      <Card className="p-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/40'
              : 'border-slate-300 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-800/40'
          }`}
        >
          <Upload className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
            Drag and drop your billing CSV here, or browse
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Supports FOCUS CSV exports up to 20 MB
          </p>
          <label className="mt-4 cursor-pointer">
            <span className="inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
              Select CSV File
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFileSelection(e.target.files?.[0])}
            />
          </label>

          {(previewMutation.isPending || importMutation.isPending) && (
            <div className="mt-4 w-full max-w-xs">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {previewMutation.isPending ? 'Validating & previewing...' : 'Importing records...'}
              </p>
            </div>
          )}
        </div>
      </Card>

      {/* Preview Section */}
      {preview && selectedFile && (
        <Card>
          <CardHeader
            title={`Preview: ${selectedFile.name}`}
            subtitle={`Detected schema: ${preview.detectedSchema.toUpperCase()} (${preview.sourceCostField})`}
            action={
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPreview(null);
                    setSelectedFile(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={importMutation.isPending || preview.validRows === 0}
                  onClick={() => importMutation.mutate(selectedFile)}
                >
                  Confirm Import ({preview.validRows} rows)
                </Button>
              </div>
            }
          />

          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Billing Period</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  {formatDate(preview.periodStart)} – {formatDate(preview.periodEnd)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Rows (Valid / Total)</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                  {preview.validRows} / {preview.totalRows}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Rejected Rows</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                  {preview.rejectedRows}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Currency Totals</div>
                <div className="mt-1 space-y-0.5 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                  {preview.currencySummary.map((c) => (
                    <div key={c.currency}>
                      {formatCurrency(c.totalCost, c.currency)} ({c.currency})
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {preview.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                <p className="font-semibold">Validation Warnings</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {preview.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Service</th>
                    <th className="px-3 py-2 font-medium">Project</th>
                    <th className="px-3 py-2 font-medium">Env</th>
                    <th className="px-3 py-2 font-medium">Region</th>
                    <th className="px-3 py-2 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.previewRecords.slice(0, 20).map((r, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600 dark:text-slate-400">
                        {formatDate(r.usageDate)}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">{r.service}</td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{r.project}</td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{r.environment}</td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{r.region || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">
                        {formatCurrency(r.cost, r.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {/* Import History */}
      <Card>
        <CardHeader
          title="Import History"
          subtitle="Previously uploaded billing datasets"
        />
        {importsQuery.isLoading ? (
          <LoadingState label="Loading import history..." />
        ) : (importsQuery.data ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <FileSpreadsheet className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            No imports yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-2.5 font-medium">File</th>
                  <th className="px-4 py-2.5 font-medium">Schema</th>
                  <th className="px-4 py-2.5 font-medium">Period</th>
                  <th className="px-4 py-2.5 font-medium">Inserted / Dup / Rej</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(importsQuery.data ?? []).map((imp) => (
                  <tr key={imp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{imp.fileName}</td>
                    <td className="px-4 py-3 uppercase text-slate-600 dark:text-slate-400">{imp.sourceSchema}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">
                      {formatDate(imp.periodStart)} – {formatDate(imp.periodEnd)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">
                      {imp.insertedRows} / {imp.duplicateRows} / {imp.rejectedRows}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          imp.status === 'completed'
                            ? 'success'
                            : imp.status === 'failed'
                            ? 'danger'
                            : 'warning'
                        }
                      >
                        {imp.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(imp.id)}
                        aria-label={`Delete ${imp.fileName}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
