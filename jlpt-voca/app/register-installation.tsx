'use client';

import { useEffect } from 'react';

export default function RegisterInstallation() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    // Registration is optional for the page; a restricted browser may reject it.
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  }, []);
  return null;
}
