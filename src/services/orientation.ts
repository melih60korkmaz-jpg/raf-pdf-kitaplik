import { requireOptionalNativeModule } from 'expo';

/** Yerel modül Expo Go'da ve yeni derlemelerde vardır; eski derlemelerde yatay okuma yalnızca telefonu çevirerek açılır. */
export const canRotate = requireOptionalNativeModule('ExpoScreenOrientation') !== null;

const api = () => require('expo-screen-orientation') as typeof import('expo-screen-orientation');

/** Ekranı dikeyde tutar veya yönü telefona bırakır. */
export async function keepUpright(upright: boolean): Promise<void> {
  if (!canRotate) return;
  if (upright) await api().lockAsync(api().OrientationLock.PORTRAIT_UP);
  else await api().unlockAsync();
}

/** Telefonun yön kilidi açıkken bile ekranı yatırır. */
export async function rotateSideways(): Promise<void> {
  if (canRotate) await api().lockAsync(api().OrientationLock.LANDSCAPE);
}

/** Dikeye döndürür ve yönü yeniden telefona bırakır. */
export async function rotateUpright(): Promise<void> {
  if (!canRotate) return;
  await api().lockAsync(api().OrientationLock.PORTRAIT_UP);
  await api().unlockAsync();
}
