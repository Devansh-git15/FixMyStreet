// src/screens/ReportDetailScreen.tsx
import React from 'react';
import {
  View, Text, ScrollView, StyleSheet, SafeAreaView, TouchableOpacity,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Colors, StatusColors } from '../theme/colors';

export default function ReportDetailScreen({ route, navigation }: any) {
  const { report } = route.params;
  const cfg = StatusColors[report.status] || StatusColors['Pending'];
  const date = new Date(report.date).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const priorityColor = report.priority === 'Critical' ? Colors.red[600] : report.priority === 'High' ? Colors.orange[500] : Colors.slate[600];

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="light" />
      <View style={s.hdr}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Text style={s.backTxt}>← Back</Text>
        </TouchableOpacity>
        <Text style={s.hdrTitle}>{report.complaintId || 'Report'}</Text>
      </View>
      <ScrollView contentContainerStyle={s.container}>
        <View style={[s.statusBanner, { backgroundColor: cfg.bg }]}>
          <View style={[s.dot, { backgroundColor: cfg.dot }]} />
          <Text style={[s.statusTxt, { color: cfg.text }]}>{report.status}</Text>
        </View>

        <View style={s.card}>
          <Row label="Issue Type" value={report.issueType} />
          <Row label="Visibility" value={report.visibility === 'private' ? '🔒 Private' : '🌐 Public'} />
          <Row label="Priority" value={report.priority || 'Medium'} valueColor={priorityColor} />
          <Row label="Location" value={report.location || '–'} />
          <Row label="Submitted" value={date} />
        </View>

        <View style={s.card}>
          <Text style={s.secTitle}>Description</Text>
          <Text style={s.desc}>{report.description || 'No description provided.'}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={[s.rowValue, valueColor ? { color: valueColor, fontWeight: '700' } : {}]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.brand[700] },
  hdr: { backgroundColor: Colors.brand[700], paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  backBtn: { marginBottom: 12 },
  backTxt: { color: Colors.brand[200], fontWeight: '700', fontSize: 15 },
  hdrTitle: { fontSize: 22, fontWeight: '800', color: '#fff' },
  container: { padding: 20, paddingBottom: 48, backgroundColor: Colors.slate[50] },
  statusBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: 16, marginBottom: 16 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusTxt: { fontSize: 14, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1 },
  card: { backgroundColor: Colors.white, borderRadius: 18, padding: 20, marginBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 },
  row: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.slate[100] },
  rowLabel: { fontSize: 10, fontWeight: '700', color: Colors.slate[400], textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 4 },
  rowValue: { fontSize: 15, color: Colors.slate[800], fontWeight: '500' },
  secTitle: { fontSize: 13, fontWeight: '700', color: Colors.slate[500], textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 12 },
  desc: { fontSize: 15, color: Colors.slate[700], lineHeight: 24 },
});
