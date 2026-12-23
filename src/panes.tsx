import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FileText, Fingerprint, Lock, Send } from 'lucide-react-native';

import { formatINR, formatWhen, maskAadhaar, maskGst, maskPan, phoneDisplay } from './format';
import { shareAgreement, shareRentSlipPdf } from './pdf';
import { statusLabel } from './selectors';
import { useApp } from './store';
import { theme } from './theme';
import type { Property, RentSlip } from './types';
import { Card, EmptyNote, PrimaryButton, Segment, StatusPill } from './ui';
import { useVaultGate } from './vault';

export function ChatIssues({ property }: { property: Property }) {
  const { sendMessage, session } = useApp();
  const [mode, setMode] = useState('chat');
  const [text, setText] = useState('');

  function send() {
    const trimmed = text.trim();
    if (!trimmed) return;
    sendMessage(property.id, trimmed);
    setText('');
  }

  return (
    <View style={styles.stack}>
      <Segment
        value={mode}
        onChange={setMode}
        options={[
          { id: 'chat', label: 'Chat' },
          { id: 'issues', label: 'Issues' },
        ]}
      />
      {mode === 'chat' ? (
        <View style={styles.stack}>
          {property.messages.length === 0 ? <EmptyNote text="No messages yet. Write the first note about rent, EB, or a repair." /> : null}
          {property.messages.map((message) => {
            const mine = session?.role === 'owner' ? message.from === 'owner' : message.from === 'tenant' && message.author === session?.name;
            return (
              <View key={message.id} style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.author, mine && styles.mineText]}>{message.author}</Text>
                <Text style={[styles.body, mine && styles.mineText]}>{message.text}</Text>
                <Text style={[styles.time, mine && styles.mineTime]}>{formatWhen(message.at)}</Text>
              </View>
            );
          })}
          <View style={styles.composer}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Write a message"
              placeholderTextColor={theme.muted}
              style={styles.composerInput}
            />
            <Pressable accessibilityLabel="Send message" onPress={send} style={styles.send}>
              <Send color="#FFFFFF" size={18} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.stack}>
          {property.issues.length === 0 ? <EmptyNote text="No open issues on this property." /> : null}
          {property.issues.map((issue) => (
            <Card key={issue.id}>
              <View style={styles.row}>
                <Text style={styles.cardTitle}>{issue.title}</Text>
                <StatusPill status={issue.status === 'resolved' ? 'paid' : issue.status === 'in-progress' ? 'pending' : 'unpaid'} />
              </View>
              <Text style={styles.meta}>{issue.category} · {issue.raisedBy}</Text>
              <Text style={styles.body}>{issue.detail}</Text>
              <Text style={styles.time}>{formatWhen(issue.at)}</Text>
            </Card>
          ))}
        </View>
      )}
    </View>
  );
}

export function SlipList({ property, onOpen }: { property: Property; onOpen: (slip: RentSlip) => void }) {
  if (property.slips.length === 0) return <EmptyNote text="No rent slips yet for this unit." />;
  return (
    <View style={styles.stack}>
      {property.slips.map((slip) => (
        <Pressable key={slip.id} onPress={() => onOpen(slip)}>
          <Card>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{slip.number}</Text>
              <FileText color={theme.primary} size={18} />
            </View>
            <Text style={styles.body}>{slip.period} · {slip.hra ? 'HRA receipt' : 'Commercial rent receipt'}</Text>
            <Text style={styles.amount}>{formatINR(slip.rent + slip.eb)}</Text>
            <Text style={styles.meta}>Paid {formatWhen(slip.paidAt)}</Text>
          </Card>
        </Pressable>
      ))}
    </View>
  );
}

