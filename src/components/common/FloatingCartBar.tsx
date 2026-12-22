import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart } from '../../context/CartContext';
import { getImageUrl } from '../../config/api';
import { colors, elevation, fonts, formatPrice, gradients, radius, sizes, spacing } from '../../theme';

const SHOW_ON_TABS = new Set(['Home', 'Orders', 'MyPlans', 'Wallet', 'Settings']);

/**
 * Swiggy/Zomato-style floating cart pill that hovers cleanly above MobileNavBar
 * whenever the user has items in their cart.
 */
export const FloatingCartBar: React.FC = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { items, totalItems, totalAmount } = useCart();
  const [currentScreen, setCurrentScreen] = React.useState('Home');

  React.useEffect(() => {
    const updateScreen = (state: any) => {
      if (!state) return;
      let route = state.routes[state.index];
      while (route.state) {
        route = route.state.routes[route.state.index ?? 0];
      }
      if (route.name === 'MainTabs') {
        setCurrentScreen(route.params?.screen || 'Home');
        return;
      }
      setCurrentScreen(route.name);
    };

    try {
      const state = navigation.getState();
      if (state) updateScreen(state);
    } catch {}

    const unsubscribe = navigation.addListener('state', (e: any) => {
      if (e.data?.state) updateScreen(e.data.state);
    });
    return unsubscribe;
  }, [navigation]);

  if (totalItems <= 0 || !SHOW_ON_TABS.has(currentScreen)) {
    return null;
  }

  const firstItem = items[0];
  const thumb = firstItem?.image ? getImageUrl(firstItem.image) : null;
  const sellerName = firstItem?.sellerName || 'Your Kitchen';
  const bottomOffset = sizes.tabBarHeight + Math.max(insets.bottom, 8) + 10;

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    navigation.navigate('Cart');
  };

  return (
    <View style={[styles.wrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`View cart, ${totalItems} items, total ${formatPrice(totalAmount)}`}
        style={styles.touchable}
      >
        <LinearGradient
          colors={[...gradients.primary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.bar}
        >
          <View style={styles.left}>
            {thumb ? (
              <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={styles.thumbFallback}>
                <Ionicons name="bag-handle" size={18} color={colors.primary} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.countLine} numberOfLines={1}>
                {totalItems} {totalItems === 1 ? 'item' : 'items'}  ·  {formatPrice(totalAmount)}
              </Text>
              <Text style={styles.sellerLine} numberOfLines={1}>
                From {sellerName}
              </Text>
            </View>
          </View>

          <View style={styles.ctaPill}>
            <Text style={styles.ctaText}>View Cart</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.primary} />
          </View>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: spacing.screen,
    right: spacing.screen,
    zIndex: 999,
  },
  touchable: {
    borderRadius: radius.lg,
    ...elevation.brand,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    gap: spacing.md,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  thumb: {
    width: 38,
    height: 38,
    borderRadius: radius.sm + 2,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.6)',
    backgroundColor: colors.surface,
  },
  thumbFallback: {
    width: 38,
    height: 38,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countLine: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  sellerLine: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 1,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  ctaText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.primary,
  },
});
