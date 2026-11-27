import { createId, nowIso, validateBaseUrl, ProviderError, type ProviderConfig } from '@cookcode/shared';
import type { ProviderPreset } from './presets';

export interface CustomProviderInput {
  name: string;
  protocol: ProviderConfig['protocol'];
  baseUrl: string;
  authScheme: ProviderConfig['authScheme'];
  extraHeaders?: Record<string, string>;
  discovery?: ProviderConfig['discovery'];
  identity?: Partial<ProviderConfig['identity']>;
  options?: ProviderConfig['options'];
}

const FORBIDDEN_HEADERS = /^(authorization|x-api-key|x-goog-api-key|api-key|cookie|host|content-length|proxy-.*)$/i;

/** Validates non-secret headers; credentials must go through the keychain. */
export function validateExtraHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawName, value] of Object.entries(headers)) {
    const name = rawName.trim();
    if (!name) continue;
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(name)) {
      throw new ProviderError({ kind: 'config', message: `Nom d'en-tête invalide : « ${name} ».` });
    }
    if (FORBIDDEN_HEADERS.test(name)) {
      throw new ProviderError({
        kind: 'config',
        message: `L'en-tête « ${name} » est réservé : la clé API se configure dans le champ dédié (stockée dans le trousseau du système).`,
      });
    }
    if (/[\r\n]/.test(value)) throw new ProviderError({ kind: 'config', message: `Valeur d'en-tête invalide pour « ${name} ».` });
    out[name.toLowerCase()] = value;
  }
  return out;
}

function monogramOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const mono = words.length >= 2 ? `${words[0]![0]}${words[1]![0]}` : name.trim().slice(0, 2);
  return mono ? mono[0]!.toUpperCase() + (mono[1] ?? '').toLowerCase() : '??';
}

export function createProviderConfig(input: CustomProviderInput, preset?: ProviderPreset): ProviderConfig {
  const name = input.name.trim();
  if (!name) throw new ProviderError({ kind: 'config', message: 'Le nom du fournisseur est obligatoire.' });
  const url = validateBaseUrl(input.baseUrl);
  if (!url.ok) throw new ProviderError({ kind: 'config', message: url.reason });
  const now = nowIso();
  return {
    id: createId('prv'),
    name,
    presetId: preset?.id ?? null,
    protocol: input.protocol,
    baseUrl: url.url,
    authScheme: input.authScheme,
    extraHeaders: validateExtraHeaders(input.extraHeaders ?? {}),
    discovery: input.discovery ?? { mode: 'auto' },
    identity: {
      monogram: input.identity?.monogram ?? monogramOf(name),
      color: input.identity?.color ?? '#8b8cf8',
      ...(input.identity?.customImage && { customImage: input.identity.customImage }),
      ...(input.identity?.logoId && { logoId: input.identity.logoId }),
    },
    ...(input.options && { options: input.options }),
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function providerFromPreset(preset: ProviderPreset, overrides: Partial<CustomProviderInput> = {}): ProviderConfig {
  return createProviderConfig(
    {
      name: overrides.name ?? preset.name,
      protocol: preset.protocol,
      baseUrl: overrides.baseUrl ?? preset.baseUrl,
      authScheme: preset.authScheme,
      extraHeaders: { ...preset.extraHeaders, ...overrides.extraHeaders },
      discovery: overrides.discovery ?? preset.discovery,
      identity: { ...preset.identity, ...overrides.identity },
      ...(preset.options && { options: preset.options }),
    },
    preset,
  );
}
