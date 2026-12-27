import { loadAccounts } from './scripts/accounts.mjs';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './stored-value/src/app.js';

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
const data = process.env.YOURAN_DATA || fileURLToPath(new URL('./data', import.meta.url));
const bridgeSecret = randomBytes(32).toString('hex');

// Both servers belong to this process. Only the storefront needs a stable address.
const accounts = loadAccounts(data);
const ledger = createApp({
  adminPassword: accounts.admin, supremePassword: accounts.demo_supreme,
  integrated: true, demoMode: true, allowMockPayment: true, bridgeSecret,
  dbPath: join(data, 'wallet.sqlite'), originalMembersFile: join(data, 'members.json')
});
let site;
async function close() {
  if (site?.listening) await new Promise(resolve => site.close(resolve));
  await ledger.close();
}
try {
  ledger.server.listen(0, host);
  await once(ledger.server, 'listening');
  process.env.STORED_VALUE_API_ORIGIN = 'http://' + host + ':' + ledger.server.address().port;
  process.env.STORED_VALUE_BRIDGE_SECRET = bridgeSecret;
  const { app, ensureDataFiles } = (await import('./server.js')).default;
  app.locals.sessionAdmin = token => ledger.store.getAdminBySession(token);
  await ensureDataFiles();
  site = app.listen(port, host);
  await once(site, 'listening');
  const url = 'http://' + host + ':' + site.address().port;
  console.log('\n  Youran Table  ·  悠然餐桌  /  LOCAL DEMO');
  console.log('  Menu       ' + url + '/');
  console.log('  Admin      ' + url + '/admin.html');
  console.log('  Wallet     ' + url + '/stored-value/admin.html');
  console.log('  Login      data/local-accounts.json (local only)');
  console.log('  仅供本地演示，请勿填写真实资料。No real payments.\n');
  process.send?.({ url });
  let stopping = false;
  function stop() {
    if (stopping) return;
    stopping = true;
    close().finally(() => { if (process.connected) process.disconnect(); });
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'disconnect']) process.once(signal, stop);
  process.on('message', msg => { if (msg === 'stop') stop(); });
} catch (error) {
  await close();
  console.error(error.code === 'EADDRINUSE' ? '端口被占用 / Port in use. Set PORT or use PORT=0.' : error);
  process.exitCode = 1;
  if (process.connected) process.disconnect();
}
