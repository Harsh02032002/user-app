/**
 * Dabba subscription pieces shared by the plan list, My Plans, My subscriptions and checkout.
 */
import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getImageUrl, getSubscriptionPlanImage } from '../config/api';
import { BottomSheet, Button } from './common';
import { colors, fonts, formatPrice, radius, spacing, surfaces, type } from '../theme';

export interface Plan {
  _id: string;
  plan_name: string;
  total_amount: number;
  total_days: number;
  per_day_value?: number;
  description?: string;
  banner_image?: string;
  badge?: string;
  features?: string[];
}

export const getPerDay = (plan: Plan) => Math.round(Number(plan.per_day_value) || (plan.total_days ? plan.total_amount / plan.total_days : 0));

/** Features set by the admin, or the standard ones when a plan has none */
const getFeatures = (plan: Plan): string[] =>
  plan.features?.length
    ? plan.features
    : [
        `${plan.total_days} days validity`,
        'Fresh homemade food every day',
        ...(plan.total_days >= 28 ? ['Free delivery on the monthly plan'] : []),
        'Dabba Nation priority support',
      ];

const FeatureList: React.FC<{ items: string[] }> = ({ items }) => (
  <View style={{ gap: spacing.sm }}>
    {items.map((f, i) => (
      <View key={i} style={styles.feature}>
        <Ionicons name="checkmark-circle" size={17} color={colors.success} />
        <Text style={[type.small, { flex: 1 }]}>{f}</Text>
      </View>
    ))}
  </View>
);

export const PlanPromo = () => (
  <View style={styles.promo}>
    <Ionicons name="gift" size={20} color={colors.primary} />
    <Text style={styles.promoText}>Save up to 30% with monthly subscription plans</Text>
  </View>
);

export const PlanOfferCard: React.FC<{ plan: Plan; onSubscribe: () => void; onDetails: () => void }> = ({ plan, onSubscribe, onDetails }) => (
  <View style={styles.offer}>
    <View style={styles.offerImage}>
      <Image source={getSubscriptionPlanImage(plan)} style={StyleSheet.absoluteFill} contentFit="cover" />
      <LinearGradient colors={['rgba(48,37,29,0)', 'rgba(48,37,29,0.8)']} locations={[0.3, 1]} style={StyleSheet.absoluteFill} />
      {plan.badge ? <Text style={styles.offerBadge} numberOfLines={1}>{plan.badge}</Text> : null}
      <Text style={styles.offerName} numberOfLines={2} accessibilityRole="header">{plan.plan_name}</Text>
    </View>
    <View style={styles.offerBody}>
      <View style={styles.priceRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.price}>{formatPrice(plan.total_amount)}</Text>
          <Text style={type.caption}>for {plan.total_days} days</Text>
        </View>
        {getPerDay(plan) > 0 ? <Text style={styles.perDay}>{formatPrice(getPerDay(plan))} a day</Text> : null}
      </View>
      <FeatureList items={getFeatures(plan).slice(0, 3)} />
      <View style={styles.offerActions}>
        <Button title="Details" variant="secondary" onPress={onDetails} style={{ flex: 1 }} accessibilityLabel={`Details of ${plan.plan_name}`} />
        <Button title="Subscribe" iconRight="arrow-forward" onPress={onSubscribe} style={{ flex: 1.6 }} accessibilityLabel={`Subscribe to ${plan.plan_name}`} />
      </View>
    </View>
  </View>
);

