# Chic Colombo SEO rollout

The storefront is configured to use `https://www.chiccmb.com` as its primary
domain. The production routes serve product and collection content in the
initial HTML, generate the sitemap from the live catalogue, and emit canonical,
Open Graph, and structured data metadata.

## Before publishing

1. Deploy the code to the Vercel **production** environment.
2. In Vercel, attach both `www.chiccmb.com` and `chiccmb.com` to this project.
   Keep `www.chiccmb.com` as the primary domain. The project redirects the bare
   domain to `www`; Vercel still needs the bare domain attached for that rule to
   receive its traffic.
3. Check that the production site and its product images load over HTTPS, and
   that product names, descriptions, prices, stock, size choices, and delivery
   details are accurate in the admin catalogue.
4. Open `https://www.chiccmb.com/robots.txt` and
   `https://www.chiccmb.com/sitemap.xml`. The sitemap should list only active
   products, collections containing active products, and published pages.

## Connect Google Search Console

1. Add a **Domain property** for `chiccmb.com` in Google Search Console.
2. Google will show a DNS TXT record. Add that value with the domain's DNS
   provider, wait for it to propagate, and click **Verify** in Search Console.
   Keep the TXT record in DNS.
3. Submit `sitemap.xml` in Search Console, or use the project command below
   after configuring OAuth. The command checks the Google account's access to
   the verified property before submission.
4. Use **URL Inspection** on the home page, one T-shirt collection, and several
   product pages. Check that the canonical is the matching `www.chiccmb.com`
   address, the page is crawlable, and Google can see the product name, price,
   image, and description. Request indexing for those key pages.
5. Review **Pages**, **Shopping**, and **Core Web Vitals** reports as data
   arrives. Fix reported errors, then use the revalidation controls in the
   report.

### Submit the sitemap from this project

The script uses Google's Search Console API. It does not create or verify a
property: Google requires site ownership to be verified first, and the OAuth
user must have access to that property.

1. Enable the **Google Search Console API** in a Google Cloud project and
   create OAuth client credentials for a desktop app.
2. Authorize the account that owns the Search Console property with the
   `https://www.googleapis.com/auth/webmasters` scope and retain its refresh
   token.
3. Put `GSC_OAUTH_CLIENT_ID`, `GSC_OAUTH_CLIENT_SECRET`, and
   `GSC_OAUTH_REFRESH_TOKEN` in `server/.env`. Set `GSC_PROPERTY` to
   `sc-domain:chiccmb.com` for the domain property, or to the exact URL-prefix
   property shown in Search Console. Keep these credentials private.
4. Deploy the site, then run `npm run seo:submit`. The command submits
   `https://www.chiccmb.com/sitemap.xml` and prints the result.

You can also submit `sitemap.xml` once in Search Console's Sitemaps screen.
Submission helps Google discover URLs; it does not guarantee indexing or rank.

## Keyword and product content plan

| Page | Main search intent | What to keep accurate |
| --- | --- | --- |
| Home | T-shirts in Sri Lanka; Chic Colombo / Chic CMB | Current LKR prices, islandwide delivery, and made-in-Sri-Lanka claims |
| `/collections/tshirts` | T-shirt prices in Sri Lanka; shop T-shirts in Sri Lanka | Live tee products, current prices, sizes and colours |
| `/collections/m-tshirts` | Men's T-shirts in Sri Lanka | Actual men's/unisex styles, available sizes, fabrics, and current prices |
| `/collections/w-tshirts` | Women's T-shirts in Sri Lanka | Actual women's/unisex styles, available sizes, fabrics, and current prices |
| Product pages | Product name + T-shirt type, material, fit, or design | Product-specific copy and live product price/stock |
| Plain T-shirts collection (future) | Plain T-shirt prices in Sri Lanka | Add only after plain products are actually available |

- The phrase **“plain T-shirts price Sri Lanka”** should only be targeted if
  Chic Colombo actually sells plain T-shirts. Add those real products first,
  with clear photos, fabric and fit details, size and colour options, the
  current LKR price, stock, and delivery information. Then add a plain
  T-shirts collection and link it from the shop navigation.
- Give every product a distinct title and useful description. Include real
  buyer details such as material, fit, weight, print, care, sizes, colours, and
  price. Do not copy the same keyword paragraph onto every product.
- Add descriptive alt text to each product photo in the admin catalogue, for
  example “Ceylon Ringer Tee in palm green, front view”. Describe what is
  actually in the image.
- Publish useful original pages such as a sizing guide, fabric and care guide,
  delivery/returns information, and an article answering common T-shirt buying
  questions. Link them from relevant products and collections.
- Ask real customers for honest reviews after purchase. Never add invented
  ratings or reviews to product structured data.

## Optional channels and measurement

- Create or claim **Google Merchant Center**, complete the business and
  shipping setup, and submit a product feed if you want to pursue free product
  listings. Structured data helps Google understand products; it does not
  automatically enroll the store in Merchant Center.
- Set up GA4 and connect it to Search Console. Track product views, add-to-cart,
  checkout starts, and completed purchases so you can tell which pages and
  searches lead to sales.
- Create a Google Business Profile only if the business meets Google's current
  eligibility rules for in-person customer contact. Use a real, accurate
  address or service area; do not publish an address just for rankings.
- Compress product photos and keep the hero image/video reasonable in size.
  Check mobile loading and Core Web Vitals after deployment.

## If the primary domain changes

Update the canonical domain in `index.html`, `server/seo.js`, and this guide.
Also change `SITE_URL` in Vercel and `server/.env` to the new HTTPS origin, then
deploy and submit the new sitemap in Search Console. Keep redirects from old
URLs to their closest live equivalents.

SEO work improves crawlability and relevance but cannot guarantee a specific
ranking. Search position also depends on competition, product demand, site
quality, and genuine external mentions and links.
