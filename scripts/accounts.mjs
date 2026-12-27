import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Never print passwords as part of the server logs. This file is local to one demo.
export function loadAccounts(data) {
  mkdirSync(data, { recursive: true });
  const file = join(data, 'local-accounts.json');
  const password = () => randomBytes(18).toString('base64url');
  try {
    const accounts = { admin: password(), demo_supreme: password() };
    writeFileSync(file, JSON.stringify(accounts, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const accounts = JSON.parse(readFileSync(file, 'utf8'));
  if (!accounts.admin || !accounts.demo_supreme) throw new Error('Missing demo accounts in ' + file);
  return accounts;
}