export const PlanDetailsSheet: React.FC<{ plan: Plan | null; onClose: () => void; onSubscribe: (plan: Plan) => void }> = ({ plan, onClose, onSubscribe }) => (
  <BottomSheet
    visible={!!plan}
    onClose={onClose}
    title={plan?.plan_name || ' '}
    subtitle={plan ? `${plan.total_days} days` : undefined}
    footer={plan ? <Button title={`Subscribe · ${formatPrice(plan.total_amount)}`} onPress={() => onSubscribe(plan)} fullWidth /> : undefined}
  >
    {plan ? (
      <>
        <View style={styles.sheetPrice}>
          <Text style={styles.price}>{formatPrice(plan.total_amount)}</Text>
          {getPerDay(plan) > 0 ? <Text style={styles.perDay}>{formatPrice(getPerDay(plan))} a day</Text> : null}
        </View>
        {plan.description ? <Text style={[type.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>{plan.description}</Text> : null}
        <Text style={[type.heading, { marginBottom: spacing.md }]}>What&apos;s included</Text>
        <FeatureList items={getFeatures(plan)} />
      </>
    ) : null}
  </BottomSheet>
);

/** An active plan: what's left, how far along, and the way into its dishes */
export const ActivePlanCard: React.FC<{ subscription: any; onOpen: () => void; startedOn?: string; style?: StyleProp<ViewStyle> }> = ({ subscription: sub, onOpen, startedOn, style }) => {
  const logo = getImageUrl(sub.seller_id?.logo);
  const left = sub.total_amount ? Math.max(0, Math.min(1, sub.remaining_amount / sub.total_amount)) : 0;
  return (
    <View style={[styles.active, style]}>
      <View style={styles.activeHead}>
        <View style={styles.logo}>
          <Ionicons name="home" size={20} color={colors.warning} />
          {logo ? <Image source={{ uri: logo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.activeName} numberOfLines={1}>{sub.plan_id?.plan_name || 'Active plan'}</Text>
          <Text style={styles.activeText} numberOfLines={1}>by {sub.seller_id?.businessName || 'your home chef'}</Text>
        </View>
        <Text style={styles.activeBadge}>ACTIVE</Text>
      </View>
      <View style={styles.activeStats}>
        <View style={{ flex: 1 }}>
          <Text style={styles.activeText}>Balance left</Text>
          <Text style={styles.activeValue}>{formatPrice(sub.remaining_amount)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.activeText}>Days left</Text>
          <Text style={styles.activeValue}>
            {sub.remaining_days ?? 0}
            {sub.total_days ? <Text style={styles.activeText}> of {sub.total_days}</Text> : null}
          </Text>
        </View>
      </View>
      {sub.total_amount ? (
        <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={`${Math.round(left * 100)} percent of the balance left`}>
          <View style={[styles.fill, { width: `${left * 100}%` }]} />
        </View>
      ) : null}
      {startedOn ? <Text style={[styles.activeText, { marginTop: spacing.sm }]}>Started {startedOn}</Text> : null}
      <TouchableOpacity style={styles.activeCta} onPress={onOpen} activeOpacity={0.85} accessibilityRole="button">
        <Text style={styles.activeCtaText}>Order from this plan</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.text} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  promo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.primarySoft, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryBorder, padding: spacing.md },
  promoText: { ...type.label, color: colors.primaryInk, flex: 1 },

  offer: { ...surfaces.card, borderRadius: radius.xl, overflow: 'hidden' },
  offerImage: { height: 150, justifyContent: 'flex-end', padding: spacing.lg, backgroundColor: colors.surfaceMuted },
  offerName: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 28, color: colors.white },
  offerBadge: { position: 'absolute', top: spacing.md, left: spacing.md, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.xs, backgroundColor: colors.primary, fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.white },
  offerBody: { padding: spacing.lg, gap: spacing.lg },
  offerActions: { flexDirection: 'row', gap: spacing.md },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  price: { ...type.price, fontFamily: fonts.heavy, fontSize: 28, lineHeight: 34 },
  perDay: { ...type.label, color: colors.successStrong, backgroundColor: colors.successSoft, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: 5 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  sheetPrice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },

  active: { backgroundColor: colors.inkSurface, borderRadius: radius.xl, padding: spacing.xl },
  activeHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  logo: { width: 46, height: 46, borderRadius: radius.md, overflow: 'hidden', backgroundColor: 'rgba(249,247,240,0.12)', alignItems: 'center', justifyContent: 'center' },
  activeName: { fontFamily: fonts.displayBold, fontSize: 18, lineHeight: 24, color: colors.textOnInk },
  activeText: { ...type.caption, color: colors.textOnInkMuted },
  activeBadge: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 0.5, color: colors.successStrong, backgroundColor: colors.successSoft, borderRadius: radius.xs, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 3 },
  activeStats: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.xl },
  activeValue: { ...type.price, fontSize: 22, lineHeight: 30, color: colors.textOnInk },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(249,247,240,0.18)', overflow: 'hidden', marginTop: spacing.md },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.success },
  activeCta: { height: 44, marginTop: spacing.lg, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  activeCtaText: { ...type.label, fontFamily: fonts.bold },
});
