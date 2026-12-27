import React, { useState, useEffect } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { api } from '../services/api';
import { EmptyState, ErrorState, ScreenHeader, Skeleton } from '../components/common';
import { Plan, PlanDetailsSheet, PlanOfferCard, PlanPromo } from '../components/plans';
import { colors, radius, spacing } from '../theme';

export default function AllPlansScreen() {
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<Plan | null>(null);

  const fetchPlans = async () => {
    try {
      const res = await api.user.getSubscriptionPlans();
      setPlans(Array.isArray(res) ? res : res.plans || res.data || []);
      setFailed(false);
    } catch (error) {
      console.error('Error fetching plans:', error);
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchPlans(); }, []);

  const handleSelectPlan = (plan: Plan) => {
    setSelected(null);
    navigation.navigate('SelectHomeChef', {
      planId: plan._id,
      planName: plan.plan_name,
      amount: plan.total_amount,
      durationDays: plan.total_days,
      perDayValue: plan.per_day_value,
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Dabba plans" subtitle="Home-style meals, every day" />
      <View style={styles.body}>
        {loading ? (
          <View style={styles.list}>
            {[0, 1].map((i) => <Skeleton key={i} height={330} radius={radius.xl} />)}
          </View>
        ) : failed && plans.length === 0 ? (
          <ErrorState title="We couldn't load the plans" onRetry={() => { setLoading(true); fetchPlans(); }} />
        ) : (
          <FlatList
            data={plans}
            keyExtractor={(p) => p._id}
            renderItem={({ item }) => <PlanOfferCard plan={item} onSubscribe={() => handleSelectPlan(item)} onDetails={() => setSelected(item)} />}
            ListHeaderComponent={plans.length ? <PlanPromo /> : null}
            ListEmptyComponent={<EmptyState icon="calendar-outline" title="No plans right now" subtitle="New subscription plans will show up here." />}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPlans(); }} colors={[colors.primary]} tintColor={colors.primary} />}
          />
        )}
      </View>
      <PlanDetailsSheet plan={selected} onClose={() => setSelected(null)} onSubscribe={handleSelectPlan} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  list: { padding: spacing.screen, paddingBottom: spacing.xxxl, gap: spacing.lg },
});
