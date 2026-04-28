// src/screens/DashboardScreen.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  RefreshControl, ActivityIndicator, SafeAreaView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { reportsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Colors, StatusColors } from '../theme/colors';

interface Report {
  id: number;
  complaintId: string;
  issueType: string;
  location: string;
  status: 'Pending' | 'In Progress' | 'Resolved' | 'Rejected';
  priority: string;
  date: string;
  description: string;
  visibility?: 'public' | 'private';
}

const ISSUE_ICONS: Record<string, string> = {
  'Pothole': '🕳️',
  'Street Light': '💡',
  'Garbage/Waste': '🗑️',
  'Water Leakage': '💧',
  'Broken Footpath': '🚶',
  'Stray Animals': '🐕',
  'Illegal Parking': '🚗',
  'Noise Pollution': '🔊',
  'Air Pollution': '🌫️',
  'Vandalism': '🎨',
  'Flooding': '🌊',
  'Tree Fallen': '🌳',
  'Other': '📋',
};

function StatusBadge({ status }: { status: string }) {
  const cfg = StatusColors[status] || StatusColors['Pending'];
  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg }]}>
      <View style={[styles.badgeDot, { backgroundColor: cfg.dot }]} />
      <Text style={[styles.badgeText, { color: cfg.text }]}>{status}</Text>
    </View>
  );
}

export default function DashboardScreen({ navigation }: any) {
  const { user } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, inProgress: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const { ok, data } = await reportsApi.getAll();
      if (ok) {
        setReports(data.reports || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (_) {}
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);


  const renderReport = ({ item }: { item: Report }) => {
    const icon = ISSUE_ICONS[item.issueType] || '📋';
    const date = new Date(item.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => navigation.navigate('ReportDetail', { report: item })}
        activeOpacity={0.7}
      >
        <View style={styles.cardHeader}>
          <View style={styles.iconCircle}>
            <Text style={{ fontSize: 22 }}>{icon}</Text>
          </View>
          <View style={styles.cardMeta}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.cardTitle}>{item.issueType}</Text>
              {item.visibility === 'private' && (
                <Text style={{ marginLeft: 6, fontSize: 12 }}>🔒</Text>
              )}
            </View>
            <Text style={styles.cardId}>{item.complaintId}</Text>
          </View>
          <StatusBadge status={item.status} />
        </View>
        <Text style={styles.cardLocation} numberOfLines={1}>📍 {item.location || 'No location'}</Text>
        <View style={styles.cardFooter}>
          <Text style={styles.cardDate}>{date}</Text>
          <Text style={[styles.priority, {
            color: item.priority === 'Critical' ? Colors.red[600] : item.priority === 'High' ? Colors.orange[500] : Colors.slate[500]
          }]}>
            {item.priority || 'Medium'} Priority
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const StatCard = ({ label, value, color }: { label: string; value: number; color: string }) => (
    <View style={[styles.statCard, { borderTopColor: color }]}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.brand[600]} />
        <Text style={styles.loadingText}>Loading your dashboard...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.greeting}>Good {new Date().getHours() < 12 ? 'Morning' : 'Evening'} 👋</Text>
          <Text style={styles.userName}>{user?.fullName}</Text>
        </View>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{user?.fullName?.charAt(0).toUpperCase() || '?'}</Text>
        </View>
      </View>

      <FlatList
        data={reports}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderReport}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }}
            tintColor={Colors.brand[600]} />
        }
        ListHeaderComponent={() => (
          <View>
            {/* Stats Row */}
            <View style={styles.statsRow}>
              <StatCard label="Total" value={stats.total} color={Colors.brand[600]} />
              <StatCard label="Pending" value={stats.pending} color={Colors.yellow[500]} />
              <StatCard label="Progress" value={stats.inProgress} color={Colors.brand[500]} />
              <StatCard label="Resolved" value={stats.resolved} color={Colors.green[600]} />
            </View>

            {/* Section header */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>My Reports</Text>
              <TouchableOpacity onPress={() => navigation.navigate('FileReport')} style={styles.newBtn}>
                <Text style={styles.newBtnText}>+ New Report</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        ListEmptyComponent={() => (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>📭</Text>
            <Text style={styles.emptyTitle}>No Reports Yet</Text>
            <Text style={styles.emptySubtitle}>Tap "New Report" to file your first civic issue</Text>
          </View>
        )}
        contentContainerStyle={styles.listContent}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.brand[700] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.slate[50] },
  loadingText: { marginTop: 12, color: Colors.slate[500], fontWeight: '600' },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20,
    backgroundColor: Colors.brand[700],
  },
  greeting: { fontSize: 12, color: Colors.brand[200], fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 },
  userName: { fontSize: 22, fontWeight: '800', color: '#fff', marginTop: 2 },
  avatarCircle: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  listContent: { padding: 16, paddingTop: 0, backgroundColor: Colors.slate[50], flexGrow: 1 },
  statsRow: {
    flexDirection: 'row', gap: 10, marginBottom: 20,
    backgroundColor: Colors.slate[50], paddingTop: 20,
  },
  statCard: {
    flex: 1, backgroundColor: Colors.white, borderRadius: 14,
    padding: 12, alignItems: 'center', borderTopWidth: 3,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 3,
  },
  statValue: { fontSize: 22, fontWeight: '900' },
  statLabel: { fontSize: 9, color: Colors.slate[400], fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: Colors.slate[900] },
  newBtn: { backgroundColor: Colors.brand[600], paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  newBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: Colors.white, borderRadius: 18, padding: 16, marginBottom: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 3,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  iconCircle: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: Colors.slate[50],
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  cardMeta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: Colors.slate[900] },
  cardId: { fontSize: 11, color: Colors.brand[600], fontWeight: '700', marginTop: 2 },
  cardLocation: { fontSize: 12, color: Colors.slate[500], marginBottom: 10 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardDate: { fontSize: 11, color: Colors.slate[400], fontWeight: '600' },
  priority: { fontSize: 11, fontWeight: '700' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  emptyBox: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: { fontSize: 52, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: Colors.slate[700] },
  emptySubtitle: { fontSize: 14, color: Colors.slate[400], marginTop: 6, textAlign: 'center', maxWidth: 260 },
});
