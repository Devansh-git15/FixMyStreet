// src/screens/ProfileScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, SafeAreaView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { userApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Colors } from '../theme/colors';

const CITIES = ['Chandigarh','Mumbai','Delhi','Bangalore','Hyderabad','Chennai','Pune','Kolkata'];

export default function ProfileScreen({ navigation }: any) {
  const { user, signOut, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [city, setCity] = useState(user?.city || 'Chandigarh');
  const [cityOpen, setCityOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const initials = (user?.fullName || '?').split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase();
  const joinedDate = user?.createdAt ? new Date(user.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '–';

  const handleSave = async () => {
    if (!fullName) { Alert.alert('Error', 'Full name is required.'); return; }
    setSaving(true);
    try {
      const { ok, data } = await userApi.updateProfile({ fullName, phone, city });
      if (ok) {
        await refreshUser();
        Alert.alert('✅ Updated', 'Your profile has been saved.');
      } else {
        Alert.alert('Error', data.error || 'Update failed.');
      }
    } catch { Alert.alert('Error', 'Network error.'); }
    finally { setSaving(false); }
  };

  const handleDelete = () => {
    Alert.alert(
      '⚠️ Delete Account',
      'This will permanently delete your account and all reports. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            const { ok } = await userApi.deleteAccount();
            if (ok) { await signOut(); }
            else { Alert.alert('Error', 'Could not delete account.'); }
          },
        },
      ]
    );
  };

  const roleIcon = user?.role === 'admin' ? '🛡️' : user?.role === 'broker' ? '💼' : '👤';

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.container}>

        {/* Avatar Card */}
        <View style={s.avatarCard}>
          <View style={s.avatar}><Text style={s.avatarTxt}>{initials}</Text></View>
          <Text style={s.name}>{user?.fullName}</Text>
          <View style={s.rolePill}>
            <Text style={s.roleText}>{roleIcon} {user?.role}</Text>
          </View>
          <View style={s.infoRow}>
            <Text style={s.infoIcon}>✉️</Text>
            <Text style={s.infoText}>{user?.email}</Text>
          </View>
          <View style={s.infoRow}>
            <Text style={s.infoIcon}>📅</Text>
            <Text style={s.infoText}>Joined {joinedDate}</Text>
          </View>
        </View>

        {/* Edit Form */}
        <View style={s.card}>
          <Text style={s.cardTitle}>✏️  Edit Profile</Text>

          <Text style={s.lbl}>Full Name</Text>
          <TextInput style={s.inp} value={fullName} onChangeText={setFullName}
            placeholder="Your full name" placeholderTextColor={Colors.slate[400]} />

          <Text style={s.lbl}>Phone Number</Text>
          <TextInput style={s.inp} value={phone} onChangeText={setPhone}
            placeholder="10-digit mobile number" placeholderTextColor={Colors.slate[400]}
            keyboardType="phone-pad" maxLength={10} />

          <Text style={s.lbl}>City</Text>
          <TouchableOpacity style={s.inp} onPress={() => setCityOpen(!cityOpen)}>
            <Text style={s.cityTxt}>{city} {cityOpen ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {cityOpen && (
            <View style={s.dropdown}>
              {CITIES.map(c => (
                <TouchableOpacity key={c} style={s.opt} onPress={() => { setCity(c); setCityOpen(false); }}>
                  <Text style={[s.optTxt, city === c && s.optActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveTxt}>💾  Save Changes</Text>}
          </TouchableOpacity>
        </View>

        {/* Quick Links */}
        <View style={s.card}>
          <TouchableOpacity style={s.link} onPress={() => navigation.navigate('Dashboard')}>
            <Text style={s.linkIcon}>📊</Text>
            <Text style={s.linkTxt}>My Dashboard</Text>
            <Text style={s.arrow}>›</Text>
          </TouchableOpacity>
          <View style={s.divider} />
          <TouchableOpacity style={s.link} onPress={() => navigation.navigate('FileReport')}>
            <Text style={s.linkIcon}>➕</Text>
            <Text style={s.linkTxt}>File New Report</Text>
            <Text style={s.arrow}>›</Text>
          </TouchableOpacity>
          <View style={s.divider} />
          <TouchableOpacity style={s.link} onPress={() => Alert.alert('Sign Out', 'Sure?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign Out', style: 'destructive', onPress: signOut },
          ])}>
            <Text style={s.linkIcon}>🚪</Text>
            <Text style={[s.linkTxt, { color: Colors.red[600] }]}>Sign Out</Text>
            <Text style={s.arrow}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Danger Zone */}
        <View style={[s.card, s.danger]}>
          <Text style={s.dangerTitle}>⚠️  Danger Zone</Text>
          <Text style={s.dangerDesc}>Once deleted, your account and all civic reports cannot be recovered.</Text>
          <TouchableOpacity style={s.deleteBtn} onPress={handleDelete}>
            <Text style={s.deleteTxt}>Delete My Account</Text>
          </TouchableOpacity>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex:1, backgroundColor:Colors.slate[50] },
  container: { padding:20, paddingBottom:48 },
  avatarCard: { backgroundColor:Colors.white, borderRadius:24, padding:24, alignItems:'center', marginBottom:16, shadowColor:'#000', shadowOffset:{width:0,height:2}, shadowOpacity:0.06, shadowRadius:8, elevation:3 },
  avatar: { width:80, height:80, borderRadius:40, backgroundColor:Colors.brand[600], alignItems:'center', justifyContent:'center', marginBottom:12 },
  avatarTxt: { fontSize:28, fontWeight:'900', color:'#fff' },
  name: { fontSize:22, fontWeight:'800', color:Colors.slate[900] },
  rolePill: { marginTop:8, paddingHorizontal:14, paddingVertical:5, borderRadius:20, backgroundColor:Colors.brand[50], borderWidth:1, borderColor:Colors.brand[100] },
  roleText: { fontSize:12, fontWeight:'700', color:Colors.brand[700] },
  infoRow: { flexDirection:'row', alignItems:'center', gap:8, marginTop:10 },
  infoIcon: { fontSize:14 },
  infoText: { fontSize:13, color:Colors.slate[500], fontWeight:'500' },
  card: { backgroundColor:Colors.white, borderRadius:20, padding:20, marginBottom:16, shadowColor:'#000', shadowOffset:{width:0,height:2}, shadowOpacity:0.05, shadowRadius:8, elevation:2 },
  cardTitle: { fontSize:16, fontWeight:'800', color:Colors.slate[800], marginBottom:16 },
  lbl: { fontSize:10, fontWeight:'700', color:Colors.slate[400], letterSpacing:2, textTransform:'uppercase', marginBottom:8, marginTop:16 },
  inp: { backgroundColor:Colors.slate[50], borderWidth:1.5, borderColor:Colors.slate[200], borderRadius:14, paddingHorizontal:16, paddingVertical:13, fontSize:15, color:Colors.slate[900], fontWeight:'500' },
  cityTxt: { fontSize:15, color:Colors.slate[900], fontWeight:'500' },
  dropdown: { backgroundColor:Colors.white, borderWidth:1.5, borderColor:Colors.slate[200], borderRadius:14, overflow:'hidden', marginTop:4 },
  opt: { paddingHorizontal:16, paddingVertical:12, borderBottomWidth:1, borderBottomColor:Colors.slate[100] },
  optTxt: { fontSize:15, color:Colors.slate[700] },
  optActive: { color:Colors.brand[600], fontWeight:'700' },
  saveBtn: { backgroundColor:Colors.brand[600], borderRadius:14, paddingVertical:15, alignItems:'center', marginTop:24, shadowColor:Colors.brand[600], shadowOffset:{width:0,height:6}, shadowOpacity:0.3, shadowRadius:10, elevation:6 },
  saveTxt: { color:'#fff', fontSize:15, fontWeight:'800' },
  link: { flexDirection:'row', alignItems:'center', paddingVertical:14 },
  linkIcon: { fontSize:18, marginRight:12 },
  linkTxt: { flex:1, fontSize:15, fontWeight:'600', color:Colors.slate[700] },
  arrow: { fontSize:20, color:Colors.slate[400] },
  divider: { height:1, backgroundColor:Colors.slate[100] },
  danger: { borderColor:Colors.red[100], borderWidth:1 },
  dangerTitle: { fontSize:16, fontWeight:'800', color:Colors.red[600], marginBottom:8 },
  dangerDesc: { fontSize:13, color:Colors.slate[500], marginBottom:16, lineHeight:20 },
  deleteBtn: { borderWidth:1.5, borderColor:Colors.red[100], borderRadius:14, paddingVertical:13, alignItems:'center', backgroundColor:Colors.red[50] },
  deleteTxt: { color:Colors.red[600], fontSize:14, fontWeight:'700' },
});
