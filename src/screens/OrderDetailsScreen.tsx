import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../services/api';
import { RootStackParamList } from '../navigation/RootNavigator';
import { extractCoordinates, getCurrentCoordinates } from '../utils/location';
import { DeliveryMap } from '../components/common/DeliveryMap';
import { DeliveryOtpCard } from '../components/DeliveryOtpCard';
import { ACTIVE_STATUSES, CallButton, OrderProgressBar, OrderTimeline, RiderCard, getHeadline } from '../components/orders';
import { Divider, ErrorState, PriceRow, ScreenHeader, SkeletonList, StatusBadge } from '../components/common';
import { trackOrder, untrackOrder } from '../services/socket';
import { colors, formatPrice, radius, spacing, surfaces, type } from '../theme';

type RouteType = RouteProp<RootStackParamList, 'OrderDetails'>;

interface OrderDetails {
  _id: string;
  orderNumber: string;
  deliveryOtp?: string;
  sellerId: {
    name: string;
    businessName: string;
    shopName?: string;
    phone: string;
    address?: {
      location?: {
        coordinates: [number, number];
      };
    };
  };
  items: Array<{
    name: string;
    quantity: number;
    price: number;
  }>;
  totalAmount: number;
  deliveryCharges: number;
  grandTotal: number;
  subscriptionAmountUsed: number;
  onlineAmountPaid: number;
  daysDeducted: number;
  paymentMethod: string;
  status: string;
  paymentStatus: string;
  deliveryAddress: {
    address: string;
    area: string;
    city: string;
    pincode: string;
    latitude?: number | string;
    longitude?: number | string;
    lat?: number | string;
    lng?: number | string;
    fullAddress?: string;
    street?: string;
    location?: {
      coordinates?: [number, number] | number[];
    };
  };
  createdAt: string;
}


/** Shape of GET /api/invoice/receipt/:orderId (Dabba_Delight_Backend/services/order-receipt.service.js) */
type OrderReceipt = {
  orderNumber: string | null;
  invoiceNumber: string | null;
  items: { name: string; quantity: number; unitPrice: number; lineTotal: number }[];
  summary: { itemTotal: number; taxTotal: number; deliveryFee: number; discount: number; grandTotal: number; subscriptionCredit: number; amountDue: number };
  payment: { method: string | null; methodLabel: string | null; status: string; reference: string | null };
};

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  paid: 'Paid',
  pending: 'Payment pending',
  failed: 'Payment failed',
  refunded: 'Refunded',
};

