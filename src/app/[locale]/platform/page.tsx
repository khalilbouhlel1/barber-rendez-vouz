import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { buttonStyles } from '@/components/ui/button';
import { inputStyles } from '@/components/ui/field';
import { isShopPaid, listShops } from '@/domain/shops';
import { requireSuperAdmin } from '@/lib/auth';
import { getDb } from '@/lib/db';
import {
  createShopAction,
  deleteShopAction,
  logoutPlatformAction,
  updateShopAction,
} from './actions';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
};

export default async function PlatformPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireSuperAdmin();
  const t = await getTranslations('platform');
  const shops = listShops(getDb());
  const query = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h2 font-semibold tracking-tight">{t('title')}</h1>

      {query.message ? (
        <p className="rounded-control border border-success bg-surface px-4 py-3 text-caption text-success">
          {query.message === 'created'
            ? t('created')
            : query.message === 'deleted'
              ? t('deleted')
              : t('saved')}
        </p>
      ) : null}
      {query.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger bg-surface px-4 py-3 text-caption text-danger"
        >
          {t('invalid')}
        </p>
      ) : null}

      <section aria-labelledby="shops-title">
        <h2 id="shops-title" className="text-title font-semibold">
          {t('shops')}
        </h2>
        <ul className="mt-3 flex flex-col gap-3">
          {shops.map((shop) => {
            const paid = isShopPaid(shop);
            return (
              <li key={shop.id} className="rounded-card border border-line bg-surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">{shop.name}</p>
                  <p
                    className={`text-caption font-medium ${paid ? 'text-success' : 'text-danger'}`}
                  >
                    {paid ? t('paid', { date: shop.paidUntil ?? '' }) : t('unpaid')}
                  </p>
                </div>
                <p className="mt-1 text-caption text-muted">
                  <bdi dir="ltr">/b/{shop.slug}</bdi> · <Ltr>{shop.timezone}</Ltr>
                </p>
                <form
                  action={updateShopAction.bind(null, locale)}
                  className="mt-3 grid gap-3 sm:grid-cols-2"
                >
                  <input type="hidden" name="shopId" value={shop.id} />
                  <label className="flex flex-col gap-1 text-caption font-medium">
                    {t('name')}
                    <input name="name" required defaultValue={shop.name} className={inputStyles} />
                  </label>
                  <label className="flex flex-col gap-1 text-caption font-medium">
                    {t('slug')}
                    <input
                      name="slug"
                      required
                      pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                      dir="ltr"
                      defaultValue={shop.slug}
                      className={inputStyles}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-caption font-medium">
                    {t('timezone')}
                    <input
                      name="timezone"
                      required
                      dir="ltr"
                      defaultValue={shop.timezone}
                      className={inputStyles}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-caption font-medium">
                    {t('phone')}
                    <input
                      name="phone"
                      type="tel"
                      dir="ltr"
                      defaultValue={shop.phone ?? ''}
                      className={inputStyles}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-caption font-medium">
                    {t('callingCode')}
                    <input
                      name="countryCallingCode"
                      required
                      dir="ltr"
                      defaultValue={shop.countryCallingCode}
                      className={inputStyles}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-caption font-medium">
                    {t('paidUntil')}
                    <input
                      name="paidUntilDate"
                      type="date"
                      defaultValue={shop.paidUntil ? shop.paidUntil.slice(0, 10) : ''}
                      className={inputStyles}
                    />
                  </label>
                  <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
                    <button type="submit" className={buttonStyles('primary')}>
                      {t('save')}
                    </button>
                    <button
                      type="submit"
                      name="clear"
                      value="1"
                      className={buttonStyles('secondary')}
                    >
                      {t('clear')}
                    </button>
                  </div>
                </form>
                <details className="mt-3">
                  <summary className="flex min-h-11 cursor-pointer items-center text-caption font-medium text-danger">
                    {t('deleteShop')}
                  </summary>
                  <form
                    action={deleteShopAction.bind(null, locale)}
                    className="mt-2 flex flex-col gap-2 rounded-control border border-danger p-3"
                  >
                    <input type="hidden" name="shopId" value={shop.id} />
                    <p className="text-caption">{t('deleteConfirm')}</p>
                    <button type="submit" className={buttonStyles('danger')}>
                      {t('deleteShop')}
                    </button>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section
        aria-labelledby="create-title"
        className="rounded-card border border-line bg-surface p-4"
      >
        <h2 id="create-title" className="text-title font-semibold">
          {t('createShop')}
        </h2>
        <form
          action={createShopAction.bind(null, locale)}
          className="mt-3 grid gap-3 sm:grid-cols-2"
        >
          <label className="flex flex-col gap-1 text-caption font-medium">
            {t('slug')}
            <input
              name="slug"
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              dir="ltr"
              className={inputStyles}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption font-medium">
            {t('name')}
            <input name="name" required className={inputStyles} />
          </label>
          <label className="flex flex-col gap-1 text-caption font-medium">
            {t('timezone')}
            <input name="timezone" defaultValue="Africa/Tunis" dir="ltr" className={inputStyles} />
          </label>
          <label className="flex flex-col gap-1 text-caption font-medium">
            {t('phone')}
            <input name="phone" type="tel" dir="ltr" className={inputStyles} />
          </label>
          <label className="flex flex-col gap-1 text-caption font-medium">
            {t('paidUntil')}
            <input name="paidUntilDate" type="date" className={inputStyles} />
          </label>
          <label className="flex flex-col gap-1 text-caption font-medium">
            {t('email')}
            <input name="email" type="email" required dir="ltr" className={inputStyles} />
          </label>
          <label className="flex flex-col gap-1 text-caption font-medium sm:col-span-2">
            {t('password')}
            <input name="password" type="password" required minLength={8} className={inputStyles} />
          </label>
          <button type="submit" className={buttonStyles('primary')}>
            {t('createShop')}
          </button>
        </form>
      </section>

      <form action={logoutPlatformAction.bind(null, locale)}>
        <button type="submit" className={buttonStyles('ghost')}>
          {t('signOut')}
        </button>
      </form>
    </div>
  );
}
