import { useEffect, useRef, useState } from 'react';
import { Check, ClipboardCopy, Download, X } from 'lucide-react';
import type { IncidentRecord } from '../types/incident';
import {
  formatDispatchSummaryText,
  formatJsonReport,
  formatMarkdownReport,
  getIncidentOverallStatus,
} from '../utils/reportExport';

interface ExportModalProps {
  incident: IncidentRecord;
  isOpen: boolean;
  onClose: () => void;
}

export function ExportModal({ incident, isOpen, onClose }: ExportModalProps) {
  const [format, setFormat] = useState<'md' | 'json'>('md');
  const [copied, setCopied] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogPanelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogPanelRef.current) {
        const focusable = Array.from(
          dialogPanelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const overall = getIncidentOverallStatus(incident);
  const summaryText = formatDispatchSummaryText(incident);
  const fileContent =
    format === 'md'
      ? formatMarkdownReport(incident)
      : formatJsonReport(incident);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleDownload = () => {
    const mimeType = format === 'md' ? 'text/markdown' : 'application/json';
    const blob = new Blob([fileContent], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rescuebridge-summary.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#202522]/40 flex items-center justify-center p-4"
    >
      <div
        ref={dialogPanelRef}
        className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_12px_32px_rgba(32,37,34,0.12)] w-full max-w-2xl max-h-[84vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#E9EAE6] flex items-center justify-between gap-3">
          <div>
            <h2
              id="export-modal-title"
              className="text-base font-semibold text-[#202522]"
            >
              Share or Download Report
            </h2>
            <p className="text-xs text-[#555A55] mt-0.5">
              Verified details are clearly separated from unverified or unknown information.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-2 rounded-lg text-[#555A55] hover:text-[#202522] hover:bg-[#F8F8F6] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-[#E9EAE6] flex flex-wrap items-center justify-between gap-2 bg-[#F8F8F6]">
          <div className="flex items-center gap-2" role="group" aria-label="Export format">
            <button
              type="button"
              onClick={() => setFormat('md')}
              aria-pressed={format === 'md'}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                format === 'md'
                  ? 'bg-[#202522] text-white border-[#202522]'
                  : 'bg-[#FFFFFF] text-[#555A55] border-[#E9EAE6] hover:text-[#202522]'
              }`}
            >
              Readable Note (.md)
            </button>
            <button
              type="button"
              onClick={() => setFormat('json')}
              aria-pressed={format === 'json'}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                format === 'json'
                  ? 'bg-[#202522] text-white border-[#202522]'
                  : 'bg-[#FFFFFF] text-[#555A55] border-[#E9EAE6] hover:text-[#202522]'
              }`}
            >
              Structured Data (.json)
            </button>
          </div>

          <span
            className={`px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
              overall === 'VERIFIED'
                ? 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {overall === 'VERIFIED' ? 'Verified' : 'Unverified'}
          </span>
        </div>

        <div className="p-5 overflow-y-auto flex-1 bg-[#F8F8F6]">
          <pre className="p-4 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs text-[#202522] whitespace-pre-wrap break-words leading-relaxed font-sans">
            {fileContent}
          </pre>
        </div>

        <div className="px-6 py-4 border-t border-[#E9EAE6] bg-[#FFFFFF] flex flex-wrap items-center justify-end gap-2.5">
          <span className="sr-only" role="status" aria-live="polite">
            {copied ? 'Dispatch summary copied to clipboard.' : ''}
          </span>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#3E6349]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <ClipboardCopy className="w-3.5 h-3.5 text-[#555A55]" aria-hidden="true" />
                Copy Text Summary
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download .{format}
          </button>
        </div>
      </div>
    </div>
  );
}
