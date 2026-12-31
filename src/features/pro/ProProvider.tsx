import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';

import { onPurchased, ownsPro, proPrice, storeAvailable } from '../../services/store/purchases';
import { useSettings } from '../settings/SettingsProvider';

interface ProContextValue {
  /** Pro özellikler açık mı. Satın alınamayan yerde (mağaza yok veya ürün henüz satışta değil) hiçbir şey kilitlenmez. */
  pro: boolean;
  /** Pro satın alınabiliyor mu. */
  onSale: boolean;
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

  // Bir kez görüldükten sonra saklanır; çevrimdışı açılış veya geçici mağaza hatası kilidi kaldırmaz.
  const onSale = storeAvailable && settings.proOnSale;
  useEffect(() => {
    if (!storeAvailable || onSale) return;
    proPrice().then((price) => price !== null && updateSetting('proOnSale', true)).catch(() => {});
  }, [onSale, updateSetting]);

  useEffect(() => {
    if (!storeAvailable) return;
    // Mağazaya ulaşılamazsa son bilinen durum geçerli kalır.
    refresh().catch(() => {});
    return onPurchased(unlock);
  }, [refresh, unlock]);

  return <ProContext.Provider value={{ pro: !onSale || settings.proUnlocked, onSale, refresh, unlock }}>{children}</ProContext.Provider>;
}

export function usePro(): ProContextValue {
  const value = useContext(ProContext);
  if (!value) throw new Error('ProProvider eksik');
  return value;
}
