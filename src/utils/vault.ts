export interface VaultData {
  photoDataUrl?: string;
  signatureDataUrl?: string;
  fullName?: string;
  watermarkText?: string;
  updatedAt?: string;
}

const VAULT_KEY = 'deskprint_local_vault_v1';

export function loadVault(): VaultData {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw ? (JSON.parse(raw) as VaultData) : {};
  } catch {
    return {};
  }
}

export function saveVault(patch: Partial<VaultData>): VaultData {
  const next: VaultData = {
    ...loadVault(),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(VAULT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function wipeVault(): void {
  try {
    localStorage.removeItem(VAULT_KEY);
  } catch {
    // ignore
  }
}
