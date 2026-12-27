import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Platform, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Toast from 'react-native-toast-message';
import api from '../../services/api';
import { useCart } from '../../context/CartContext';
import { Divider, EmptyState, ErrorState, ScreenHeader, SkeletonList } from '../../components/common';
import { useBottomBarClearance } from '../../components/common/FloatingCartBar';
import { FoodItemData, FoodRow } from '../../components/cards';
import { colors, spacing, type } from '../../theme';

const sellerOf = (item: FoodItemData) => (typeof item.sellerId === 'object' ? item.sellerId : null);
const sellerIdOf = (item: FoodItemData): string => sellerOf(item)?._id || (typeof item.sellerId === 'string' ? item.sellerId : '');

const confirmClear = (): Promise<boolean> =>
  new Promise((resolve) => {
    if (Platform.OS === 'web') {
      resolve(window.confirm('Remove everything from your wishlist?'));
      return;
    }
    Alert.alert('Clear wishlist?', 'All saved dishes will be removed.', [
      { text: 'Keep', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Clear', style: 'destructive', onPress: () => resolve(true) },
    ], { onDismiss: () => resolve(false) });
  });

export function WishlistScreen() {
  const navigation = useNavigation<any>();
  const { addToCart, getItemQuantity, updateQuantity } = useCart();
  const bottomClearance = useBottomBarClearance(false);
  const [items, setItems] = useState<FoodItemData[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchWishlist = useCallback(async () => {
    try {
      setError(null);
      const response = await api.user.getWishlist();
      setItems(Array.isArray(response) ? response : response.items || response.data || response.products || []);
    } catch (err: any) {
      console.error('Error fetching wishlist:', err);
      setError(err.message || 'Failed to load wishlist');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchWishlist(); }, [fetchWishlist]);

  const remove = async (ids: string[]) => {
    const previous = items;
    setItems((prev) => prev.filter((i) => !ids.includes(i._id)));
    try {
      await Promise.all(ids.map((id) => api.user.removeFromWishlist(id)));
    } catch (err: any) {
      setItems(previous);
      Toast.show({ type: 'error', text1: 'Could not update your wishlist', text2: err?.message });
      fetchWishlist();
    }
  };

  const clearAll = async () => {
    if (await confirmClear()) remove(items.map((i) => i._id));
  };

  const add = (item: FoodItemData) =>
    addToCart({
      id: item._id,
      name: item.name,
      price: item.sellingPrice || item.price || 0,
      discountPrice: item.discountPrice,
      image: item.image || '',
      sellerId: sellerIdOf(item),
      sellerName: sellerOf(item)?.businessName || 'Restaurant',
      isVeg: !!item.isVeg,
      description: item.description,
    });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Wishlist"
        subtitle={items.length ? `${items.length} saved ${items.length === 1 ? 'dish' : 'dishes'}` : undefined}
        right={
          items.length ? (
            <TouchableOpacity onPress={clearAll} accessibilityRole="button" accessibilityLabel="Clear wishlist" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Text style={[type.label, { color: colors.primary }]}>Clear all</Text>
            </TouchableOpacity>
          ) : null
        }
      />
      <View style={styles.body}>
        {loading ? (
          <View style={{ padding: spacing.screen }}><SkeletonList count={4} imageSize={88} /></View>
        ) : error && items.length === 0 ? (
          <ErrorState title="We couldn't load your wishlist" message={error} onRetry={() => { setLoading(true); fetchWishlist(); }} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => i._id}
            contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: bottomClearance }}
            ItemSeparatorComponent={Divider}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchWishlist(); }} colors={[colors.primary]} tintColor={colors.primary} />}
            renderItem={({ item }) => {
              const qty = getItemQuantity(item._id);
              return (
                <FoodRow
                  item={item}
                  quantity={qty}
                  onAdd={() => add(item)}
                  onIncrement={() => updateQuantity(item._id, qty + 1)}
                  onDecrement={() => updateQuantity(item._id, qty - 1)}
                  onPress={sellerIdOf(item) ? () => navigation.navigate('Restaurant', { sellerId: sellerIdOf(item), sellerName: sellerOf(item)?.businessName || '' }) : undefined}
                  right={
                    <View style={styles.meta}>
                      {sellerOf(item)?.businessName ? <Text style={[type.caption, { flexShrink: 1 }]} numberOfLines={1}>{sellerOf(item).businessName}</Text> : null}
                      <TouchableOpacity onPress={() => remove([item._id])} accessibilityRole="button" accessibilityLabel={`Remove ${item.name} from wishlist`} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Text style={styles.remove}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  }
                />
              );
            }}
            ListEmptyComponent={
              <EmptyState
                icon="heart-outline"
                title="Your wishlist is empty"
                subtitle="Dishes you save will be kept here for next time."
                actionText="Browse food"
                onAction={() => navigation.navigate('MainTabs', { screen: 'Home' })}
              />
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  remove: { ...type.label, color: colors.primary },
});
