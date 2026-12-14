(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('static');

  /* product belt: pause button (WCAG 2.2.2), hover and focus already pause it in CSS */
  const belt = $('[data-belt]');
  const toggle = $('[data-belt-toggle]');
  if (belt && toggle) {
    toggle.addEventListener('click', () => {
      const paused = belt.classList.toggle('is-paused');
      toggle.setAttribute('aria-pressed', String(paused));
      toggle.textContent = paused ? 'Play' : 'Pause';
    });
  }

  /* factory video behind the build steps: desktop only, never on data saver or reduced motion,
     loaded only when the section comes near the viewport */
  const video = $('[data-works-video]');
  const saveData = navigator.connection && navigator.connection.saveData;
  if (video && !reduce && !saveData && matchMedia('(min-width: 961px)').matches && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      video.querySelectorAll('source[data-src]').forEach((s) => { s.src = s.dataset.src; });
      video.addEventListener('playing', () => video.classList.add('is-on'), { once: true });
      video.load();
      const play = video.play();
      if (play && play.catch) play.catch(() => {});
    }, { rootMargin: '300px 0px' });
    io.observe(video.closest('section'));
  }
})();
