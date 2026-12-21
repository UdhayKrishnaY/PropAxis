import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, ChevronRight, Fingerprint } from 'lucide-react-native';

import { formatINR, formatWhen, greeting, maskAadhaar, maskGst, maskPan, phoneDisplay } from '../../format';
import { displayStatus, kindLabel, ledgerTotals, matchesFilter, rentPosition, type BoardFilter } from '../../selectors';
import { useApp } from '../../store';
import { theme, shadow } from '../../theme';
import type { DashStackParams, Property, PropertyKind } from '../../types';
import { Card, FabMenu, Field, PrimaryButton, SecondaryButton, Sheet, StatusPill } from '../../ui';
import { useVaultGate } from '../../vault';

const FILTERS: { id: BoardFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'shops', label: 'Shops' },
  { id: 'homes', label: 'Homes' },
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'vacant', label: 'Vacant' },
];

export function DashboardScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<DashStackParams>>();
  const insets = useSafeAreaInsets();
  const { ledger, session, markPaid, showToast, addProperty, logEb, addExpense, readNotices } = useApp();
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [ebOpen, setEbOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const gate = useVaultGate();
  const totals = ledgerTotals(ledger.properties);
  const unread = ledger.notices.filter((notice) => !notice.read).length;
  const visible = ledger.properties.filter((property) => matchesFilter(property, filter));
  const denom = totals.collected + totals.pending + totals.awaiting;
  const ratio = denom === 0 ? 0 : totals.collected / denom;

  async function openVault() {
    const ok = await gate.request();
    if (ok) setVaultOpen(true);
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerText}>
          <Text style={styles.greet}>{greeting()}</Text>
          <Text style={styles.name}>{session?.name ?? ledger.owner.name}</Text>
          <Text style={styles.firm}>{ledger.owner.firm} · {ledger.owner.city}</Text>
        </View>
        <Pressable
          accessibilityLabel="Notifications"
          style={styles.iconBtn}
          onPress={() => {
            readNotices();
            setNoticesOpen(true);
          }}
        >
          <Bell color="#FFFFFF" size={20} />
          {unread > 0 ? <View style={styles.dot}><Text style={styles.dotText}>{unread}</Text></View> : null}
        </Pressable>
        <Pressable accessibilityLabel="Biometric vault" style={styles.iconBtn} onPress={() => void openVault()}>
          <Fingerprint color="#FFFFFF" size={20} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {session?.sampleBanner ? <SampleBanner /> : null}
        <Card>
          <Text style={styles.kicker}>December 2026 rent</Text>
          <Text style={styles.summaryTitle}>Collected vs Pending</Text>
          <View style={styles.metrics}>
            <Metric label="Collected" value={formatINR(totals.collected)} color={theme.paid} />
            <Metric label="Pending" value={formatINR(totals.pending)} color={theme.unpaid} />
            <Metric label="Awaiting" value={formatINR(totals.awaiting)} color={theme.pending} />
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
          </View>
          <Text style={styles.meta}>EB still to collect {formatINR(totals.ebDue)}</Text>
        </Card>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <Pressable key={item.id} onPress={() => setFilter(item.id)} style={[styles.chip, active && styles.chipOn]}>
                <Text style={[styles.chipText, active && styles.chipTextOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {visible.map((property) => (
          <PropertyCard
            key={property.id}
            property={property}
            onOpen={() => navigation.navigate('PropertyDetail', { propertyId: property.id })}
            onPaid={() => {
              markPaid(property.id);
              showToast(`${property.name} marked paid.`);
            }}
            onRemind={() => {
              const names = property.occupants.filter((occupant) => occupant.shareStatus !== 'paid').map((occupant) => occupant.name);
              const who = names.length ? names.join(', ') : 'the tenant';
              showToast(`Reminder sent to ${who}.`);
            }}
          />
        ))}
        {visible.length === 0 ? <Text style={styles.meta}>Nothing in this filter.</Text> : null}
      </ScrollView>

      <FabMenu
        actions={[
          { label: 'Add Property', onPress: () => setAddOpen(true) },
          { label: 'Log EB Bill', onPress: () => setEbOpen(true) },
          { label: 'Record Expense', onPress: () => setExpenseOpen(true) },
        ]}
      />

      <Sheet visible={noticesOpen} title="Notifications" onClose={() => setNoticesOpen(false)}>
        {ledger.notices.map((notice) => (
          <Card key={notice.id}>
            <Text style={styles.cardTitle}>{notice.title}</Text>
            <Text style={styles.body}>{notice.body}</Text>
            <Text style={styles.meta}>{formatWhen(notice.at)}</Text>
          </Card>
        ))}
      </Sheet>

      <Sheet visible={vaultOpen} title="Biometric vault" onClose={() => setVaultOpen(false)}>
        <Text style={styles.body}>Unlocked for {phoneDisplay(ledger.owner.phone)}. PAN, Aadhaar, and GST stay masked.</Text>
        {ledger.properties.map((property) => (
          <Card key={property.id}>
            <Text style={styles.cardTitle}>{property.name}</Text>
            {property.occupants.map((occupant) => (
              <Text key={occupant.id} style={styles.meta}>{occupant.name} · PAN {maskPan(occupant.pan)} · Aadhaar {maskAadhaar(occupant.aadhaar)}</Text>
            ))}
            {property.gstin ? <Text style={styles.meta}>GST {maskGst(property.gstin)}</Text> : null}
            {property.occupants.length === 0 ? <Text style={styles.meta}>No official contact yet.</Text> : null}
            <SecondaryButton
              label="Open property vault"
              onPress={() => {
                setVaultOpen(false);
                navigation.navigate('PropertyDetail', { propertyId: property.id, tab: 'vault' });
              }}
            />
          </Card>
        ))}
      </Sheet>
      {gate.sheet}

      <AddPropertySheet visible={addOpen} onClose={() => setAddOpen(false)} />
      <EbSheet visible={ebOpen} onClose={() => setEbOpen(false)} />
      <ExpenseSheet visible={expenseOpen} onClose={() => setExpenseOpen(false)} />
    </View>
  );
}

function SampleBanner() {
  const { dismissBanner } = useApp();
  return (
    <Card style={styles.banner}>
      <Text style={styles.body}>Sample portfolio loaded so you can explore PropAxis.</Text>
      <Pressable onPress={dismissBanner}><Text style={styles.link}>Dismiss</Text></Pressable>
    </Card>
  );
}

function Metric({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.meta}>{label}</Text>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
    </View>
  );
}

