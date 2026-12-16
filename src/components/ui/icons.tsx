type IconProps = { className?: string };

function icon(children: React.ReactNode, className?: string) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ?? 'size-5'}
    >
      {children}
    </svg>
  );
}

export const CheckIcon = ({ className }: IconProps) =>
  icon(<path d="m5 12 4.5 4.5L19 7" />, className);
export const XIcon = ({ className }: IconProps) =>
  icon(<path d="M6 6l12 12M18 6 6 18" />, className);
export const ChevronLeftIcon = ({ className }: IconProps) =>
  icon(<path d="m15 6-6 6 6 6" />, className);
export const ChevronRightIcon = ({ className }: IconProps) =>
  icon(<path d="m9 6 6 6-6 6" />, className);
export const ArrowRightIcon = ({ className }: IconProps) =>
  icon(
    <>
      <path d="M4 12h16" />
      <path d="m14 6 6 6-6 6" />
    </>,
    className,
  );
export const ClockIcon = ({ className }: IconProps) =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>,
    className,
  );
export const PhoneIcon = ({ className }: IconProps) =>
  icon(
    <path d="M6.5 4h3l1.5 4-2 1.5a12 12 0 0 0 5.5 5.5L16 13l4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4Z" />,
    className,
  );
export const DateIcon = ({ className }: IconProps) =>
  icon(
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </>,
    className,
  );
export const ScissorsIcon = ({ className }: IconProps) =>
  icon(
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="6" cy="18" r="2.5" />
      <path d="M8 8l11 11M8 16 19 5" />
    </>,
    className,
  );
export const PlusIcon = ({ className }: IconProps) =>
  icon(<path d="M12 5v14M5 12h14" />, className);
export const SunIcon = ({ className }: IconProps) =>
  icon(
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </>,
    className,
  );
export const MoonIcon = ({ className }: IconProps) =>
  icon(<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />, className);
export const AlertIcon = ({ className }: IconProps) =>
  icon(
    <>
      <path d="M12 4 3 20h18L12 4Z" />
      <path d="M12 10v4M12 17.5v.5" />
    </>,
    className,
  );
export const UserIcon = ({ className }: IconProps) =>
  icon(
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>,
    className,
  );
export const SettingsIcon = ({ className }: IconProps) =>
  icon(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
    </>,
    className,
  );
export const HomeIcon = ({ className }: IconProps) =>
  icon(
    <>
      <path d="m3 11 9-8 9 8" />
      <path d="M5 10v10h14V10" />
    </>,
    className,
  );
export const LockIcon = ({ className }: IconProps) =>
  icon(
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>,
    className,
  );
export const MessageIcon = ({ className }: IconProps) =>
  icon(<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-5A8 8 0 1 1 21 12Z" />, className);