export function SlipSheetBody({ slip, property }: { slip: RentSlip; property: Property }) {
  const { ledger, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const showPan = ledger.hraPanOnSlips && slip.hra;

  async function onSharePdf() {
    setBusy(true);
    try {
      await shareRentSlipPdf(slip, property, ledger);
      showToast('Rent slip PDF is ready to share.');
    } catch {
      showToast('Could not create the rent slip PDF on this device.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.stack}>
      <Text style={styles.kicker}>{ledger.owner.firm}</Text>
      <Text style={styles.cardTitle}>{slip.hra ? 'HRA rent slip' : 'Rent slip'}</Text>
      <Text style={styles.body}>{slip.number} · {slip.period}</Text>
      <Text style={styles.body}>{property.name}</Text>
      <Text style={styles.meta}>{property.address}</Text>
      <Row label="Rent" value={formatINR(slip.rent)} />
      <Row label="EB" value={formatINR(slip.eb)} />
      <Row label="Total" value={formatINR(slip.rent + slip.eb)} />
      <Row label="Received" value={formatWhen(slip.paidAt)} />
      <Text style={styles.body}>
        {slip.hra
          ? `Received from the household of ${property.occupants.map((occupant) => occupant.name).join(', ')} towards rent of one residential unit.`
          : `Received from ${property.occupants[0]?.name ?? 'the tenant'} towards commercial rent.`}
      </Text>
      <Text style={styles.body}>
        {showPan ? `Owner PAN for HRA: ${ledger.owner.pan}` : slip.hra ? 'Owner PAN is withheld on this HRA slip.' : 'PAN is not printed on commercial slips.'}
      </Text>
      <PrimaryButton
        label={busy ? 'Preparing PDF…' : 'Share Slip as PDF'}
        disabled={busy}
        onPress={() => void onSharePdf()}
      />
    </View>
  );
}

export function VaultPanel({ property, showMarginNote }: { property: Property; showMarginNote?: boolean }) {
  const gate = useVaultGate();
  const { ledger, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const gst = property.gstin;

  async function generate() {
    setBusy(true);
    try {
      await shareAgreement(property, ledger);
      showToast('Agreement PDF is ready to share.');
    } catch {
      showToast('Could not create the agreement PDF on this device.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.stack}>
      <Card>
        <View style={styles.row}>
          <Lock color={gate.unlocked ? theme.paid : theme.primary} size={20} />
          <Text style={styles.cardTitle}>Biometric-Locked Vault</Text>
        </View>
        <Text style={styles.body}>PAN, Aadhaar, and GST stay masked. Unlock with biometrics to open the documents.</Text>
        {gate.unlocked ? (
          <PrimaryButton label="Lock vault" tone="pending" onPress={gate.lock} />
        ) : (
          <PrimaryButton label="Unlock with biometrics" onPress={() => void gate.request()} />
        )}
      </Card>
      {gate.unlocked ? (
        <>
          <Card>
            <Text style={styles.kicker}>Masked identities</Text>
            {property.occupants.map((occupant) => (
              <View key={occupant.id} style={styles.idBlock}>
                <Text style={styles.cardTitle}>{occupant.name}</Text>
                <Text style={styles.body}>PAN {maskPan(occupant.pan)}</Text>
                <Text style={styles.body}>Aadhaar {maskAadhaar(occupant.aadhaar)}</Text>
              </View>
            ))}
            {gst ? <Text style={styles.body}>GST {maskGst(gst)}</Text> : null}
            {property.occupants.length === 0 ? <EmptyNote text="No identity documents until an official contact is added." /> : null}
          </Card>
          {property.docs.map((doc) => (
            <Card key={doc.id}>
              <Text style={styles.cardTitle}>{doc.title}</Text>
              <Text style={styles.body}>{doc.detail}</Text>
            </Card>
          ))}
          <Card>
            <Text style={styles.cardTitle}>E-Stamp agreement</Text>
            {showMarginNote ? (
              <>
                <View style={styles.preview}>
                  <View style={styles.stampBand}>
                    <Text style={styles.stampLabel}>4-inch blank margin for the e-stamp certificate</Text>
                  </View>
                  <Text style={styles.previewBody}>{property.name}</Text>
                </View>
                <Text style={styles.meta}>The PDF keeps a real 4-inch top margin so the stamp certificate is not overwritten.</Text>
              </>
            ) : null}
            <PrimaryButton label={busy ? 'Preparing PDF…' : 'Generate E-Stamp agreement'} disabled={busy} onPress={() => void generate()} />
          </Card>
        </>
      ) : (
        <Card style={styles.locked}>
          <Fingerprint color={theme.primary} size={28} />
          <Text style={styles.body}>Documents stay hidden until this phone confirms it is you.</Text>
        </Card>
      )}
      {gate.sheet}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.meta}>{label}</Text>
      <Text style={styles.body}>{value}</Text>
    </View>
  );
}

export function payStatusCopy(status: Property['status']): string {
  return statusLabel(status);
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '700', flex: 1 },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  body: { color: theme.text, fontSize: 14, lineHeight: 20 },
  meta: { color: theme.muted, fontSize: 13 },
  time: { color: theme.muted, fontSize: 12 },
  amount: { color: theme.primary, fontSize: 18, fontWeight: '700' },
  bubble: { borderRadius: 14, padding: 12, gap: 4 },
  mine: { backgroundColor: theme.primary, alignSelf: 'flex-end', maxWidth: '88%' },
  theirs: { backgroundColor: theme.card, alignSelf: 'flex-start', maxWidth: '88%', borderWidth: 1, borderColor: theme.line },
  mineText: { color: '#FFFFFF' },
  mineTime: { color: '#D6E2F2' },
  author: { fontWeight: '700', color: theme.primary, fontSize: 12 },
  composer: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  composerInput: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.text,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  idBlock: { gap: 2, marginBottom: 8 },
  locked: { alignItems: 'center', gap: 8 },
  preview: { borderWidth: 1, borderColor: theme.line, borderRadius: 12, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  stampBand: { height: 92, backgroundColor: '#EEF2F6', justifyContent: 'flex-end', padding: 10 },
  stampLabel: { color: theme.muted, fontSize: 12 },
  previewBody: { padding: 12, color: theme.text, fontWeight: '700' },
});

export function formatPeople(property: Property): string {
  return property.occupants.map((occupant) => `${occupant.name} (${phoneDisplay(occupant.phone)})`).join(', ');
}

export function moneyLine(label: string, amount: number) {
  return (
    <View style={styles.row}>
      <Text style={styles.body}>{label}</Text>
      <Text style={styles.cardTitle}>{formatINR(amount)}</Text>
    </View>
  );
}
