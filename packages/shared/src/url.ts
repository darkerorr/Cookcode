/**
 * Validation of user-supplied endpoint URLs.
 *
 * The native layer re-validates everything; this module gives immediate
 * feedback in the UI and keeps both rule sets documented in one place
 * (see docs/SECURITY.md).
 */

export type UrlValidation =
  | { ok: true; url: string; local: boolean }
  | { ok: false; reason: string };

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOOPBACK_HOSTS.has(host) || host.endsWith('.localhost') || /^127\.\d+\.\d+\.\d+$/.test(host);
}

export function isPrivateNetworkHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (/^10\.\d+\.\d+\.\d+$/.test(h)) return true;
  if (/^192\.168\.\d+\.\d+$/.test(h)) return true;
  const m = /^172\.(\d+)\.\d+\.\d+$/.exec(h);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (h.endsWith('.local') || h.endsWith('.lan') || h.endsWith('.internal')) return true;
  return false;
}

/**
 * Accepts `https://` anywhere, `http://` only for loopback / private-network
 * hosts (Ollama, LM Studio, self-hosted gateways). Rejects embedded
 * credentials, fragments and non-HTTP schemes. Returns a normalized URL
 * without trailing slash.
 */
export function validateBaseUrl(input: string): UrlValidation {
  const raw = input.trim();
  if (!raw) return { ok: false, reason: "L'URL est vide." };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "URL invalide. Exemple : https://api.exemple.com/v1" };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'Seuls les protocoles http et https sont acceptés.' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "Les identifiants ne doivent pas figurer dans l'URL. Utilisez le champ clé API." };
  }
  if (url.hash) return { ok: false, reason: "L'URL ne doit pas contenir de fragment (#)." };
  if (url.search) return { ok: false, reason: "L'URL de base ne doit pas contenir de paramètres (?)." };
  const local = isLoopbackHost(url.hostname) || isPrivateNetworkHost(url.hostname);
  if (url.protocol === 'http:' && !local) {
    return {
      ok: false,
      reason: 'HTTP non chiffré refusé pour un hôte public : utilisez https (http est réservé aux serveurs locaux).',
    };
  }
  const normalized = `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
  return { ok: true, url: normalized, local };
}

/** Joins a normalized base URL and a relative API path. */
export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}
