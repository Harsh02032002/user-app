import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Platform, RefreshControl, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Location from 'expo-location';
import { useCart } from '../../context/CartContext';
import { getImageUrl, getSubscriptionPlanImage } from '../../config/api';
import { SERVICE_RADIUS_KM } from '../../config/serviceArea';
import { api } from '../../services/api';
import { LOCATION_COORDS_KEY, LOCATION_NAME_KEY } from '../../utils/location';
import { matchesKitchenType } from '../../utils/kitchenType';
import { AppHeader } from '../../components/common/AppHeader';
import { useBottomBarClearance } from '../../components/common/FloatingCartBar';
import { Chip, ChipRow, EmptyState, ErrorState, SegmentedControl, Skeleton } from '../../components/common';
import { FoodCard, FoodItemData, SellerCard, SellerCardData, getFoodPricing } from '../../components/cards';
import { RootStackParamList } from '../../navigation/RootNavigator';
import { colors, elevation, fonts, formatPrice, radius, spacing, surfaces, type } from '../../theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type IconName = React.ComponentProps<typeof Ionicons>['name'];
type KitchenType = 'all' | 'home_chef' | 'restaurant';
type QuickFilter = 'veg' | 'rated' | 'budget';

interface SubscriptionPlan {
  _id: string;
  plan_name: string;
  description?: string;
  total_amount: number;
  total_days: number;
  per_day_value?: number;
  badge?: string;
}

interface PromoBanner {
  _id: string;
  title?: string;
  subtitle?: string;
  image?: string;
  color?: string;
}

const TYPE_KEY = 'preferredFoodType';
const BUDGET_MAX = 199;
const MIN_RATING = 4;
/** Page size of GET /user/menu: a full page means some dishes may not be loaded */
const MENU_PAGE_SIZE = 50;
const DISH_RAIL_LIMIT = 12;
/** Stop showing skeletons and offer a retry when GPS never answers */
const LOCATION_TIMEOUT_MS = 12000;
const DISH_CARD_WIDTH = 172;

const KITCHEN_TYPES: { key: KitchenType; label: string; icon: IconName }[] = [
  { key: 'all', label: 'All', icon: 'grid' },
  { key: 'home_chef', label: 'Home Chefs', icon: 'home' },
  { key: 'restaurant', label: 'Restaurants', icon: 'restaurant' },
];

const QUICK_FILTERS: { key: QuickFilter; label: string; icon: IconName }[] = [
  { key: 'veg', label: 'Pure Veg', icon: 'leaf' },
  { key: 'rated', label: 'Rating 4.0+', icon: 'star' },
  { key: 'budget', label: `Under ₹${BUDGET_MAX}`, icon: 'pricetag' },
];

const HOW_IT_WORKS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'restaurant-outline', title: 'Choose', text: 'Pick a home chef or restaurant' },
  { icon: 'bag-check-outline', title: 'Order', text: 'Add dishes and pay your way' },
  { icon: 'bicycle-outline', title: 'Enjoy', text: 'Track it live to your door' },
];

const isKitchenType = (v: string | null): v is KitchenType => v === 'all' || v === 'home_chef' || v === 'restaurant';
const sellerIdOf = (item: FoodItemData): string => (typeof item.sellerId === 'object' ? item.sellerId?._id : item.sellerId) || '';

