import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, Platform, Switch, TextInput, TouchableOpacity, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../services/api';
import { LOCATION_COORDS_KEY, LOCATION_NAME_KEY } from '../utils/location';
import { useCart } from '../context/CartContext';
import { Chip, ChipRow, EmptyState, ErrorState, ScreenHeader, Skeleton, VegIndicator } from '../components/common';
import { useBottomBarClearance } from '../components/common/FloatingCartBar';
import { FoodCard } from '../components/cards';
import { RootStackParamList } from '../navigation/RootNavigator';
import { colors, radius, spacing, fonts, type } from '../theme';
import { SERVICE_RADIUS_KM } from '../config/serviceArea';

export default function AllMenusScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'AllMenus'>>();
  const bottomClearance = useBottomBarClearance(false);
  const { width } = useWindowDimensions();
  const { addToCart, getItemQuantity, updateQuantity } = useCart();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [category, setCategory] = useState<string | null>(route.params?.category || null);
  // Every category seen so far: a filtered response only contains the selected one
  const [categories, setCategories] = useState<string[]>(route.params?.category ? [route.params.category] : []);
  const requestId = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationName, setLocationName] = useState('');
  const [locationReady, setLocationReady] = useState(false);

  const columnWidth = (Math.min(width, 600) - spacing.screen * 2 - spacing.md) / 2;

  // Get user's location on mount
  useEffect(() => {
    getUserLocation();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Fetch items when search or location changes (only after location is resolved,
  // otherwise we'd briefly show menus from every city)
  useEffect(() => {
    if (!locationReady) return;
    fetchItems();
  }, [debouncedSearch, userLocation, locationReady, vegOnly, category]);

  // Opened on one category from Home: load the others once so their chips are there to switch to
  useEffect(() => {
    if (!route.params?.category || !userLocation) return;
    api.user
      .getMenuItems({ lat: userLocation.lat, lng: userLocation.lng, ...(locationName ? { city: locationName } : {}) })
      .then((res) => addCategories(res.products || []))
      .catch((e: any) => console.log('Categories error:', e));
  }, [userLocation]);

  const addCategories = (products: any[]) =>
    setCategories((prev) => Array.from(new Set([...prev, ...products.map((p) => p.category).filter(Boolean)])));

  const getUserLocation = async () => {
    try {
      // 1. Same "Deliver to" location the Home screen uses
      const savedCoords = await AsyncStorage.getItem(LOCATION_COORDS_KEY);
      const savedName = await AsyncStorage.getItem(LOCATION_NAME_KEY);
      if (savedCoords) {
        const parsed = JSON.parse(savedCoords);
        if (parsed?.lat && parsed?.lng) {
          setUserLocation({ lat: Number(parsed.lat), lng: Number(parsed.lng) });
          if (savedName) setLocationName(savedName);
          return;
        }
      }

      // 2. Fallback: device GPS
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        return;
      }

      // Try last known location first (faster)
      let location = await Location.getLastKnownPositionAsync({});
      if (!location) {
        location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      }
      if (location) {
        setUserLocation({ lat: location.coords.latitude, lng: location.coords.longitude });
      }
    } catch (err) {
      console.error('Error getting location:', err);
    } finally {
      setLocationReady(true);
    }
  };

  const fetchItems = async () => {
    // Only the newest request may update the list
    const id = ++requestId.current;
    try {
      if (!userLocation?.lat || !userLocation?.lng) {
        return;
      }
      setError(null);
      const params: any = {
        lat: userLocation.lat,
        lng: userLocation.lng,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (locationName) params.city = locationName;
      if (vegOnly) params.isVeg = 'true';
      if (category) params.category = category;

      const res = await api.user.getMenuItems(params);
      if (id !== requestId.current) return;
      if (res.success) {
        const products = res.products || [];
        setItems(products);
        addCategories(products);
      }
    } catch (err: any) {
      if (id !== requestId.current) return;
      console.error('Error fetching menu items:', err);
      setError('We could not load menus. Check your connection and try again.');
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  // Filter what is already on screen right away; the request above then fills in the rest
  const visibleItems = useMemo(
    () => items.filter((i) => (!vegOnly || i.isVeg) && (!category || i.category === category)),
    [items, vegOnly, category],
  );
  const hasFilters = vegOnly || !!category;

  /** Skeleton instead of an empty flash when nothing on screen matches the new filters yet */
  const applyFilters = (nextVeg: boolean, nextCategory: string | null) => {
    if (nextVeg === vegOnly && nextCategory === category) return;
    setVegOnly(nextVeg);
    setCategory(nextCategory);
    if (!items.some((i) => (!nextVeg || i.isVeg) && (!nextCategory || i.category === nextCategory))) setLoading(true);
  };

  const clearAll = () => {
    if (!debouncedSearch && !hasFilters) return;
    setLoading(true);
    setSearch('');
    setDebouncedSearch('');
    setVegOnly(false);
    setCategory(null);
  };

  const handleAddToCart = (item: any) => {
    const rawSeller = item.sellerId;
    const sellerId = (typeof rawSeller === 'object' ? rawSeller?._id : rawSeller) || '';
    const sellerName = (typeof rawSeller === 'object' ? rawSeller?.businessName : '') || 'Restaurant';
    addToCart({
      id: item._id,
      name: item.name,
      price: item.sellingPrice || item.price || 0,
      discountPrice: item.discountPrice,
      image: item.image,
      sellerId,
      sellerName,
      isVeg: item.isVeg || false,
      description: item.description,
    });
  };

  const openSeller = (item: any) => {
    const seller = typeof item.sellerId === 'object' ? item.sellerId : null;
    const id = seller?._id || item.sellerId;
    if (id) navigation.navigate('Restaurant', { sellerId: id, sellerName: seller?.businessName || '' });
  };

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.skeletonGrid}>
          {Array.from({ length: 4 }).map((_, i) => (
            <View key={i} style={{ width: columnWidth, gap: spacing.sm }}>
              <Skeleton height={columnWidth * 0.75} radius={radius.lg} />
              <Skeleton width="80%" />
              <Skeleton width="40%" />
            </View>
          ))}
        </View>
      );
    }
    if (locationReady && !userLocation) {
      return (
        <EmptyState
          icon="location-outline"
          title="Location needed"
          subtitle={`Allow location access so we can show dishes from kitchens within ${SERVICE_RADIUS_KM} km.`}
          actionText="Use my location"
          onAction={() => { setLoading(true); setLocationReady(false); getUserLocation(); }}
        />
      );
    }
    if (error && items.length === 0) {
      return <ErrorState message={error} onRetry={() => { setLoading(true); fetchItems(); }} />;
    }
    return (
      <FlatList
        data={visibleItems}
        renderItem={({ item }) => {
          const qty = getItemQuantity(item._id);
          return (
            <FoodCard
              item={item}
              width={columnWidth}
              quantity={qty}
              onAdd={() => handleAddToCart(item)}
              onIncrement={() => updateQuantity(item._id, qty + 1)}
              onDecrement={() => updateQuantity(item._id, qty - 1)}
              onPress={() => openSeller(item)}
            />
          );
        }}
        keyExtractor={(item) => item._id}
        numColumns={2}
        columnWrapperStyle={{ gap: spacing.md }}
        contentContainerStyle={[styles.listContent, { paddingBottom: bottomClearance }]}
        keyboardDismissMode="on-drag"
        onRefresh={() => {
          setRefreshing(true);
          fetchItems();
        }}
        refreshing={refreshing}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          debouncedSearch || hasFilters ? (
            <EmptyState
              icon="search-outline"
              title={debouncedSearch ? `No dishes match "${debouncedSearch}"` : 'No dishes match these filters'}
              subtitle="Try a different name or clear your filters."
              actionText="Clear all"
              onAction={clearAll}
            />
          ) : (
            <EmptyState
              icon="restaurant-outline"
              title="No dishes nearby yet"
              subtitle={`Kitchens within ${SERVICE_RADIUS_KM} km of you have not published dishes yet.`}
            />
          )
        }
      />
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="All menus" subtitle={locationName ? `Within ${SERVICE_RADIUS_KM} km of ${locationName}` : `Within ${SERVICE_RADIUS_KM} km of you`} />
      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={colors.primary} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search dishes"
              placeholderTextColor={colors.textSecondary}
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
              accessibilityLabel="Search dishes"
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={styles.vegToggle}>
            <View style={styles.vegLabel}>
              <VegIndicator isVeg size={12} />
              <Text style={styles.vegText}>Veg</Text>
            </View>
            <Switch
              value={vegOnly}
              onValueChange={(v) => applyFilters(v, category)}
              trackColor={{ false: colors.muted, true: colors.success }}
              thumbColor={colors.white}
              ios_backgroundColor={colors.muted}
              {...(Platform.OS === 'web' ? { activeThumbColor: colors.white } : null)}
              accessibilityLabel="Show vegetarian dishes only"
            />
          </View>
        </View>
        {categories.length > 1 || category ? (
          <ChipRow>
            <Chip label="All" selected={!category} onPress={() => applyFilters(vegOnly, null)} />
            {categories.map((c) => (
              <Chip key={c} label={c} selected={category === c} onPress={() => applyFilters(vegOnly, category === c ? null : c)} />
            ))}
          </ChipRow>
        ) : null}
      </View>
      <View style={styles.body}>{renderContent()}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  controls: {
    paddingVertical: spacing.md,
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.screen },
  searchBar: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.md + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputFill,
  },
  searchInput: { flex: 1, minWidth: 0, height: '100%', fontSize: 15, fontFamily: fonts.medium, color: colors.text, paddingVertical: 0 },
  vegToggle: { alignItems: 'center', gap: 2 },
  vegLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  vegText: { ...type.caption, fontFamily: fonts.bold, color: colors.successStrong },
  listContent: { padding: spacing.screen, gap: spacing.md },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.screen },
});
