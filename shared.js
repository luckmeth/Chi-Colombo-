/* =========================================================
   Chic Colombo — helpers shared by every page.

   Loaded after config.js and api.js, before layout.js. Everything
   here hangs off window.Chic so the page scripts can stay small.

   Money is integer cents everywhere, matching the database. The only
   place rupees exist is the moment before they are printed.
   ========================================================= */

window.Chic = (function () {
  'use strict';

  /* ---------- formatting ---------- */

  const money = (cents) =>
    'LKR ' + ((cents ?? 0) / 100).toLocaleString('en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /** Two decimals, no separators — what payment gateways want to sign. */
  const amount = (cents) => ((cents ?? 0) / 100).toFixed(2);

  /* Titles, URLs and addresses all arrive from the database. A stray quote
     alone would break out of an attribute and mangle the markup. */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Only hrefs we are happy to render — these can come from the DB. */
  const safeHref = (h) => {
    const v = String(h ?? '#').trim();
    return /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(v) ? v : '#';
  };

  /* ---------- placeholder art ----------
     Warm tones from the brand palette, used until a product has photography. */

  const TONES = [
    ['#FFFBF7', '#EBD9D2'], ['#8F220C', '#3A0B09'], ['#EA7D08', '#8F220C'],
    ['#FFFBF7', '#EBD9D2'], ['#6F000D', '#3A0B09'], ['#EA7D08', '#6F000D'],
    ['#FFFBF7', '#EBD9D2'], ['#8F220C', '#3A0B09'], ['#FFFBF7', '#EA7D08'],
    ['#6F000D', '#8F220C'], ['#EA7D08', '#8F220C'], ['#FFFBF7', '#EBD9D2']
  ];

  const tone = (i, offset = 0) => {
    const t = TONES[Math.abs(i * 3 + offset) % TONES.length];
    return `linear-gradient(165deg, ${t[0]}, ${t[1]})`;
  };

  /* ---------- dom ---------- */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /** Reads a route parameter out of the path, e.g. /products/<handle>. */
  const pathParam = (index = 1) =>
    decodeURIComponent((location.pathname.split('/').filter(Boolean)[index] ?? ''));

  const query = (key) => new URLSearchParams(location.search).get(key);

  /* ---------- product card ----------
     One renderer, used by the home rails, collection pages and search. */

  function cardEl(product, index = 0) {
    const el = document.createElement('article');
    el.className = 'card';

    const colourQuery = product.split_colour && product.variant
      ? `?colour=${encodeURIComponent(product.variant)}` : '';
    const href = product.handle ? `/products/${encodeURIComponent(product.handle)}${colourQuery}` : '#';

    /* Real photography when the product has any, the woven gradient otherwise.
       The hover layer falls back to a tone so a product with a single photo
       still gets the two-layer treatment rather than a dead card. */
    const front = product.image
      ? `<img class="ph ph--main" src="${esc(product.image)}" alt="${esc(product.name)}" loading="lazy">`
      : `<span class="ph ph--main card__missing"><strong>${esc(product.name)}</strong><small>Photography coming soon</small></span>`;

    const back = (product.hover || product.image)
      ? `<img class="ph ph--alt" src="${esc(product.hover || product.image)}" alt="" loading="lazy">`
      : `<span class="ph ph--alt" style="background-image:${tone(index, 5)}"></span>`;

    const price = Number(product.price_cents ?? 0);
    const compare = Number(product.compare_at_cents ?? 0);
    const discount = compare > price ? Math.round((compare - price) / compare * 100) : 0;

    el.innerHTML = `
      <a class="card__media" href="${href}" aria-label="${esc(product.name)}">
        ${discount ? `<span class="card__badge card__badge--sale">${discount}% OFF</span>` : ''}
        ${product.badge && !discount ? `<span class="card__badge">${esc(product.badge)}</span>` : ''}
        ${front}
        ${back}
        <span class="card__quick" role="button" tabindex="0">QUICK ADD</span>
      </a>
      <div class="card__info">
        <a class="card__name" href="${href}">${esc(product.name)}</a>
        <p class="card__variant">${esc(product.variant)}</p>
        <p class="card__price">${product.price_from ? 'From ' : ''}${money(price)}${discount ? ` <s>${money(compare)}</s>` : ''}</p>
      </div>`;

    const quick = el.querySelector('.card__quick');
    const add = (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.ChicCart?.quickAdd(product);
    };
    quick.addEventListener('click', add);
    quick.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') add(e);
    });

    return el;
  }

  /** Maps a product_cards row into what cardEl expects. */
  const toCard = (row) => ({
    id: row.id,
    name: row.title,
    variant: row.default_colour ?? '',
    price_cents: row.price_cents ?? 0,
    compare_at_cents: row.compare_at_cents ?? null,
    badge: row.is_new ? 'NEW' : null,
    handle: row.handle,
    split_colour: row.split_colour === true,
    price_from: row.price_from === true,
    /* product_cards exposes the first two images by position */
    image: row.primary_image ?? null,
    hover: row.hover_image ?? null,
    total_inventory: row.total_inventory
  });

  /* ---------- toast ---------- */

  let toastTimer;
  function toast(message, bad = false) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.toggle('is-bad', bad);
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
  }

  return { money, amount, esc, safeHref, tone, $, $$, pathParam, query, cardEl, toCard, toast };
})();
