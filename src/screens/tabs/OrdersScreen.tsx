import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  Modal,
  Linking,
  Alert,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import Toast from 'react-native-toast-message';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import api from '../../services/api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeliveryMap } from '../../components/common/DeliveryMap';
import { BottomSheet, Button, Chip, ChipRow, Divider, EmptyState, ErrorState, IconButton, Input, Notice, ScreenHeader, SkeletonList, StatusBadge } from '../../components/common';
import { useBottomBarClearance } from '../../components/common/FloatingCartBar';
import { DeliveryOtpCard } from '../../components/DeliveryOtpCard';
import { ACTIVE_STATUSES, OrderProgressBar, OrderTimeline, RiderCard, getHeadline } from '../../components/orders';
import { getImageUrl } from '../../config/api';
import { trackOrder, untrackOrder, onAnyOrderUpdate } from '../../services/socket';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { colors, elevation, fonts, formatPrice, radius, spacing, surfaces, type } from '../../theme';

const ORDERS_CACHE_KEY = 'orders_screen_cache';

// Order type definition matching website
interface Order {
  _id: string;
  orderNumber: string;
  status: 'pending' | 'confirmed' | 'preparing' | 'ready' | 'out_for_delivery' | 'delivered' | 'cancelled';
  deliveryStatus?: 'assigned' | 'arrived_at_restaurant' | 'picked_up' | 'delivered' | null;
  total: number;
  items: { name: string; quantity: number; image?: string }[];
  createdAt: string;
  sellerId: any;
  sellerName?: string;
  paymentMethod: string;
  rating?: number;
  deliveryOtp?: string;
  statusHistory?: { status: string }[];
  subscriptionAmountUsed?: number;
  subscriptionDaysDeducted?: number;
  payableAfterSubscription?: number;
}

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'out_for_delivery', label: 'On the way' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
];

const TRACKING_POLL_MS = 15000;
const RATING_WORDS = ['', 'Poor', 'Below average', 'Good', 'Very good', 'Excellent'];

/** [lng, lat] of an address, when it has one */
const pointOf = (address: any): [number, number] | undefined => {
  const c = address?.location?.coordinates;
  return Array.isArray(c) && c.length === 2 ? [Number(c[0]), Number(c[1])] : undefined;
};

const sellerNameOf = (order?: Order | null) => (typeof order?.sellerId === 'object' ? order?.sellerId?.businessName : '') || order?.sellerName || 'Kitchen';

