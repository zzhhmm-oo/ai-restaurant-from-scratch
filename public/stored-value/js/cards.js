/**
 * 悠然储值卡 · 卡面渲染器
 * 每一张卡面均由 CSS 渐变、金属质感与手绘 SVG 线稿构成，无外部图片依赖。
 */

let uidCounter = 0;
const nextUid = () => `sv${++uidCounter}`;

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatCardNumber(digits) {
  const clean = String(digits || '').replace(/\D/g, '').slice(0, 16);
  if (!clean) return '8888 •••• •••• ••••';
  return clean.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export const pad3 = (value) => String(Number(value) || 0).padStart(3, '0');

function rays({ cx, cy, count, inner, lengths, extra = '' }) {
  let paths = '';
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
    const r1 = inner + (extra ? (i % 2) * 3 : 0);
    const r2 = r1 + lengths[i % lengths.length];
    const x1 = (cx + Math.cos(angle) * r1).toFixed(1);
    const y1 = (cy + Math.sin(angle) * r1).toFixed(1);
    const x2 = (cx + Math.cos(angle) * r2).toFixed(1);
    const y2 = (cy + Math.sin(angle) * r2).toFixed(1);
    paths += `M${x1} ${y1}L${x2} ${y2}`;
  }
  return paths;
}

function qinglanArt() {
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <circle cx="488" cy="94" r="68" fill="#f8edc8" opacity=".055"/>
    <circle cx="488" cy="94" r="46" fill="#f8edc8" opacity=".07"/>
    <path d="M252 390 C326 346 382 342 434 300 C480 262 514 250 562 205 C538 256 526 286 492 318 C458 350 432 366 414 390 Z" fill="#b6f1da" opacity=".075"/>
    <g fill="none" stroke="#f4dfb2" stroke-linecap="round">
      <path d="M268 390 C332 349 386 346 438 307 C486 271 522 253 568 210" stroke-opacity=".46" stroke-width="1.5"/>
      <path d="M300 390 C363 357 405 350 452 317 C498 284 533 264 581 225" stroke-opacity=".33" stroke-width="1.2"/>
      <path d="M332 390 C387 367 431 353 470 327 C510 300 552 276 596 240" stroke-opacity=".25" stroke-width="1.05"/>
      <path d="M360 390 C408 374 450 359 488 336 C528 312 570 287 612 252" stroke-opacity=".19"/>
      <path d="M394 390 C438 378 472 365 508 345 C548 322 582 302 620 272" stroke-opacity=".14"/>
      <path d="M435 390 C477 376 509 365 543 348 C576 331 600 318 628 302" stroke-opacity=".1"/>
      <path d="M50 330 C135 314 205 336 280 318 C340 304 390 270 455 250" stroke-opacity=".09"/>
      <path d="M20 352 C112 334 190 355 270 334 C334 318 384 292 438 276" stroke-opacity=".07"/>
      <path d="M396 132 C447 108 493 114 536 86 C558 72 580 68 608 74" stroke-opacity=".16"/>
      <path d="M420 149 C467 129 508 132 548 108" stroke-opacity=".1"/>
    </g>
    <g fill="#f8edc8" opacity=".45">
      <circle cx="394" cy="132" r="1.5"/><circle cx="444" cy="106" r="1"/><circle cx="539" cy="82" r="1.4"/><circle cx="587" cy="59" r="1"/>
      <circle cx="356" cy="212" r="1"/><circle cx="591" cy="157" r="1.2"/>
    </g>
  </svg>`;
}

function zhiweiArt(u) {
  const leaf = `<path d="M0 0 C9 -14 28 -19 45 -8 C31 5 12 8 0 0Z" fill="url(#${u}-leaf)" stroke="#8e622f" stroke-opacity=".58" stroke-width=".9"/>`;
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="${u}-leaf" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#c29152" stop-opacity=".46"/>
        <stop offset="1" stop-color="#d8b57d" stop-opacity=".12"/>
      </linearGradient>
    </defs>
    <circle cx="88" cy="320" r="176" fill="none" stroke="#9f7642" stroke-opacity=".1"/>
    <circle cx="88" cy="320" r="202" fill="none" stroke="#9f7642" stroke-opacity=".07"/>
    <circle cx="88" cy="320" r="232" fill="none" stroke="#9f7642" stroke-opacity=".04"/>
    <g fill="none" stroke="#8f622f" stroke-linecap="round">
      <path d="M612 388 C565 356 522 327 494 281 C467 237 448 196 448 138" stroke-opacity=".66" stroke-width="1.7"/>
      <path d="M494 281 C470 280 440 264 420 238" stroke-opacity=".48" stroke-width="1.3"/>
      <path d="M511 320 C539 312 566 291 584 260" stroke-opacity=".46" stroke-width="1.25"/>
      <path d="M472 249 C503 230 526 204 535 168" stroke-opacity=".45" stroke-width="1.25"/>
    </g>
    <g>
      ${leaf.replace('<path', '<path transform="translate(579 354) rotate(-156) scale(.94)"')}
      ${leaf.replace('<path', '<path transform="translate(563 339) rotate(-35) scale(.76)"')}
      ${leaf.replace('<path', '<path transform="translate(541 330) rotate(-151) scale(.86)"')}
      ${leaf.replace('<path', '<path transform="translate(522 312) rotate(-26) scale(.68)"')}
      ${leaf.replace('<path', '<path transform="translate(503 292) rotate(-139) scale(.78)"')}
      ${leaf.replace('<path', '<path transform="translate(487 268) rotate(-46) scale(.68)"')}
      ${leaf.replace('<path', '<path transform="translate(473 243) rotate(-119) scale(.7)"')}
      ${leaf.replace('<path', '<path transform="translate(458 211) rotate(-49) scale(.6)"')}
      ${leaf.replace('<path', '<path transform="translate(454 186) rotate(-108) scale(.63)"')}
      ${leaf.replace('<path', '<path transform="translate(449 154) rotate(-65) scale(.55)"')}
      ${leaf.replace('<path', '<path transform="translate(496 250) rotate(-50) scale(.58)"')}
      ${leaf.replace('<path', '<path transform="translate(530 294) rotate(-26) scale(.56)"')}
    </g>
    <g fill="#966a36" opacity=".52">
      <circle cx="448" cy="138" r="2.1"/><circle cx="584" cy="260" r="1.6"/><circle cx="420" cy="238" r="1.5"/><circle cx="472" cy="249" r="1.4"/>
    </g>
    <g stroke="#9a6c37" stroke-opacity=".22" fill="none">
      <path d="M34 86 C88 68 128 74 174 104"/>
      <path d="M24 102 C82 83 123 91 160 115"/>
    </g>
    <g fill="#a0733e" opacity=".32">
      <circle cx="192" cy="113" r="1.4"/><circle cx="208" cy="119" r=".9"/><circle cx="221" cy="125" r="1"/>
    </g>
  </svg>`;
}

