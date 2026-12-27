/**
 * Order tracking pieces shared by the Orders list, the live tracking sheet and Order details.
 */
import React from 'react';
import { Animated, Easing, Linking, Platform, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, elevation, fonts, radius, spacing, type } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Orders that are still moving: Track is offered and the tracking view keeps syncing */
export const ACTIVE_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery'];

export const statusSteps = [
  { key: 'pending', label: 'Order placed', sub: 'Waiting for the kitchen to confirm' },
  { key: 'confirmed', label: 'Confirmed', sub: 'The kitchen accepted your order' },
  { key: 'preparing', label: 'Preparing', sub: 'Your food is being cooked' },
  { key: 'ready', label: 'Ready for pickup', sub: 'Food is ready, waiting for pickup' },
  { key: 'rider_assigned', label: 'Rider assigned', sub: 'Your rider is heading to the kitchen' },
  { key: 'out_for_delivery', label: 'Out for delivery', sub: 'Your rider is heading to you' },
  { key: 'delivered', label: 'Delivered', sub: 'Enjoy your meal!' },
];

const KITCHEN_ORDER = ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered'];

/**
 * Index of the furthest step reached. Kitchen and rider progress run in parallel
 * (a rider can be assigned while food is still cooking), so each step is "reached"
 * from the persisted status, deliveryStatus and statusHistory.
 */
export const getReachedSteps = (status: string, deliveryStatus?: string | null, history?: { status: string }[]) => {
  const reached = new Set<string>();
  const kitchenIdx = KITCHEN_ORDER.indexOf(status);
  KITCHEN_ORDER.forEach((k, i) => { if (kitchenIdx >= 0 && i <= kitchenIdx) reached.add(k); });
  (history || []).forEach((h) => { if (h?.status) reached.add(h.status); });
  if (deliveryStatus || reached.has('out_for_delivery')) reached.add('rider_assigned');
  // Rider picked up before the kitchen pressed "ready": the food was obviously ready
  if (reached.has('out_for_delivery')) { reached.add('ready'); reached.add('preparing'); reached.add('confirmed'); }
  let currentIdx = 0;
  statusSteps.forEach((s, i) => { if (reached.has(s.key)) currentIdx = i; });
  return { reached, currentIdx };
};

/** One plain sentence for where the order is right now */
export const getHeadline = (status: string, deliveryStatus?: string | null, riderName?: string): { icon: IconName; title: string; text: string } => {
  const rider = riderName || 'Your rider';
  if (status === 'cancelled') return { icon: 'close-circle', title: 'Order cancelled', text: 'This order will not be delivered.' };
  if (status === 'delivered' || deliveryStatus === 'delivered') return { icon: 'checkmark-circle', title: 'Delivered', text: 'Enjoy your meal!' };
  if (status === 'out_for_delivery' || deliveryStatus === 'picked_up') return { icon: 'bicycle', title: 'On the way to you', text: `${rider} has picked up your order.` };
  if (deliveryStatus === 'arrived_at_restaurant') return { icon: 'storefront', title: 'Rider is at the kitchen', text: `${rider} is waiting to collect your order.` };
  if (status === 'ready') return { icon: 'bag-check', title: 'Your food is ready', text: deliveryStatus ? `${rider} is heading to the kitchen.` : 'We are finding a rider for you.' };
  if (status === 'preparing') return { icon: 'restaurant', title: 'Cooking your order', text: deliveryStatus ? `${rider} is heading to the kitchen.` : 'The kitchen is preparing it fresh.' };
  if (status === 'confirmed') return { icon: 'checkmark-done', title: 'Order confirmed', text: 'The kitchen will start cooking shortly.' };
  return { icon: 'time', title: 'Waiting for the kitchen', text: 'They usually confirm within a few minutes.' };
};

