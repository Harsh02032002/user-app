import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { getImageUrl } from '../../services/api';
import { deleteAccountFlow } from '../../utils/accountDeletion';
import { Card, Divider, ListRow, ScreenHeader } from '../../components/common';
import { useBottomBarClearance } from '../../components/common/FloatingCartBar';
import { colors, elevation, fonts, gradients, radius, spacing, surfaces, type } from '../../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Row = { icon: IconName; title: string; onPress: () => void; destructive?: boolean };

/** Account hub. The profile, photo and password forms live in EditProfile. */
export function SettingsScreen() {
  const navigation = useNavigation<any>();
  const { user, logout } = useAuth();
  const bottomClearance = useBottomBarClearance();
  // Registered both as the Account tab and as a stack page
  const isTab = useNavigationState((s) => s.type === 'tab');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);

  const avatar = getImageUrl(user?.profileImage || user?.avatar);
  const banner = getImageUrl(user?.banner);
  useEffect(() => { setAvatarFailed(false); }, [avatar]);
  useEffect(() => { setBannerFailed(false); }, [banner]);

  const page = (pageType: 'about' | 'help' | 'privacy' | 'terms' | 'contact' | 'refund') => () => navigation.navigate('StaticPage', { type: pageType });

  const shortcuts: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'receipt', label: 'Orders', onPress: () => navigation.navigate('MainTabs', { screen: 'Orders' }) },
    { icon: 'calendar', label: 'My plans', onPress: () => navigation.navigate('MainTabs', { screen: 'MyPlans' }) },
    { icon: 'wallet', label: 'Wallet', onPress: () => navigation.navigate('MainTabs', { screen: 'Wallet' }) },
    { icon: 'heart', label: 'Wishlist', onPress: () => navigation.navigate('Wishlist') },
  ];

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Your account',
      rows: [
        { icon: 'person-outline', title: 'Profile and password', onPress: () => navigation.navigate('EditProfile') },
        { icon: 'location-outline', title: 'Saved addresses', onPress: () => navigation.navigate('Addresses') },
        { icon: 'card-outline', title: 'Payment methods', onPress: () => navigation.navigate('PaymentMethods') },
        { icon: 'notifications-outline', title: 'Notifications', onPress: () => navigation.navigate('Notifications') },
      ],
    },
    {
      title: 'Help and information',
      rows: [
        { icon: 'help-circle-outline', title: 'Help center', onPress: page('help') },
        { icon: 'call-outline', title: 'Contact us', onPress: page('contact') },
        { icon: 'information-circle-outline', title: 'About Dabba Nation', onPress: page('about') },
        { icon: 'refresh-circle-outline', title: 'Refund policy', onPress: page('refund') },
        { icon: 'document-text-outline', title: 'Privacy policy', onPress: page('privacy') },
        { icon: 'reader-outline', title: 'Terms of service', onPress: page('terms') },
      ],
    },
    {
      // Deleting the account from inside the app is a Play Store requirement
      title: 'Leaving?',
      rows: [
        { icon: 'log-out-outline', title: 'Log out', onPress: () => logout() },
        { icon: 'trash-outline', title: 'Delete account', onPress: () => deleteAccountFlow(logout), destructive: true },
      ],
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Account" showBack={!isTab} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: bottomClearance }]}>
        <View style={styles.profile}>
          <LinearGradient colors={[...gradients.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.banner}>
            {banner && !bannerFailed ? <Image source={{ uri: banner }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBannerFailed(true)} /> : null}
          </LinearGradient>
          <View style={styles.profileBody}>
            <View style={styles.avatar}>
              {avatar && !avatarFailed ? (
                <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setAvatarFailed(true)} />
              ) : (
                <Text style={styles.initial}>{(user?.name || 'U').charAt(0).toUpperCase()}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.title} numberOfLines={1}>{user?.name || 'My account'}</Text>
              {user?.phone || user?.email ? <Text style={type.caption} numberOfLines={1}>{[user?.phone, user?.email].filter(Boolean).join(' · ')}</Text> : null}
            </View>
            <TouchableOpacity style={styles.edit} onPress={() => navigation.navigate('EditProfile')} accessibilityRole="button" accessibilityLabel="Edit profile">
              <Text style={styles.editText}>Edit</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.shortcuts}>
          {shortcuts.map((s) => (
            <TouchableOpacity key={s.label} style={styles.shortcut} onPress={s.onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={s.label}>
              <Ionicons name={s.icon} size={22} color={colors.primary} />
              <Text style={styles.shortcutText} numberOfLines={1}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {groups.map((g) => (
          <View key={g.title}>
            <Text style={styles.groupTitle} accessibilityRole="header">{g.title}</Text>
            <Card padded={false} style={{ paddingHorizontal: spacing.lg }}>
              {g.rows.map((r, i) => (
                <View key={r.title}>
                  {i > 0 ? <Divider inset={48} /> : null}
                  <ListRow icon={r.icon} title={r.title} onPress={r.onPress} destructive={r.destructive} />
                </View>
              ))}
            </Card>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.screen, paddingTop: spacing.xs, gap: spacing.xl },
  profile: { ...surfaces.card, borderRadius: radius.xl, overflow: 'hidden' },
  banner: { height: 104 },
  profileBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  avatar: { width: 68, height: 68, borderRadius: 34, marginTop: -40, overflow: 'hidden', borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.displayBold, fontSize: 26, lineHeight: 34, color: colors.primary },
  edit: { height: 34, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  editText: { ...type.label, color: colors.primary },
  shortcuts: { flexDirection: 'row', gap: spacing.sm + 2 },
  shortcut: { ...surfaces.flat, flex: 1, alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md + 2, ...elevation.none },
  shortcutText: { ...type.caption, fontFamily: fonts.semiBold, color: colors.text },
  groupTitle: { ...type.title, fontSize: 18, lineHeight: 24, marginBottom: spacing.md },
});
