// Add-on modules. Each one owns js/fx/<name>.js and css/fx/<name>.css, injects its own DOM,
// and reads window.__site. A module that throws is skipped; the page never depends on them.
// Dev: ?fx=a,b loads extra modules that are not registered yet; ?fx=none loads nothing.
const has = (c) => document.documentElement.classList.contains(c);
const MODULES = has('w3')
  ? ['feel', 'nameplate', 'hisaab-live', 'receipt']
  : ['world', 'feel', 'nameplate', 'hisaab-live', 'vision', 'editorial', 'journey', 'receipt', 'flowpaint', 'nightprint', 'strike'];

function css(href) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  const done = new Promise((r) => { l.onload = l.onerror = r; setTimeout(r, 2000); });
  document.head.appendChild(l);
  return done;
}

export async function start(site) {
  const q = new URLSearchParams(location.search).get('fx');
  const extra = q ? q.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const list = extra.includes('none') ? [] : [...new Set([...MODULES, ...extra])];
  if (has('w3')) { { const sheets = [css('./css/w3.css'), css('./css/w3-sound.css')]; if (has('cine')) sheets.push(css('./css/w3-pad.css')); else sheets.push(css('./css/w3-desk.css')); await Promise.all(sheets); dispatchEvent(new Event('resize')); } /* the name and the title cards are fitted to the real type, not to a page still waiting for its styles */ try { (await import('../w3/page.js')).init(site); if (!has('cine')) (await import('../w3/desk.js')).initDesk(site); } catch (e) { console.warn('w3 failed:', e); } }
  for (const name of list) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    try {
      css(`./css/fx/${name}.css`);
      const m = await import(`./${name}.js`);
      await m.init(site);
    } catch (e) {
      console.warn('fx module failed:', name, e);
    }
  }
}
