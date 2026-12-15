import { describeError, logger } from './log';

export type WorkerHandle = { stop: () => Promise<void> };

/**
 * Runs `task` immediately and then every `intervalMs`, never overlapping with itself.
 * `stop` waits for an in-flight tick so shutdown can let jobs finish.
 */
export function startLoop(
  name: string,
  intervalMs: number,
  task: () => Promise<void>,
): WorkerHandle {
  let stopped = false;
  let active: Promise<void> | null = null;

  const run = (): void => {
    if (stopped || active) return;
    active = task()
      .catch((error: unknown) => {
        logger.error({ worker: name, ...describeError(error) }, 'worker tick failed');
      })
      .finally(() => {
        active = null;
      });
  };

  const timer = setInterval(run, intervalMs);
  timer.unref();
  run();

  return {
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await active;
    },
  };
}