function PropertyCard({
  property,
  onOpen,
  onPaid,
  onRemind,
}: {
  property: Property;
  onOpen: () => void;
  onPaid: () => void;
  onRemind: () => void;
}) {
  const status = displayStatus(property);
  const position = rentPosition(property);
  const accent = status === 'paid' ? theme.paid : status === 'pending' ? theme.pending : status === 'vacant' ? theme.primary : theme.unpaid;
  return (
    <View style={styles.property}>
      <View style={[styles.accent, { backgroundColor: accent }]} />
      <View style={styles.propertyBody}>
        <Pressable onPress={onOpen} style={styles.openRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.titleRow}>
              <Text style={styles.cardTitle}>{property.name}</Text>
              <StatusPill status={status} />
            </View>
            <Text style={styles.meta}>{kindLabel(property.kind)} · {property.address}</Text>
            <Text style={styles.rent}>{property.status === 'vacant' ? `Asking ${formatINR(property.rent)}` : formatINR(property.rent)}</Text>
            {property.kind === 'shared-home' && property.status !== 'vacant' ? (
              <Text style={styles.meta}>{formatINR(position.collected)} of {formatINR(property.rent)} collected from co-occupants</Text>
            ) : null}
            {status === 'paid' && property.paidAt ? <Text style={styles.paidLine}>Paid · {formatWhen(property.paidAt)}</Text> : null}
            {property.status !== 'vacant' && property.ebStatus !== 'paid' ? (
              <Text style={styles.ebLine}>EB {formatINR(property.ebAmount)} · {property.ebStatus === 'pending' ? 'awaiting UTR' : 'unpaid'}</Text>
            ) : null}
          </View>
          <ChevronRight color={theme.muted} size={18} />
        </Pressable>
        {status === 'unpaid' || status === 'pending' ? (
          <View style={styles.actions}>
            <View style={{ flex: 1 }}><PrimaryButton label="Mark Paid" tone="paid" onPress={onPaid} /></View>
            <View style={{ flex: 1 }}><SecondaryButton label="Remind" onPress={onRemind} /></View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function AddPropertySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { addProperty, showToast } = useApp();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PropertyKind>('shop');
  const [address, setAddress] = useState('');
  const [rent, setRent] = useState('');
  const [advance, setAdvance] = useState('');
  const [error, setError] = useState('');

  function save() {
    const rentValue = Number(rent.replace(/,/g, ''));
    const advanceValue = Number(advance.replace(/,/g, '') || '0');
    if (name.trim().length < 2 || address.trim().length < 4 || !Number.isFinite(rentValue) || rentValue <= 0) {
      setError('Name, address, and monthly rent are required.');
      return;
    }
    addProperty({ name: name.trim(), kind, address: address.trim(), rent: rentValue, advance: advanceValue });
    showToast(`${name.trim()} added as vacant.`);
    setName('');
    setAddress('');
    setRent('');
    setAdvance('');
    setError('');
    onClose();
  }

  return (
    <Sheet visible={visible} title="Add Property" onClose={onClose}>
      <Field label="Property name" value={name} onChangeText={setName} placeholder="Kumaran Apartments 12C" />
      <View style={styles.actions}>
        {(['shop', 'home', 'shared-home'] as PropertyKind[]).map((item) => (
          <Pressable key={item} onPress={() => setKind(item)} style={[styles.chip, kind === item && styles.chipOn]}>
            <Text style={[styles.chipText, kind === item && styles.chipTextOn]}>{kindLabel(item)}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Address" value={address} onChangeText={setAddress} placeholder="Street, area, Chennai" />
      <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="number-pad" placeholder="28000" />
      <Field label="Advance (₹)" value={advance} onChangeText={setAdvance} keyboardType="number-pad" placeholder="56000" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label="Save property" onPress={save} />
    </Sheet>
  );
}

function EbSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { ledger, logEb, showToast } = useApp();
  const billable = ledger.properties.filter((property) => property.status !== 'vacant');
  const [propertyId, setPropertyId] = useState(billable[0]?.id ?? '');
  const selected = billable.find((property) => property.id === propertyId) ?? billable[0];
  const [units, setUnits] = useState('');
  const [rate, setRate] = useState(selected ? String(selected.ebRate) : '8');
  const [error, setError] = useState('');
  const amount = Math.round((Number(units) || 0) * (Number(rate) || 0));

  function save() {
    if (!selected || !Number(units) || !Number(rate)) {
      setError('Choose a property and enter units and the rate.');
      return;
    }
    logEb({ propertyId: selected.id, units: Number(units), rate: Number(rate) });
    showToast(`EB bill of ${formatINR(amount)} logged for ${selected.name}.`);
    setUnits('');
    setError('');
    onClose();
  }

  return (
    <Sheet visible={visible} title="Log EB Bill" onClose={onClose}>
      {billable.map((property) => (
        <Pressable key={property.id} onPress={() => { setPropertyId(property.id); setRate(String(property.ebRate)); }} style={[styles.choice, property.id === selected?.id && styles.choiceOn]}>
          <Text style={styles.body}>{property.name}</Text>
        </Pressable>
      ))}
      <Field label="Units" value={units} onChangeText={setUnits} keyboardType="number-pad" placeholder="186" />
      <Field label="Rate per unit (₹)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
      <Text style={styles.cardTitle}>Amount {formatINR(amount)}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label="Save EB bill" onPress={save} />
    </Sheet>
  );
}

function ExpenseSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { ledger, addExpense, showToast } = useApp();
  const [head, setHead] = useState('');
  const [amount, setAmount] = useState('');
  const [propertyName, setPropertyName] = useState(ledger.owner.firm);
  const [note, setNote] = useState('');
  const [deductible, setDeductible] = useState(true);
  const [error, setError] = useState('');
  const names = useMemo(() => [ledger.owner.firm, ...ledger.properties.map((property) => property.name)], [ledger]);

  function save() {
    const value = Number(amount.replace(/,/g, ''));
    if (head.trim().length < 2 || !Number.isFinite(value) || value <= 0) {
      setError('Head and amount are required.');
      return;
    }
    addExpense({ head: head.trim(), amount: value, propertyName, note: note.trim(), deductible });
    showToast('Expense added to the CA ledger.');
    setHead('');
    setAmount('');
    setNote('');
    setError('');
    onClose();
  }

  return (
    <Sheet visible={visible} title="Record Expense" onClose={onClose}>
      <Field label="Head" value={head} onChangeText={setHead} placeholder="Plumbing" />
      <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="3800" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {names.map((name) => (
          <Pressable key={name} onPress={() => setPropertyName(name)} style={[styles.chip, propertyName === name && styles.chipOn]}>
            <Text style={[styles.chipText, propertyName === name && styles.chipTextOn]}>{name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Field label="Note for the CA" value={note} onChangeText={setNote} placeholder="What was this for?" />
      <Pressable onPress={() => setDeductible((value) => !value)} style={styles.choice}>
        <Text style={styles.body}>{deductible ? 'Marked deductible for ITR' : 'Not deductible'}</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label="Save expense" onPress={save} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  header: { backgroundColor: theme.primary, paddingHorizontal: 16, paddingBottom: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerText: { flex: 1 },
  greet: { color: '#D6E2F2', fontSize: 13 },
  name: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  firm: { color: '#D6E2F2', fontSize: 13 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: theme.unpaid, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  dotText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  content: { padding: 16, gap: 12, paddingBottom: 110 },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  summaryTitle: { color: theme.text, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, gap: 2 },
  metricValue: { fontSize: 14, fontWeight: '800' },
  track: { height: 8, borderRadius: 8, backgroundColor: theme.background, marginTop: 12, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: theme.paid },
  meta: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  filters: { gap: 8, paddingVertical: 2 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { color: theme.text, fontWeight: '700' },
  chipTextOn: { color: '#FFFFFF' },
  property: { flexDirection: 'row', backgroundColor: theme.card, borderRadius: 16, overflow: 'hidden', ...shadow },
  accent: { width: 6 },
  propertyBody: { flex: 1, padding: 14, gap: 12 },
  openRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' },
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '800', flex: 1 },
  rent: { color: theme.text, fontSize: 18, fontWeight: '800' },
  paidLine: { color: theme.paid, fontWeight: '700' },
  ebLine: { color: theme.pending, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  body: { color: theme.text, fontSize: 14, lineHeight: 20 },
  banner: { gap: 8, backgroundColor: theme.primarySoft },
  link: { color: theme.primary, fontWeight: '800' },
  error: { color: theme.unpaid, fontWeight: '700' },
  choice: { borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, backgroundColor: theme.background },
  choiceOn: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  vaultBlock: { gap: 8 },
});
