import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Platform } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../context/AuthContext';
import { BottomSheet, Button, Input, ListRow, ScreenHeader } from '../components/common';
import api, { getImageUrl } from '../services/api';
import { colors, fonts, gradients, radius, spacing, surfaces, type } from '../theme';

interface UserProfile {
  name: string;
  email: string;
  phone: string;
  address: string;
  bio: string;
  profileImage: string;
  banner: string;
}

export function EditProfileScreen() {
  const { user, updateProfile, refreshProfile, uploadAvatar, uploadBanner } = useAuth();
  // Which form is saving, so only its own button spins
  const [saving, setSaving] = useState<'profile' | 'password' | null>(null);
  const [uploadingType, setUploadingType] = useState<'profileImage' | 'banner' | null>(null);
  const [pickerModalType, setPickerModalType] = useState<'profileImage' | 'banner' | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [bannerLoadError, setBannerLoadError] = useState(false);

  const [profile, setProfile] = useState<UserProfile>({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: user?.address || '',
    bio: user?.bio || '',
    profileImage: user?.profileImage || user?.avatar || '',
    banner: user?.banner || '',
  });

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // Update profile when user data changes
  useEffect(() => {
    if (user) {
      setProfile({
        name: user.name || '',
        email: user.email || '',
        phone: user.phone || '',
        address: user.address || '',
        bio: user.bio || '',
        profileImage: user.profileImage || user.avatar || '',
        banner: user.banner || '',
      });
    }
  }, [user]);

  const showMessage = (kind: 'success' | 'error', title: string, message: string) => {
    Toast.show({ type: kind, text1: title, text2: message, position: 'top' });
  };

  const handleSaveProfile = async () => {
    setSaving('profile');
    try {
      await updateProfile({
        name: profile.name,
        phone: profile.phone,
        address: profile.address,
        bio: profile.bio,
      });
      await refreshProfile();
      showMessage('success', 'Success', 'Profile updated successfully');
    } catch (error: any) {
      showMessage('error', 'Error', error.message || 'Failed to update profile');
    } finally {
      setSaving(null);
    }
  };

  const handleChangePassword = async () => {
    if (!passwordData.currentPassword) {
      showMessage('error', 'Error', 'Please enter your current password');
      return;
    }
    if (passwordData.newPassword.length < 6) {
      showMessage('error', 'Error', 'New password must be at least 6 characters');
      return;
    }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      showMessage('error', 'Error', 'Passwords do not match');
      return;
    }
    
    setSaving('password');
    try {
      await api.auth.changePassword(passwordData.currentPassword, passwordData.newPassword);
      showMessage('success', 'Success', 'Password changed successfully');
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error: any) {
      showMessage('error', 'Error', error.message || 'Failed to change password');
    } finally {
      setSaving(null);
    }
  };

  const launchGalleryPicker = async (type: 'profileImage' | 'banner') => {
    setPickerModalType(null);
    try {
      if (Platform.OS !== 'web') {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          showMessage('error', 'Permission Denied', 'Camera roll permission is required to choose a photo.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: type === 'profileImage' ? [1, 1] : [16, 9],
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        await handleImageUpload(type, result.assets[0]);
      }
    } catch (err: any) {
      console.error('Gallery picker error:', err);
      showMessage('error', 'Error', err.message || 'Could not open image picker');
    }
  };

  const launchCameraPicker = async (type: 'profileImage' | 'banner') => {
    setPickerModalType(null);
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        showMessage('error', 'Permission Denied', 'Camera permission is required to take a photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: type === 'profileImage' ? [1, 1] : [16, 9],
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        await handleImageUpload(type, result.assets[0]);
      }
    } catch (err: any) {
      console.error('Camera picker error:', err);
      showMessage('error', 'Error', err.message || 'Could not open camera');
    }
  };

  const pickImage = async (type: 'profileImage' | 'banner') => {
    // On Web, directly open the file chooser dialog (Alert.alert multi-button doesn't work on Web)
    if (Platform.OS === 'web') {
      await launchGalleryPicker(type);
      return;
    }
    // On Mobile (Android/iOS), show custom modal for Camera or Gallery
    setPickerModalType(type);
  };

  const handleImageUpload = async (type: 'profileImage' | 'banner', asset: any) => {
    setUploadingType(type);
    if (type === 'profileImage') {
      setAvatarLoadError(false);
    } else {
      setBannerLoadError(false);
    }

    // Set local preview immediately
    setProfile(prev => ({
      ...prev,
      [type]: asset.uri,
    }));

    try {
      const formData = new FormData();
      const fieldName = type === 'profileImage' ? 'avatar' : 'banner';
      const defaultFileName = type === 'profileImage' ? 'avatar.jpg' : 'banner.jpg';

      if (Platform.OS === 'web') {
        if (asset.file) {
          const validName =
            asset.file.name && /\.(jpg|jpeg|png|gif|webp)$/i.test(asset.file.name)
              ? asset.file.name
              : defaultFileName;
          formData.append(fieldName, asset.file, validName);
        } else {
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          const mime = blob.type || asset.mimeType || 'image/jpeg';
          const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
          formData.append(fieldName, blob, `${fieldName}.${ext}`);
        }
      } else {
        const rawName = asset.fileName || asset.uri.split('/').pop() || defaultFileName;
        const fileName = /\.(jpg|jpeg|png|gif|webp)$/i.test(rawName) ? rawName : defaultFileName;
        const ext = fileName.split('.').pop()?.toLowerCase() || 'jpg';
        const fileType =
          asset.mimeType ||
          `image/${ext === 'png' ? 'png' : ext === 'webp' ? 'webp' : 'jpeg'}`;

        formData.append(fieldName, {
          uri: asset.uri,
          name: fileName,
          type: fileType,
        } as any);
      }

      if (type === 'profileImage') {
        await uploadAvatar(formData);
      } else {
        await uploadBanner(formData);
      }

      showMessage(
        'success',
        'Success',
        `${type === 'profileImage' ? 'Profile photo' : 'Banner image'} updated successfully`
      );
    } catch (error: any) {
      console.error('Image upload error:', error);
      showMessage('error', 'Upload Failed', error.message || 'Failed to upload image');
      // Revert to original user data on error
      setProfile(prev => ({
        ...prev,
        [type]: (type === 'profileImage' ? user?.profileImage || user?.avatar : user?.banner) || '',
      }));
    } finally {
      setUploadingType(null);
    }
  };

  const resolvedAvatarUri = getImageUrl(profile.profileImage || user?.avatar || user?.profileImage);
  const resolvedBannerUri = getImageUrl(profile.banner || user?.banner);

  const setField = (key: keyof UserProfile) => (text: string) => setProfile((prev) => ({ ...prev, [key]: text }));
  const setPassword = (key: keyof typeof passwordData) => (text: string) => setPasswordData((prev) => ({ ...prev, [key]: text }));
  const mismatch = !!passwordData.confirmPassword && passwordData.newPassword !== passwordData.confirmPassword;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Profile and password" />
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.card}>
          <TouchableOpacity
            onPress={() => pickImage('banner')}
            disabled={uploadingType === 'banner'}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Change banner photo"
          >
            <LinearGradient colors={[...gradients.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.banner}>
              {resolvedBannerUri && !bannerLoadError ? (
                <Image source={{ uri: resolvedBannerUri }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBannerLoadError(true)} />
              ) : null}
              <View style={styles.bannerTag}>
                {uploadingType === 'banner' ? <ActivityIndicator size="small" color={colors.white} /> : <Ionicons name="camera" size={14} color={colors.white} />}
                <Text style={styles.bannerTagText}>{uploadingType === 'banner' ? 'Uploading…' : 'Change banner'}</Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => pickImage('profileImage')}
            style={styles.avatarButton}
            disabled={uploadingType === 'profileImage'}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Change profile photo"
          >
            <View style={styles.avatar}>
              {resolvedAvatarUri && !avatarLoadError ? (
                <Image source={{ uri: resolvedAvatarUri }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setAvatarLoadError(true)} />
              ) : (
                <Text style={styles.initial}>{(profile.name || 'U').charAt(0).toUpperCase()}</Text>
              )}
              {uploadingType === 'profileImage' ? (
                <View style={styles.avatarBusy}><ActivityIndicator size="small" color={colors.white} /></View>
              ) : null}
            </View>
            <View style={styles.camera}>
              <Ionicons name="camera" size={14} color={colors.white} />
            </View>
          </TouchableOpacity>

          <View style={styles.form}>
            <Input label="Full name" icon="person-outline" placeholder="Your name" value={profile.name} onChangeText={setField('name')} autoComplete="name" />
            <Input label="Email" icon="mail-outline" value={profile.email} editable={false} helper="Your email can't be changed in the app." />
            <Input label="Phone number" icon="call-outline" placeholder="10-digit mobile number" value={profile.phone} onChangeText={setField('phone')} keyboardType="phone-pad" autoComplete="tel" />
            <Input label="Location" icon="location-outline" placeholder="Your area or city" value={profile.address} onChangeText={setField('address')} />
            <Input label="Bio" placeholder="Tell us about yourself" value={profile.bio} onChangeText={setField('bio')} multiline />
            <Button title="Save changes" onPress={handleSaveProfile} loading={saving === 'profile'} disabled={saving === 'password'} fullWidth />
          </View>
        </View>

        <View style={[styles.card, styles.form]}>
          <Text style={styles.cardTitle} accessibilityRole="header">Change password</Text>
          <Input label="Current password" icon="lock-closed-outline" value={passwordData.currentPassword} onChangeText={setPassword('currentPassword')} secureTextEntry autoComplete="current-password" />
          <Input label="New password" icon="key-outline" value={passwordData.newPassword} onChangeText={setPassword('newPassword')} secureTextEntry autoComplete="new-password" helper="At least 6 characters" />
          <Input label="Confirm new password" icon="key-outline" value={passwordData.confirmPassword} onChangeText={setPassword('confirmPassword')} secureTextEntry autoComplete="new-password" error={mismatch ? 'Passwords do not match' : undefined} />
          <Button title="Update password" variant="secondary" onPress={handleChangePassword} loading={saving === 'password'} disabled={saving === 'profile'} fullWidth />
        </View>
      </ScrollView>

      <BottomSheet
        visible={pickerModalType !== null}
        onClose={() => setPickerModalType(null)}
        title={pickerModalType === 'banner' ? 'Banner photo' : 'Profile photo'}
        scrollable={false}
      >
        <ListRow icon="camera-outline" title="Take a photo" onPress={() => pickerModalType && launchCameraPicker(pickerModalType)} />
        <ListRow icon="images-outline" title="Choose from gallery" onPress={() => pickerModalType && launchGalleryPicker(pickerModalType)} />
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.screen, paddingBottom: spacing.xxxl, gap: spacing.lg },
  card: { ...surfaces.card, borderRadius: radius.xl, overflow: 'hidden' },
  cardTitle: { ...type.title, fontSize: 18, lineHeight: 24, marginBottom: spacing.lg },
  banner: { height: 128 },
  bannerTag: { position: 'absolute', right: spacing.md, bottom: spacing.md, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(48,37,29,0.7)', borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  bannerTagText: { ...type.caption, fontFamily: fonts.semiBold, color: colors.white },
  avatarButton: { alignSelf: 'flex-start', marginTop: -44, marginLeft: spacing.lg },
  avatar: { width: 88, height: 88, borderRadius: 44, overflow: 'hidden', borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarBusy: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.displayBold, fontSize: 34, lineHeight: 42, color: colors.primary },
  camera: { position: 'absolute', right: 0, bottom: 2, width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  form: { padding: spacing.lg },
});
