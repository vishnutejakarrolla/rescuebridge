import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Phone,
  Shield,
} from 'lucide-react';
import {
  INDIA_EMERGENCY_CONTACTS,
  isMobilePhoneDevice,
} from '../data/emergencyContacts';
import { EmergencyActionLink } from './EmergencyActionLink';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/report', label: 'Report Emergency' },
  { to: '/my-reports', label: 'My Reports' },
];

export function EmergencyBar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const isPhone = isMobilePhoneDevice();

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
        toggleBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleCopy = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedNumber(num);
      window.setTimeout(() => setCopiedNumber(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <header className="sticky top-0 z-50 bg-[#FFFFFF] border-b border-[#E9EAE6]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Minimal RescueBridge Brand Logo */}
        <Link to="/" className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#202522] text-white flex items-center justify-center shrink-0">
            <Shield className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="block text-base font-bold tracking-tight text-[#202522] leading-tight">
              RescueBridge
            </span>
            <span className="hidden sm:block text-[11px] text-[#555A55] truncate">
              Emergency Intake &amp; Verification
            </span>
          </div>
        </Link>

        {/* Minimal Navigation */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-1"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F0F4F1] text-[#202522] font-semibold'
                    : 'text-[#555A55] hover:text-[#202522] hover:bg-[#F8F8F6]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Emergency Call 112 + India Helplines */}
        <div ref={dropdownRef} className="relative flex items-center shrink-0">
          <div className="inline-flex items-center rounded-lg bg-[#D94A43] text-white overflow-hidden">
            <EmergencyActionLink
              number="112"
              ariaLabel="Emergency Call 112"
              className="inline-flex items-center gap-1.5 sm:gap-2 pl-2.5 sm:pl-3.5 pr-2.5 sm:pr-3 py-2 hover:bg-[#C23E37] text-xs sm:text-sm font-semibold transition-colors min-h-[40px] whitespace-nowrap"
            >
              <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Emergency 112</span>
            </EmergencyActionLink>
            <button
              ref={toggleBtnRef}
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="india-helplines-menu"
              aria-label="More India emergency numbers (Ambulance, Childline, Police, Fire)"
              className="pl-2 pr-2.5 py-2 border-l border-white/25 hover:bg-[#C23E37] transition-colors cursor-pointer min-h-[40px] flex items-center"
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          {menuOpen && (
            <div
              id="india-helplines-menu"
              role="region"
              aria-label="India Emergency Numbers"
              className="absolute right-0 top-full mt-2 w-[min(calc(100vw-2rem),24rem)] bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_8px_24px_rgba(32,37,34,0.08)] p-3 space-y-2 z-50"
            >
              <div className="px-2 py-1 border-b border-[#E9EAE6]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#202522]">
                  India Emergency Helplines
                </p>
                <p className="text-[11px] text-[#555A55]">
                  {isPhone
                    ? 'Tap any helpline to open your phone dialer.'
                    : 'Opens the official portal on laptop, or copy number.'}
                </p>
              </div>

              <ul className="space-y-1.5">
                {INDIA_EMERGENCY_CONTACTS.map((contact) => {
                  const Icon = contact.icon;
                  const isCopied = copiedNumber === contact.number;
                  return (
                    <li
                      key={contact.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border ${
                        contact.primary
                          ? 'bg-[#FDF1F0] border-[#F2C7C4]'
                          : 'bg-[#F8F8F6] border-[#E9EAE6]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            contact.primary
                              ? 'bg-[#D94A43] text-white'
                              : 'bg-[#FFFFFF] border border-[#E9EAE6] text-[#202522]'
                          }`}
                        >
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#202522] truncate">
                            {contact.name}
                          </p>
                          <p className="text-[11px] text-[#555A55] truncate">
                            {isPhone
                              ? contact.description
                              : `${contact.number} · ${contact.officialLabel}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopy(contact.number)}
                          aria-label={`Copy ${contact.number}`}
                          title={`Copy ${contact.number}`}
                          className="p-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-[#555A55] cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-[#3E6349]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <EmergencyActionLink
                          number={contact.number}
                          onClick={() => setMenuOpen(false)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                            contact.primary
                              ? 'bg-[#D94A43] hover:bg-[#C23E37] text-white'
                              : 'bg-[#202522] hover:bg-[#323835] text-white'
                          }`}
                        >
                          {isPhone ? (
                            `Call ${contact.number}`
                          ) : (
                            <>
                              <span>{contact.number}</span>
                              <ExternalLink
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                            </>
                          )}
                        </EmergencyActionLink>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden border-t border-[#E9EAE6] px-4 py-2 overflow-x-auto flex items-center gap-1.5"
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-[#202522] text-white'
                  : 'bg-[#F8F8F6] text-[#555A55] hover:text-[#202522]'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
