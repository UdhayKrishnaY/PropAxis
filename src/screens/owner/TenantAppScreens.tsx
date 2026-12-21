import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatINR, phoneDisplay } from '../../format';
import { ChatIssues, SlipList, SlipSheetBody, VaultPanel, moneyLine } from '../../panes';
import { useApp } from '../../store';
import { theme } from '../../theme';
import type { RentSlip } from '../../types';
import { Card, FabMenu, Field, PrimaryButton, Screen, SecondaryButton, Sheet, StatusPill, UpiQr } from '../../ui';

function useTenantContext() {
  const { ledger, session } = useApp();
  const property = ledger.properties.find((p) => p.id === session?.propertyId) ?? ledger.properties[0];
  const occupant = property?.occupants.find((o) => o.id === session?.occupantId) ?? property?.occupants[0];
  return { ledger, session, property, occupant };
}

export function TenantUnitScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, property, occupant } = useTenantContext();
  const { submitUtr, addIssue, showToast } = useApp();

  const [payOpen, setPayOpen] = useState(false);
  const [utr, setUtr] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueDetail, setIssueDetail] = useState('');

  if (!property) return null;
  const totalDue = property.rent + property.ebAmount;
  const upiUrl = `upi://pay?pa=${encodeURIComponent(ledger.owner.upi)}&pn=${encodeURIComponent(ledger.owner.name)}&am=${totalDue}&cu=INR`;

  function handleUtrSubmit() {
    if (utr.trim().length < 6) {
      showToast('Enter your 12-digit UPI UTR reference number.');
      return;
    }
    submitUtr({
      propertyId: property.id,
      occupantId: occupant?.id,
      amount: totalDue,
      utr: utr.trim(),
      covers: 'both',
    });
    setUtr('');
    setPayOpen(false);
    showToast('UTR sent to owner for instant slip approval.');
  }

  function handleIssueSubmit() {
    if (!issueTitle.trim()) {
      showToast('Enter a short issue title.');
      return;
    }
    addIssue({
      propertyId: property.id,
      title: issueTitle.trim(),
      detail: issueDetail.trim() || 'Reported from PropAxis mobile app.',
      category: property.kind === 'shop' ? 'Shop Maintenance' : 'Home Repair',
    });
    setIssueTitle('');
    setIssueDetail('');
    setIssueOpen(false);
    showToast('Issue ticket raised with owner.');
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>{property.name}</Text>
        <Text style={styles.headerSub}>
          {property.kind === 'shop' && property.gstin
            ? `Shop GST: ${property.gstin}`
            : property.kind === 'shared-home'
            ? `Shared Home · ${property.occupants.length} Co-Occupants`
            : property.address}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.stack}>
          <View style={styles.row}>
            <Text style={styles.kicker}>Current Month Due</Text>
            <StatusPill status={property.status} />
          </View>
          {moneyLine('Monthly Rent', property.rent)}
          {moneyLine(`EB Bill (${property.ebUnits} units)`, property.ebAmount)}
          <View style={[styles.row, styles.totalRow]}>
            <Text style={styles.bold}>Total Payable</Text>
            <Text style={styles.totalAmount}>{formatINR(totalDue)}</Text>
          </View>

          {property.status !== 'paid' ? (
            <PrimaryButton label="Pay Now via UPI (₹0 Fee)" tone="paid" onPress={() => setPayOpen(true)} />
          ) : (
            <Text style={styles.paidText}>Rent & EB settled for this month.</Text>
          )}
        </Card>

        <Card style={styles.stack}>
          <Text style={styles.kicker}>Security Deposit Held by Owner</Text>
          <Text style={styles.cardTitle}>{formatINR(property.advance)}</Text>
          {property.kind === 'shared-home' ? (
            <Text style={styles.meta}>
              Co-Occupants: {property.occupants.map((o) => o.name).join(', ')}
            </Text>
          ) : null}
        </Card>
      </ScrollView>

      <FabMenu
        actions={[
          {
            label: property.kind === 'shop' ? '🔧 Report Shop Issue' : '🔧 Report Home Issue',
            onPress: () => setIssueOpen(true),
          },
        ]}
      />

      <Sheet visible={payOpen} title="Pay Owner Directly via UPI" onClose={() => setPayOpen(false)}>
        <UpiQr value={upiUrl} />
        <Text style={[styles.meta, { textAlign: 'center' }]}>
          Pay {formatINR(totalDue)} to {ledger.owner.upi}
        </Text>
        <SecondaryButton label="Open GPay / PhonePe App" onPress={() => void Linking.openURL(upiUrl).catch(() => undefined)} />
        <Field label="Enter 12-Digit UPI UTR Number" value={utr} onChangeText={setUtr} placeholder="e.g. 438910293847" />
        <PrimaryButton label="Submit UTR for Rent Slip" tone="paid" onPress={handleUtrSubmit} />
      </Sheet>

      <Sheet visible={issueOpen} title="Raise Maintenance Issue" onClose={() => setIssueOpen(false)}>
        <Field label="Issue Title" value={issueTitle} onChangeText={setIssueTitle} placeholder="e.g. Shutter lock / Water tap" />
        <Field label="Details" value={issueDetail} onChangeText={setIssueDetail} placeholder="Describe the problem..." />
        <PrimaryButton label="Send Ticket to Owner" onPress={handleIssueSubmit} />
      </Sheet>
    </Screen>
  );
}

