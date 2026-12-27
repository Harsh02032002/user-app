import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Button, Chip, Divider, EmptyState, Input, Notice, PriceRow, ScreenHeader, StickyFooter, VegIndicator } from '../components/common';
import { useCart, getCartUnitPrice } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { DeliveryMap } from '../components/common/DeliveryMap';
import api from '../services/api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LOCATION_COORDS_KEY, LOCATION_NAME_KEY } from '../utils/location';
import type { SavedAddress } from './AddressesScreen';
import { OnlinePaymentModal } from '../components/OnlinePaymentModal';
import { SERVICE_RADIUS_KM } from '../config/serviceArea';
import { colors, elevation, fonts, formatPrice, radius, spacing, surfaces, type } from '../theme';
// WebView is only available on native platforms
const WebViewComponent = Platform.OS !== 'web' ? require('react-native-webview').WebView : null;

interface PaymentMethod {
  id: string;
  name: string;
  icon: string;
  type: 'razorpay' | 'wallet' | 'cod' | 'subscription';
}

interface Address {
  id: string;
  name: string;
  phone: string;
  address: string;
  landmark?: string;
  city: string;
  pincode: string;
  isDefault: boolean;
}

export function CheckoutScreen() {
  const navigation = useNavigation<any>();
  const { items: cartItems, totalAmount, clearCart } = useCart();
  const { user, refreshProfile } = useAuth();
  
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = React.useRef(false);
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod | null>({
    id: 'cod',
    name: 'Cash on Delivery',
    icon: 'cash',
    type: 'cod',
  });
  const [walletBalance, setWalletBalance] = useState(0);
  const [useWallet, setUseWallet] = useState(false);
  const [razorpayModal, setRazorpayModal] = useState(false);
  const [razorpayHtml, setRazorpayHtml] = useState('');
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [activeSubs, setActiveSubs] = useState<any[]>([]);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [successOrderData, setSuccessOrderData] = useState<{
    orderNumber: string;
    total: number;
    paymentMethodName: string;
    /** Set when the backend covered part of the order from a subscription with this kitchen */
    subscriptionUsed?: number;
  } | null>(null);

  
  // Delivery address form - directly entered, not saved separately
  const [deliveryAddress, setDeliveryAddress] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    street: '',
    city: '',
    state: '',
    pincode: '',
  });

  const [gstSettings, setGstSettings] = useState<any>(null);
  const [platformConfig, setPlatformConfig] = useState<any>(null);

  // Distance-based delivery pricing state
  const [deliveryPricing, setDeliveryPricing] = useState<{
    distanceKm: number;
    customerFee: number;
    serviceable: boolean;
  } | null>(null);
  const [isFetchingDeliveryFee, setIsFetchingDeliveryFee] = useState(false);

  useEffect(() => {
    fetchWalletBalance();
    fetchActiveSubs();
    fetchSettings();

    const loadSavedLocation = async () => {
      try {
        const savedCoords = await AsyncStorage.getItem(LOCATION_COORDS_KEY);
        const savedName = await AsyncStorage.getItem(LOCATION_NAME_KEY);
        if (savedCoords) {
          const parsed = JSON.parse(savedCoords);
          if (parsed && !isNaN(parsed.lat) && !isNaN(parsed.lng)) {
            setUserLocation([parsed.lng, parsed.lat]);
            setDeliveryAddress(prev => ({
              ...prev,
              // Only prefill what we actually know; the customer completes the rest
              street: prev.street || '',
              city: prev.city || '',
              state: prev.state || '',
              pincode: prev.pincode || '',
            }));

            const sellerId = cartItems.length > 0 ? (typeof cartItems[0].sellerId === 'object' ? (cartItems[0].sellerId as any)?._id : cartItems[0].sellerId) : null;
            if (sellerId) {
              api.user.calculateDeliveryFee({
                sellerId,
                customerLng: parsed.lng,
                customerLat: parsed.lat,
              }).then(feeRes => {
                if (feeRes?.success) {
                  setDeliveryPricing({
                    distanceKm: feeRes.distanceKm,
                    customerFee: feeRes.customerFee ?? 30,
                    serviceable: feeRes.serviceable,
                  });
                }
              }).catch(() => {});
            }
          }
        }
      } catch (err) {
        console.log('[Checkout] Error loading saved location:', err);
      }
    };
    loadSavedLocation();
  }, []);

  const fetchSettings = async () => {
    try {
      const [gstRes, platRes] = await Promise.all([
        api.user.getGSTSettings(),
        api.user.getPlatformConfig(),
      ]);
      if (gstRes?.data) setGstSettings(gstRes.data);
      if (platRes?.data) setPlatformConfig(platRes.data);
    } catch (e) {
      console.log('[Checkout] Error fetching settings:', e);
    }
  };

  const foodGstEnabled = gstSettings?.foodGSTEnabled ?? false;
  const foodGstRate = foodGstEnabled
    ? ((Number(gstSettings?.foodCGSTRate) || 0) + (Number(gstSettings?.foodSGSTRate) || 0))
    : 0;

  const cgstRate = foodGstEnabled ? (Number(gstSettings?.foodCGSTRate) || 0) : 0;
  const sgstRate = foodGstEnabled ? (Number(gstSettings?.foodSGSTRate) || 0) : 0;

  // Delivery fee: use distance-based pricing if available, else fall back to platform config
  const deliveryFee = deliveryPricing
    ? (deliveryPricing.serviceable ? deliveryPricing.customerFee : 0)
    : (platformConfig?.deliveryFee != null ? Number(platformConfig.deliveryFee) : 30);
  const platformFee = platformConfig?.platformFee != null ? Number(platformConfig.platformFee) : 0;
  
  const totalGst = foodGstEnabled ? (totalAmount * (foodGstRate / 100)) : 0;
  const cgstAmount = foodGstEnabled ? (totalAmount * (cgstRate / 100)) : 0;
  const sgstAmount = foodGstEnabled ? (totalAmount * (sgstRate / 100)) : 0;

  // Authoritative totals from the backend (items, distance-based delivery fee, GST) — the same
  // pricing used when the order is placed. The local figures above are only a loading fallback.
  const [serverQuote, setServerQuote] = useState<{ subtotal: number; deliveryFee: number; taxTotal: number; grandTotal: number; distanceKm: number; subscription?: { balance: number; amountUsed: number; daysUsed: number; payable: number } | null } | null>(null);
  const [quoteProblem, setQuoteProblem] = useState<string | null>(null);
  const quoteSellerId = cartItems.find(i => !!i.sellerId)?.sellerId;
  const quoteKey = JSON.stringify(cartItems.map(i => [i.id, i.quantity]));
  useEffect(() => {
    if (!quoteSellerId || !userLocation || cartItems.length === 0) return;
    let alive = true;
    api.user.quoteOrder({
      sellerId: typeof quoteSellerId === 'object' ? (quoteSellerId as any)?._id : quoteSellerId,
      items: cartItems.map(i => ({ menuItemId: i.menuItemId || i.id, quantity: i.quantity, selectedSize: i.selectedSize })),
      deliveryAddress: { state: deliveryAddress.state, location: { type: 'Point', coordinates: [userLocation[0], userLocation[1]] } },
    })
      .then((res: any) => { if (alive) { setServerQuote(res?.quote || null); setQuoteProblem(null); } })
      .catch((e: any) => { if (alive) { setServerQuote(null); setQuoteProblem(e?.message || null); } });
    return () => { alive = false; };
  }, [quoteSellerId, quoteKey, userLocation?.[0], userLocation?.[1], deliveryAddress.state]);

  // Platform fee is recorded for settlement only and never added to what the customer pays
  const total = serverQuote?.grandTotal ?? (totalAmount + totalGst + deliveryFee);
  const walletAmount = useWallet ? Math.min(walletBalance, total) : 0;

  // Only a plan with this cart's kitchen can pay, and the backend uses one plan per order: the fullest
  const cartSellerId = String(typeof quoteSellerId === 'object' ? (quoteSellerId as any)?._id : quoteSellerId || '');
  const totalSubBalance = serverQuote?.subscription?.balance
    ?? Math.max(0, ...activeSubs.filter(s => String(s.homeChef?._id || '') === cartSellerId).map(s => s.remainingBalance || 0));
  const subscriptionAmount = selectedPayment?.type === 'subscription' ? Math.min(totalSubBalance, total) : 0;
  const payableAmount = Math.round((total - walletAmount - subscriptionAmount) * 100) / 100;

  const paymentMethods: PaymentMethod[] = [
    // { id: 'razorpay', name: 'Pay Online (Cards, UPI, NetBanking)', icon: 'card-outline', type: 'razorpay' },
    { id: 'wallet', name: `Wallet (₹${walletBalance})`, icon: 'wallet-outline', type: 'wallet' },
    { id: 'cod', name: 'Cash on Delivery', icon: 'cash-outline', type: 'cod' },
  ];

  const fetchActiveSubs = async () => {
    try {
      console.log('[Checkout] Fetching active subscriptions...');
      const response = await api.user.getActiveSubscription();
      console.log('[Checkout] Raw subscription response:', JSON.stringify(response));
      
      // Backend returns { success: true, subscriptions: [...] }
      const subs = response.subscriptions || [];
      
      console.log('[Checkout] Parsed subs count:', subs.length);
      
      const normalizedSubs = subs
        .filter((s: any) => s.status === 'active' && s.remaining_amount > 0)
        .map((s: any) => ({
          ...s,
          remainingBalance: s.remaining_amount || 0,
          remainingDays: s.remaining_days || 0,
          homeChef: s.seller_id ? {
            _id: s.seller_id._id || s.seller_id,
            shopName: s.seller_id.businessName || s.seller_name || 'Unknown',
          } : { shopName: s.seller_name || 'Unknown' }
        }));
      
      console.log('[Checkout] Normalized subs:', normalizedSubs.length, normalizedSubs.map((s: any) => ({ balance: s.remainingBalance, name: s.homeChef?.shopName })));
      setActiveSubs(normalizedSubs);
    } catch (error) {
      console.error('[Checkout] Error fetching active subs:', error);
    }
  };

  const fetchWalletBalance = React.useCallback(async () => {
    try {
      const response = await api.user.getWalletTransactions();
      // GET /user/wallet/transactions answers { success, transactions, balance }
      setWalletBalance(Number(response?.balance ?? response?.data?.balance) || 0);
    } catch (error) {
      console.error('Error fetching wallet balance:', error);
    }
  }, []);

  const scrollRef = React.useRef<ScrollView>(null);
  const [showAddressErrors, setShowAddressErrors] = useState(false);
  const requiredError = (value: string, message: string) => (showAddressErrors && !value?.trim() ? message : undefined);

  const validateAddress = () => {
    if (!deliveryAddress.street?.trim() || !deliveryAddress.city?.trim() || !deliveryAddress.pincode?.trim()) {
      setShowAddressErrors(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      Alert.alert('Address Incomplete', 'Please enter your street address, city, and pincode');
      return false;
    }
    return true;
  };

  // The server debits the wallet while placing a 'wallet' order, so there is nothing left to pay here
  const processWalletPayment = React.useCallback(async () => {
    clearCart();
    await refreshProfile().catch(() => {});
  }, [clearCart, refreshProfile]);

  const processPaymentSuccess = React.useCallback(async (orderId: string, paymentId: string, razorpayOrderId?: string, razorpaySignature?: string) => {
    try {
      await api.payment.verifyPayment({
        orderId, // This is our system's orderId
        razorpayPaymentId: paymentId,
        razorpayOrderId, // Real razorpay order id from response
        razorpaySignature, // Real signature from response
      });
      
      await refreshProfile();
      clearCart();
      Alert.alert('Success', 'Order placed successfully!', [
        { text: 'OK', onPress: () => navigation.navigate('MainTabs' as any, { screen: 'Orders' }) }
      ]);
    } catch (error: any) {
      Alert.alert('Error', 'Payment verification failed: ' + (error.message || 'Unknown error'));
    }
  }, [clearCart, navigation]);

  const handleRazorpayPayment = React.useCallback(async (order: any, amount: number) => {
    try {
      setPendingOrderId(order._id);
      setRazorpayModal(true);
    } catch (error: any) {
      Alert.alert('Payment Error', error.message || 'Payment initialization failed');
    }
  }, []);

  const handleWebViewMessage = React.useCallback(async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      setRazorpayModal(false);
      setRazorpayHtml('');
      if (data.success && data.paymentId && pendingOrderId) {
        await processPaymentSuccess(pendingOrderId, data.paymentId, data.orderId, data.signature);
      } else if (data.cancelled) {
        Alert.alert('Cancelled', 'Payment was cancelled. Your order has been saved.');
      } else {
        Alert.alert('Payment Failed', data.error || 'Payment failed. Please try again.');
      }
    } catch (e) {
      console.error('WebView message error:', e);
    } finally {
      setPendingOrderId(null);
    }
  }, [pendingOrderId, processPaymentSuccess]);

  const handlePlaceOrder = React.useCallback(async () => {
    if (isSubmittingRef.current || loading) {
      return;
    }

    if (!validateAddress()) {
      return;
    }

    // The rider calls this number, so never send a made-up one
    if (!String(deliveryAddress?.phone || user?.phone || '').trim()) {
      Alert.alert('Phone Number Required', 'Add a phone number to your profile or address so the rider can reach you.');
      return;
    }

    if (!selectedPayment) {
      Alert.alert('Payment Method Required', 'Please select a payment method');
      return;
    }

    if (cartItems.length === 0) {
      Alert.alert('Empty Cart', 'Your cart is empty');
      return;
    }

    // Block if location confirmed not serviceable (>SERVICE_RADIUS_KM)
    if (deliveryPricing && !deliveryPricing.serviceable) {
      Alert.alert(
        'Order Not Serviceable',
        `Your location is ${deliveryPricing.distanceKm} km away. We deliver only up to ${SERVICE_RADIUS_KM} km from the restaurant.`
      );
      return;
    }

    // Direct Online Payment (UPI QR Code Modal)
    if (selectedPayment.type === 'razorpay') {
      setRazorpayModal(true);
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      // Handle subscription payment
      if (selectedPayment.type === 'subscription') {
        if (totalSubBalance <= 0) {
          throw new Error('No subscription balance available');
        }

        const subAmount = Math.min(totalSubBalance, total);
        const extraAmount = total - subAmount;

        if (extraAmount > 0) {
          setRazorpayModal(true);
        } else {
          // Full subscription payment
          const subscriptionOrderData = {
            items: cartItems.map(item => ({
              menuItemId: item.menuItemId || item.id,
              selectedSize: item.selectedSize,
              name: item.name,
              price: getCartUnitPrice(item),
              quantity: item.quantity,
              image: item.image,
            })),
            deliveryAddress: {
              name: deliveryAddress.name || user?.name || 'Customer',
              phone: deliveryAddress.phone || user?.phone || '',
              location: userLocation ? { type: 'Point', coordinates: [userLocation[0], userLocation[1]] } : undefined,
              street: deliveryAddress.street?.trim() || '',
              city: deliveryAddress.city?.trim() || 'Chandigarh',
              state: deliveryAddress.state?.trim() || 'Chandigarh',
              pincode: deliveryAddress.pincode?.trim() || '',
              fullAddress: `${deliveryAddress.street?.trim() || ''}, ${deliveryAddress.city?.trim() || 'Chandigarh'}, ${deliveryAddress.pincode?.trim() || ''}`.replace(/^, |, $/, ''),
            },
            sellerId: cartSellerId,
            totalAmount: total,
          };

          const subResponse: any = await api.subscriptions.placeOrderFromSubscription(subscriptionOrderData);
          await fetchActiveSubs();
          await refreshProfile();
          clearCart();
          setSuccessOrderData({
            orderNumber: subResponse?.order?.orderNumber || 'DN-ORDER',
            total: Number(subResponse?.billing?.grandTotal) || total,
            paymentMethodName: 'Subscription balance',
            subscriptionUsed: Number(subResponse?.billing?.subscriptionUsed) || 0,
          });
        }
        return;
      }

      // For non-subscription payments (COD / Wallet), create order normally
      const resolvedSellerId = cartItems.find(i => !!i.sellerId)?.sellerId ||
        (cartItems.length > 0 ? (typeof cartItems[0].sellerId === 'object' ? (cartItems[0].sellerId as any)?._id : cartItems[0].sellerId) : '') || '';

      const orderData = {
        items: cartItems.map(item => ({
          menuItemId: item.menuItemId || item.id,
          selectedSize: item.selectedSize,
          name: item.name,
          sellingPrice: getCartUnitPrice(item),
          quantity: item.quantity,
          image: item.image,
        })),
        sellerId: resolvedSellerId,
        deliveryAddress: {
          name: deliveryAddress.name || user?.name || 'Customer',
          phone: deliveryAddress.phone || user?.phone || '',
          street: deliveryAddress.street?.trim() || '',
          city: deliveryAddress.city?.trim() || 'Chandigarh',
          state: deliveryAddress.state?.trim() || 'Chandigarh',
          pincode: deliveryAddress.pincode?.trim() || '',
          fullAddress: `${deliveryAddress.street?.trim() || ''}, ${deliveryAddress.city?.trim() || 'Chandigarh'}, ${deliveryAddress.pincode?.trim() || ''}`.replace(/^, |, $/, ''),
          location: userLocation ? { type: 'Point', coordinates: [userLocation[0], userLocation[1]] } : undefined,
        },
        paymentMethod: selectedPayment.type,
        totalAmount: total,
        subtotal: totalAmount,
        deliveryFee: deliveryFee,
        platformFee: platformFee,
      };

      const orderResponse = await api.user.placeOrder(orderData);
      
      if (selectedPayment.type === 'wallet') {
        await processWalletPayment();
      } else {
        clearCart();
      }
      setSuccessOrderData({
        orderNumber: orderResponse.order?.orderNumber || 'DN-ORDER',
        total: total,
        paymentMethodName: selectedPayment?.name || 'Cash on Delivery',
        subscriptionUsed: Number(orderResponse.billing?.subscriptionUsed) || 0,
      });
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to place order');
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  }, [cartItems, deliveryAddress, selectedPayment, total, totalAmount, walletBalance, clearCart, navigation, processWalletPayment, user, deliveryPricing, userLocation, loading, totalSubBalance, cartSellerId]);

  const processPaymentFailure = (orderId: string) => {
    Alert.alert('Payment Failed', 'Your payment was not successful. Please try again.');
  };

  const confirmOrder = async (orderId: string) => {
    // This function is kept for backward compatibility but COD now shows success directly
    clearCart();
    Alert.alert('Order Placed!', 'Your order has been placed successfully!', [
      { text: 'View Orders', onPress: () => navigation.navigate('MainTabs' as any, { screen: 'Orders' }) }
    ]);
  };

  // Handle location detection
  const handleDetectLocation = async () => {
    try {
      setIsDetectingLocation(true);
      // Request location permission
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setIsDetectingLocation(false);
        Alert.alert('Permission Denied', 'Please allow location access to use this feature.');
        return;
      }

      // Get current location - Try last known first for speed
      let location = await Location.getLastKnownPositionAsync({});
      
      if (!location) {
        location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }
      
      const { latitude, longitude } = location.coords;
      setUserLocation([longitude, latitude]);

      // Use expo-location's built-in reverse geocoding (faster and more reliable)
      const addressResult = await Location.reverseGeocodeAsync({
        latitude,
        longitude
      });

      if (addressResult && addressResult.length > 0) {
        const addr = addressResult[0];
        
        // Filter out Plus Codes (like FXHR+Q3) from street address
        let streetName = addr.name || addr.street || addr.district || '';
        if (streetName.includes('+') && streetName.length <= 8) {
          streetName = addr.street || addr.district || addr.subregion || '';
        }

        setDeliveryAddress(prev => ({
          ...prev,
          street: streetName,
          city: addr.city || addr.subregion || '',
          state: addr.region || '',
          pincode: addr.postalCode || '',
        }));

        // ── Calculate distance-based delivery fee ──────────────────────
        const sellerId = cartItems.length > 0 ? cartItems[0].sellerId : null;
        if (sellerId && longitude != null && latitude != null) {
          try {
            setIsFetchingDeliveryFee(true);
            const feeRes = await api.user.calculateDeliveryFee({
              sellerId,
              customerLng: longitude,
              customerLat: latitude,
            });
            if (feeRes?.success) {
              setDeliveryPricing({
                distanceKm: feeRes.distanceKm,
                customerFee: feeRes.customerFee ?? 30,
                serviceable: feeRes.serviceable,
              });
              if (!feeRes.serviceable) {
                Alert.alert(
                  'Not Serviceable',
                  `Your location is ${feeRes.distanceKm} km from the restaurant. We currently deliver only up to ${SERVICE_RADIUS_KM} km.`
                );
              } else {
                Alert.alert('Location Detected', `Address auto-filled! Delivery: ₹${feeRes.customerFee} (${feeRes.distanceKm} km)`);
              }
            } else {
              Alert.alert('Location Detected', `Address auto-filled successfully!`);
            }
          } catch (feeErr) {
            console.log('[Checkout] Fee calc error:', feeErr);
            Alert.alert('Location Detected', `Address auto-filled successfully!`);
          } finally {
            setIsFetchingDeliveryFee(false);
          }
        } else {
          Alert.alert('Location Detected', `Address auto-filled successfully!`);
        }
        // ────────────────────────────────────────────────────────────────
      } else {
        // Fallback to nominatim if expo fails
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
        );
        const data = await response.json();
        if (data && data.address) {
          let streetName = data.address.road || data.address.house_number || data.address.suburb || '';
          // Avoid plus codes or very short codes
          if (streetName.includes('+') && streetName.length <= 8) {
            streetName = data.address.suburb || data.address.neighbourhood || '';
          }

          setDeliveryAddress(prev => ({
            ...prev,
            street: streetName,
            city: data.address.city || data.address.town || data.address.village || '',
            state: data.address.state || '',
            pincode: data.address.postcode || '',
          }));
          Alert.alert('Location Detected', `Address auto-filled successfully!`);
        }
      }
    } catch (error) {
      console.error('Location detection failed:', error);
      Alert.alert('Error', 'Could not detect location. Please enter manually.');
    } finally {
      setIsDetectingLocation(false);
    }
  };

  // ─── Presentation ───────────────────────────────────────────────────

  // Saved addresses only fill in the form; the delivery point stays the GPS location on the map
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  useEffect(() => {
    api.user.getAddresses()
      .then((res: any) => setSavedAddresses([...(res?.addresses || [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault))))
      .catch(() => {});
  }, []);
  const streetOf = (a: SavedAddress) => [a.fullAddress, a.street, a.landmark].filter(Boolean).join(', ');
  const applySavedAddress = (a: SavedAddress) =>
    setDeliveryAddress(prev => ({
      name: a.contactName || prev.name,
      phone: a.phone || prev.phone,
      street: streetOf(a),
      city: a.city || '',
      state: a.state || '',
      pincode: a.pincode || '',
    }));

  const paymentY = React.useRef(0);

  const notServiceable = !!deliveryPricing && !deliveryPricing.serviceable;
  const hasSubscription = totalSubBalance > 0;
  const subShortfall = Math.max(0, total - totalSubBalance);
  const walletShortfall = Math.max(0, total - walletBalance);
  const shownDeliveryFee = serverQuote?.deliveryFee ?? deliveryFee;
  // Whatever the total holds beyond food and delivery is tax, so the rows always add up to it
  const shownTaxes = serverQuote ? serverQuote.grandTotal - serverQuote.subtotal - serverQuote.deliveryFee : totalGst;
  const distanceKm = deliveryPricing?.distanceKm;

  const setField = (key: keyof typeof deliveryAddress) => (text: string) => setDeliveryAddress(prev => ({ ...prev, [key]: text }));

  const methodLabel =
    selectedPayment?.type === 'subscription' ? (subShortfall > 0 ? 'Subscription + Online' : 'Subscription')
    : selectedPayment?.name || 'Choose a method';
  const methodIcon: IconName =
    selectedPayment?.type === 'subscription' ? 'star' : selectedPayment?.type === 'wallet' ? 'wallet' : selectedPayment?.type === 'cod' ? 'cash' : 'qr-code';

  const leaveTo = (screen: 'Orders' | 'Home') => {
    setSuccessOrderData(null);
    navigation.navigate('MainTabs' as any, { screen });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Checkout" subtitle={cartItems[0]?.sellerName ? `From ${cartItems[0].sellerName}` : undefined} />

      {cartItems.length === 0 ? (
        <View style={[styles.body, { justifyContent: 'center' }]}>
          {/* The cart is emptied the moment an order is placed; the confirmation covers this screen then */}
          {successOrderData ? null : (
            <EmptyState
              icon="bag-handle-outline"
              title="Your cart is empty"
              subtitle="Add a few dishes before checking out."
              actionText="Browse food"
              onAction={() => leaveTo('Home')}
            />
          )}
        </View>
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            style={styles.body}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
          >
            {notServiceable ? (
              <Notice
                tone="danger"
                icon="warning"
                title={`Outside our ${SERVICE_RADIUS_KM} km delivery area`}
                message={`This kitchen is ${distanceKm} km from your location. Choose a closer kitchen or change your delivery location.`}
              />
            ) : null}

            {/* ─── Delivery address ─── */}
            <View style={styles.card}>
              <CardTitle
                icon="location"
                title="Delivery address"
                right={distanceKm != null && !notServiceable ? <Text style={styles.distance}>{distanceKm} km away</Text> : null}
              />
              <TouchableOpacity
                style={[styles.gps, isDetectingLocation && { opacity: 0.7 }]}
                onPress={handleDetectLocation}
                disabled={isDetectingLocation}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ busy: isDetectingLocation }}
              >
                {isDetectingLocation ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="locate" size={18} color={colors.primary} />}
                <Text style={styles.gpsText}>{isDetectingLocation ? 'Finding your location…' : 'Use my current location'}</Text>
              </TouchableOpacity>
              {userLocation ? (
                <View style={styles.map}>
                  <DeliveryMap userCoords={userLocation} height={140} />
                </View>
              ) : null}

              {savedAddresses.length > 0 ? (
                <View style={styles.saved}>
                  <Text style={type.label}>Saved addresses</Text>
                  <View style={styles.savedChips}>
                    {savedAddresses.map((a) => (
                      <Chip
                        key={a._id}
                        label={`${(a.label || 'other').replace(/^\w/, (l) => l.toUpperCase())} · ${a.city}`}
                        icon={a.label === 'home' ? 'home-outline' : a.label === 'work' ? 'briefcase-outline' : 'location-outline'}
                        selected={deliveryAddress.street === streetOf(a) && deliveryAddress.pincode === a.pincode}
                        onPress={() => applySavedAddress(a)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}

              <Input label="Street address" required icon="home-outline" placeholder="House no., building, street" value={deliveryAddress.street} onChangeText={setField('street')} error={requiredError(deliveryAddress.street, 'Enter your street address')} autoComplete="street-address" style={styles.field} />
              <View style={styles.fieldRow}>
                <Input label="City" required placeholder="City" value={deliveryAddress.city} onChangeText={setField('city')} error={requiredError(deliveryAddress.city, 'Enter your city')} style={[styles.field, { flex: 1 }]} />
                <Input label="Pincode" required placeholder="Pincode" keyboardType="number-pad" value={deliveryAddress.pincode} onChangeText={setField('pincode')} error={requiredError(deliveryAddress.pincode, 'Enter your pincode')} autoComplete="postal-code" style={[styles.field, { flex: 1 }]} />
              </View>
              <Input label="State" placeholder="State" value={deliveryAddress.state} onChangeText={setField('state')} style={styles.field} />
              <Divider style={{ marginBottom: spacing.md }} />
              <Input label="Name" required icon="person-outline" placeholder="Who is receiving the order?" value={deliveryAddress.name} onChangeText={setField('name')} autoComplete="name" style={styles.field} />
              <Input label="Phone number" required icon="call-outline" placeholder="The rider will call this number" keyboardType="phone-pad" value={deliveryAddress.phone} onChangeText={setField('phone')} autoComplete="tel" style={{ marginBottom: 0 }} />
            </View>

            {/* ─── Payment ─── */}
            <View onLayout={(e) => { paymentY.current = e.nativeEvent.layout.y; }} style={styles.group} accessibilityRole="radiogroup">
              <Text style={styles.groupTitle} accessibilityRole="header">Payment method</Text>

              {hasSubscription ? (
                <PaymentOption
                  dark
                  icon="star"
                  title="Subscription balance"
                  value={formatPrice(totalSubBalance)}
                  text={
                    subShortfall > 0
                      ? `${formatPrice(subShortfall)} extra will be charged online`
                      : `Covers this order${serverQuote?.subscription?.daysUsed ? ` · uses ${serverQuote.subscription.daysUsed} plan ${serverQuote.subscription.daysUsed === 1 ? 'day' : 'days'}` : ''}`
                  }
                  selected={selectedPayment?.type === 'subscription'}
                  onPress={() => setSelectedPayment({ id: 'subscription', name: 'Pay from Subscription Balance', icon: 'star', type: 'subscription' })}
                >
                </PaymentOption>
              ) : null}

              <PaymentOption
                icon="wallet"
                title="Wallet"
                value={formatPrice(walletBalance)}
                text={
                  walletBalance === 0 ? 'No balance yet'
                  : walletShortfall > 0 ? `${formatPrice(walletShortfall)} short of this order`
                  : `${formatPrice(walletBalance - total)} left after this order`
                }
                warn={walletBalance > 0 && walletShortfall > 0}
                selected={selectedPayment?.type === 'wallet'}
                disabled={walletBalance === 0}
                onPress={() => setSelectedPayment({ id: 'wallet', name: 'Wallet', icon: 'wallet', type: 'wallet' })}
              />

              {/* Online payment (Razorpay / UPI QR) is switched off for now. To bring it back:
              <PaymentOption icon="qr-code" title="Online payment" text="PhonePe, GPay, Paytm or any UPI app"
                selected={selectedPayment?.type === 'razorpay'}
                onPress={() => setSelectedPayment({ id: 'razorpay', name: 'Online Payment', icon: 'qr-code', type: 'razorpay' })} />
              */}

              <PaymentOption
                icon="cash"
                title="Cash on delivery"
                text="Pay when your order arrives"
                selected={selectedPayment?.type === 'cod'}
                onPress={() => setSelectedPayment({ id: 'cod', name: 'Cash on Delivery', icon: 'cash', type: 'cod' })}
              />
            </View>

            {/* ─── Summary and bill ─── */}
            <View style={styles.card}>
              <CardTitle icon="receipt" title="Order summary" />
              {cartItems.map(item => (
                <View key={item.id} style={styles.line}>
                  <VegIndicator isVeg={!!item.isVeg} size={13} />
                  <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>{item.name}</Text>
                  <Text style={styles.qty}>× {item.quantity}</Text>
                  <Text style={styles.linePrice}>{formatPrice(getCartUnitPrice(item) * item.quantity)}</Text>
                </View>
              ))}
              <Divider style={{ marginVertical: spacing.md }} />
              <PriceRow label="Item total" value={formatPrice(serverQuote?.subtotal ?? totalAmount)} />
              {isFetchingDeliveryFee ? (
                <View style={styles.feeLoading}>
                  <Text style={[type.small, { color: colors.textSecondary }]}>Delivery fee</Text>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : notServiceable ? (
                <PriceRow label="Delivery fee" value="Not available" tone="danger" />
              ) : (
                <PriceRow
                  label={distanceKm ? `Delivery fee (${distanceKm} km)` : 'Delivery fee'}
                  value={shownDeliveryFee > 0 ? formatPrice(shownDeliveryFee) : 'Free'}
                  tone={shownDeliveryFee > 0 ? 'default' : 'success'}
                />
              )}
              {shownTaxes >= 0.01 ? <PriceRow label="GST" value={formatPrice(shownTaxes)} /> : null}
              {subscriptionAmount > 0 ? <PriceRow label="From subscription" value={`- ${formatPrice(subscriptionAmount)}`} tone="success" /> : null}
              {walletAmount > 0 ? <PriceRow label="From wallet" value={`- ${formatPrice(walletAmount)}`} tone="success" /> : null}
              <Divider style={{ marginVertical: spacing.sm }} />
              <PriceRow label="You pay" value={formatPrice(payableAmount)} emphasis />
              {quoteProblem ? <Notice tone="danger" message={quoteProblem} style={{ marginTop: spacing.sm }} /> : null}
            </View>
          </ScrollView>

          <StickyFooter style={styles.payBar}>
            <TouchableOpacity
              style={styles.method}
              onPress={() => scrollRef.current?.scrollTo({ y: Math.max(0, paymentY.current - spacing.lg), animated: true })}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Paying with ${methodLabel}. Tap to change`}
            >
              <View style={styles.methodTop}>
                <Ionicons name={methodIcon} size={14} color={colors.textSecondary} />
                <Text style={type.caption}>Pay using</Text>
                <Ionicons name="chevron-up" size={12} color={colors.textSecondary} />
              </View>
              <Text style={type.label} numberOfLines={1}>{methodLabel}</Text>
            </TouchableOpacity>
            <Button
              title={notServiceable ? 'Not deliverable here' : payableAmount > 0 ? `Place order · ${formatPrice(payableAmount)}` : 'Place order'}
              onPress={handlePlaceOrder}
              loading={loading}
              disabled={notServiceable}
              style={styles.payButton}
            />
          </StickyFooter>
        </>
      )}

      {/* Online UPI QR Payment Modal */}
      <OnlinePaymentModal
        visible={razorpayModal}
        onClose={() => setRazorpayModal(false)}
        amount={payableAmount}
        onPaymentSuccess={async (txnId) => {
          try {
            const resolvedSellerId = cartItems.find(i => !!i.sellerId)?.sellerId || 
              (cartItems.length > 0 ? (typeof cartItems[0].sellerId === 'object' ? (cartItems[0].sellerId as any)?._id : cartItems[0].sellerId) : '') || '';

            const orderData = {
              items: cartItems.map(item => ({
                menuItemId: item.menuItemId || item.id,
                selectedSize: item.selectedSize,
                name: item.name,
                sellingPrice: getCartUnitPrice(item),
                quantity: item.quantity,
                image: item.image,
              })),
              sellerId: resolvedSellerId,
              deliveryAddress: {
                name: deliveryAddress.name || user?.name || 'Customer',
                phone: deliveryAddress.phone || user?.phone || '',
                street: deliveryAddress.street?.trim() || '',
                city: deliveryAddress.city?.trim() || 'Chandigarh',
                state: deliveryAddress.state?.trim() || 'Chandigarh',
                pincode: deliveryAddress.pincode?.trim() || '',
                fullAddress: `${deliveryAddress.street?.trim() || ''}, ${deliveryAddress.city?.trim() || 'Chandigarh'}, ${deliveryAddress.pincode?.trim() || ''}`.replace(/^, |, $/, ''),
                location: userLocation ? { type: 'Point', coordinates: [userLocation[0], userLocation[1]] } : undefined,
              },
              // Hybrid: the plan pays its part, this transfer the rest
              paymentMethod: selectedPayment?.type === 'subscription' ? 'hybrid' : 'online',
              transactionId: txnId || `UPI_${Date.now()}`,
              totalAmount: total,
              subtotal: totalAmount,
              deliveryFee: deliveryFee,
              platformFee: platformFee,
            };
            const orderResponse = await api.user.placeOrder(orderData);
            clearCart();
            setRazorpayModal(false);
            setSuccessOrderData({
              orderNumber: orderResponse.order?.orderNumber || 'DN-ORDER',
              total: total,
              // Manual UPI payments are confirmed by Dabba Nation, so the order starts as payment-pending
              paymentMethodName: orderResponse.order?.paymentStatus === 'paid' ? 'Online UPI Payment' : 'Online UPI · awaiting confirmation',
              subscriptionUsed: Number(orderResponse.billing?.subscriptionUsed) || 0,
            });
          } catch (err: any) {
            Alert.alert('Error', err.message || 'Failed to place order');
          }
        }}
      />

      <OrderPlacedModal order={successOrderData} onOrders={() => leaveTo('Orders')} onHome={() => leaveTo('Home')} />
    </SafeAreaView>
  );
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const CardTitle: React.FC<{ icon: IconName; title: string; right?: React.ReactNode }> = ({ icon, title, right }) => (
  <View style={styles.cardTitle}>
    <Ionicons name={icon} size={18} color={colors.primary} />
    <Text style={styles.cardTitleText} accessibilityRole="header">{title}</Text>
    {right}
  </View>
);

/** Radio card. `dark` is the espresso highlight used for the subscription balance. */
const PaymentOption: React.FC<{
  icon: IconName;
  title: string;
  text: string;
  value?: string;
  selected: boolean;
  disabled?: boolean;
  warn?: boolean;
  dark?: boolean;
  onPress: () => void;
  children?: React.ReactNode;
}> = ({ icon, title, text, value, selected, disabled, warn, dark, onPress, children }) => (
  <TouchableOpacity
    style={[styles.option, dark && styles.optionDark, selected && styles.optionSelected, selected && !dark && styles.optionTint, disabled && { opacity: 0.55 }]}
    onPress={() => {
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      onPress();
    }}
    disabled={disabled}
    activeOpacity={0.85}
    accessibilityRole="radio"
    accessibilityState={{ checked: selected, disabled: !!disabled }}
    accessibilityLabel={[title, value, text].filter(Boolean).join(', ')}
  >
    <View style={styles.optionRow}>
      <View style={[styles.optionIcon, dark && styles.optionIconDark]}>
        <Ionicons name={icon} size={20} color={dark ? colors.warning : colors.successStrong} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.subheading, dark && { color: colors.textOnInk }]}>{title}</Text>
        <Text style={[type.caption, dark && { color: colors.textOnInkMuted }, warn && { color: colors.danger }]}>{text}</Text>
      </View>
      {value ? <Text style={[type.price, dark && { color: colors.textOnInk }]}>{value}</Text> : null}
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? (dark ? colors.textOnInk : colors.primary) : dark ? colors.textOnInkMuted : colors.textTertiary}
      />
    </View>
    {children}
  </TouchableOpacity>
);

const OrderPlacedModal: React.FC<{
  order: { orderNumber: string; total: number; paymentMethodName: string; subscriptionUsed?: number } | null;
  onOrders: () => void;
  onHome: () => void;
}> = ({ order, onOrders, onHome }) => {
  const [pop] = useState(() => new Animated.Value(0));
  const visible = !!order;
  useEffect(() => {
    if (!visible) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 70, useNativeDriver: Platform.OS !== 'web' }).start();
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [visible, pop]);

  const covered = order?.subscriptionUsed || 0;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onOrders} statusBarTranslucent>
      <View style={styles.placedOverlay}>
        <View style={styles.placedCard}>
          <Animated.View style={[styles.placedHalo, { transform: [{ scale: pop }] }]}>
            <View style={styles.placedTick}>
              <Ionicons name="checkmark" size={40} color={colors.white} />
            </View>
          </Animated.View>
          <Text style={styles.placedTitle} accessibilityRole="header">Order placed!</Text>
          <Text style={styles.placedText}>The kitchen has your order. We&apos;ll keep you posted at every step.</Text>
          <View style={styles.placedBox}>
            <PriceRow label="Order number" value={`#${order?.orderNumber ?? ''}`} />
            <PriceRow label="Payment" value={order?.paymentMethodName ?? ''} />
            {covered > 0 ? <PriceRow label="From your subscription" value={`- ${formatPrice(covered)}`} tone="success" /> : null}
            <Divider style={{ marginVertical: spacing.xs }} />
            <PriceRow label={covered > 0 ? 'Left to pay' : 'Total'} value={formatPrice(Math.max(0, (order?.total ?? 0) - covered))} emphasis />
          </View>
          <Button title="Track my order" icon="bicycle-outline" onPress={onOrders} fullWidth />
          <Button title="Back to home" variant="tertiary" onPress={onHome} style={{ marginTop: spacing.xs }} />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.screen, gap: spacing.lg },

  card: { ...surfaces.card, padding: spacing.lg },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  cardTitleText: { ...type.title, fontSize: 18, lineHeight: 24, flex: 1 },
  distance: { ...type.caption, fontFamily: fonts.semiBold, color: colors.successStrong, backgroundColor: colors.successSoft, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, overflow: 'hidden' },

  gps: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryBorder, marginBottom: spacing.md },
  gpsText: { ...type.label, color: colors.primaryInk },
  map: { borderRadius: radius.md, overflow: 'hidden', marginBottom: spacing.md },
  saved: { gap: spacing.sm, marginBottom: spacing.lg },
  savedChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  field: { marginBottom: spacing.md },
  fieldRow: { flexDirection: 'row', gap: spacing.md },

  group: { gap: spacing.sm + 2 },
  groupTitle: { ...type.title, fontSize: 18, lineHeight: 24 },
  option: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, padding: spacing.md + 2 },
  optionTint: { backgroundColor: colors.primarySoft },
  optionDark: { backgroundColor: colors.inkSurface, borderColor: colors.inkSurface },
  optionSelected: { borderColor: colors.primary },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  optionIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
  optionIconDark: { backgroundColor: 'rgba(249,247,240,0.12)' },

  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 5 },
  qty: { ...type.small, color: colors.textSecondary },
  linePrice: { ...type.price, fontSize: 14, minWidth: 56, textAlign: 'right' },
  feeLoading: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },

  payBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  method: { flex: 1, minHeight: 44, justifyContent: 'center' },
  methodTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  payButton: { flex: 1.7 },

  placedOverlay: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  placedCard: { width: '100%', maxWidth: 400, alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: radius.xl + 4, padding: spacing.xxl, paddingBottom: spacing.md, ...elevation.raised },
  placedHalo: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
  placedTick: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  placedTitle: { ...type.display, marginTop: spacing.lg },
  placedText: { ...type.small, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs },
  placedBox: { alignSelf: 'stretch', backgroundColor: colors.inputFill, borderRadius: radius.lg, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, marginVertical: spacing.xl },
});
