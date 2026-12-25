// Accessible full-screen dialog: focus trap, Esc, inert background, focus return.
// Used for the resume overlay (6.14) and the phone menu (7.1).

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), video[controls]';
let openCount = 0;

export function createDialog(el, { onOpen, onClose, reduced = false } = {}) {
  let opener = null;
  let isOpen = false;
  let closeTimer = 0;
  const html = document.documentElement;
  const background = () => Array.from(document.body.children).filter((n) => n !== el && n.tagName !== 'SCRIPT' && !n.classList.contains('cursor'));

  // stagger index for the content rise (60ms per section)
  Array.from(el.querySelectorAll('.r-sec, .menu-links li')).forEach((n, i) => n.style.setProperty('--i', Math.min(i, 8)));

  function focusables() {
    return Array.from(el.querySelectorAll(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement);
  }

  function onKey(e) {
    if (!isOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  function open(from) {
    if (isOpen) return;
    clearTimeout(closeTimer);
    isOpen = true;
    opener = from || document.activeElement;
    el.hidden = false;
    el.classList.remove('is-closing');
    el.scrollTop = 0;
    background().forEach((n) => { n.inert = true; });
    openCount++;
    html.classList.add('has-overlay');
    // next frame so the transition runs
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-open')));
    const target = el.querySelector('[data-close]') || focusables()[0];
    setTimeout(() => target && target.focus({ preventScroll: true }), reduced ? 0 : 60);
    document.addEventListener('keydown', onKey, true);
    onOpen && onOpen();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    el.classList.add('is-closing');
    el.classList.remove('is-open');
    document.removeEventListener('keydown', onKey, true);
    background().forEach((n) => { n.inert = false; });
    openCount = Math.max(0, openCount - 1);
    if (!openCount) html.classList.remove('has-overlay');
    closeTimer = setTimeout(() => { el.hidden = true; el.classList.remove('is-closing'); }, reduced ? 0 : 230);
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    onClose && onClose();
  }

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { e.preventDefault(); close(); }
  });

  return { open, close, get isOpen() { return isOpen; }, el };
}