/** Thin bar that glides to the current step */
export const OrderProgressBar: React.FC<{ status: string; deliveryStatus?: string | null; history?: { status: string }[]; style?: StyleProp<ViewStyle> }> = ({
  status,
  deliveryStatus,
  history,
  style,
}) => {
  const { currentIdx } = getReachedSteps(status, deliveryStatus, history);
  const target = (currentIdx + 1) / statusSteps.length;
  const [progress] = React.useState(() => new Animated.Value(0));
  React.useEffect(() => {
    Animated.timing(progress, { toValue: target, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [progress, target]);
  return (
    <View
      style={[styles.track, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${currentIdx + 1} of ${statusSteps.length}, ${statusSteps[currentIdx].label}`}
    >
      <Animated.View
        style={[
          styles.fill,
          status === 'delivered' && { backgroundColor: colors.success },
          { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
        ]}
      />
    </View>
  );
};

export const OrderTimeline: React.FC<{ status: string; deliveryStatus?: string | null; history?: { status: string }[] }> = ({ status, deliveryStatus, history }) => {
  const { reached, currentIdx } = getReachedSteps(status, deliveryStatus, history);
  const [pulse] = React.useState(() => new Animated.Value(1));
  const moving = ACTIVE_STATUSES.includes(status);
  React.useEffect(() => {
    if (!moving) return;
    const native = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.18, duration: 800, useNativeDriver: native }),
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [moving, pulse]);

  return (
    <View>
      {statusSteps.map((step, idx) => {
        const active = idx === currentIdx && status !== 'delivered';
        const done = !active && (idx < currentIdx || reached.has(step.key));
        const last = idx === statusSteps.length - 1;
        return (
          <View key={step.key} style={styles.step} accessible accessibilityLabel={`${step.label}, ${active ? 'in progress' : done ? 'done' : 'not yet'}`}>
            <View style={styles.rail}>
              {active ? (
                <Animated.View style={[styles.dot, styles.dotActive, { transform: [{ scale: pulse }] }]}>
                  <View style={styles.dotCore} />
                </Animated.View>
              ) : (
                <View style={[styles.dot, done ? styles.dotDone : styles.dotPending]}>
                  {done ? <Ionicons name="checkmark" size={13} color={colors.white} /> : null}
                </View>
              )}
              {last ? null : <View style={[styles.line, done && { backgroundColor: colors.success }]} />}
            </View>
            <View style={[styles.stepText, last && { paddingBottom: 0 }]}>
              <Text style={[type.label, active && { color: colors.primary }, !active && !done && { color: colors.textTertiary }]}>{step.label}</Text>
              {active ? (
                <Text style={type.caption}>
                  {step.key === 'rider_assigned' && deliveryStatus === 'arrived_at_restaurant' ? 'Your rider is at the kitchen' : step.sub}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
};

export const RiderCard: React.FC<{ rider: any; style?: StyleProp<ViewStyle> }> = ({ rider, style }) => {
  const vehicle = [rider.vehicleType ? String(rider.vehicleType).replace(/^\w/, (c: string) => c.toUpperCase()) : null, rider.vehicleNumber].filter(Boolean).join(' · ');
  return (
    <View style={[styles.rider, style]}>
      <View style={styles.riderAvatar}>
        <Ionicons name="bicycle" size={22} color={colors.successStrong} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={type.caption}>Delivery partner</Text>
        <Text style={type.subheading} numberOfLines={1}>{rider.name || 'Your rider'}</Text>
        <View style={styles.riderMeta}>
          {vehicle ? <Text style={type.caption} numberOfLines={1}>{vehicle}</Text> : null}
          {Number(rider.rating) > 0 ? (
            <View style={styles.riderRating}>
              <Ionicons name="star" size={11} color={colors.rating} />
              <Text style={type.caption}>{Number(rider.rating).toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      </View>
      {rider.phone ? <CallButton phone={rider.phone} label={`Call ${rider.name || 'your rider'}`} /> : null}
    </View>
  );
};

export const CallButton: React.FC<{ phone: string; label: string }> = ({ phone, label }) => (
  <TouchableOpacity style={styles.call} onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={label}>
    <Ionicons name="call" size={16} color={colors.white} />
    <Text style={styles.callText}>Call</Text>
  </TouchableOpacity>
);

const DOT = 24;
const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceSunken, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },

  step: { flexDirection: 'row', gap: spacing.md },
  rail: { width: DOT, alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.success },
  dotPending: { borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surface },
  dotActive: { backgroundColor: colors.primary },
  dotCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.white },
  line: { flex: 1, width: 2, minHeight: 16, backgroundColor: colors.borderStrong },
  stepText: { flex: 1, paddingTop: 3, paddingBottom: spacing.lg },

  rider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md + 2,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...elevation.raised,
  },
  riderAvatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
  riderMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  riderRating: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  call: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.successStrong },
  callText: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.white },
});