export default function OrderDetailsScreen() {
  const route = useRoute<RouteType>();
  const { orderId } = route.params;

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderDetails | null>(null);
  const [riderCoords, setRiderCoords] = useState<{ lat: number; lng: number; heading?: number | null } | null>(null);
  const [riderInfo, setRiderInfo] = useState<any>(null);
  const [trackedPickupCoords, setTrackedPickupCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [trackedDropCoords, setTrackedDropCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationPermissionDenied, setLocationPermissionDenied] = useState(false);
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);

  // Bill figures come from the backend receipt so they always match the invoice and the website
  useEffect(() => {
    if (!orderId) return;
    let alive = true;
    api.user.getOrderReceipt(orderId as string)
      .then((res: any) => { if (alive && res?.receipt) setReceipt(res.receipt); })
      .catch(() => {});
    return () => { alive = false; };
  }, [orderId, order?.paymentStatus]);

  useEffect(() => {
    fetchOrderDetails();
    getCurrentLocation();
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    const onLocation = (loc: any) => {
      if (loc?.lat && loc?.lng) {
        setRiderCoords({
          lat: Number(loc.lat),
          lng: Number(loc.lng),
          heading: loc.heading != null ? Number(loc.heading) : null,
        });
      }
      if (loc?.pickupCoords?.lat && loc?.pickupCoords?.lng) {
        setTrackedPickupCoords(loc.pickupCoords);
      }
      if (loc?.dropCoords?.lat && loc?.dropCoords?.lng) {
        setTrackedDropCoords(loc.dropCoords);
      }
      if (loc?.riderInfo) {
        setRiderInfo((prev: any) => ({ ...prev, ...loc.riderInfo }));
      }
      if (loc?.deliveryStatus !== undefined) {
        setDeliveryStatus(loc.deliveryStatus);
      }
      if (loc?.status) {
        setOrder((prev: any) => (prev ? { ...prev, status: loc.status } : prev));
      }
    };
    const onStatus = (statusData: any) => {
      if (statusData?.status) {
        setOrder((prev: any) => (prev ? { ...prev, status: statusData.status } : prev));
      }
      if (statusData?.deliveryStatus !== undefined) {
        setDeliveryStatus(statusData.deliveryStatus);
      }
      if (statusData?.riderInfo) {
        setRiderInfo((prev: any) => ({ ...prev, ...statusData.riderInfo }));
      }
    };
    trackOrder(orderId as string, onLocation, onStatus);
    return () => {
      untrackOrder(orderId as string, onLocation, onStatus);
    };
  }, [orderId]);

  const fetchOrderDetails = async () => {
    try {
      const [orderRes, trackRes] = await Promise.allSettled([
        api.user.getOrderById(orderId as string),
        api.user.getOrderTracking(orderId as string),
      ]);
      if (orderRes.status === 'fulfilled') {
        const d = orderRes.value?.order || orderRes.value?.data || orderRes.value;
        if (d && d._id) {
          setOrder(d);
          if (d.deliveryStatus) setDeliveryStatus(d.deliveryStatus);
        }
      }
      if (trackRes.status === 'fulfilled') {
        const t = trackRes.value?.order || trackRes.value;
        if (t?.riderLocation) setRiderCoords(t.riderLocation);
        if (t?.riderInfo) setRiderInfo(t.riderInfo);
        if (t?.pickupCoords?.lat && t?.pickupCoords?.lng) setTrackedPickupCoords(t.pickupCoords);
        if (t?.dropCoords?.lat && t?.dropCoords?.lng) setTrackedDropCoords(t.dropCoords);
        if (t?.deliveryStatus) setDeliveryStatus(t.deliveryStatus);
      }
    } catch (error) {
      console.error('Error fetching order details:', error);
    } finally {
      setLoading(false);
    }
  };

  const getCurrentLocation = async () => {
    try {
      const location = await getCurrentCoordinates();
      setUserLocation(location);
      setLocationPermissionDenied(!location);
    } catch (error) {
      console.error('Error getting location:', error);
      setLocationPermissionDenied(true);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading || !order) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <ScreenHeader title="Order details" />
        <View style={[styles.body, styles.content]}>
          {loading ? (
            <SkeletonList count={4} />
          ) : (
            <ErrorState title="We couldn't load this order" onRetry={() => { setLoading(true); fetchOrderDetails(); }} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const deliveryCoordinates = extractCoordinates(order.deliveryAddress);
  const resolvedPickupCoords =
    trackedPickupCoords ||
    (order.sellerId?.address?.location?.coordinates
      ? [order.sellerId.address.location.coordinates[0], order.sellerId.address.location.coordinates[1]] as [number, number]
      : undefined);
  const resolvedDropCoords =
    trackedDropCoords ||
    (deliveryCoordinates ? [deliveryCoordinates.longitude, deliveryCoordinates.latitude] as [number, number] : undefined);

  const currentStage: 'to_restaurant' | 'to_customer' | 'delivered' =
    order.status === 'delivered' || deliveryStatus === 'delivered'
      ? 'delivered'
      : deliveryStatus === 'picked_up' || order.status === 'out_for_delivery'
      ? 'to_customer'
      : 'to_restaurant';

  const itemTotal = order.totalAmount ?? (order as any).subtotal ?? (order as any).total ?? 0;
  const delivCharges = order.deliveryCharges ?? (order as any).deliveryFee ?? 0;
  const totalPaid = order.onlineAmountPaid ?? (order as any).total ?? itemTotal + delivCharges;

  const headline = getHeadline(order.status, deliveryStatus, riderInfo?.name);
  const moving = ACTIVE_STATUSES.includes(order.status) && deliveryStatus !== 'delivered';
  const history = (order as any).statusHistory;
  const sellerName = order.sellerId?.shopName || order.sellerId?.businessName || order.sellerId?.name || 'Kitchen';
  const paid = (receipt?.payment.status || order.paymentStatus) === 'paid';
  const lines = receipt?.items || (order.items || []).map((item: any) => ({
    name: item.name,
    quantity: item.quantity,
    lineTotal: (Number(item.sellingPrice ?? item.price) || 0) * (Number(item.quantity) || 0),
  }));
  const paymentText = receipt
    ? `${receipt.payment.methodLabel || 'Payment'} · ${PAYMENT_STATUS_LABEL[receipt.payment.status] || receipt.payment.status}`
    : order.paymentMethod === 'subscription' ? 'Paid from subscription balance'
    : order.paymentMethod === 'cod' ? 'Cash on delivery'
    : order.paymentMethod === 'wallet' ? 'Wallet'
    : 'Online payment';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Order details" subtitle={`#${order.orderNumber}`} />

      <ScrollView style={styles.body} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* ─── Status ─── */}
        <View style={[styles.card, { gap: spacing.lg }]}>
          <View style={styles.statusRow}>
            <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
              <Text style={type.title} accessibilityRole="header">{headline.title}</Text>
              <Text style={[type.small, { color: colors.textSecondary, marginTop: 2 }]}>{headline.text}</Text>
            </View>
            <StatusBadge status={order.status} />
          </View>
          {order.status !== 'cancelled' ? <OrderProgressBar status={order.status} deliveryStatus={deliveryStatus} history={history} /> : null}
          <Text style={type.caption}>Placed {formatDate(order.createdAt)}</Text>
        </View>

        {moving ? (
          <>
            <DeliveryOtpCard otp={order.deliveryOtp} active={order.status === 'out_for_delivery' || deliveryStatus === 'picked_up'} />
            {riderInfo ? <RiderCard rider={riderInfo} /> : null}
            {/* The map falls back to a sample city without a pickup point, so only draw real ones */}
            {resolvedPickupCoords ? (
              <View style={styles.map}>
                <DeliveryMap
                  pickupCoords={resolvedPickupCoords}
                  dropCoords={resolvedDropCoords}
                  riderCoords={riderCoords}
                  riderHeading={riderCoords?.heading}
                  deliveryStage={currentStage}
                  restaurantName={sellerName}
                  dropLabel={order.deliveryAddress?.fullAddress || order.deliveryAddress?.street || order.deliveryAddress?.address || 'Your location'}
                  height={240}
                />
              </View>
            ) : null}
            {locationPermissionDenied && !deliveryCoordinates ? (
              <Text style={type.caption}>Location permission is off, so the map is using the saved delivery address only.</Text>
            ) : null}
            <View style={styles.card}>
              <Text style={styles.cardTitle} accessibilityRole="header">Progress</Text>
              <OrderTimeline status={order.status} deliveryStatus={deliveryStatus} history={history} />
            </View>
          </>
        ) : null}

        {/* ─── Kitchen and items ─── */}
        <View style={styles.card}>
          <View style={styles.seller}>
            <View style={styles.icon}>
              <Ionicons name="storefront" size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.caption}>Ordered from</Text>
              <Text style={type.subheading} numberOfLines={1}>{sellerName}</Text>
            </View>
            {order.sellerId?.phone ? <CallButton phone={order.sellerId.phone} label={`Call ${sellerName}`} /> : null}
          </View>
          <Divider style={{ marginVertical: spacing.md }} />
          {lines.map((item, index) => (
            <View key={index} style={styles.line}>
              <Text style={styles.qty}>{item.quantity} ×</Text>
              <Text style={[type.small, { flex: 1 }]}>{item.name}</Text>
              <Text style={[type.price, { fontSize: 14 }]}>{formatPrice(item.lineTotal)}</Text>
            </View>
          ))}
        </View>

        {/* ─── Bill ─── */}
        <View style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">Bill</Text>
          <PriceRow label="Item total" value={formatPrice(receipt ? receipt.summary.itemTotal : itemTotal)} />
          {receipt && receipt.summary.taxTotal > 0 ? <PriceRow label="GST" value={formatPrice(receipt.summary.taxTotal)} /> : null}
          <PriceRow label="Delivery fee" value={formatPrice(receipt ? receipt.summary.deliveryFee : delivCharges)} />
          {receipt && receipt.summary.discount > 0 ? <PriceRow label="Discount" value={`- ${formatPrice(receipt.summary.discount)}`} tone="success" /> : null}
          <Divider style={{ marginVertical: spacing.sm }} />
          <PriceRow label={paid ? 'Total paid' : 'Order total'} value={formatPrice(receipt ? receipt.summary.grandTotal : totalPaid)} emphasis />
          {order.subscriptionAmountUsed > 0 ? (
            <PriceRow
              label="From your subscription"
              hint={order.daysDeducted ? `${order.daysDeducted} ${order.daysDeducted === 1 ? 'day' : 'days'} deducted` : undefined}
              value={formatPrice(order.subscriptionAmountUsed)}
              tone="success"
            />
          ) : null}
          <View style={styles.payment}>
            <Ionicons name="card-outline" size={16} color={colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={type.label}>{paymentText}</Text>
              {receipt?.invoiceNumber ? <Text style={type.caption}>Invoice {receipt.invoiceNumber}</Text> : null}
            </View>
          </View>
        </View>

        {/* ─── Address ─── */}
        <View style={[styles.card, styles.seller]}>
          <View style={styles.icon}>
            <Ionicons name="location" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={type.caption}>Delivering to</Text>
            <Text style={type.subheading}>
              {order.deliveryAddress?.fullAddress || order.deliveryAddress?.street || order.deliveryAddress?.address || 'Delivery address'}
            </Text>
            <Text style={type.caption}>
              {[order.deliveryAddress?.city, (order.deliveryAddress as any)?.state, order.deliveryAddress?.pincode].filter(Boolean).join(', ')}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.screen, paddingBottom: spacing.xxxl, gap: spacing.lg },
  card: { ...surfaces.card, padding: spacing.lg },
  cardTitle: { ...type.title, fontSize: 18, lineHeight: 24, marginBottom: spacing.md },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  map: { borderRadius: radius.lg, overflow: 'hidden' },
  seller: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', gap: spacing.sm, paddingVertical: 5 },
  qty: { ...type.small, color: colors.textSecondary, minWidth: 28 },
  payment: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.inputFill, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md },
});
