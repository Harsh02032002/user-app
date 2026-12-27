import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Button, Divider, EmptyState, PriceRow, QuantityStepper, ScreenHeader, StickyFooter, VegIndicator } from '../components/common';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LOCATION_COORDS_KEY } from '../utils/location';
import { useCart, getCartUnitPrice, CartItem } from '../context/CartContext';
import { getImageUrl } from '../config/api';
import api from '../services/api';
import { colors, fonts, formatPrice, radius, spacing, surfaces, type } from '../theme';

const itemKey = (item: CartItem, idx = 0) => String(item.id || (item as any)._id || item.menuItemId || item.name || idx);

export function CartScreen() {
  const navigation = useNavigation<any>();
  const { items: cartItems, totalItems, totalAmount, updateQuantity, removeFromCart, clearCart } = useCart();
  const [gstSettings, setGstSettings] = useState<any>(null);
  const [delivery, setDelivery] = useState<{ fee: number; distanceKm: number } | null>(null);

  useEffect(() => {
    api.user.getGSTSettings()
      .then((res: any) => { if (res?.data) setGstSettings(res.data); })
      .catch((e: any) => console.log('Error fetching GST settings in CartScreen:', e));
  }, []);

  const seller = cartItems.find((i) => !!i.sellerId);
  const sellerId = seller?.sellerId;

  // The same distance-based fee checkout uses, so the two screens agree
  useEffect(() => {
    if (!sellerId) return;
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(LOCATION_COORDS_KEY);
        const coords = saved ? JSON.parse(saved) : null;
        const res = coords?.lat && coords?.lng
          ? await api.user.calculateDeliveryFee({ sellerId, customerLng: coords.lng, customerLat: coords.lat })
          : null;
        if (active) setDelivery(res?.success && res.serviceable && res.customerFee != null ? { fee: Number(res.customerFee), distanceKm: res.distanceKm } : null);
      } catch {
        if (active) setDelivery(null);
      }
    })();
    return () => { active = false; };
  }, [sellerId]);

  const foodGstEnabled = gstSettings?.foodGSTEnabled ?? false;
  const foodGstRate = foodGstEnabled
    ? ((Number(gstSettings?.foodCGSTRate) || 0) + (Number(gstSettings?.foodSGSTRate) || 0))
    : 0;

  const deliveryFee = delivery?.fee ?? 0;
  const gst = foodGstEnabled ? Math.round(totalAmount * (foodGstRate / 100)) : 0;

  // The platform fee is a settlement figure the backend never charges to the customer (see
  // order-pricing.service.js), so it is not part of this total. Checkout works the same way.
  const total = totalAmount + deliveryFee + gst;
  const savings = cartItems.reduce((sum, i) => sum + Math.max(0, Number(i.price) - getCartUnitPrice(i)) * i.quantity, 0);

  const sellerName = seller?.sellerName || cartItems[0]?.sellerName || 'Your kitchen';

  const handleBrowseFood = () => navigation.navigate('MainTabs', { screen: 'Home' });

  const openKitchen = () => {
    if (seller) navigation.navigate('Restaurant', { sellerId: seller.sellerId, sellerName });
    else handleBrowseFood();
  };

  const handleCheckout = () => {
    if (cartItems.length === 0) {
      Alert.alert('Empty Cart', 'Please add items to cart before checkout');
      return;
    }
    navigation.navigate('Checkout');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="My cart"
        subtitle={totalItems > 0 ? `${totalItems} ${totalItems === 1 ? 'item' : 'items'}` : undefined}
        right={
          cartItems.length > 0 ? (
            <TouchableOpacity onPress={clearCart} accessibilityRole="button" accessibilityLabel="Remove all items" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Text style={styles.link}>Clear all</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {cartItems.length === 0 ? (
        <View style={[styles.body, { justifyContent: 'center' }]}>
          <EmptyState
            icon="bag-handle-outline"
            title="Your cart is empty"
            subtitle="Add a few dishes from a kitchen near you to get started."
            actionText="Browse food"
            onAction={handleBrowseFood}
          />
        </View>
      ) : (
        <>
          <ScrollView style={styles.body} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={styles.card}>
              <TouchableOpacity style={styles.kitchen} onPress={openKitchen} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`Open ${sellerName}`}>
                <View style={styles.kitchenIcon}>
                  <Ionicons name="storefront" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.caption}>Ordering from</Text>
                  <Text style={type.heading} numberOfLines={1}>{sellerName}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              <Divider />

              {cartItems.map((item, idx) => {
                const id = itemKey(item, idx);
                const unit = getCartUnitPrice(item);
                const discounted = unit < Number(item.price);
                const image = getImageUrl(item.image);
                return (
                  <View key={id} style={styles.item}>
                    <View style={styles.itemImage}>
                      <Ionicons name="fast-food-outline" size={22} color={colors.primaryBorder} />
                      {image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.itemTitle}>
                        <View style={{ marginTop: 3 }}><VegIndicator isVeg={!!item.isVeg} size={13} /></View>
                        <Text style={[type.subheading, { flex: 1 }]} numberOfLines={2}>{item.name}</Text>
                      </View>
                      {/* Strike through the selling price only for a real discount (same rule as the bill) */}
                      <View style={styles.unitPrice}>
                        <Text style={type.caption}>{formatPrice(unit)}</Text>
                        {discounted ? <Text style={styles.strike}>{formatPrice(item.price)}</Text> : null}
                      </View>
                      {/* At a quantity of one the stepper itself turns into a bin */}
                      {item.quantity > 1 ? (
                        <TouchableOpacity
                          onPress={() => removeFromCart(id)}
                          style={styles.remove}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${item.name}`}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={styles.removeText}>Remove</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <View style={styles.itemRight}>
                      <QuantityStepper
                        size="sm"
                        quantity={item.quantity}
                        onIncrement={() => updateQuantity(id, item.quantity + 1)}
                        onDecrement={() => updateQuantity(id, item.quantity - 1)}
                      />
                      <Text style={type.price}>{formatPrice(unit * item.quantity)}</Text>
                    </View>
                  </View>
                );
              })}

              <Divider />
              <TouchableOpacity style={styles.addMore} onPress={openKitchen} activeOpacity={0.7} accessibilityRole="button">
                <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
                <Text style={styles.link}>Add more items</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.card, styles.bill]}>
              <Text style={styles.billTitle} accessibilityRole="header">Bill summary</Text>
              <PriceRow label="Item total" value={formatPrice(totalAmount)} />
              {delivery ? (
                <PriceRow label={`Delivery fee (${delivery.distanceKm} km)`} value={deliveryFee > 0 ? formatPrice(deliveryFee) : 'Free'} tone={deliveryFee > 0 ? 'default' : 'success'} />
              ) : (
                <PriceRow label="Delivery fee" value="At checkout" tone="muted" />
              )}
              {gst > 0 ? <PriceRow label={`GST (${foodGstRate}%)`} value={formatPrice(gst)} /> : null}
              <Divider style={{ marginVertical: spacing.sm }} />
              <PriceRow label="To pay" value={formatPrice(total)} emphasis />
              <Text style={[type.caption, { marginTop: 2 }]}>The delivery fee depends on your address. You&apos;ll see the final amount at checkout.</Text>
              {savings > 0 ? (
                <View style={styles.savings}>
                  <Ionicons name="pricetag" size={14} color={colors.successStrong} />
                  <Text style={styles.savingsText}>You save {formatPrice(savings)} on this order</Text>
                </View>
              ) : null}
            </View>
          </ScrollView>

          <StickyFooter style={styles.footer}>
            <View accessible accessibilityLabel={`To pay ${formatPrice(total)}`}>
              <Text style={type.caption}>To pay</Text>
              <Text style={styles.footerTotal}>{formatPrice(total)}</Text>
            </View>
            <Button title="Proceed to checkout" iconRight="arrow-forward" onPress={handleCheckout} style={{ flex: 1 }} />
          </StickyFooter>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.screen, gap: spacing.lg },
  link: { ...type.label, color: colors.primary },

  card: { ...surfaces.card, paddingHorizontal: spacing.lg },
  kitchen: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md + 2 },
  kitchenIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },

  item: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md + 2 },
  itemImage: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { flexDirection: 'row', gap: 6 },
  unitPrice: { flexDirection: 'row', gap: 6, marginTop: 4 },
  strike: { ...type.caption, color: colors.textTertiary, textDecorationLine: 'line-through' },
  remove: { alignSelf: 'flex-start', marginTop: 4 },
  removeText: { ...type.caption, fontFamily: fonts.semiBold, color: colors.textSecondary, textDecorationLine: 'underline' },
  itemRight: { alignItems: 'flex-end', gap: spacing.sm },
  addMore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48 },

  bill: { paddingVertical: spacing.lg },
  billTitle: { ...type.title, fontSize: 18, lineHeight: 24, marginBottom: spacing.xs },
  savings: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.successSoft, borderRadius: radius.sm, padding: spacing.sm + 2, marginTop: spacing.md },
  savingsText: { ...type.label, color: colors.successStrong },

  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  footerTotal: { ...type.price, fontSize: 20, lineHeight: 26 },
});
