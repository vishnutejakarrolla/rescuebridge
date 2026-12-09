import {
  Car,
  CloudLightning,
  Flame,
  HeartPulse,
  HelpCircle,
  ShieldAlert,
  Wind,
  Zap,
} from 'lucide-react';
import type { IncidentCategory } from '../types/incident';

export interface CategoryMeta {
  category: IncidentCategory;
  icon: typeof Car;
  badgeClass: string;
  barClass: string;
  immediatePrecautionTitle: string;
  immediatePrecautionText: string;
}

export const CATEGORY_META_LIST: CategoryMeta[] = [
  {
    category: 'Road accident',
    icon: Car,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    barClass: 'bg-amber-600',
    immediatePrecautionTitle: 'Traffic & Collision Safety',
    immediatePrecautionText:
      'Move to a safe shoulder away from moving traffic, switch on hazard lights if safe, and avoid moving injured persons unless there is immediate fire or traffic danger.',
  },
  {
    category: 'Medical emergency',
    icon: HeartPulse,
    badgeClass: 'bg-[#FDF1F0] text-[#B83B35] border-[#F2C7C4]',
    barClass: 'bg-[#D94A43]',
    immediatePrecautionTitle: 'Immediate Medical Dispatch',
    immediatePrecautionText:
      'Call 112 or Ambulance 108 directly if someone is in urgent distress. Keep the person still and monitored, and do not wait to complete this form before calling for help.',
  },
  {
    category: 'Fire',
    icon: Flame,
    badgeClass: 'bg-[#FDF1F0] text-[#B83B35] border-[#F2C7C4]',
    barClass: 'bg-[#D94A43]',
    immediatePrecautionTitle: 'Fire & Smoke Evacuation',
    immediatePrecautionText:
      'Evacuate immediately, stay low beneath smoke, close doors behind you if safe, and never use elevators or re-enter a burning area.',
  },
  {
    category: 'Natural disaster',
    icon: CloudLightning,
    badgeClass: 'bg-[#F0F4F1] text-[#3F5243] border-[#D4DDD6]',
    barClass: 'bg-[#738477]',
    immediatePrecautionTitle: 'Flood, Storm & Disaster Safety',
    immediatePrecautionText:
      'Move to higher ground or sturdy shelter away from rising water, unstable walls, and windows. Never walk or drive through moving floodwater.',
  },
  {
    category: 'Gas or chemical emergency',
    icon: Wind,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    barClass: 'bg-amber-700',
    immediatePrecautionTitle: 'Vapor & Ignition Hazard',
    immediatePrecautionText:
      'Move upwind into fresh air right away. Do not light matches, start engines, or flip electrical switches nearby.',
  },
  {
    category: 'Electrical emergency',
    icon: Zap,
    badgeClass: 'bg-[#FDF1F0] text-[#B83B35] border-[#F2C7C4]',
    barClass: 'bg-[#D94A43]',
    immediatePrecautionTitle: 'High-Voltage Electrical Warning',
    immediatePrecautionText:
      'Stay at least 10 meters away from downed wires and standing water. Treat every hanging or fallen cable as energized.',
  },
  {
    category: 'Public safety',
    icon: ShieldAlert,
    badgeClass: 'bg-[#F4F5F2] text-[#202522] border-[#E9EAE6]',
    barClass: 'bg-[#202522]',
    immediatePrecautionTitle: 'Personal & Crowd Safety',
    immediatePrecautionText:
      'Move to a safe, well-lit location away from conflict or hazard. Call 112 or Police 100 directly if anyone faces an active threat.',
  },
  {
    category: 'Other',
    icon: HelpCircle,
    badgeClass: 'bg-[#F4F5F2] text-[#525753] border-[#E9EAE6]',
    barClass: 'bg-[#737873]',
    immediatePrecautionTitle: 'General Scene Safety',
    immediatePrecautionText:
      'Move to a safe, visible spot away from immediate danger and call 112 directly if urgent assistance is needed.',
  },
];

const LEGACY_TO_NEW: Record<string, IncidentCategory> = {
  'Road Accident': 'Road accident',
  'Medical Distress': 'Medical emergency',
  'Fire and Smoke': 'Fire',
  'Flood/Water Rescue': 'Natural disaster',
  'Gas/Chemical Leak': 'Gas or chemical emergency',
  'Electrical Hazard': 'Electrical emergency',
};

export function getCategoryMeta(category: string): CategoryMeta {
  const normalized =
    LEGACY_TO_NEW[category] ?? (category as IncidentCategory);
  return (
    CATEGORY_META_LIST.find((m) => m.category === normalized) ??
    CATEGORY_META_LIST[CATEGORY_META_LIST.length - 1]
  );
}
