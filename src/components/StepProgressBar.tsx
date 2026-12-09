import { Check, Cpu, FileText, Send, UserCheck } from 'lucide-react';

export type WorkflowStep = 1 | 2 | 3 | 4;

const STEPS: Array<{
  step: WorkflowStep;
  label: string;
  icon: typeof FileText;
}> = [
  { step: 1, label: 'Create Report', icon: FileText },
  { step: 2, label: 'AI Analysis', icon: Cpu },
  { step: 3, label: 'Review & Verify', icon: UserCheck },
  { step: 4, label: 'Submit Report', icon: Send },
];

export function StepProgressBar({
  currentStep,
}: {
  currentStep: WorkflowStep;
}) {
  return (
    <nav
      aria-label="Report workflow progress"
      className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-3 sm:p-4"
    >
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {STEPS.map(({ step, label, icon: Icon }) => {
          const isCompleted = currentStep > step;
          const isActive = currentStep === step;

          return (
            <li
              key={step}
              aria-current={isActive ? 'step' : undefined}
              className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs transition-colors min-w-0 ${
                isCompleted
                  ? 'bg-[#F0F4F1] border-[#D4DDD6] text-[#3E6349]'
                  : isActive
                    ? 'bg-[#FDF1F0] border-[#F2C7C4] text-[#202522]'
                    : 'bg-[#F8F8F6] border-[#E9EAE6] text-[#555A55]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 font-semibold ${
                  isCompleted
                    ? 'bg-[#3E6349] text-white'
                    : isActive
                      ? 'bg-[#D94A43] text-white'
                      : 'bg-[#FFFFFF] border border-[#E9EAE6] text-[#555A55]'
                }`}
              >
                {isCompleted ? (
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </span>

              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#555A55]">
                  Step {step}
                </span>
                <span className="block font-semibold truncate">{label}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
