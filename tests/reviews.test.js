import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';

// Exercise the actual HTTP routes without connecting to a store.
process.env.SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
const { default: app } = await import('../server/app.js');
const { admin } = await import('../server/db.js');

test('reviews require moderation and only approved reviews are queried for active products', async t => {
  const id = '2f4b0fe0-f509-4aa2-beac-8aad6455fab5';
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const url = base + '/api/products/' + id + '/reviews';
  const filters = {};
  let saved;
  t.mock.method(admin, 'from', table => ({
    select() { return this; },
    eq(key, value) { filters[table + '.' + key] = value; return this; },
    maybeSingle() { return { data: { id } }; },
    insert(row) { saved = row; return {}; },
    order() { return this; },
    limit() { return { data: [] }; }
  }));
  const post = rating => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating, display_name: 'Alex', body: 'Good fit', approved: true })
  });
  assert.equal((await post(6)).status, 400);
  assert.equal(saved, undefined);
  assert.equal((await post(5)).status, 201);
  assert.equal(saved.approved, false);
  assert.equal(saved.product_id, id);
  assert.equal(filters['products.status'], 'active');
  assert.deepEqual(await (await fetch(url)).json(), []);
  assert.equal(filters['product_reviews.approved'], true);
  assert.equal(filters['product_reviews.products.status'], 'active');
  assert.equal(filters['product_reviews.product_id'], id);
  assert.ok([401, 403].includes((await fetch(base + '/api/admin/products/' + id + '/reviews')).status));
});