function jinyanArt() {
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <circle cx="516" cy="122" r="126" fill="#e8b75f" opacity=".08"/>
    <g fill="none" stroke="#f0d093" stroke-linecap="round">
      <circle cx="516" cy="122" r="112" stroke-opacity=".2"/>
      <circle cx="516" cy="122" r="92" stroke-opacity=".36" stroke-width="1.2"/>
      <circle cx="516" cy="122" r="78" stroke-opacity=".36" stroke-width="1.8" stroke-dasharray="0.5 7"/>
      <circle cx="516" cy="122" r="134" stroke-opacity=".13" stroke-width=".8"/>
      <path d="${rays({ cx: 516, cy: 122, count: 48, inner: 118, lengths: [26, 44] })}" stroke-opacity=".28" stroke-width="1"/>
      <path d="${rays({ cx: 516, cy: 122, count: 24, inner: 140, lengths: [44, 24] })}" stroke-opacity=".15" stroke-width=".8"/>
      <path d="M-20 328 C90 298 156 324 234 308 C312 292 372 248 444 258 C514 268 558 300 650 278" stroke-opacity=".21" stroke-width="1.1"/>
      <path d="M-20 350 C96 322 170 344 250 324 C331 304 388 272 456 282 C532 294 570 317 650 302" stroke-opacity=".12"/>
      <path d="M-20 371 C102 350 180 365 270 342 C348 322 410 294 480 305 C552 316 590 338 650 324" stroke-opacity=".08"/>
      <path d="M58 190 C122 170 162 182 218 158 C250 144 268 126 302 122" stroke-opacity=".13"/>
    </g>
    <g fill="#fbe8b6" opacity=".58">
      <path d="M457 161 l2.4 5.2 5.2 2.4 -5.2 2.4 -2.4 5.2 -2.4 -5.2 -5.2 -2.4 5.2 -2.4z"/>
      <path d="M566 53 l1.8 3.8 3.8 1.8 -3.8 1.8 -1.8 3.8 -1.8 -3.8 -3.8 -1.8 3.8 -1.8z"/>
      <circle cx="420" cy="67" r="1.3"/><circle cx="552" cy="217" r="1.4"/><circle cx="470" cy="205" r="1"/>
      <circle cx="330" cy="184" r="1"/><circle cx="604" cy="176" r="1.1"/>
    </g>
  </svg>`;
}

function xuanyuArt() {
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <g fill="none">
      <circle cx="514" cy="120" r="74" stroke="#7fd5b9" stroke-opacity=".2" stroke-width="30"/>
      <circle cx="514" cy="120" r="74" stroke="#d3f4e5" stroke-opacity=".09" stroke-width="6"/>
      <circle cx="514" cy="120" r="94" stroke="#b9e6d4" stroke-opacity=".18" stroke-width="1"/>
      <circle cx="514" cy="120" r="108" stroke="#d8c6a0" stroke-opacity=".1" stroke-width="1"/>
      <path d="M444 158 A88 88 0 0 1 490 40" stroke="#e6fbf1" stroke-opacity=".46" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M530 40 A88 88 0 0 1 598 104" stroke="#ddc695" stroke-opacity=".38" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M588 164 A88 88 0 0 1 554 198" stroke="#9fe4ce" stroke-opacity=".25" stroke-width="1.1" stroke-linecap="round"/>
    </g>
    <g fill="none" stroke-linecap="round">
      <path d="M-24 298 C84 250 144 302 230 274 C308 248 358 186 430 210 C485 228 520 283 642 250" stroke="#8edcc3" stroke-opacity=".25" stroke-width="1.5"/>
      <path d="M-24 322 C100 270 166 324 260 288 C336 258 390 216 452 233 C512 250 550 300 646 278" stroke="#e1caa1" stroke-opacity=".22" stroke-width="1.05"/>
      <path d="M-24 346 C102 300 190 342 280 312 C370 282 422 250 480 267 C544 286 578 318 646 306" stroke="#8edcc3" stroke-opacity=".14"/>
      <path d="M-24 368 C118 328 204 360 300 332 C386 306 444 284 500 299 C560 314 598 332 646 324" stroke="#e1caa1" stroke-opacity=".1"/>
      <path d="M424 390 C470 354 500 330 542 304 C570 286 594 274 636 258" stroke="#e1caa1" stroke-opacity=".32" stroke-width="1.2"/>
      <path d="M454 390 C494 359 525 337 562 316 C586 302 610 292 640 282" stroke="#8edcc3" stroke-opacity=".2"/>
      <path d="M58 232 C115 220 171 232 228 209 C267 193 291 171 326 164" stroke="#e1caa1" stroke-opacity=".14"/>
    </g>
    <g fill="#eef9f2" opacity=".46">
      <circle cx="453" cy="194" r="1.2"/><circle cx="601" cy="72" r="1.1"/><circle cx="381" cy="120" r=".9"/>
      <circle cx="313" cy="186" r="1.2"/><circle cx="560" cy="263" r="1.1"/><circle cx="130" cy="268" r="1"/>
      <path d="M420 67 l1.8 4 4 1.8 -4 1.8 -1.8 4 -1.8 -4 -4 -1.8 4 -1.8z"/>
    </g>
  </svg>`;
}

