import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Archive, Eye, FileText, LogOut, ShieldCheck } from 'lucide-react-native';

import { formatINR, formatWhen, phoneDisplay } from '../../format';
import { ChatIssues, SlipList, SlipSheetBody, moneyLine } from '../../panes';
import { useApp } from '../../store';
import { theme } from '../../theme';
import type { Property, RentSlip } from '../../types';
import { Card, FabMenu, Field, PrimaryButton, Screen, SecondaryButton, Sheet, StatusPill, UpiQr } from '../../ui';
import { useVaultGate } from '../../vault';

const CHAT_ARCHIVE_KEY = '@propaxis_chat_archives';

type ArchivedChatEntry = {
  id: string;
  propertyId: string;
  occupantId: string;
  occupantName: string;
  archivedAt: string;
  messages: Property['messages'];
};

function useTenantContext() {
  const { ledger, session } = useApp();
  const property = ledger.properties.find((p) => p.id === session?.propertyId) ?? ledger.properties[0];
  const occupant = property?.occupants.find((o) => o.id === session?.occupantId) ?? property?.occupants[0];
  return { ledger, session, property, occupant };
}

export function TenantUnitScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, session, property, occupant } = useTenantContext();
  const { submitUtr, addIssue, signOut, showToast } = useApp();
  const gate = useVaultGate();

  const [payOpen, setPayOpen] = useState(false);
  const [utr, setUtr] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueDetail, setIssueDetail] = useState('');
  const [agreementOpen, setAgreementOpen] = useState(false);

  if (!property) return null;

  const propMeta = property as typeof property & {
    renewalDueDate?: string;
    renewalHikeRate?: string;
    agreementDocRef?: string;
  };
  const occMeta = occupant as (typeof occupant & {
    leaseEndDate?: string;
    renewalHikeRate?: string;
    agreementUri?: string;
  }) | undefined;

  const tenantName = session?.name ?? occupant?.name ?? 'Tenant';
  const totalDue = property.rent + property.ebAmount;
  const upiUrl = `upi://pay?pa=${encodeURIComponent(ledger.owner.upi)}&pn=${encodeURIComponent(ledger.owner.name)}&am=${totalDue}&cu=INR`;

  const renewalDate = occMeta?.leaseEndDate ?? propMeta.renewalDueDate ?? '2027-11-30';
  const hikeRate = occMeta?.renewalHikeRate ?? propMeta.renewalHikeRate ?? '5% per annum';
  const agreementRef = occMeta?.agreementUri ?? propMeta.agreementDocRef ?? 'TN-4IN-ESTAMP-SHOP-AGREEMENT.pdf';

  async function openAgreementWithAuth() {
    const ok = await gate.request();
    if (ok) {
      setAgreementOpen(true);
      showToast('Vault unlocked — rental agreement ready.');
    }
  }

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
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.greet}>Hello</Text>
            <Text style={styles.headerTitle}>{tenantName}</Text>
            <Text style={styles.headerSub}>Whitelisted login active · Non-GST owner receipts</Text>
          </View>
          <Pressable accessibilityLabel="Sign out" onPress={signOut} style={styles.signOutBtn} hitSlop={8}>
            <LogOut color="#FFFFFF" size={16} />
            <Text style={styles.signOutText}>Sign Out</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.stack}>
          <Text style={styles.kicker}>Shop Details</Text>
          <Text style={styles.cardTitle}>{property.name}</Text>
          <Text style={styles.bodyText}>Address: {property.address}</Text>
          {property.kind === 'shop' && property.gstin ? (
            <Text style={styles.meta}>Shop GST Ref: {property.gstin}</Text>
          ) : null}
        </Card>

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
          <Text style={styles.kicker}>Security Deposit & Renewal</Text>
          <View style={styles.row}>
            <Text style={styles.bodyText}>Security Deposit Held by Owner</Text>
            <Text style={styles.bold}>{formatINR(property.advance)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.bodyText}>Agreement Renewal Due Date</Text>
            <Text style={styles.bold}>{renewalDate}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.bodyText}>Rent Hike Upon Renewal</Text>
            <Text style={styles.bold}>{hikeRate}</Text>
          </View>

          <SecondaryButton label="Quick View Rental Agreement (Auth)" onPress={() => void openAgreementWithAuth()} />
        </Card>

        {property.kind === 'shared-home' ? (
          <Card style={styles.stack}>
            <Text style={styles.kicker}>Shared Home Unit</Text>
            <Text style={styles.meta}>
              Co-Occupants: {property.occupants.map((o) => o.name).join(', ')}
            </Text>
          </Card>
        ) : null}
      </ScrollView>

      <FabMenu
        actions={[
          {
            label: property.kind === 'shop' ? 'Report Shop Issue' : 'Report Home Issue',
            onPress: () => setIssueOpen(true),
          },
        ]}
      />

      {gate.sheet}

      <Sheet visible={agreementOpen} title="Rental Agreement" onClose={() => setAgreementOpen(false)}>
        <Card style={styles.stack}>
          <View style={styles.row}>
            <ShieldCheck color={theme.primary} size={18} />
            <Text style={styles.bold}>Authenticated Access</Text>
          </View>
          <View style={styles.row}>
            <FileText color={theme.primary} size={16} />
            <Text style={[styles.bodyText, { flex: 1 }]}>{agreementRef}</Text>
          </View>
          <Text style={styles.meta}>Property: {property.name}</Text>
          <Text style={styles.meta}>Renewal Due: {renewalDate} · Hike Rate: {hikeRate}</Text>
          <Text style={styles.meta}>
            Prepared with 4-inch top blank margin on Page 1 for Tamil Nadu Non-Judicial E-Stamp paper.
          </Text>
        </Card>
      </Sheet>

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
        <Text style={styles.headerSub}>{property.name} · Non-GST Receipts</Text>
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
  return <TenantChatScreen />;
}

