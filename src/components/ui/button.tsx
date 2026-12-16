import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-bg hover:opacity-90',
  secondary: 'border border-line bg-surface text-ink hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-danger text-on-danger hover:opacity-90',
};

export function buttonStyles(variant: ButtonVariant = 'primary', extra = ''): string {
  return [
    'press inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control px-5 text-body font-semibold',
    'transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto',
    VARIANTS[variant],
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  loading,
  children,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonStyles(variant, className)}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <span className="size-4 animate-pulse rounded-full bg-current" aria-hidden />
      ) : null}
      {children}
    </button>
  );
}
