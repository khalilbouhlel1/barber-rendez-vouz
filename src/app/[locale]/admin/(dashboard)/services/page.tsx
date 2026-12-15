import { getTranslations, setRequestLocale } from 'next-intl/server';
import { listServices } from '@/domain/schedule';
import { getDb } from '@/lib/db';
import { deleteServiceAction, saveServiceAction } from '../actions';

const MESSAGES = new Set(['saved', 'deleted']);

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
};

export default async function AdminServicesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const services = listServices(getDb());
  const query = await searchParams;
  const message = query.message && MESSAGES.has(query.message) ? query.message : undefined;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('services')}</h1>

      {message ? (
        <p className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          {message === 'saved' ? t('serviceSaved') : t('serviceDeleted')}
        </p>
      ) : null}
      {query.error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {query.error === 'in_use' ? t('serviceInUse') : t('invalidRequest')}
        </p>
      ) : null}

      <section
        aria-labelledby="new-service-title"
        className="rounded-card border border-stone-200 bg-white p-4"
      >
        <h2 id="new-service-title" className="text-lg font-semibold">
          {t('newService')}
        </h2>
        <form
          action={saveServiceAction.bind(null, locale)}
          className="mt-3 grid gap-3 sm:grid-cols-2"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="new-name-fr" className="text-sm font-medium">
              {t('nameFr')}
            </label>
            <input
              id="new-name-fr"
              name="nameFr"
              required
              minLength={2}
              maxLength={60}
              className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="new-name-ar" className="text-sm font-medium">
              {t('nameAr')}
            </label>
            <input
              id="new-name-ar"
              name="nameAr"
              required
              minLength={2}
              maxLength={60}
              dir="rtl"
              className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="new-minutes" className="text-sm font-medium">
              {t('minutes')}
            </label>
            <input
              id="new-minutes"
              name="minutes"
              type="number"
              min={15}
              max={240}
              step={15}
              required
              defaultValue={30}
              className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="mt-auto inline-flex min-h-11 items-center justify-center rounded-full bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800"
          >
            {t('save')}
          </button>
        </form>
      </section>

      <section aria-labelledby="service-list-title">
        <h2 id="service-list-title" className="text-lg font-semibold">
          {t('services')}
        </h2>
        <ul className="mt-3 flex flex-col gap-3">
          {services.map((service) => (
            <li key={service.id} className="rounded-card border border-stone-200 bg-white p-4">
              <form
                action={saveServiceAction.bind(null, locale)}
                className="grid gap-3 sm:grid-cols-2"
              >
                <input type="hidden" name="id" value={service.id} />
                <div className="flex flex-col gap-1">
                  <label htmlFor={`name-fr-${service.id}`} className="text-sm font-medium">
                    {t('nameFr')}
                  </label>
                  <input
                    id={`name-fr-${service.id}`}
                    name="nameFr"
                    defaultValue={service.nameFr}
                    required
                    minLength={2}
                    maxLength={60}
                    className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={`name-ar-${service.id}`} className="text-sm font-medium">
                    {t('nameAr')}
                  </label>
                  <input
                    id={`name-ar-${service.id}`}
                    name="nameAr"
                    defaultValue={service.nameAr}
                    required
                    minLength={2}
                    maxLength={60}
                    dir="rtl"
                    className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={`minutes-${service.id}`} className="text-sm font-medium">
                    {t('minutes')}
                  </label>
                  <input
                    id={`minutes-${service.id}`}
                    name="minutes"
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    defaultValue={service.minutes}
                    required
                    className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div className="flex items-end gap-3">
                  <label
                    htmlFor={`active-${service.id}`}
                    className="flex min-h-11 items-center gap-2"
                  >
                    <input
                      id={`active-${service.id}`}
                      name="active"
                      type="checkbox"
                      defaultChecked={service.active}
                      className="size-5"
                    />
                    <span>{t('active')}</span>
                  </label>
                  <button
                    type="submit"
                    className="ms-auto inline-flex min-h-11 items-center justify-center rounded-full bg-stone-900 px-5 font-semibold text-white hover:bg-stone-800"
                  >
                    {t('save')}
                  </button>
                </div>
              </form>
              <details className="mt-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-red-800">
                  {t('delete')}
                </summary>
                <form action={deleteServiceAction.bind(null, locale)} className="mt-2">
                  <input type="hidden" name="id" value={service.id} />
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-red-300 px-4 text-sm font-semibold text-red-800 hover:bg-red-50"
                  >
                    {t('deleteService')}
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
