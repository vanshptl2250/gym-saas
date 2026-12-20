import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { formatIndiaDate, getTodayIstIso } from '../lib/date';
import {
  buildMemberImportPreview,
  buildSampleMembersTemplateBlob,
  detectColumnMapping,
  formatImportedRowPlanSummary,
  parseSpreadsheetFile,
  type ColumnMapping,
  type MemberImportFieldKey,
  type ParsedMemberImportRow,
  type SpreadsheetSheet,
} from '../lib/memberImport';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { MemberSummary, MembershipPlan, UserRole } from '../types/domain';
import { IconDownload, IconUpload } from './Icons';
import { ModalDialog } from './ModalDialog';

interface ExcelImportDialogProps {
  open: boolean;
  userRole: UserRole;
  existingMembers: readonly MemberSummary[];
  onClose: () => void;
  onImported: (result: {
    createdCount: number;
    plansAssignedCount: number;
    failedCount: number;
  }) => void;
}

interface FieldDescriptor {
  key: MemberImportFieldKey;
  label: string;
  required?: boolean;
}

const CORE_FIELD_DESCRIPTORS: readonly FieldDescriptor[] = [
  { key: 'full_name', label: 'Full Name *', required: true },
  { key: 'phone', label: 'Mobile Number *', required: true },
  { key: 'phone_country_code', label: 'Country Code' },
  { key: 'email', label: 'Email' },
  { key: 'date_of_birth', label: 'Date of Birth' },
  { key: 'joined_at', label: 'Joined Date' },
  { key: 'notes', label: 'Notes' },
];

const PLAN_FIELD_DESCRIPTORS: readonly FieldDescriptor[] = [
  { key: 'plan_name', label: 'Membership Plan' },
  { key: 'plan_start_date', label: 'Plan Start Date' },
];

const PAYMENT_FIELD_DESCRIPTORS: readonly FieldDescriptor[] = [
  { key: 'amount_paid', label: 'Amount Paid (INR)' },
  { key: 'payment_method', label: 'Payment Method' },
];

