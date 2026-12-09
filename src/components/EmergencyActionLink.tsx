import type { ReactNode } from 'react';
import {
  getContactByNumber,
  isMobilePhoneDevice,
} from '../data/emergencyContacts';

interface EmergencyActionLinkProps {
  number: string;
  className?: string;
  ariaLabel?: string;
  title?: string;
  onClick?: () => void;
  children: ReactNode;
}

/**
 * On mobile phones, redirects directly to the native phone dialer (tel:<number>).
 * On laptops/desktops, opens the official government/service website for that category.
 */
export function EmergencyActionLink({
  number,
  className,
  ariaLabel,
  title,
  onClick,
  children,
}: EmergencyActionLinkProps) {
  const contact = getContactByNumber(number);
  const isPhone = isMobilePhoneDevice();

  const href = isPhone
    ? `tel:${number}`
    : (contact?.officialUrl ?? `https://112.gov.in/`);

  const target = isPhone ? undefined : '_blank';
  const rel = isPhone ? undefined : 'noopener noreferrer';

  const resolvedTitle =
    title ??
    (isPhone
      ? `Dial ${number} on phone`
      : `Open official ${contact?.name ?? number} website (${contact?.officialLabel ?? '112.gov.in'}) · Dial ${number} on phone`);

  return (
    <a
      href={href}
      target={target}
      rel={rel}
      aria-label={ariaLabel}
      title={resolvedTitle}
      onClick={onClick}
      className={className}
    >
      {children}
    </a>
  );
}
