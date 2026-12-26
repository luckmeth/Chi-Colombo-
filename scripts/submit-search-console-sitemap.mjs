import '../server/env.js';

const property = process.env.GSC_PROPERTY || 'sc-domain:chiccmb.com';
const siteUrl = (process.env.SITE_URL || 'https://www.chiccmb.com').replace(/\/$/, '');
const sitemapUrl = `${siteUrl}/sitemap.xml`;
const clientId = process.env.GSC_OAUTH_CLIENT_ID;
const clientSecret = process.env.GSC_OAUTH_CLIENT_SECRET;
const refreshToken = process.env.GSC_OAUTH_REFRESH_TOKEN;

if (!clientId || !clientSecret || !refreshToken) {
  console.error('Set GSC_OAUTH_CLIENT_ID, GSC_OAUTH_CLIENT_SECRET, and GSC_OAUTH_REFRESH_TOKEN in server/.env or the process environment.');
  console.error('The Google account behind this OAuth grant must be an owner of the verified Search Console property.');
  process.exit(1);
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.text();
  let data;
  try { data = body ? JSON.parse(body) : null; } catch { data = body; }
  if (!response.ok) {
    const detail = data?.error?.message || data?.error_description || response.statusText;
    throw new Error(`${response.status} ${detail}`);
  }
  return data;
}

try {
  const token = await request('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });

  const auth = { authorization: `Bearer ${token.access_token}` };
  const sites = await request('https://www.googleapis.com/webmasters/v3/sites', { headers: auth });
  const propertyFound = (sites.siteEntry ?? []).some((entry) => entry.siteUrl === property);
  if (!propertyFound) {
    throw new Error(`Google account has no Search Console access to "${property}". Verify the property and grant this account owner access first.`);
  }

  await request(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(sitemapUrl)}`, {
    method: 'PUT', headers: auth
  });
  console.log(`Submitted ${sitemapUrl} to Search Console property ${property}.`);
  console.log('Google controls crawling and indexing timing; sitemap submission does not guarantee indexing.');
} catch (error) {
  console.error(`Search Console sitemap submission failed: ${error.message}`);
  process.exitCode = 1;
}
