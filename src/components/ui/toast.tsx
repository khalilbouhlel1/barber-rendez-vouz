'use client';

import { useEffect, useState } from 'react';

export function Toast({
  message,
  tone = 'success',
}: {
  message?: string;
  tone?: 'success' | 'danger';
}) {
  const [visible, setVisible] = useState(Boolean(message));

  useEffect(() => {
    setVisible(Boolean(message));
    if (!message) return;
    const timer = setTimeout(() => setVisible(false), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-40 px-4">
      {visible && message ? (
        <p
          className={`sheet pointer-events-auto mx-auto max-w-md rounded-card border bg-surface px-4 py-3 text-caption ${
            tone === 'danger' ? 'border-danger text-danger' : 'border-line text-ink'
          }`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
