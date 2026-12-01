import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, SafeAreaView, StatusBar, StyleSheet,
  Text, TouchableOpacity, View,
} from 'react-native';
import { io, Socket } from 'socket.io-client';
import { SseConnection } from './sse';

type Lead = {
  id: string; name: string; email: string; phone: string; source: 'meta' | 'simulation'; createdTime: string;
};

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4123';

export default function App() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const demoLeadCount = useMemo(() => leads.filter((lead) => lead.source === 'simulation').length, [leads]);
  const countLabel = useMemo(() => `${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}`, [leads.length]);

  useEffect(() => {
    let socket: Socket | undefined;
    fetch(`${API_URL}/api/leads`)
      .then((response) => { if (!response.ok) throw new Error('Backend unavailable'); return response.json(); })
      .then((data: { leads: Lead[] }) => setLeads(data.leads))
      .catch(() => setError(`Can't reach backend at ${API_URL}`))
      .finally(() => setLoading(false));

    // Default to Socket.IO when installed; setting EXPO_PUBLIC_REALTIME=sse
    // selects the dependency-free backend event stream.
    if (process.env.EXPO_PUBLIC_REALTIME === 'sse') {
      const stream = new SseConnection(`${API_URL}/api/events?stream=1`, () => setConnected(true), () => setConnected(false));
      stream.addEventListener('leads:initial', (event) => setLeads((current) => mergeLeads(current, JSON.parse(event.data) as Lead[])));
      stream.addEventListener('leads:replace', (event) => setLeads(JSON.parse(event.data) as Lead[]));
      stream.addEventListener('lead:new', (event) => setLeads((current) => mergeLeads([JSON.parse(event.data) as Lead], current)));
      return () => stream.close();
    }

    socket = io(API_URL, { transports: ['websocket', 'polling'], reconnection: true });
    socket.on('connect', () => { setConnected(true); setError(''); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('leads:initial', (initial: Lead[]) => setLeads((current) => mergeLeads(current, initial)));
    socket.on('leads:replace', (updated: Lead[]) => setLeads(updated));
    socket.on('lead:new', (lead: Lead) => setLeads((current) => mergeLeads([lead], current)));
    return () => { socket?.disconnect(); };
  }, []);

  async function addDemoLead() {
    setSending(true);
    try {
      const response = await fetch(`${API_URL}/api/demo/leads`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Demo Lead', email: 'demo@example.com', phone: '+1 555 010 1234' }),
      });
      if (!response.ok) throw new Error('Demo request failed');
      setError('');
    } catch {
      setError(`Could not add demo lead. Check backend at ${API_URL}.`);
    } finally { setSending(false); }
  }

  function confirmClearDemoLeads() {
    if (demoLeadCount === 0 || clearing) return;
    Alert.alert('Clear demo entries?', `This removes ${demoLeadCount} DEMO ${demoLeadCount === 1 ? 'entry' : 'entries'} and keeps all META leads.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear demos', style: 'destructive', onPress: clearDemoLeads },
    ]);
  }

  async function clearDemoLeads() {
    setClearing(true);
    try {
      const response = await fetch(`${API_URL}/api/demo/leads`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Could not clear demo leads');
      const data = await response.json() as { leads: Lead[] };
      setLeads(data.leads);
      setError('');
    } catch {
      setError(`Could not clear demo entries. Check backend at ${API_URL}.`);
    } finally { setClearing(false); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>LEAD GENERATION</Text>
            <Text style={styles.title}>Meta Leads</Text>
          </View>
          <View style={styles.livePill}>
            <View style={[styles.dot, connected ? styles.dotOn : styles.dotOff]} />
            <Text style={styles.liveText}>{connected ? 'LIVE' : 'OFFLINE'}</Text>
          </View>
        </View>

        <View style={styles.summary}>
          <View style={styles.summaryAccent} />
          <View style={styles.summaryContent}>
            <Text style={styles.summaryLabel}>INBOX</Text>
            <Text style={styles.summaryCount}>{countLabel}</Text>
          </View>
          <Text style={styles.summaryIcon}>↗</Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Recent leads</Text>
          {demoLeadCount > 0 ? (
            <TouchableOpacity onPress={confirmClearDemoLeads} disabled={clearing} accessibilityRole="button" accessibilityLabel={`Clear ${demoLeadCount} demo entries`}>
              <Text style={styles.clearDemoText}>{clearing ? 'Clearing…' : 'Clear demos'}</Text>
            </TouchableOpacity>
          ) : <Text style={styles.sectionHint}>Updates automatically</Text>}
        </View>

        {loading ? <ActivityIndicator style={styles.loader} color="#355eea" /> : (
          <FlatList
            data={leads}
            keyExtractor={(item) => item.id}
            contentContainerStyle={leads.length === 0 ? styles.emptyList : styles.list}
            ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyIcon}>✳</Text><Text style={styles.emptyTitle}>No leads yet</Text><Text style={styles.emptyText}>New submissions will appear here in real time.</Text></View>}
            renderItem={({ item }) => <LeadCard lead={item} />}
          />
        )}

        <TouchableOpacity style={[styles.demoButton, sending && styles.buttonDisabled]} onPress={addDemoLead} disabled={sending} activeOpacity={0.85}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.demoButtonText}>＋  Simulate a test lead</Text>}
        </TouchableOpacity>
        <Text style={styles.demoCaption}>SIMULATION · For local demo only</Text>
      </View>
    </SafeAreaView>
  );
}

function LeadCard({ lead }: { lead: Lead }) {
  const initials = lead.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  const date = new Date(lead.createdTime);
  const time = Number.isNaN(date.getTime()) ? 'Just now' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{initials || 'L'}</Text></View>
        <View style={styles.person}>
          <Text numberOfLines={1} style={styles.name}>{lead.name}</Text>
          <Text style={styles.time}>{time}</Text>
        </View>
        <View style={[styles.badge, lead.source === 'simulation' && styles.demoBadge]}>
          <Text style={[styles.badgeText, lead.source === 'simulation' && styles.demoBadgeText]}>{lead.source === 'meta' ? 'META' : 'DEMO'}</Text>
        </View>
      </View>
      <View style={styles.divider} />
      <Text style={styles.contact}><Text style={styles.contactIcon}>✉</Text>  {lead.email || 'No email provided'}</Text>
      <Text style={styles.contact}><Text style={styles.contactIcon}>⌕</Text>  {lead.phone || 'No phone provided'}</Text>
    </View>
  );
}

function mergeLeads(...groups: Lead[][]): Lead[] {
  const byId = new Map<string, Lead>();
  groups.flat().forEach((lead) => byId.set(lead.id, lead));
  return [...byId.values()].sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime());
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f4f7fb' }, page: { flex: 1, paddingHorizontal: 22, paddingTop: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 25 },
  eyebrow: { color: '#8190aa', fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginBottom: 6 },
  title: { color: '#15213b', fontSize: 29, fontWeight: '800', letterSpacing: -0.8 },
  livePill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 11, borderWidth: 1, borderColor: '#e7ecf5' },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 7 }, dotOn: { backgroundColor: '#20b980' }, dotOff: { backgroundColor: '#a4aec0' },
  liveText: { fontSize: 10, color: '#65738d', fontWeight: '800', letterSpacing: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#243e87', borderRadius: 18, minHeight: 94, marginBottom: 27, overflow: 'hidden' },
  summaryAccent: { width: 5, alignSelf: 'stretch', backgroundColor: '#8fb1ff' }, summaryContent: { paddingLeft: 18, flex: 1 },
  summaryLabel: { color: '#b6c7f2', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 5 },
  summaryCount: { color: '#fff', fontWeight: '800', fontSize: 23 }, summaryIcon: { color: '#9bb8ff', fontSize: 26, marginRight: 20 },
  error: { backgroundColor: '#fff0ed', color: '#b24136', padding: 11, borderRadius: 10, marginBottom: 14, fontSize: 12 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 13 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: '#1d2941' }, sectionHint: { fontSize: 11, color: '#9aa6ba' },
  clearDemoText: { fontSize: 11, color: '#b47824', fontWeight: '800' },
  list: { paddingBottom: 12 }, emptyList: { flexGrow: 1, justifyContent: 'center' }, loader: { marginTop: 30 },
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 40 }, emptyIcon: { color: '#7895e9', fontSize: 34, marginBottom: 12 },
  emptyTitle: { color: '#26334e', fontWeight: '800', fontSize: 16, marginBottom: 5 }, emptyText: { color: '#8b97ab', textAlign: 'center', fontSize: 12, lineHeight: 19 },
  card: { backgroundColor: '#fff', borderRadius: 15, padding: 15, marginBottom: 11, borderWidth: 1, borderColor: '#edf0f6', shadowColor: '#23345a', shadowOpacity: 0.04, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'center' }, avatar: { width: 41, height: 41, borderRadius: 14, backgroundColor: '#e9efff', alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  avatarText: { color: '#4262c3', fontSize: 13, fontWeight: '800' }, person: { flex: 1 }, name: { color: '#202c46', fontWeight: '800', fontSize: 14, marginBottom: 4 }, time: { color: '#97a2b5', fontSize: 10 },
  badge: { backgroundColor: '#e8f7f1', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7 }, badgeText: { color: '#199566', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  demoBadge: { backgroundColor: '#fff3e3' }, demoBadgeText: { color: '#b47824' }, divider: { height: 1, backgroundColor: '#f0f2f7', marginVertical: 12 },
  contact: { color: '#64718a', fontSize: 12, marginBottom: 7 }, contactIcon: { color: '#8395c4' },
  demoButton: { backgroundColor: '#355eea', height: 51, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 10, shadowColor: '#355eea', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  buttonDisabled: { opacity: 0.65 }, demoButtonText: { color: '#fff', fontWeight: '800', fontSize: 14 }, demoCaption: { textAlign: 'center', color: '#a3adbf', fontSize: 9, fontWeight: '700', letterSpacing: 1.1, marginTop: 9, marginBottom: 10 },
});
