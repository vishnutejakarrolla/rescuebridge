import { useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Plus,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type {
  ChecklistItem,
  ChecklistPriorityGroup,
} from '../types/incident';

interface ActionChecklistProps {
  checklist: ChecklistItem[];
  onToggleItem: (id: string) => void;
  onAddItem: (priorityGroup: ChecklistPriorityGroup, text: string) => void;
  onCopySummary: () => void;
  copySuccess: boolean;
  onOpenExport: () => void;
}

export function ActionChecklist({
  checklist,
  onToggleItem,
  onAddItem,
  onCopySummary,
  copySuccess,
  onOpenExport,
}: ActionChecklistProps) {
  const [newText, setNewText] = useState('');
  const [newGroup, setNewGroup] =
    useState<ChecklistPriorityGroup>('SCENE_SAFETY');

  const sceneSafetyItems = checklist.filter(
    (item) => item.priority_group === 'SCENE_SAFETY'
  );
  const responderPrepItems = checklist.filter(
    (item) => item.priority_group === 'RESPONDER_PREP'
  );

  const completedCount = checklist.filter((i) => i.completed).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    onAddItem(newGroup, newText.trim());
    setNewText('');
  };

  const renderGroup = (
    title: string,
    subtitle: string,
    items: ChecklistItem[],
    isFirst: boolean
  ) => (
    <div className="space-y-2.5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#202522] flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isFirst ? 'bg-[#D94A43]' : 'bg-[#738477]'
              }`}
              aria-hidden="true"
            />
            <span className="break-words">{title}</span>
          </h3>
          <p className="text-xs text-[#555A55] pl-4 break-words">{subtitle}</p>
        </div>
        <span className="text-xs font-medium text-[#555A55] shrink-0">
          {items.filter((i) => i.completed).length} of {items.length} done
        </span>
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              role="checkbox"
              aria-checked={item.completed}
              onClick={() => onToggleItem(item.id)}
              className={`w-full flex items-start gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer min-h-[50px] ${
                item.completed
                  ? 'bg-[#F0F4F1] border-[#D4DDD6] text-[#3E6349]'
                  : 'bg-[#F8F8F6] border-[#E9EAE6] hover:bg-[#FFFFFF] text-[#202522]'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  item.completed
                    ? 'bg-[#738477] border-[#738477] text-white'
                    : 'bg-[#FFFFFF] border-[#C4C7C2] text-transparent'
                }`}
                aria-hidden="true"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              </span>
              <span
                className={`text-sm leading-snug min-w-0 flex-1 [overflow-wrap:anywhere] ${
                  item.completed
                    ? 'line-through text-[#596D5F] font-medium'
                    : 'font-medium text-[#202522]'
                }`}
              >
                {item.text}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <section
      aria-label="Emergency Action Checklist"
      className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-5 min-w-0 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#F0F4F1] border border-[#D4DDD6] text-[#3E6349] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#202522]">
              Emergency Action Checklist
            </h2>
            <p className="text-xs text-[#555A55]">
              {completedCount} of {checklist.length} steps completed
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-5">
        {renderGroup(
          'First: Keep everyone safe',
          'Immediate surroundings and personal safety',
          sceneSafetyItems,
          true
        )}

        {renderGroup(
          'Next: Help responders find you',
          'Preparation while help is on the way',
          responderPrepItems,
          false
        )}
      </div>

      <form
        onSubmit={handleAdd}
        className="pt-4 border-t border-[#E9EAE6] grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)_auto] gap-2 w-full min-w-0"
      >
        <select
          aria-label="Step timing"
          value={newGroup}
          onChange={(e) =>
            setNewGroup(e.target.value as ChecklistPriorityGroup)
          }
          className="w-full sm:w-auto px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] text-xs font-medium text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477] min-h-[40px]"
        >
          <option value="SCENE_SAFETY">Safety First</option>
          <option value="RESPONDER_PREP">For Responders</option>
        </select>
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add your own step..."
          className="w-full min-w-0 px-3.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477] min-h-[40px]"
        />
        <button
          type="submit"
          disabled={!newText.trim()}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] disabled:opacity-45 text-[#202522] text-xs font-semibold cursor-pointer disabled:cursor-not-allowed min-h-[40px] shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          Add
        </button>
      </form>

      <div className="pt-4 border-t border-[#E9EAE6] flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onCopySummary}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-[#202522] text-sm font-semibold transition-colors cursor-pointer min-h-[44px]"
        >
          <ClipboardCopy className="w-4 h-4 text-[#555A55] shrink-0" aria-hidden="true" />
          {copySuccess ? 'Copied to Clipboard' : 'Copy Report'}
        </button>
        <button
          type="button"
          onClick={onOpenExport}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-sm font-semibold transition-colors cursor-pointer min-h-[44px]"
        >
          <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          Share / Download Report
        </button>
      </div>
    </section>
  );
}