export function HomeScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { width } = useWindowDimensions();
  const { addToCart, getItemQuantity, updateQuantity } = useCart();
  const bottomClearance = useBottomBarClearance();

  const [selectedType, setSelectedTypeState] = useState<KitchenType>('all');
  const [filters, setFilters] = useState<QuickFilter[]>([]);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationName, setLocationName] = useState('');
  const [locationFailed, setLocationFailed] = useState(false);

  const [allSellers, setAllSellers] = useState<SellerCardData[]>([]);
  const [allMenuItems, setAllMenuItems] = useState<FoodItemData[]>([]);
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>([]);
  const [promoBanners, setPromoBanners] = useState<PromoBanner[]>([]);

  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const requestId = useRef(0);
  const askedForGps = useRef(false);

  const setSelectedType = (next: KitchenType) => {
    setSelectedTypeState(next);
    AsyncStorage.setItem(TYPE_KEY, next).catch((e) => console.error('Error saving type:', e));
  };

  const toggleFilter = (key: QuickFilter) =>
    setFilters((prev) => (prev.includes(key) ? prev.filter((f) => f !== key) : [...prev, key]));

  // ─── Location ───────────────────────────────────────────────────────

  const locateWithGps = useCallback(async () => {
    setLocationFailed(false);
    const timeout = setTimeout(() => setLocationFailed(true), LOCATION_TIMEOUT_MS);
    try {
      const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationFailed(true);
        return { blocked: !canAskAgain };
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = loc.coords.latitude;
      const lng = loc.coords.longitude;
      setUserLocation({ lat, lng });
      const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      if (geo[0]) {
        const name = geo[0].city || geo[0].subregion || 'Your Location';
        setLocationName(name);
        await AsyncStorage.setItem(LOCATION_COORDS_KEY, JSON.stringify({ lat, lng }));
        await AsyncStorage.setItem(LOCATION_NAME_KEY, name);
      }
    } catch (e) {
      console.log('[HomeScreen] Location error:', e);
      setLocationFailed(true);
    } finally {
      clearTimeout(timeout);
    }
    return { blocked: false };
  }, []);

  const retryLocation = async () => {
    const { blocked } = await locateWithGps();
    // The OS no longer shows its prompt once permission is permanently denied
    if (blocked && Platform.OS !== 'web') Linking.openSettings().catch(() => {});
  };

  // The landing screen and the header both save a location and kitchen type: pick those up on every visit
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [savedType, savedCoords, savedName] = await Promise.all([
            AsyncStorage.getItem(TYPE_KEY),
            AsyncStorage.getItem(LOCATION_COORDS_KEY),
            AsyncStorage.getItem(LOCATION_NAME_KEY),
          ]);
          if (!active) return;
          if (isKitchenType(savedType)) setSelectedTypeState(savedType);
          const parsed = savedCoords ? JSON.parse(savedCoords) : null;
          if (parsed?.lat && parsed?.lng) {
            const next = { lat: Number(parsed.lat), lng: Number(parsed.lng) };
            // GPS jitter of a few metres must not reload the feed
            setUserLocation((prev) =>
              prev && Math.abs(prev.lat - next.lat) < 0.001 && Math.abs(prev.lng - next.lng) < 0.001 ? prev : next,
            );
            if (savedName) setLocationName(savedName);
            return;
          }
        } catch (e) {
          console.log('[HomeScreen] Could not read saved preferences:', e);
        }
        if (active && !askedForGps.current) {
          askedForGps.current = true;
          locateWithGps();
        }
      })();
      return () => {
        active = false;
      };
    }, [locateWithGps]),
  );

  // ─── Data ───────────────────────────────────────────────────────────

  // Read through a ref: a renamed place at the same coordinates is not a reason to refetch
  const locationNameRef = useRef(locationName);
  useEffect(() => { locationNameRef.current = locationName; }, [locationName]);

  const fetchFeed = useCallback(async () => {
    // Strictly location-wise: never fetch unconstrained sellers from distant cities
    if (!userLocation) return;
    const id = ++requestId.current;
    const isCurrent = () => id === requestId.current;
    const params = {
      lat: userLocation.lat,
      lng: userLocation.lng,
      city: locationNameRef.current,
      type: selectedType !== 'all' ? selectedType : undefined,
    };
    setFeedLoading(true);
    setFeedError(null);
    try {
      const { sellers } = await api.user.getNearbySellers(params);
      if (!isCurrent()) return;
      // No nearby sellers -> keep the menu strictly empty (never show distant food)
      const menu = sellers.length
        // These kitchens already match the chosen type, so don't filter their dishes by it again
        ? await api.user.getMenuItems({ ...params, type: undefined, sellerIds: sellers.map((s: SellerCardData) => s._id).join(',') }).catch((e: any) => {
            console.log('[HomeScreen] Menu error:', e);
            return null;
          })
        : null;
      if (!isCurrent()) return;
      setAllSellers(sellers);
      setAllMenuItems(menu?.products || []);
    } catch (e: any) {
      if (!isCurrent()) return;
      console.log('[HomeScreen] Nearby sellers failed:', e);
      setAllSellers([]);
      setAllMenuItems([]);
      setFeedError('We could not load kitchens near you. Check your connection and try again.');
    } finally {
      if (isCurrent()) setFeedLoading(false);
    }
  }, [selectedType, userLocation]);

  const fetchPromos = useCallback(async () => {
    const [plansData, bannersData] = await Promise.all([
      api.user.getSubscriptionPlans().catch((e: any) => { console.log('Plans error:', e); return null; }),
      api.user.getActiveBanners().catch((e: any) => { console.log('Banners error:', e); return null; }),
    ]);
    const plans = plansData?.plans || plansData;
    const banners = bannersData?.banners || bannersData;
    if (Array.isArray(plans)) setSubscriptionPlans(plans);
    if (Array.isArray(banners)) setPromoBanners(banners);
  }, []);

  useEffect(() => { fetchFeed(); }, [fetchFeed]);
  useEffect(() => { fetchPromos(); }, [fetchPromos]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchFeed(), fetchPromos()]);
    setRefreshing(false);
  }, [fetchFeed, fetchPromos]);

  // ─── Derived lists ──────────────────────────────────────────────────

  const dishesOfType = useMemo(() => {
    if (selectedType === 'all') return allMenuItems;
    const typeById = new Map(allSellers.map((s) => [s._id, s.type]));
    return allMenuItems.filter((item) => matchesKitchenType(item.sellerId?.type || typeById.get(sellerIdOf(item)), selectedType));
  }, [allMenuItems, allSellers, selectedType]);

  const dishes = useMemo(
    () =>
      dishesOfType.filter(
        (item) =>
          (!filters.includes('veg') || item.isVeg) &&
          (!filters.includes('rated') || Number(item.rating || 0) >= MIN_RATING) &&
          (!filters.includes('budget') || getFoodPricing(item).final <= BUDGET_MAX),
      ),
    [dishesOfType, filters],
  );

  const sellers = useMemo(() => {
    const ofType = allSellers.filter((s) => matchesKitchenType(s.type, selectedType) && (!filters.includes('rated') || Number(s.rating || 0) >= MIN_RATING));
    // Veg and price describe dishes, so keep kitchens serving a match. With a partial menu we can't tell: keep them all.
    if (!(filters.includes('veg') || filters.includes('budget')) || allMenuItems.length >= MENU_PAGE_SIZE) return ofType;
    const serving = new Set(
      dishesOfType
        .filter((d) => (!filters.includes('veg') || d.isVeg) && (!filters.includes('budget') || getFoodPricing(d).final <= BUDGET_MAX))
        .map(sellerIdOf),
    );
    return ofType.filter((s) => serving.has(s._id));
  }, [allSellers, allMenuItems.length, dishesOfType, filters, selectedType]);

  /** One circle per category on nearby menus, pictured by the first dish that has a photo */
  const cravings = useMemo(() => {
    const byName = new Map<string, string>();
    for (const item of dishesOfType) {
      const name = item.category?.trim();
      if (name && !byName.get(name)) byName.set(name, item.image || '');
    }
    return Array.from(byName, ([name, image]) => ({ name, image: getImageUrl(image) }));
  }, [dishesOfType]);

  // ─── Actions ────────────────────────────────────────────────────────

  const openSeller = (sellerId: string, sellerName?: string) => {
    if (sellerId) navigation.navigate('Restaurant', { sellerId, sellerName: sellerName || '' });
  };

  const handleAdd = (item: FoodItemData) =>
    addToCart({
      id: item._id,
      name: item.name,
      price: item.sellingPrice || item.price || 0,
      discountPrice: item.discountPrice,
      image: item.image || '',
      sellerId: sellerIdOf(item),
      sellerName: item.sellerId?.businessName || 'Restaurant',
      isVeg: item.isVeg || false,
      description: item.description,
    });

  // ─── Render ─────────────────────────────────────────────────────────

  const locationState = userLocation ? 'ready' : locationFailed ? 'unavailable' : 'resolving';
  const waiting = locationState === 'resolving' || (locationState === 'ready' && feedLoading);
  const showDishSkeleton = waiting && dishesOfType.length === 0;
  const showSellerSkeleton = waiting && allSellers.every((s) => !matchesKitchenType(s.type, selectedType));
  const typeNoun = selectedType === 'home_chef' ? 'Home chefs' : selectedType === 'restaurant' ? 'Restaurants' : 'Kitchens';
  const place = locationName.split(',')[0];

  const header = (
    <View>
      <View style={styles.controls}>
        <SegmentedControl options={KITCHEN_TYPES} value={selectedType} onChange={setSelectedType} />
      </View>
      <ChipRow>
        {QUICK_FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} icon={f.icon} selected={filters.includes(f.key)} onPress={() => toggleFilter(f.key)} />
        ))}
      </ChipRow>

      {promoBanners.length > 0 ? <PromoCarousel banners={promoBanners} screenWidth={width} /> : null}

      {showDishSkeleton ? (
        <DiscoverySkeleton />
      ) : (
        <>
          {cravings.length > 0 ? (
            <View style={styles.section}>
              <SectionTitle title="What's on your mind?" />
              <FlatList
                horizontal
                data={cravings}
                keyExtractor={(c) => c.name}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.cravingRail}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.craving}
                    activeOpacity={0.8}
                    onPress={() => navigation.navigate('AllMenus', { category: item.name })}
                    accessibilityRole="button"
                    accessibilityLabel={`Browse ${item.name}`}
                  >
                    <View style={styles.cravingImage}>
                      <Ionicons name="restaurant-outline" size={26} color={colors.primary} />
                      {item.image ? <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
                    </View>
                    <Text style={styles.cravingLabel} numberOfLines={2}>{item.name}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          ) : null}

          {dishes.length > 0 ? (
            <View style={styles.section}>
              <SectionTitle title="Fresh on the menu" actionLabel="See all" onAction={() => navigation.navigate('AllMenus')} />
              <FlatList
                horizontal
                data={dishes.slice(0, DISH_RAIL_LIMIT)}
                keyExtractor={(item) => item._id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.rail}
                renderItem={({ item }) => {
                  const qty = getItemQuantity(item._id);
                  return (
                    <FoodCard
                      item={item}
                      width={DISH_CARD_WIDTH}
                      quantity={qty}
                      onAdd={() => handleAdd(item)}
                      onIncrement={() => updateQuantity(item._id, qty + 1)}
                      onDecrement={() => updateQuantity(item._id, qty - 1)}
                      onPress={() => openSeller(sellerIdOf(item), item.sellerId?.businessName)}
                    />
                  );
                }}
              />
            </View>
          ) : null}
        </>
      )}

      <SubscriptionSpotlight
        plans={subscriptionPlans}
        onPlan={(planId) => navigation.navigate('SubscriptionPlans', { planId })}
        onSeeAll={() => navigation.navigate('AllPlans')}
      />

      <View style={styles.sellersHeading}>
        <SectionTitle
          title={`${typeNoun} near you`}
          subtitle={sellers.length > 0 ? `${sellers.length} delivering ${place ? `to ${place}` : `within ${SERVICE_RADIUS_KM} km`}` : undefined}
        />
      </View>
    </View>
  );

  const emptySellers = showSellerSkeleton ? (
    <SellerSkeleton />
  ) : locationState === 'unavailable' ? (
    <EmptyState
      icon="location-outline"
      title="Where should we deliver?"
      subtitle={`Share your location to see kitchens within ${SERVICE_RADIUS_KM} km.`}
      actionText="Use my location"
      onAction={retryLocation}
      style={styles.emptyCard}
    />
  ) : feedError ? (
    <ErrorState message={feedError} onRetry={fetchFeed} style={styles.emptyCard} />
  ) : filters.length > 0 ? (
    <EmptyState
      icon="funnel-outline"
      title="No matches for these filters"
      subtitle="Remove a filter to see more kitchens."
      actionText="Clear filters"
      onAction={() => setFilters([])}
      style={styles.emptyCard}
    />
  ) : (
    <EmptyState
      icon="storefront-outline"
      title={`No ${typeNoun.toLowerCase()} here yet`}
      subtitle={`Nobody is delivering within ${SERVICE_RADIUS_KM} km${place ? ` of ${place}` : ''} right now.`}
      actionText={selectedType !== 'all' ? 'Show all kitchens' : undefined}
      onAction={selectedType !== 'all' ? () => setSelectedType('all') : undefined}
      style={styles.emptyCard}
    />
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <AppHeader showSearch />
      <FlatList
        style={styles.feed}
        data={sellers}
        keyExtractor={(s) => s._id}
        renderItem={({ item }) => <SellerCard seller={item} onPress={() => openSeller(item._id, item.businessName)} style={styles.sellerCard} />}
        ListHeaderComponent={header}
        ListEmptyComponent={emptySellers}
        ListFooterComponent={<HowItWorks />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomClearance }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} />}
      />
    </SafeAreaView>
  );
}