function legendArt(u) {
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <defs>
      <radialGradient id="${u}-sun" cx="50%" cy="50%" r="50%">
        <stop offset="0" stop-color="#f4d89e" stop-opacity=".25"/>
        <stop offset=".55" stop-color="#d4a45f" stop-opacity=".09"/>
        <stop offset="1" stop-color="#d4a45f" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${u}-line" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#f5ddb0" stop-opacity=".06"/>
        <stop offset=".45" stop-color="#f5ddb0" stop-opacity=".9"/>
        <stop offset="1" stop-color="#f5ddb0" stop-opacity=".15"/>
      </linearGradient>
    </defs>
    <circle cx="505" cy="132" r="234" fill="url(#${u}-sun)"/>
    <g fill="none" stroke="url(#${u}-line)" stroke-linecap="round">
      <path d="${rays({ cx: 505, cy: 132, count: 72, inner: 96, lengths: [30, 62, 98, 42], extra: true })}" stroke-opacity=".34" stroke-width=".9"/>
      <path d="${rays({ cx: 505, cy: 132, count: 36, inner: 121, lengths: [32, 46] })}" stroke-opacity=".3" stroke-width="1"/>
      <circle cx="505" cy="132" r="112" stroke-opacity=".5" stroke-width="1.2"/>
      <circle cx="505" cy="132" r="121" stroke-opacity=".24"/>
      <circle cx="505" cy="132" r="98" stroke-opacity=".42" stroke-width="1.5" stroke-dasharray="0.5 6"/>
      <circle cx="505" cy="132" r="214" stroke-opacity=".23" stroke-width="1"/>
      <circle cx="505" cy="132" r="244" stroke-opacity=".14"/>
      <circle cx="505" cy="132" r="282" stroke-opacity=".09"/>
      <path d="M-20 321 C82 294 150 318 227 304 C306 290 368 247 440 257 C512 267 560 300 652 277" stroke-opacity=".44" stroke-width="1.1"/>
      <path d="M-20 342 C98 318 168 338 247 319 C326 300 387 269 455 279 C530 290 575 318 652 300" stroke-opacity=".28"/>
      <path d="M-20 362 C110 343 185 355 268 335 C345 317 405 291 476 301 C549 311 590 333 652 317" stroke-opacity=".19"/>
      <path d="M-20 382 C112 366 195 374 278 352 C355 332 420 310 492 321 C560 331 600 349 652 337" stroke-opacity=".11"/>
    </g>
    <g fill="#f9e7bf">
      <path d="M438 150 l2.3 5.1 5.1 2.3 -5.1 2.3 -2.3 5.1 -2.3 -5.1 -5.1 -2.3 5.1 -2.3z" opacity=".72"/>
      <path d="M585 205 l1.9 4.2 4.2 1.9 -4.2 1.9 -1.9 4.2 -1.9 -4.2 -4.2 -1.9 4.2 -1.9z" opacity=".6"/>
      <path d="M363 87 l1.5 3.3 3.3 1.5 -3.3 1.5 -1.5 3.3 -1.5 -3.3 -3.3 -1.5 3.3 -1.5z" opacity=".5"/>
      <circle cx="401" cy="154" r="1.2" opacity=".64"/><circle cx="567" cy="70" r="1.1" opacity=".52"/>
      <circle cx="625" cy="143" r="1.3" opacity=".5"/><circle cx="335" cy="167" r="1" opacity=".55"/>
      <circle cx="492" cy="51" r="1.1" opacity=".6"/><circle cx="563" cy="244" r="1" opacity=".5"/>
    </g>
  </svg>`;
}

function innercircleArt(u) {
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="${u}-flow" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#7ff2dc" stop-opacity=".03"/>
        <stop offset=".26" stop-color="#77ead9" stop-opacity=".73"/>
        <stop offset=".5" stop-color="#c4b0ff" stop-opacity=".86"/>
        <stop offset=".72" stop-color="#ffc1dd" stop-opacity=".67"/>
        <stop offset="1" stop-color="#f8e7b0" stop-opacity=".12"/>
      </linearGradient>
      <linearGradient id="${u}-flow2" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stop-color="#ffc1dd" stop-opacity=".04"/>
        <stop offset=".35" stop-color="#ffc1dd" stop-opacity=".45"/>
        <stop offset=".65" stop-color="#80ead9" stop-opacity=".55"/>
        <stop offset="1" stop-color="#c5b2ff" stop-opacity=".06"/>
      </linearGradient>
      <radialGradient id="${u}-star" cx="50%" cy="50%" r="50%">
        <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/>
        <stop offset=".35" stop-color="#d9edff" stop-opacity=".55"/>
        <stop offset="1" stop-color="#bfa6ff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <g fill="none" stroke-linecap="round">
      <path d="M-50 324 C74 224 152 336 254 276 C348 220 391 118 520 159 C583 180 642 140 698 78" stroke="url(#${u}-flow)" stroke-width="2.1" opacity=".86"/>
      <path d="M-40 351 C94 258 173 358 278 302 C370 253 421 164 529 196 C592 214 650 175 700 122" stroke="url(#${u}-flow2)" stroke-width="1.3" opacity=".8"/>
      <path d="M-40 284 C84 199 168 292 259 242 C344 195 388 104 520 136 C588 153 654 108 700 48" stroke="url(#${u}-flow)" stroke-width="1" opacity=".46"/>
      <path d="M-30 381 C100 294 192 374 287 329 C375 287 445 209 532 232 C588 246 648 208 694 164" stroke="url(#${u}-flow2)" stroke-width=".9" opacity=".46"/>
      <circle cx="508" cy="129" r="94" stroke="#f6f1e7" stroke-opacity=".2" stroke-width=".9"/>
      <circle cx="508" cy="129" r="80" stroke="#b8f5e9" stroke-opacity=".19" stroke-width="1.3" stroke-dasharray="1 6"/>
      <circle cx="508" cy="129" r="116" stroke="#d4c5ff" stroke-opacity=".15" stroke-width=".8"/>
      <path d="M408 147 A103 103 0 0 1 487 27" stroke="#eafcf7" stroke-opacity=".44" stroke-width="1.4"/>
    </g>
    <g>
      <circle cx="417" cy="84" r="9" fill="url(#${u}-star)" opacity=".64"/>
      <circle cx="442" cy="67" r="1.4" fill="#fff" opacity=".8"/>
      <circle cx="585" cy="83" r="1.3" fill="#fff" opacity=".72"/>
      <circle cx="575" cy="195" r="8" fill="url(#${u}-star)" opacity=".45"/>
      <circle cx="381" cy="157" r="1.2" fill="#e7fbff" opacity=".74"/>
      <circle cx="333" cy="110" r="1.1" fill="#fff" opacity=".46"/>
      <circle cx="603" cy="246" r="1.1" fill="#ffe6f3" opacity=".62"/>
      <path d="M552 51 l1.8 4 4 1.8 -4 1.8 -1.8 4 -1.8 -4 -4 -1.8 4 -1.8z" fill="#fff" opacity=".74"/>
      <path d="M380 108 l1.4 3.1 3.1 1.4 -3.1 1.4 -1.4 3.1 -1.4 -3.1 -3.1 -1.4 3.1 -1.4z" fill="#e7fbff" opacity=".58"/>
      <path d="M596 133 l1.1 2.4 2.4 1.1 -2.4 1.1 -1.1 2.4 -1.1 -2.4 -2.4 -1.1 2.4 -1.1z" fill="#ffe6f3" opacity=".62"/>
    </g>
  </svg>`;
}

