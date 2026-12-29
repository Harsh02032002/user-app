/**
 * Product cards shared across Home, All Menus, Search, Restaurant, Wishlist and subscription screens.
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StyleProp, ViewStyle, ImageStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getImageUrl } from '../config/api';
import { isHomeChef, kitchenTypeLabel } from '../utils/kitchenType';
import { colors, elevation, fonts, formatPrice, radius, spacing, type } from '../theme';
import { AddToCartButton, Badge, Rating, VegIndicator } from './common';

/** Neutral image placeholder — never substitute unrelated stock photos for a seller's own images */
const ImageFallback: React.FC<{ icon: React.ComponentProps<typeof Ionicons>['name']; style?: StyleProp<ViewStyle> }> = ({ icon, style }) => (
  <View style={[styles.fallback, style]}>
    <Ionicons name={icon} size={28} color={colors.primaryBorder} />
  </View>
);

/** Remote image that falls back to a neutral placeholder when missing or when it fails to load */
export const SmartImage: React.FC<{ uri?: string | null; icon: React.ComponentProps<typeof Ionicons>['name']; style?: StyleProp<ImageStyle | ViewStyle> }> = ({ uri, icon, style }) => {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) return <ImageFallback icon={icon} style={style as StyleProp<ViewStyle>} />;
  return <Image source={{ uri }} style={style as any} contentFit="cover" transition={150} onError={() => setFailed(true)} />;
};

export const SellerTypeBadge: React.FC<{ sellerType?: string; style?: StyleProp<ViewStyle> }> = ({ sellerType, style }) => (
  <Badge
    text={kitchenTypeLabel(sellerType)}
    icon={isHomeChef(sellerType) ? 'home' : 'restaurant'}
    variant={isHomeChef(sellerType) ? 'success' : 'primary'}
    style={style}
  />
);

// ─── Seller ───────────────────────────────────────────────────────────

export interface SellerCardData {
  _id: string;
  businessName: string;
  type?: string;
  rating?: number;
  totalOrders?: number;
  cuisines?: string[];
  logo?: string;
  coverImage?: string;
  image?: string;
  distanceKm?: number | null;
  address?: { city?: string; area?: string; street?: string };
}

