import React from 'react';

const RELOAD_GUARD_KEY = 'agrimap_chunk_reload_ts';

const isRecoverableImportError = (err: unknown): boolean => {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('failed to load module script') ||
    msg.includes('outdated optimize dep') ||
    msg.includes('loading chunk') ||
    msg.includes('unable to preload css') ||
    msg.includes('load failed') ||
    msg.includes('does not provide an export')
  );
};

export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  maxRetries = 2
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const mod = await importer();
        if (mod && mod.default) {
          return mod;
        }
        throw new Error('Lazy module resolved without a default export.');
      } catch (err) {
        lastError = err;
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
        }
      }
    }

    if (typeof window !== 'undefined' && isRecoverableImportError(lastError)) {
      try {
        const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
        if (Date.now() - lastReload > 15000) {
          sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      } catch {
        // Fall through to ErrorBoundary if sessionStorage is restricted
      }
    }

    throw lastError;
  });
}

export default lazyWithRetry;
