/**
 * My Subscription Items — dishes included in the user's active plan (mirrors the website's
 * /subscription-items page, backed by GET /api/subscriptions/my-items). Items go into the
 * normal cart; Checkout then offers the subscription balance as the payment method.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import api from '../config/api';
import { useCart } from '../context/CartContext';
import { Card, Divider, EmptyState, ErrorState, ScreenHeader, SkeletonList } from '../components/common';
import { useBottomBarClearance } from '../components/common/FloatingCartBar';
import { FoodItemData, FoodRow } from '../components/cards';
import { DishDetailsSheet } from '../components/DishDetailsSheet';
import { colors, formatPrice, radius, spacing, type } from '../theme';

interface SubscriptionSummary {
  _id: string;
  remaining_amount: number;
  remaining_days: number;
  per_day_value?: number;
  seller?: { _id: string; businessName?: string; type?: string; logo?: string };
}

export default function SubscriptionItemsScreen() {
  const navigation = useNavigation<any>();
  const { addToCart, getItemQuantity, updateQuantity } = useCart();
  const bottomClearance = useBottomBarClearance(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [details, setDetails] = useState<FoodItemData | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/subscriptions/my-items');
      setSubscription(res.data?.subscription || null);
      setItems(res.data?.items || []);
    } catch (e: any) {
      setError(e?.response?.data?.message || 'We could not load your plan items.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const seller = subscription?.seller;

  const add = (item: any) => {
    addToCart({
      id: item._id,
      name: item.name,
      price: item.sellingPrice || item.discountPrice || 0,
      discountPrice: item.discountPrice && item.discountPrice < item.sellingPrice ? item.discountPrice : undefined,
      image: item.image || '',
      sellerId: seller?._id || '',
      sellerName: seller?.businessName || 'Home Chef',
      isVeg: item.isVeg !== false,
      description: item.description,
    });
  };

  const renderBody = () => {
    if (loading) return <View style={{ padding: spacing.screen }}><SkeletonList count={4} imageSize={72} /></View>;
    if (error) return <ErrorState message={error} onRetry={load} />;
    if (!subscription) {
      return (
        <EmptyState
          icon="calendar-outline"
          title="No active subscription"
          subtitle="Subscribe to a home chef plan to see the dishes it includes."
          actionText="Browse plans"
          onAction={() => navigation.navigate('AllPlans')}
        />
      );
    }
    return (
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomClearance }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[colors.primary]} tintColor={colors.primary} />}
      >
        <Card style={styles.summary} variant="flat">
          <Text style={[type.overline, { color: colors.textOnInkMuted }]}>Your plan with</Text>
          <Text style={[type.title, { marginTop: 2, color: colors.textOnInk }]}>{seller?.businessName || 'Home chef'}</Text>
          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Balance</Text>
              <Text style={[type.price, { fontSize: 18, color: colors.textOnInk }]}>{formatPrice(subscription.remaining_amount)}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Days left</Text>
              <Text style={[type.price, { fontSize: 18, color: colors.textOnInk }]}>{subscription.remaining_days}</Text>
            </View>
            {subscription.per_day_value ? (
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Per day</Text>
                <Text style={[type.price, { fontSize: 18, color: colors.textOnInk }]}>{formatPrice(subscription.per_day_value)}</Text>
              </View>
            ) : null}
          </View>
        </Card>

        <Text style={[type.title, styles.label]} accessibilityRole="header">Included dishes</Text>
        {items.length === 0 ? (
          <Card variant="outlined">
            <EmptyState icon="restaurant-outline" title="No dishes listed yet" subtitle="Your home chef hasn't added dishes to this plan yet." style={{ paddingVertical: spacing.xl }} />
          </Card>
        ) : (
          <Card padded={false} style={{ paddingHorizontal: spacing.lg }}>
            {items.map((item, index) => {
              const qty = getItemQuantity(item._id);
              return (
                <View key={item._id}>
                  {index > 0 ? <Divider /> : null}
                  <FoodRow
                    item={{ ...item, isVeg: item.isVeg !== false }}
                    quantity={qty}
                    onAdd={() => add(item)}
                    onIncrement={() => updateQuantity(item._id, qty + 1)}
                    onDecrement={() => updateQuantity(item._id, qty - 1)}
                    onDetails={() => setDetails({ ...item, isVeg: item.isVeg !== false })}
                  />
                </View>
              );
            })}
          </Card>
        )}
      </ScrollView>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Plan items" subtitle="Order these using your subscription balance" />
      {renderBody()}
      <DishDetailsSheet
        item={details}
        quantity={details ? getItemQuantity(details._id) : 0}
        onClose={() => setDetails(null)}
        onAdd={add}
        onChangeQuantity={(item, qty) => updateQuantity(item._id, qty)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: spacing.screen },
  summary: { backgroundColor: colors.inkSurface, borderRadius: radius.xl },
  statLabel: { ...type.caption, color: colors.textOnInkMuted },
  stats: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  stat: { flex: 1, padding: spacing.md, borderRadius: radius.md, backgroundColor: 'rgba(249,247,240,0.1)', gap: 2 },
  label: { fontSize: 18, lineHeight: 24, marginTop: spacing.xxl, marginBottom: spacing.md },
});