export function TenantSlipsScreen() {
  const insets = useSafeAreaInsets();
  const { property } = useTenantContext();
  const [slip, setSlip] = useState<RentSlip | null>(null);

  if (!property) return null;

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Rent Paid Slips</Text>
        <Text style={styles.headerSub}>{property.name}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <SlipList property={property} onOpen={(s) => setSlip(s)} />
      </ScrollView>
      <Sheet visible={!!slip} title="Official Rent Receipt" onClose={() => setSlip(null)}>
        {slip ? <SlipSheetBody slip={slip} property={property} /> : null}
      </Sheet>
    </Screen>
  );
}

export function TenantDocsScreen() {
  const insets = useSafeAreaInsets();
  const { property, occupant } = useTenantContext();
  const { requestPhone, signOut, showToast } = useApp();

  const [changeOpen, setChangeOpen] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [reason, setReason] = useState('');

  if (!property) return null;

  function submitPhoneChange() {
    if (newPhone.trim().length < 10 || !occupant) {
      showToast('Enter a valid 10-digit new phone number.');
      return;
    }
    requestPhone({
      propertyId: property.id,
      occupantId: occupant.id,
      newPhone: newPhone.trim(),
      reason: reason.trim() || 'Number update requested',
    });
    setNewPhone('');
    setReason('');
    setChangeOpen(false);
    showToast('Phone change request sent to owner for approval.');
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Locked Docs & Profile</Text>
        <Text style={styles.headerSub}>{occupant?.name}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <VaultPanel property={property} />

        <Card style={styles.stack}>
          <Text style={styles.kicker}>Official Login Contact</Text>
          <Text style={styles.bodyText}>Registered Phone: {phoneDisplay(occupant?.phone ?? '')}</Text>
          <Text style={styles.meta}>Number changes require property owner approval.</Text>
          <SecondaryButton label="Request Phone Number Change" onPress={() => setChangeOpen(true)} />
        </Card>

        <SecondaryButton label="Sign Out" onPress={signOut} />
      </ScrollView>

      <Sheet visible={changeOpen} title="Request Phone Number Change" onClose={() => setChangeOpen(false)}>
        <Field label="New 10-Digit Mobile Number" value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" />
        <Field label="Reason" value={reason} onChangeText={setReason} placeholder="e.g. Lost SIM / New connection" />
        <PrimaryButton label="Send Request to Owner" onPress={submitPhoneChange} />
      </Sheet>
    </Screen>
  );
}

export function TenantChatScreen() {
  const insets = useSafeAreaInsets();
  const { property } = useTenantContext();

  if (!property) return null;

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Owner Chat & Issues</Text>
        <Text style={styles.headerSub}>{property.name}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <ChatIssues property={property} />
      </ScrollView>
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
  cardTitle: { color: theme.text, fontSize: 18, fontWeight: '700' },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  bodyText: { color: theme.text, fontSize: 14 },
  bold: { color: theme.text, fontSize: 15, fontWeight: '700' },
  meta: { color: theme.muted, fontSize: 13 },
  totalRow: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 10, marginTop: 4 },
  totalAmount: { color: theme.primary, fontSize: 22, fontWeight: '800' },
  paidText: { color: theme.paid, fontSize: 14, fontWeight: '700' },
});
