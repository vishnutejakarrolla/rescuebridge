import type { ChecklistItem, ChecklistPriorityGroup } from '../types/incident';

export const BASELINE_CHECKLIST: Array<{
  priority_group: ChecklistPriorityGroup;
  text: string;
}> = [
  {
    priority_group: 'SCENE_SAFETY',
    text: 'Move to a safe spot away from traffic, fire, smoke, or downed power lines.',
  },
  {
    priority_group: 'SCENE_SAFETY',
    text: 'Check the exact street address, cross-street, or landmark so help can find you quickly.',
  },
  {
    priority_group: 'RESPONDER_PREP',
    text: 'Count how many people are involved and note if anyone cannot move safely on their own.',
  },
  {
    priority_group: 'RESPONDER_PREP',
    text: 'Double-check any highlighted details above before sharing your summary with responders.',
  },
];

export function buildChecklist(
  suggestedActions: Array<{ priority_group: ChecklistPriorityGroup; text: string }> = []
): ChecklistItem[] {
  const combined: ChecklistItem[] = [];
  const seen = new Set<string>();

  const addItem = (
    priority_group: ChecklistPriorityGroup,
    text: string,
    source: ChecklistItem['source']
  ) => {
    const normalized = text.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    combined.push({
      id: `chk_${Math.random().toString(36).slice(2, 10)}`,
      priority_group,
      text: text.trim(),
      completed: false,
      source,
    });
  };

  for (const item of BASELINE_CHECKLIST) {
    if (item.priority_group === 'SCENE_SAFETY') {
      addItem('SCENE_SAFETY', item.text, 'BASELINE');
    }
  }
  for (const item of suggestedActions) {
    if (item.priority_group === 'SCENE_SAFETY') {
      addItem('SCENE_SAFETY', item.text, 'AI_SUGGESTED');
    }
  }
  for (const item of BASELINE_CHECKLIST) {
    if (item.priority_group === 'RESPONDER_PREP') {
      addItem('RESPONDER_PREP', item.text, 'BASELINE');
    }
  }
  for (const item of suggestedActions) {
    if (item.priority_group === 'RESPONDER_PREP') {
      addItem('RESPONDER_PREP', item.text, 'AI_SUGGESTED');
    }
  }

  return combined;
}
