'use client';

import { useEffect, useState } from 'react';
import { MoonIcon, SunIcon } from './icons';

type Theme = 'system' | 'light' | 'dark';

export function ThemeToggle({
  labels,
  groupLabel,
}: {
  labels: Record<Theme, string>;
  groupLabel: string;
}) {
  const [theme, setTheme] = useState<Theme>('system');

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') setTheme(saved);
  }, []);

  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
      localStorage.removeItem('theme');
    } else {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem('theme', theme);
    }
  }, [theme]);

  const options: Theme[] = ['system', 'light', 'dark'];
  return (
    <fieldset className="m-0 flex min-w-0 rounded-chip border border-line bg-surface p-0.5">
      <legend className="sr-only">{groupLabel}</legend>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={theme === option}
          onClick={() => setTheme(option)}
          className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-chip px-2 text-caption font-medium ${
            theme === option ? 'bg-ink text-bg' : 'text-muted hover:text-ink'
          }`}
        >
          {option === 'light' ? <SunIcon className="size-4" /> : null}
          {option === 'dark' ? <MoonIcon className="size-4" /> : null}
          {labels[option]}
        </button>
      ))}
    </fieldset>
  );
}