export function TenantChatScreen() {
  const insets = useSafeAreaInsets();
  const { property, occupant } = useTenantContext();
  const { requestPhone, showToast } = useApp();

  const [changeOpen, setChangeOpen] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState(occupant?.email ?? '');
  const [reason, setReason] = useState('');
  const [archives, setArchives] = useState<ArchivedChatEntry[]>([]);
  const [activeMessages, setActiveMessages] = useState<Property['messages']>(property?.messages ?? []);

  useEffect(() => {
    if (!property) return;
    const currentOccupantId = occupant?.id ?? 'default';
    const tenantKey = `@propaxis_chat_owner_${property.id}`;
    const liveKey = `@propaxis_chat_live_${property.id}`;

    void (async () => {
      try {
        const [rawArchive, rawLastTenant, rawLive] = await Promise.all([
          AsyncStorage.getItem(CHAT_ARCHIVE_KEY),
          AsyncStorage.getItem(tenantKey),
          AsyncStorage.getItem(liveKey),
        ]);

        const existingArchives: ArchivedChatEntry[] = rawArchive ? (JSON.parse(rawArchive) as ArchivedChatEntry[]) : [];
        const baseLive: Property['messages'] = rawLive ? (JSON.parse(rawLive) as Property['messages']) : property.messages;

        if (rawLastTenant && rawLastTenant !== currentOccupantId && baseLive.length > 0) {
          const entry: ArchivedChatEntry = {
            id: `arch-${Date.now()}-${rawLastTenant}`,
            propertyId: property.id,
            occupantId: rawLastTenant,
            occupantName: `Moved Out Tenant (${rawLastTenant})`,
            archivedAt: new Date().toISOString(),
            messages: baseLive,
          };
          const nextArchives = [entry, ...existingArchives];
          await Promise.all([
            AsyncStorage.setItem(CHAT_ARCHIVE_KEY, JSON.stringify(nextArchives)),
            AsyncStorage.setItem(liveKey, JSON.stringify([])),
            AsyncStorage.setItem(tenantKey, currentOccupantId),
          ]);
          setArchives(nextArchives.filter((a) => a.propertyId === property.id));
          setActiveMessages([]);
          showToast('Previous tenant chat archived & reset for new tenant.');
          return;
        }

        await AsyncStorage.setItem(tenantKey, currentOccupantId);
        if (!rawLive && property.messages.length > 0) {
          await AsyncStorage.setItem(liveKey, JSON.stringify(property.messages));
        }
        setArchives(existingArchives.filter((a) => a.propertyId === property.id));
        setActiveMessages(baseLive);
      } catch {
        setActiveMessages(property.messages);
      }
    })();
  }, [property?.id, occupant?.id, occupant?.name]);

  useEffect(() => {
    if (!property) return;
    if (property.messages.length > activeMessages.length) {
      setActiveMessages(property.messages);
      void AsyncStorage.setItem(`@propaxis_chat_live_${property.id}`, JSON.stringify(property.messages)).catch(
        () => undefined
      );
    }
  }, [property?.id, property?.messages.length]);

  if (!property) return null;

  const scopedProperty: Property = {
    ...property,
    messages: activeMessages,
  };

  function submitContactChange() {
    const cleanPhone = newPhone.replace(/\D/g, '').slice(-10);
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!/^\d{10}$/.test(cleanPhone) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showToast('Enter a valid 10-digit phone number or email.');
      return;
    }
    if (!occupant) return;

    requestPhone({
      propertyId: property.id,
      occupantId: occupant.id,
      newPhone: cleanPhone || occupant.phone,
      reason: reason.trim() || (cleanEmail ? `Email update: ${cleanEmail}` : 'Number update requested'),
    });
    setNewPhone('');
    setReason('');
    setChangeOpen(false);
    showToast('Contact change request sent to owner in approvals.');
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Chat & Action</Text>
        <Text style={styles.headerSub}>{property.name}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <ChatIssues property={scopedProperty} />

        <View style={styles.actionGap}>
          <Card style={styles.stack}>
            <View style={styles.row}>
              <Text style={styles.kicker}>Contact Change Action</Text>
              <Eye color={theme.primary} size={16} />
            </View>
            <Text style={styles.bodyText}>Registered Phone: {phoneDisplay(occupant?.phone ?? '')}</Text>
            <Text style={styles.bodyText}>Registered Email: {occupant?.email || 'Not set'}</Text>
            <Text style={styles.meta}>Phone or email changes require owner verification.</Text>
            <SecondaryButton label="Request Phone / Email Change" onPress={() => setChangeOpen(true)} />
          </Card>
        </View>

        {archives.length > 0 ? (
          <View style={[styles.stack, styles.archiveGap]}>
            <View style={styles.row}>
              <Archive color={theme.muted} size={16} />
              <Text style={styles.kicker}>Archived Chats (Moved Out Tenants)</Text>
            </View>
            {archives.map((entry) => (
              <Card key={entry.id} style={styles.stack}>
                <Text style={styles.bold}>
                  Tenant ID: {entry.occupantId} · {entry.occupantName}
                </Text>
                <Text style={styles.meta}>
                  Archived {formatWhen(entry.archivedAt)} · {entry.messages.length} message(s)
                </Text>
                {entry.messages.slice(-2).map((msg) => (
                  <Text key={msg.id} style={styles.meta}>
                    {msg.author}: {msg.text}
                  </Text>
                ))}
              </Card>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <Sheet visible={changeOpen} title="Request Phone / Email Change" onClose={() => setChangeOpen(false)}>
        <Field
          label="New 10-Digit Mobile Number"
          value={newPhone}
          onChangeText={setNewPhone}
          keyboardType="phone-pad"
          placeholder="9840011223"
        />
        <Field
          label="New Email Address (Optional)"
          value={newEmail}
          onChangeText={setNewEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="tenant@email.com"
        />
        <Field label="Reason" value={reason} onChangeText={setReason} placeholder="e.g. Lost SIM / Office email update" />
        <PrimaryButton label="Send Request to Owner" onPress={submitContactChange} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: theme.primary, paddingHorizontal: 18, paddingBottom: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  headerText: { flex: 1 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  signOutText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  greet: { color: '#D6E2F2', fontSize: 12, fontWeight: '600' },
  headerTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  headerSub: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  body: { padding: 16, paddingBottom: 90, gap: 14 },
  stack: { gap: 10 },
  actionGap: { marginTop: 18 },
  archiveGap: { marginTop: 12 },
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
