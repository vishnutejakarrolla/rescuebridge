import { Check, Circle, Clock } from 'lucide-react';
import type { TimelineEntry } from '../types/incident';

interface IncidentTimelineProps {
  entries: TimelineEntry[];
  variant?: 'vertical' | 'compact';
  title?: string;
}

function formatStageTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function IncidentTimeline({
  entries,
  variant = 'vertical',
  title = 'Incident Tracking Timeline',
}: IncidentTimelineProps) {
  if (variant === 'compact') {
    return (
      <div
        aria-label={title}
        className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-1"
      >
        {entries.map((entry, idx) => {
          const isCurrent = entry.active;
          const isDone = entry.completed;

          return (
            <div key={entry.stage} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                  isCurrent
                    ? 'bg-[#FDF1F0] text-[#D94A43] border-[#F2C7C4] font-semibold'
                    : isDone
                      ? 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
                      : 'bg-[#F8F8F6] text-[#555A55] border-[#E9EAE6]'
                }`}
              >
                {isDone ? (
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Circle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                )}
                <span>{entry.stage}</span>
              </span>
              {idx < entries.length - 1 && (
                <span
                  aria-hidden="true"
                  className="text-[#C4C7C2] text-[10px] select-none"
                >
                  &rarr;
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section
      aria-label={title}
      className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-[#202522]">
            {title}
          </h2>
          <p className="text-xs text-[#555A55] mt-0.5">
            Track each milestone from draft creation through confirmation, submission, and closure.
          </p>
        </div>
      </div>

      <ol className="space-y-0">
        {entries.map((entry, idx) => {
          const isLast = idx === entries.length - 1;
          const formattedTime = formatStageTimestamp(entry.timestamp);
          const isCurrent = entry.active;
          const isDone = entry.completed;

          return (
            <li
              key={entry.stage}
              aria-current={isCurrent ? 'step' : undefined}
              className="relative flex gap-3.5 sm:gap-4 pb-5 last:pb-0"
            >
              {/* Connecting vertical rail */}
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[15px] top-8 bottom-0 w-0.5 ${
                    isDone ? 'bg-[#738477]/50' : 'bg-[#E9EAE6]'
                  }`}
                />
              )}

              {/* Stage node circle */}
              <div
                className={`relative z-10 w-8 h-8 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                  isCurrent && entry.stage !== 'Closed'
                    ? 'bg-[#D94A43] border-[#F2C7C4] text-white'
                    : isDone
                      ? 'bg-[#738477] border-[#D4DDD6] text-white'
                      : 'bg-[#F8F8F6] border-[#E9EAE6] text-[#555A55]'
                }`}
              >
                {isDone ? (
                  <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </div>

              {/* Stage card body */}
              <div
                className={`flex-1 min-w-0 rounded-lg border p-3.5 transition-colors ${
                  isCurrent
                    ? entry.stage === 'Closed'
                      ? 'bg-[#F0F4F1]/70 border-[#738477]'
                      : 'bg-[#FDF1F0]/60 border-[#F2C7C4]'
                    : isDone
                      ? 'bg-[#F0F4F1]/40 border-[#D4DDD6]'
                      : 'bg-[#F8F8F6] border-[#E9EAE6]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-sm font-semibold text-[#202522]">
                      {entry.stage}
                    </span>
                    {isCurrent ? (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          entry.stage === 'Closed'
                            ? 'bg-[#F0F4F1] text-[#3E6349] border-[#D4DDD6]'
                            : 'bg-[#FDF1F0] text-[#D94A43] border-[#F2C7C4]'
                        }`}
                      >
                        Current stage
                      </span>
                    ) : isDone ? (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F0F4F1] text-[#3E6349] border border-[#D4DDD6]">
                        Completed
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#FFFFFF] text-[#555A55] border border-[#E9EAE6]">
                        Pending
                      </span>
                    )}
                  </div>

                  {formattedTime ? (
                    <time
                      dateTime={entry.timestamp ?? undefined}
                      className="text-[11px] font-medium text-[#555A55]"
                    >
                      {formattedTime}
                    </time>
                  ) : (
                    <span className="text-[11px] text-[#686D68]">
                      Not yet reached
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#555A55] mt-1 leading-relaxed [overflow-wrap:anywhere]">
                  {entry.description}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
