/* =========================================================
   Chic Colombo — checkout.

   Collects customer and delivery details, creates a pending order, then
   opens WhatsApp with the order message ready for the customer to send.

   Shipping shown here is a quote from the API. The API charges its own
   figure at checkout regardless — the number on this page can be
   edited by anyone with dev tools, so it is never the one that counts.
   ========================================================= */

(function () {
  'use strict';

  const { money, esc, $, toast, query } = window.Chic;

  const host = $('#checkout');
  let shippingCents = 0;
  let submitting = false;
  let checkoutState = null;
  let whatsappNumber = '';

  const FIELDS = [
    ['email',      'Email',            'email',  true,  'you@example.com', 'email'],
    ['full_name',  'Full name',        'text',   true,  'Nimal Perera',    'name'],
    ['phone',      'Phone',            'tel',    true,  '07X XXX XXXX',    'tel'],
    ['line1',      'Address',          'text',   true,  'House / street',  'address-line1'],
    ['line2',      'Apartment, floor (optional)', 'text', false, '',       'address-line2'],
    ['city',       'City',             'text',   true,  'Colombo',         'address-level2'],
    ['district',   'District',         'text',   false, 'Western',         'address-level1'],
    ['postal_code', 'Postal code',     'text',   false, '00100',           'postal-code']
  ];

  const field = ([name, label, type, required, placeholder, autocomplete]) => `
    <label class="field${name === 'line1' || name === 'line2' ? ' field--wide' : ''}">
      <span>${esc(label)}${required ? ' <b aria-hidden="true">*</b>' : ''}</span>
      <input class="input" name="${name}" type="${type}" autocomplete="${autocomplete}"
             placeholder="${esc(placeholder)}" ${required ? 'required' : ''}>
    </label>`;

  function summary(state) {
    return `
      <aside class="checkout__summary">
        <h2>Your order</h2>

        <div class="checkout__lines">
          ${state.items.map((i) => `
            <div class="checkout__line">
              <span>${esc(i.title)}<em>${esc(i.colour)} · ${esc(i.size)} × ${i.qty}</em></span>
              <strong>${money(i.line_total_cents)}</strong>
            </div>`).join('')}
        </div>

        <div class="cart__row"><span>Subtotal</span><strong>${money(state.subtotal_cents)}</strong></div>
        <div class="cart__row">
          <span>Delivery</span>
          <strong>${shippingCents === 0 ? 'Free' : money(shippingCents)}</strong>
        </div>
        <div class="cart__row cart__row--total">
          <span>Total</span>
          <strong>${money(state.subtotal_cents + shippingCents)}</strong>
        </div>

        <a class="cart__viewall" href="/cart">Edit cart</a>
      </aside>`;
  }

  function render(state) {
    checkoutState = state;
    host.setAttribute('aria-busy', 'false');

    if (!state.items.length) {
      host.innerHTML = `
        <div class="cartpage__empty">
          <p class="listing__msg">Your cart is empty, so there is nothing to check out.</p>
          <a class="btn btn--primary" href="/shop">START SHOPPING</a>
        </div>`;
      return;
    }

    host.innerHTML = `
      <form class="checkout__form" id="checkoutForm" novalidate>
        <h2>Delivery details</h2>
        <div class="fields">${FIELDS.map(field).join('')}</div>

        <label class="field field--wide">
          <span>Order notes (optional)</span>
          <textarea class="input" name="note" rows="3"
                    placeholder="Landmark, delivery instructions…"></textarea>
        </label>

        <h2>Payment</h2>
        <div class="checkout__offline">
          <strong>Card payment is currently offline.</strong>
          <span>${whatsappDigits(whatsappNumber).length >= 8
            ? 'Place your order through WhatsApp and we’ll confirm it with you.'
            : 'WhatsApp ordering is not configured. Please contact the store directly.'}</span>
        </div>

        <p class="checkout__msg" id="checkoutMsg" role="alert"></p>

        <button class="btn btn--primary btn--full" type="submit" id="placeOrder"
                ${whatsappDigits(whatsappNumber).length >= 8 ? '' : 'disabled'}>
          CONTINUE WITH WHATSAPP
        </button>

        <p class="checkout__fine">
          By placing this order you agree to our
          <a href="/pages/terms">Terms</a> and
          <a href="/pages/refund-policy">Returns policy</a>.
        </p>
      </form>

      ${summary(state)}`;

  }

  function whatsappDigits(value) {
    let digits = String(value ?? '').replace(/\D/g, '');
    if (digits.startsWith('0')) digits = `94${digits.slice(1)}`;
    return digits;
  }

  function whatsappOrderLink(order, customer) {
    const number = whatsappDigits(whatsappNumber);
    const address = customer.address;
    const lines = [
      `Hello Chic Colombo, I’d like to confirm order #${order.order_number}.`,
      '', 'ORDER ITEMS',
      ...(order.items?.length ? order.items : checkoutState.items).map((item) =>
        `• ${item.title} — ${item.variant ?? `${item.colour} / ${item.size}`} × ${item.qty}: ${money(item.line_total_cents)}`),
      '',
      `Subtotal: ${money(order.subtotal_cents)}`,
      `Delivery: ${order.shipping_cents === 0 ? 'Free' : money(order.shipping_cents)}`,
      `Total: ${money(order.total_cents)}`,
      '', 'CUSTOMER DETAILS',
      `Name: ${address.full_name}`,
      `Email: ${customer.email}`,
      `Phone: ${address.phone}`,
      `Delivery address: ${[address.line1, address.line2, address.city, address.district, address.postal_code, 'Sri Lanka'].filter(Boolean).join(', ')}`,
      ...(address.note ? [`Order notes: ${address.note}`] : [])
    ];
    return `https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  function showOrderReady(order, customer) {
    const href = whatsappOrderLink(order, customer);
    host.innerHTML = `
      <section class="checkout__ready">
        <span class="chip chip--warn">Awaiting WhatsApp confirmation</span>
        <h2>Order #${esc(order.order_number)} is ready</h2>
        <p>Card payment is currently offline. Continue to WhatsApp to review your order message, then press <strong>Send</strong> to send it to Chic Colombo.</p>
        <a class="btn btn--primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">CONTINUE ORDER IN WHATSAPP</a>
        <p class="hint">Your order has been saved and the items are reserved while we confirm it.</p>
        <a href="/" class="link-all">Back to the store</a>
      </section>`;
  }

  /* ---------- submit ---------- */

  async function submit(e) {
    e.preventDefault();
    if (submitting) return;

    const form = e.target;
    const msg = $('#checkoutMsg');
    const data = Object.fromEntries(new FormData(form).entries());

    const missing = FIELDS.filter(([name, , , required]) => required && !String(data[name] ?? '').trim());
    if (missing.length) {
      msg.textContent = `Please fill in: ${missing.map(([, label]) => label).join(', ')}.`;
      form.querySelector(`[name="${missing[0][0]}"]`)?.focus();
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
      msg.textContent = 'That email address does not look right.';
      form.querySelector('[name="email"]').focus();
      return;
    }

    if (whatsappDigits(whatsappNumber).length < 8) {
      msg.textContent = 'WhatsApp ordering is not set up yet. Please contact the store directly.';
      return;
    }

    submitting = true;
    msg.textContent = '';
    const btn = $('#placeOrder');
    btn.disabled = true;
    btn.textContent = 'PREPARING WHATSAPP ORDER…';

    const address = {
      full_name: data.full_name.trim(),
      phone: data.phone.trim(),
      line1: data.line1.trim(),
      line2: data.line2?.trim() || null,
      city: data.city.trim(),
      district: data.district?.trim() || null,
      postal_code: data.postal_code?.trim() || null,
      country: 'LK',
      note: data.note?.trim() || null
    };

    const res = await window.ChicAPI.checkout({
      email: data.email.trim(),
      address
    });

    if (!res.ok) {
      submitting = false;
      btn.disabled = false;
      btn.textContent = 'CONTINUE WITH WHATSAPP';
      msg.textContent = res.error ?? 'We could not place that order.';
      /* a stock failure means the cart is stale — show the real numbers */
      if (res.status === 409) window.ChicCart.refresh();
      return;
    }

    /* Keep WhatsApp as an explicit click so browsers do not block the handoff. */
    submitting = false;
    showOrderReady(res.data, { email: data.email.trim(), address });
  }

  host.addEventListener('submit', submit);

  /* ---------- boot ---------- */

  (async function init() {
    await window.Chic.ready;

    if (query('cancelled')) {
      toast('Payment was cancelled — your cart is still here');
    }

    const state = await window.ChicCart.refresh();

    /* ask the API what delivery costs rather than duplicating the rule */
    const quote = await fetch(
      window.CHIC_API_BASE + `/api/shipping-quote?subtotal_cents=${state.subtotal_cents}`
    ).then((r) => (r.ok ? r.json() : null)).catch(() => null);

    shippingCents = quote?.shipping_cents ?? 0;

    const settings = await window.ChicAPI.settings();
    whatsappNumber = settings?.whatsapp_number ?? '';
    render(state);
  })();
})();
