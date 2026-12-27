import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = (v) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const xml = (v) => String(v ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const safeJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

function origin(req) {
  const base = process.env.SITE_URL || 'https://www.chiccmb.com';
  return new URL(base).origin;
}

function meta({ title, description, canonical, image, type = 'website', robots = 'index,follow', schema }) {
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="robots" content="${esc(robots)}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:type" content="${esc(type)}">`,
    '<meta property="og:site_name" content="Chic Colombo">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`
  ];
  if (image) tags.push(`<meta property="og:image" content="${esc(image)}"><meta name="twitter:image" content="${esc(image)}">`);
  if (schema) tags.push(`<script type="application/ld+json">${safeJson(schema)}</script>`);
  return tags.join('\n');
}

function replaceSeoHead(html, seo) {
  return html.replace(/<head>([\s\S]*?)<\/head>/i, (_m, source) => {
    const head = source
      .replace(/<title>[\s\S]*?<\/title>/i, '')
      .replace(/<meta\s+name=["'](?:description|robots)["'][^>]*>/gi, '')
      .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '')
      .replace(/<meta\s+(?:property|name)=["'](?:og:|twitter:)[^>]*>/gi, '');
    return `<head>${head}\n${meta(seo)}\n</head>`;
  });
}

async function sendTemplate(res, filename, seo, transform) {
  let html = replaceSeoHead(await readFile(join(ROOT, filename), 'utf8'), seo);
  if (transform) html = transform(html);
  res.type('html').send(html);
}

function card(row) {
  const href = `/products/${encodeURIComponent(row.handle)}`;
  const image = row.primary_image
    ? `<img class="ph ph--main" src="${esc(row.primary_image)}" alt="${esc(row.title)}" loading="lazy">` : '';
  const price = (Number(row.price_cents || 0) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `<article class="card"><a class="card__media" href="${href}" aria-label="${esc(row.title)}">${image}</a><div class="card__info"><a class="card__name" href="${href}">${esc(row.title)}</a><p class="card__variant">${esc(row.default_colour || '')}</p><p class="card__price">LKR ${price}</p></div></article>`;
}

async function listingHtml(req, res, { heading, path, rows, description, robots = 'index,follow', collection }) {
  const base = origin(req);
  const canonical = `${base}${path}`;
  const titleHeading = /t-?shirts?/i.test(heading) && !/in\s+sri\s+lanka/i.test(heading)
    ? `${heading} in Sri Lanka` : heading;
  const title = `${titleHeading} | Chic Colombo`;
  const schema = [
    {
      '@context': 'https://schema.org', '@type': 'CollectionPage',
      '@id': `${canonical}#webpage`, url: canonical, name: heading, description,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: (rows ?? []).map((p, i) => ({
          '@type': 'ListItem', position: i + 1,
          url: `${base}/products/${encodeURIComponent(p.handle)}`, name: p.title
        }))
      }
    },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${base}/` },
        { '@type': 'ListItem', position: 2, name: 'Shop', item: `${base}/shop` },
        { '@type': 'ListItem', position: 3, name: heading, item: canonical }
      ]
    }
  ];
  const seo = { title, description, canonical, robots, schema };
  const intro = collection?.description
    ? `<p class="page__sub">${esc(collection.description)}</p>`
    : `<p class="page__sub">${esc(description)}</p>`;
  const initial = rows?.length
    ? `<div class="grid">${rows.map(card).join('')}</div>`
    : '<p class="listing__msg">No items in this collection right now.</p>';
  let html = replaceSeoHead(await readFile(join(ROOT, 'collection.html'), 'utf8'), seo);
  html = html.replace('<span id="crumbHere">Shop</span>', `<span id="crumbHere">${esc(heading)}</span>`)
    .replace('<h1 class="page__title" id="listTitle">Shop</h1>', `<h1 class="page__title" id="listTitle">${esc(heading)}</h1>`)
    .replace('<p class="page__sub" id="listCount" role="status"></p>', `${intro}<p class="page__sub" id="listCount" role="status">${rows?.length ?? 0} ${(rows?.length ?? 0) === 1 ? 'piece' : 'pieces'}</p>`)
    .replace(/<div class="listing" id="listing" aria-busy="true">[\s\S]*?<\/div>/, `<div class="listing" id="listing" aria-busy="false">${initial}</div>`);
  res.type('html').send(html);
}

const send404 = (res) => res.status(404).sendFile(join(ROOT, '404.html'));
const handleRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function registerSeoRoutes(app, admin) {
  app.get(['/api/seo/robots.txt', '/robots.txt'], (req, res) => {
    if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
      return res.type('text/plain').send('User-agent: *\nDisallow: /\n');
    }
    return res.type('text/plain').send(`User-agent: *\nDisallow: /api/\nDisallow: /admin\nSitemap: ${origin(req)}/sitemap.xml\n`);
  });

  app.get(['/api/seo/sitemap.xml', '/sitemap.xml'], handleRoute(async (req, res) => {
    const [products, collections, pages] = await Promise.all([
      admin.from('products').select('id,handle,updated_at').eq('status', 'active').order('position'),
      admin.from('collections').select('id,handle,updated_at').eq('is_active', true).order('position'),
      admin.from('content_pages').select('slug,updated_at').eq('is_published', true).order('sort_order')
    ]);
    if (products.error || collections.error || pages.error) return res.status(500).send('Could not build sitemap');
    const [memberships, activeProducts, images] = await Promise.all([
      admin.from('collection_products').select('collection_id,product_id'),
      admin.from('product_cards').select('id'),
      admin.from('product_images').select('product_id,url,image_type,alt').order('position')
    ]);
    if (memberships.error || activeProducts.error || images.error) return res.status(500).send('Could not build sitemap');
    const activeIds = new Set((activeProducts.data ?? []).map((row) => row.id));
    const nonempty = new Set((memberships.data ?? [])
      .filter((row) => activeIds.has(row.product_id)).map((row) => row.collection_id));
    const base = origin(req);
    const byProduct = new Map();
    for (const image of images.data ?? []) {
      const label = `${image.alt ?? ''} ${image.url ?? ''}`;
      if (image.image_type === 'size_chart' || /size[\s_-]*(chart|guide)|measurements?/i.test(label)) continue;
      const list = byProduct.get(image.product_id) ?? [];
      if (image.url) list.push(image.url);
      byProduct.set(image.product_id, list);
    }
    const urls = [
      `<url><loc>${xml(base)}/</loc></url>`,
      `<url><loc>${xml(base)}/shop</loc></url>`,
      `<url><loc>${xml(base)}/photo-credits.html</loc></url>`
    ];
    const add = (path, date, productImages = []) => {
      const lastmod = date ? `<lastmod>${xml(new Date(date).toISOString().slice(0, 10))}</lastmod>` : '';
      const imageTags = productImages.slice(0, 20).map((src) => {
        try { return `<image:image><image:loc>${xml(new URL(src, base).href)}</image:loc></image:image>`; }
        catch { return ''; }
      }).join('');
      urls.push(`<url><loc>${xml(base)}${xml(path)}</loc>${lastmod}${imageTags}</url>`);
    };
    for (const row of products.data ?? []) add(`/products/${encodeURIComponent(row.handle)}`, row.updated_at, byProduct.get(row.id));
    for (const row of collections.data ?? []) if (nonempty.has(row.id)) add(`/collections/${encodeURIComponent(row.handle)}`, row.updated_at);
    for (const row of pages.data ?? []) add(`/pages/${encodeURIComponent(row.slug)}`, row.updated_at);
    res.set('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>`);
  }));

  app.get(['/api/seo/products/:handle', '/products/:handle'], handleRoute(async (req, res) => {
    const { data: p, error } = await admin.from('products').select('*, product_variants(*), product_images(*)')
      .eq('handle', req.params.handle).eq('status', 'active').maybeSingle();
    if (error) return res.status(500).send('Could not load product');
    if (!p) return send404(res);
    const base = origin(req);
    const path = `/products/${encodeURIComponent(p.handle)}`;
    const canonical = `${base}${path}`;
    const images = (p.product_images ?? [])
      .filter((image) => image.image_type !== 'size_chart' && !/size[\s_-]*(chart|guide)|measurements?/i.test(`${image.alt ?? ''} ${image.url ?? ''}`))
      .sort((a, b) => a.position - b.position);
    const variants = (p.product_variants ?? []).filter((v) => v.is_active);
    const prices = variants.map((v) => v.price_cents ?? p.price_cents).filter(Number.isFinite);
    const low = prices.length ? Math.min(...prices) : p.price_cents;
    const high = prices.length ? Math.max(...prices) : p.price_cents;
    const priceText = (low / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const description = `${p.title} from Chic Colombo, priced from LKR ${priceText}. ${plain(p.description) || 'Island-made apparel from Sri Lanka.'} Shop online with islandwide delivery.`.slice(0, 160);
    const productImages = images.map((image) => new URL(image.url, base).href);
    const schema = [
      {
        '@context': 'https://schema.org', '@type': 'Product', '@id': `${canonical}#product`,
        name: p.title, description: plain(p.description) || description, sku: p.handle,
        brand: { '@type': 'Brand', name: 'Chic Colombo' }, ...(productImages.length ? { image: productImages } : {}),
        offers: {
          '@type': 'AggregateOffer', url: canonical, priceCurrency: p.currency || 'LKR',
          lowPrice: (low / 100).toFixed(2), highPrice: (high / 100).toFixed(2),
          offerCount: Math.max(1, prices.length),
          availability: `https://schema.org/${variants.some((v) => Number(v.inventory_qty) > 0) ? 'InStock' : 'OutOfStock'}`
        }
      },
      {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${base}/` },
          { '@type': 'ListItem', position: 2, name: 'Shop', item: `${base}/shop` },
          { '@type': 'ListItem', position: 3, name: p.title, item: canonical }
        ]
      }
    ];
    const productMarkup = `<div class="pdp__media"><div class="pdp__figure">${images[0] ? `<img src="${esc(images[0].url)}" alt="${esc(images[0].alt || p.title)}" fetchpriority="high">` : ''}</div></div><div class="pdp__info"><h1 class="pdp__title">${esc(p.title)}</h1><p class="pdp__price">LKR ${priceText}</p>${p.description ? `<p class="pdp__desc">${esc(p.description)}</p>` : ''}<p>Made in Sri Lanka. Islandwide delivery available.</p><a class="btn btn--primary" href="/shop">Continue shopping</a></div>`;
    res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    await sendTemplate(res, 'product.html', {
      title: `${p.title} | Chic Colombo`, description, canonical,
      image: productImages[0], type: 'product', schema
    }, (html) => html.replace(/<span id="crumbHere">[\s\S]*?<\/span>/, `<span id="crumbHere">${esc(p.title)}</span>`)
      .replace(/<div id="product" aria-busy="true">[\s\S]*?<\/div>/,
        `<div id="product" class="pdp" aria-busy="false">${productMarkup}</div>`));
  }));

  app.get(['/api/seo/collections/:handle', '/collections/:handle'], handleRoute(async (req, res) => {
    const { data: collection, error } = await admin.from('collections').select('*')
      .eq('handle', req.params.handle).eq('is_active', true).maybeSingle();
    if (error) return res.status(500).send('Could not load collection');
    if (!collection) return send404(res);
    const { data: members, error: memberError } = await admin.from('collection_products')
      .select('product_id,position').eq('collection_id', collection.id).order('position').limit(100);
    if (memberError) return res.status(500).send('Could not load collection');
    let rows = [];
    if (members.length) {
      const result = await admin.from('product_cards').select('*').in('id', members.map((m) => m.product_id));
      if (result.error) return res.status(500).send('Could not load collection');
      const order = new Map(members.map((m, i) => [m.product_id, i]));
      rows = result.data.sort((a, b) => order.get(a.id) - order.get(b.id));
    }
    const shirtCategory = ['m-tshirts', 'w-tshirts', 'tshirts'].includes(collection.handle);
    const heading = collection.handle === 'm-tshirts' ? "Men's T-shirts"
      : collection.handle === 'w-tshirts' ? "Women's T-shirts"
        : collection.handle === 'tshirts' ? 'T-shirts in Sri Lanka' : collection.title;
    const shirtPrices = collection.handle === 'tshirts'
      ? rows.map((row) => Number(row.price_cents)).filter(Number.isFinite) : [];
    const priceRange = shirtPrices.length
      ? ` Current prices: LKR ${(Math.min(...shirtPrices) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}–${(Math.max(...shirtPrices) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
      : '';
    const description = collection.handle === 'tshirts'
      ? `Shop T-shirts in Sri Lanka at Chic Colombo.${priceRange} Check sizes and colours, with islandwide delivery.`
      : shirtCategory
        ? `Shop ${heading.toLowerCase()} from Chic Colombo. Browse island-made tees, compare current LKR prices, check sizes, and get islandwide delivery.`
      : plain(collection.description)
        || `Shop ${collection.title} at Chic Colombo. Explore island-made clothing from Sri Lanka, with LKR prices and islandwide delivery.`;
    res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    await listingHtml(req, res, {
      heading,
      path: `/collections/${encodeURIComponent(collection.handle)}`,
      rows, description, robots: rows.length ? 'index,follow' : 'noindex,follow',
      collection: collection.handle === 'tshirts' ? { ...collection, description } : collection
    });
  }));

  app.get(['/api/seo/shop', '/shop'], handleRoute(async (req, res) => {
    const audience = ['mens', 'womens'].includes(req.query.audience) ? req.query.audience : null;
    let query = admin.from('product_cards').select('*').order('position').limit(100);
    if (audience) query = query.in('audience', [audience, 'unisex']);
    const { data: rows, error } = await query;
    if (error) return res.status(500).send('Could not load shop');
    const heading = audience === 'mens' ? "Men's clothing" : audience === 'womens' ? "Women's clothing" : 'Shop island-made T-shirts & clothing';
    const description = audience
      ? `Shop ${audience === 'mens' ? "men's" : "women's"} clothing in Sri Lanka from Chic Colombo. Browse island-made tees and everyday apparel with prices in LKR.`
      : 'Shop T-shirts in Sri Lanka at Chic Colombo. Browse island-made tees and clothing, compare current LKR prices, and order online with islandwide delivery.';
    await listingHtml(req, res, {
      heading, path: audience ? `/shop?audience=${audience}` : '/shop', rows, description,
      robots: audience ? 'noindex,follow' : 'index,follow'
    });
  }));

  app.get(['/api/seo/search', '/search'], async (req, res) => {
    const query = String(req.query.q ?? '').trim().slice(0, 100);
    await listingHtml(req, res, {
      heading: query ? `Search: ${query}` : 'Search', path: '/search', rows: [],
      description: 'Search Chic Colombo clothing and accessories.', robots: 'noindex,follow'
    });
  });

  app.get(['/api/seo/pages/:slug', '/pages/:slug'], handleRoute(async (req, res) => {
    const { data: page, error } = await admin.from('content_pages').select('*')
      .eq('slug', req.params.slug).eq('is_published', true).maybeSingle();
    if (error) return res.status(500).send('Could not load page');
    if (!page) return send404(res);
    const base = origin(req);
    const path = `/pages/${encodeURIComponent(page.slug)}`;
    const canonical = `${base}${path}`;
    const description = plain(page.body_html).slice(0, 155) || `${page.title} | Chic Colombo, Sri Lanka.`;
    const schema = {
      '@context': 'https://schema.org', '@type': 'WebPage',
      '@id': `${canonical}#webpage`, url: canonical, name: page.title, description,
      isPartOf: { '@id': `${base}/#website` }
    };
    await sendTemplate(res, 'page.html', { title: `${page.title} | Chic Colombo`, description, canonical, schema }, (html) => html
      .replace(/<span id="crumbHere">[\s\S]*?<\/span>/, `<span id="crumbHere">${esc(page.title)}</span>`)
      .replace(/<h1 class="page__title" id="pageTitle">[\s\S]*?<\/h1>/, `<h1 class="page__title" id="pageTitle">${esc(page.title)}</h1>`)
      .replace(/<article class="page__body" id="pageBody" aria-busy="true">[\s\S]*?<\/article>/,
        `<article class="page__body" id="pageBody" aria-busy="false">${page.body_html}</article>`));
  }));
}
