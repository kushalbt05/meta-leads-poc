const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';
const crypto = require('node:crypto');

async function fetchMetaLead(leadId) {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  if (!token) throw new Error('META_PAGE_ACCESS_TOKEN is not configured');

  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(leadId)}`);
  url.searchParams.set('fields', 'id,created_time,field_data,form_id,ad_id');
  url.searchParams.set('access_token', token);
  if (process.env.META_APP_SECRET) {
    url.searchParams.set('appsecret_proof', crypto.createHmac('sha256', process.env.META_APP_SECRET).update(token).digest('hex'));
  }

  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Graph API returned ${response.status}`);

  const fields = Object.fromEntries((data.field_data || []).map((item) => [item.name.toLowerCase(), item.values?.[0] || '']));
  return {
    name: fields.full_name || [fields.first_name, fields.last_name].filter(Boolean).join(' ') || fields.name || 'Unknown name',
    email: fields.email || '',
    phone: fields.phone_number || fields.phone || '',
    createdTime: data.created_time,
    formId: data.form_id,
    adId: data.ad_id,
  };
}

module.exports = { fetchMetaLead };
