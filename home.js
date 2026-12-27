/* =========================================================
   Chic Colombo — home page.

   Chrome (header, footer, cart drawer, menus) lives in layout.js and
   is shared with every other page. What is left here is only what the
   home page has: the hero slider, the product rails, the destination
   grid and the brand film.
   ========================================================= */

(function () {
  'use strict';

  const { esc, safeHref, cardEl, toCard, $, $$ } = window.Chic;

  /* ---------- hero slider ----------
     Slides come from /api/slides when the backend is up, otherwise from
     these defaults. A slide is either an image or a video; video slides
     hold until the clip ends rather than cutting away mid-shot. */

  const DEFAULT_SLIDES = [
    {
      kind: 'image',
      media_url: '/assets/hero-veranda.png',
      focal_point: 'center 42%',
      eyebrow: 'CHIC COLOMBO · MADE FOR THE ISLAND',
      title: 'T-shirts for island days.',
      subtitle: 'Easy pieces, made in Colombo. Find your next everyday favourite with clear LKR prices and delivery across Sri Lanka.',
      cta_label: 'SHOP T-SHIRTS', cta_href: '/collections/tshirts',
      cta2_label: 'EXPLORE THE COLLECTION', cta2_href: '/shop'
    },
    {
      kind: 'image',
      media_url: '/assets/video-poster.jpg',
      focal_point: 'center center',
      eyebrow: 'FROM COLOMBO TO EVERYWHERE',
      title: 'Good days start with what you wear.',
      subtitle: 'Thoughtful everyday pieces, made for the way you move.',
      cta_label: 'EXPLORE ALL PIECES', cta_href: '/shop'
    }
  ];

  const SLIDE_MS = 6000;

  const heroSlider = (function () {
    const stage = document.getElementById('heroSlides');
    const dotsBox = document.getElementById('heroDots');
    const toggle = document.getElementById('heroToggle');
    if (!stage) return null;

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let slides = [];
    let index = 0;
    let timer = null;
    let playing = !calm.matches;

    function build(list) {
      slides = list;
      stage.innerHTML = '';
      dotsBox.innerHTML = '';

      list.forEach((s, i) => {
        const el = document.createElement('article');
        el.className = 'hero__slide' + (i === 0 ? ' is-active' : '');
        el.setAttribute('aria-hidden', String(i !== 0));

        const media = s.kind === 'video'
          ? `<video class="hero__video" muted loop playsinline preload="${i === 0 ? 'auto' : 'none'}"
                    ${s.poster_url ? `poster="${esc(s.poster_url)}"` : ''}>
               <source src="${esc(s.media_url)}" type="video/mp4">
             </video>`
          : `<div class="hero__media" style="background-image:url('${esc(s.media_url)}');
                    background-position:${esc(s.focal_point || 'center 42%')}"></div>`;

        const ctas = [
          s.cta_label ? `<a href="${esc(safeHref(s.cta_href))}" class="btn">${esc(s.cta_label)}</a>` : '',
          s.cta2_label ? `<a href="${esc(safeHref(s.cta2_href))}" class="btn btn--light">${esc(s.cta2_label)}</a>` : ''
        ].join('');

        el.innerHTML = `
          ${media}
          <div class="wrap hero__wrap">
            <div class="hero__content">
              ${s.eyebrow ? `<p class="hero__eyebrow">${esc(s.eyebrow)}</p>` : ''}
              ${s.title ? `<${i === 0 ? 'h1' : 'h2'} class="hero__title">${esc(s.title)}</${i === 0 ? 'h1' : 'h2'}>` : ''}
              ${s.subtitle ? `<p class="hero__sub">${esc(s.subtitle)}</p>` : ''}
              ${ctas ? `<div class="hero__cta">${ctas}</div>` : ''}
            </div>
          </div>`;

        stage.appendChild(el);

        const dot = document.createElement('button');
        dot.className = 'hero__dot' + (i === 0 ? ' is-active' : '');
        dot.type = 'button';
        dot.setAttribute('role', 'tab');
        dot.setAttribute('aria-label', `Slide ${i + 1}`);
        dot.addEventListener('click', () => { go(i); restart(); });
        dotsBox.appendChild(dot);
      });

      /* a single slide needs no chrome */
      const solo = list.length < 2;
      dotsBox.hidden = solo;
      toggle.hidden = solo;
      document.getElementById('heroPrev').hidden = solo;
      document.getElementById('heroNext').hidden = solo;

      show(0);
    }

    const slideEls = () => [...stage.querySelectorAll('.hero__slide')];

    function show(i) {
      slideEls().forEach((el, n) => {
        const on = n === i;
        el.classList.toggle('is-active', on);
        el.setAttribute('aria-hidden', String(!on));

        const vid = el.querySelector('video');
        if (!vid) return;

        if (on) {
          vid.preload = 'auto';
          vid.currentTime = 0;
          const p = vid.play();
          if (p && p.catch) p.catch(() => {});
        } else {
          vid.pause();   /* never leave an off-screen clip running */
        }
      });

      [...dotsBox.children].forEach((d, n) => d.classList.toggle('is-active', n === i));
      index = i;
    }

    function go(i) { show((i + slides.length) % slides.length); }
    const next = () => go(index + 1);
    const prev = () => go(index - 1);

    /* Video slides advance on 'ended' instead of the timer, so a clip is
       never cut off partway. Everything else uses SLIDE_MS. */
    function schedule() {
      clearTimeout(timer);
      const dot = dotsBox.children[index];
      if (dot) {
        dot.classList.remove('is-timing');
        void dot.offsetWidth;
        if (playing) dot.classList.add('is-timing');
      }

      if (!playing || slides.length < 2) return;

      const current = slideEls()[index];
      const vid = current && current.querySelector('video');

      if (vid) {
        vid.loop = false;
        vid.onended = () => { if (playing) next(), schedule(); };
        /* a stalled video shouldn't strand the carousel */
        const guard = (vid.duration && isFinite(vid.duration) ? vid.duration * 1000 : SLIDE_MS) + 2000;
        timer = setTimeout(() => { if (playing) { next(); schedule(); } }, guard);
      } else {
        timer = setTimeout(() => { next(); schedule(); }, SLIDE_MS);
      }
    }

    function restart() { schedule(); }

    function setPlaying(on) {
      playing = on;
      toggle.setAttribute('aria-pressed', String(on));
      toggle.setAttribute('aria-label', on ? 'Pause slideshow' : 'Play slideshow');
      toggle.querySelector('.i-pause').toggleAttribute('hidden', !on);
      toggle.querySelector('.i-play').toggleAttribute('hidden', on);

      const vid = slideEls()[index]?.querySelector('video');
      if (vid) { if (on) { const p = vid.play(); if (p && p.catch) p.catch(() => {}); } else vid.pause(); }

      if (on) schedule(); else clearTimeout(timer);
    }

    document.getElementById('heroNext').addEventListener('click', () => { next(); restart(); });
    document.getElementById('heroPrev').addEventListener('click', () => { prev(); restart(); });
    toggle.addEventListener('click', () => setPlaying(!playing));

    /* keyboard, swipe, and don't run while the tab is hidden */
    document.getElementById('hero').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { next(); restart(); }
      if (e.key === 'ArrowLeft') { prev(); restart(); }
    });

    let touchX = null;
    stage.addEventListener('touchstart', (e) => { touchX = e.changedTouches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (touchX === null) return;
      const dx = e.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) > 45) { dx < 0 ? next() : prev(); restart(); }
      touchX = null;
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearTimeout(timer);
      else if (playing) schedule();
    });

    build(DEFAULT_SLIDES);
    setPlaying(!calm.matches);

    return {
      replace(list) {
        if (!Array.isArray(list) || !list.length) return;
        build(list);
        setPlaying(playing);
      }
    };
  })();

  /* ---------- product rails ---------- */

  function renderRail(id, list, offset) {
    const rail = document.getElementById(id);
    if (!rail) return;
    list.forEach((p, i) => rail.appendChild(cardEl(p, i + offset)));
  }


  async function hydrateFromApi() {
    const rail = $('#latestRail');
    rail.innerHTML = '<p role="status">Loading the collection…</p>';
    const rows = await window.ChicAPI.products({ limit: 100 });
    rail.innerHTML = '';
    if (!rows) {
      rail.innerHTML = '<p>We couldn’t load the collection. <a href="/shop">Try the shop</a></p>';
    } else if (!rows.length) {
      rail.closest('section').hidden = true;
    } else {
      rows.map(toCard).forEach((p, i) => rail.appendChild(cardEl(p, i)));
      rail.classList.toggle('rail--featured', rows.length < 3);
      if (rows.length === 1) {
        const story = document.createElement('div');
        story.className = 'featured-story';
        story.innerHTML = '<p class="eyebrow">In focus</p><h3>' + esc(rows[0].title) +
          '</h3><p>Find your colour. Choose your fit. Explore the available sizes and make it yours.</p>' +
          '<a class="btn btn--primary" href="/products/' + encodeURIComponent(rows[0].handle) + '">EXPLORE THE PIECE</a>';
        rail.appendChild(story);
      }
    }
    const slides = await window.ChicAPI.slides();
    if (slides?.length && heroSlider) heroSlider.replace(slides);
    const settings = await window.ChicAPI.settings();
    const destinations = settings?.destination_cards;
    const grid = document.querySelector('.destination-cards');
    if (grid && destinations?.length) grid.innerHTML = destinations.map((d) => `
      <a class="destination-card" href="${esc(safeHref(d.href || '/shop'))}">
        ${d.image_url ? `<img src="${esc(safeHref(d.image_url))}" alt="${esc(d.title)} — Sri Lanka" loading="lazy">` : ''}
        <div><span>${esc(d.eyebrow || '')}</span><h3>${esc(d.title || '')}</h3>
        <p>${esc(d.description || '')}</p><b>Discover the place <span aria-hidden="true">↗</span></b></div>
      </a>`).join('');
  }
  hydrateFromApi();

  /* ---------- carousel rails ---------- */

  const ARROW = (dir) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round">
       <path d="${dir === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/>
     </svg>`;

  document.querySelectorAll('.arrows[data-rail]').forEach((box) => {
    const rail = document.getElementById(box.dataset.rail);
    if (!rail) return;

    box.innerHTML = `
      <button type="button" data-dir="prev" aria-label="Previous">${ARROW('prev')}</button>
      <button type="button" data-dir="next" aria-label="Next">${ARROW('next')}</button>`;

    const [prev, next] = box.querySelectorAll('button');

    const step = () => {
      const first = rail.firstElementChild;
      return first ? first.getBoundingClientRect().width + 4 : rail.clientWidth;
    };

    const sync = () => {
      const max = rail.scrollWidth - rail.clientWidth;
      prev.disabled = rail.scrollLeft <= 1;
      next.disabled = rail.scrollLeft >= max - 1;
    };

    box.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      rail.scrollBy({ left: btn.dataset.dir === 'next' ? step() : -step(), behavior: 'smooth' });
    });

    rail.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
    requestAnimationFrame(sync);
  });

  /* ---------- brand film ----------
     Autoplay must be muted to be allowed at all, so sound is opt-in.
     Playback is tied to visibility so an off-screen video isn't burning
     battery or data on a phone. */

  (function brandFilm() {
    const video = document.getElementById('brandFilm');
    if (!video) return;

    const playBtn = document.getElementById('filmPlay');
    const soundBtn = document.getElementById('filmSound');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');

    /* attribute, not the .hidden property — SVGElement doesn't implement it */
    const icon = (btn, showClass, hideClass) => {
      btn.querySelector(showClass).removeAttribute('hidden');
      btn.querySelector(hideClass).setAttribute('hidden', '');
    };

    const markPlaying = (playing) => {
      playBtn.setAttribute('aria-pressed', String(playing));
      playBtn.setAttribute('aria-label', playing ? 'Pause video' : 'Play video');
      if (playing) icon(playBtn, '.i-pause', '.i-play');
      else icon(playBtn, '.i-play', '.i-pause');
    };

    /* wantsPlay tracks intent, so scrolling away and back resumes only
       when the viewer hadn't deliberately paused */
    let wantsPlay = !calm.matches;

    const tryPlay = () => {
      const p = video.play();
      /* older Safari returns undefined rather than a promise */
      if (p && typeof p.catch === 'function') {
        p.then(() => markPlaying(true)).catch(() => markPlaying(false));
      } else {
        markPlaying(true);
      }
    };

    playBtn.addEventListener('click', () => {
      wantsPlay = video.paused;
      if (wantsPlay) tryPlay();
      else { video.pause(); markPlaying(false); }
    });

    soundBtn.addEventListener('click', () => {
      video.muted = !video.muted;
      soundBtn.setAttribute('aria-pressed', String(!video.muted));
      soundBtn.setAttribute('aria-label', video.muted ? 'Unmute video' : 'Mute video');
      if (video.muted) icon(soundBtn, '.i-muted', '.i-loud');
      else {
        icon(soundBtn, '.i-loud', '.i-muted');
        /* unmuting mid-pause should also start it */
        if (video.paused && wantsPlay) tryPlay();
      }
    });

    video.addEventListener('play', () => markPlaying(true));
    video.addEventListener('pause', () => markPlaying(false));

    /* pause off-screen, resume on return */
    const seen = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          if (wantsPlay && video.paused) tryPlay();
        } else if (!video.paused) {
          video.pause();
        }
      });
    }, { threshold: 0.25 });

    seen.observe(video);

    /* reduced motion: hold on the poster until asked */
    if (calm.matches) markPlaying(false);
    else tryPlay();
  })();

})();
