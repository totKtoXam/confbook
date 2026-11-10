// Описание встречи с оформлением — разрешённая часть Rich HTML Telegram (sendRichMessage, Bot API 10.1+):
// абзацы, заголовки 1–3, цитата, блок кода, разделитель, списки (нумерованный, маркированный, чеклист) и в тексте —
// жирный, курсив, подчёркнутый, зачёркнутый, скрытый, выделенный, моноширинный, ссылка.
// Один и тот же код — на сервере (очистка перед сохранением) и в приложении (вставка, показ).
// sanitize(html) → { html, legacy, text } или { error }:
//   html — очищенный Rich HTML, legacy — то же для обычного HTML сообщения Telegram (без заголовков и списков),
//   text — простой текст (поиск, старые клиенты).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RichText = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_HTML = 20000, MAX_BLOCKS = 400, MAX_DEPTH = 3;
  const VOID = new Set(['br', 'hr', 'input', 'img', 'meta', 'link', 'wbr', 'col', 'source']);
  // вместе с содержимым
  const DROP = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg', 'math', 'iframe', 'object',
    'textarea', 'select', 'button', 'canvas', 'video', 'audio']);
  const INLINE = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', ins: 'u', s: 's', strike: 's', del: 's',
    code: 'code', kbd: 'code', samp: 'code', tt: 'code', mark: 'mark', 'tg-spoiler': 'tg-spoiler', a: 'a' };
  const HEAD = { h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3' };
  const BLOCK = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ul', 'ol', 'li', 'hr',
    'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'figure', 'figcaption', 'address', 'details',
    'summary', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'dl', 'dt', 'dd']);
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™' };

  const decode = s => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function attrs(s) {
    const out = {}, re = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let m;
    while ((m = re.exec(s))) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
    return out;
  }

  // HTML → дерево { tag, attrs, kids }; разбор снисходительный: незакрытое закрывается в конце, лишнее закрытие — пропускается
  function parse(html) {
    const root = { tag: '#root', attrs: {}, kids: [] }, stack = [root];
    const top = () => stack[stack.length - 1];
    const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
    let m, skip = 0, skipTag = '';
    while ((m = re.exec(html))) {
      if (m[0].startsWith('<!--')) continue;
      if (m[2] === undefined) { if (!skip) top().kids.push(decode(m[4] ?? '<')); continue; }
      const close = !!m[1], tag = m[2].toLowerCase();
      if (skip) {
        if (tag === skipTag) skip += close ? -1 : 1;
        continue;
      }
      if (DROP.has(tag)) {
        if (!close && !/\/\s*$/.test(m[3])) { skip = 1; skipTag = tag; }
        continue;
      }
      if (close) {
        for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) { stack.length = i; break; }
        continue;
      }
      // как в браузере: новый пункт закрывает прежний, блок закрывает открытый абзац
      if (tag === 'li') {
        for (let i = stack.length - 1; i > 0 && !['ul', 'ol'].includes(stack[i].tag); i--) if (stack[i].tag === 'li') { stack.length = i; break; }
      } else if (BLOCK.has(tag)) {
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tag === 'p') { stack.length = i; break; }
          if (BLOCK.has(stack[i].tag)) break;
        }
      }
      const node = { tag, attrs: attrs(m[3]), kids: [] };
      top().kids.push(node);
      if (!VOID.has(tag)) stack.push(node);
    }
    return root;
  }

  const isBlock = k => typeof k !== 'string' && BLOCK.has(k.tag);
  // блоки внутри строчного тега (Google Docs: <b><p>…</p><ul>…</ul></b>) — тег уходит внутрь каждого блока
  const CONTAINER = new Set(['ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'dl']);
  function wrapIn(b, w) {
    if (b.tag === 'hr' || b.tag === 'pre') return b;
    if (CONTAINER.has(b.tag)) return { ...b, kids: b.kids.map(c => (isBlock(c) ? wrapIn(c, w) : c)) };
    return hoist({ ...b, kids: [{ tag: w.tag, attrs: w.attrs, kids: b.kids }] });
  }
  function hoist(n) {
    const kids = [];
    for (const k of n.kids) {
      if (typeof k === 'string') { kids.push(k); continue; }
      const h = hoist(k);
      if (isBlock(h) || !h.kids.some(isBlock)) { kids.push(h); continue; }
      let run = [];
      const flush = () => { if (run.length) kids.push({ tag: h.tag, attrs: h.attrs, kids: run }); run = []; };
      for (const c of h.kids) {
        if (isBlock(c)) { flush(); kids.push(wrapIn(c, h)); } else run.push(c);
      }
      flush();
    }
    return { ...n, kids };
  }
  const textOf = k => (typeof k === 'string' ? k : k.tag === 'br' ? '\n' : k.kids.map(textOf).join(''));
  const safeHref = h => {
    const s = String(h || '').trim();
    return /^(https?:\/\/|mailto:|tg:\/\/)[^\s"<>]+$/i.test(s) && s.length <= 2000 ? s : '';
  };
  // оформление из style (вставка из Google Docs, Word): жирность, курсив, подчёркивание, зачёркивание
  function styleMarks(st) {
    const s = String(st || '').toLowerCase(), out = [];
    const w = s.match(/font-weight\s*:\s*(\w+)/);
    if (w && (w[1] === 'bold' || w[1] === 'bolder' || Number(w[1]) >= 600)) out.push('b');
    if (/font-style\s*:\s*italic/.test(s)) out.push('i');
    if (/text-decoration[\w-]*\s*:[^;]*underline/.test(s)) out.push('u');
    if (/text-decoration[\w-]*\s*:[^;]*line-through/.test(s)) out.push('s');
    return out;
  }
  const normal = st => /font-weight\s*:\s*(normal|[1-5]00)\b/i.test(String(st || ''));
  const checkOf = li => {
    if ('data-checked' in li.attrs) return li.attrs['data-checked'] === '1' || li.attrs['data-checked'] === 'true';
    const box = li.kids.find(k => typeof k !== 'string' && k.tag === 'input' && (k.attrs.type || '').toLowerCase() === 'checkbox');
    return box ? 'checked' in box.attrs : null;
  };

  // mode: rich | legacy | text
  function serialize(root, mode) {
    let blocks = 0;
    const T = (tag, inner, attr = '') => (mode === 'text' ? inner : `<${tag}${attr}>${inner}</${tag}>`);
    const BR = mode === 'rich' ? '<br/>' : '\n';

    function inline(nodes, active, pre = false) {
      let out = '';
      for (const k of nodes) {
        if (typeof k === 'string') {
          const t = pre ? k : k.replace(/[\t\r\n ]+/g, ' ');
          out += mode === 'text' ? t : esc(t);
          continue;
        }
        if (k.tag === 'br') { out += BR; continue; }
        if (k.tag === 'input' || k.tag === 'img') continue;
        if (isBlock(k)) { const s = inline(k.kids, active, pre); out += (out && !out.endsWith(BR) ? BR : '') + s + (s ? BR : ''); continue; }
        let tag = INLINE[k.tag];
        if (k.tag === 'span' && /\btg-spoiler\b/.test(k.attrs.class || '')) tag = 'tg-spoiler';
        // Google Docs оборачивает всё в <b style="font-weight:normal">
        if (tag === 'b' && normal(k.attrs.style)) tag = undefined;
        const marks = styleMarks(k.attrs.style).filter(x => x !== tag && !active.has(x));
        if (tag === 'code' && !active.has('code')) {
          const s = textOf(k).replace(/[\t\r\n ]+/g, ' ');
          if (s.trim()) out += T('code', mode === 'text' ? s : esc(s));
          continue;
        }
        if (tag === 'a') {
          const href = safeHref(k.attrs.href);
          const s = inline(k.kids, new Set([...active, 'a']), pre);
          out += href && !active.has('a') && s.trim() && mode !== 'text' ? `<a href="${esc(href)}">${s}</a>` : s;
          continue;
        }
        const wrap = [...(tag && !active.has(tag) ? [tag] : []), ...marks]
          .filter(x => !(mode === 'legacy' && x === 'mark'));
        let s = inline(k.kids, new Set([...active, ...wrap]), pre);
        if (!s.trim() && !s.includes(BR)) { out += s; continue; }
        for (const x of wrap.reverse()) s = T(x, s);
        out += s;
      }
      return out;
    }
    const trimBr = s => {
      let x = s;
      while (x.startsWith(BR)) x = x.slice(BR.length);
      while (x.endsWith(BR)) x = x.slice(0, -BR.length);
      return x.replace(/^ +| +$/g, '');
    };
    const hasText = s => /\S/.test(s.replace(/<[^>]*>/g, '').replace(/&nbsp;| /g, ''));

    // блоки: возвращает массив { html, kind }
    function blockList(nodes, depth) {
      const out = [];
      let run = [];
      const flush = () => {
        const s = trimBr(inline(run, new Set()));
        if (hasText(s)) { out.push(mode === 'rich' ? T('p', s) : s); blocks++; }
        run = [];
      };
      for (const k of nodes) {
        if (!isBlock(k)) { run.push(k); continue; }
        flush();
        out.push(...block(k, depth));
      }
      flush();
      return out;
    }
    function block(k, depth) {
      const t = k.tag;
      if (HEAD[t]) {
        const s = trimBr(inline(k.kids, new Set()));
        if (!hasText(s)) return [];
        blocks++;
        return [mode === 'rich' ? T(HEAD[t], s) : mode === 'legacy' ? `<b>${s}</b>` : s];
      }
      if (t === 'hr') { blocks++; return [mode === 'rich' ? '<hr/>' : '———']; }
      if (t === 'pre') {
        const s = textOf(k).replace(/\r/g, '').replace(/^\n+|\s+$/g, '');
        if (!s) return [];
        blocks++;
        if (mode === 'text') return [s];
        const code = k.kids.find(x => typeof x !== 'string' && x.tag === 'code');
        const lang = ((code?.attrs.class || '').match(/language-([\w+#-]{1,20})/) || [])[1];
        return [lang ? `<pre><code class="language-${esc(lang)}">${esc(s)}</code></pre>` : `<pre>${esc(s)}</pre>`];
      }
      if (t === 'blockquote') {
        const s = trimBr(inline(k.kids, new Set()));
        if (!hasText(s)) return [];
        blocks++;
        return [T('blockquote', s)];
      }
      if (t === 'ul' || t === 'ol') return list(k, depth);
      if (t === 'li') return list({ tag: 'ul', attrs: {}, kids: [k] }, depth);
      return blockList(k.kids, depth); // p, div и прочие обёртки
    }
    function list(k, depth) {
      const ordered = k.tag === 'ol';
      // текст вне пунктов — отдельным пунктом
      const items = [];
      let stray = [];
      for (const x of k.kids) {
        if (typeof x !== 'string' && x.tag === 'li') {
          if (stray.length) { items.push({ tag: 'li', attrs: {}, kids: stray }); stray = []; }
          items.push(x);
        } else if (typeof x !== 'string' && (x.tag === 'ul' || x.tag === 'ol') && items.length) {
          items[items.length - 1] = { ...items[items.length - 1], kids: [...items[items.length - 1].kids, x] };
        } else stray.push(x);
      }
      if (stray.some(x => typeof x !== 'string' || x.trim())) items.push({ tag: 'li', attrs: {}, kids: stray });
      const start = Math.max(1, parseInt(k.attrs.start, 10) || 1);
      const lines = [];
      let n = start;
      for (const li of items) {
        const nested = li.kids.filter(x => typeof x !== 'string' && (x.tag === 'ul' || x.tag === 'ol'));
        const own = li.kids.filter(x => !nested.includes(x));
        const s = trimBr(inline(own, new Set()));
        const check = checkOf(li);
        const sub = depth < MAX_DEPTH ? nested.flatMap(x => list(x, depth + 1))
          : nested.map(x => trimBr(inline(x.kids, new Set()))).filter(hasText);
        if (!hasText(s) && !sub.length && check === null) continue;
        blocks++;
        if (mode === 'rich') {
          const box = check === null ? '' : `<input type="checkbox"${check ? ' checked' : ''}/>`;
          lines.push(`<li>${box}${s}${sub.join('')}</li>`);
        } else {
          const pad = '   '.repeat(depth - 1);
          const mark = check !== null ? (check ? '☑' : '☐') : ordered ? `${n}.` : '•';
          lines.push(`${pad}${mark} ${s}`, ...sub);
        }
        n++;
      }
      if (!lines.length) return [];
      if (mode !== 'rich') return [lines.join('\n')];
      return [ordered ? `<ol${start > 1 ? ` start="${start}"` : ''}>${lines.join('')}</ol>` : `<ul>${lines.join('')}</ul>`];
    }

    const list0 = blockList(root.kids, 1);
    return { out: mode === 'rich' ? list0.join('') : list0.join('\n'), blocks };
  }

  function sanitize(input) {
    const src = String(input ?? '');
    if (src.length > MAX_HTML * 3) return { error: 'Описание слишком длинное' };
    const tree = hoist(parse(src));
    const rich = serialize(tree, 'rich');
    if (rich.out.length > MAX_HTML || rich.blocks > MAX_BLOCKS) return { error: 'Описание слишком длинное' };
    return { html: rich.out, legacy: serialize(tree, 'legacy').out, text: serialize(tree, 'text').out };
  }
  // Простой текст (как раньше в описании) → тот же формат: строки — абзацами
  const fromText = text => String(text ?? '').split(/\r?\n/).filter(l => l.trim()).map(l => `<p>${esc(l.trim())}</p>`).join('');

  return { sanitize, fromText, esc };
});
