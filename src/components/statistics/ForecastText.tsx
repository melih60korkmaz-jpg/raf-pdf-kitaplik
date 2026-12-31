import type { Forecast } from '../../features/statistics/reading';
import { formatDate } from '../../utils/format';
import { Text } from '../common/Text';

/** Bitiş tahmini; kesin sonuç gibi yazılmaz. */
export function ForecastText({ forecast }: { forecast: Forecast }) {
  const { remaining, perDay, days, date } = forecast;
  return (
    <Text variant="caption" tone="secondary">
      Kalan {remaining} sayfa, günde ortalama {perDay < 10 ? perDay.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : Math.round(perDay)} sayfa. Bu hızla
      yaklaşık {days} gün sonra, {formatDate(date)} civarında bitebilir. Son 14 günkü okumana dayanan bir tahmindir.
    </Text>
  );
}
