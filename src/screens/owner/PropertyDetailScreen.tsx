import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { ArrowLeft, UserPlus } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatINR, formatWhen, phoneDisplay } from '../../format';
import { ChatIssues, SlipList, SlipSheetBody, VaultPanel, moneyLine } from '../../panes';
import { kindLabel } from '../../selectors';
import { useApp } from '../../store';
import { theme } from '../../theme';
import type { DashStackParams, DetailTab, RentSlip } from '../../types';
import { Card, EmptyNote, Field, PrimaryButton, Screen, SecondaryButton, Segment, Sheet, StatusPill } from '../../ui';

export function PropertyDetailScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<DashStackParams, 'PropertyDetail'>>();
  const { ledger, markPaid, logEb, addContact, showToast } = useApp();

  const property = ledger.properties.find((p) => p.id === route.params.propertyId);
  const [tab, setTab] = useState<DetailTab>(route.params.tab ?? 'rent');
  const [activeSlip, setActiveSlip] = useState<RentSlip | null>(null);

  const [ebOpen, setEbOpen] = useState(false);
  const [ebUnits, setEbUnits] = useState(property ? String(property.ebUnits || '') : '');
  const [ebRate, setEbRate] = useState(property ? String(property.ebRate || '6.5') : '6.5');

  const [addOccupantOpen, setAddOccupantOpen] = useState(false);
  const [occName, setOccName] = useState('');
  const [occPhone, setOccPhone] = useState('');
  const [occEmail, setOccEmail] = useState('');
  const [occShare, setOccShare] = useState('');

  if (!property) {
    return (
      <Screen>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
            <ArrowLeft color="#FFFFFF" size={22} />
          </Pressable>
          <Text style={styles.headerTitle}>Property Not Found</Text>
        </View>
      </Screen>
    );
  }

  function handleSaveEb() {
    const units = Number(ebUnits) || 0;
    const rate = Number(ebRate) || 0;
    if (units <= 0) {
      showToast('Enter valid EB units.');
      return;
    }
    logEb({ propertyId: property!.id, units, rate });
    setEbOpen(false);
    showToast('Monthly EB bill updated.');
  }

  function handleSaveOccupant() {
    if (!occName.trim() || (!occPhone.trim() && !occEmail.trim())) {
      showToast('Enter name and official phone or email.');
      return;
    }
    addContact({
      propertyId: property!.id,
      name: occName.trim(),
      phone: occPhone.trim(),
      email: occEmail.trim(),
      share: Number(occShare) || property!.rent,
    });
    setOccName('');
    setOccPhone('');
    setOccEmail('');
    setOccShare('');
    setAddOccupantOpen(false);
    showToast('Official contact whitelisted for login.');
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerTop}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={10} style={styles.backBtn}>
            <ArrowLeft color="#FFFFFF" size={22} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {property.name}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {kindLabel(property.kind)} · {property.address}
            </Text>
          </View>
          <StatusPill status={property.status} />
        </View>

        <View style={styles.subTabBar}>
          <Segment
            value={tab}
            onChange={(v) => setTab(v as DetailTab)}
            options={[
              { id: 'rent', label: 'Rent & EB' },
              { id: 'tenant', label: 'Tenant & Adv' },
              { id: 'vault', label: 'Locked Vault' },
              { id: 'chat', label: 'Chat & Issues' },
            ]}
          />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'rent' && (
          <View style={styles.stack}>
            <Card style={styles.stack}>
              <View style={styles.row}>
                <Text style={styles.kicker}>Current Month Bill</Text>
                <StatusPill status={property.status} />
              </View>
              {moneyLine('Monthly Base Rent', property.rent)}
              {moneyLine(`EB Bill (${property.ebUnits} units @ ₹${property.ebRate})`, property.ebAmount)}
              <View style={[styles.row, styles.totalRow]}>
                <Text style={styles.totalLabel}>Total Payable</Text>
                <Text style={styles.totalAmount}>{formatINR(property.rent + property.ebAmount)}</Text>
              </View>

              {property.paidAt ? (
                <Text style={styles.paidNote}>Paid on {formatWhen(property.paidAt)}</Text>
              ) : (
                <Text style={styles.meta}>{property.dueLabel}</Text>
              )}

              <View style={styles.btnGroup}>
                {property.status !== 'paid' && property.status !== 'vacant' ? (
                  <PrimaryButton
                    label="Mark Paid & Generate Slip"
                    tone="paid"
                    onPress={() => {
                      markPaid(property.id);
                      showToast('Marked Paid with timestamp!');
                    }}
                  />
                ) : null}
                <SecondaryButton label="Log / Update EB Bill" onPress={() => setEbOpen(true)} />
              </View>
            </Card>

            <Text style={styles.sectionTitle}>Past Rent Slips</Text>
            <SlipList property={property} onOpen={(slip) => setActiveSlip(slip)} />
          </View>
        )}

        {tab === 'tenant' && (
          <View style={styles.stack}>
            <Card style={styles.stack}>
              <Text style={styles.kicker}>Security Deposit / Advance</Text>
              <Text style={styles.totalAmount}>{formatINR(property.advance)}</Text>
              <Text style={styles.meta}>
                {property.kind === 'shared-home'
                  ? 'Unified Home Unit — all assigned roommates below can log in.'
                  : 'Only the official contact listed below can log into PropAxis.'}
              </Text>
            </Card>

            <View style={styles.row}>
              <Text style={styles.sectionTitle}>
                {property.kind === 'shared-home'
                  ? `Roommates / Occupants (${property.occupants.length})`
                  : 'Whitelisted Tenant'}
              </Text>
              <Pressable style={styles.addChip} onPress={() => setAddOccupantOpen(true)}>
                <UserPlus color={theme.primary} size={15} />
                <Text style={styles.addChipText}>+ Add Person</Text>
              </Pressable>
            </View>

            {property.occupants.length === 0 ? (
              <EmptyNote text="Unit is currently vacant. Tap + Add Person to assign an official tenant phone/email." />
            ) : (
              property.occupants.map((occ, index) => (
                <Card key={occ.id} style={styles.stack}>
                  <View style={styles.row}>
                    <Text style={styles.cardTitle}>
                      {property.kind === 'shared-home' ? `${index + 1}. ` : ''}
                      {occ.name}
                    </Text>
                    <StatusPill status={occ.shareStatus} />
                  </View>
                  <Text style={styles.bodyText}>Phone: {phoneDisplay(occ.phone)}</Text>
                  <Text style={styles.bodyText}>Email: {occ.email}</Text>
                  <Text style={styles.meta}>Advance / Share on record: {formatINR(occ.share)}</Text>
                </Card>
              ))
            )}
          </View>
        )}

        {tab === 'vault' && <VaultPanel property={property} showMarginNote />}

        {tab === 'chat' && <ChatIssues property={property} />}
      </ScrollView>

      <Sheet visible={!!activeSlip} title="Rent Paid Slip" onClose={() => setActiveSlip(null)}>
        {activeSlip ? <SlipSheetBody slip={activeSlip} property={property} /> : null}
      </Sheet>

      <Sheet visible={ebOpen} title="Log Monthly EB Bill" onClose={() => setEbOpen(false)}>
        <Field label="Units Consumed" value={ebUnits} onChangeText={setEbUnits} keyboardType="numeric" placeholder="e.g. 240" />
        <Field label="Rate per Unit (₹)" value={ebRate} onChangeText={setEbRate} keyboardType="numeric" placeholder="e.g. 6.5" />
        <PrimaryButton label="Save EB Bill" onPress={handleSaveEb} />
      </Sheet>

      <Sheet visible={addOccupantOpen} title="Assign Official Tenant / Roommate" onClose={() => setAddOccupantOpen(false)}>
        <Field label="Full Name" value={occName} onChangeText={setOccName} placeholder="e.g. Karthik S" />
        <Field
          label="Official Mobile Number (For Login)"
          value={occPhone}
          onChangeText={setOccPhone}
          keyboardType="phone-pad"
          placeholder="10-digit mobile"
        />
        <Field
          label="Official Email (For Login)"
          value={occEmail}
          onChangeText={setOccEmail}
          autoCapitalize="none"
          placeholder="tenant@email.com"
        />
        <Field
          label="Advance / Contribution Amount (₹)"
          value={occShare}
          onChangeText={setOccShare}
          keyboardType="numeric"
          placeholder="e.g. 25000"
        />
        <PrimaryButton label="Save & Whitelist Contact" onPress={handleSaveOccupant} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: theme.primary, paddingHorizontal: 16, paddingBottom: 14, gap: 12 },
headerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
backBtn: { padding: 4 },
headerText: { flex: 1 },
headerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
headerSub: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
subTabBar: { marginTop: 2 },
body: { padding: 16, paddingBottom: 40, gap: 14 },
stack: { gap: 12 },
row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
cardTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
bodyText: { color: theme.text, fontSize: 14 },
bold: { color: theme.text, fontSize: 14, fontWeight: '700' },
meta: { color: theme.muted, fontSize: 13 },
totalRow: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 10, marginTop: 4 },
totalLabel: { color: theme.text, fontSize: 15, fontWeight: '700' },
totalAmount: { color: theme.primary, fontSize: 20, fontWeight: '800' },
paidNote: { color: theme.paid, fontSize: 13, fontWeight: '600' },
btnGroup: { gap: 8, marginTop: 8 },
addChip: {
flexDirection: 'row',
alignItems: 'center',
gap: 6,
backgroundColor: theme.primarySoft,
paddingHorizontal: 12,
paddingVertical: 6,
borderRadius: 999,
},
addChipText: { color: theme.primary, fontSize: 13, fontWeight: '700' },
});
