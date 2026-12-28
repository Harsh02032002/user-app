import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, FlatList, Keyboard, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api, { API_ENDPOINTS } from '../config/api';
import { api as services } from '../services/api';
import { RootStackParamList } from '../navigation/RootNavigator';
import { LOCATION_COORDS_KEY, LOCATION_NAME_KEY } from '../utils/location';
import { useCart } from '../context/CartContext';
import { Chip, Divider, EmptyState, ErrorState, IconButton, SegmentedControl, SkeletonList } from '../components/common';
import { useBottomBarClearance } from '../components/common/FloatingCartBar';
import { FoodRow, SellerCard, SellerCardData } from '../components/cards';
import { colors, radius, spacing, type, fonts } from '../theme';
import { SERVICE_RADIUS_KM } from '../config/serviceArea';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

const RECENT_KEY = 'recent_searches';
const MAX_RECENT = 8;
const SUGGESTIONS = ['Thali', 'Paratha', 'Paneer', 'Dal', 'Biryani', 'South Indian', 'Desserts'];

interface SearchResult {
  _id: string;
  name: string;
  description?: string;
  image?: string;
  price?: number;
  sellingPrice?: number;
  discountPrice?: number;
  isVeg?: boolean;
  isAvailable?: boolean;
  rating?: number;
  sellerId?: { _id: string; businessName?: string; type?: string; logo?: string; rating?: number } | string;
}

type ResultTab = 'dishes' | 'kitchens';

const sellerOf = (item: SearchResult) =>
  typeof item.sellerId === 'object' && item.sellerId ? item.sellerId : { _id: (item.sellerId as string) || '', businessName: '' };

