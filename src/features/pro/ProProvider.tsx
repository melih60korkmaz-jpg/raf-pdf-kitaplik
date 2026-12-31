import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';

import { onPurchased, ownsPro, storeAvailable } from '../../services/store/purchases';
import { useSettings } from '../settings/SettingsProvider';

interface ProContextValue {
  /** Pro özellikler açık mı. Mağaza olmayan yerde satın alınamayacağı için hiçbir şey kilitlenmez. */
  pro: boolean;
  /** Mağazadan sahipliği okur ve saklar. */
  refresh(): Promise<boolean>;
  /** Satın alma tamamlanınca açar. */
  unlock(): void;
}

const ProContext = createContext<ProContextValue | null>(null);

/** Sahiplik çevrimdışı açılışta da bilinsin diye ayarlarda saklanır; mağaza yanıt verince düzeltilir. */
export function ProProvider({ children }: { children: ReactNode }) {
  const { settings, updateSetting } = useSettings();
  const refresh = useCallback(async () => {
    const owned = await ownsPro();
    updateSetting('proUnlocked', owned);
    return owned;
  }, [updateSetting]);

  const unlock = useCallback(() => updateSetting('proUnlocked', true), [updateSetting]);

  useEffect(() => {
    if (!storeAvailable) return;
    // Mağazaya ulaşılamazsa son bilinen durum geçerli kalır.
    refresh().catch(() => {});
    return onPurchased(unlock);
  }, [refresh, unlock]);

  return <ProContext.Provider value={{ pro: !storeAvailable || settings.proUnlocked, refresh, unlock }}>{children}</ProContext.Provider>;
}

export function usePro(): ProContextValue {
  const value = useContext(ProContext);
  if (!value) throw new Error('ProProvider eksik');
  return value;
}
