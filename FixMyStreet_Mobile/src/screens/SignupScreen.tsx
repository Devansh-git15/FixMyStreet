// src/screens/SignupScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, SafeAreaView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Colors } from '../theme/colors';

const CITIES = ['Chandigarh', 'Mumbai', 'Delhi', 'Bangalore', 'Hyderabad', 'Chennai', 'Pune', 'Kolkata'];

export default function SignupScreen({ navigation }: any) {
  const { signIn } = useAuth();
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [role, setRole] = useState<'citizen' | 'broker'>('citizen');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [city, setCity] = useState('Chandigarh');
  const [cityOpen, setCityOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignup = async () => {
    if (!firstName || !lastName || !email || !phone || !password) {
      setError('Please fill in all required fields.'); return;
    }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (!/^\d{10}$/.test(phone)) { setError('Please enter a valid 10-digit mobile number.'); return; }

    setLoading(true); setError('');
    try {
      const { ok, data } = await authApi.signup({
        fullName: `${firstName} ${lastName}`, email, phone, password, city, role,
      });
      if (ok && data.requiresOtp) {
        setStep('otp');
      } else {
        setError(data.error || 'Signup failed. Please try again.');
      }
    } catch (_) {
      setError('Cannot connect to server. Check your IP in api.ts.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpCode || otpCode.length !== 6) { setError('Enter the 6-digit OTP.'); return; }
    setLoading(true); setError('');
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
      <StatusBar style="dark" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">

          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
              <Text style={styles.backBtnText}>← Back</Text>
            </TouchableOpacity>
            <Text style={styles.title}>{step === 'form' ? 'Create Account' : 'Verify Email'}</Text>
            <Text style={styles.subtitle}>
              {step === 'form'
                ? 'Join your community to report civic issues'
                : `We sent a 6-digit code to ${email}`}
            </Text>
          </View>

          {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

          {step === 'form' ? (
            <>
              {/* Role Selector */}
              <Text style={styles.label}>I am a</Text>
              <View style={styles.roleRow}>
                <TouchableOpacity
                  style={[styles.roleCard, role === 'citizen' && styles.roleCardActive]}
                  onPress={() => setRole('citizen')}
                >
                  <Text style={styles.roleEmoji}>👤</Text>
                  <Text style={[styles.roleTitle, role === 'citizen' && styles.roleTitleActive]}>Citizen</Text>
                  <Text style={styles.roleDesc}>Report issues & browse flats</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.roleCard, role === 'broker' && styles.roleCardActive]}
                  onPress={() => setRole('broker')}
                >
                  <Text style={styles.roleEmoji}>💼</Text>
                  <Text style={[styles.roleTitle, role === 'broker' && styles.roleTitleActive]}>Broker</Text>
                  <Text style={styles.roleDesc}>Manage & list properties</Text>
                </TouchableOpacity>
              </View>

              {/* Name */}
              <View style={styles.row}>
                <View style={styles.halfField}>
                  <Text style={styles.label}>First Name</Text>
                  <TextInput style={styles.input} placeholder="First" placeholderTextColor={Colors.slate[400]}
                    value={firstName} onChangeText={setFirstName} />
                </View>
                <View style={styles.halfField}>
                  <Text style={styles.label}>Last Name</Text>
                  <TextInput style={styles.input} placeholder="Last" placeholderTextColor={Colors.slate[400]}
                    value={lastName} onChangeText={setLastName} />
                </View>
              </View>

              <Text style={styles.label}>Email Address</Text>
              <TextInput style={styles.input} placeholder="name@example.com"
                placeholderTextColor={Colors.slate[400]}
                keyboardType="email-address" autoCapitalize="none"
                value={email} onChangeText={setEmail} />

              <Text style={styles.label}>Mobile Number</Text>
              <TextInput style={styles.input} placeholder="9876543210"
                placeholderTextColor={Colors.slate[400]}
                keyboardType="phone-pad" maxLength={10}
                value={phone} onChangeText={setPhone} />

              <View style={styles.row}>
                <View style={styles.halfField}>
                  <Text style={styles.label}>Password</Text>
                  <TextInput style={styles.input} placeholder="Min 6 chars"
                    placeholderTextColor={Colors.slate[400]}
                    secureTextEntry value={password} onChangeText={setPassword} />
                </View>
                <View style={styles.halfField}>
                  <Text style={styles.label}>Confirm</Text>
                  <TextInput style={styles.input} placeholder="Repeat"
                    placeholderTextColor={Colors.slate[400]}
                    secureTextEntry value={confirmPassword} onChangeText={setConfirmPassword} />
                </View>
              </View>

              {/* City Picker */}
              <Text style={styles.label}>City / Municipality</Text>
              <TouchableOpacity style={styles.input} onPress={() => setCityOpen(!cityOpen)}>
                <Text style={styles.cityText}>{city} {cityOpen ? '▲' : '▼'}</Text>
              </TouchableOpacity>
              {cityOpen && (
                <View style={styles.cityDropdown}>
                  {CITIES.map(c => (
                    <TouchableOpacity key={c} style={styles.cityOption}
                      onPress={() => { setCity(c); setCityOpen(false); }}>
                      <Text style={[styles.cityOptionText, city === c && styles.cityOptionActive]}>{c}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <TouchableOpacity style={styles.primaryBtn} onPress={handleSignup} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Continue →</Text>}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => navigation.navigate('Login')} style={styles.linkRow}>
                <Text style={styles.linkText}>Already a member? <Text style={styles.link}>Sign In</Text></Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.label}>Authentication Code</Text>
              <TextInput
                style={[styles.input, styles.otpInput]}
                placeholder="000000" placeholderTextColor={Colors.slate[300]}
                keyboardType="number-pad" maxLength={6}
                value={otpCode} onChangeText={setOtpCode}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleVerifyOtp} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>✓ Verify Account</Text>}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => authApi.resendOtp(email)} style={styles.linkRow}>
                <Text style={styles.link}>Resend Code</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.slate[50] },
  flex: { flex: 1 },
  container: { padding: 24, paddingBottom: 48 },
  header: { marginBottom: 24, paddingTop: 12 },
  backBtn: { marginBottom: 20 },
  backBtnText: { color: Colors.brand[600], fontWeight: '700', fontSize: 15 },
  title: { fontSize: 28, fontWeight: '800', color: Colors.slate[900] },
  subtitle: { fontSize: 14, color: Colors.slate[500], marginTop: 4 },
  label: { fontSize: 10, fontWeight: '700', color: Colors.slate[400], letterSpacing: 2, textTransform: 'uppercase', marginBottom: 8, marginTop: 16 },
  input: {
    backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200],
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 13,
    fontSize: 15, color: Colors.slate[900], fontWeight: '500',
  },
  otpInput: { textAlign: 'center', letterSpacing: 12, fontSize: 24, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12 },
  halfField: { flex: 1 },
  roleRow: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  roleCard: {
    flex: 1, borderWidth: 2, borderColor: Colors.slate[200], borderRadius: 16,
    padding: 16, alignItems: 'center', backgroundColor: Colors.white,
  },
  roleCardActive: { borderColor: Colors.brand[600], backgroundColor: Colors.brand[50] },
  roleEmoji: { fontSize: 26, marginBottom: 6 },
  roleTitle: { fontWeight: '700', fontSize: 13, color: Colors.slate[900] },
  roleTitleActive: { color: Colors.brand[700] },
  roleDesc: { fontSize: 10, color: Colors.slate[400], textAlign: 'center', marginTop: 3 },
  cityText: { fontSize: 15, color: Colors.slate[900], fontWeight: '500' },
  cityDropdown: {
    backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200],
    borderRadius: 14, overflow: 'hidden', marginTop: 4,
  },
  cityOption: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.slate[100] },
  cityOptionText: { fontSize: 15, color: Colors.slate[700] },
  cityOptionActive: { color: Colors.brand[600], fontWeight: '700' },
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