export const SellerCard: React.FC<{
  seller: SellerCardData;
  onPress: () => void;
  width?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ seller, onPress, width, style }) => {
  const cover = getImageUrl(seller.coverImage || seller.image);
  const logo = getImageUrl(seller.logo);
  // Distance already sits on the cover, so this line only names the place
  const meta = [seller.address?.area, seller.address?.city].filter(Boolean).join(', ');
  return (
    <TouchableOpacity
      style={[styles.sellerCard, width ? { width } : null, style]}
      activeOpacity={0.92}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[
        seller.businessName,
        kitchenTypeLabel(seller.type),
        seller.rating ? `rated ${Number(seller.rating).toFixed(1)}` : 'new',
        seller.distanceKm != null ? `${seller.distanceKm} kilometres away` : null,
      ].filter(Boolean).join(', ')}
    >
      <View style={styles.sellerCover}>
        <SmartImage uri={cover} icon="restaurant-outline" style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={['rgba(48,37,29,0.06)', 'rgba(48,37,29,0.18)', 'rgba(48,37,29,0.72)']}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
        <SellerTypeBadge sellerType={seller.type} style={styles.sellerTypeBadge} />
        {seller.distanceKm != null ? (
          <View style={styles.distancePill}>
            <Ionicons name="navigate" size={10} color={colors.white} />
            <Text style={styles.distancePillText}>{seller.distanceKm} km</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.sellerBody}>
        <View style={styles.sellerLogoWrap}>
          <SmartImage uri={logo} icon="storefront-outline" style={styles.sellerLogo} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.sellerTitleRow}>
            <Text style={[type.heading, { flex: 1, fontSize: 16 }]} numberOfLines={1}>{seller.businessName}</Text>
            {seller.rating ? (
              <Rating rating={seller.rating} pill />
            ) : (
              <View style={styles.newPill}>
                <Text style={styles.newPillText}>NEW</Text>
              </View>
            )}
          </View>
          <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={1}>
            {seller.cuisines && seller.cuisines.length ? seller.cuisines.join(' · ') : isHomeChef(seller.type) ? 'Home-cooked meals · Fresh daily' : seller.type === 'restaurant' ? 'Multi-cuisine restaurant' : 'Freshly made to order'}
          </Text>
          {meta ? (
            <View style={styles.sellerMeta}>
              <Ionicons name="location-outline" size={12} color={colors.textTertiary} />
              <Text style={[type.caption, { flex: 1 }]} numberOfLines={1}>{meta}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
};

// ─── Food ─────────────────────────────────────────────────────────────

export interface FoodItemData {
  _id: string;
  name: string;
  description?: string;
  image?: string;
  price?: number;
  sellingPrice?: number;
  discountPrice?: number;
  mrp?: number;
  isVeg?: boolean;
  rating?: number;
  preparationTime?: number;
  isAvailable?: boolean;
  category?: string;
  sellerId?: any;
}

export const getFoodPricing = (item: FoodItemData) => {
  const base = Number(item.sellingPrice || item.price || 0);
  const discounted = item.discountPrice && item.discountPrice < base ? Number(item.discountPrice) : null;
  const strike = discounted ? base : item.mrp && item.mrp > base ? Number(item.mrp) : null;
  const final = discounted ?? base;
  const discountPercent = strike ? Math.round(((strike - final) / strike) * 100) : 0;
  return { final, strike, discountPercent };
};

/** Vertical card for carousels and grids */
export const FoodCard: React.FC<{
  item: FoodItemData;
  quantity: number;
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  onPress?: () => void;
  width?: number;
  showSeller?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ item, quantity, onAdd, onIncrement, onDecrement, onPress, width, showSeller = true, style }) => {
  const { final, strike, discountPercent } = getFoodPricing(item);
  const img = getImageUrl(item.image);
  const sellerName = typeof item.sellerId === 'object' ? item.sellerId?.businessName : undefined;
  const unavailable = item.isAvailable === false;
  const meta = [item.preparationTime ? `${item.preparationTime} min` : null, showSeller ? sellerName : null].filter(Boolean).join(' · ');
  // ADD is a sibling of the pressable areas, not a child: a pressable parent would hide it from screen readers
  return (
    <View style={[styles.foodCard, width ? { width } : null, style]}>
      <TouchableOpacity activeOpacity={0.9} onPress={onPress} disabled={!onPress} accessible={false} importantForAccessibility="no">
        <View style={[styles.foodImage, unavailable && { opacity: 0.5 }]}>
          <SmartImage uri={img} icon="fast-food-outline" style={StyleSheet.absoluteFill} />
          {discountPercent > 0 ? (
            <View style={styles.discountBadge}>
              <Text style={styles.discountBadgeText}>{discountPercent}% OFF</Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
      <View style={styles.foodActionRow} pointerEvents="box-none">
        <View pointerEvents="none">
          <VegIndicator isVeg={!!item.isVeg} size={14} />
        </View>
        <AddToCartButton quantity={quantity} onAdd={onAdd} onIncrement={onIncrement} onDecrement={onDecrement} disabled={unavailable} />
      </View>
      <TouchableOpacity
        style={styles.foodBody}
        activeOpacity={0.7}
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole="button"
        accessibilityLabel={[item.name, formatPrice(final), item.isVeg ? 'vegetarian' : 'non-vegetarian', showSeller && sellerName ? `from ${sellerName}` : null].filter(Boolean).join(', ')}
      >
        <Text style={type.subheading} numberOfLines={1}>{item.name}</Text>
        {meta ? <Text style={type.caption} numberOfLines={1}>{meta}</Text> : null}
        <View style={styles.foodFooter}>
          <View style={styles.foodPrice}>
            <Text style={type.price}>{formatPrice(final)}</Text>
            {strike ? <Text style={[styles.strike, { flexShrink: 1 }]} numberOfLines={1}>{formatPrice(strike)}</Text> : null}
          </View>
          {item.rating ? <Rating rating={item.rating} pill /> : null}
        </View>
      </TouchableOpacity>
    </View>
  );
};

/** Horizontal menu row (restaurant menu, wishlist) — image on the right like most food apps */
export const FoodRow: React.FC<{
  item: FoodItemData;
  quantity: number;
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  /** Makes the text and photo open the dish's kitchen; ADD stays its own control */
  onPress?: () => void;
  /** Makes them open the dish's own details instead, and says so under the description */
  onDetails?: () => void;
  right?: React.ReactNode;
}> = ({ item, quantity, onAdd, onIncrement, onDecrement, onDetails, onPress = onDetails, right }) => {
  const { final, strike, discountPercent } = getFoodPricing(item);
  const img = getImageUrl(item.image);
  const unavailable = item.isAvailable === false;
  const isBestseller = (item.rating ?? 0) >= 4.5;
  return (
    <View style={[styles.foodRow, unavailable && { opacity: 0.55 }]}>
      <TouchableOpacity style={{ flex: 1, paddingRight: spacing.md }} activeOpacity={0.7} onPress={onPress} disabled={!onPress}>
        <View style={styles.rowTagLine}>
          <VegIndicator isVeg={!!item.isVeg} size={14} />
          {isBestseller ? (
            <View style={styles.bestsellerPill}>
              <Ionicons name="flame" size={10} color={colors.warningStrong} />
              <Text style={styles.bestsellerText}>Bestseller</Text>
            </View>
          ) : null}
          {discountPercent > 0 ? (
            <View style={styles.rowDiscountPill}>
              <Text style={styles.rowDiscountText}>{discountPercent}% OFF</Text>
            </View>
          ) : null}
        </View>
        <Text style={[type.heading, { fontSize: 16, marginTop: 6 }]} numberOfLines={2}>{item.name}</Text>
        <View style={styles.rowPrice}>
          <Text style={[type.price, { fontSize: 16 }]}>{formatPrice(final)}</Text>
          {strike ? <Text style={styles.strike}>{formatPrice(strike)}</Text> : null}
        </View>
        <View style={styles.rowMetaLine}>
          {item.rating ? <Rating rating={item.rating} pill /> : null}
          {item.preparationTime ? (
            <View style={styles.inlineMeta}>
              <Ionicons name="time-outline" size={12} color={colors.textSecondary} />
              <Text style={type.caption}>{item.preparationTime} mins</Text>
            </View>
          ) : null}
        </View>
        {item.description ? <Text style={[type.caption, { marginTop: 6, lineHeight: 17 }]} numberOfLines={2}>{item.description}</Text> : null}
        {onDetails ? <Text style={styles.moreLink}>View more</Text> : null}
        {right}
      </TouchableOpacity>
      <View style={styles.rowImageCol}>
        <TouchableOpacity style={styles.rowImage} activeOpacity={0.9} onPress={onPress} disabled={!onPress} accessible={false} importantForAccessibility="no">
          <SmartImage uri={img} icon="fast-food-outline" style={StyleSheet.absoluteFill} />
        </TouchableOpacity>
        <View style={styles.rowAdd}>
          <AddToCartButton quantity={quantity} onAdd={onAdd} onIncrement={onIncrement} onDecrement={onDecrement} disabled={unavailable} />
        </View>
      </View>
    </View>
  );
};

// ─── Subscription plan ────────────────────────────────────────────────

export interface PlanCardData {
  _id: string;
  plan_name: string;
  description?: string;
  total_amount: number;
  total_days: number;
  per_day_value?: number;
  badge?: string;
  features?: string[];
  banner_image?: string;
  image?: string;
  plan_image?: string;
}

export const getPlanImage = (plan: PlanCardData) => {
  let imgPath = plan.banner_image || plan.image || plan.plan_image;
  if (!imgPath) {
    const file = plan.total_days <= 7 ? 'weekly.png' : plan.total_days <= 14 ? 'fortnightly.png' : 'monthly.png';
    imgPath = `/uploads/subscriptions/${file}`;
  }
  return getImageUrl(imgPath);
};

export const PlanCard: React.FC<{
  plan: PlanCardData;
  onPress: () => void;
  onSubscribe?: () => void;
  width?: number;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ plan, onPress, onSubscribe, width, compact, style }) => {
  const perDay = plan.per_day_value || (plan.total_days ? Math.round(plan.total_amount / plan.total_days) : 0);
  const img = getPlanImage(plan);
  return (
    <TouchableOpacity style={[styles.planCard, width ? { width } : null, style]} activeOpacity={0.9} onPress={onPress} accessibilityRole="button">
      <View style={styles.planImage}>
        <SmartImage uri={img} icon="calendar-outline" style={StyleSheet.absoluteFill} />
        {plan.badge ? <Badge text={plan.badge} variant="primary" style={styles.planBadge} /> : null}
      </View>
      <View style={styles.planBody}>
        <Text style={type.subheading} numberOfLines={1}>{plan.plan_name}</Text>
        {plan.description ? <Text style={type.caption} numberOfLines={compact ? 1 : 2}>{plan.description}</Text> : null}
        <View style={styles.planPriceRow}>
          <Text style={[type.price, { fontSize: 18 }]}>{formatPrice(plan.total_amount)}</Text>
          <Text style={type.caption}>  for {plan.total_days} days</Text>
        </View>
        {perDay ? <Text style={[type.caption, { color: colors.successStrong }]}>{formatPrice(perDay)} per day</Text> : null}
        {!compact && plan.features && plan.features.length ? (
          <View style={styles.planFeatures}>
            {plan.features.slice(0, 3).map((f, i) => (
              <View key={i} style={styles.planFeature}>
                <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                <Text style={[type.caption, { color: colors.text, flex: 1 }]} numberOfLines={1}>{f}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {onSubscribe ? (
          <View style={styles.planActions}>
            <TouchableOpacity style={styles.planSecondary} onPress={onPress}>
              <Text style={[type.label, { color: colors.primary }]}>View details</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.planPrimary} onPress={onSubscribe}>
              <Text style={[type.label, { color: colors.textInverse }]}>Subscribe</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },

  sellerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
    ...elevation.card,
  },
  sellerCover: { aspectRatio: 16 / 9, backgroundColor: colors.surfaceMuted },
  sellerTypeBadge: { position: 'absolute', top: spacing.sm + 2, left: spacing.sm + 2 },
  distancePill: {
    position: 'absolute',
    bottom: spacing.sm + 2,
    right: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(48,37,29,0.78)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  distancePillText: { fontFamily: fonts.semiBold, fontSize: 11, lineHeight: 14, color: colors.white },
  sellerBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md + 2 },
  sellerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  newPill: { backgroundColor: colors.successSoft, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.xs },
  newPillText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, color: colors.successStrong, letterSpacing: 0.4 },
  sellerLogoWrap: { marginTop: -spacing.xxl - 6, borderRadius: radius.md, borderWidth: 2.5, borderColor: colors.surface, backgroundColor: colors.surface, ...elevation.raised },
  sellerLogo: { width: 52, height: 52, borderRadius: radius.md - 2, overflow: 'hidden' },
  sellerMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },

  foodCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
    ...elevation.card,
  },
  foodImage: { aspectRatio: 4 / 3, backgroundColor: colors.surfaceMuted },
  discountBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: 0,
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderTopRightRadius: radius.xs,
    borderBottomRightRadius: radius.xs,
  },
  discountBadgeText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.white },
  foodActionRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -12,
    paddingHorizontal: spacing.sm + 1,
    zIndex: 1,
  },
  foodBody: { paddingHorizontal: spacing.sm + 1, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: 2 },
  foodPrice: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  inlineMeta: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  foodFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4 },
  strike: { ...type.caption, color: colors.textTertiary, textDecorationLine: 'line-through' },

  moreLink: { ...type.caption, fontFamily: fonts.bold, color: colors.primary, marginTop: 4 },
  foodRow: { flexDirection: 'row', paddingVertical: spacing.lg + 2 },
  rowTagLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bestsellerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.warningSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  bestsellerText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, color: colors.warningStrong },
  rowDiscountPill: {
    backgroundColor: colors.successSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  rowDiscountText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, color: colors.successStrong },
  rowPrice: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: 4 },
  rowMetaLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 6 },
  rowImageCol: { width: 120, alignItems: 'center' },
  rowImage: {
    width: 120,
    height: 112,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  rowAdd: { marginTop: -18, borderRadius: radius.sm + 2 },

  planCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
    ...elevation.card,
  },
  planImage: { aspectRatio: 2.2, backgroundColor: colors.primarySoft },
  planBadge: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  planBody: { padding: spacing.md, gap: 4 },
  planPriceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: spacing.xs },
  planFeatures: { gap: 4, marginTop: spacing.sm },
  planFeature: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  planSecondary: { flex: 1, height: 40, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  planPrimary: { flex: 1, height: 40, borderRadius: radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
