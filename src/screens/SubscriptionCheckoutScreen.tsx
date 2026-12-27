import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, Alert, Modal, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, Divider, Notice, PriceRow, ScreenHeader, SkeletonList, StickyFooter } from '../components/common';
import RazorpayCheckout, { isRazorpayAvailable } from '../utils/razorpay';
import api, { API_ENDPOINTS } from '../config/api';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/RootNavigator';
import { colors, elevation, formatPrice, radius, spacing, surfaces, type } from '../theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteType = RouteProp<RootStackParamList, 'SubscriptionCheckout'>;

interface PaymentBreakdown {
  totalAmount: number;
  walletBalance: number;
  walletAmount: number;
  razorpayAmount: number;
}

export default function SubscriptionCheckoutScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteType>();
  const { user, refreshProfile } = useAuth();
  
  const { planId, planName, amount, durationDays, homeChefId, homeChefName, perDayValue } = route.params;

  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [useWallet, setUseWallet] = useState(true);
  const [breakdown, setBreakdown] = useState<PaymentBreakdown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activated, setActivated] = useState(false);

  // Prevent blank screen - ensure component is mounted before fetching
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchWalletBalance();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  const calculateBreakdown = React.useCallback((balance: number, useWalletPay: boolean) => {
    let walletAmount = 0;
    let razorpayAmount = amount;

    if (useWalletPay && balance > 0) {
      if (balance >= amount) {
        walletAmount = amount;
        razorpayAmount = 0;
      } else {
        walletAmount = balance;
        razorpayAmount = amount - balance;
      }
    }

    setBreakdown({
      totalAmount: amount,
      walletBalance: balance,
      walletAmount,
      razorpayAmount,
    });
  }, [amount]);

  const fetchWalletBalance = React.useCallback(async () => {
    try {
      setError(null);
      // Get user wallet balance - same as web app
      const response = await api.get('/user/wallet/transactions');
      const balance = response.data?.balance || response.data?.data?.balance || 0;
      setWalletBalance(balance);
      calculateBreakdown(balance, useWallet);
    } catch (error: any) {
      console.error('Error fetching wallet balance:', error);
      setError(error?.response?.data?.message || 'Failed to load wallet balance');
      calculateBreakdown(0, false);
    } finally {
      setLoading(false);
    }
  }, [useWallet, calculateBreakdown]);

  const toggleWallet = React.useCallback(() => {
    const newUseWallet = !useWallet;
    setUseWallet(newUseWallet);
    calculateBreakdown(walletBalance, newUseWallet);
  }, [useWallet, walletBalance, calculateBreakdown]);

  const verifyHybridPayment = React.useCallback(async (paymentData: any, rzOrderId: string) => {
    try {
      // Step 1: Verify payment with Razorpay
      await api.post(API_ENDPOINTS.VERIFY_RAZORPAY_PAYMENT, {
        razorpayOrderId: rzOrderId,
        razorpayPaymentId: paymentData.razorpay_payment_id,
        razorpaySignature: paymentData.razorpay_signature,
      });

      // Step 2: Finalize subscription purchase
      await api.post(API_ENDPOINTS.PURCHASE_SUBSCRIPTION, {
        planId,
        sellerId: homeChefId,
        totalAmount: amount,
        totalDays: durationDays,
        usedWallet: useWallet && (breakdown?.walletAmount || 0) > 0,
        walletAmount: breakdown?.walletAmount || 0,
        razorpay_order_id: rzOrderId,
        razorpay_payment_id: paymentData.razorpay_payment_id,
        razorpay_signature: paymentData.razorpay_signature,
      });

      await refreshProfile();
      
      setActivated(true);
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Payment verification failed');
    }
  }, [planId, homeChefId, amount, durationDays, useWallet, breakdown, planName, homeChefName, navigation]);

  const verifyWalletPayment = React.useCallback(async () => {
    try {
      await api.post(API_ENDPOINTS.PURCHASE_SUBSCRIPTION, {
        planId,
        sellerId: homeChefId,
        totalAmount: amount,
        totalDays: durationDays,
        usedWallet: true,
        walletAmount: amount,
      });

      await refreshProfile();
      setActivated(true);
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Wallet payment failed');
    }
  }, [planId, homeChefId, amount, durationDays, planName, homeChefName, navigation]);

  const handlePayment = React.useCallback(async () => {
    if (!breakdown) return;
    
    if (breakdown.razorpayAmount === 0) {
      setProcessing(true);
      await verifyWalletPayment();
      setProcessing(false);
      return;
    }

    if (!isRazorpayAvailable()) {
      Alert.alert(
        'Online payment unavailable',
        `Online payment isn't available in this build. Add ₹${breakdown.razorpayAmount} more to your wallet, or buy this plan from the installed Dabba Nation app.`
      );
      return;
    }

    setProcessing(true);
    try {
      const { data } = await api.post(API_ENDPOINTS.CREATE_RAZORPAY_ORDER, { amount: breakdown.razorpayAmount });
      const rzOrderId = data?.orderId;
      if (!rzOrderId || !data?.key) throw new Error(data?.message || 'Could not start the payment');
      const paymentData = await RazorpayCheckout.open({
        description: `${planName} with ${homeChefName}`,
        currency: 'INR',
        key: data.key,
        amount: data.amount,
        name: 'Dabba Nation',
        order_id: rzOrderId,
        prefill: { email: user?.email || '', contact: user?.phone || '', name: user?.name || '' },
        theme: { color: colors.primary },
      });
      await verifyHybridPayment(paymentData, rzOrderId);
    } catch (error: any) {
      if (error?.code !== 2) {
        Alert.alert('Payment not completed', error?.response?.data?.message || error?.description || error?.message || 'Please try again');
      }
    } finally {
      setProcessing(false);
    }
  }, [breakdown, verifyWalletPayment, verifyHybridPayment, planName, homeChefName, user]);

  const toPay = breakdown ? breakdown.razorpayAmount : amount;
  const walletCovers = !!breakdown && breakdown.razorpayAmount === 0;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Subscription payment" subtitle="Step 2 of 2" />
      <ScrollView style={styles.body} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.plan}>
          <Text style={styles.planName} accessibilityRole="header">{planName}</Text>
          <Text style={styles.planText}>Cooked by {homeChefName}</Text>
          <View style={styles.planMeta}>
            <View style={styles.metaItem}>
              <Ionicons name="calendar-outline" size={15} color={colors.warning} />
              <Text style={styles.metaText}>{durationDays} days</Text>
            </View>
            {perDayValue ? (
              <View style={styles.metaItem}>
                <Ionicons name="restaurant-outline" size={15} color={colors.warning} />
                <Text style={styles.metaText}>{formatPrice(perDayValue)} a day</Text>
              </View>
            ) : null}
          </View>
        </View>

        {loading ? (
          <SkeletonList count={2} imageSize={44} />
        ) : (
          <>
            {error ? (
              <Notice tone="warning" message="We couldn't load your wallet balance." actionLabel="Retry" onAction={() => { setLoading(true); fetchWalletBalance(); }} />
            ) : null}

            {walletBalance > 0 ? (
              <View style={[styles.card, styles.wallet, useWallet && styles.walletOn]}>
                <View style={styles.icon}>
                  <Ionicons name="wallet" size={20} color={colors.successStrong} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.subheading}>Use wallet balance</Text>
                  <Text style={type.caption}>{formatPrice(walletBalance)} available</Text>
                </View>
                <Switch
                  value={useWallet}
                  onValueChange={toggleWallet}
                  trackColor={{ false: colors.muted, true: colors.success }}
                  thumbColor={colors.white}
                  ios_backgroundColor={colors.muted}
                  {...(Platform.OS === 'web' ? { activeThumbColor: colors.white } : null)}
                  accessibilityLabel="Use wallet balance"
                />
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle} accessibilityRole="header">Payment summary</Text>
              <PriceRow label="Plan price" value={formatPrice(amount)} />
              {breakdown && breakdown.walletAmount > 0 ? <PriceRow label="From wallet" value={`- ${formatPrice(breakdown.walletAmount)}`} tone="success" /> : null}
              <Divider style={{ marginVertical: spacing.sm }} />
              <PriceRow label={walletCovers ? 'Left to pay' : 'To pay online'} value={formatPrice(toPay)} emphasis />
            </View>

            {!walletCovers ? (
              <View style={[styles.card, styles.wallet]}>
                <View style={styles.icon}>
                  <Ionicons name="card" size={20} color={colors.successStrong} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.subheading}>Online payment</Text>
                  <Text style={type.caption}>Secure checkout by Razorpay</Text>
                </View>
                <Ionicons name="shield-checkmark" size={20} color={colors.successStrong} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <StickyFooter style={styles.footer}>
        <View>
          <Text style={type.caption}>{walletCovers ? 'From wallet' : 'To pay'}</Text>
          <Text style={[type.price, { fontSize: 20, lineHeight: 26 }]}>{formatPrice(walletCovers ? amount : toPay)}</Text>
        </View>
        <Button title={walletCovers ? 'Activate plan' : 'Pay online'} iconRight="arrow-forward" onPress={handlePayment} loading={processing} disabled={loading} style={{ flex: 1 }} />
      </StickyFooter>

      <Modal visible={activated} transparent animationType="fade" statusBarTranslucent onRequestClose={() => navigation.navigate('Subscriptions')}>
        <View style={styles.overlay}>
          <View style={styles.done}>
            <View style={styles.doneIcon}>
              <Ionicons name="checkmark" size={40} color={colors.white} />
            </View>
            <Text style={[type.display, { textAlign: 'center' }]} accessibilityRole="header">Plan activated!</Text>
            <Text style={styles.doneText}>Your {planName} plan with {homeChefName} is ready. Choose your subscription balance at checkout when you order from them.</Text>
            <Button title="View my subscription" onPress={() => { setActivated(false); navigation.navigate('Subscriptions'); }} fullWidth />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.screen, gap: spacing.lg },

  plan: { backgroundColor: colors.inkSurface, borderRadius: radius.xl, padding: spacing.xl },
  planName: { ...type.title, color: colors.textOnInk },
  planText: { ...type.small, color: colors.textOnInkMuted, marginTop: 2 },
  planMeta: { flexDirection: 'row', gap: spacing.xl, marginTop: spacing.lg },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { ...type.label, color: colors.textOnInk },

  card: { ...surfaces.card, padding: spacing.lg },
  cardTitle: { ...type.title, fontSize: 18, lineHeight: 24, marginBottom: spacing.xs },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  walletOn: { borderWidth: 1.5, borderColor: colors.success },
  icon: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },

  overlay: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  done: { width: '100%', maxWidth: 400, alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: radius.xl + 4, padding: spacing.xxl, ...elevation.raised },
  doneIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
  doneText: { ...type.small, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.xl },
});
