import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Platform, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { Chip, ChipRow, Divider, EmptyState, ErrorState, Notice, Rating, Skeleton } from '../components/common';
import { useBottomBarClearance } from '../components/common/FloatingCartBar';
import { FoodItemData, FoodRow, SellerTypeBadge } from '../components/cards';
import { DishDetailsSheet } from '../components/DishDetailsSheet';
import { useCart } from '../context/CartContext';
import { api } from '../services/api';
import { getImageUrl } from '../config/api';
import { RootStackParamList } from '../navigation/RootNavigator';
import { LOCATION_COORDS_KEY } from '../utils/location';
import { SERVICE_RADIUS_KM } from '../config/serviceArea';
import { colors, elevation, radius, spacing, surfaces, type } from '../theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteType = RouteProp<RootStackParamList, 'Restaurant'>;

interface SellerAddress {
  area?: string;
  city?: string;
  street?: string;
  fullAddress?: string;
}

interface SellerDetails {
  _id: string;
  shopName?: string;
  businessName?: string;
  description?: string;
  image?: string;
  logo?: string;
  coverImage?: string;
  rating?: number;
  ratingCount?: number;
  cuisines?: string[];
  type?: string;
  address?: SellerAddress | string;
}

/** The menu is one flat list so the filter bar can stick and long menus stay virtualized */
type Row =
  | { kind: 'filters'; key: string }
  | { kind: 'heading'; key: string; title: string; count: number }
  | { kind: 'dish'; key: string; item: FoodItemData; last: boolean };

const ALL = 'All';
const HERO_HEIGHT = 260;
const TOP_BAR_HEIGHT = 56;
/** The backend defaults to 50 dishes a page; a kitchen's own menu should be complete */
const MENU_LIMIT = 200;

const categoryOf = (item: FoodItemData) => item.category?.trim() || 'Other';

const getSellerAddressText = (address?: SellerAddress | string): string => {
  if (!address) return '';
  if (typeof address === 'string') return address;
  return [address.area, address.city].filter(Boolean).join(', ') || address.fullAddress || address.street || '';
};

