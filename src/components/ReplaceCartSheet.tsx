import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, Button } from './common';
import { colors, spacing, type } from '../theme';

/** Asked when a dish from another kitchen is added: an order can only come from one kitchen */
export const ReplaceCartSheet: React.FC<{
  visible: boolean;
  currentKitchen: string;
  newKitchen: string;
  onKeep: () => void;
  onReplace: () => void;
}> = ({ visible, currentKitchen, newKitchen, onKeep, onReplace }) => (
  <BottomSheet
    visible={visible}
    onClose={onKeep}
    title="Replace cart items?"
    footer={
      <View style={styles.actions}>
        <Button title="Keep cart" variant="outline" onPress={onKeep} style={styles.action} />
        <Button title="Replace" onPress={onReplace} style={styles.action} />
      </View>
    }
  >
    <Text style={styles.message}>
      Your cart has dishes from <Text style={styles.kitchen}>{currentKitchen}</Text>. You can order from one kitchen at a time.
      Clear it and add this dish from <Text style={styles.kitchen}>{newKitchen}</Text>?
    </Text>
  </BottomSheet>
);

const styles = StyleSheet.create({
  message: { ...type.body, color: colors.textSecondary },
  kitchen: { ...type.bodyStrong, color: colors.text },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
});
