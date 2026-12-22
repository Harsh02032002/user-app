import React from 'react';
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Image, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors, elevation, fonts, gradients, radius, spacing, surfaces, type } from '../../theme';

/**
 * Shared shell for sign-in, registration and OTP.
 * Brand-gradient hero with subtle spice texture and an overlapping elevated warm-ivory card.
 */
export const AuthLayout: React.FC<{
  title: string;
  subtitle?: React.ReactNode;
  badge?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  onBack?: () => void;
}> = ({ title, subtitle, badge, children, footer, onBack }) => {
  const navigation = useNavigation<any>();
  const goBack = onBack || (() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Landing')));
  return (
    <View style={styles.container}>
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <Image source={require('../../../assets/images/hero-bg.jpg')} style={styles.heroTexture} resizeMode="cover" />
            <LinearGradient
              colors={['rgba(48,37,29,0.08)', 'rgba(48,37,29,0.28)']}
              style={StyleSheet.absoluteFill}
            />
            <SafeAreaView edges={['top']} style={styles.heroInner}>
              <View style={styles.topRow}>
                <TouchableOpacity onPress={goBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="arrow-back" size={20} color={colors.white} />
                </TouchableOpacity>
                <View style={styles.brandRow}>
                  <Image source={require('../../../assets/images/logo.png')} style={styles.logo} resizeMode="cover" accessibilityLabel="Dabba Nation" />
                  <Text style={styles.brandName}>Dabba Nation</Text>
                </View>
                <View style={styles.backSpacer} />
              </View>

              {badge ? (
                <View style={styles.heroBadge}>
                  <Ionicons name="shield-checkmark" size={12} color="#FFE7A8" />
                  <Text style={styles.heroBadgeText}>{badge}</Text>
                </View>
              ) : null}

              <Text style={[styles.title, badge ? { marginTop: spacing.md } : null]} accessibilityRole="header">{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </SafeAreaView>
          </LinearGradient>

          <View style={styles.inner}>
            <View style={styles.card}>{children}</View>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  scroll: { flexGrow: 1, paddingBottom: spacing.xxxl },

  hero: {
    paddingBottom: spacing.xxxl * 2,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  heroTexture: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', opacity: 0.12 },
  heroInner: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: spacing.xl },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.md },
  back: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backSpacer: { width: 38, height: 38 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)' },
  brandName: { fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 22, color: colors.white },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: spacing.xxl,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(48, 37, 29, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroBadgeText: { fontFamily: fonts.semiBold, fontSize: 11, lineHeight: 14, color: '#FFE7A8' },
  title: { fontFamily: fonts.displayBold, fontSize: 30, lineHeight: 36, color: colors.white, marginTop: spacing.xxl },
  subtitle: { ...type.body, color: 'rgba(255,255,255,0.88)', marginTop: spacing.xs },

  inner: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: spacing.screen },
  card: {
    ...surfaces.card,
    ...elevation.raised,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xl + 4,
    marginTop: -spacing.xxxl - 4,
    padding: spacing.xl,
  },
  footer: { marginTop: spacing.xl, alignItems: 'center', paddingHorizontal: spacing.md },
});