export default function RestaurantScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { sellerId, sellerName } = useRoute<RouteType>().params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const bottomClearance = useBottomBarClearance(false);
  const { addToCart, updateQuantity, getItemQuantity } = useCart();

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [seller, setSeller] = useState<SellerDetails | null>(null);
  const [menu, setMenu] = useState<FoodItemData[]>([]);
  const [selectedCategory, setSelectedCategory] = useState(ALL);
  const [vegOnly, setVegOnly] = useState(false);
  const [details, setDetails] = useState<FoodItemData | null>(null);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(null);
  const [isNotServiceable, setIsNotServiceable] = useState(false);

  const barHeight = insets.top + TOP_BAR_HEIGHT;
  const collapseAt = HERO_HEIGHT - barHeight;
  const [scrollY] = useState(() => new Animated.Value(0));
  const [collapsed, setCollapsed] = useState(false);
  const requestId = useRef(0);
  const listRef = useRef<FlatList<Row>>(null);
  const scrollOffset = useRef(0);
  const headerHeight = useRef(0);

  /** Changing the filter deep in a long menu starts the new results from their top, right under the stuck bar */
  const applyFilter = (change: () => void) => {
    change();
    const stuckAt = headerHeight.current - barHeight;
    if (scrollOffset.current > stuckAt) listRef.current?.scrollToOffset({ offset: stuckAt, animated: false });
  };

  /** Distance and serviceability from the customer's current location; null when it can't be checked */
  const checkDelivery = useCallback(async () => {
    try {
      const savedCoords = await AsyncStorage.getItem(LOCATION_COORDS_KEY);
      const parsed = savedCoords ? JSON.parse(savedCoords) : null;
      if (!parsed?.lat || !parsed?.lng) return null;
      const res = await api.user.calculateDeliveryFee({ sellerId, customerLng: parsed.lng, customerLat: parsed.lat });
      return res?.success ? res : null;
    } catch {
      return null;
    }
  }, [sellerId]);

  const fetchData = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setFailed(false);
    try {
      const [sellerRes, menuRes, delivery] = await Promise.all([
        api.user.getSellerById(sellerId),
        api.user.getMenuItems({ sellerId, limit: MENU_LIMIT }),
        checkDelivery(),
      ]);
      if (id !== requestId.current) return;
      setSeller(sellerRes.seller || sellerRes);
      setMenu(menuRes?.products || []);
      const distance = delivery?.distanceKm ?? null;
      setDeliveryDistanceKm(distance);
      setIsNotServiceable(!!delivery && (delivery.serviceable === false || (distance != null && distance > SERVICE_RADIUS_KM)));
    } catch (error) {
      if (id !== requestId.current) return;
      console.error('Error fetching restaurant data:', error);
      setFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [sellerId, checkDelivery]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const name = seller?.shopName || seller?.businessName || sellerName || 'Kitchen';

  const categories = useMemo(() => Array.from(new Set(menu.map(categoryOf))), [menu]);
  const hasVeg = useMemo(() => menu.some((i) => i.isVeg), [menu]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [{ kind: 'filters', key: 'filters' }];
    for (const category of categories) {
      if (selectedCategory !== ALL && selectedCategory !== category) continue;
      const dishes = menu.filter((i) => categoryOf(i) === category && (!vegOnly || i.isVeg));
      if (!dishes.length) continue;
      out.push({ kind: 'heading', key: `heading-${category}`, title: category, count: dishes.length });
      dishes.forEach((item, i) => out.push({ kind: 'dish', key: item._id, item, last: i === dishes.length - 1 }));
    }
    return out;
  }, [categories, menu, selectedCategory, vegOnly]);

  const handleAdd = (item: FoodItemData) => {
    if (isNotServiceable) return;
    const itemSeller = typeof item.sellerId === 'object' ? item.sellerId : null;
    addToCart({
      id: item._id,
      name: item.name,
      price: item.sellingPrice || item.price || 0,
      discountPrice: item.discountPrice,
      image: item.image || '',
      sellerId: itemSeller?._id || sellerId,
      sellerName: itemSeller?.businessName || name,
      isVeg: !!item.isVeg,
      description: item.description,
    });
  };

  const handleShare = async () => {
    const url = `https://dabbanation.in/seller/${sellerId}`;
    try {
      // iOS adds `url` itself; elsewhere it has to be part of the message
      await Share.share(
        Platform.OS === 'ios'
          ? { message: `Order from ${name} on Dabba Nation`, url }
          : { title: name, message: `Order from ${name} on Dabba Nation: ${url}` },
      );
    } catch (e: any) {
      if (e?.name !== 'AbortError') Toast.show({ type: 'info', text1: 'Sharing is not available on this device' });
    }
  };

  const goBack = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'));

  const renderRow = ({ item: row }: { item: Row }) => {
    if (row.kind === 'filters') {
      if (!menu.length) return <View style={{ height: barHeight }} />;
      return (
        // The clear strip on top is where the collapsed bar sits once this row sticks
        <View style={{ paddingTop: barHeight }} pointerEvents="box-none">
          <View style={styles.filters}>
            {hasVeg ? (
              <>
                <Chip
                  label="Pure Veg"
                  icon="leaf"
                  selected={vegOnly}
                  onPress={() => applyFilter(() => setVegOnly((v) => !v))}
                  style={[styles.vegChip, vegOnly && styles.vegChipOn]}
                />
                <View style={styles.filterRule} />
              </>
            ) : null}
            <View style={{ flex: 1 }}>
              <ChipRow style={styles.categoryRow}>
                {[ALL, ...categories].map((c) => (
                  <Chip key={c} label={c} selected={selectedCategory === c} onPress={() => applyFilter(() => setSelectedCategory(c))} />
                ))}
              </ChipRow>
            </View>
          </View>
        </View>
      );
    }
    if (row.kind === 'heading') {
      return (
        <View style={styles.heading}>
          <Text style={styles.headingText} accessibilityRole="header">{row.title}</Text>
          <Text style={type.caption}>{row.count} {row.count === 1 ? 'dish' : 'dishes'}</Text>
        </View>
      );
    }
    const qty = getItemQuantity(row.item._id);
    // Out of range: nothing new can be added, but dishes already in the cart can still be removed
    const item = isNotServiceable && qty === 0 ? { ...row.item, isAvailable: false } : row.item;
    return (
      <View style={styles.dish}>
        <FoodRow
          item={item}
          quantity={qty}
          onAdd={() => handleAdd(item)}
          onIncrement={() => updateQuantity(item._id, qty + 1)}
          onDecrement={() => updateQuantity(item._id, qty - 1)}
          onDetails={() => setDetails(item)}
        />
        {row.last ? null : <Divider />}
      </View>
    );
  };

  const cover = getImageUrl(seller?.coverImage || seller?.image);
  const logo = getImageUrl(seller?.logo || seller?.image);
  const place = getSellerAddressText(seller?.address);
  const barOpacity = scrollY.interpolate({ inputRange: [collapseAt - 50, collapseAt], outputRange: [0, 1], extrapolate: 'clamp' });

  const header = (
    <View style={{ marginBottom: -barHeight }} onLayout={(e) => { headerHeight.current = e.nativeEvent.layout.height; }}>
      <View style={styles.hero}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                { translateY: scrollY.interpolate({ inputRange: [-HERO_HEIGHT, 0, HERO_HEIGHT], outputRange: [-HERO_HEIGHT / 2, 0, HERO_HEIGHT * 0.4] }) },
                { scale: scrollY.interpolate({ inputRange: [-HERO_HEIGHT, 0], outputRange: [2, 1], extrapolateRight: 'clamp' }) },
              ],
            },
          ]}
        >
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Ionicons name="restaurant-outline" size={48} color={colors.primaryBorder} />
          </View>
          {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
          <LinearGradient
            colors={['rgba(48,37,29,0.55)', 'rgba(48,37,29,0.1)', 'rgba(48,37,29,0.45)']}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>

      <View style={styles.info}>
        <View style={styles.infoTop}>
          <View style={[styles.logo, styles.center]}>
            <Ionicons name="storefront-outline" size={26} color={colors.primaryBorder} />
            {logo ? <Image source={{ uri: logo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={type.title} numberOfLines={2} accessibilityRole="header">{name}</Text>
            {seller?.cuisines?.length ? <Text style={styles.cuisines} numberOfLines={1}>{seller.cuisines.join(' · ')}</Text> : null}
          </View>
        </View>
        {seller?.description ? <Text style={styles.description} numberOfLines={2}>{seller.description}</Text> : null}
        <View style={styles.meta}>
          {seller?.rating ? <Rating rating={seller.rating} count={seller.ratingCount} pill /> : <Text style={styles.newPill}>NEW</Text>}
          <SellerTypeBadge sellerType={seller?.type} />
          {deliveryDistanceKm != null ? (
            <View style={styles.metaItem}>
              <Ionicons name="navigate-outline" size={13} color={colors.textSecondary} />
              <Text style={styles.metaText}>{deliveryDistanceKm} km away</Text>
            </View>
          ) : null}
          {place ? (
            <View style={styles.metaItem}>
              <Ionicons name="location-outline" size={13} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>{place}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {isNotServiceable ? (
        <Notice
          tone="danger"
          icon="warning"
          title={`Outside our ${SERVICE_RADIUS_KM} km delivery area`}
          message={`This kitchen is ${deliveryDistanceKm != null ? `${deliveryDistanceKm} km` : 'too far'} away, so you can't order from it to your current location.`}
          style={styles.notice}
        />
      ) : null}
    </View>
  );

  const ready = !loading && !failed;

  return (
    <View style={styles.container}>
      {isFocused ? <StatusBar style={ready && !collapsed ? 'light' : 'dark'} /> : null}

      {loading ? (
        <MenuSkeleton />
      ) : failed ? (
        <ErrorState
          title="We couldn't open this kitchen"
          message="It may be closed right now, or your connection dropped."
          onRetry={fetchData}
          style={{ flex: 1 }}
        />
      ) : (
        <Animated.FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row: Row) => row.key}
          renderItem={renderRow}
          ListHeaderComponent={header}
          // Index 0 is the header, 1 the filter bar
          stickyHeaderIndices={[1]}
          removeClippedSubviews={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: bottomClearance }}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
            useNativeDriver: Platform.OS !== 'web',
            listener: (e: any) => {
              scrollOffset.current = e.nativeEvent.contentOffset.y;
              setCollapsed(scrollOffset.current > collapseAt - 25);
            },
          })}
          ListFooterComponent={
            rows.length > 1 ? null : menu.length ? (
              <EmptyState
                icon="leaf-outline"
                title="No dishes match"
                subtitle="Try another category or turn off Pure Veg."
                actionText="Show full menu"
                onAction={() => { setVegOnly(false); setSelectedCategory(ALL); }}
              />
            ) : (
              <EmptyState icon="restaurant-outline" title="No dishes right now" subtitle="This kitchen has nothing available at the moment. Please check back later." />
            )
          }
        />
      )}

      <View style={[styles.topBar, { height: barHeight, paddingTop: insets.top }]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, styles.topBarFill, { opacity: ready ? barOpacity : 0 }]} pointerEvents="none" />
        <GlassButton icon="arrow-back" label="Go back" onPress={goBack} />
        <Animated.Text
          style={[styles.topBarTitle, { opacity: ready ? barOpacity : 0 }]}
          numberOfLines={1}
          accessibilityElementsHidden={!collapsed}
          importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
        >
          {name}
        </Animated.Text>
        {ready ? <GlassButton icon="share-social-outline" label={`Share ${name}`} onPress={handleShare} /> : null}
      </View>

      <DishDetailsSheet
        item={details}
        quantity={details ? getItemQuantity(details._id) : 0}
        onClose={() => setDetails(null)}
        onAdd={handleAdd}
        onChangeQuantity={(item, qty) => updateQuantity(item._id, qty)}
      />
    </View>
  );
}

