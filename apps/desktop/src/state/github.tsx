import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { GITHUB_API, GITHUB_BINDING_ID, GithubClient, tokenKind } from '@cookcode/github';
import type { GithubAccount } from '@cookcode/database';
import { ProviderError } from '@cookcode/shared';
import { nativeTransport, secureStore } from '../lib/native';
import { useApp } from './store';

interface GithubState {
  /** Undefined while loading, null when no account is connected. */
  account: GithubAccount | null | undefined;
  client: GithubClient;
  favorites: Set<string>;
  connect(token: string): Promise<GithubAccount>;
  disconnect(): Promise<void>;
  toggleFavorite(fullName: string): Promise<void>;
}

const Ctx = createContext<GithubState | null>(null);

export function useGithub(): GithubState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGithub outside GithubProvider');
  return v;
}

export function GithubProvider({ children }: { children: ReactNode }) {
  const { db, notify } = useApp();
  const client = useMemo(() => new GithubClient(nativeTransport), []);
  const [account, setAccount] = useState<GithubAccount | null | undefined>(undefined);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  useEffect(() => {
    void (async () => {
      const [first] = await db.github.list();
      const status = await secureStore.status(GITHUB_BINDING_ID);
      // An account row without its keychain binding cannot be used: treat it as disconnected.
      if (first && status.hasSecret) {
        setAccount(first);
        setFavorites(new Set(await db.github.favorites(first.id)));
      } else {
        setAccount(null);
      }
    })().catch(e => {
      setAccount(null);
      notify(`GitHub : ${e instanceof Error ? e.message : String(e)}`, 'error');
    });
  }, [db, notify]);

  const connect = useCallback(
    async (token: string) => {
      const clean = token.trim();
      if (!clean) throw new ProviderError({ kind: 'config', message: 'Collez un jeton d’accès GitHub.' });
      // The key is bound to api.github.com only, then verified before anything is saved.
      await secureStore.bind(GITHUB_BINDING_ID, GITHUB_API, 'bearer', clean);
      let viewer;
      try {
        viewer = await client.viewer();
      } catch (e) {
        await secureStore.unbind(GITHUB_BINDING_ID).catch(() => undefined);
        throw e;
      }
      const now = new Date().toISOString();
      const previous = await db.github.list();
      for (const a of previous) if (a.githubUserId !== viewer.user.id) await db.github.delete(a.id);
      const acc: GithubAccount = {
        id: `gh_${viewer.user.id}`,
        githubUserId: viewer.user.id,
        login: viewer.user.login,
        apiBaseUrl: GITHUB_API,
        secretRef: `provider:${GITHUB_BINDING_ID}`,
        tokenKind: tokenKind(clean) ?? 'personal',
        scopes: viewer.scopes,
        connectedAt: previous.find(a => a.githubUserId === viewer.user.id)?.connectedAt ?? now,
        lastVerifiedAt: now,
        ...(viewer.user.name && { name: viewer.user.name }),
        ...(viewer.user.avatarUrl && { avatarUrl: viewer.user.avatarUrl }),
        ...(viewer.user.htmlUrl && { htmlUrl: viewer.user.htmlUrl }),
      };
      await db.github.upsert(acc);
      await db.activity.record({ source: 'github', kind: 'account.connected', title: `Compte GitHub @${acc.login} connecté`, refType: 'github_account', refId: acc.id });
      setFavorites(new Set(await db.github.favorites(acc.id)));
      setAccount(acc);
      return acc;
    },
    [client, db],
  );

  const disconnect = useCallback(async () => {
    if (!account) return;
    await secureStore.unbind(GITHUB_BINDING_ID);
    await db.github.delete(account.id);
    await db.activity.record({ source: 'github', kind: 'account.disconnected', title: `Compte GitHub @${account.login} déconnecté` });
    setAccount(null);
    setFavorites(new Set());
    notify('GitHub déconnecté. Le jeton a été retiré du trousseau ; pensez à le révoquer sur github.com si vous ne l’utilisez plus.', 'success');
  }, [account, db, notify]);

  const toggleFavorite = useCallback(
    async (fullName: string) => {
      if (!account) return;
      const next = !favorites.has(fullName);
      setFavorites(s => {
        const n = new Set(s);
        if (next) n.add(fullName);
        else n.delete(fullName);
        return n;
      });
      await db.github.setFavorite(account.id, fullName, next);
    },
    [account, db, favorites],
  );

  return <Ctx.Provider value={{ account, client, favorites, connect, disconnect, toggleFavorite }}>{children}</Ctx.Provider>;
}