function supremeDragonArt() {
  // 最高权限会员卡主视觉：用户提供的九爪金龙 · 云海仙宫模板图（保留原图青蓝、鎏金与暖橙配色）。
  // 文字可读性由 cards.css 的卡片暗部渐层与金色描边负责，原图本身不裁改。
  return `<img class="sv-card__supreme-image" src="/stored-value/assets/supreme-dragon-cloud.png" alt="" draggable="false" loading="eager" decoding="async">`;
}

function pendingArt() {
  return `
  <svg viewBox="0 0 620 390" preserveAspectRatio="xMidYMid slice">
    <circle cx="512" cy="124" r="106" fill="none" stroke="#e3ca98" stroke-opacity=".2" stroke-dasharray="2 8" stroke-linecap="round" stroke-width="1.3"/>
    <circle cx="512" cy="124" r="78" fill="none" stroke="#e3ca98" stroke-opacity=".22"/>
    <circle cx="512" cy="124" r="134" fill="none" stroke="#e3ca98" stroke-opacity=".1"/>
    <path d="${rays({ cx: 512, cy: 124, count: 24, inner: 118, lengths: [18, 32] })}" fill="none" stroke="#e3ca98" stroke-opacity=".18"/>
    <g fill="none" stroke="#e8d3a8" stroke-linecap="round">
      <path d="M-20 329 C90 298 156 326 236 308 C316 290 372 248 446 260 C514 271 558 300 650 278" stroke-opacity=".2"/>
      <path d="M-20 352 C100 324 176 344 254 325 C332 306 390 274 458 284 C532 295 574 317 650 300" stroke-opacity=".11"/>
    </g>
    <g fill="#f3dfb8" opacity=".52">
      <circle cx="424" cy="104" r="1.2"/><circle cx="588" cy="82" r="1.3"/><circle cx="564" cy="170" r="1"/>
      <path d="M431 62 l1.5 3.4 3.4 1.5 -3.4 1.5 -1.5 3.4 -1.5 -3.4 -3.4 -1.5 3.4 -1.5z"/>
    </g>
  </svg>`;
}

