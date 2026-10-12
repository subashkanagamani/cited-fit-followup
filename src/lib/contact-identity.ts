export function contactEmail(value?: string | null) {
  return value?.trim().toLowerCase() ?? '';
}

export function contactLinkedin(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return `${host}${url.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return trimmed.toLowerCase().split(/[?#]/)[0]?.replace(/\/+$/, '') ?? '';
  }
}

export function sameContact(a: { email?: string | null; linkedin_url?: string | null }, b: { email?: string | null; linkedin_url?: string | null }) {
  const email = contactEmail(a.email), profile = contactLinkedin(a.linkedin_url);
  return Boolean(email && email === contactEmail(b.email) || profile && profile === contactLinkedin(b.linkedin_url));
}