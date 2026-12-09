import { Baby, Flame, HeartPulse, Phone, Shield } from 'lucide-react';

export interface IndiaEmergencyContact {
  id: string;
  name: string;
  number: string;
  description: string;
  officialUrl: string;
  officialLabel: string;
  icon: typeof Phone;
  primary?: boolean;
}

export const INDIA_EMERGENCY_CONTACTS: IndiaEmergencyContact[] = [
  {
    id: 'national',
    name: 'National Emergency (All-in-One)',
    number: '112',
    description: 'Police, Fire & Ambulance unified helpline',
    officialUrl: 'https://112.gov.in/',
    officialLabel: '112.gov.in',
    icon: Phone,
    primary: true,
  },
  {
    id: 'ambulance-108',
    name: 'Ambulance / Emergency Medical',
    number: '108',
    description: '24x7 emergency ambulance & trauma response',
    officialUrl: 'https://www.emri.in/',
    officialLabel: 'emri.in',
    icon: HeartPulse,
  },
  {
    id: 'ambulance-102',
    name: 'National Ambulance Service',
    number: '102',
    description: 'Medical transport & maternal/child ambulance',
    officialUrl: 'https://nhm.gov.in/',
    officialLabel: 'nhm.gov.in',
    icon: HeartPulse,
  },
  {
    id: 'childline-1098',
    name: 'Childline (Child Labour & Protection)',
    number: '1098',
    description: '24x7 toll-free helpline for children in distress or child labour',
    officialUrl: 'https://pencil.gov.in/',
    officialLabel: 'pencil.gov.in',
    icon: Baby,
  },
  {
    id: 'police-100',
    name: 'Police Helpline',
    number: '100',
    description: 'Crime, accidents, and law enforcement assistance',
    officialUrl: 'https://digitalpolice.gov.in/',
    officialLabel: 'digitalpolice.gov.in',
    icon: Shield,
  },
  {
    id: 'fire-101',
    name: 'Fire & Rescue',
    number: '101',
    description: 'Fire emergencies, smoke, and rescue operations',
    officialUrl: 'https://dgfscdhg.gov.in/',
    officialLabel: 'dgfscdhg.gov.in',
    icon: Flame,
  },
];

export function getContactByNumber(
  number: string
): IndiaEmergencyContact | undefined {
  return INDIA_EMERGENCY_CONTACTS.find((c) => c.number === number);
}

/**
 * Returns true on mobile phones / touch handsets (redirect to tel: dialer).
 * Returns false on laptops / desktops (open official emergency portal).
 */
export function isMobilePhoneDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(
      ua
    )
  ) {
    return true;
  }
  if (
    typeof window !== 'undefined' &&
    window.innerWidth <= 768 &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  ) {
    return true;
  }
  return false;
}
