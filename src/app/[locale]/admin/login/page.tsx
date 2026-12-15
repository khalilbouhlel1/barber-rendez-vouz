import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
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
    <div className="mx-auto flex max-w-sm flex-col gap-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{t('login')}</h1>
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error === 'rate_limited' ? t('loginRateLimited') : t('loginError')}
        </p>
      ) : null}
      <form action={loginAction.bind(null, locale)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="font-medium">
            {t('password')}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand-700 px-6 font-semibold text-white hover:bg-brand-800"
        >
          {t('signIn')}
        </button>
      </form>
    </div>
  );
}
