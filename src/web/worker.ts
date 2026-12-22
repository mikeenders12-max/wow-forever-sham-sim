import { runJob, type Job } from './jobs.ts';

const ctx = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage: (m: unknown) => void };
ctx.onmessage = (e: MessageEvent) => {
  const { id, job } = e.data as { id: number; job: Job };
  try {
    const result = runJob(job, (note) => ctx.postMessage({ id, progress: note }));
    ctx.postMessage({ id, result });
  } catch (err) {
    ctx.postMessage({ id, error: String((err as Error)?.stack ?? err) });
  }
};
