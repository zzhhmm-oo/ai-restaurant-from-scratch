import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { sandbox } from './sandbox.mjs';

const demo = await sandbox();
try {
  const snapshot = () => readFile(join(demo.folder, 'members.json'), 'utf8');
  const login = async () => {
    const result = await fetch(demo.url + '/api/member/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800000001', name: '小悠' })
    });
    assert.ok(result.ok);
    await result.arrayBuffer();
  };
  await login();
  const before = await snapshot();
  const response = await fetch(demo.url + '/api/member/config');
  assert.ok(response.ok);
  await response.arrayBuffer();
  const afterRead = await snapshot();
  // Separate timestamps even on systems with low clock resolution.
  await delay(40);
  await login();
  const afterLogin = await snapshot();
  const [a] = JSON.parse(before);
  const [b] = JSON.parse(afterLogin);
  const changes = Object.keys(b).filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key])).sort();
  const en = process.argv.includes('--en');
  const same = flag => en ? (flag ? 'Yes' : 'No') : (flag ? '是' : '否');
  console.log(en ? 'Member file identical after reading configuration?' : '读取会员配置后，会员文件是否相同？', same(before === afterRead));
  console.log(en ? 'Member file identical after signing in again?' : '再次登录之后，会员文件是否相同？', same(afterRead === afterLogin));
  console.log(en ? 'Changed fields ' : '发生变化的字段 ', changes.join(', '));
  assert.ok(before === afterRead && afterRead !== afterLogin && changes.includes('sessionHashes'));
} finally {
  await demo.close();
}
