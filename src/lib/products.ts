const TRACKING_PARAM = /^(utm_\w+|spm|scm|scm_id|scm-url|pvid|algo_\w+|aff_\w+|gclid|fbclid|ref|ref_|srsltid|sk|gatewayadapt|_t|mc_cid|mc_eid)$/i;

/**
 * Identifies the product behind a link, so the same item counts once even when clients paste it
 * with different tracking codes. AliExpress links are matched on their item number.
 */
export function productKey(link: string): string {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return link;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const item = /(^|\.)aliexpress\.\w+$/.test(host) && /\/(?:item|i)\/(?:[^/]*\/)?(\d+)(?:\.html)?/.exec(u.pathname);
  if (item) return `aliexpress.com/item/${item[1]}.html`;
  const params = [...u.searchParams].filter(([k]) => !TRACKING_PARAM.test(k)).sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();
  return `${host}${u.pathname.replace(/\/+$/, "")}${query ? `?${query}` : ""}`;
}
