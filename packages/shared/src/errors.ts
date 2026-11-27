import { redactSecrets } from './redact';

export type ProviderErrorKind =
  | 'auth' // 401/403: bad or missing key
  | 'permission' // key valid but not allowed for this resource
  | 'rate_limit'
  | 'quota'
  | 'not_found'
  | 'bad_request'
  | 'context_length'
  | 'content_filter'
  | 'server'
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'invalid_response'
  | 'unsupported'
  | 'config'
  | 'unknown';

export interface ProviderErrorInit {
  kind: ProviderErrorKind;
  message: string;
  status?: number;
  retryAfterMs?: number;
  /** Raw message returned by the provider, already redacted. */
  providerMessage?: string;
  cause?: unknown;
}

/** Normalized error shape surfaced by every adapter. Messages are always redacted. */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly providerMessage?: string;

  constructor(init: ProviderErrorInit) {
    super(redactSecrets(init.message), init.cause !== undefined ? { cause: init.cause } : undefined);
    this.name = 'ProviderError';
    this.kind = init.kind;
    if (init.status !== undefined) this.status = init.status;
    if (init.retryAfterMs !== undefined) this.retryAfterMs = init.retryAfterMs;
    if (init.providerMessage !== undefined) this.providerMessage = redactSecrets(init.providerMessage);
  }

  get retryable(): boolean {
    return this.kind === 'rate_limit' || this.kind === 'server' || this.kind === 'network' || this.kind === 'timeout';
  }

  toJSON() {
    return {
      kind: this.kind,
      message: this.message,
      status: this.status,
      retryAfterMs: this.retryAfterMs,
      providerMessage: this.providerMessage,
    };
  }
}

export function isProviderError(value: unknown): value is ProviderError {
  return value instanceof ProviderError;
}

/** Human-oriented default message for each error kind (French UI copy). */
export const ERROR_KIND_LABELS: Record<ProviderErrorKind, string> = {
  auth: 'Clé API refusée ou absente.',
  permission: "La clé est valide mais n'a pas accès à cette ressource.",
  rate_limit: 'Limite de requêtes atteinte.',
  quota: 'Quota ou crédit épuisé chez le fournisseur.',
  not_found: 'Ressource introuvable (modèle ou endpoint).',
  bad_request: 'Requête refusée par le fournisseur.',
  context_length: 'La conversation dépasse le contexte maximal du modèle.',
  content_filter: 'Réponse bloquée par le filtre du fournisseur.',
  server: 'Erreur côté fournisseur.',
  network: 'Impossible de joindre le fournisseur.',
  timeout: "Le fournisseur n'a pas répondu à temps.",
  cancelled: 'Requête annulée.',
  invalid_response: 'Réponse du fournisseur illisible ou inattendue.',
  unsupported: 'Fonctionnalité non prise en charge par ce fournisseur.',
  config: 'Configuration invalide.',
  unknown: 'Erreur inconnue.',
};
