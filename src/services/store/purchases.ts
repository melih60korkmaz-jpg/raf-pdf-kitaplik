// App Store / Google Play satın alması. Uygulama kendi sunucusunu kullanmaz; sahiplik mağazadan okunur.
import { requireOptionalNativeModule } from 'expo';
import type { Purchase } from 'expo-iap';

/** App Store Connect'teki tek seferlik (non-consumable) ürünün kimliği. */
export const PRO_PRODUCT = 'okuraf_pro';

/** Expo Go'da ve satın alma eklenmeden önce derlenen sürümlerde mağaza yoktur. */
export const storeAvailable = requireOptionalNativeModule('ExpoIap') !== null;

// Paket, yerel modül yoksa yüklenirken hata verir; bu yüzden yalnızca gerektiğinde yüklenir.
const iap = () => require('expo-iap') as typeof import('expo-iap');

const isPro = (purchase: Purchase) => purchase.productId === PRO_PRODUCT && purchase.purchaseState === 'purchased';

let connection: Promise<unknown> | null = null;
function connect() {
  connection ??= iap()
    .initConnection()
    .catch((error) => {
      connection = null;
      throw error;
    });
  return connection;
}

/** Tamamlanan satın almaları dinler; ebeveyn onayı bekleyenler sonradan buradan gelir. */
export function onPurchased(listener: () => void): () => void {
  const subscription = iap().purchaseUpdatedListener((purchase) => {
    if (!isPro(purchase)) return;
    listener();
    // Bitirilemezse mağaza sonraki açılışta yeniden bildirir.
    iap().finishTransaction({ purchase, isConsumable: false }).catch(() => {});
  });
  connect().catch(() => {});
  return () => subscription.remove();
}

/** Mağazaya göre Pro alınmış mı; iade edilen satın alma sayılmaz. */
export async function ownsPro(): Promise<boolean> {
  await connect();
  return (await iap().getAvailablePurchases()).some(isPro);
}

/** Mağazanın kendi para biriminde yazdığı fiyat; ürün bulunamazsa null. */
export async function proPrice(): Promise<string | null> {
  await connect();
  const products = await iap().fetchProducts({ skus: [PRO_PRODUCT], type: 'in-app' });
  return products?.find((product) => product.id === PRO_PRODUCT)?.displayPrice ?? null;
}

/** `sent`: ödeme penceresi kapandı ama satın alma henüz bildirilmedi; tamamlanınca `onPurchased` çalışır. */
export type BuyResult = 'bought' | 'owned' | 'sent' | 'cancelled' | 'pending';

/** Ödeme penceresini açar. */
export async function buyPro(): Promise<BuyResult> {
  await connect();
  try {
    const result = await iap().requestPurchase({ request: { apple: { sku: PRO_PRODUCT }, google: { skus: [PRO_PRODUCT] } }, type: 'in-app' });
    const purchases = Array.isArray(result) ? result : result ? [result] : [];
    if (purchases.some(isPro)) return 'bought';
    return purchases.some((purchase) => purchase.purchaseState === 'pending') ? 'pending' : 'sent';
  } catch (error) {
    const { ErrorCode } = iap();
    const code = (error as { code?: string }).code;
    if (code === ErrorCode.UserCancelled) return 'cancelled';
    if (code === ErrorCode.Pending || code === ErrorCode.DeferredPayment) return 'pending';
    if (code === ErrorCode.AlreadyOwned) return 'owned';
    throw error;
  }
}

/** Mağaza hesabıyla eşitler; Apple parola isteyebilir. */
export async function restorePro(): Promise<void> {
  await connect();
  await iap().restorePurchases();
}