export function ExcelImportDialog({
  open,
  userRole,
  existingMembers,
  onClose,
  onImported,
}: ExcelImportDialogProps) {
  const caps = getRoleCapabilities(userRole);
  const allowPlanAssignment = caps.assignPlans;
  const allowPaymentRecording = caps.recordPayments;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tableCaptionId = useId();
  const progressLabelId = useId();
  const sheetSelectId = useId();

  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<SpreadsheetSheet[]>([]);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [deselectedIds, setDeselectedIds] = useState<Set<string>>(() => new Set());
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [importSummary, setImportSummary] = useState<{
    createdCount: number;
    plansAssignedCount: number;
    failures: Array<{ rowNumber: number; name: string; reason: string }>;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setSheets([]);
    setSelectedSheetIdx(0);
    setMapping(null);
    setDeselectedIds(new Set());
    setDragging(false);
    setParsing(false);
    setParseError(null);
    setImporting(false);
    setProgress(null);
    setImportSummary(null);

    if (!allowPlanAssignment) {
      setPlans([]);
      return;
    }

    let cancelled = false;
    gymService
      .listPlans()
      .then((list) => {
        if (!cancelled) setPlans(list);
      })
      .catch(() => {
        if (!cancelled) setPlans([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, allowPlanAssignment]);

  const existingPhones = useMemo(
    () => new Set(existingMembers.map((m) => m.phone)),
    [existingMembers],
  );

  const activeSheet = sheets[selectedSheetIdx] ?? null;

  const previewRows = useMemo<ParsedMemberImportRow[]>(() => {
    if (!activeSheet || !mapping) return [];
    return buildMemberImportPreview({
      rows: activeSheet.rows,
      mapping,
      existingPhones,
      plans,
      allowPlanAssignment,
      allowPaymentRecording,
      todayIst: getTodayIstIso(),
    });
  }, [activeSheet, mapping, existingPhones, plans, allowPlanAssignment, allowPaymentRecording]);

  const counts = useMemo(() => {
    let ready = 0;
    let duplicates = 0;
    let invalid = 0;
    for (const row of previewRows) {
      if (row.status === 'ready') ready += 1;
      else if (row.status === 'duplicate_existing' || row.status === 'duplicate_file') duplicates += 1;
      else invalid += 1;
    }
    return { total: previewRows.length, ready, duplicates, invalid };
  }, [previewRows]);

  const selectedReadyRows = useMemo(
    () => previewRows.filter((row) => row.status === 'ready' && !deselectedIds.has(row.id)),
    [previewRows, deselectedIds],
  );

  const visibleFieldDescriptors = useMemo(() => {
    const list: FieldDescriptor[] = [...CORE_FIELD_DESCRIPTORS];
    if (allowPlanAssignment) {
      list.push(...PLAN_FIELD_DESCRIPTORS);
    }
    if (allowPlanAssignment && allowPaymentRecording) {
      list.push(...PAYMENT_FIELD_DESCRIPTORS);
    }
    return list;
  }, [allowPlanAssignment, allowPaymentRecording]);

  async function loadSpreadsheet(file: File) {
    setParsing(true);
    setParseError(null);
    setImportSummary(null);
    setProgress(null);
    try {
      const parsedSheets = await parseSpreadsheetFile(file, file.name);
      const preferredIdx = Math.max(
        0,
        parsedSheets.findIndex((s) => s.name.toLowerCase().includes('member')),
      );
      const initialSheet = parsedSheets[preferredIdx];
      setFileName(file.name);
      setSheets(parsedSheets);
      setSelectedSheetIdx(preferredIdx);
      setMapping(detectColumnMapping(initialSheet.headers));
      setDeselectedIds(new Set());
    } catch (err) {
      setSheets([]);
      setMapping(null);
      setFileName('');
      setParseError(err instanceof Error ? err.message : 'Could not read spreadsheet file.');
    } finally {
      setParsing(false);
    }
  }

  function handleSheetSwitch(nextIdx: number) {
    const nextSheet = sheets[nextIdx];
    if (!nextSheet) return;
    setSelectedSheetIdx(nextIdx);
    setMapping(detectColumnMapping(nextSheet.headers));
    setDeselectedIds(new Set());
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (importing || parsing) return;
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      void loadSpreadsheet(droppedFile);
    }
  }

  async function handleDownloadTemplate() {
    setDownloadingTemplate(true);
    try {
      const blob = await buildSampleMembersTemplateBlob({
        plans,
        includePlanColumns: allowPlanAssignment,
        includePaymentColumns: allowPlanAssignment && allowPaymentRecording,
        todayIst: getTodayIstIso(),
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'gym-members-template.xlsx';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to generate sample Excel file.');
    } finally {
      setDownloadingTemplate(false);
    }
  }

  function toggleRowSelection(rowId: string) {
    setDeselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }

  function toggleSelectAllReady() {
    const allReadySelected = selectedReadyRows.length === counts.ready && counts.ready > 0;
    if (allReadySelected) {
      setDeselectedIds(new Set(previewRows.filter((r) => r.status === 'ready').map((r) => r.id)));
    } else {
      setDeselectedIds(new Set());
    }
  }

  async function handleStartImport() {
    if (selectedReadyRows.length === 0 || importing) return;
    setImporting(true);
    setImportSummary(null);
    setProgress({ done: 0, total: selectedReadyRows.length });

    let createdCount = 0;
    let plansAssignedCount = 0;
    const failures: Array<{ rowNumber: number; name: string; reason: string }> = [];

    for (let i = 0; i < selectedReadyRows.length; i++) {
      const row = selectedReadyRows[i];
      try {
        const created = await gymService.createMember({
          full_name: row.full_name,
          phone: row.phone,
          phone_country_code: row.phone_country_code,
          email: row.email,
          date_of_birth: row.date_of_birth,
          joined_at: row.joined_at,
          notes: row.notes,
          status: 'inactive',
        });
        createdCount += 1;

        if (allowPlanAssignment && row.matchedPlan) {
          try {
            await gymService.assignOrRenewMembership({
              member_id: created.id,
              plan_id: row.matchedPlan.id,
              start_date: row.planStartDate,
              initial_payment:
                allowPaymentRecording && row.initialPayment
                  ? {
                      ...row.initialPayment,
                      reference: 'EXCEL_IMPORT',
                      notes: 'Imported from Excel file',
                    }
                  : undefined,
            });
            plansAssignedCount += 1;
          } catch (planErr) {
            failures.push({
              rowNumber: row.rowNumber,
              name: row.full_name,
              reason: `Member added (${created.member_code}), but plan failed: ${
                planErr instanceof ServiceError ? planErr.message : 'Unable to assign plan.'
              }`,
            });
          }
        }
      } catch (err) {
        failures.push({
          rowNumber: row.rowNumber,
          name: row.full_name,
          reason: err instanceof ServiceError ? err.message : 'Unable to save member row.',
        });
      } finally {
        setProgress({ done: i + 1, total: selectedReadyRows.length });
      }
    }

    setImporting(false);
    setImportSummary({ createdCount, plansAssignedCount, failures });
    onImported({
      createdCount,
      plansAssignedCount,
      failedCount: failures.length,
    });
  }

  function resetSelectedFile() {
    setFileName('');
    setSheets([]);
    setMapping(null);
    setDeselectedIds(new Set());
    setParseError(null);
    setProgress(null);
    setImportSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  const allReadyChecked = counts.ready > 0 && selectedReadyRows.length === counts.ready;

  const dialogFooter = importSummary ? (
    <>
      <button type="button" className="btn btn-secondary" onClick={resetSelectedFile}>
        Upload Another File
      </button>
      <button type="button" className="btn btn-primary" onClick={onClose}>
        Done
      </button>
    </>
  ) : activeSheet ? (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={importing}
        onClick={resetSelectedFile}
      >
        Choose Different File
      </button>
      <button type="button" className="btn btn-secondary" disabled={importing} onClick={onClose}>
        Cancel
      </button>
      <button
        type="button"
        className="btn btn-primary"
        disabled={importing || selectedReadyRows.length === 0}
        onClick={() => void handleStartImport()}
      >
        {importing
          ? `Importing ${progress?.done ?? 0} of ${progress?.total ?? selectedReadyRows.length}…`
          : `Import ${selectedReadyRows.length} Member${selectedReadyRows.length === 1 ? '' : 's'}`}
      </button>
    </>
  ) : (
    <button type="button" className="btn btn-secondary" onClick={onClose}>
      Cancel
    </button>
  );

  return (
    <ModalDialog
      open={open}
      title="Import Members from Excel"
      onClose={() => {
        if (!importing) onClose();
      }}
      xl
      allowLightDismiss={!importing}
      footer={dialogFooter}
    >
      <div className="form-stack">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="visually-hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) {
              void loadSpreadsheet(file);
            }
          }}
        />

        {parseError ? (
          <div className="alert alert-error" role="alert">
            <span>{parseError}</span>
          </div>
        ) : null}

        {importSummary ? (
          <div className="form-stack">
            <div
              className={`alert ${importSummary.failures.length > 0 ? 'alert-warning' : 'alert-success'}`}
              role="status"
            >
              <span>
                Imported <strong>{importSummary.createdCount}</strong> member
                {importSummary.createdCount === 1 ? '' : 's'}
                {importSummary.plansAssignedCount > 0
                  ? ` and activated ${importSummary.plansAssignedCount} membership plan${
                      importSummary.plansAssignedCount === 1 ? '' : 's'
                    }`
                  : ''}
                .
                {importSummary.failures.length > 0
                  ? ` ${importSummary.failures.length} row(s) had warnings.`
                  : ''}
              </span>
            </div>

            {importSummary.failures.length > 0 ? (
              <div className="table-wrapper import-table-wrapper" tabIndex={0} role="region" aria-label="Rows with warnings">
                <table className="data-table import-preview-table">
                  <thead>
                    <tr>
                      <th scope="col">Row</th>
                      <th scope="col">Member</th>
                      <th scope="col">Message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importSummary.failures.map((item) => (
                      <tr key={`${item.rowNumber}-${item.name}`}>
                        <th scope="row" className="mono">
                          #{item.rowNumber}
                        </th>
                        <td data-label="Member">{item.name || 'Unnamed row'}</td>
                        <td data-label="Message" style={{ color: 'var(--danger)' }}>
                          {item.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : !activeSheet ? (
          <>
            <div
              className={`import-dropzone${dragging ? ' is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <div className="import-dropzone-icon" aria-hidden="true">
                <IconUpload />
              </div>
              <div className="import-dropzone-title">
                {parsing ? 'Reading spreadsheet…' : 'Drop your Excel (.xlsx) or CSV file here'}
              </div>
              <p className="import-dropzone-sub">
                Supports columns like Full Name, Mobile Number, Email, DOB, Joined Date, Notes
                {allowPlanAssignment ? ', Membership Plan' : ''}
                {allowPlanAssignment && allowPaymentRecording ? ', Amount Paid & Method' : ''}.
              </p>
              <div className="import-dropzone-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <IconUpload />
                  <span>{parsing ? 'Reading file…' : 'Choose Excel File'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={downloadingTemplate}
                  onClick={() => void handleDownloadTemplate()}
                >
                  <IconDownload />
                  <span>{downloadingTemplate ? 'Preparing…' : 'Download Sample Excel'}</span>
                </button>
              </div>
            </div>

            {!allowPlanAssignment ? (
              <div className="alert alert-info" role="status">
                <span>
                  Imported members start as <strong>Inactive</strong>. A Gym Owner or Manager can assign plans later.
                </span>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="import-meta-bar">
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{fileName}</div>
                <div className="import-summary-pills">
                  <span className="badge badge-neutral">Total: {counts.total}</span>
                  <span className="badge badge-success">Ready: {counts.ready}</span>
                  {counts.duplicates > 0 ? (
                    <span className="badge badge-warning">Duplicates: {counts.duplicates}</span>
                  ) : null}
                  {counts.invalid > 0 ? (
                    <span className="badge badge-danger">Needs fix: {counts.invalid}</span>
                  ) : null}
                </div>
              </div>

              {sheets.length > 1 ? (
                <div className="field" style={{ minInlineSize: '190px' }}>
                  <label htmlFor={sheetSelectId} className="field-label">
                    Worksheet tab
                  </label>
                  <select
                    id={sheetSelectId}
                    className="field-select"
                    disabled={importing}
                    value={selectedSheetIdx}
                    onChange={(e) => handleSheetSwitch(Number(e.target.value))}
                  >
                    {sheets.map((s, idx) => (
                      <option key={s.name} value={idx}>
                        {s.name} ({s.rows.length} rows)
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            {mapping ? (
              <details className="import-mapping-details">
                <summary className="import-mapping-summary">
                  Column mapping ({Object.values(mapping).filter((v) => v !== null).length} matched automatically — click to adjust)
                </summary>
                <div className="import-mapping-grid">
                  {visibleFieldDescriptors.map((field) => {
                    const selectId = `map-${field.key}`;
                    return (
                      <div key={field.key} className="field">
                        <label htmlFor={selectId} className="field-label">
                          {field.label}
                        </label>
                        <select
                          id={selectId}
                          className="field-select"
                          disabled={importing}
                          value={mapping[field.key] === null ? '' : String(mapping[field.key])}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMapping((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    [field.key]: val === '' ? null : Number(val),
                                  }
                                : prev,
                            );
                            setDeselectedIds(new Set());
                          }}
                        >
                          <option value="">— Skip / Not in sheet —</option>
                          {activeSheet.headers.map((header, idx) => (
                            <option key={`${header}-${idx}`} value={idx}>
                              {header}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </details>
            ) : null}

            {progress ? (
              <div className="import-progress-box">
                <div className="import-progress-header">
                  <span id={progressLabelId} style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                    Importing members into your gym…
                  </span>
                  <span role="status" className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {progress.done} / {progress.total}
                  </span>
                </div>
                <progress
                  className="import-progress"
                  value={progress.done}
                  max={progress.total}
                  aria-labelledby={progressLabelId}
                />
              </div>
            ) : null}

            <div
              tabIndex={0}
              role="region"
              aria-labelledby={tableCaptionId}
              className="table-wrapper import-table-wrapper"
            >
              <table className="data-table import-preview-table">
                <caption id={tableCaptionId}>
                  Member preview ({selectedReadyRows.length} selected for import)
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '42px' }}>
                      <input
                        type="checkbox"
                        aria-label="Select all ready rows"
                        checked={allReadyChecked}
                        disabled={importing || counts.ready === 0}
                        onChange={toggleSelectAllReady}
                      />
                    </th>
                    <th scope="col">Row</th>
                    <th scope="col">Member</th>
                    <th scope="col">Mobile</th>
                    <th scope="col">Joined / DOB</th>
                    {allowPlanAssignment ? <th scope="col">Plan / Payment</th> : null}
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row) => {
                    const isReady = row.status === 'ready';
                    const isChecked = isReady && !deselectedIds.has(row.id);
                    const badgeClass =
                      row.status === 'ready'
                        ? 'badge-success'
                        : row.status === 'invalid'
                          ? 'badge-danger'
                          : 'badge-warning';
                    const badgeText =
                      row.status === 'ready'
                        ? 'Ready'
                        : row.status === 'duplicate_existing'
                          ? 'Already Registered'
                          : row.status === 'duplicate_file'
                            ? 'Duplicate Row'
                            : 'Needs Fix';

                    return (
                      <tr key={row.id}>
                        <td data-label="Import">
                          <input
                            type="checkbox"
                            aria-label={`Include row ${row.rowNumber} (${row.full_name || 'unnamed'})`}
                            checked={isChecked}
                            disabled={importing || !isReady}
                            onChange={() => toggleRowSelection(row.id)}
                          />
                        </td>
                        <th scope="row" className="mono">
                          #{row.rowNumber}
                        </th>
                        <td data-label="Member">
                          <div style={{ fontWeight: 600 }}>{row.full_name || '—'}</div>
                          {row.email || row.notes ? (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                              {[row.email, row.notes].filter(Boolean).join(' • ')}
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Mobile" className="tabular-nums cell-nowrap">
                          {row.phone ? formatPhoneDisplay(row.phone, row.phone_country_code) : '—'}
                        </td>
                        <td data-label="Joined / DOB">
                          <div>{formatIndiaDate(row.joined_at)}</div>
                          {row.date_of_birth ? (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                              DOB: {formatIndiaDate(row.date_of_birth)}
                            </div>
                          ) : null}
                        </td>
                        {allowPlanAssignment ? (
                          <td data-label="Plan / Payment">{formatImportedRowPlanSummary(row)}</td>
                        ) : null}
                        <td data-label="Status">
                          <span className={`badge ${badgeClass}`}>{badgeText}</span>
                          {row.issues.length > 0 ? (
                            <div style={{ fontSize: '0.76rem', color: 'var(--danger)', marginTop: '0.2rem' }}>
                              {row.issues.join(' • ')}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
