/* =========================================================
   Chic Colombo — admin panel
   Auth via Supabase; every write goes through /api/admin, which
   re-checks site_admins server-side. The client never holds the
   service-role key.
   ========================================================= */

(function () {
  'use strict';

  /* All three come from config.js, which every page loads first. */
  const API = window.CHIC_API_BASE;
  const SUPABASE_URL = window.CHIC_SUPABASE_URL;
  const SUPABASE_ANON_KEY = window.CHIC_SUPABASE_ANON_KEY;

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const money = (cents) =>
    'LKR ' + ((cents ?? 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });

  /* ---------- toast ---------- */

  let toastTimer;
  function toast(message, bad = false) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.toggle('is-bad', bad);
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
  }

  /* ---------- authed fetch ---------- */

  async function api(path, options = {}) {
    const { data: { session } } = await sb.auth.getSession();

    const res = await fetch(API + path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        ...(options.headers ?? {})
      }
    }).catch(() => null);

    if (!res) { toast('API unreachable — is the server running?', true); return null; }
    if (res.status === 204) return { ok: true };

    const body = await res.json().catch(() => null);

    if (!res.ok) {
      /* an expired session should bounce back to the gate, not fail silently */
      if (res.status === 401) { showGate('Session expired — sign in again.'); return null; }
      toast(body?.error ?? `Request failed (${res.status})`, true);
      return null;
    }
    return body;
  }

  /* ---------- media uploads ----------
     File bytes never touch our API server. It hands back a signed, single-use
     URL scoped to one storage path, and the browser PUTs straight to Supabase
     Storage — a 40 MB hero video would otherwise be buffered in the server's
     memory on its way through.

     Zones are declared in markup and wired by delegation, so a dropzone
     rendered into a product row later still works without re-binding. */

  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'];
  const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
  const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;   /* the project's Storage ceiling */

  /* data-dz name -> what to do with each uploaded file's public URL */
  const dropHandlers = new Map();
  const onDrop = (name, fn) => dropHandlers.set(name, fn);

  const typesFor = (accept) =>
    accept === 'video' ? VIDEO_TYPES
      : accept === 'image' ? IMAGE_TYPES
        : [...IMAGE_TYPES, ...VIDEO_TYPES];

  /** Markup for a zone. Rendered inline by the views that need one. */
  function dropzone({ dz, folder, accept = 'image', multiple = false, label, hint }) {
    const types = typesFor(accept);
    return `
      <div class="dropzone" data-dz="${dz}" data-folder="${folder}" data-accept="${accept}"
           ${multiple ? 'data-multiple="1"' : ''} role="button" tabindex="0">
        <input type="file" hidden accept="${types.join(',')}" ${multiple ? 'multiple' : ''}>
        <p class="dropzone__label">${esc(label)}</p>
        <p class="dropzone__hint">${esc(hint)}</p>
      </div>`;
  }

  const prettyBytes = (n) =>
    n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

  async function uploadOne(file, folder) {
    const sign = await api('/api/admin/uploads/sign', {
      method: 'POST',
      body: JSON.stringify({
        filename: file.name, content_type: file.type, folder, size: file.size
      })
    });
    if (!sign) return null;

    const { error } = await sb.storage.from(sign.bucket)
      .uploadToSignedUrl(sign.path, sign.token, file, { contentType: file.type });

    if (error) { toast(`${file.name}: ${error.message}`, true); return null; }
    return sign.public_url;
  }

  async function runZone(zone, fileList) {
    const allowed = typesFor(zone.dataset.accept);

    const files = [...fileList].filter((f) => {
      if (!allowed.includes(f.type)) {
        toast(`${f.name}: ${f.type || 'that file type'} is not supported`, true);
        return false;
      }
      if (f.size > MAX_UPLOAD_BYTES) {
        toast(`${f.name} is ${prettyBytes(f.size)} — the limit is 50 MB`, true);
        return false;
      }
      return true;
    });
    if (!files.length) return;

    const handler = dropHandlers.get(zone.dataset.dz);
    if (!handler) return;

    /* a single-file zone backs one field, so extra files would just
       overwrite each other — take the first and say so */
    const queue = zone.dataset.multiple ? files : files.slice(0, 1);
    if (files.length > queue.length) toast('Only the first file was used here');

    const label = zone.querySelector('.dropzone__label');
    const original = label.textContent;
    zone.classList.add('is-busy');

    try {
      let done = 0;
      for (const file of queue) {
        done += 1;
        label.textContent = queue.length > 1
          ? `Uploading ${done} of ${queue.length} — ${file.name}`
          : `Uploading ${file.name}…`;

        const url = await uploadOne(file, zone.dataset.folder ?? 'products');
        if (url) await handler(zone, url, file);
      }
    } finally {
      zone.classList.remove('is-busy');
      label.textContent = original;
    }
  }

  const dragHasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');

  /* A file dropped anywhere else would make the browser navigate away from the
     panel to display it, silently losing unsaved edits. */
  window.addEventListener('dragover', (e) => { if (dragHasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (dragHasFiles(e)) e.preventDefault(); });

  document.addEventListener('dragover', (e) => {
    const zone = e.target.closest?.('.dropzone');
    if (!zone || !dragHasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    zone.classList.add('is-over');
  });

  document.addEventListener('dragleave', (e) => {
    const zone = e.target.closest?.('.dropzone');
    /* moving between children of the same zone fires dragleave too */
    if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('is-over');
  });

  document.addEventListener('drop', (e) => {
    const zone = e.target.closest?.('.dropzone');
    if (!zone || !dragHasFiles(e)) return;
    e.preventDefault();
    zone.classList.remove('is-over');
    if (!zone.classList.contains('is-busy')) runZone(zone, e.dataTransfer.files);
  });

  /* click / keyboard anywhere in the zone opens the picker */
  document.addEventListener('click', (e) => {
    /* the programmatic click below re-enters this listener — stop the loop */
    if (e.target.matches?.('input[type="file"]')) return;

    const zone = e.target.closest?.('.dropzone');
    if (!zone || zone.classList.contains('is-busy')) return;
    zone.querySelector('input[type="file"]').click();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const zone = e.target.closest?.('.dropzone');
    if (!zone || zone.classList.contains('is-busy')) return;
    e.preventDefault();
    zone.querySelector('input[type="file"]').click();
  });

  document.addEventListener('change', (e) => {
    if (!e.target.matches?.('input[type="file"]')) return;
    const zone = e.target.closest('.dropzone');
    if (!zone || !e.target.files.length) return;
    runZone(zone, e.target.files);
    e.target.value = '';        /* so the same file can be picked again */
  });

  /* ---------- admin gate check ----------
     Asks the API whether the signed-in account is an admin, and reports
     *why* it could not answer when it could not. `api()` collapses every
     failure to null, which is fine for buttons but not for the one check
     that decides whether the whole panel opens. */

  async function adminStatus() {
    const { data: { session } } = await sb.auth.getSession();

    const res = await fetch(API + '/api/admin/status', {
      headers: session ? { Authorization: `Bearer ${session.access_token}` } : {}
    }).catch(() => null);

    if (!res) {
      return {
        unreachable: true,
        detail: `Cannot reach the API at ${API || 'this site'}. ` +
                'If this is the deployed site, the serverless function is down.'
      };
    }

    if (res.status === 404) {
      return {
        unreachable: true,
        detail: 'The API route is missing (404). Check the /api function is deployed.'
      };
    }

    const body = await res.json().catch(() => null);

    if (res.status >= 500) {
      /* 503 is the server reporting its own misconfiguration and it says
         exactly what is wrong — repeat that rather than guessing over it. */
      return {
        unreachable: true,
        detail: body?.detail ?? body?.error ??
                `The API failed (HTTP ${res.status}). Check /api/health for the reason.`
      };
    }

    if (!body) return { unreachable: true, detail: 'The API returned something unreadable.' };

    return { isAdmin: Boolean(body.isAdmin), email: body.email };
  }

  /* ---------- gate ---------- */

  function showGate(message) {
    $('#shell').hidden = true;
    $('#gate').hidden = false;
    if (message) {
      const m = $('#gateMsg');
      m.textContent = message;
      m.classList.remove('is-ok');
    }
  }

  async function showPanel(email) {
    $('#gate').hidden = true;
    $('#shell').hidden = false;
    $('#whoami').textContent = email ?? '';
    await loadOverview();
  }

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#gateMsg');
    const btn = $('#loginBtn');

    msg.textContent = 'Signing in…';
    msg.classList.add('is-ok');
    btn.disabled = true;

    const email = $('#email').value.trim();

    const { error } = await sb.auth.signInWithPassword({
      email,
      password: $('#password').value
    });

    btn.disabled = false;

    if (error) {
      msg.classList.remove('is-ok');
      msg.textContent = error.message;
      return;
    }

    /* Distinguish "the gate said no" from "the gate never answered". They are
       different problems — one is a missing site_admins row, the other is the
       API being down — and reporting both as "not an admin" sends you looking
       in the wrong place. */
    const status = await adminStatus();

    if (status.unreachable) {
      msg.classList.remove('is-ok');
      msg.textContent = status.detail;
      return;
    }

    if (!status.isAdmin) {
      await sb.auth.signOut();
      msg.classList.remove('is-ok');
      msg.textContent = `Signed in, but ${email} is not an admin. Add it to site_admins.`;
      return;
    }

    msg.textContent = '';
    showPanel(status.email);
  });

  $('#signOut').addEventListener('click', async () => {
    await sb.auth.signOut();
    showGate('Signed out.');
  });

  /* ---------- navigation ---------- */

  const loaders = {
    overview: loadOverview,
    products: loadProducts,
    slides: loadSlides,
    orders: loadOrders,
    payments: loadPayments,
    pages: loadPages,
    contact: loadContact,
    subscribers: loadSubscribers
  };

  $('#nav').addEventListener('click', (e) => {
    const btn = e.target.closest('.side__link');
    if (!btn) return;

    const view = btn.dataset.view;
    $$('.side__link').forEach((b) => b.classList.toggle('is-active', b === btn));
    $$('.view').forEach((v) => v.classList.toggle('is-active', v.dataset.view === view));
    loaders[view]?.();
  });

  /* ---------- overview ---------- */

  async function loadOverview() {
    const data = await api('/api/admin/overview');
    if (!data) return;

    $('#stats').innerHTML = [
      ['Products', data.products],
      ['Orders', data.orders],
      ['Revenue', money(data.revenue_cents)],
      ['Subscribers', data.subscribers]
    ].map(([label, value]) =>
      `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');

    const rows = data.low_stock ?? [];
    $('#lowStock').innerHTML = rows.length
      ? `<thead><tr><th>Product</th><th>Variant</th><th>SKU</th><th>Qty</th></tr></thead>
         <tbody>${rows.map((v) => `
           <tr>
             <td>${esc(v.products?.title ?? '—')}</td>
             <td>${esc(v.colour_name)} / ${esc(v.size)}</td>
             <td>${esc(v.sku ?? '—')}</td>
             <td><span class="chip ${v.inventory_qty === 0 ? 'chip--bad' : 'chip--warn'}">${v.inventory_qty}</span></td>
           </tr>`).join('')}</tbody>`
      : '<tbody><tr><td class="empty">Everything is well stocked.</td></tr></tbody>';
  }

  /* ---------- products & stock ---------- */

  /* position is what the storefront reads: 0 is the card front, 1 the hover */
  const isSizeChartImage = (img) => img.image_type === 'size_chart' ||
    (img.image_type !== 'product' && /size[\s_-]*(chart|guide)|measurements?/i.test(`${img.alt ?? ''} ${img.url ?? ''}`));

  const thumbs = (images, colourNames = []) => [...images]
    .sort((a, b) => a.position - b.position)
    .map((img, i) => `
      <figure class="thumb" draggable="true" data-img="${img.id}">
        <img src="${esc(img.url)}" alt="${esc(img.alt ?? '')}" loading="lazy">
        <figcaption>${i === 0 ? 'Front' : i === 1 ? 'Hover' : i + 1}</figcaption>
        <select class="input" data-image-group="${img.id}" aria-label="Photo colour" style="width:100%;border:0;border-top:1px solid var(--line);border-radius:0;padding:4px;font-size:10px">
          <option value="" ${!img.colour_name ? 'selected' : ''}>General</option>
          ${colourNames.map((name) => `<option value="${esc(name)}" ${img.colour_name === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}
        </select>
        <select class="input" data-image-type="${img.id}" aria-label="Photo type" style="width:100%;border:0;border-top:1px solid var(--line);border-radius:0;padding:4px;font-size:10px">
          <option value="auto" ${(img.image_type ?? 'auto') === 'auto' ? 'selected' : ''}>Auto detect (${isSizeChartImage(img) ? 'size chart' : 'product photo'})</option>
          <option value="product" ${img.image_type === 'product' ? 'selected' : ''}>Product photo</option>
          <option value="size_chart" ${img.image_type === 'size_chart' ? 'selected' : ''}>Size chart (hide from cards)</option>
        </select>
        <div class="thumb__order">
          <button type="button" class="btn btn--slim" data-act="image-up" aria-label="Move photo earlier">↑</button>
          <button type="button" class="btn btn--slim" data-act="image-down" aria-label="Move photo later">↓</button>
        </div>
        <button class="thumb__x" type="button" data-act="del-image"
                aria-label="Remove this photo">&times;</button>
      </figure>`).join('') || '<p class="hint">No photos yet.</p>';

  async function refreshImages(row) {
    const images = await api(`/api/admin/products/${row.dataset.id}/images`);
    if (images) {
      const colours = $$('[data-image-colour] option', row).map((o) => o.value).filter(Boolean);
      $('[data-images]', row).innerHTML = thumbs(images, colours);
    }
  }

  function syncImageColourOptions(row) {
    const names = [...new Set($$('.stockline[data-vid] [data-vf="colour_name"]', row)
      .map((input) => input.value.trim()).filter(Boolean))];
    const main = $('[data-image-colour]', row);
    const selected = main.value;
    main.innerHTML = `<option value="">All colours / general photos</option>${names.map((name) =>
      `<option value="${esc(name)}">${esc(name)}</option>`).join('')}`;
    main.value = names.includes(selected) ? selected : '';
    refreshImages(row);
  }

  function snapshotProductEdits() {
    return new Map($$('#productList > .row').map((row) => [row.dataset.id,
      [...row.querySelectorAll('input, select, textarea')].flatMap((el) => {
        const line = el.closest('.stockline[data-vid]');
        const newLine = el.closest('[data-new-variant]');
        let key = null;
        if (el.name && el.closest('.detail-fields')) key = 'detail:' + el.name;
        else if (el.dataset.f) key = `field:${el.dataset.f}`;
        else if (el.hasAttribute('data-image-colour')) key = 'image-colour';
        else if (el.dataset.imageGroup) key = `image:${el.dataset.imageGroup}`;
        else if (line && el.dataset.vf) key = `variant:${line.dataset.vid}:${el.dataset.vf}`;
        else if (line && el.placeholder === 'set qty') key = `stock:${line.dataset.vid}`;
        else if (newLine && el.dataset.vf) key = `new:${el.dataset.vf}`;
        return key ? [[key, el.value]] : [];
      })
    ]));
  }

  function restoreProductEdits(snapshot) {
    for (const [productId, values] of snapshot) {
      const row = $(`#productList > .row[data-id="${productId}"]`);
      if (!row) continue;
      const current = new Map();
      for (const el of row.querySelectorAll('input, select, textarea')) {
        const line = el.closest('.stockline[data-vid]');
        const newLine = el.closest('[data-new-variant]');
        let key = null;
        if (el.name && el.closest('.detail-fields')) key = 'detail:' + el.name;
        else if (el.dataset.f) key = `field:${el.dataset.f}`;
        else if (el.hasAttribute('data-image-colour')) key = 'image-colour';
        else if (el.dataset.imageGroup) key = `image:${el.dataset.imageGroup}`;
        else if (line && el.dataset.vf) key = `variant:${line.dataset.vid}:${el.dataset.vf}`;
        else if (line && el.placeholder === 'set qty') key = `stock:${line.dataset.vid}`;
        else if (newLine && el.dataset.vf) key = `new:${el.dataset.vf}`;
        if (key) current.set(key, el);
      }
      for (const [key, value] of values) {
        const el = current.get(key);
        if (el) el.value = value;
      }
    }
  }

  onDrop('product-images', async (zone, url, file) => {
    const row = zone.closest('.row');
    await api(`/api/admin/products/${row.dataset.id}/images`, {
      method: 'POST',
      body: JSON.stringify({
        url, alt: file.name.replace(/\.[^.]+$/, ''),
        colour_name: $('[data-image-colour]', row)?.value || null
      })
    });
    await refreshImages(row);
  });

  function detailFields(p = {}) {
    return `<div class="detail-fields">
      <label>Description<textarea class="input" rows="4" name="description" maxlength="4000"
        placeholder="Fabric, fit and care instructions">${esc(p.description)}</textarea></label>
      <label>Shipping details<textarea class="input" rows="3" name="shipping_details" maxlength="2000"
        placeholder="Leave blank to use the store shipping policy">${esc(p.shipping_details)}</textarea></label>
      <label>Size chart<textarea class="input" rows="4" name="size_chart" maxlength="4000"
        placeholder="Size | Chest (cm) | Length (cm)&#10;S | 94 | 66&#10;M | 99 | 68">${esc(p.size_chart)}</textarea></label>
      <p class="hint">Paste a table from a spreadsheet or separate columns with |. Include units.</p>
      ${dropzone({dz:'chart', folder:'products', label:'Upload size chart image', hint:'Drop an image or click to choose'})}
      <label>Chart image URL<input class="input" name="chart_image" type="url" placeholder="https://…" value="${esc(p.chart_image)}"></label>
      <img alt="Size chart preview" ${/^https:\/\//i.test(p.chart_image) ? `src="${esc(p.chart_image)}"` : 'hidden'}>
    </div>`;
  }

  onDrop('chart', (zone, url) => {
    const input = zone.parentElement.querySelector('[name="chart_image"]');
    input.value = url;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  document.addEventListener('input', (e) => {
    if (!e.target.matches('.detail-fields [name="chart_image"]')) return;
    const img = e.target.closest('.detail-fields').querySelector('img');
    img.hidden = !/^https:\/\//i.test(e.target.value.trim());
    if (!img.hidden) img.src = e.target.value.trim();
  });

  function readDetails(row) {
    return Object.fromEntries($$('.detail-fields [name]', row)
      .filter(el => el.defaultValue || el.value.trim())
      .map(el => [el.name, el.value.trim() || null]));
  }

  async function showReviews(row) {
    const reviews = await api(`/api/admin/products/${row.dataset.id}/reviews`);
    if (!reviews) return;
    $('[data-reviews]', row).innerHTML = reviews.map(r => `
      <article class="review-entry">
        <strong>${esc(r.display_name)} · ${r.rating}/5 · ${r.approved ? 'Published' : 'Pending'}</strong>
        <p>${esc(r.body)}</p>
        <button class="btn btn--slim" data-act="moderate" data-review="${r.id}" data-approve="${!r.approved}">${r.approved ? 'Hide' : 'Approve'}</button>
        <button class="btn btn--slim btn--danger" data-act="remove-review" data-review="${r.id}">Delete</button>
      </article>`).join('') || '<p>No reviews yet.</p>';
  }

  function colourHex(name) {
    const key = name.toLowerCase().replace(/[^a-z]/g, '').replace(/gray/g, 'grey');
    const aliases = { dbrown:'darkbrown', lbrown:'lightbrown', dblue:'darkblue', lblue:'lightblue',
      dgreen:'darkgreen', lgreen:'lightgreen', ogreen:'olive', olivegreen:'olive', agreen:'armygreen',
      tpurple:'taropurple', fgrey:'futuregrey', balck:'black' };
    const colours = { darkbrown:'#654321', lightbrown:'#b5651d', armygreen:'#4b5320',
      taropurple:'#b39bc8', futuregrey:'#969a9f' };
    const value = aliases[key] || key;
    if (colours[value]) return colours[value];
    if (!value || !CSS.supports('color', value) || ['transparent','currentcolor','inherit','initial','unset'].includes(value)) return null;
    const canvas = document.createElement('canvas').getContext('2d');
    canvas.fillStyle = value;
    return /^#[0-9a-f]{6}$/i.test(canvas.fillStyle) ? canvas.fillStyle : null;
  }
  document.addEventListener('input', e => {
    if (!e.target.matches('[data-vf="colour_name"], #newProductForm [name="colour"]')) return;
    const line = e.target.closest('.stockline, form');
    const picker = line?.querySelector('[data-vf="colour_hex"], [name="hex"]');
    const hex = colourHex(e.target.value);
    if (picker && hex) picker.value = hex;
  });

  $('#saveAllProducts').addEventListener('click', async () => {
    if ($('#productList .is-busy')) return toast('Wait for uploads to finish.', true);
    if ($('#newProductForm')) return toast('Create or cancel the new product first.', true);
    const rows = $$('#productList > .row');
    const jobs = [];
    for (const row of rows) {
      const get = key => $('[data-f="' + key + '"]', row).value;
      const price = Number(get('price'));
      if (!get('title').trim() || !get('handle').trim() || !Number.isFinite(price) || price < 0) {
        return toast('Check the title, handle and price for each product.', true);
      }
      const draft = $('[data-new-variant]', row);
      if (draft && $('[data-vf="colour_name"]', draft).value.trim()) {
        return toast('Add or clear the new variant before saving all.', true);
      }
      jobs.push(async () => api('/api/admin/products/' + row.dataset.id, {
        method:'PATCH', body:JSON.stringify({ ...readDetails(row), title:get('title'),
          handle:get('handle'), price_cents:Math.round(price * 100), status:get('status'),
          audience:get('audience'), is_new:get('is_new') === 'true' })
      }));
      for (const line of $$('.stockline[data-vid]', row)) {
        const val = key => $('[data-vf="' + key + '"]', line).value.trim();
        if (!val('colour_name') || !val('size')) return toast('Each variant needs a colour and size.', true);
        const field = $('input[placeholder="set qty"]', line);
        if (field.value !== '' && (!Number.isInteger(Number(field.value)) || Number(field.value) < 0)) {
          return toast('Stock quantities must be non-negative whole numbers.', true);
        }
        jobs.push(async () => api('/api/admin/variants/' + line.dataset.vid, {
          method:'PATCH', body:JSON.stringify({ colour_name:val('colour_name'), colour_hex:val('colour_hex'), size:val('size') })
        }));
        if (field.value !== '') jobs.push(async () => {
          const delta = Number(field.value) - Number($('.stockline__qty', line).textContent);
          if (!delta) { field.value = ''; return true; }
          const saved = await api('/api/admin/variants/' + line.dataset.vid + '/stock', {
            method:'POST', body:JSON.stringify({ delta, reason:'recount' })
          });
          if (saved) { $('.stockline__qty', line).textContent = saved.inventory_qty; field.value = ''; }
          return saved;
        });
      }
    }
    const button = $('#saveAllProducts');
    const controls = $$('[data-view="products"] input, [data-view="products"] textarea, [data-view="products"] select, [data-view="products"] button');
    const states = controls.map(el => el.disabled);
    controls.forEach(el => el.disabled = true);
    let completed = 0;
    try {
      for (const job of jobs) {
        button.textContent = 'Saving ' + (completed + 1) + ' / ' + jobs.length;
        if (!await job()) throw new Error('Save failed');
        completed++;
      }
      toast('All product details, variants and entered quantities saved.');
    } catch {
      toast('Stopped after ' + completed + ' saves. Your edits remain here. Check the error and retry.', true);
    } finally {
      controls.forEach((el, i) => el.disabled = states[i]);
      button.textContent = 'Save all';
    }
  });

  async function loadProducts() {
    const pendingEdits = snapshotProductEdits();
    const list = await api('/api/admin/products');
    if (!list) return;

    const box = $('#productList');
    box.innerHTML = list.map((p) => {
      const variants = (p.product_variants ?? []).filter((v) => v.is_active)
        .sort((a, b) => a.position - b.position);
      const total = variants.reduce((n, v) => n + v.inventory_qty, 0);

      return `
        <article class="row" data-id="${p.id}">
          <div class="row__head">
            <span class="row__title">${esc(p.title)}</span>
            <span class="chip ${p.status === 'active' ? 'chip--ok' : 'chip--bad'}" data-status-chip>${esc(p.status)}</span>
            <span class="row__meta">${p.compare_at_cents > p.price_cents
              ? `${money(p.price_cents)} <s>${money(p.compare_at_cents)}</s>` : money(p.price_cents)}</span>
            <span class="row__spacer"></span>
            <span class="chip ${total === 0 ? 'chip--bad' : total < 10 ? 'chip--warn' : 'chip--ok'}">${total} in stock</span>
            <span class="row__actions">
              <button type="button" class="btn btn--slim" data-act="toggle-product-status"
                      data-next-status="${p.status === 'active' ? 'draft' : 'active'}">
                ${p.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
              <button type="button" class="btn btn--slim btn--danger" data-act="delete-product">Delete</button>
            </span>
          </div>
          <div class="row__body">
            <div class="grid2" style="margin:16px 0">
              <label>Title <input class="input" data-f="title" value="${esc(p.title)}"></label>
              <label>Handle <input class="input" data-f="handle" value="${esc(p.handle)}"></label>
              <label>Price (LKR) <input class="input" type="number" step="0.01" min="0"
                     data-f="price" value="${(p.price_cents / 100).toFixed(2)}"></label>
              <label>Original price (LKR) <input class="input" type="number" step="0.01" min="0"
                     data-f="compare_at_price" value="${p.compare_at_cents == null ? '' : (p.compare_at_cents / 100).toFixed(2)}"
                     placeholder="Optional; must be higher than the sale price"></label>
              <label>Status
                <select class="input" data-f="status">
                  ${['active', 'draft', 'archived'].map((s) =>
                    `<option value="${s}" ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select></label>
              <label>Audience
                <select class="input" data-f="audience">
                  ${['unisex', 'mens', 'womens'].map((s) =>
                    `<option value="${s}" ${p.audience === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select></label>
              <label>Mark as new
                <select class="input" data-f="is_new">
                  <option value="false" ${!p.is_new ? 'selected' : ''}>No</option>
                  <option value="true" ${p.is_new ? 'selected' : ''}>Yes</option>
                </select></label>
            </div>

            ${detailFields(p)}
            <button class="btn btn--primary btn--slim" data-act="save">Save details</button>

            <h3>Customer reviews</h3>
            <button class="btn btn--slim" data-act="reviews">Manage reviews</button>
            <div data-reviews></div>

            <h3>Photos</h3>
            <p class="hint">
              Use the arrows or drag to reorder. The first photo is the card
              front and the second is shown on hover. Mark size-chart images
              below to keep them out of product cards.
            </p>
            <label class="block">Photos for colour
              <select class="input" data-image-colour style="max-width:260px">
                <option value="">All colours / general photos</option>
                ${[...new Set(variants.map((v) => v.colour_name))].map((name) =>
                  `<option value="${esc(name)}">${esc(name)}</option>`).join('')}
              </select>
            </label>
            <div class="thumbs" data-images>${thumbs(p.product_images ?? [], [...new Set(variants.map((v) => v.colour_name))])}</div>
            ${dropzone({
              dz: 'product-images',
              folder: 'products',
              accept: 'image',
              multiple: true,
              label: 'Drop photos here, or click to choose',
              hint: 'PNG, JPEG, WebP, AVIF or GIF · up to 50 MB each'
            })}

            <h3>Stock by variant</h3>
            ${variants.map((v) => `
              <div class="stockline" data-vid="${v.id}">
                <span class="stockline__name">
                  <input class="input input--slim" data-vf="colour_name" aria-label="Colour name" value="${esc(v.colour_name)}" style="width:140px">
                  <input type="color" data-vf="colour_hex" aria-label="Colour swatch" value="${/^#[0-9a-f]{6}$/i.test(v.colour_hex ?? '') ? v.colour_hex : (colourHex(v.colour_name) || '#cccccc')}" style="width:38px;height:34px;padding:2px">
                  <input class="input input--slim" data-vf="size" aria-label="Size" value="${esc(v.size)}" style="width:70px">
                </span>
                <span class="stockline__qty">${v.inventory_qty}</span>
                <button class="btn btn--slim" data-delta="-1">−1</button>
                <button class="btn btn--slim" data-delta="1">+1</button>
                <button class="btn btn--slim" data-delta="10">+10</button>
                <input class="input input--slim" type="number" placeholder="set qty" style="width:110px">
                <button class="btn btn--slim" data-act="set">Set</button>
                <button class="btn btn--slim btn--primary" data-act="save-variant">Save variant</button>
                <button class="btn btn--slim" data-act="variant-up" aria-label="Move variant up">↑</button>
                <button class="btn btn--slim" data-act="variant-down" aria-label="Move variant down">↓</button>
                <button class="btn btn--slim btn--danger" data-act="deactivate-variant">Remove</button>
              </div>`).join('') || '<p class="hint">No variants yet.</p>'}
            <div class="stockline" data-new-variant>
              <strong>New variant</strong>
              <input class="input input--slim" data-vf="colour_name" placeholder="Colour" style="width:130px">
              <input type="color" data-vf="colour_hex" aria-label="Colour swatch" value="#6b7758" style="width:38px;height:34px;padding:2px">
              <input class="input input--slim" data-vf="size" placeholder="Size" style="width:70px">
              <input class="input input--slim" data-vf="inventory_qty" type="number" min="0" value="0" placeholder="Qty" style="width:80px">
              <button class="btn btn--slim btn--primary" data-act="add-variant">Add variant</button>
            </div>
          </div>
        </article>`;
    }).join('') || '<p class="hint">No products yet.</p>';
    restoreProductEdits(pendingEdits);
  }

  /* one delegated listener for the whole product list */
  $('#productList').addEventListener('click', async (e) => {
    const action = e.target.closest('[data-act]');
    const row = e.target.closest('.row');
    if (!row) return;
    const id = row.dataset.id;

    if (action?.dataset.act === 'reviews') return showReviews(row);
    if (action?.dataset.act === 'moderate' || action?.dataset.act === 'remove-review') {
      const remove = action.dataset.act === 'remove-review';
      if (remove && !confirm('Delete this review permanently?')) return;
      const saved = await api('/api/admin/reviews/' + action.dataset.review, remove
        ? { method: 'DELETE' }
        : { method: 'PATCH', body: JSON.stringify({ approved: action.dataset.approve === 'true' }) });
      if (saved) await showReviews(row);
      return;
    }

    if (action?.dataset.act === 'toggle-product-status') {
      e.stopPropagation();
      const nextStatus = action.dataset.nextStatus;
      action.disabled = true;
      const saved = await api(`/api/admin/products/${id}`, {
        method: 'PATCH', body: JSON.stringify({ status: nextStatus })
      });
      action.disabled = false;
      if (saved) {
        const chip = $('[data-status-chip]', row);
        chip.textContent = saved.status;
        chip.classList.toggle('chip--ok', saved.status === 'active');
        chip.classList.toggle('chip--bad', saved.status !== 'active');
        action.dataset.nextStatus = saved.status === 'active' ? 'draft' : 'active';
        action.textContent = saved.status === 'active' ? 'Deactivate' : 'Activate';
        const editorStatus = $('[data-f="status"]', row);
        if (editorStatus) editorStatus.value = saved.status;
        toast(saved.status === 'active' ? 'Product activated' : 'Product deactivated');
      }
      return;
    }

    if (action?.dataset.act === 'delete-product') {
      e.stopPropagation();
      const title = $('.row__title', row)?.textContent?.trim() || 'this product';
      if (!confirm(`Permanently delete “${title}”? It will also be removed from open carts. Completed order history will be kept. This cannot be undone.`)) return;
      action.disabled = true;
      const deleted = await api(`/api/admin/products/${id}`, { method: 'DELETE' });
      if (deleted) {
        row.remove();
        toast('Product deleted');
      } else action.disabled = false;
      return;
    }

    const head = e.target.closest('.row__head');
    if (head) { head.parentElement.classList.toggle('is-open'); return; }

    if (e.target.dataset.act === 'del-image') {
      if (!confirm('Remove this photo? The file is deleted from storage too.')) return;
      const fig = e.target.closest('.thumb');
      const done = await api(`/api/admin/images/${fig.dataset.img}`, { method: 'DELETE' });
      if (done) { toast('Photo removed'); refreshImages(row); }
      return;
    }

    if (['image-up', 'image-down'].includes(e.target.dataset.act)) {
      const fig = e.target.closest('.thumb');
      const thumbsBox = fig?.parentElement;
      const figures = [...(thumbsBox?.querySelectorAll('.thumb') ?? [])];
      const index = figures.indexOf(fig);
      const nextIndex = index + (e.target.dataset.act === 'image-up' ? -1 : 1);
      if (index < 0 || nextIndex < 0 || nextIndex >= figures.length) return;
      const reordered = [...figures];
      [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
      const updated = await api(`/api/admin/products/${id}/images/reorder`, {
        method: 'POST', body: JSON.stringify({ order: reordered.map((item) => item.dataset.img) })
      });
      if (updated) { thumbsBox.innerHTML = thumbs(updated, $$('[data-image-colour] option', row).map((o) => o.value).filter(Boolean)); toast('Photo order updated'); }
      return;
    }

    if (e.target.dataset.act === 'save') {
      const get = (f) => $(`[data-f="${f}"]`, row).value;
      if ($('.detail-fields .is-busy', row)) return toast('Wait for the size chart upload.', true);
      const price = Math.round(parseFloat(get('price')) * 100);
      const originalInput = get('compare_at_price').trim();
      const original = originalInput === '' ? null : Math.round(Number(originalInput) * 100);

      if (!Number.isFinite(price) || price < 0) return toast('Price must be a positive number', true);
      if (original !== null && (!Number.isFinite(original) || original <= price)) {
        return toast('Original price must be higher than the sale price', true);
      }

      const saved = await api(`/api/admin/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...readDetails(row),
          title: get('title'),
          handle: get('handle'),
          price_cents: price,
          compare_at_cents: original,
          status: get('status'),
          audience: get('audience'),
          is_new: get('is_new') === 'true'
        })
      });
      if (saved) {
        $('.row__title', row).textContent = saved.title;
        const status = $('[data-status-chip]', row);
        status.textContent = saved.status;
        status.classList.toggle('chip--ok', saved.status === 'active');
        status.classList.toggle('chip--bad', saved.status !== 'active');
        const statusAction = $('[data-act="toggle-product-status"]', row);
        statusAction.dataset.nextStatus = saved.status === 'active' ? 'draft' : 'active';
        statusAction.textContent = saved.status === 'active' ? 'Deactivate' : 'Activate';
        $('.row__meta', row).innerHTML = saved.compare_at_cents > saved.price_cents
          ? `${money(saved.price_cents)} <s>${money(saved.compare_at_cents)}</s>`
          : money(saved.price_cents);
        toast('Product saved');
      }
      return;
    }

    const variantLine = e.target.closest('.stockline[data-vid]');
    if (['variant-up', 'variant-down'].includes(e.target.dataset.act) && variantLine) {
      const lines = [...row.querySelectorAll('.stockline[data-vid]')];
      const index = lines.indexOf(variantLine);
      const nextIndex = index + (e.target.dataset.act === 'variant-up' ? -1 : 1);
      if (nextIndex < 0 || nextIndex >= lines.length) return;
      if (e.target.dataset.act === 'variant-up') {
        variantLine.parentElement.insertBefore(variantLine, lines[index - 1]);
      } else {
        variantLine.parentElement.insertBefore(lines[index + 1], variantLine);
      }
      const reordered = [...row.querySelectorAll('.stockline[data-vid]')];
      const variants = await Promise.all(reordered.map((line, position) =>
        api(`/api/admin/variants/${line.dataset.vid}`, {
          method: 'PATCH', body: JSON.stringify({ position })
        })
      ));
      if (variants.every(Boolean)) toast('Variant order updated');
      else loadProducts();
      return;
    }
    if (e.target.dataset.act === 'save-variant' && variantLine) {
      const get = (key) => $('[data-vf="' + key + '"]', variantLine).value.trim();
      const saved = await api(`/api/admin/variants/${variantLine.dataset.vid}`, {
        method: 'PATCH',
        body: JSON.stringify({ colour_name: get('colour_name'), colour_hex: get('colour_hex'), size: get('size') })
      });
      if (saved) {
        syncImageColourOptions(row);
        toast('Variant saved');
      }
      return;
    }
    if (e.target.dataset.act === 'deactivate-variant' && variantLine) {
      if (!confirm('Remove this variant and clear its remaining stock? Order history will be kept.')) return;
      const done = await api(`/api/admin/variants/${variantLine.dataset.vid}`, { method: 'DELETE' });
      if (done) { toast('Variant removed and stock cleared'); loadProducts(); }
      return;
    }
    const newVariant = e.target.closest('[data-new-variant]');
    if (e.target.dataset.act === 'add-variant' && newVariant) {
      const value = (key) => $('[data-vf="' + key + '"]', newVariant).value.trim();
      const qty = Number(value('inventory_qty'));
      if (!value('colour_name') || !value('size') || !Number.isInteger(qty) || qty < 0) {
        return toast('Enter a colour, size, and whole number stock quantity', true);
      }
      const added = await api('/api/admin/variants', {
        method: 'POST',
        body: JSON.stringify({ product_id: id, colour_name: value('colour_name'), colour_hex: value('colour_hex'), size: value('size'), inventory_qty: qty, is_active: true })
      });
      if (added) { toast('Variant added'); loadProducts(); }
      return;
    }

    const line = e.target.closest('.stockline');
    if (!line) return;
    const vid = line.dataset.vid;

    if (e.target.dataset.delta) {
      const res = await api(`/api/admin/variants/${vid}/stock`, {
        method: 'POST',
        body: JSON.stringify({ delta: Number(e.target.dataset.delta), reason: 'manual' })
      });
      if (res) { line.querySelector('.stockline__qty').textContent = res.inventory_qty; toast('Stock updated'); }
      return;
    }

    if (e.target.dataset.act === 'set') {
      const field = line.querySelector('input[placeholder="set qty"]');
      const target = parseInt(field.value, 10);
      if (!Number.isInteger(target) || target < 0) return toast('Enter a whole number', true);

      const current = Number(line.querySelector('.stockline__qty').textContent);
      if (target === current) return;

      const res = await api(`/api/admin/variants/${vid}/stock`, {
        method: 'POST',
        body: JSON.stringify({ delta: target - current, reason: 'recount' })
      });
      if (res) { line.querySelector('.stockline__qty').textContent = res.inventory_qty; field.value = ''; toast('Stock set'); }
    }
  });

  $('#productList').addEventListener('change', async (e) => {
    const group = e.target.closest('[data-image-group]');
    const type = e.target.closest('[data-image-type]');
    if (!group && !type) return;
    const id = group?.dataset.imageGroup ?? type?.dataset.imageType;
    const body = group ? { colour_name: group.value || null } : { image_type: type.value };
    const saved = await api(`/api/admin/images/${id}`, {
      method: 'PATCH', body: JSON.stringify(body)
    });
    if (saved) toast(group ? 'Photo colour updated' : 'Photo type updated');
  });

  /* ---- drag a photo onto another to reorder ----
     Separate from the file dropzones above: this drag carries an image id,
     not files, so the zone listeners ignore it. */

  let draggingImage = null;

  $('#productList').addEventListener('dragstart', (e) => {
    const fig = e.target.closest?.('.thumb');
    if (!fig) return;
    draggingImage = fig.dataset.img;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggingImage);
    fig.classList.add('is-dragging');
  });

  $('#productList').addEventListener('dragend', () => {
    draggingImage = null;
    $$('.thumb.is-dragging').forEach((t) => t.classList.remove('is-dragging'));
  });

  $('#productList').addEventListener('dragover', (e) => {
    if (!draggingImage || !e.target.closest?.('.thumb')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  });

  $('#productList').addEventListener('drop', async (e) => {
    if (!draggingImage) return;
    const over = e.target.closest?.('.thumb');
    if (!over) return;

    e.preventDefault();
    const box = over.parentElement;
    const dragged = box.querySelector(`[data-img="${draggingImage}"]`);
    draggingImage = null;
    if (!dragged || dragged === over) return;

    const before = [...box.querySelectorAll('.thumb')];
    box.insertBefore(dragged,
      before.indexOf(dragged) < before.indexOf(over) ? over.nextSibling : over);

    const order = [...box.querySelectorAll('.thumb')].map((t) => t.dataset.img);
    const updated = await api(
      `/api/admin/products/${box.closest('.row').dataset.id}/images/reorder`,
      { method: 'POST', body: JSON.stringify({ order }) }
    );

    if (updated) {
      const row = box.closest('.row');
      const colours = $$('[data-image-colour] option', row).map((o) => o.value).filter(Boolean);
      box.innerHTML = thumbs(updated, colours);
      toast('Photo order updated');
    }
    else await refreshImages(box.closest('.row'));   /* put the DOM back */
  });

  $('#newProduct').addEventListener('click', () => {
    const host = $('#newProductFormHost');
    if (host.innerHTML) { host.innerHTML = ''; return; }
    host.innerHTML = `
      <form class="row is-open" id="newProductForm" style="margin-bottom:16px">
        <div class="row__body">
          <h3>Create a product</h3>
          <div class="grid2" style="margin:16px 0">
            <label>Product name <input class="input" name="title" required></label>
            <label>Price (LKR) <input class="input" name="price" type="number" min="0" step="0.01" value="4500" required></label>
            <label>Original price (LKR) <input class="input" name="compare_at_price" type="number" min="0" step="0.01" placeholder="Optional; enter a higher price"></label>
            <label>First colour <input class="input" name="colour" value="Black" required></label>
            <label>Colour swatch <input type="color" name="hex" value="#222222"></label>
            <label>Sizes (comma separated) <input class="input" name="sizes" value="S, M, L, XL, 2XL, 3XL" required></label>
            <label>Starting stock per size <input class="input" name="qty" type="number" min="0" step="1" value="0" required></label>
          </div>
          ${detailFields()}
          <button class="btn btn--primary" type="submit">Create product and variants</button>
          <button class="btn" type="button" data-act="cancel-new-product">Cancel</button>
        </div>
      </form>`;
    host.querySelector('[name="title"]').focus();
  });

  $('#newProductFormHost').addEventListener('click', (e) => {
    if (e.target.dataset.act === 'cancel-new-product') $('#newProductFormHost').innerHTML = '';
  });
  $('#newProductFormHost').addEventListener('submit', async (e) => {
    if (e.target.id !== 'newProductForm') return;
    e.preventDefault();
    const form = e.target;
    if ($('.detail-fields .is-busy', form)) return toast('Wait for the size chart upload.', true);
    const title = form.elements.title.value.trim();
    const price = Number(form.elements.price.value);
    const originalInput = form.elements.compare_at_price.value.trim();
    const original = originalInput === '' ? null : Number(originalInput);
    const qty = Number(form.elements.qty.value);
    const sizes = [...new Set(form.elements.sizes.value.split(',').map((s) => s.trim()).filter(Boolean))];
    if (original !== null && (!Number.isFinite(original) || original <= price)) {
      return toast('Original price must be higher than the sale price', true);
    }
    if (!title || !form.elements.colour.value.trim() || !Number.isFinite(price) || price < 0 ||
        !Number.isInteger(qty) || qty < 0 || !sizes.length) {
      return toast('Check the product, price, sizes, and stock values', true);
    }
    const created = await api('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({
        ...readDetails(form),
        title,
        handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        price_cents: Math.round(price * 100),
        compare_at_cents: original === null ? null : Math.round(original * 100),
        status: 'draft'
      })
    });
    if (!created) return;
    for (const size of sizes) {
      const variant = await api('/api/admin/variants', {
        method: 'POST',
        body: JSON.stringify({ product_id: created.id, colour_name: form.elements.colour.value.trim(), colour_hex: form.elements.hex.value, size, inventory_qty: qty, is_active: true })
      });
      if (!variant) return;
    }
    $('#newProductFormHost').innerHTML = '';
    toast('Product and variants created as draft');
    loadProducts();
  });

  /* ---------- hero slides ---------- */

  async function loadSlides() {
    const list = await api('/api/admin/slides');
    if (!list) return;

    $('#slideList').innerHTML = list.map((s, i) => `
      <article class="row is-open" data-id="${s.id}">
        <div class="row__head">
          <span class="chip">${esc(s.kind)}</span>
          <span class="row__title">${esc(s.title || s.media_url)}</span>
          <span class="row__spacer"></span>
          <span class="chip ${s.is_active ? 'chip--ok' : 'chip--bad'}">${s.is_active ? 'live' : 'hidden'}</span>
        </div>
        <div class="row__body">
          <div class="grid2" style="margin:16px 0">
            <label>Type
              <select class="input" data-f="kind">
                <option value="image" ${s.kind === 'image' ? 'selected' : ''}>Image</option>
                <option value="video" ${s.kind === 'video' ? 'selected' : ''}>Video</option>
              </select></label>
            <label>Focal point <input class="input" data-f="focal_point" value="${esc(s.focal_point ?? 'center center')}"></label>
            <label>Eyebrow <input class="input" data-f="eyebrow" value="${esc(s.eyebrow ?? '')}"></label>
            <label>Title <input class="input" data-f="title" value="${esc(s.title ?? '')}"></label>
            <label>Subtitle <input class="input" data-f="subtitle" value="${esc(s.subtitle ?? '')}"></label>
            <label>Button 1 label <input class="input" data-f="cta_label" value="${esc(s.cta_label ?? '')}"></label>
            <label>Button 1 link <input class="input" data-f="cta_href" value="${esc(s.cta_href ?? '')}"></label>
            <label>Button 2 label <input class="input" data-f="cta2_label" value="${esc(s.cta2_label ?? '')}"></label>
            <label>Button 2 link <input class="input" data-f="cta2_href" value="${esc(s.cta2_href ?? '')}"></label>
            <label>Visible
              <select class="input" data-f="is_active">
                <option value="true" ${s.is_active ? 'selected' : ''}>Live</option>
                <option value="false" ${!s.is_active ? 'selected' : ''}>Hidden</option>
              </select></label>
          </div>

          <div class="media2">
            <div class="media2__col">
              <h3>Slide media</h3>
              <div class="media2__preview" data-preview="media"></div>
              ${dropzone({
                dz: 'slide-media',
                folder: 'hero',
                accept: 'any',
                label: 'Drop an image or video here',
                hint: 'PNG, JPEG, WebP, AVIF, GIF, MP4, WebM or MOV · up to 50 MB'
              })}
              <label class="media2__url">Or a path / URL
                <input class="input input--slim" data-f="media_url" value="${esc(s.media_url)}"></label>
            </div>

            <div class="media2__col">
              <h3>Video poster</h3>
              <div class="media2__preview" data-preview="poster"></div>
              ${dropzone({
                dz: 'slide-poster',
                folder: 'posters',
                accept: 'image',
                label: 'Drop a poster image here',
                hint: 'Shown while the video loads · ignored for image slides'
              })}
              <label class="media2__url">Or a path / URL
                <input class="input input--slim" data-f="poster_url" value="${esc(s.poster_url ?? '')}"></label>
            </div>
          </div>

          <button class="btn btn--primary btn--slim" data-act="save">Save slide</button>
          <button class="btn btn--slim" data-act="up" ${i === 0 ? 'disabled' : ''}>Move up</button>
          <button class="btn btn--slim" data-act="down" ${i === list.length - 1 ? 'disabled' : ''}>Move down</button>
          <button class="btn btn--slim btn--danger" data-act="delete">Delete</button>
        </div>
      </article>`).join('') || '<p class="hint">No slides yet — the storefront will use its built-in defaults.</p>';

    $('#slideList').dataset.order = list.map((s) => s.id).join(',');
    $$('#slideList .row').forEach(slidePreview);
  }

  /* Mirrors whatever the two URL fields currently hold, so an upload or a
     hand-typed path can be checked before saving. */
  function slidePreview(row) {
    const media = $('[data-f="media_url"]', row).value.trim();
    const poster = $('[data-f="poster_url"]', row).value.trim();
    const isVideo = $('[data-f="kind"]', row).value === 'video';

    $('[data-preview="media"]', row).innerHTML = media
      ? (isVideo
        ? `<video src="${esc(media)}" muted playsinline preload="metadata"></video>`
        : `<img src="${esc(media)}" alt="">`)
      : '<span class="hint">Nothing yet</span>';

    $('[data-preview="poster"]', row).innerHTML = poster
      ? `<img src="${esc(poster)}" alt="">`
      : '<span class="hint">Optional</span>';
  }

  /* keep the previews honest while the fields are being edited */
  $('#slideList').addEventListener('input', (e) => {
    if (e.target.matches('[data-f="media_url"], [data-f="poster_url"]')) {
      slidePreview(e.target.closest('.row'));
    }
  });

  $('#slideList').addEventListener('change', (e) => {
    if (e.target.matches('[data-f="kind"]')) slidePreview(e.target.closest('.row'));
  });

  onDrop('slide-media', (zone, url, file) => {
    const row = zone.closest('.row');
    $('[data-f="media_url"]', row).value = url;
    /* the file already tells us which it is — no reason to make them pick */
    $('[data-f="kind"]', row).value = file.type.startsWith('video/') ? 'video' : 'image';
    slidePreview(row);
    toast('Uploaded — press Save slide to publish it');
  });

  onDrop('slide-poster', (zone, url) => {
    const row = zone.closest('.row');
    $('[data-f="poster_url"]', row).value = url;
    slidePreview(row);
    toast('Poster uploaded — press Save slide to publish it');
  });

  /* Dropping onto the section header creates the slide outright. */
  onDrop('new-slide', async (_zone, url, file) => {
    const created = await api('/api/admin/slides', {
      method: 'POST',
      body: JSON.stringify({
        kind: file.type.startsWith('video/') ? 'video' : 'image',
        media_url: url,
        title: 'New slide',
        is_active: false,
        sort_order: 99
      })
    });
    if (created) { toast('Slide added (hidden — edit it, then set it live)'); loadSlides(); }
  });

  $('#slideList').addEventListener('click', async (e) => {
    const row = e.target.closest('.row');
    if (!row) return;
    const id = row.dataset.id;
    const act = e.target.dataset.act;

    if (act === 'save') {
      const get = (f) => $(`[data-f="${f}"]`, row).value.trim();
      const saved = await api(`/api/admin/slides/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          kind: get('kind'),
          media_url: get('media_url'),
          poster_url: get('poster_url') || null,
          focal_point: get('focal_point') || 'center center',
          eyebrow: get('eyebrow') || null,
          title: get('title') || null,
          subtitle: get('subtitle') || null,
          cta_label: get('cta_label') || null,
          cta_href: get('cta_href') || null,
          cta2_label: get('cta2_label') || null,
          cta2_href: get('cta2_href') || null,
          is_active: get('is_active') === 'true'
        })
      });
      if (saved) { toast('Slide saved'); loadSlides(); }
      return;
    }

    if (act === 'delete') {
      if (!confirm('Delete this slide?')) return;
      const done = await api(`/api/admin/slides/${id}`, { method: 'DELETE' });
      if (done) { toast('Slide deleted'); loadSlides(); }
      return;
    }

    if (act === 'up' || act === 'down') {
      const order = $('#slideList').dataset.order.split(',');
      const i = order.indexOf(id);
      const j = act === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) return;

      [order[i], order[j]] = [order[j], order[i]];

      const done = await api('/api/admin/slides/reorder', {
        method: 'POST',
        body: JSON.stringify({ order })
      });
      if (done) { toast('Order updated'); loadSlides(); }
    }
  });

  /* The button and the dropzone do the same job — picking a file. Kind and
     media URL both come from the upload, so there is nothing left to prompt for. */
  $('#newSlide').addEventListener('click', () => {
    $('#newSlideZone input[type="file"]').click();
  });

  /* ---------- orders ---------- */

  async function loadOrders() {
    const status = $('#orderFilter').value;
    const list = await api('/api/admin/orders' + (status ? `?status=${status}` : ''));
    if (!list) return;

    const STATUSES = ['pending', 'paid', 'fulfilled', 'cancelled', 'refunded'];

    const PAY_CHIP = { paid: 'chip--ok', failed: 'chip--bad', cancelled: 'chip--bad', chargeback: 'chip--bad' };

    $('#orderTable').innerHTML = list.length
      ? `<thead><tr><th>#</th><th>Placed</th><th>Email</th><th>Items</th><th>Total</th>
                <th>Payment</th><th>Status</th><th></th></tr></thead>
         <tbody>${list.map((o) => `
           <tr data-id="${o.id}">
             <td>${o.order_number}</td>
             <td>${new Date(o.placed_at).toLocaleDateString()}</td>
             <td>${esc(o.email)}</td>
             <td>${(o.order_items ?? []).length}</td>
             <td>${money(o.total_cents)}</td>
             <td><span class="chip ${PAY_CHIP[o.payment_status] ?? ''}">${esc(o.payment_status ?? 'unpaid')}</span></td>
             <td>
               <select class="input input--slim" data-act="status">
                 ${STATUSES.map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
               </select>
             </td>
             <td><button class="btn btn--slim" data-act="open">Open</button></td>
           </tr>
           <tr class="orderdetail" data-detail="${o.id}" hidden><td colspan="8"></td></tr>`).join('')}</tbody>`
      : '<tbody><tr><td class="empty">No orders yet.</td></tr></tbody>';
  }

  /* ---------- order detail ---------- */

  function orderDetailHTML(o) {
    const addr = o.shipping_address ?? {};
    const when = (iso) => new Date(iso).toLocaleString('en-GB',
      { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

    return `
      <div class="orderdetail__grid">
        <div>
          <h3>Items</h3>
          ${(o.order_items ?? []).map((i) => `
            <div class="stockline">
              <span class="stockline__name">${esc(i.title_snapshot)}
                <small>${esc(i.variant_snapshot ?? '')}</small></span>
              <span>× ${i.qty}</span>
              <span class="stockline__qty">${money(i.line_total_cents)}</span>
            </div>`).join('') || '<p class="hint">No line items.</p>'}

          <div class="cart__row"><span>Subtotal</span><strong>${money(o.subtotal_cents)}</strong></div>
          <div class="cart__row"><span>Delivery</span><strong>${money(o.shipping_cents)}</strong></div>
          <div class="cart__row"><span>Total</span><strong>${money(o.total_cents)}</strong></div>

          <h3>Deliver to</h3>
          <p class="hint">
            ${esc(addr.full_name ?? '—')}<br>
            ${esc(addr.line1 ?? '')}${addr.line2 ? `<br>${esc(addr.line2)}` : ''}<br>
            ${esc(addr.city ?? '')}${addr.district ? `, ${esc(addr.district)}` : ''}
            ${addr.postal_code ? ` ${esc(addr.postal_code)}` : ''}<br>
            ${esc(addr.phone ?? '')}<br>
            ${esc(o.email)}
            ${addr.note ? `<br><em>Note: ${esc(addr.note)}</em>` : ''}
          </p>
        </div>

        <div>
          <h3>Shipment</h3>
          <div class="grid2">
            <label>Courier <input class="input" data-f="courier" value="${esc(o.courier ?? '')}"></label>
            <label>Tracking number <input class="input" data-f="tracking_number" value="${esc(o.tracking_number ?? '')}"></label>
            <label class="block">Tracking URL <input class="input" data-f="tracking_url" value="${esc(o.tracking_url ?? '')}"></label>
          </div>
          <button class="btn btn--primary btn--slim" data-act="save-shipment">Save shipment</button>
          <button class="btn btn--slim btn--danger" data-act="cancel-order">Cancel &amp; restock</button>

          <h3>Timeline</h3>
          ${(o.events ?? []).length
            ? `<ol class="events">${o.events.map((e) => `
                <li><strong>${esc(e.status)}</strong>
                    <em>${esc(when(e.created_at))}</em>
                    ${e.note ? `<span>${esc(e.note)}</span>` : ''}</li>`).join('')}</ol>`
            : '<p class="hint">Nothing recorded yet.</p>'}

          <h3>Payment</h3>
          <p class="hint">
            ${esc(o.payment_provider ?? 'none')} · ${esc(o.payment_status ?? 'unpaid')}
            ${o.payment_ref ? `<br>Reference: ${esc(o.payment_ref)}` : ''}
            ${o.paid_at ? `<br>Paid ${esc(when(o.paid_at))}` : ''}
          </p>
        </div>
      </div>`;
  }

  async function toggleOrderDetail(id) {
    const row = $(`[data-detail="${id}"]`);
    if (!row) return;

    if (!row.hidden) { row.hidden = true; return; }

    const cell = row.querySelector('td');
    cell.innerHTML = '<p class="hint">Loading…</p>';
    row.hidden = false;

    const order = await api(`/api/admin/orders/${id}`);
    cell.innerHTML = order ? orderDetailHTML(order) : '<p class="hint">Could not load that order.</p>';
  }

  $('#orderFilter').addEventListener('change', loadOrders);

  $('#orderTable').addEventListener('change', async (e) => {
    if (e.target.dataset.act !== 'status') return;
    const id = e.target.closest('tr').dataset.id;

    const done = await api(`/api/admin/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: e.target.value })
    });
    if (done) {
      toast(e.target.value === 'cancelled' ? 'Order cancelled and stock returned' : 'Order updated');
      loadOrders();
    }
  });

  $('#orderTable').addEventListener('click', async (e) => {
    const act = e.target.dataset.act;

    if (act === 'open') {
      toggleOrderDetail(e.target.closest('tr').dataset.id);
      return;
    }

    const detail = e.target.closest('.orderdetail');
    if (!detail) return;
    const id = detail.dataset.detail;

    if (act === 'save-shipment') {
      const get = (f) => $(`[data-f="${f}"]`, detail).value.trim();
      const saved = await api(`/api/admin/orders/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          courier: get('courier') || null,
          tracking_number: get('tracking_number') || null,
          tracking_url: get('tracking_url') || null
        })
      });
      if (saved) { toast('Shipment saved'); toggleOrderDetail(id); toggleOrderDetail(id); }
      return;
    }

    if (act === 'cancel-order') {
      if (!confirm('Cancel this order and return its stock? This cannot be undone.')) return;
      const done = await api(`/api/admin/orders/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' })
      });
      if (done) { toast('Order cancelled and stock returned'); loadOrders(); }
    }
  });

  /* ---------- payments ---------- */

  async function loadPayments() {
    const s = await api('/api/admin/payments');
    if (!s) return;

    const secret = (label, name, state) => `
      <label>${label}
        <input class="input" type="password" data-f="${name}" autocomplete="new-password"
               placeholder="${state.configured ? `Saved ${esc(state.hint)} — leave blank to keep` : 'Not set'}">
      </label>`;

    $('#paymentPanel').innerHTML = `
      <form class="card" id="payhereForm">
        <div class="view__head">
          <h3>PayHere</h3>
          <span class="chip ${s.payhere_ready ? 'chip--ok' : 'chip--warn'}">
            ${s.payhere_ready ? 'configured · checkout offline' : 'not configured'}
          </span>
        </div>
        <p class="hint">
          From your PayHere dashboard → Domains &amp; Credentials. The merchant
          secret signs every payment, so it stays on the server.
        </p>

        <div class="grid2">
          <label>Merchant ID
            <input class="input" data-f="payhere_merchant_id" value="${esc(s.payhere_merchant_id)}"></label>
          ${secret('Merchant secret', 'payhere_merchant_secret', s.payhere_merchant_secret)}
          <label>App ID (optional)
            <input class="input" data-f="payhere_app_id" value="${esc(s.payhere_app_id)}"></label>
          ${secret('App secret (optional)', 'payhere_app_secret', s.payhere_app_secret)}
          <label>Mode
            <select class="input" data-f="payhere_sandbox">
              <option value="true" ${s.payhere_sandbox ? 'selected' : ''}>Sandbox (test payments)</option>
              <option value="false" ${!s.payhere_sandbox ? 'selected' : ''}>Live (real money)</option>
            </select></label>
          <label>Offer at checkout
            <select class="input" data-f="payhere_enabled">
              <option value="true" ${s.payhere_enabled ? 'selected' : ''}>Yes</option>
              <option value="false" ${!s.payhere_enabled ? 'selected' : ''}>No</option>
            </select></label>
        </div>

        <button class="btn btn--primary" type="submit">Save PayHere</button>
      </form>

      <form class="card" id="paypalForm">
        <div class="view__head">
          <h3>PayPal</h3>
          <span class="chip chip--warn">unavailable</span>
        </div>
        <p class="hint">
          PayPal does not settle in Sri Lankan Rupees, so it cannot charge a
          cart priced in LKR. Storing the keys here is safe and they will be
          used once a currency is decided — most likely charging USD at a rate
          you set. It stays off the checkout page until then.
        </p>

        <div class="grid2">
          <label>Client ID
            <input class="input" data-f="paypal_client_id" value="${esc(s.paypal_client_id)}"></label>
          ${secret('Secret', 'paypal_secret', s.paypal_secret)}
          <label>Mode
            <select class="input" data-f="paypal_sandbox">
              <option value="true" ${s.paypal_sandbox ? 'selected' : ''}>Sandbox</option>
              <option value="false" ${!s.paypal_sandbox ? 'selected' : ''}>Live</option>
            </select></label>
        </div>

        <button class="btn btn--primary" type="submit">Save PayPal</button>
      </form>

      <form class="card" id="whatsappOrdersForm">
        <h3>WhatsApp orders</h3>
        <p class="hint">Card payments are offline at checkout. Customers will open WhatsApp with their order and delivery details prefilled.</p>
        <label>WhatsApp order number
          <input class="input" data-f="whatsapp_number" value="${esc(s.whatsapp_number)}" placeholder="+94 77 123 4567">
        </label>
        <button class="btn btn--primary" type="submit">Save WhatsApp number</button>
      </form>`;
  }

  $('#paymentPanel').addEventListener('submit', async (e) => {
    e.preventDefault();

    const form = e.target.closest('form');
    const body = {};

    $$('[data-f]', form).forEach((el) => {
      const value = el.value.trim();
      /* a blank password field means "keep what is stored" — sending an
         empty string would look like an instruction to erase it */
      if (el.type === 'password' && !value) return;
      body[el.dataset.f] = value === 'true' ? true : value === 'false' ? false : value;
    });

    const saved = await api('/api/admin/payments', {
      method: 'PATCH',
      body: JSON.stringify(body)
    });

    if (saved) {
      toast(form.id === 'whatsappOrdersForm' ? 'WhatsApp order number saved'
        : saved.payhere_ready ? 'Saved — card checkout remains offline' : 'Saved');
      loadPayments();
    }
  });

  /* ---------- content pages ---------- */

  async function loadPages() {
    const list = await api('/api/admin/pages');
    if (!list) return;

    $('#pageList').innerHTML = list.map((p) => `
      <article class="row" data-id="${p.id}">
        <div class="row__head">
          <span class="row__title">${esc(p.title)}</span>
          <span class="row__meta">/pages/${esc(p.slug)}</span>
          <span class="row__spacer"></span>
          <span class="chip ${p.is_published ? 'chip--ok' : 'chip--bad'}">
            ${p.is_published ? 'live' : 'hidden'}</span>
        </div>
        <div class="row__body">
          <div class="grid2" style="margin:16px 0">
            <label>Title <input class="input" data-f="title" value="${esc(p.title)}"></label>
            <label>Slug <input class="input" data-f="slug" value="${esc(p.slug)}"></label>
            <label>Visible
              <select class="input" data-f="is_published">
                <option value="true" ${p.is_published ? 'selected' : ''}>Live</option>
                <option value="false" ${!p.is_published ? 'selected' : ''}>Hidden</option>
              </select></label>
          </div>

          <div class="editor">
            <div class="editor__bar">
              ${[['bold', 'B'], ['italic', 'I'], ['h2', 'H2'], ['h3', 'H3'],
                 ['ul', 'List'], ['ol', '1. List'], ['link', 'Link'], ['clear', 'Clear']]
                .map(([cmd, label]) =>
                  `<button type="button" data-cmd="${cmd}">${label}</button>`).join('')}
            </div>
            <div class="editor__area" contenteditable="true" data-f="body_html">${p.body_html}</div>
          </div>
          <p class="hint">
            Only basic formatting is kept — headings, lists, bold, italic and
            links. Anything else is stripped when you save.
          </p>

          <button class="btn btn--primary btn--slim" data-act="save-page">Save page</button>
          <a class="btn btn--slim" href="/pages/${esc(p.slug)}" target="_blank" rel="noopener">View</a>
          <button class="btn btn--slim btn--danger" data-act="delete-page">Delete</button>
        </div>
      </article>`).join('') || '<p class="hint">No pages yet.</p>';
  }

  $('#pageList').addEventListener('click', async (e) => {
    const head = e.target.closest('.row__head');
    if (head) { head.parentElement.classList.toggle('is-open'); return; }

    const row = e.target.closest('.row');
    if (!row) return;
    const id = row.dataset.id;

    const cmd = e.target.dataset.cmd;
    if (cmd) {
      /* execCommand is deprecated but it is the only thing that edits a
         contenteditable selection without shipping an editor library, and the
         output is sanitised server-side anyway */
      const area = $('.editor__area', row);
      area.focus();
      const run = (c, v) => document.execCommand(c, false, v);
      if (cmd === 'bold') run('bold');
      if (cmd === 'italic') run('italic');
      if (cmd === 'h2') run('formatBlock', '<h2>');
      if (cmd === 'h3') run('formatBlock', '<h3>');
      if (cmd === 'ul') run('insertUnorderedList');
      if (cmd === 'ol') run('insertOrderedList');
      if (cmd === 'clear') run('formatBlock', '<p>');
      if (cmd === 'link') {
        const url = prompt('Link to (a full URL, or a path like /shop)');
        if (url) run('createLink', url);
      }
      return;
    }

    if (e.target.dataset.act === 'save-page') {
      const get = (f) => $(`[data-f="${f}"]`, row).value.trim();
      const saved = await api(`/api/admin/pages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: get('title'),
          slug: get('slug'),
          is_published: get('is_published') === 'true',
          body_html: $('.editor__area', row).innerHTML
        })
      });
      if (saved) { toast('Page saved'); loadPages(); }
      return;
    }

    if (e.target.dataset.act === 'delete-page') {
      if (!confirm('Delete this page? Any link to it will 404.')) return;
      const done = await api(`/api/admin/pages/${id}`, { method: 'DELETE' });
      if (done) { toast('Page deleted'); loadPages(); }
    }
  });

  $('#newPage').addEventListener('click', async () => {
    const title = prompt('Page title?');
    if (!title) return;

    const created = await api('/api/admin/pages', {
      method: 'POST',
      body: JSON.stringify({
        title,
        slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        body_html: '<p>Write something here.</p>',
        is_published: false
      })
    });
    if (created) { toast('Page created (hidden until you publish it)'); loadPages(); }
  });

  /* ---------- contact & social ---------- */

  async function loadContact() {
    const res = await fetch(API + '/api/settings').catch(() => null);
    const s = res && res.ok ? await res.json() : null;
    if (!s) return toast('Could not load settings', true);

    const form = $('#settingsForm');
    ['brand_name', 'tagline', 'contact_email', 'support_email', 'contact_phone',
     'whatsapp_number', 'hotline', 'google_maps_url', 'address_line1',
     'address_line2', 'city', 'footer_note'].forEach((k) => {
      if (form[k]) form[k].value = s[k] ?? '';
    });

    form.free_shipping_threshold.value = ((s.free_shipping_threshold_cents ?? 0) / 100).toFixed(2);
    form.flat_shipping.value = ((s.flat_shipping_cents ?? 0) / 100).toFixed(2);
    form.announcements.value = (s.announcements ?? []).join('\n');
    form.split_colours_into_products.value = String(Boolean(s.split_colours_into_products));

    const destinations = s.destination_cards?.length ? s.destination_cards : [
      {eyebrow:'THE CITY',title:'Galle Face',description:'Sea breeze, sunset, city lights.',image_url:'/assets/destinations/galle-face.jpg',href:'/shop'},
      {eyebrow:'THE EAST COAST',title:'Arugam Bay',description:'Slow mornings. Salt in the air.',image_url:'/assets/destinations/arugam-bay.jpg',href:'/shop'},
      {eyebrow:'THE SOUTH',title:'Galle',description:'Old streets, a new perspective.',image_url:'/assets/destinations/galle.jpg',href:'/shop'}
    ];
    $('#destinationSettings').innerHTML = destinations.map((d, i) => `<div class="card destination-admin" data-destination="${i}">
      <h4>Destination ${i + 1}</h4><div class="grid2">
        <label>Eyebrow<input class="input" data-dest="eyebrow" value="${esc(d.eyebrow || '')}"></label>
        <label>Title<input class="input" data-dest="title" value="${esc(d.title || '')}"></label>
        <label>Story<input class="input" data-dest="description" value="${esc(d.description || '')}"></label>
        <label>Link<input class="input" data-dest="href" value="${esc(d.href || '/shop')}"></label>
        <label>Image URL<input class="input" data-dest="image_url" value="${esc(d.image_url || '')}"></label>
      </div><div class="media2__preview" data-dest-preview>${d.image_url ? `<img src="${esc(d.image_url)}" alt="">` : ''}</div>
      ${dropzone({dz:`destination-${i}`,folder:'destinations',label:'Upload destination photo',hint:'Landscape image · JPG, PNG, WebP or AVIF'})}</div>`).join('');
    destinations.forEach((_, i) => onDrop(`destination-${i}`, (_zone, url) => {
      const row = $(`[data-destination="${i}"]`);
      $('[data-dest="image_url"]', row).value = url;
      $('[data-dest-preview]', row).innerHTML = `<img src="${esc(url)}" alt="">`;
    }));

    const menuImages = Array.isArray(s.mega_menu_images) ? s.mega_menu_images : [];
    const menuPromos = [
      { title: 'Shop the latest styles', fallback: 'Latest styles collection photo' },
      { title: 'Accessories', fallback: 'Accessories collection photo' }
    ];
    $('#megaMenuImageSettings').innerHTML = menuPromos.map((promo, i) => {
      const url = typeof menuImages[i] === 'string' ? menuImages[i] : '';
      return `<div class="card mega-menu-image-admin" data-menu-promo="${i}">
        <h4>${promo.title}</h4>
        <label>Photo URL<input class="input" type="url" data-menu-image value="${esc(url)}" placeholder="https://..."></label>
        <div class="media2__preview" data-menu-image-preview>${url
          ? `<img src="${esc(url)}" alt="${esc(promo.title)} preview">`
          : `<p class="hint">Using the current ${promo.fallback.toLowerCase()}.</p>`}</div>
        ${dropzone({dz:`mega-menu-${i}`,folder:'menus',label:'Upload menu photo',hint:'Landscape image · JPG, PNG, WebP, AVIF or GIF'})}
        <button class="btn btn--slim" type="button" data-menu-image-reset>Use collection photo</button>
      </div>`;
    }).join('');
    menuPromos.forEach((_, i) => onDrop(`mega-menu-${i}`, (_zone, url) => {
      const row = $(`[data-menu-promo="${i}"]`);
      $('[data-menu-image]', row).value = url;
      $('[data-menu-image-preview]', row).innerHTML = `<img src="${esc(url)}" alt="Menu photo preview">`;
    }));

    const links = await api('/api/admin/socials');
    if (!links) return;

    $('#socialList').innerHTML = links.map((l) => `
      <div class="stockline" data-id="${l.id}">
        <input class="input input--slim" data-f="platform" value="${esc(l.platform)}" style="width:130px">
        <input class="input input--slim" data-f="url" value="${esc(l.url)}" style="flex:1;min-width:220px">
        <select class="input input--slim" data-f="is_active">
          <option value="true" ${l.is_active ? 'selected' : ''}>Live</option>
          <option value="false" ${!l.is_active ? 'selected' : ''}>Hidden</option>
        </select>
        <button class="btn btn--slim btn--primary" data-act="save">Save</button>
        <button class="btn btn--slim btn--danger" data-act="delete">Delete</button>
      </div>`).join('') || '<p class="hint">No links yet.</p>';
  }

  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;

    const toCents = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
    };

    const saved = await api('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        brand_name: f.brand_name.value.trim(),
        tagline: f.tagline.value.trim(),
        contact_email: f.contact_email.value.trim() || null,
        support_email: f.support_email.value.trim() || null,
        contact_phone: f.contact_phone.value.trim() || null,
        whatsapp_number: f.whatsapp_number.value.trim() || null,
        hotline: f.hotline.value.trim() || null,
        google_maps_url: f.google_maps_url.value.trim() || null,
        address_line1: f.address_line1.value.trim() || null,
        address_line2: f.address_line2.value.trim() || null,
        city: f.city.value.trim() || null,
        footer_note: f.footer_note.value.trim() || null,
        free_shipping_threshold_cents: toCents(f.free_shipping_threshold.value),
        flat_shipping_cents: toCents(f.flat_shipping.value),
        announcements: f.announcements.value.split('\n').map((s) => s.trim()).filter(Boolean),
        split_colours_into_products: f.split_colours_into_products.value === 'true',
        mega_menu_images: $$('.mega-menu-image-admin').map((row) => $('[data-menu-image]', row).value.trim()),
        destination_cards: $$('.destination-admin').map((row) => Object.fromEntries(
          $$('[data-dest]', row).map((input) => [input.dataset.dest, input.value.trim()])
        ))
      })
    });
    if (saved) toast('Settings saved');
  });

  $('#megaMenuImageSettings').addEventListener('input', (e) => {
    if (!e.target.matches('[data-menu-image]')) return;
    const row = e.target.closest('.mega-menu-image-admin');
    const preview = $('[data-menu-image-preview]', row);
    const url = e.target.value.trim();
    preview.innerHTML = /^https:\/\//i.test(url)
      ? `<img src="${esc(url)}" alt="Menu photo preview">`
      : '<p class="hint">Using the current featured collection photo.</p>';
  });

  $('#megaMenuImageSettings').addEventListener('click', (e) => {
    if (!e.target.closest('[data-menu-image-reset]')) return;
    const row = e.target.closest('.mega-menu-image-admin');
    $('[data-menu-image]', row).value = '';
    $('[data-menu-image-preview]', row).innerHTML = '<p class="hint">Using the current featured collection photo.</p>';
  });

  $('#socialList').addEventListener('click', async (e) => {
    const row = e.target.closest('.stockline');
    if (!row) return;
    const id = row.dataset.id;

    if (e.target.dataset.act === 'save') {
      const get = (f) => $(`[data-f="${f}"]`, row).value.trim();
      const saved = await api(`/api/admin/socials/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          platform: get('platform'),
          url: get('url'),
          is_active: get('is_active') === 'true'
        })
      });
      if (saved) toast('Link saved');
      return;
    }

    if (e.target.dataset.act === 'delete') {
      if (!confirm('Delete this link?')) return;
      const done = await api(`/api/admin/socials/${id}`, { method: 'DELETE' });
      if (done) { toast('Link deleted'); loadContact(); }
    }
  });

  $('#newSocial').addEventListener('click', async () => {
    const platform = prompt('Platform name? (e.g. Instagram)');
    if (!platform) return;
    const url = prompt('Full URL, including https://');
    if (!url) return;

    const created = await api('/api/admin/socials', {
      method: 'POST',
      body: JSON.stringify({ platform, url, icon_name: platform.toLowerCase() })
    });
    if (created) { toast('Link added'); loadContact(); }
  });

  /* ---------- subscribers ---------- */

  let subscribers = [];

  async function loadSubscribers() {
    const list = await api('/api/admin/subscribers');
    if (!list) return;
    subscribers = list;

    $('#subTable').innerHTML = list.length
      ? `<thead><tr><th>Email</th><th>Source</th><th>Subscribed</th></tr></thead>
         <tbody>${list.map((s) => `
           <tr>
             <td>${esc(s.email)}</td>
             <td>${esc(s.source ?? '—')}</td>
             <td>${new Date(s.subscribed_at).toLocaleDateString()}</td>
           </tr>`).join('')}</tbody>`
      : '<tbody><tr><td class="empty">No subscribers yet.</td></tr></tbody>';
  }

  $('#exportSubs').addEventListener('click', () => {
    if (!subscribers.length) return toast('Nothing to export', true);

    /* quote every field so commas in the data can't shift columns */
    const csv = ['email,source,subscribed_at']
      .concat(subscribers.map((s) =>
        [s.email, s.source ?? '', s.subscribed_at]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')))
      .join('\n');

    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  /* ---------- boot ---------- */

  (async function boot() {
    if (SUPABASE_URL.includes('YOUR-PROJECT-REF')) {
      showGate('Set your Supabase URL and anon key in admin.js first.');
      return;
    }

    const { data: { session } } = await sb.auth.getSession();
    if (!session) return showGate();

    const status = await adminStatus();
    if (status.isAdmin) showPanel(status.email);
    else if (status.unreachable) showGate(status.detail);
    else showGate('That account is not an admin.');
  })();

})();
