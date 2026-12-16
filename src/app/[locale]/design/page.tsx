import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { buttonStyles } from '@/components/ui/button';
import { inputStyles } from '@/components/ui/field';
import {
  AlertIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  DateIcon,
  HomeIcon,
  LockIcon,
  MessageIcon,
  MoonIcon,
  PhoneIcon,
  PlusIcon,
  ScissorsIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
  XIcon,
} from '@/components/ui/icons';
import { ThemeToggle } from '@/components/ui/theme-toggle';

const SWATCHES = [
  ['bg', '--bg'],
  ['surface', '--surface'],
  ['surface-2', '--surface-2'],
  ['ink', '--ink'],
  ['muted', '--muted'],
  ['line', '--line'],
  ['accent', '--accent'],
  ['accent-soft', '--accent-soft'],
  ['success', '--success'],
  ['danger', '--danger'],
] as const;

const TYPE_SCALE = [
  ['caption', 'text-caption'],
  ['body', 'text-body'],
  ['lead', 'text-lead'],
  ['title', 'text-title'],
  ['h2', 'text-h2'],
  ['h1', 'text-h1'],
] as const;

const ICONS = [
  ['check', CheckIcon],
  ['x', XIcon],
  ['chevron-left', ChevronLeftIcon],
  ['chevron-right', ChevronRightIcon],
  ['clock', ClockIcon],
  ['phone', PhoneIcon],
  ['date', DateIcon],
  ['scissors', ScissorsIcon],
  ['plus', PlusIcon],
  ['sun', SunIcon],
  ['moon', MoonIcon],
  ['alert', AlertIcon],
  ['user', UserIcon],
  ['settings', SettingsIcon],
  ['home', HomeIcon],
  ['lock', LockIcon],
  ['message', MessageIcon],
] as const;

export default async function DesignPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (process.env.NODE_ENV === 'production' && process.env.SHOW_DESIGN !== '1') notFound();

  return (
    <div className="flex flex-col gap-10 py-6">
      <header>
        <p className="text-caption uppercase tracking-widest text-muted">Design system</p>
        <h1 className="mt-1 text-h1 font-semibold tracking-tight">Calm, sharp, premium-simple</h1>
        <div className="mt-4 max-w-sm">
          <ThemeToggle
            groupLabel="Theme"
            labels={{ system: 'Système', light: 'Clair', dark: 'Sombre' }}
          />
        </div>
      </header>

      <section aria-labelledby="colors">
        <h2 id="colors" className="text-h2 font-semibold">
          Couleurs
        </h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {SWATCHES.map(([name, token]) => (
            <li key={name} className="rounded-card border border-line bg-surface p-2">
              <div
                className="h-16 rounded-control border border-line"
                style={{ backgroundColor: `var(${token})` }}
              />
              <p className="mt-2 text-caption font-medium">{name}</p>
              <p className="text-caption text-muted">{token}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="type">
        <h2 id="type" className="text-h2 font-semibold">
          Typographie
        </h2>
        <ul className="mt-4 flex flex-col gap-3">
          {TYPE_SCALE.map(([name, className]) => (
            <li key={name} className="flex items-baseline gap-4 border-b border-line pb-3">
              <span className="w-20 shrink-0 text-caption text-muted">{name}</span>
              <span className={`${className} font-medium`}>Fade — 14:30 — حلاقة</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="buttons">
        <h2 id="buttons" className="text-h2 font-semibold">
          Boutons
        </h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={buttonStyles('primary')}>
            Réserver
          </button>
          <button type="button" className={buttonStyles('secondary')}>
            Secondaire
          </button>
          <button type="button" className={buttonStyles('ghost')}>
            Fantôme
          </button>
          <button type="button" className={buttonStyles('danger')}>
            Annuler
          </button>
          <button type="button" disabled className={buttonStyles('primary')}>
            Désactivé
          </button>
        </div>
      </section>

      <section aria-labelledby="fields">
        <h2 id="fields" className="text-h2 font-semibold">
          Champs
        </h2>
        <div className="mt-4 grid max-w-md gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="design-name" className="text-caption font-medium">
              Nom
            </label>
            <input id="design-name" className={inputStyles} defaultValue="Ahmed" />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="design-error" className="text-caption font-medium">
              Téléphone
            </label>
            <input
              id="design-error"
              className={inputStyles}
              aria-invalid="true"
              aria-describedby="design-error-text"
              dir="ltr"
              defaultValue="+216 12 34"
            />
            <p id="design-error-text" className="text-caption text-danger">
              Numéro de téléphone invalide.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="chips">
        <h2 id="chips" className="text-h2 font-semibold">
          Chips et cartes
        </h2>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="rounded-chip border border-line bg-surface px-4 py-2 text-caption">
            09:00
          </span>
          <span className="rounded-chip border border-accent-strong bg-accent px-4 py-2 text-caption font-semibold text-on-accent">
            09:15
          </span>
          <span className="rounded-chip border border-line bg-surface-2 px-4 py-2 text-caption text-muted">
            Fermé
          </span>
        </div>
        <div className="mt-4 rounded-card border border-line bg-surface p-5">
          <p className="text-lead font-semibold">Coupe + barbe</p>
          <p className="mt-1 text-caption text-muted">
            45 min · <bdi dir="ltr">14:30</bdi>
          </p>
        </div>
      </section>

      <section aria-labelledby="icons">
        <h2 id="icons" className="text-h2 font-semibold">
          Icônes
        </h2>
        <div className="mt-4 flex flex-wrap gap-4">
          {ICONS.map(([name, Icon]) => (
            <span
              key={name}
              className="flex size-11 items-center justify-center rounded-control border border-line bg-surface"
            >
              <Icon />
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