// ─── Sections ─────────────────────────────────────────────────────────

const SectionTitle: React.FC<{ title: string; subtitle?: string; actionLabel?: string; onAction?: () => void }> = ({ title, subtitle, actionLabel, onAction }) => (
  <View style={styles.sectionTitleRow}>
    <View style={{ flex: 1 }}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
    </View>
    {actionLabel && onAction ? (
      <TouchableOpacity style={styles.sectionAction} onPress={onAction} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text style={styles.sectionActionText}>{actionLabel}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.primary} />
      </TouchableOpacity>
    ) : null}
  </View>
);

const PromoCarousel: React.FC<{ banners: PromoBanner[]; screenWidth: number }> = ({ banners, screenWidth }) => {
  const [index, setIndex] = useState(0);
  // Leave a sliver of the next banner visible when there is one
  const bannerWidth = screenWidth - spacing.screen * 2 - (banners.length > 1 ? spacing.md : 0);
  const step = bannerWidth + spacing.md;
  return (
    <View style={styles.promoSection}>
      <FlatList
        horizontal
        data={banners}
        keyExtractor={(b) => b._id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={styles.rail}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          const atEnd = contentOffset.x + layoutMeasurement.width >= contentSize.width - 4;
          const next = atEnd ? banners.length - 1 : Math.round(contentOffset.x / step);
          setIndex(Math.max(0, Math.min(banners.length - 1, next)));
        }}
        renderItem={({ item }) => (
          <View style={[styles.promo, { width: bannerWidth, backgroundColor: item.color || colors.inkSurface }]} accessible accessibilityLabel={[item.title, item.subtitle].filter(Boolean).join('. ') || 'Offer'}>
            {item.image ? <Image source={{ uri: getImageUrl(item.image) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
            {item.title || item.subtitle ? (
              <LinearGradient
                colors={['rgba(48,37,29,0.82)', 'rgba(48,37,29,0.45)', 'rgba(48,37,29,0)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.promoScrim}
              >
                {item.title ? <Text style={styles.promoTitle} numberOfLines={2}>{item.title}</Text> : null}
                {item.subtitle ? <Text style={styles.promoSubtitle} numberOfLines={2}>{item.subtitle}</Text> : null}
              </LinearGradient>
            ) : null}
          </View>
        )}
      />
      {banners.length > 1 ? (
        <View style={styles.dots} accessibilityLabel={`Offer ${index + 1} of ${banners.length}`}>
          {banners.map((b, i) => <View key={b._id} style={[styles.dot, i === index && styles.dotActive]} />)}
        </View>
      ) : null}
    </View>
  );
};

const SubscriptionSpotlight: React.FC<{ plans: SubscriptionPlan[]; onPlan: (id: string) => void; onSeeAll: () => void }> = ({ plans, onPlan, onSeeAll }) => (
  <View style={styles.spotlight}>
    <View style={styles.spotlightHead}>
      <View style={{ flex: 1 }}>
        <Text style={styles.spotlightTitle} accessibilityRole="header">Your daily dabba, sorted</Text>
        <Text style={styles.spotlightText}>Subscribe once and get home-style meals every day.</Text>
      </View>
      <View style={styles.spotlightIcon}>
        <Ionicons name="calendar" size={22} color={colors.warning} />
      </View>
    </View>
    {plans.length > 0 ? (
      <FlatList
        horizontal
        data={plans}
        keyExtractor={(p) => p._id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.planRail}
        renderItem={({ item }) => {
          const perDay = item.per_day_value || (item.total_days ? Math.round(item.total_amount / item.total_days) : 0);
          return (
            <TouchableOpacity
              style={styles.plan}
              activeOpacity={0.9}
              onPress={() => onPlan(item._id)}
              accessibilityRole="button"
              accessibilityLabel={`${item.plan_name}, ${formatPrice(item.total_amount)} for ${item.total_days} days`}
            >
              <View style={styles.planImage}>
                <Image source={getSubscriptionPlanImage(item)} style={StyleSheet.absoluteFill} contentFit="cover" />
                {item.badge ? <Text style={styles.planBadge} numberOfLines={1}>{item.badge}</Text> : null}
              </View>
              <View style={styles.planBody}>
                <Text style={type.subheading} numberOfLines={1}>{item.plan_name}</Text>
                <View style={styles.planPriceRow}>
                  <Text style={type.price}>{formatPrice(item.total_amount)}</Text>
                  <Text style={type.caption}>/ {item.total_days} days</Text>
                </View>
                {perDay ? <Text style={styles.planPerDay}>{formatPrice(perDay)} a day</Text> : null}
              </View>
            </TouchableOpacity>
          );
        }}
      />
    ) : null}
    <TouchableOpacity style={styles.spotlightCta} onPress={onSeeAll} activeOpacity={0.85} accessibilityRole="button">
      <Text style={styles.spotlightCtaText}>View all plans</Text>
      <Ionicons name="arrow-forward" size={16} color={colors.text} />
    </TouchableOpacity>
  </View>
);

const HowItWorks = () => (
  <View style={styles.how}>
    <Text style={styles.howTitle} accessibilityRole="header">How it works</Text>
    <View style={styles.howRow}>
      {HOW_IT_WORKS.map((s) => (
        <View key={s.title} style={styles.howStep}>
          <View style={styles.howIcon}>
            <Ionicons name={s.icon} size={20} color={colors.primary} />
          </View>
          <Text style={type.label}>{s.title}</Text>
          <Text style={styles.howText}>{s.text}</Text>
        </View>
      ))}
    </View>
  </View>
);

// ─── Skeletons ────────────────────────────────────────────────────────

const DiscoverySkeleton = () => (
  <View accessibilityLabel="Loading dishes near you" style={{ overflow: 'hidden' }}>
    <View style={styles.section}>
      <Skeleton width={190} height={22} style={{ marginHorizontal: spacing.screen, marginBottom: spacing.md }} />
      <View style={[styles.rail, { flexDirection: 'row' }]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.craving, { gap: spacing.sm }]}>
            <Skeleton width={72} height={72} radius={36} />
            <Skeleton width={52} height={10} />
          </View>
        ))}
      </View>
    </View>
    <View style={styles.section}>
      <Skeleton width={170} height={22} style={{ marginHorizontal: spacing.screen, marginBottom: spacing.md }} />
      <View style={[styles.rail, { flexDirection: 'row' }]}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: DISH_CARD_WIDTH, gap: spacing.sm }}>
            <Skeleton height={DISH_CARD_WIDTH * 0.75} radius={radius.lg} />
            <Skeleton width="80%" />
            <Skeleton width="45%" height={12} />
          </View>
        ))}
      </View>
    </View>
  </View>
);

