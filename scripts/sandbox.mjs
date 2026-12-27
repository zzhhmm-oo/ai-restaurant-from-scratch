import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Run a real two-service demo on fresh data. Never write to a learner's local restaurant.
export async function sandbox() {
  const folder = await mkdtemp(join(tmpdir(), 'youran-test-'));
  const child = fork(new URL('../start.mjs', import.meta.url), [], {
    env: { ...process.env, YOURAN_DATA: folder, PORT: '0' }, silent: true
  });
  child.stderr.pipe(process.stderr);
  child.stdout.resume();
  const done = once(child, 'exit');
  async function close() {
    if (child.connected) child.send('stop');
    const timer = setTimeout(() => child.kill(), 5000);
    try { await done; }
    finally {
      clearTimeout(timer);
      await rm(folder, { recursive: true, force: true, maxRetries: 5 });
    }
  }
  try {
    const [{ url }] = await Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(15000) }),
      done.then(([code]) => { throw new Error('Startup failed (' + code + ')'); })
    ]);
    return { url, close, folder };
  } catch (error) {
    await close();
    throw error;
  }
}
