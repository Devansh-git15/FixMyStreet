// src/screens/LoginScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, Alert,
  ActivityIndicator, SafeAreaView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Colors } from '../theme/colors';

export default function LoginScreen({ navigation }: any) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showOtp, setShowOtp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    if (!email || !password) { setError('Please enter email and password.'); return; }
    setLoading(true);
    setError('');
    try {
      const { ok, status, data } = await authApi.login(email, password);
      if (ok) {
        await signIn(data.user || data);
      } else if (status === 403 && data.error?.includes('verify')) {
        await authApi.resendOtp(email);
        setShowOtp(true);
      } else {
        setError(data.error || 'Login failed. Please try again.');
      }
    } catch (_) {
      setError('Cannot connect to server. Check your network or server IP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpCode || otpCode.length !== 6) { setError('Enter the 6-digit OTP.'); return; }
    setLoading(true);
    setError('');
    try {
      const { ok, data } = await authApi.verifyOtp(email, otpCode);
      if (ok) {
        await signIn(data.user || data);
      } else {
        setError(data.error || 'Invalid OTP. Please try again.');
      }
    } catch (_) {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <LinearGradient colors={[Colors.brand[700], Colors.brand[900]]} style={styles.header}>
        <View style={styles.logoBox}>
          <Text style={styles.logoIcon}>🏙️</Text>
        </View>
        <Text style={styles.appName}>FixMyStreet</Text>
        <Text style={styles.tagline}>Civic Connect</Text>
      </LinearGradient>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">

          {!showOtp ? (
            <>
              <Text style={styles.title}>Welcome Back</Text>
              <Text style={styles.subtitle}>Sign in to manage your reports</Text>

              {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

              <Text style={styles.label}>Email Address</Text>
              <TextInput
                style={styles.input}
                placeholder="name@example.com"
                placeholderTextColor={Colors.slate[400]}
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />

              <Text style={styles.label}>Password</Text>
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor={Colors.slate[400]}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Sign In</Text>}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => navigation.navigate('Signup')} style={styles.linkRow}>
                <Text style={styles.linkText}>Don't have an account? <Text style={styles.link}>Sign Up</Text></Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.title}>Verify Email</Text>
              <Text style={styles.subtitle}>We sent a 6-digit code to {email}</Text>

              {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

              <Text style={styles.label}>Authentication Code</Text>
              <TextInput
                style={[styles.input, styles.otpInput]}
                placeholder="000000"
                placeholderTextColor={Colors.slate[400]}
                keyboardType="number-pad"
                maxLength={6}
                value={otpCode}
                onChangeText={setOtpCode}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleVerifyOtp} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Verify Account</Text>}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setShowOtp(false)} style={styles.linkRow}>
                <Text style={styles.link}>← Back to Login</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.brand[900] },
  flex: { flex: 1, backgroundColor: Colors.slate[50] },
  header: {
    paddingVertical: 48,
    alignItems: 'center',
    paddingTop: 60,
    paddingBottom: 40,
  },
  logoBox: {
    width: 64, height: 64, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  logoIcon: { fontSize: 30 },
  appName: { fontSize: 28, fontWeight: '800', color: '#fff', letterSpacing: -0.5 },
  tagline: { fontSize: 11, fontWeight: '700', color: Colors.brand[200], letterSpacing: 3, marginTop: 4, textTransform: 'uppercase' },
  form: { padding: 28, paddingTop: 32 },
  title: { fontSize: 26, fontWeight: '800', color: Colors.slate[900], marginBottom: 6 },
  subtitle: { fontSize: 14, color: Colors.slate[500], marginBottom: 28 },
  label: { fontSize: 10, fontWeight: '700', color: Colors.slate[400], letterSpacing: 2, textTransform: 'uppercase', marginBottom: 8, marginTop: 16 },
  input: {
    backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200],
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14,
    fontSize: 15, color: Colors.slate[900], fontWeight: '500',
  },
  otpInput: { textAlign: 'center', letterSpacing: 12, fontSize: 22, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: Colors.brand[600], borderRadius: 14, paddingVertical: 16,
    alignItems: 'center', marginTop: 28,
    shadowColor: Colors.brand[600], shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35, shadowRadius: 12, elevation: 8,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  linkRow: { alignItems: 'center', marginTop: 20 },
  linkText: { fontSize: 14, color: Colors.slate[500] },
  link: { color: Colors.brand[600], fontWeight: '700' },
  errorBox: {
    backgroundColor: Colors.red[50], borderWidth: 1, borderColor: Colors.red[100],
    borderRadius: 12, padding: 14, marginBottom: 8,
  },
  errorText: { color: Colors.red[600], fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