const SellerSkeleton = () => (
  <View accessibilityLabel="Loading kitchens near you" style={{ paddingHorizontal: spacing.screen, gap: spacing.lg }}>
    {[0, 1].map((i) => (
      <View key={i} style={styles.sellerSkeleton}>
        <Skeleton height={180} radius={0} />
        <View style={{ padding: spacing.lg, gap: spacing.sm }}>
          <Skeleton width="65%" height={16} />
          <Skeleton width="40%" height={12} />
        </View>
      </View>
    ))}
  </View>
);

const styles = StyleSheet.create({
  // Header colour continues behind the status bar; the feed paints the canvas
  container: { flex: 1, backgroundColor: colors.surface },
  feed: { flex: 1, backgroundColor: colors.canvas },
  controls: { paddingHorizontal: spacing.screen, paddingTop: spacing.lg, paddingBottom: spacing.md },

  section: { marginTop: spacing.section },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.screen, marginBottom: spacing.md },
  sectionTitle: { ...type.title, fontSize: 20, lineHeight: 26 },
  sectionSubtitle: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionActionText: { ...type.label, color: colors.primary },
  // Vertical padding keeps card shadows from being clipped by the rail
  rail: { paddingHorizontal: spacing.screen, paddingVertical: spacing.xs, gap: spacing.md },

  promoSection: { marginTop: spacing.lg },
  promo: { height: 156, borderRadius: radius.xl, overflow: 'hidden' },
  promoScrim: { ...StyleSheet.absoluteFill, justifyContent: 'center', paddingLeft: spacing.xl, paddingRight: '35%' },
  promoTitle: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 28, color: colors.white },
  promoSubtitle: { ...type.small, color: 'rgba(255,255,255,0.9)', marginTop: spacing.xs },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.sm + 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.muted },
  dotActive: { width: 18, backgroundColor: colors.primary },

  cravingRail: { paddingHorizontal: spacing.screen - spacing.xs, gap: spacing.sm },
  craving: { width: 80, alignItems: 'center' },
  cravingImage: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  cravingLabel: { ...type.caption, fontFamily: fonts.semiBold, color: colors.text, textAlign: 'center', marginTop: spacing.sm },

  spotlight: {
    marginTop: spacing.section,
    marginHorizontal: spacing.screen,
    paddingVertical: spacing.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.inkSurface,
    overflow: 'hidden',
  },
  spotlightHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  spotlightTitle: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 28, color: colors.textOnInk },
  spotlightText: { ...type.small, color: colors.textOnInkMuted, marginTop: spacing.xs },
  spotlightIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(249,247,240,0.1)', alignItems: 'center', justifyContent: 'center' },
  planRail: { paddingHorizontal: spacing.xl, gap: spacing.md, paddingTop: spacing.lg },
  plan: { width: 196, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  planImage: { height: 92, backgroundColor: colors.surfaceMuted },
  planBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    maxWidth: 170,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    backgroundColor: colors.primary,
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.white,
  },
  planBody: { padding: spacing.md, gap: 2 },
  planPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  planPerDay: { ...type.caption, fontFamily: fonts.semiBold, color: colors.successStrong },
  spotlightCta: {
    height: 46,
    marginTop: spacing.lg,
    marginHorizontal: spacing.xl,
    borderRadius: radius.md + 2,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  spotlightCtaText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.text },

  sellersHeading: { marginTop: spacing.section },
  sellerCard: { marginHorizontal: spacing.screen, marginBottom: spacing.lg },
  sellerSkeleton: { ...surfaces.flat, ...elevation.none, overflow: 'hidden' },
  emptyCard: { ...surfaces.flat, marginHorizontal: spacing.screen, paddingVertical: spacing.xxxl },

  how: { ...surfaces.flat, marginTop: spacing.lg, marginHorizontal: spacing.screen, padding: spacing.lg },
  howTitle: { ...type.title, fontSize: 18, lineHeight: 24, marginBottom: spacing.lg },
  howRow: { flexDirection: 'row', gap: spacing.md },
  howStep: { flex: 1, alignItems: 'center' },
  howIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  howText: { ...type.caption, textAlign: 'center', marginTop: 2 },
});