export function OrdersScreen() {
  const navigation = useNavigation<any>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showTrackingModal, setShowTrackingModal] = useState(false);
  const [trackingData, setTrackingData] = useState<any>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Only the unfiltered list can count every status, so the pills keep its last counts
  const [counts, setCounts] = useState<Record<string, number>>({});
  const bottomClearance = useBottomBarClearance();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const trackingOrderIdRef = useRef<string | null>(null);
  const trackingCallbacks = useRef<{ onLocation: (d: any) => void; onStatus: (d: any) => void } | null>(null);
  const trackingPoll = useRef<ReturnType<typeof setInterval> | null>(null);
  const isFocused = useIsFocused();

  useEffect(() => {
    loadCachedData().then(() => {
      fetchOrders();
    });
  }, [activeTab]);

  // Keep the list in sync: refresh when coming back to the tab and on live status pushes
  useEffect(() => {
    if (!isFocused) return;
    fetchOrders(true);
    const unsubscribe = onAnyOrderUpdate((data: any) => {
      if (data?.type === 'reconnected' || data?.orderId) fetchOrders(true);
    });
    return unsubscribe;
  }, [isFocused, activeTab]);

  // Stop tracking listeners/polling if the screen unmounts with the modal open
  useEffect(() => () => stopTracking(), []);

  const loadCachedData = async () => {
    try {
      const cached = await AsyncStorage.getItem(ORDERS_CACHE_KEY + activeTab);
      if (cached) {
        setOrders(JSON.parse(cached));
        setLoading(false);
      }
    } catch (e) {
      console.error('Error loading orders cache:', e);
    }
  };

  const fetchOrders = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setError(null);
      const response = await api.user.getOrders(activeTab === 'all' ? undefined : activeTab);
      const ordersData = Array.isArray(response) ? response : response.orders || response.data || [];
      setOrders(ordersData);
      if (activeTab === 'all') {
        const next: Record<string, number> = { all: ordersData.length };
        ordersData.forEach((o: Order) => { next[o.status] = (next[o.status] || 0) + 1; });
        setCounts(next);
      }
      await AsyncStorage.setItem(ORDERS_CACHE_KEY + activeTab, JSON.stringify(ordersData));
    } catch (err: any) {
      console.error('Error fetching orders:', err);
      if (!silent) setError(err.message || 'Failed to load orders');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  /** Load the latest persisted tracking state (source of truth for the modal) */
  const loadTracking = async (orderId: string, showSpinner = false) => {
    if (showSpinner) setTrackingLoading(true);
    try {
      const res = await api.user.getOrderTracking(orderId);
      if (trackingOrderIdRef.current !== orderId) return; // modal moved on
      if (res?.success && res.order) {
        setTrackingData((prev: any) => ({
          ...res.order,
          // keep a fresher socket location if the stored one is older
          riderLocation: prev?.riderLocation && prev?._id === res.order._id ? prev.riderLocation : res.order.riderLocation,
        }));
        setSelectedOrder((prev: any) => prev ? { ...prev, status: res.order.status, deliveryStatus: res.order.deliveryStatus } : prev);
        setTrackingError(null);
        if (['delivered', 'cancelled'].includes(res.order.status)) {
          stopPolling();
          fetchOrders(true);
        }
      } else {
        setTrackingError(res?.message || 'Could not load tracking details.');
      }
    } catch (e: any) {
      console.warn('getOrderTracking error:', e);
      if (trackingOrderIdRef.current === orderId) {
        setTrackingError(e?.message?.includes('not found') ? 'This order could not be found.' : 'Could not reach the server. Retrying...');
      }
    } finally {
      if (showSpinner) setTrackingLoading(false);
    }
  };

  const stopPolling = () => {
    if (trackingPoll.current) {
      clearInterval(trackingPoll.current);
      trackingPoll.current = null;
    }
  };

  const stopTracking = () => {
    stopPolling();
    const orderId = trackingOrderIdRef.current;
    if (orderId && trackingCallbacks.current) {
      untrackOrder(orderId, trackingCallbacks.current.onLocation, trackingCallbacks.current.onStatus);
    }
    trackingCallbacks.current = null;
    trackingOrderIdRef.current = null;
  };

  const showOrderTracking = async (order: Order) => {
    stopTracking();
    trackingOrderIdRef.current = order._id;
    setSelectedOrder(order);
    setShowTrackingModal(true);
    setTrackingData(null);
    setTrackingError(null);

    await loadTracking(order._id, true);

    const onLocation = (loc: any) => {
      if (loc?.lat == null || loc?.lng == null) return;
      setTrackingData((prev: any) => prev ? { ...prev, riderLocation: { lat: Number(loc.lat), lng: Number(loc.lng) } } : prev);
    };
    const onStatus = (statusData: any) => {
      if (!statusData?.status && statusData?.deliveryStatus === undefined) return;
      setSelectedOrder((prev: any) => prev ? {
        ...prev,
        status: statusData.status || prev.status,
        deliveryStatus: statusData.deliveryStatus !== undefined ? statusData.deliveryStatus : prev.deliveryStatus,
      } : prev);
      setTrackingData((prev: any) => prev ? {
        ...prev,
        status: statusData.status || prev.status,
        deliveryStatus: statusData.deliveryStatus !== undefined ? statusData.deliveryStatus : prev.deliveryStatus,
      } : prev);
      // Re-read persisted state for rider details, timeline history and final states
      loadTracking(order._id);
    };
    trackingCallbacks.current = { onLocation, onStatus };
    trackOrder(order._id, onLocation, onStatus);

    // Fallback when socket events are missed (background, flaky network)
    if (ACTIVE_STATUSES.includes(order.status)) {
      trackingPoll.current = setInterval(() => loadTracking(order._id), TRACKING_POLL_MS);
    }
  };

  const closeTrackingModal = () => {
    stopTracking();
    setShowTrackingModal(false);
  };

  const handleCancelOrder = async (order: Order) => {
    console.log(`[UI Debug] handleCancelOrder called for order: ${order._id}`);
    
    const cancelAction = async () => {
      console.log(`[UI Debug] Cancel confirmed for order: ${order._id}`);
      try {
        await api.user.cancelOrder(order._id);
        Toast.show({
          type: 'success',
          text1: 'Order Cancelled',
          text2: 'Your order has been cancelled successfully.',
        });
        fetchOrders();
      } catch (error: any) {
        Toast.show({
          type: 'error',
          text1: 'Error',
          text2: error.message || 'Failed to cancel order',
        });
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to cancel this order?')) {
        cancelAction();
      }
    } else {
      Alert.alert(
        'Cancel Order',
        'Are you sure you want to cancel this order?',
        [
          { text: 'No', style: 'cancel' },
          {
            text: 'Yes',
            style: 'destructive',
            onPress: cancelAction
          }
        ]
      );
    }
  };

  const handleRateOrder = (order: Order) => {
    setSelectedOrder(order);
    setRating(0);
    setReview('');
    setShowRatingModal(true);
  };

  const submitRating = async () => {
    if (!selectedOrder || rating === 0 || submittingRating) return;
    setSubmittingRating(true);
    try {
      await api.user.rateOrder(selectedOrder._id, rating, review.trim() || undefined);
      Toast.show({ type: 'success', text1: 'Thanks for your rating!' });
      setShowRatingModal(false);
      fetchOrders(true);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to submit rating');
    } finally {
      setSubmittingRating(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchOrders(true);
    setRefreshing(false);
  };

  const downloadInvoice = async (orderId: string) => {
    try {
      const url = await api.user.downloadInvoice(orderId);
      if (!url) {
        Alert.alert('Error', 'Could not generate invoice link');
        return;
      }

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }

      try {
        const supported = await Linking.canOpenURL(url);
        if (supported) {
          await Linking.openURL(url);
          return;
        }
      } catch (_) {}

      await WebBrowser.openBrowserAsync(url);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to download invoice');
    }
  };

  const renderOrderCard = ({ item: order }: { item: Order }) => {
    const active = ACTIVE_STATUSES.includes(order.status);
    const canCancel = ['pending', 'confirmed', 'preparing'].includes(order.status);
    const thumb = getImageUrl(order.items?.find((i) => i.image)?.image);
    const headline = getHeadline(order.status, order.deliveryStatus);
    const subscriptionUsed = Number(order.subscriptionAmountUsed) || 0;

    return (
      <View style={styles.card}>
        <TouchableOpacity
          style={styles.cardHead}
          activeOpacity={0.7}
          onPress={() => navigation.navigate('OrderDetails', { orderId: order._id })}
          accessibilityRole="button"
          accessibilityLabel={`Order ${order.orderNumber} from ${sellerNameOf(order)}, ${headline.title}. Opens details`}
        >
          <View style={styles.thumb}>
            <Ionicons name="storefront-outline" size={22} color={colors.primaryBorder} />
            {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={type.subheading} numberOfLines={1}>{sellerNameOf(order)}</Text>
            <Text style={type.caption} numberOfLines={1}>#{order.orderNumber}</Text>
            <Text style={type.caption}>{new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
          </View>
          <StatusBadge status={order.status} />
        </TouchableOpacity>

        <Text style={styles.items} numberOfLines={2}>
          {(order.items || []).map((i) => `${i.quantity} × ${i.name}`).join(', ')}
        </Text>

        {active ? (
          <View style={styles.progress}>
            <View style={styles.progressTitle}>
              <Ionicons name={headline.icon} size={16} color={colors.primary} />
              <Text style={type.label}>{headline.title}</Text>
            </View>
            <OrderProgressBar status={order.status} deliveryStatus={order.deliveryStatus} history={order.statusHistory} />
          </View>
        ) : null}

        <Divider />
        <View style={styles.totals}>
          <Text style={type.caption}>{order.paymentMethod === 'cod' ? 'Cash on delivery' : order.paymentMethod?.replace(/_/g, ' ').replace(/^\w/, (l) => l.toUpperCase())}</Text>
          <Text style={type.price}>{formatPrice(order.total)}</Text>
        </View>
        {subscriptionUsed > 0 ? (
          <View style={styles.subscription}>
            <Ionicons name="star" size={13} color={colors.successStrong} />
            <Text style={styles.subscriptionText}>
              {formatPrice(subscriptionUsed)} from your subscription
              {order.subscriptionDaysDeducted ? ` (${order.subscriptionDaysDeducted} ${order.subscriptionDaysDeducted === 1 ? 'day' : 'days'})` : ''}
              {order.payableAfterSubscription ? `, ${formatPrice(order.payableAfterSubscription)} paid separately` : ''}
            </Text>
          </View>
        ) : null}

        {order.rating ? (
          <View style={styles.rated} accessible accessibilityLabel={`You rated this ${order.rating} out of 5`}>
            <Text style={type.caption}>You rated</Text>
            {[1, 2, 3, 4, 5].map((n) => (
              <Ionicons key={n} name={n <= order.rating! ? 'star' : 'star-outline'} size={14} color={n <= order.rating! ? colors.rating : colors.textTertiary} />
            ))}
          </View>
        ) : null}

        <View style={styles.actions}>
          {canCancel ? <Button size="sm" variant="tertiary" title="Cancel" onPress={() => handleCancelOrder(order)} textStyle={{ color: colors.textSecondary }} /> : null}
          <Button size="sm" variant="tertiary" title="Invoice" icon="download-outline" onPress={() => downloadInvoice(order._id)} />
          <View style={{ flex: 1 }} />
          {order.status === 'delivered' && !order.rating ? <Button size="sm" variant="secondary" title="Rate order" icon="star-outline" onPress={() => handleRateOrder(order)} /> : null}
          {active ? <Button size="sm" title="Track" icon="navigate" onPress={() => showOrderTracking(order)} /> : null}
        </View>
      </View>
    );
  };

  const filteredOrders = orders.filter((order) => activeTab === 'all' || order.status === activeTab);

  const trackStatus: string = trackingData?.status || selectedOrder?.status || 'pending';
  const trackDelivery = trackingData?.deliveryStatus ?? selectedOrder?.deliveryStatus;
  const trackHeadline = getHeadline(trackStatus, trackDelivery, trackingData?.riderInfo?.name);
  const trackMoving = ACTIVE_STATUSES.includes(trackStatus);
  // The backend may send empty points; the kitchen's and delivery addresses are the fallback
  const pickup = trackingData?.pickupCoords?.lat ? trackingData.pickupCoords : pointOf(selectedOrder?.sellerId?.address);
  const drop = trackingData?.dropCoords?.lat ? trackingData.dropCoords : pointOf((selectedOrder as any)?.deliveryAddress);
  const mapHeight = Math.round(windowHeight * 0.38);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="My orders" showBack={false} />

      <View style={styles.tabs}>
        <ChipRow>
          {STATUS_TABS.map((t) => (
            <Chip key={t.key} label={t.label} selected={activeTab === t.key} count={counts[t.key] ?? 0} onPress={() => setActiveTab(t.key)} />
          ))}
        </ChipRow>
      </View>

      {loading && filteredOrders.length === 0 ? (
        <View style={styles.list}><SkeletonList count={4} /></View>
      ) : error && filteredOrders.length === 0 ? (
        <ErrorState title="We couldn't load your orders" message={error} onRetry={() => fetchOrders()} />
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(o) => o._id}
          renderItem={renderOrderCard}
          contentContainerStyle={[styles.list, { paddingBottom: bottomClearance }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} />}
          ListEmptyComponent={
            activeTab === 'all' ? (
              <EmptyState
                icon="receipt-outline"
                title="No orders yet"
                subtitle="Your orders will show up here once you place one."
                actionText="Browse food"
                onAction={() => navigation.navigate('MainTabs', { screen: 'Home' })}
              />
            ) : (
              <EmptyState icon="receipt-outline" title="Nothing here" subtitle="You have no orders with this status." actionText="Show all orders" onAction={() => setActiveTab('all')} />
            )
          }
        />
      )}

      {/* ─── Live tracking ─── */}
      <Modal visible={showTrackingModal} animationType="slide" onRequestClose={closeTrackingModal} statusBarTranslucent>
        <View style={styles.tracking}>
          {/* The map falls back to a sample city without a pickup point, so wait for the real one */}
          {trackingData && pickup ? (
            <DeliveryMap
              pickupCoords={pickup}
              dropCoords={drop}
              riderCoords={trackingData.riderLocation}
              restaurantName={trackingData.restaurantName || sellerNameOf(selectedOrder)}
              height={mapHeight}
              style={{ borderRadius: 0, borderWidth: 0, marginTop: 0 }}
            />
          ) : (
            <View style={[styles.mapPlaceholder, { height: mapHeight }]}>
              <Ionicons name="map-outline" size={40} color={colors.textTertiary} />
              <Text style={type.caption}>{trackingLoading ? 'Loading the map…' : 'Map not available for this order'}</Text>
            </View>
          )}
          <View style={[styles.trackingClose, { top: insets.top + spacing.sm }]}>
            <IconButton icon="close" size={22} accessibilityLabel="Close tracking" onPress={closeTrackingModal} />
          </View>

          <View style={styles.trackingSheet}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.trackingBody, { paddingBottom: insets.bottom + spacing.xxl }]}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
                <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
                  <Text style={type.title} accessibilityRole="header">{trackHeadline.title}</Text>
                  <Text style={[type.small, { color: colors.textSecondary, marginTop: 2 }]}>
                    {trackStatus === 'delivered' && trackingData?.actualDelivery
                      ? `Delivered at ${new Date(trackingData.actualDelivery).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
                      : trackHeadline.text}
                  </Text>
                </View>
                {trackMoving ? (
                  <View style={styles.live}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveText}>LIVE</Text>
                  </View>
                ) : null}
              </View>

              {trackStatus !== 'cancelled' ? <OrderProgressBar status={trackStatus} deliveryStatus={trackDelivery} history={trackingData?.statusHistory} /> : null}

              {trackingError && !trackingLoading ? (
                <Notice
                  tone="warning"
                  icon="cloud-offline-outline"
                  message={trackingError}
                  actionLabel="Retry"
                  onAction={() => selectedOrder && loadTracking(selectedOrder._id, true)}
                />
              ) : null}

              {trackingData?.riderInfo && trackMoving ? <RiderCard rider={trackingData.riderInfo} /> : null}
              {trackMoving ? (
                <DeliveryOtpCard otp={trackingData?.deliveryOtp || selectedOrder?.deliveryOtp} active={trackStatus === 'out_for_delivery' || trackDelivery === 'picked_up'} />
              ) : null}

              {selectedOrder ? (
                <View style={styles.trackingOrder}>
                  <View style={{ flex: 1 }}>
                    <Text style={type.subheading} numberOfLines={1}>{sellerNameOf(selectedOrder)}</Text>
                    <Text style={type.caption} numberOfLines={2}>{selectedOrder.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}</Text>
                    <Text style={type.caption}>#{selectedOrder.orderNumber}</Text>
                  </View>
                  <Text style={type.price}>{formatPrice(selectedOrder.total)}</Text>
                </View>
              ) : null}

              {trackStatus !== 'cancelled' ? <OrderTimeline status={trackStatus} deliveryStatus={trackDelivery} history={trackingData?.statusHistory} /> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ─── Rating ─── */}
      <BottomSheet
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        title="How was it?"
        subtitle={`Your order from ${sellerNameOf(selectedOrder)}`}
        footer={<Button title="Submit rating" onPress={submitRating} disabled={rating === 0} loading={submittingRating} fullWidth />}
      >
        <View style={styles.stars}>
          {[1, 2, 3, 4, 5].map((star) => (
            <TouchableOpacity
              key={star}
              style={styles.star}
              onPress={() => {
                if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                setRating(star);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${star} ${star === 1 ? 'star' : 'stars'}`}
              accessibilityState={{ selected: star === rating }}
            >
              <Ionicons name={star <= rating ? 'star' : 'star-outline'} size={38} color={star <= rating ? colors.rating : colors.textTertiary} />
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.ratingWord}>{RATING_WORDS[rating] || 'Tap a star to rate'}</Text>
        <Input label="Tell us more (optional)" placeholder="What did you like, or what could be better?" value={review} onChangeText={setReview} multiline maxLength={500} style={{ marginBottom: 0 }} />
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  tabs: { paddingBottom: spacing.md },
  list: { paddingHorizontal: spacing.screen, paddingTop: spacing.xs, gap: spacing.md },

  card: { ...surfaces.card, padding: spacing.lg, gap: spacing.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 46, height: 46, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  items: { ...type.small, color: colors.textSecondary },
  progress: { gap: spacing.sm, backgroundColor: colors.inputFill, borderRadius: radius.md, padding: spacing.md },
  progressTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  totals: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  subscription: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.successSoft, borderRadius: radius.sm, padding: spacing.sm + 2 },
  subscriptionText: { ...type.caption, flex: 1, fontFamily: fonts.semiBold, color: colors.successStrong },
  rated: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: -spacing.xs },

  tracking: { flex: 1, backgroundColor: colors.surface },
  mapPlaceholder: { backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  trackingClose: { position: 'absolute', right: spacing.screen, borderRadius: 20, backgroundColor: colors.surfaceRaised, ...elevation.raised },
  trackingSheet: { flex: 1, marginTop: -spacing.xxl, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.surface, ...elevation.sticky },
  trackingBody: { padding: spacing.xl, gap: spacing.lg },
  live: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.successSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  liveText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.successStrong },
  trackingOrder: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },

  stars: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  star: { padding: 6 },
  ratingWord: { ...type.label, textAlign: 'center', color: colors.textSecondary, marginTop: spacing.xs, marginBottom: spacing.lg },
});
