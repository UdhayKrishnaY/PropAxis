import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShieldCheck } from 'lucide-react-native';

import { formatDay, formatINR, maskPan, phoneDisplay } from '../../format';
import { useApp } from '../../store';
import { theme } from '../../theme';
import { Card, EmptyNote, FabMenu, Field, PrimaryButton, Screen, SecondaryButton, Sheet, StatusPill } from '../../ui';
import { useVaultGate } from '../../vault';

export function ExpensesScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, addExpense, showToast } = useApp();
  const [open, setOpen] = useState(false);
  const [head, setHead] = useState('');
  const [propertyName, setPropertyName] = useState(ledger.properties[0]?.name ?? 'General');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const totalCollected = ledger.properties
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.rent, 0);
  const totalExpenses = ledger.expenses.reduce((sum, e) => sum + e.amount, 0);

  function saveExpense() {
    if (!head.trim() || !(Number(amount) > 0)) {
      showToast('Enter expense category and amount.');
      return;
    }
    addExpense({
      head: head.trim(),
      propertyName: propertyName.trim() || 'General',
      amount: Number(amount),
      note: note.trim(),
      deductible: true,
    });
    setHead('');
    setAmount('');
    setNote('');
    setOpen(false);
    showToast('Expense added to CA ledger.');
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Expenses & Tax Ledger</Text>
        <Text style={styles.headerSub}>FY 2026–27 · CA-Ready Summary</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.stack}>
          <Text style={styles.kicker}>Annual Snapshot</Text>
          <View style={styles.row}>
            <Text style={styles.bodyText}>Rent Collected (Dec)</Text>
            <Text style={[styles.bold, { color: theme.paid }]}>{formatINR(totalCollected)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.bodyText}>Logged Expenses</Text>
            <Text style={[styles.bold, { color: theme.unpaid }]}>{formatINR(totalExpenses)}</Text>
          </View>
          <PrimaryButton
            label="Export CA Report (CSV / PDF)"
            onPress={() => showToast('CA Financial Year report prepared for sharing.')}
          />
        </Card>

        <Text style={styles.sectionTitle}>Logged Bills & Repairs</Text>
        {ledger.expenses.map((exp) => (
          <Card key={exp.id} style={styles.stack}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{exp.head}</Text>
              <Text style={styles.amount}>{formatINR(exp.amount)}</Text>
            </View>
            <Text style={styles.meta}>
              {exp.propertyName} · {formatDay(exp.date)}
            </Text>
            {exp.note ? <Text style={styles.bodyText}>{exp.note}</Text> : null}
          </Card>
        ))}
      </ScrollView>

      <FabMenu actions={[{ label: '+ Record Expense', onPress: () => setOpen(true) }]} />

      <Sheet visible={open} title="Record Property Expense" onClose={() => setOpen(false)}>
        <Field label="Category (e.g. Property Tax, Plumbing)" value={head} onChangeText={setHead} placeholder="Property Tax" />
        <Field label="Shop / Home Name" value={propertyName} onChangeText={setPropertyName} />
        <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="4500" />
        <Field label="Notes / Vendor" value={note} onChangeText={setNote} placeholder="Municipal receipt #..." />
        <PrimaryButton label="Save Expense" onPress={saveExpense} />
      </Sheet>
    </Screen>
  );
}

export function ApprovalsScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, decide, showToast } = useApp();

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Approvals Inbox</Text>
        <Text style={styles.headerSub}>Verify UPI UTRs & Tenant Phone Changes</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {ledger.approvals.length === 0 ? <EmptyNote text="No pending approvals right now." /> : null}
        {ledger.approvals.map((item) => {
          const prop = ledger.properties.find((p) => p.id === item.propertyId);
          return (
            <Card key={item.id} style={styles.stack}>
              <View style={styles.row}>
                <Text style={styles.kicker}>
                  {item.kind === 'utr' ? 'UPI Payment Proof' : 'Phone Number Change'}
                </Text>
                <StatusPill
                  status={item.status === 'approved' ? 'paid' : item.status === 'rejected' ? 'unpaid' : 'pending'}
                />
              </View>
              <Text style={styles.cardTitle}>
                {item.personName} · {prop?.name ?? 'Unit'}
              </Text>
              {item.kind === 'utr' ? (
                <Text style={styles.bodyText}>
                  Amount: <Text style={styles.bold}>{formatINR(item.amount ?? 0)}</Text> · UTR: {item.utr}
                </Text>
              ) : (
                <Text style={styles.bodyText}>
                  Switch login from {phoneDisplay(item.oldPhone ?? '')} to{' '}
                  <Text style={styles.bold}>{phoneDisplay(item.newPhone ?? '')}</Text>
                  {item.reason ? ` (${item.reason})` : ''}
                </Text>
              )}

              {item.status === 'pending' ? (
                <View style={styles.btnRow}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label={item.kind === 'utr' ? 'Verify & Slip' : 'Approve'}
                      tone="paid"
                      onPress={() => {
                        decide(item.id, 'approved');
                        showToast('Approved & synced.');
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      label="Reject"
                      onPress={() => {
                        decide(item.id, 'rejected');
                        showToast('Request rejected.');
                      }}
                    />
                  </View>
                </View>
              ) : null}
            </Card>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, toggleHra, signOut } = useApp();
  const gate = useVaultGate();

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Owner Profile & Vault</Text>
        <Text style={styles.headerSub}>{ledger.owner.firm}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.stack}>
          <Text style={styles.cardTitle}>{ledger.owner.name}</Text>
          <Text style={styles.bodyText}>Phone: {phoneDisplay(ledger.owner.phone)}</Text>
          <Text style={styles.bodyText}>Email: {ledger.owner.email}</Text>
          <Text style={styles.bodyText}>Collection UPI ID: {ledger.owner.upi}</Text>
        </Card>

        <Card style={styles.stack}>
          <View style={styles.row}>
            <ShieldCheck color={theme.primary} size={20} />
            <Text style={[styles.cardTitle, { flex: 1 }]}>Owner Aadhaar & PAN Vault</Text>
          </View>
          <Text style={styles.bodyText}>
            Owner PAN: {gate.unlocked ? ledger.owner.pan : maskPan(ledger.owner.pan)}
          </Text>
          <PrimaryButton
            label={gate.unlocked ? 'Lock Owner IDs' : 'Unlock with Biometrics (PIN: 1947)'}
            onPress={() => (gate.unlocked ? gate.lock() : void gate.request())}
          />

          <View style={[styles.row, { marginTop: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>Include My PAN on Home HRA Slips</Text>
              <Text style={styles.meta}>Only printed on residential receipts when enabled.</Text>
            </View>
            <Switch value={ledger.hraPanOnSlips} onValueChange={toggleHra} />
          </View>
        </Card>

        <SecondaryButton label="Sign Out of PropAxis" onPress={signOut} />
      </ScrollView>
      {gate.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: theme.primary, paddingHorizontal: 18, paddingBottom: 16 },
  headerTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  headerSub: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  body: { padding: 16, paddingBottom: 90, gap: 14 },
  stack: { gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  bodyText: { color: theme.text, fontSize: 14, lineHeight: 20 },
  bold: { color: theme.text, fontSize: 14, fontWeight: '700' },
  meta: { color: theme.muted, fontSize: 13 },
  amount: { color: theme.primary, fontSize: 16, fontWeight: '800' },
});
