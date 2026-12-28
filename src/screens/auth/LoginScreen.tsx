import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/RootNavigator';
import { useAuth } from '../../context/AuthContext';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button, Input, SegmentedControl } from '../../components/common';
import { colors, fonts, radius, spacing, type } from '../../theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Login'>;

const OTP_LENGTH = 6;

/** Pasted numbers often carry +91 or a leading 0: keep the 10-digit mobile number */
const normalizePhoneInput = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.length > 10 && (digits.startsWith('91') || digits.startsWith('0'))) return digits.slice(-10);
  return digits.slice(0, 10);
};

export default function LoginScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { sendLoginOtp, verifyLoginOtp } = useAuth();
  const [loginMethod, setLoginMethod] = useState<'email' | 'phone'>('email');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginMode, setLoginMode] = useState<'password' | 'otp'>('password');
  const [otpStep, setOtpStep] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [otpInfo, setOtpInfo] = useState<{ maskedEmail?: string; maskedPhone?: string }>({});
  const [loading, setLoading] = useState(false);
  const otpRefs = useRef<(TextInput | null)[]>([]);

  const otp = otpDigits.join('');
  const isPhone = loginMethod === 'phone';

  const handleRequestOtp = async () => {
    if (!identifier.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Required',
        text2: isPhone ? 'Please enter your 10-digit phone number' : 'Please enter your email address',
      });
      return;
    }
    if (isPhone && identifier.length !== 10) {
      Toast.show({
        type: 'error',
        text1: 'Invalid phone number',
        text2: 'Please enter a valid 10-digit mobile number',
      });
      return;
    }
    if (loginMode === 'password' && !password) {
      Toast.show({
        type: 'error',
        text1: 'Required',
        text2: 'Please enter your password',
      });
      return;
    }

    setLoading(true);
    try {
      const res = await sendLoginOtp(
        identifier.trim(),
        loginMode === 'password' ? password : undefined
      );
      setOtpInfo({
        maskedEmail: res?.maskedEmail,
        maskedPhone: res?.maskedPhone,
      });
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setOtpStep(true);
      Toast.show({
        type: 'success',
        text1: 'OTP Sent!',
        text2: res?.message || '6-digit OTP sent to your registered email',
      });
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'Login Failed',
        text2: error.message || 'Invalid credentials',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (codeToVerify = otp) => {
    if (!codeToVerify || codeToVerify.trim().length < OTP_LENGTH) {
      Toast.show({
        type: 'error',
        text1: 'Required',
        text2: 'Please enter the 6-digit OTP',
      });
      return;
    }

    setLoading(true);
    try {
      await verifyLoginOtp(identifier.trim(), codeToVerify.trim());
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      Toast.show({
        type: 'success',
        text1: 'Welcome Back!',
        text2: 'Logged in successfully',
      });
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'OTP Verification Failed',
        text2: error.message || 'Invalid or expired OTP',
      });
      // Same recovery as OtpScreen: clear the wrong code and start over from the first box
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      otpRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setLoading(true);
    try {
      const res = await sendLoginOtp(
        identifier.trim(),
        loginMode === 'password' ? password : undefined
      );
      Toast.show({
        type: 'success',
        text1: 'OTP Resent!',
        text2: res?.message || 'New 6-digit OTP sent to your registered email',
      });
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'Error',
        text2: error.message || 'Failed to resend OTP',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDigitChange = (val: string, idx: number) => {
    const clean = val.replace(/\D/g, '');
    if (clean.length > 1) {
      const next = clean.slice(0, OTP_LENGTH).split('');
      const filled = [...next, ...Array(OTP_LENGTH - next.length).fill('')];
      setOtpDigits(filled);
      otpRefs.current[Math.min(next.length, OTP_LENGTH - 1)]?.focus();
      if (next.length === OTP_LENGTH) handleVerifyOtp(next.join(''));
      return;
    }
    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    if (clean && idx < OTP_LENGTH - 1) otpRefs.current[idx + 1]?.focus();
    if (idx === OTP_LENGTH - 1 && clean && next.join('').length === OTP_LENGTH) {
      handleVerifyOtp(next.join(''));
    }
  };

  const handleDigitKeyPress = (e: any, idx: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    }
  };

  const otpDestination = [otpInfo.maskedEmail, otpInfo.maskedPhone].filter(Boolean).join(' & ') || 'your registered email';

  return (
    <AuthLayout
      title={otpStep ? 'Verify OTP' : 'Welcome back'}
      badge={otpStep ? '2-Step Verification' : 'OTP & Password Login'}
      subtitle={
        otpStep
          ? `Enter the 6-digit OTP sent to ${otpDestination}`
          : 'Sign in with your email or phone number'
      }
      onBack={() => (otpStep ? setOtpStep(false) : navigation.navigate('Landing' as any))}
      footer={
        <Text style={styles.footerText}>
          Don't have an account?{' '}
          <Text
            style={styles.link}
            onPress={() => navigation.navigate('Register', { phone: '' })}
            accessibilityRole="link"
          >
            Sign Up
          </Text>
        </Text>
      }
    >
      {!otpStep ? (
        <>
          <SegmentedControl
            options={[
              { key: 'password', label: 'Password + OTP' },
              { key: 'otp', label: 'Direct OTP' },
            ]}
            value={loginMode}
            onChange={(mode) => setLoginMode(mode)}
            style={{ marginBottom: spacing.xl }}
          />

          <SegmentedControl
            options={[
              { key: 'email', label: 'Email', icon: 'mail-outline' },
              { key: 'phone', label: 'Phone number', icon: 'call-outline' },
            ]}
            value={loginMethod}
            onChange={(method) => {
              if (method === loginMethod) return;
              setLoginMethod(method);
              setIdentifier('');
            }}
            style={{ marginBottom: spacing.xl }}
          />

          <Input
            key={loginMethod}
            label={isPhone ? 'Phone number (+91)' : 'Email address'}
            icon={isPhone ? 'call-outline' : 'mail-outline'}
            placeholder={isPhone ? '10-digit mobile number' : 'name@example.com'}
            value={identifier}
            onChangeText={(v) => setIdentifier(isPhone ? normalizePhoneInput(v) : v)}
            autoCapitalize="none"
            autoComplete={isPhone ? 'tel' : 'email'}
            keyboardType={isPhone ? 'phone-pad' : 'email-address'}
            returnKeyType={loginMode === 'password' ? 'next' : 'go'}
            onSubmitEditing={loginMode === 'otp' ? handleRequestOtp : undefined}
          />

          {loginMode === 'password' ? (
            <Input
              label="Password"
              icon="lock-closed-outline"
              placeholder="Enter your password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              returnKeyType="go"
              onSubmitEditing={handleRequestOtp}
              style={{ marginBottom: spacing.sm }}
            />
          ) : null}

          <View style={styles.forgotRow}>
            <TouchableOpacity
              onPress={() =>
                Toast.show({
                  type: 'info',
                  text1: 'Tip',
                  text2: 'Switch to "Direct OTP" above to sign in without a password!',
                })
              }
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.link}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          <Button
            title="Continue & Send OTP"
            iconRight="arrow-forward"
            onPress={handleRequestOtp}
            loading={loading}
            fullWidth
          />
        </>
      ) : (
        <>
          <Text style={styles.otpLabel}>6-digit OTP</Text>
          <View style={styles.otpRow}>
            {otpDigits.map((digit, index) => (
              <TextInput
                key={index}
                ref={(ref) => { otpRefs.current[index] = ref; }}
                style={[styles.otpBox, !!digit && styles.otpBoxFilled]}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete={index === 0 ? 'sms-otp' : 'off'}
                maxLength={index === 0 ? OTP_LENGTH : 1}
                value={digit}
                onChangeText={(v) => handleDigitChange(v, index)}
                onKeyPress={(e) => handleDigitKeyPress(e, index)}
                autoFocus={index === 0}
                selectTextOnFocus
                accessibilityLabel={`OTP digit ${index + 1}`}
              />
            ))}
          </View>

          <Button
            title="Verify OTP & Sign In"
            icon="checkmark-circle-outline"
            onPress={() => handleVerifyOtp(otp)}
            disabled={otp.length < OTP_LENGTH}
            loading={loading}
            fullWidth
          />

          <View style={styles.otpActionRow}>
            <TouchableOpacity
              onPress={() => {
                setOtpStep(false);
                setOtpDigits(Array(OTP_LENGTH).fill(''));
              }}
            >
              <Text style={styles.changeAccountText}>Change Email / Phone</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={handleResendOtp} disabled={loading}>
              <Text style={styles.link}>Resend OTP</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  forgotRow: { alignItems: 'flex-end', marginBottom: spacing.xl },
  otpLabel: { ...type.label, marginBottom: spacing.md },
  otpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.xxl },
  otpBox: {
    minWidth: 0,
    flex: 1,
    maxWidth: 52,
    height: 58,
    borderRadius: radius.md + 2,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.inputFill,
    textAlign: 'center',
    fontSize: 22,
    fontFamily: fonts.heavy,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  otpBoxFilled: { borderColor: colors.primary, backgroundColor: colors.surfaceRaised },
  otpActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.lg,
    paddingHorizontal: 2,
  },
  changeAccountText: { ...type.small, color: colors.textSecondary, fontFamily: fonts.medium },
  footerText: { ...type.small, color: colors.textSecondary },
  link: { ...type.label, color: colors.primary },
});
