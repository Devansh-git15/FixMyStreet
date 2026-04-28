// src/screens/ReportScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, Image, SafeAreaView,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { reportsApi } from '../services/api';
import { Colors } from '../theme/colors';

const ISSUE_TYPES = [
  'Pothole','Street Light','Garbage/Waste','Water Leakage',
  'Broken Footpath','Stray Animals','Illegal Parking','Noise Pollution',
  'Air Pollution','Vandalism','Flooding','Tree Fallen','Other',
];
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];

// Maps Expo Location error codes to user-friendly messages
const GPS_ERROR_MSGS: Record<string, string> = {
  'E_LOCATION_UNAVAILABLE': 'GPS signal unavailable. Move to an open area and try again.',
  'E_LOCATION_TIMEOUT':     'GPS timed out — the signal took too long. Please retry.',
  'E_NO_PERMISSIONS':       'Location permission denied. Enable it in your device Settings.',
};

export default function ReportScreen({ navigation }: any) {
  const [issueType, setIssueType]   = useState('Pothole');
  const [description, setDescription] = useState('');
  const [location, setLocation]     = useState('');
  const [priority, setPriority]     = useState('Medium');
  const [latitude, setLatitude]     = useState('');
  const [longitude, setLongitude]   = useState('');
  const [accuracy, setAccuracy]     = useState<number | null>(null);
  const [image, setImage]           = useState<{ uri: string; base64: string } | null>(null);
  const [loading, setLoading]       = useState(false);
  const [locating, setLocating]     = useState(false);

  // ─── Photo / Camera ───────────────────────────────────────────────────────
  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed', 'Allow camera access to attach evidence.'); return; }
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.6, base64: true });
    if (!result.canceled && result.assets[0]) setImage({ uri: result.assets[0].uri, base64: result.assets[0].base64 || '' });
  };

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed', 'Allow photo library access.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, quality: 0.6, base64: true });
    if (!result.canceled && result.assets[0]) setImage({ uri: result.assets[0].uri, base64: result.assets[0].base64 || '' });
  };

  // ─── GPS ─────────────────────────────────────────────────────────────────
  const getLocation = async () => {
    setLocating(true);
    setAccuracy(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', GPS_ERROR_MSGS['E_NO_PERMISSIONS']);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });

      const { latitude: lat, longitude: lng, accuracy: acc } = loc.coords;
      setLatitude(String(lat));
      setLongitude(String(lng));
      setAccuracy(acc ?? null);

      // Reverse geocode for a human-readable address
      try {
        const [addr] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (addr) {
          const parts = [addr.name, addr.street, addr.district, addr.city, addr.region].filter(Boolean);
          setLocation(parts.join(', '));
        } else {
          setLocation(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
        }
      } catch {
        setLocation(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
      }

    } catch (err: any) {
      const code: string = err?.code ?? '';
      const msg = GPS_ERROR_MSGS[code] || 'Could not get your location. Please try again.';
      Alert.alert('GPS Error', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: '↺ Retry', onPress: getLocation },
      ]);
    } finally {
      setLocating(false);
    }
  };

  // ─── Accuracy badge colours ───────────────────────────────────────────────
  const getAccuracyStyle = (acc: number) => {
    if (acc <= 20)  return { bg: '#f0fdf4', text: '#15803d', label: 'High Accuracy', dot: '#22c55e' };
    if (acc <= 100) return { bg: '#fefce8', text: '#a16207', label: 'Fair Accuracy', dot: '#eab308' };
    return                { bg: '#fff7ed', text: '#c2410c', label: 'Low Accuracy',  dot: '#f97316' };
  };

  // ─── Submit ───────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!description || !location) {
      Alert.alert('Missing Fields', 'Please fill in description and location.');
      return;
    }
    if (description.length < 15) {
      Alert.alert('Too Short', 'Please write at least 15 characters.');
      return;
    }
    setLoading(true);
    try {
      const body: any = { issueType, description, location, priority };
      if (latitude)    { body.latitude = latitude; body.longitude = longitude; }
      if (image?.base64) { body.mediaBase64 = `data:image/jpeg;base64,${image.base64}`; body.mediaType = 'image'; }
      const { ok, data } = await reportsApi.create(body);
      if (ok) {
        Alert.alert('✅ Submitted!', `Complaint ID: ${data.complaintId}`, [
          { text: 'Go to Dashboard', onPress: () => navigation.navigate('Dashboard') },
        ]);
        setDescription(''); setLocation(''); setImage(null);
        setLatitude(''); setLongitude(''); setAccuracy(null);
      } else {
        Alert.alert('Submission Failed', data.error || 'Please try again.');
      }
    } catch {
      Alert.alert('Network Error', 'Cannot connect to server. Check your connection.');
    } finally {
      setLoading(false);
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={s.hdr}>
        <Text style={s.hdrTitle}>File a Report</Text>
        <Text style={s.hdrSub}>Report a civic issue in your community</Text>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">

        {/* Issue Type */}
        <Text style={s.lbl}>Issue Type</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
          {ISSUE_TYPES.map(t => (
            <TouchableOpacity key={t} style={[s.chip, issueType === t && s.chipOn]} onPress={() => setIssueType(t)}>
              <Text style={[s.chipTxt, issueType === t && s.chipTxtOn]}>{t}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Description */}
        <Text style={s.lbl}>Description *</Text>
        <TextInput
          style={[s.inp, s.area]}
          placeholder="Describe the issue clearly... (min 15 chars)"
          placeholderTextColor={Colors.slate[400]}
          multiline numberOfLines={4} textAlignVertical="top"
          value={description} onChangeText={setDescription}
        />
        <Text style={[s.charCnt, description.length >= 15 && { color: '#16a34a' }]}>
          {description.length} chars {description.length >= 15 ? '✓' : `— ${15 - description.length} more needed`}
        </Text>

        {/* Location */}
        <Text style={s.lbl}>Location *</Text>
        <View style={s.locRow}>
          <TextInput
            style={[s.inp, { flex: 1 }]}
            placeholder="Type address or tap GPS button →"
            placeholderTextColor={Colors.slate[400]}
            value={location}
            onChangeText={(t) => {
              setLocation(t);
              if (!t) { setAccuracy(null); setLatitude(''); setLongitude(''); }
            }}
          />
          <TouchableOpacity
            style={[s.gpsBtn, latitude ? s.gpsBtnLocked : null]}
            onPress={getLocation}
            disabled={locating}
            accessibilityLabel="Get GPS location"
          >
            {locating
              ? <ActivityIndicator color={Colors.brand[600]} size="small" />
              : <Text style={s.gpsEmoji}>{latitude ? '📍' : '🛰️'}</Text>
            }
          </TouchableOpacity>
        </View>

        {/* GPS Accuracy Badge */}
        {accuracy !== null && (() => {
          const a = getAccuracyStyle(accuracy);
          return (
            <View style={[s.accuracyBadge, { backgroundColor: a.bg, borderColor: a.dot + '55' }]}>
              <View style={[s.accuracyDot, { backgroundColor: a.dot }]} />
              <Text style={[s.accuracyTxt, { color: a.text }]}>
                {a.label} — ±{Math.round(accuracy)}m
              </Text>
            </View>
          );
        })()}

        {/* Coordinates */}
        {latitude ? (
          <Text style={s.coord}>
            📌 {parseFloat(latitude).toFixed(5)}, {parseFloat(longitude).toFixed(5)}
          </Text>
        ) : null}

        {/* Priority */}
        <Text style={s.lbl}>Priority</Text>
        <View style={s.priRow}>
          {PRIORITIES.map(p => (
            <TouchableOpacity key={p} style={[s.priBtn, priority === p && s.priBtnOn]} onPress={() => setPriority(p)}>
              <Text style={[s.priTxt, priority === p && s.priTxtOn]}>{p}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Photo Evidence */}
        <Text style={s.lbl}>Photo Evidence (Optional)</Text>
        {image ? (
          <View style={s.imgBox}>
            <Image source={{ uri: image.uri }} style={s.img} />
            <TouchableOpacity style={s.rmBtn} onPress={() => setImage(null)}>
              <Text style={s.rmTxt}>✕ Remove</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.photoRow}>
            <TouchableOpacity style={s.photoBtn} onPress={takePhoto}>
              <Text style={s.photoIco}>📷</Text>
              <Text style={s.photoTxt}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.photoBtn} onPress={pickImage}>
              <Text style={s.photoIco}>🖼️</Text>
              <Text style={s.photoTxt}>Gallery</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Submit */}
        <TouchableOpacity
          style={[s.subBtn, loading && { opacity: 0.7 }]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={s.subTxt}>Submit Report →</Text>
          }
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe:         { flex: 1, backgroundColor: Colors.brand[700] },
  hdr:          { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  hdrTitle:     { fontSize: 24, fontWeight: '800', color: '#fff' },
  hdrSub:       { fontSize: 13, color: Colors.brand[200], marginTop: 2 },
  scroll:       { flex: 1, backgroundColor: Colors.slate[50] },
  form:         { padding: 20, paddingBottom: 52 },
  lbl:          { fontSize: 10, fontWeight: '700', color: Colors.slate[400], letterSpacing: 2, textTransform: 'uppercase', marginBottom: 10, marginTop: 20 },
  inp:          { backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200], borderRadius: 14, paddingHorizontal: 16, paddingVertical: 13, fontSize: 15, color: Colors.slate[900], fontWeight: '500' },
  area:         { minHeight: 110, paddingTop: 13 },
  charCnt:      { fontSize: 11, color: Colors.slate[400], textAlign: 'right', marginTop: 4 },
  chip:         { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200], marginRight: 8 },
  chipOn:       { backgroundColor: Colors.brand[600], borderColor: Colors.brand[600] },
  chipTxt:      { fontSize: 13, fontWeight: '600', color: Colors.slate[600] },
  chipTxtOn:    { color: '#fff' },
  locRow:       { flexDirection: 'row', gap: 10 },
  gpsBtn:       { backgroundColor: Colors.brand[50], borderWidth: 1.5, borderColor: Colors.brand[200], borderRadius: 14, width: 56, alignItems: 'center', justifyContent: 'center' },
  gpsBtnLocked: { backgroundColor: '#f0fdf4', borderColor: '#4ade80' },
  gpsEmoji:     { fontSize: 22 },
  accuracyBadge:{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, alignSelf: 'flex-start' },
  accuracyDot:  { width: 7, height: 7, borderRadius: 4 },
  accuracyTxt:  { fontSize: 11, fontWeight: '700' },
  coord:        { fontSize: 11, color: Colors.slate[400], fontWeight: '600', marginTop: 4 },
  priRow:       { flexDirection: 'row', gap: 8 },
  priBtn:       { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200], alignItems: 'center' },
  priBtnOn:     { backgroundColor: Colors.brand[600], borderColor: Colors.brand[600] },
  priTxt:       { fontSize: 12, fontWeight: '700', color: Colors.slate[500] },
  priTxtOn:     { color: '#fff' },
  photoRow:     { flexDirection: 'row', gap: 12 },
  photoBtn:     { flex: 1, paddingVertical: 24, borderRadius: 16, backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.slate[200], borderStyle: 'dashed', alignItems: 'center' },
  photoIco:     { fontSize: 26, marginBottom: 6 },
  photoTxt:     { fontSize: 13, fontWeight: '700', color: Colors.slate[500] },
  imgBox:       { borderRadius: 16, overflow: 'hidden' },
  img:          { width: '100%', height: 200, resizeMode: 'cover' },
  rmBtn:        { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5 },
  rmTxt:        { color: '#fff', fontSize: 12, fontWeight: '700' },
  subBtn:       { backgroundColor: Colors.brand[600], borderRadius: 16, paddingVertical: 18, alignItems: 'center', marginTop: 32, shadowColor: Colors.brand[600], shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 14, elevation: 10 },
  subTxt:       { color: '#fff', fontSize: 16, fontWeight: '800' },
});
