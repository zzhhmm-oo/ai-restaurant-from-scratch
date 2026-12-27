import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import { marked } from 'marked';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const repo = 'https://github.com/zzhhmm-oo/ai-restaurant-from-scratch';
const site = 'https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/';
const chapters = ['00-start', '01-menu', '02-api', '03-checkout', '04-full-stack', '05-members',
  '06-ledger', '07-release', '08-refunds', 'prompts', 'field-notes'];
const image = (file, type) => 'data:image/' + type + ';base64,' + readFileSync('public/assets/' + file).toString('base64');

// Only render the project's own reviewed Markdown. Lessons and experiments work offline.
for (const en of [false, true]) {
  const folder = en ? 'guide/en/' : 'guide/';
  const target = en ? 'docs/en/index.html' : 'docs/index.html';
  const pages = chapters.map(name => folder + name + '.md');
  pages.push(en ? 'guide/en/accounts.md' : 'DEMO_ACCOUNT.md');
  const keys = pages.map((_, i) => i <= 8 ? 'lesson-0' + i : ['prompts', 'notes', 'accounts'][i - 9]);
  const localLinks = new Map(pages.map((file, i) => [file, '#' + keys[i]]));
  localLinks.set(en ? 'README.en.md' : 'README.md', '#course');

  function link(href, file) {
    if (href === site || href === site + 'en/') return '#bill';
    if (href.startsWith(site) && href.includes('#')) return '#' + href.split('#')[1];
    if (/^(https?:|#)/.test(href)) return href;
    const rel = path.join(path.dirname(file), href);
    return localLinks.get(rel) || repo + '/blob/main/' + rel;
  }
  const lessons = pages.map((file, i) => {
    const raw = read(file).trim();
    const title = raw.split('\n')[0].replace(/^# (?:\d\d[\s·]+)?/, '');
    const body = raw.split('\n').slice(2);
    // The online lab has its own chapter navigation.
    if (body[0].startsWith('[')) body.shift();
    if (/^\[(下一课|回到课程首页|Lesson \d|Read the field|Try the exercises)/.test(body.at(-1))) body.pop();
    let html = marked.parse(body.join('\n'))
      .replace(/<img\b[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/g, '<a href="$1">$2 ↗</a>')
      .replace(/href="([^"]+)"/g, (_, href) => 'href="' + link(href, file) + '"')
      .replaceAll('<table>', '<div class="scroll"><table>').replaceAll('</table>', '</table></div>');
    if (/<(script|iframe|img|style|form)\b/i.test(html)) throw Error('Unexpected embed in ' + file);
    const label = i <= 8 ? '0' + i : ['AI', '✎', '?'][i-9];
    const next = i < 8 ? '#' + keys[i+1] : '#course';
    const text = i < 8 ? (en ? 'Next lesson ↓' : '下一课 ↓') : (en ? 'All lessons ↑' : '回到课表 ↑');
    return `<details class="lesson" id="${keys[i]}"><summary><small>${label}</small>${title}</summary>
<article>${html}<a class="next" href="${next}">${text}</a></article></details>`;
  }).join('\n');

  const html = read('scripts/lab.html')
    .replace(/\{\{([^{}|]*)\|([^{}|]*)\}\}/g, (_, zh, english) => en ? english : zh)
    .replaceAll('SITE_URL', site).replaceAll('REPO_URL', repo)
    .replace('CHEF_AVATAR', image('brand/youran-badge-sm.png','png'))
    .replace('FOOD_IMAGE', image('menu/wellington.webp','webp'))
    .replace('LESSONS_HERE', () => lessons);
  if (html.includes('{{')) throw Error('Untranslated label in ' + target);
  if (process.argv.includes('--check')) {
    if (read(target) !== html) throw Error(target + ' needs a refresh. Run npm run build:lab.');
  } else {
    mkdirSync(path.dirname(target), {recursive:true});
    writeFileSync(target, html);
  }
  console.log(target + ' · ' + pages.length + ' chapters and reference pages');
}
