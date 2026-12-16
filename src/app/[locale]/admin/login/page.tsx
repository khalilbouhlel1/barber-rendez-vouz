import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buttonStyles } from '@/components/ui/button';
import { inputStyles } from '@/components/ui/field';
import { DateIcon, LockIcon } from '@/components/ui/icons';
import { isAdminLoggedIn } from '@/lib/auth';
import { loginAction } from './actions';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
};

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await isAdminLoggedIn()) redirect(`/${locale}/admin`);
  const t = await getTranslations('admin');
  const { error } = await searchParams;

  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-sm flex-col justify-center py-12">
      <div className="rounded-card border border-line bg-surface p-6">
        <div className="flex size-12 items-center justify-center rounded-control bg-surface-2 text-ink">
          <LockIcon />
        </div>
        <h1 className="mt-4 text-h2 font-semibold tracking-tight">{t('login')}</h1>
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-control border border-danger bg-surface px-4 py-3 text-caption text-danger"
          >
            {error === 'rate_limited' ? t('loginRateLimited') : t('loginError')}
          </p>
        ) : null}
        <form action={loginAction.bind(null, locale)} className="mt-5 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="email" className="text-caption font-medium">
              {t('email')}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="username"
              dir="ltr"
              className={inputStyles}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="password" className="text-caption font-medium">
              {t('password')}
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className={inputStyles}
            />
          </div>
          <button type="submit" className={buttonStyles('primary')}>
            {t('signIn')}
          </button>
        </form>
      </div>
      <p className="mt-6 flex items-center justify-center gap-2 text-caption text-muted">
        <DateIcon className="size-4" />
        Barber
      </p>
    </div>
  );
}
