/* =========================================================
   Chic Colombo — product detail.

   This page is where a variant_id first exists. Cards elsewhere carry
   only a product, and the cart is keyed on variants, so every add to
   cart either happens here or is sent here by cart.js.
   ========================================================= */

(function () {
  'use strict';

  const { esc, money, tone, cardEl, toCard, $, $$, toast, pathParam } = window.Chic;

  const host = $('#product');
  const handle = pathParam(1);

  /* colour + size are chosen separately; a variant is the pair */
  let product = null;
  let colour = null;
  let size = null;

  const active = () => (product?.product_variants ?? []).filter((v) => v.is_active);

  const colours = () => [...new Map(active().map((v) => [v.colour_name, v])).values()];
  const imagesForColour = () => {
    const all = [...(product.product_images ?? [])].sort((a, b) => a.position - b.position);
    const specific = all.filter((img) => img.colour_name === colour);
    return specific.length ? specific : all.filter((img) => !img.colour_name);
  };

  const APPAREL_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL'];
  const sizeKey = (value) => String(value ?? '').trim().toUpperCase()
    .replace(/^(ONE\s*SIZE|O\/S)$/, 'OS')
    .replace(/^XXL$/, '2XL').replace(/^XXXL$/, '3XL');

  const sizesFor = (colourName) => {
    const variants = active().filter((v) => v.colour_name === colourName)
      .sort((a, b) => a.position - b.position);
    /* One-size products keep their own size; apparel always shows the full run. */
    const apparelSizes = new Set([...APPAREL_SIZES, 'XS', 'XXS']);
    if (!variants.some((v) => apparelSizes.has(sizeKey(v.size)))) return variants;

    const bySize = new Map(variants.map((v) => [sizeKey(v.size), v]));
    const standard = APPAREL_SIZES.map((label) => {
      const variant = bySize.get(label);
      return variant ? { ...variant, display_size: label } : {
        size: label, display_size: label, inventory_qty: 0, is_active: true, missing: true
      };
    });
    const smaller = variants.filter((v) => ['XXS', 'XS'].includes(sizeKey(v.size)))
      .map((v) => ({ ...v, display_size: v.size }));
    const custom = variants.filter((v) =>
      !APPAREL_SIZES.includes(sizeKey(v.size)) && !['XXS', 'XS'].includes(sizeKey(v.size)))
      .map((v) => ({ ...v, display_size: v.size }));
    return [...smaller, ...standard, ...custom];
  };

  const current = () => active().find((v) =>
    v.colour_name === colour && sizeKey(v.size) === sizeKey(size)) ?? null;

  const priceDetails = (price) => {
    const original = Number(product.compare_at_cents);
    const sale = Number(price ?? product.price_cents);
    const hasDiscount = Number.isFinite(original) && original > sale;
    return {
      sale,
      original: hasDiscount ? original : null,
      percent: hasDiscount ? Math.round((original - sale) / original * 100) : 0
    };
  };

  const priceMarkup = (price) => {
    const details = priceDetails(price);
    return `${money(details.sale)}${details.original ? ` <s>${money(details.original)}</s>` : ''}`;
  };

  /* ---------- render ---------- */

  function gallery() {
    const images = imagesForColour();

    if (!images.length) {
      return `<div class="pdp__figure"><span class="ph" style="background-image:${tone(2, 0)}"></span></div>`;
    }

    return `
      <div class="pdp__figure">
        <img id="pdpMain" src="${esc(images[0].url)}" alt="${esc(product.title)}">
      </div>
      ${images.length > 1 ? `
        <div class="pdp__thumbs">
          ${images.map((img, i) => `
            <button type="button" class="pdp__thumb${i === 0 ? ' is-on' : ''}"
                    data-src="${esc(img.url)}" aria-label="View image ${i + 1}">
              <img src="${esc(img.url)}" alt="" loading="lazy">
            </button>`).join('')}
        </div>` : ''}`;
  }

  function controls() {
    const list = sizesFor(colour);
    const variant = current();

    /* out of stock is a real state, not an error — say which one applies */
    const selectedSize = list.find((v) => sizeKey(v.size) === sizeKey(size));
    const stock = selectedSize?.inventory_qty ?? variant?.inventory_qty ?? null;
    const soldOut = stock !== null && stock <= 0;

    return `
      <div class="pdp__row">
        <span class="pdp__label">Colour</span>
        <div class="swatches">
          ${colours().map((v) => {
            const photo = [...(product.product_images ?? [])]
              .filter((img) => img.colour_name === v.colour_name && !(
                img.image_type === 'size_chart' ||
                (img.image_type !== 'product' && /size[\s_-]*(chart|guide)|measurements?/i.test(`${img.alt ?? ''} ${img.url ?? ''}`))))
              .sort((a, b) => a.position - b.position)[0];
            return `<button type="button" class="swatch${v.colour_name === colour ? ' is-on' : ''}"
                    data-colour="${esc(v.colour_name)}" title="${esc(v.colour_name)}"
                    aria-pressed="${v.colour_name === colour}">
              ${photo ? `<img class="swatch__image" src="${esc(photo.url)}" alt="">`
                : `<i style="background:${esc(v.colour_hex ?? '#ccc')}"></i>`}
              <span>${esc(v.colour_name)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>

      <div class="pdp__row">
        <span class="pdp__label">Size</span>
        <div class="sizes">
          ${list.map((v) => `
            <button type="button" class="size${sizeKey(v.size) === sizeKey(size) ? ' is-on' : ''}"
                    data-size="${esc(v.display_size ?? v.size)}" ${v.inventory_qty <= 0 ? 'disabled' : ''}
                    aria-pressed="${sizeKey(v.size) === sizeKey(size)}"
                    aria-label="${esc(v.display_size ?? v.size)}${v.inventory_qty <= 0 ? ', out of stock' : `, ${v.inventory_qty} in stock`}"
                    title="${v.inventory_qty <= 0 ? 'Out of stock' : `${v.inventory_qty} in stock`}">
              <span class="size__label">${esc(v.display_size ?? v.size)}</span>${v.inventory_qty <= 0 ? '<small>Out of stock</small>' : ''}
            </button>`).join('')}
        </div>
      </div>

      <p class="pdp__stock" role="status">
        ${soldOut ? 'Sold out in this size.'
          : stock !== null && stock <= 5 ? `Only ${stock} left.`
          : stock !== null ? 'In stock.' : 'Choose a size.'}
      </p>

      <button class="btn btn--primary btn--full" id="addToCart" ${soldOut || !variant ? 'disabled' : ''}>
        ${soldOut ? 'SOLD OUT' : 'ADD TO CART'}
      </button>`;
  }

  function sizeChart() {
    const chart = product.size_chart?.trim();
    const image = /^https:\/\//i.test(product.chart_image)
      ? `<a href="${esc(product.chart_image)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(product.chart_image)}" alt="Size chart for ${esc(product.title)}"></a>` : '';
    if (!chart) {
      const sizes = [...new Set(active().map(v => v.size))].join(', ');
      return image || `<p>${sizes ? 'Sizes: ' + esc(sizes) + '. ' : ''}Measurements have not been added yet.</p>`;
    }
    const rows = chart.split(/\r?\n/).filter(line => line.trim()).map(line => line.split(/[|\t]/));
    if (!rows.length || rows[0].length < 2 || rows.some(row => row.length !== rows[0].length)) {
      return image + `<p>${esc(chart)}</p>`;
    }
    return image + `<div class="chart-scroll"><table aria-label="Size chart">${rows.map((row, i) =>
      '<tr>' + row.map(cell => i ? `<td>${esc(cell.trim())}</td>` : `<th scope="col">${esc(cell.trim())}</th>`).join('') + '</tr>'
    ).join('')}</table></div>`;
  }

  function information() {
    return `<div class="product-notes">
      <details><summary>Size chart</summary>${sizeChart()}</details>
      <details><summary>Shipping &amp; returns</summary>
        <p>${esc(product.shipping_details || 'Islandwide delivery in Sri Lanka. Shipping charges are shown at checkout.')}</p>
        <a href="/pages/shipping-policy">Shipping policy</a> · <a href="/pages/refund-policy">Returns &amp; exchanges</a>
      </details>
      <details><summary>Customer reviews <span id="rating"></span></summary>
        <div id="reviews" aria-live="polite">Loading reviews…</div>
        <form id="reviewForm" hidden>
          <strong>Write a review</strong>
          <label>Public name<input class="input" name="display_name" maxlength="60" required></label>
          <label>Rating<select class="input" name="rating" required><option value="">Select a rating</option>
            ${[5,4,3,2,1].map(n => `<option value="${n}">${'★'.repeat(n)} · ${n}/5</option>`).join('')}
          </select></label>
          <label>Your review<textarea class="input" rows="4" name="body" maxlength="1500" required></textarea></label>
          <small>Reviews appear after approval. Please leave out personal contact details.</small>
          <button class="btn btn--primary">Submit review</button>
        </form>
        <p role="status" id="reviewStatus"></p>
      </details>
    </div>`;
  }

  async function loadReviews() {
    const url = window.CHIC_API_BASE + '/api/products/' + product.id + '/reviews';
    const list = $('#reviews');
    const form = $('#reviewForm');
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const reviews = await res.json();
      if (reviews.length) {
        const average = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
        $('#rating').textContent = `★ ${average.toFixed(1)} (${reviews.length})`;
      }
      list.innerHTML = reviews.map(r => `<article><strong>${esc(r.display_name)}</strong>
        <span aria-label="${r.rating} out of 5">${'★'.repeat(r.rating)}</span>
        <p>${esc(r.body)}</p></article>`).join('') || '<p>Be the first to review this piece.</p>';
      form.hidden = false;
    } catch {
      list.textContent = 'Reviews are temporarily unavailable.';
      return;
    }
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const button = $('button', form);
      const status = $('#reviewStatus');
      const data = Object.fromEntries(new FormData(form));
      data.rating = Number(data.rating);
      button.disabled = true;
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!res.ok) {
          status.textContent = (await res.json()).error || 'Please try again.';
          return;
        }
        form.hidden = true;
        status.textContent = 'Thank you! Your review is awaiting approval.';
      } catch {
        status.textContent = 'Unable to send your review. Please try again.';
      } finally {
        button.disabled = false;
      }
    });
  }

  function paint() {
    const variant = current();
    const price = variant?.price_cents ?? product.price_cents;

    host.setAttribute('aria-busy', 'false');
    host.className = 'pdp';
    host.innerHTML = `
      <div class="pdp__media" id="pdpMedia">${gallery()}</div>

      <div class="pdp__info">
        ${product.is_new ? '<span class="card__badge card__badge--static">NEW</span>' : ''}
        ${priceDetails(price).percent ? `<span class="card__badge card__badge--static card__badge--sale">${priceDetails(price).percent}% OFF</span>` : ''}
        <h1 class="pdp__title">${esc(product.title)}</h1>
        <p class="pdp__price" id="pdpPrice">${priceMarkup(price)}</p>

        <p class="pdp__desc">${esc(product.description || product.title + ' by Chic Colombo.')}</p>

        <div id="pdpControls">${controls()}</div>

        ${information()}
      </div>`;
  }

  /** Repaints just the controls, so choosing a size doesn't reload the gallery. */
  function repaintControls() {
    $('#pdpControls').innerHTML = controls();
    const variant = current();
    const details = priceDetails(variant?.price_cents ?? product.price_cents);
    $('#pdpPrice').innerHTML = priceMarkup(variant?.price_cents ?? product.price_cents);
    const saleBadge = $('.card__badge--sale', host);
    if (saleBadge) saleBadge.remove();
    if (details.percent) {
      const badge = document.createElement('span');
      badge.className = 'card__badge card__badge--static card__badge--sale';
      badge.textContent = `${details.percent}% OFF`;
      $('.pdp__title', host).before(badge);
    }
  }

  /* ---------- events ---------- */

  host.addEventListener('click', async (e) => {
    const thumb = e.target.closest('.pdp__thumb');
    if (thumb) {
      $('#pdpMain').src = thumb.dataset.src;
      $$('.pdp__thumb').forEach((t) => t.classList.toggle('is-on', t === thumb));
      return;
    }

    const swatch = e.target.closest('.swatch');
    if (swatch) {
      colour = swatch.dataset.colour;
      /* the chosen size may not exist in the new colour */
      const list = sizesFor(colour);
      if (!list.some((v) => sizeKey(v.size) === sizeKey(size))) {
        size = (list.find((v) => v.inventory_qty > 0) ?? list[0])?.size ?? null;
      }
      repaintControls();
      $('#pdpMedia').innerHTML = gallery();
      return;
    }

    const sizeBtn = e.target.closest('.size');
    if (sizeBtn && !sizeBtn.disabled) {
      size = sizeBtn.dataset.size;
      repaintControls();
      return;
    }

    if (e.target.closest('#addToCart')) {
      const variant = current();
      if (!variant) return toast('Choose a size first', true);

      const btn = e.target.closest('#addToCart');
      btn.disabled = true;
      const added = await window.ChicCart.add(variant.id);
      btn.disabled = false;

      if (added) {
        /* the API is the source of truth for stock; pull the new number in */
        const fresh = await window.ChicAPI.product(handle);
        if (fresh) { product = fresh; repaintControls(); }
      }
    }
  });

  /* ---------- also like ---------- */

  async function alsoLike() {
    const rows = await window.ChicAPI.products({ collection: 'latest', limit: 12 });
    if (!rows || rows.length < 2) return;

    const rail = $('#alsoRail');
    rows.map(toCard)
      .filter((p) => p.handle !== handle)
      .slice(0, 8)
      .forEach((p, i) => rail.appendChild(cardEl(p, i)));

    $('#alsoSection').hidden = false;
  }

  /* ---------- boot ---------- */

  (async function init() {
    if (!handle) {
      host.innerHTML = '<p class="listing__msg">No product specified.</p>';
      return;
    }

    product = await window.ChicAPI.product(handle);

    if (!product) {
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = `
        <p class="listing__msg">We couldn't find that product.</p>
        <p class="listing__msg"><a class="link-all" href="/shop">Browse everything</a></p>`;
      return;
    }

    document.title = `${product.title} | Chic Colombo`;
    $('#crumbHere').textContent = product.title;

    /* open on the first colour that actually has stock */
    const params = new URLSearchParams(location.search);
    const requestedVariant = params.get('variant');
    const requestedColour = params.get('colour');
    const colourVariants = active().filter((v) =>
      v.colour_name.toLowerCase() === String(requestedColour ?? '').toLowerCase());
    const inStock = active().find((v) => v.id === requestedVariant) ??
      colourVariants.find((v) => v.inventory_qty > 0) ?? colourVariants[0] ??
      active().find((v) => v.inventory_qty > 0) ?? active()[0];
    colour = inStock?.colour_name ?? null;
    size = inStock?.size ?? null;

    paint();
    loadReviews();
    alsoLike();
  })();
})();
