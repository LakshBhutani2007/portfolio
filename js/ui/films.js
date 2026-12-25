// Films (DESIGN 8): muted looping videos seen through the halftone screen, played only
// while in view. "Play the film" makes the picture solid; "Pause" stops it.
// If the poster is missing the whole slot hides; if the mp4 is missing the poster stays.
//
// Performance (QA): starting a video (fetch, demux, decoder init, first frame upload) used to
// happen the moment the film's stage slid into view, which is mid-morph, and gave one long frame
// on the client's iGPU. Now: nothing loads during the loader; start() warms each film with
// preload=metadata at idle, staggered; main.js calls want(fig, true) during the previous
// section's hold so playback is already running (invisible) before the film is shown.
// Films in normal flow (narrow layouts, no WebGL) keep the IntersectionObserver, with a margin.

export function initFilms({ reduced, onLayoutChange }) {
  const films = Array.from(document.querySelectorAll('[data-film]')).map((fig) => ({
    fig,
    frame: fig.querySelector('.film-frame'),
    video: fig.querySelector('video'),
    play: fig.querySelector('[data-film-play]'),
    sound: fig.querySelector('[data-film-sound]'),
    inView: false,
    want: null, // true/false from main.js (pinned stages); null = use the IntersectionObserver
    userPaused: reduced, // reduced motion: nothing plays until asked
    loaded: false,
    broken: false,
  }));
  let started = false; // page loaded

  const label = (btn, text) => { const l = btn && btn.querySelector('.btn-label'); if (l) l.textContent = text; };

  function load(f, mode = 'auto') {
    if (f.broken) return;
    if (f.loaded) { if (mode === 'auto' && f.video.preload !== 'auto') f.video.preload = 'auto'; return; }
    const src = f.video.dataset.src;
    if (!src) return;
    f.loaded = true;
    f.video.preload = mode;
    f.video.src = src;
  }
  function sync(f) {
    if (f.broken || !started) return;
    const near = f.want != null ? f.want : f.inView;
    const shouldPlay = near && !f.userPaused && !document.hidden;
    if (shouldPlay) {
      load(f);
      if (f.video.paused) {
        const p = f.video.play();
        if (p && p.catch) p.catch(() => { label(f.play, 'Play the film'); });
      }
    } else if (!f.video.paused) {
      f.video.pause();
    }
    label(f.play, f.video.paused && (f.userPaused || !near) ? 'Play the film' : 'Pause');
  }

  // starts a little before the film is on screen (bottom margin), stops once it is well gone
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const f = films.find((q) => q.fig === e.target);
      if (!f) continue;
      f.inView = e.isIntersecting;
      if (f.want == null) sync(f);
    }
  }, { threshold: 0, rootMargin: '0px 0px 60% 0px' });

  for (const f of films) {
    // poster check: a missing poster means the film is not there yet; hide the slot
    const poster = f.video.getAttribute('poster');
    if (poster) {
      const probe = new Image();
      probe.onload = () => { f.fig.classList.add('has-poster'); };
      probe.onerror = () => { f.broken = true; f.fig.hidden = true; onLayoutChange && onLayoutChange(); };
      probe.src = poster;
    }
    f.video.addEventListener('error', () => { f.loaded = false; f.broken = true; label(f.play, 'Play the film'); if (f.play) f.play.hidden = true; }, true);
    f.video.addEventListener('play', () => label(f.play, 'Pause'));
    f.video.addEventListener('pause', () => label(f.play, 'Play the film'));
    f.video.addEventListener('timeupdate', () => {
      if (f.sound && f.sound.hidden && f.video.currentTime > 1) {
        const hasAudio = f.video.mozHasAudio || (f.video.webkitAudioDecodedByteCount || 0) > 0 || (f.video.audioTracks && f.video.audioTracks.length > 0);
        if (hasAudio) f.sound.hidden = false;
      }
    });
    if (f.play) f.play.addEventListener('click', () => {
      if (f.video.paused) {
        f.userPaused = false;
        f.frame.classList.add('is-open');
        f.frame.classList.remove('is-closing');
        load(f);
        const p = f.video.play();
        if (p && p.catch) p.catch(() => {});
      } else {
        f.userPaused = true;
        f.video.pause();
        f.frame.classList.remove('is-open');
        f.frame.classList.add('is-closing');
      }
    });
    if (f.sound) f.sound.addEventListener('click', () => {
      f.video.muted = !f.video.muted;
      label(f.sound, f.video.muted ? 'Sound on' : 'Sound off');
    });
    // tap toggles the solid picture on touch
    f.frame.addEventListener('click', (e) => {
      if (e.pointerType === 'mouse' || e.target.closest('.film-ui')) return;
      const open = !f.frame.classList.contains('is-open');
      f.frame.classList.toggle('is-open', open);
      f.frame.classList.toggle('is-closing', !open);
    });
    io.observe(f.fig);
  }
  document.addEventListener('visibilitychange', () => films.forEach(sync));

  // after the loader: fetch metadata and the first frame at idle, one film at a time
  function start() {
    if (started) return;
    started = true;
    const idle = (fn, ms) => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : fn()), ms);
    films.forEach((f, i) => idle(() => { load(f, 'metadata'); sync(f); }, 1200 + i * 1800));
    films.forEach(sync);
  }
  // main.js: true = play now (or keep playing), false = pause, null = back to the observer
  function want(fig, on) {
    const f = films.find((q) => q.fig === fig);
    if (!f || f.want === on) return;
    f.want = on;
    sync(f);
  }
  return { films, start, want };
}