export default function SearchScreen() {
  const navigation = useNavigation<NavigationProp>();
  const inputRef = useRef<TextInput>(null);
  const { addToCart, getItemQuantity, updateQuantity } = useCart();
  const bottomClearance = useBottomBarClearance(false);

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [searched, setSearched] = useState(false);
  const [tab, setTab] = useState<ResultTab>('dishes');
  const [nearbySellers, setNearbySellers] = useState<SellerCardData[]>([]);
  const requestId = useRef(0);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationName, setLocationName] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 250);
    AsyncStorage.getItem(LOCATION_COORDS_KEY).then(savedCoords => {
      if (savedCoords) {
        try {
          const parsed = JSON.parse(savedCoords);
          if (parsed?.lat && parsed?.lng) {
            setUserLocation({ lat: Number(parsed.lat), lng: Number(parsed.lng) });
          }
        } catch (_) {}
      }
    });
    AsyncStorage.getItem(LOCATION_NAME_KEY).then(name => {
      if (name) setLocationName(name);
    });
    AsyncStorage.getItem(RECENT_KEY).then(saved => {
      try { if (saved) setRecentSearches(JSON.parse(saved)); } catch (_) {}
    });
    return () => clearTimeout(t);
  }, []);

  const rememberSearch = useCallback((term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT);
      AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const clearRecent = () => {
    setRecentSearches([]);
    AsyncStorage.removeItem(RECENT_KEY).catch(() => {});
  };

  // The search API only returns dishes; kitchens are matched against the nearby list
  useEffect(() => {
    if (!userLocation) return;
    let active = true;
    services.user
      .getNearbySellers({ ...userLocation, city: locationName })
      .then((res) => { if (active) setNearbySellers(res.sellers || []); })
      .catch((e) => console.log('Nearby kitchens error:', e));
    return () => { active = false; };
  }, [userLocation, locationName]);

  const searchItems = useCallback(async (term: string) => {
    // Only the newest request may update the list: slow answers to earlier keystrokes are dropped
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      let url = `${API_ENDPOINTS.SEARCH}?q=${encodeURIComponent(term)}`;
      if (userLocation?.lat && userLocation?.lng) {
        url += `&lat=${userLocation.lat}&lng=${userLocation.lng}`;
      }
      if (locationName) {
        url += `&city=${encodeURIComponent(locationName)}`;
      }
      const response = await api.get(url);
      if (id !== requestId.current) return;
      const dishes = response.data.data || response.data.products || [];
      setResults(dishes);
      setTotal(Math.max(Number(response.data.total) || 0, dishes.length));
      setSearched(true);
    } catch (err: any) {
      if (id !== requestId.current) return;
      console.error('Search error:', err);
      setError('We could not search right now. Check your connection and try again.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [userLocation, locationName]);

  useEffect(() => {
    const debounce = setTimeout(() => {
      if (query.trim().length >= 2) {
        searchItems(query.trim());
      } else {
        requestId.current++;
        setLoading(false);
        setResults([]);
        setSearched(false);
        setError(null);
      }
    }, 300);
    return () => clearTimeout(debounce);
  }, [query, searchItems]);

  const openSeller = (sellerId: string, sellerName?: string) => {
    if (!sellerId) return;
    rememberSearch(query);
    Keyboard.dismiss();
    navigation.navigate('Restaurant', { sellerId, sellerName: sellerName || '' });
  };

  /** Kitchens whose name or cuisine matches come first, then kitchens cooking a matching dish */
  const kitchens = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term.length < 2) return [];
    const byName = nearbySellers.filter((s) => [s.businessName, ...(s.cuisines || [])].some((v) => v?.toLowerCase().includes(term)));
    const seen = new Set(byName.map((s) => s._id));
    const byDish: SellerCardData[] = [];
    for (const item of results) {
      const seller = sellerOf(item);
      if (!seller._id || seen.has(seller._id)) continue;
      seen.add(seller._id);
      const full = nearbySellers.find((s) => s._id === seller._id);
      if (full) byDish.push(full);
      else if (seller.businessName) byDish.push({ ...seller, businessName: seller.businessName });
    }
    return [...byName, ...byDish];
  }, [query, nearbySellers, results]);

  const addItem = (item: SearchResult) => {
    const seller = sellerOf(item);
    rememberSearch(query);
    addToCart({
      id: item._id,
      name: item.name,
      price: item.sellingPrice || item.price || 0,
      discountPrice: item.discountPrice,
      image: item.image || '',
      sellerId: seller._id,
      sellerName: seller.businessName || 'Restaurant',
      isVeg: !!item.isVeg,
      description: item.description,
    });
  };

  const renderDish = ({ item }: { item: SearchResult }) => {
    const seller = sellerOf(item);
    const qty = getItemQuantity(item._id);
    return (
      <FoodRow
        item={item}
        quantity={qty}
        onAdd={() => addItem(item)}
        onIncrement={() => updateQuantity(item._id, qty + 1)}
        onDecrement={() => updateQuantity(item._id, qty - 1)}
        onPress={() => openSeller(seller._id, seller.businessName)}
        right={
          seller.businessName ? (
            <View style={styles.sellerLink}>
              <Ionicons name="storefront-outline" size={13} color={colors.textSecondary} />
              <Text style={styles.sellerLinkText} numberOfLines={1}>{seller.businessName}</Text>
              <Ionicons name="chevron-forward" size={13} color={colors.textSecondary} />
            </View>
          ) : null
        }
      />
    );
  };

  const showIdle = query.trim().length < 2;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={{ marginLeft: -spacing.sm }} />
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={colors.primary} />
          <TextInput
            ref={inputRef}
            style={styles.searchInput}
            placeholder="Search dishes or kitchens"
            placeholderTextColor={colors.textSecondary}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            onSubmitEditing={() => rememberSearch(query)}
            autoCorrect={false}
            accessibilityLabel="Search"
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => { setQuery(''); inputRef.current?.focus(); }} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.body}>
        {showIdle ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.idle, { paddingBottom: bottomClearance }]}>
            {recentSearches.length > 0 ? (
              <View style={{ marginBottom: spacing.section }}>
                <View style={styles.idleHeader}>
                  <Text style={styles.idleTitle} accessibilityRole="header">Recent searches</Text>
                  <TouchableOpacity onPress={clearRecent} accessibilityRole="button" accessibilityLabel="Clear recent searches" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                    <Text style={[type.label, { color: colors.primary }]}>Clear</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.tags}>
                  {recentSearches.map((s) => (
                    <Chip key={s} label={s} icon="time-outline" onPress={() => setQuery(s)} />
                  ))}
                </View>
              </View>
            ) : null}
            <Text style={[styles.idleTitle, { marginBottom: spacing.md }]} accessibilityRole="header">Popular searches</Text>
            <View style={styles.tags}>
              {SUGGESTIONS.map((s) => (
                <Chip key={s} label={s} icon="trending-up" onPress={() => setQuery(s)} />
              ))}
            </View>
          </ScrollView>
        ) : (
          <>
            <SegmentedControl
              options={[
                { key: 'dishes', label: searched ? `Dishes (${total})` : 'Dishes' },
                { key: 'kitchens', label: searched ? `Kitchens (${kitchens.length})` : 'Kitchens' },
              ]}
              value={tab}
              onChange={setTab}
              style={styles.tabs}
            />
            {error ? (
              <ErrorState message={error} onRetry={() => searchItems(query.trim())} />
            ) : !searched || (loading && results.length === 0) ? (
              <View style={styles.idle}><SkeletonList count={4} imageSize={88} /></View>
            ) : tab === 'dishes' ? (
              <FlatList
                key="dishes"
                data={results}
                renderItem={renderDish}
                keyExtractor={(item) => item._id}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={[styles.list, { paddingBottom: bottomClearance }]}
                ItemSeparatorComponent={Divider}
                ListHeaderComponent={
                  results.length ? (
                    <Text style={styles.count}>
                      {total > results.length ? `Top ${results.length} of ${total} dishes` : `${total} ${total === 1 ? 'dish' : 'dishes'}`} within {SERVICE_RADIUS_KM} km
                    </Text>
                  ) : null
                }
                ListEmptyComponent={
                  <EmptyState
                    icon="search-outline"
                    title={`No dishes for "${query.trim()}"`}
                    subtitle={kitchens.length ? 'We did find matching kitchens.' : 'Try a broader term like thali or paneer.'}
                    actionText={kitchens.length ? 'See kitchens' : undefined}
                    onAction={kitchens.length ? () => setTab('kitchens') : undefined}
                  />
                }
              />
            ) : (
              <FlatList
                key="kitchens"
                data={kitchens}
                renderItem={({ item }) => <SellerCard seller={item} onPress={() => openSeller(item._id, item.businessName)} />}
                keyExtractor={(item) => item._id}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={[styles.list, { gap: spacing.lg, paddingTop: spacing.xs, paddingBottom: bottomClearance }]}
                ListEmptyComponent={
                  <EmptyState icon="storefront-outline" title={`No kitchens for "${query.trim()}"`} subtitle="Try a kitchen name, a cuisine or a dish." />
                }
              />
            )}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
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
  searchInput: { flex: 1, height: '100%', fontSize: 15, fontFamily: fonts.medium, color: colors.text, paddingVertical: 0 },
  idle: { padding: spacing.screen, paddingTop: spacing.xl },
  idleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  idleTitle: { ...type.title, fontSize: 18, lineHeight: 24 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tabs: { marginHorizontal: spacing.screen, marginVertical: spacing.md },
  list: { paddingHorizontal: spacing.screen },
  count: { ...type.caption, marginTop: spacing.xs },
  sellerLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.sm },
  sellerLinkText: { ...type.caption, fontFamily: fonts.semiBold, flexShrink: 1 },
});