const ART = {
  qinglan: qinglanArt,
  zhiwei: zhiweiArt,
  jinyan: jinyanArt,
  xuanyu: xuanyuArt,
  legend: legendArt,
  innercircle: innercircleArt,
  supreme: supremeDragonArt,
  pending: pendingArt
};

const PENDING_TIER = {
  id: 'pending',
  rank: 0,
  nameZh: '悠然储值卡',
  nameEn: 'Youran Reserve',
  latin: 'AWAITING ACTIVATION',
  glyph: '启',
  tagline: '首充 ¥5,000，启封第一张专属卡面',
  hidden: false
};

function chipMarkup() {
  return `<span class="sv-card__chip" aria-hidden="true"><i></i><i></i><i></i></span>`;
}

/**
 * Render a card front.
 * @param {object} tier tier config from /api/stored-value/tiers
 * @param {{holder?:string, cardNo?:string, serial?:number|null, locked?:boolean, interactive?:boolean, sealed?:boolean, remaining?:number, forcePending?:boolean}} [options]
 */
export function renderCard(tier, options = {}) {
  const {
    holder = '悠然会员',
    cardNo = '',
    serial = null,
    locked = false,
    interactive = false,
    sealed = false,
    remaining = null,
    forcePending = false
  } = options;
  const uid = nextUid();
  const isPending = forcePending || !tier;
  const t = forcePending ? PENDING_TIER : tier;
  const isSealed = Boolean(sealed && t.hidden && !locked && !isPending);
  const artFn = (t.supreme ? ART.supreme : ART[t.id]) || pendingArt;
  const art = artFn(uid);
  const classes = [
    'sv-card',
    `sv-card--${t.id}`,
    t.supreme ? 'sv-card--supreme' : '',
    interactive && !isSealed ? 'sv-card--interactive' : '',
    locked ? 'is-locked' : '',
    isSealed ? 'is-sealed' : '',
    t.hidden ? 'sv-card--hidden-edition' : ''
  ].filter(Boolean).join(' ');

  const nameZh = t.nameZh;
  const nameMarkup = t.supreme && nameZh.includes('鎏金')
    ? escapeHtml(nameZh).replace('鎏金', '鎏金<br>')
    : escapeHtml(nameZh);
  let edition = t.latin;
  let holderLabel = '持卡人 · HOLDER';
  let holderValue = holder;
  let numberLabel = 'CARD NO.';
  let displayNumber = formatCardNumber(cardNo);
  const serialText = serial ? `NO.${pad3(serial)} / 010` : 'NO. ——— / 010';

  if (isSealed) {
    edition = 'HIDDEN EDITION · 十席限藏';
    holderLabel = '首批名额 · QUOTA';
    holderValue = remaining === 0 ? '十席已封藏' : `尚余 ${remaining == null ? '—' : remaining} 席`;
    displayNumber = 'NO. ——— / 010';
    numberLabel = 'EDITION NO.';
  } else if (t.hidden) {
    edition = 'LIMITED EDITION · 10';
    holderValue = holder;
  } else if (locked) {
    holderLabel = '持卡人 · HOLDER';
    holderValue = '待君启封';
    displayNumber = '8888 •••• •••• ••••';
  } else if (isPending) {
    holderLabel = '持卡人 · HOLDER';
    holderValue = holder;
  }

  const aria = isSealed
    ? `藏境卡，隐藏等级，储值 ¥1,000,000，首批十席${remaining === 0 ? '已封藏' : remaining == null ? '' : `，尚余 ${remaining} 席`}`
    : isPending
      ? '悠然储值卡，待启封'
      : t.hidden
        ? `藏境卡，隐藏等级，典藏编号 ${serial ? pad3(serial) : '未授予'}，持卡人 ${holder}`
        : `${nameZh}，${t.latin}，储值档位 ¥${Number(t.amount).toLocaleString('en-US')}${locked ? '，尚未解锁' : `，持卡人 ${holder}`}`;

  const serialBlock = t.hidden && !isSealed && !locked
    ? `<div class="sv-card__holder sv-card__holder--serial"><span class="sv-card__label">典藏编号 · EDITION</span><span class="sv-card__holder-name sv-card__serial-value">${escapeHtml(serialText)}</span></div>`
    : '';

  const royal = ['xuanyu', 'legend', 'innercircle'].includes(t.id) && !isPending;
  const cornerSvg = `<svg viewBox="0 0 72 72" fill="none" aria-hidden="true"><path d="M3 69V34C3 16.9 16.9 3 34 3h35" stroke="currentColor" stroke-width="1.15"/><path d="M10 69V36c0-14.4 11.6-26 26-26h33" stroke="currentColor" stroke-width=".65" opacity=".72"/><path d="M18 57c0-17 11-30 30-34M23 56c2-13 10-23 23-27" stroke="currentColor" stroke-width=".7" opacity=".82"/><path d="M12 44c8 0 14-4 17-12-9 2-15 6-17 12ZM12 33c6-1 11-4 13-9" stroke="currentColor" stroke-width=".65" opacity=".66"/><circle cx="18" cy="18" r="2.1" fill="currentColor"/><circle cx="28" cy="10.5" r="1" fill="currentColor" opacity=".8"/><circle cx="10.5" cy="28" r="1" fill="currentColor" opacity=".8"/></svg>`;
  return `
  <article class="${classes}" data-tier="${escapeHtml(t.id)}" aria-label="${escapeHtml(aria)}"${locked ? ' aria-disabled="true"' : ''}>
    <div class="sv-card__surface">
      <div class="sv-card__art" aria-hidden="true">${art}</div>
      <div class="sv-card__grain" aria-hidden="true"></div>
      <div class="sv-card__lattice" aria-hidden="true"></div>
      <div class="sv-card__rosette" aria-hidden="true"></div>
      ${royal ? '<div class="sv-card__corona" aria-hidden="true"></div><div class="sv-card__jewels" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' : ''}
      <div class="sv-card__glyph" aria-hidden="true">${escapeHtml(isSealed ? '境' : t.glyph || '')}</div>
      <span class="sv-card__corner sv-card__corner--tl" aria-hidden="true">${cornerSvg}</span>
      <span class="sv-card__corner sv-card__corner--tr" aria-hidden="true">${cornerSvg}</span>
      <span class="sv-card__corner sv-card__corner--bl" aria-hidden="true">${cornerSvg}</span>
      <span class="sv-card__corner sv-card__corner--br" aria-hidden="true">${cornerSvg}</span>
      <div class="sv-card__sparkles" aria-hidden="true"><i>✦</i><i>·</i><i>✧</i><i>·</i><i>✦</i></div>
      <div class="sv-card__sheen" aria-hidden="true"></div>
      <div class="sv-card__content">
        <header class="sv-card__top">
          <div class="sv-card__brand">
            <span class="sv-card__monogram" aria-hidden="true">悠</span>
            <span class="sv-card__brand-copy">
              <strong>悠然</strong>
              <small>YOURAN · STORED VALUE</small>
            </span>
          </div>
          <span class="sv-card__edition">${escapeHtml(edition)}</span>
        </header>

        <div class="sv-card__middle">
          <p class="sv-card__series">${isSealed ? 'THE HIDDEN TIER' : isPending ? 'YOURAN RESERVE' : t.hidden ? 'THE INNER CIRCLE' : `CARD GRADE · ${String(t.rank).padStart(2, '0')}`}</p>
          <h3 class="sv-card__name">${nameMarkup}</h3>
          <p class="sv-card__tagline">${escapeHtml(isSealed ? '十席之外，千金不换' : t.tagline)}</p>
        </div>

        <footer class="sv-card__bottom">
          ${chipMarkup()}
          <div class="sv-card__number">
            <span class="sv-card__label">${numberLabel}</span>
            <span class="sv-card__number-value">${escapeHtml(displayNumber)}</span>
          </div>
          <div class="sv-card__holder">
            <span class="sv-card__label">${holderLabel}</span>
            <span class="sv-card__holder-name">${escapeHtml(holderValue)}</span>
          </div>
          ${serialBlock}
        </footer>

        ${isSealed ? `<div class="sv-card__seal" aria-hidden="true"><span>藏</span></div>` : ''}
        ${locked ? `<div class="sv-card__lock" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/><circle cx="12" cy="15.5" r="1.3" fill="currentColor" stroke="none"/></svg><span>待解锁</span></div>` : ''}
      </div>
    </div>
  </article>`;
}

export function renderPendingCard(member) {
  return renderCard(null, { forcePending: true, holder: member.name, cardNo: member.cardNo, interactive: true });
}

export { PENDING_TIER };
