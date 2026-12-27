import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useIsFocused } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import api, { API_ENDPOINTS } from '../config/api';
import { RootStackParamList } from '../navigation/RootNavigator';
import { Badge, Divider, EmptyState, ErrorState, ScreenHeader, SegmentedControl, Skeleton } from '../components/common';
import { useBottomBarClearance } from '../components/common/FloatingCartBar';
import { ActivePlanCard, Plan, PlanDetailsSheet, PlanOfferCard, PlanPromo } from '../components/plans';
import { colors, radius, spacing, surfaces, type } from '../theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

type RouteType = RouteProp<RootStackParamList, 'SubscriptionPlans'>;

export default function SubscriptionPlansScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteType>();
  // The same screen is the My Plans tab and a stack page with its own back button
  const isTab = (route.name as string) === 'MyPlans';
  const bottomClearance = useBottomBarClearance(isTab);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [hasAutoOpened, setHasAutoOpened] = useState(false);
  
  // New States for My Plan and History
  const [activeTab, setActiveTab] = useState<'plans' | 'my-plan' | 'history'>('plans');
  const [activeSubscriptions, setActiveSubscriptions] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);

  const isFocused = useIsFocused();
  const fetching = React.useRef(false);

  const loadAllData = React.useCallback(async () => {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    console.log('[SubscriptionPlansScreen] Loading all data...');
    try {
      await Promise.all([
        fetchPlans(),
        fetchActiveSubs(),
        fetchHistory()
      ]);
    } catch (err) {
      console.error('[SubscriptionPlansScreen] Error loading data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      fetching.current = false;
      console.log('[SubscriptionPlansScreen] Data loading complete.');
    }
  }, []);

  const lastFetchedFocus = React.useRef(false);

  useEffect(() => {
    if (isFocused && !lastFetchedFocus.current) {
      loadAllData();
      lastFetchedFocus.current = true;
    } else if (!isFocused) {
      lastFetchedFocus.current = false;
    }
  }, [isFocused, loadAllData]);

  // Set active tab based on route params if provided
  useEffect(() => {
    if (route.params?.activeTab) {
      setActiveTab(route.params.activeTab as any);
    }
  }, [route.params?.activeTab]);

  // Auto-select plan from route params
  useEffect(() => {
    if (route.params?.planId && plans.length > 0 && !hasAutoOpened) {
      const plan = plans.find(p => p._id === route.params?.planId);
      if (plan) {
        setSelectedPlan(plan);
        setHasAutoOpened(true);
        setActiveTab('plans'); // Ensure we are on plans tab
      }
    }
  }, [route.params?.planId, plans, hasAutoOpened]);

  const fetchActiveSubs = async () => {
    try {
      const res = await api.get('/subscriptions/active');
      
      // Handle all possible response structures (res.data.subscriptions or res.data.data.subscriptions or res.data.subscription)
      let subs = [];
      if (res.data?.subscriptions) {
        subs = res.data.subscriptions;
      } else if (res.data?.data?.subscriptions) {
        subs = res.data.data.subscriptions;
      } else if (res.data?.subscription) {
        // Fallback for single object
        subs = [res.data.subscription];
      } else if (res.data?.data?.subscription) {
        subs = [res.data.data.subscription];
      }

      console.log('[SubscriptionPlansScreen] Final subscriptions array:', subs.length);
      setActiveSubscriptions(Array.isArray(subs) ? subs : []);
    } catch (e) {
      console.error('Error fetching active subs:', e);
    }
  };

  const fetchHistory = async () => {
    try {
      const res = await api.get('/subscriptions/my-subscriptions');
      const subs = res.data?.subscriptions || res.data?.data?.subscriptions || [];
      setHistory(subs);
    } catch (e) {
      console.error('Error fetching history:', e);
    }
  };

  const fetchPlans = async () => {
    try {
      setError(null);
      const response = await api.get(API_ENDPOINTS.SUBSCRIPTION_PLANS + '?active=true');
      const plansData = response.data?.plans || response.data?.data || [];
      setPlans(plansData);
    } catch (error: any) {
      console.error('Error fetching plans:', error);
      setError(error?.response?.data?.message || 'Failed to load plans');
    }
  };

  const handleSelectPlan = (plan: Plan) => {
    navigation.navigate('SelectHomeChef', {
      planId: plan._id,
      planName: plan.plan_name,
      amount: plan.total_amount,
      durationDays: plan.total_days,
      perDayValue: plan.per_day_value,
    });
  };

  const formatDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const firstLoad = loading && plans.length === 0 && activeSubscriptions.length === 0 && history.length === 0;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="My plans" showBack={!isTab} style={isTab ? undefined : styles.stackHeader} />
      <SegmentedControl
        options={[
          { key: 'plans', label: 'Plans' },
          { key: 'my-plan', label: 'My plan' },
          { key: 'history', label: 'History' },
        ]}
        value={activeTab}
        onChange={setActiveTab}
        style={[styles.tabs, !isTab && { marginTop: spacing.md }]}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: bottomClearance }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadAllData(); }} colors={[colors.primary]} tintColor={colors.primary} />
        }
      >
        {firstLoad ? (
          [0, 1].map((i) => <Skeleton key={i} height={activeTab === 'plans' ? 330 : 200} radius={radius.xl} />)
        ) : activeTab === 'plans' ? (
          error && plans.length === 0 ? (
            <ErrorState title="We couldn't load the plans" message={error} onRetry={loadAllData} />
          ) : plans.length === 0 ? (
            <EmptyState icon="calendar-outline" title="No plans right now" subtitle="New subscription plans will show up here." />
          ) : (
            <>
              <PlanPromo />
              {plans.map((plan) => (
                <PlanOfferCard key={plan._id} plan={plan} onSubscribe={() => handleSelectPlan(plan)} onDetails={() => setSelectedPlan(plan)} />
              ))}
            </>
          )
        ) : activeTab === 'my-plan' ? (
          activeSubscriptions.length > 0 ? (
            activeSubscriptions.map((sub: any) => (
              <ActivePlanCard key={sub._id} subscription={sub} onOpen={() => navigation.navigate('SubscriptionItems', { subscriptionId: sub._id })} />
            ))
          ) : (
            <EmptyState
              icon="calendar-outline"
              title="No active plan"
              subtitle="Subscribe to a home chef and get home-style meals every day."
              actionText="Browse plans"
              onAction={() => setActiveTab('plans')}
            />
          )
        ) : history.length > 0 ? (
          <View style={styles.history}>
            {history.map((sub: any, index: number) => (
              <View key={sub._id}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.historyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={type.subheading} numberOfLines={1}>{sub.plan_id?.plan_name || 'Past plan'}</Text>
                    <Text style={type.caption} numberOfLines={1}>{[sub.seller_id?.businessName, `Started ${formatDate(sub.createdAt)}`].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <Badge text={String(sub.status || '').replace(/^\w/, (l) => l.toUpperCase())} variant={sub.status === 'active' ? 'success' : 'neutral'} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <EmptyState icon="receipt-outline" title="No history yet" subtitle="Plans you subscribe to will be listed here." />
        )}
      </ScrollView>

      <PlanDetailsSheet
        plan={selectedPlan}
        onClose={() => setSelectedPlan(null)}
        onSubscribe={(plan) => {
          setSelectedPlan(null);
          handleSelectPlan(plan);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  stackHeader: { backgroundColor: colors.canvas },
  tabs: { marginHorizontal: spacing.screen },
  content: { padding: spacing.screen, gap: spacing.lg },
  history: { ...surfaces.card, paddingHorizontal: spacing.lg },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
});
