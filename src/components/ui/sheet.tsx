'use client';

import { useRef } from 'react';
import { buttonStyles } from './button';

type Props = {
  trigger: string;
  triggerVariant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  action: (formData: FormData) => Promise<void> | void;
  fields: Record<string, string>;
};

export function ConfirmSheet({
  trigger,
  triggerVariant = 'secondary',
  title,
  description,
  confirmLabel,
  cancelLabel,
  action,
  fields,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        className={buttonStyles(triggerVariant)}
        onClick={() => ref.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        aria-labelledby="sheet-title"
        className="m-0 mt-auto w-full max-w-none rounded-t-card border border-line bg-surface p-0 text-ink backdrop:bg-black/50 sm:m-auto sm:max-w-md sm:rounded-card"
      >
        <form action={action} className="pb-safe flex flex-col gap-4 p-5">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <h2 id="sheet-title" className="text-title font-semibold">
            {title}
          </h2>
          <p className="text-caption text-muted">{description}</p>
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <button type="submit" className={buttonStyles('danger')}>
              {confirmLabel}
            </button>
            <button
              type="button"
              className={buttonStyles('secondary')}
              onClick={() => ref.current?.close()}
            >
              {cancelLabel}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