const GlassButton: React.FC<{ icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }> = ({ icon, label, onPress }) => (
  <TouchableOpacity
    style={[styles.glass, styles.center]}
    onPress={onPress}
    activeOpacity={0.8}
    accessibilityRole="button"
    accessibilityLabel={label}
    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
  >
    <Ionicons name={icon} size={20} color={colors.text} />
  </TouchableOpacity>
);

const MenuSkeleton = () => (
  <View accessibilityLabel="Loading menu" style={{ flex: 1, overflow: 'hidden' }}>
    <Skeleton height={HERO_HEIGHT} radius={0} />
    <View style={[styles.info, { gap: spacing.md }]}>
      <Skeleton width="70%" height={22} />
      <Skeleton width="45%" />
      <Skeleton width="85%" />
    </View>
    {[0, 1, 2].map((i) => (
      <View key={i} style={styles.skeletonDish}>
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Skeleton width="75%" height={16} />
          <Skeleton width="30%" />
          <Skeleton width="90%" height={12} />
        </View>
        <Skeleton width={120} height={112} radius={radius.lg} />
      </View>
    ))}
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  center: { alignItems: 'center', justifyContent: 'center' },

  topBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.screen },
  topBarFill: { backgroundColor: colors.surface },
  topBarTitle: { ...type.heading, flex: 1 },
  glass: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(254,253,251,0.92)', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },

  hero: { height: HERO_HEIGHT, overflow: 'hidden', backgroundColor: colors.primarySoft },
  info: { ...surfaces.card, ...elevation.raised, borderRadius: radius.xl, marginTop: -56, marginHorizontal: spacing.screen, marginBottom: spacing.md, padding: spacing.lg },
  infoTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  logo: { width: 64, height: 64, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.primarySoft },
  cuisines: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  description: { ...type.small, color: colors.textSecondary, marginTop: spacing.md },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.sm, marginTop: spacing.md },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  metaText: { ...type.caption, flexShrink: 1 },
  newPill: { ...type.overline, color: colors.successStrong, backgroundColor: colors.successSoft, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.xs, overflow: 'hidden' },
  notice: { marginHorizontal: spacing.screen, marginBottom: spacing.md },

  filters: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm + 2, backgroundColor: colors.canvas, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  vegChip: { marginLeft: spacing.screen },
  vegChipOn: { backgroundColor: colors.successStrong, borderColor: colors.successStrong },
  filterRule: { width: 1, height: 20, backgroundColor: colors.borderStrong, marginLeft: spacing.md },
  categoryRow: { paddingLeft: spacing.md },

  heading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.screen, paddingTop: spacing.xl },
  headingText: { ...type.title, fontSize: 20, lineHeight: 26, flexShrink: 1 },
  dish: { paddingHorizontal: spacing.screen },
  skeletonDish: { flexDirection: 'row', gap: spacing.md, padding: spacing.screen },
});
