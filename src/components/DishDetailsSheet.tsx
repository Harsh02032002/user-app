import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getImageUrl } from '../config/api';
import { colors, formatPrice, radius, spacing, type } from '../theme';
import { FoodItemData, getFoodPricing, SmartImage } from './cards';
import { Badge, BottomSheet, Button, QuantityStepper, Rating, VegIndicator } from './common';

/** A dish's photo and full description, opened from a menu row. Pass null to close it. */
export const DishDetailsSheet: React.FC<{
  item: FoodItemData | null;
  quantity: number;
  onClose: () => void;
  onAdd: (item: FoodItemData) => void;
  onChangeQuantity: (item: FoodItemData, quantity: number) => void;
}> = ({ item, quantity, onClose, onAdd, onChangeQuantity }) => {
  // Keep the last dish on screen while the sheet slides away
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  if (!shown) return null;

  const { final, strike, discountPercent } = getFoodPricing(shown);
  const image = getImageUrl(shown.image);
  const unavailable = shown.isAvailable === false;

  return (
    <BottomSheet
      visible={!!item}
      onClose={onClose}
      title={shown.name}
      footer={
        <View style={styles.footer}>
          <View style={{ flex: 1 }}>
            <Text style={[type.price, { fontSize: 20, lineHeight: 26 }]}>{formatPrice(final)}</Text>
            {strike ? <Text style={styles.strike}>{formatPrice(strike)}</Text> : null}
          </View>
          {quantity > 0 ? (
            <QuantityStepper
              quantity={quantity}
              onIncrement={() => onChangeQuantity(shown, quantity + 1)}
              onDecrement={() => onChangeQuantity(shown, quantity - 1)}
            />
          ) : (
            <Button
              title={unavailable ? 'Not available' : 'Add to cart'}
              disabled={unavailable}
              // Close first: adding can open the "Replace cart items?" sheet
              onPress={() => { onClose(); onAdd(shown); }}
              style={styles.add}
            />
          )}
        </View>
      }
    >
      {image ? <SmartImage uri={image} icon="fast-food-outline" style={styles.image} /> : null}
      <View style={styles.meta}>
        <View style={styles.metaItem}>
          <VegIndicator isVeg={!!shown.isVeg} size={16} />
          <Text style={type.small}>{shown.isVeg ? 'Veg' : 'Non-veg'}</Text>
        </View>
        {shown.preparationTime ? (
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
            <Text style={type.small}>{shown.preparationTime} mins</Text>
          </View>
        ) : null}
        {shown.rating ? <Rating rating={shown.rating} pill /> : null}
        {discountPercent > 0 ? <Badge text={`${discountPercent}% OFF`} variant="success" /> : null}
      </View>
      <Text style={styles.description}>{shown.description?.trim() || 'The kitchen has not added a description for this dish yet.'}</Text>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  image: { width: '100%', height: 220, borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.md },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  description: { ...type.body, color: colors.textSecondary, marginTop: spacing.md },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  strike: { ...type.caption, color: colors.textTertiary, textDecorationLine: 'line-through' },
  add: { minWidth: 170 },
});
