import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { spacing } from '../../theme/tokens';
import { Button } from '../common/Button';
import { Card } from '../common/Card';
import { Text } from '../common/Text';

/** Pro gerektiren bir yerin önünde duran kısa açıklama. */
export function ProCard({ title, message }: { title: string; message: string }) {
  return (
    <Card style={styles.card}>
      <Text variant="heading">{title}</Text>
      <Text variant="caption" tone="secondary">
        {message}
      </Text>
      <Button label="Okuraf Pro'yu gör" icon="sparkles-outline" onPress={() => router.push('/pro')} />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: spacing.md } });
