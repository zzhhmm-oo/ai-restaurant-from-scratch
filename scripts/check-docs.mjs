import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const directories = ['.', 'guide', 'guide/en', 'learn'];
let checks = 0;
for (const dir of directories) {
  for (const entry of readdirSync(dir).filter(name => name.endsWith('.md'))) {
    const file = join(dir, entry);
    const body = readFileSync(file, 'utf8');
    for (const match of body.matchAll(/\]\(([^\s)]+)\)|<img[^>]+src="([^"]+)"/g)) {
      const link = (match[1] || match[2]).split('#')[0];
      if (!link || /^https?:/.test(link)) continue;
      const target = resolve(dirname(file), decodeURIComponent(link));
      assert.ok(existsSync(target), file + ' → ' + link);
      checks++;
    }
  }
}
console.log('Local links checked:', checks);
