import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowLeft, ChevronDown, ChevronUp, Eye, EyeOff, Pencil } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatINR, formatWhen, maskAadhaar, maskPan, phoneDisplay } from '../../format';
import { ChatIssues, SlipList, SlipSheetBody, moneyLine } from '../../panes';
import { kindLabel } from '../../selectors';
import { useApp } from '../../store';
import { theme } from '../../theme';
import type { DashStackParams, RentSlip } from '../../types';
import { Card, EmptyNote, Field, PrimaryButton, Screen, Segment, Sheet, StatusPill } from '../../ui';
import { useVaultGate } from '../../vault';

const TENANT_OVERRIDES_KEY = '@propaxis_tenant_overrides';

const RELATIONS = ['S/O', 'D/O', 'W/O', 'H/O'] as const;
type RelationAbbr = (typeof RELATIONS)[number];

type DetailSegmentTab = 'rent' | 'tenant' | 'chat';

type OccupantMeta = {
  id: string;
  name: string;
  phone: string;
  email: string;
  share: number;
  shareStatus: 'paid' | 'pending' | 'unpaid';
  pan?: string;
  aadhaar?: string;
  permanentAddress?: string;
  occupancyStatus?: 'primary' | 'current' | 'out';
  relationAbbr?: RelationAbbr;
  relationName?: string;
  leaseStartDate?: string;
  leaseEndDate?: string;
  stayLabel?: string;
  tenancyMonths?: number;
  movedOutAt?: string;
  agreementUri?: string;
};

function toDdMmYyyy(input?: string): string {
  if (!input) return '—';
  const isoMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

export function PropertyDetailScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<DashStackParams, 'PropertyDetail'>>();
  const { ledger, markPaid, showToast } = useApp();
  const gate = useVaultGate();

  const property = ledger.properties.find((p) => p.id === route.params.propertyId);
  const initialTab: DetailSegmentTab =
    route.params.tab === 'chat' ? 'chat' : route.params.tab === 'tenant' ? 'tenant' : 'rent';

  const [tab, setTab] = useState<DetailSegmentTab>(initialTab);
  const [activeSlip, setActiveSlip] = useState<RentSlip | null>(null);

  const [currentExpanded, setCurrentExpanded] = useState(false);
  const [expandedPastIds, setExpandedPastIds] = useState<Record<string, boolean>>({});
  const [revealed, setRevealed] = useState<{ pan: boolean; aadhaar: boolean; agreement: boolean }>({
    pan: false,
    aadhaar: false,
    agreement: false,
  });

  const [overrideOccupants, setOverrideOccupants] = useState<OccupantMeta[] | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRelationAbbr, setEditRelationAbbr] = useState<RelationAbbr>('S/O');
  const [editRelationName, setEditRelationName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editShare, setEditShare] = useState('');
  const [editLeaseStart, setEditLeaseStart] = useState('');
  const [editLeaseEnd, setEditLeaseEnd] = useState('');
  const [editPan, setEditPan] = useState('');
  const [editAadhaar, setEditAadhaar] = useState('');
  const [relMenuOpen, setRelMenuOpen] = useState(false);

  useEffect(() => {
    if (!property) return;
    void AsyncStorage.getItem(TENANT_OVERRIDES_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as Record<string, { occupants?: OccupantMeta[] }>;
        if (parsed[property.id]?.occupants) {
          setOverrideOccupants(parsed[property.id].occupants ?? null);
        }
      } catch {
        setOverrideOccupants(null);
      }
    });
  }, [property]);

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

  const propMeta = property as typeof property & { agreementUri?: string };
  const occupants = overrideOccupants ?? (property.occupants as unknown as OccupantMeta[]);
  const activeCandidates = occupants.filter((o) => o.occupancyStatus !== 'out');
  const currentTenant = activeCandidates[0] ?? null;
  const pastTenants = [
    ...activeCandidates.slice(1),
    ...occupants.filter((o) => o.occupancyStatus === 'out'),
  ];

  async function toggleReveal(field: 'pan' | 'aadhaar' | 'agreement') {
    if (revealed[field]) {
      setRevealed((prev) => ({ ...prev, [field]: false }));
      return;
    }
    const ok = await gate.request();
    if (ok) {
      setRevealed((prev) => ({ ...prev, [field]: true }));
      showToast('Got it — vault unlocked.');
    }
  }

  function openEditCurrent() {
    if (!currentTenant) return;
    setEditName(currentTenant.name);
    setEditRelationAbbr(currentTenant.relationAbbr ?? 'S/O');
    setEditRelationName(currentTenant.relationName ?? '');
    setEditPhone(currentTenant.phone);
    setEditEmail(currentTenant.email ?? '');
    setEditAddress(currentTenant.permanentAddress ?? property!.address);
    setEditShare(String(currentTenant.share || property!.advance));
    setEditLeaseStart(currentTenant.leaseStartDate ?? '');
    setEditLeaseEnd(currentTenant.leaseEndDate ?? '');
    setEditPan(currentTenant.pan ?? '');
    setEditAadhaar(currentTenant.aadhaar ?? '');
    setRelMenuOpen(false);
    setEditOpen(true);
  }

  async function saveEditedCurrent() {
    if (!currentTenant || !property) return;
    const cleanPhone = editPhone.replace(/\D/g, '').slice(-10);
    if (editName.trim().length < 2 || !/^\d{10}$/.test(cleanPhone)) {
      showToast('Enter valid tenant name and 10-digit phone.');
      return;
    }
    const updatedTenant: OccupantMeta = {
      ...currentTenant,
      name: editName.trim(),
      relationAbbr: editRelationAbbr,
      relationName: editRelationName.trim(),
      phone: cleanPhone,
      email: editEmail.trim().toLowerCase(),
      permanentAddress: editAddress.trim(),
      share: Number(editShare.replace(/,/g, '')) || currentTenant.share,
      leaseStartDate: editLeaseStart.trim() || currentTenant.leaseStartDate,
      leaseEndDate: editLeaseEnd.trim() || currentTenant.leaseEndDate,
      pan: editPan.trim().toUpperCase(),
      aadhaar: editAadhaar.replace(/\D/g, '').slice(0, 12),
    };
    const nextList = occupants.map((o) => (o.id === currentTenant.id ? updatedTenant : o));
    setOverrideOccupants(nextList);

    try {
      const raw = await AsyncStorage.getItem(TENANT_OVERRIDES_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {};
      map[property.id] = { ...(map[property.id] ?? {}), occupants: nextList };
      await AsyncStorage.setItem(TENANT_OVERRIDES_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }

    setEditOpen(false);
    showToast('Current tenant details updated.');
  }

  function togglePastCard(id: string) {
    setExpandedPastIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const relationText = currentTenant?.relationName
    ? `${currentTenant.relationAbbr ?? 'S/O'} ${currentTenant.relationName}`
    : 'Not specified';
  const agreementDocRef = currentTenant?.agreementUri || propMeta.agreementUri || 'TN-4IN-ESTAMP-DEED.pdf';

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
              {kindLabel(property.kind)} → {property.address}
            </Text>
          </View>
          <StatusPill status={property.status} />
        </View>

        <View style={styles.subTabBar}>
          <Segment
            value={tab}
            onChange={(v) => setTab(v as DetailSegmentTab)}
            options={[
              { id: 'rent', label: 'Rent & EB' },
              { id: 'tenant', label: 'Tenant Details' },
              { id: 'chat', label: 'Chat' },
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
              {moneyLine('EB Bill', property.ebAmount)}
              <View style={[styles.row, styles.totalRow]}>
                <Text style={styles.totalLabel}>Total Payable</Text>
                <Text style={styles.totalAmount}>{formatINR(property.rent + property.ebAmount)}</Text>
              </View>

              {property.paidAt ? (
                <Text style={styles.paidNote}>Paid · {formatWhen(property.paidAt)}</Text>
              ) : (
                <Text style={styles.meta}>{property.dueLabel}</Text>
              )}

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
            </Card>

            <Text style={styles.sectionTitle}>Past Rent Slips</Text>
            <SlipList property={property} onOpen={(slip) => setActiveSlip(slip)} />
          </View>
        )}

        {tab === 'tenant' && (
          <View style={styles.stack}>
            <View style={styles.row}>
              <Text style={styles.sectionTitle}>Current Tenant (Max 1)</Text>
              {currentTenant ? (
                <Pressable style={styles.addChip} onPress={openEditCurrent}>
                  <Pencil color={theme.primary} size={14} />
                  <Text style={styles.addChipText}>Edit Current</Text>
                </Pressable>
              ) : null}
            </View>

            {!currentTenant ? (
              <EmptyNote text="No current tenant assigned. Assign from Dashboard." />
            ) : (
              <Card style={styles.stack}>
                <Pressable onPress={() => setCurrentExpanded((v) => !v)} style={styles.expandHeader}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.row}>
                      <Text style={styles.cardTitle}>{currentTenant.name}</Text>
                      <View style={styles.currentBadge}>
                        <Text style={styles.currentBadgeText}>CURRENT</Text>
                      </View>
                    </View>
                    <Text style={styles.meta}>Relation: {relationText}</Text>
                    <Text style={styles.bodyText}>Phone: {phoneDisplay(currentTenant.phone)}</Text>
                    <Text style={styles.bodyText}>
                      Address: {currentTenant.permanentAddress || property.address}
                    </Text>
                  </View>
                  {currentExpanded ? (
                    <ChevronUp color={theme.primary} size={20} />
                  ) : (
                    <ChevronDown color={theme.primary} size={20} />
                  )}
                </Pressable>

                {currentExpanded ? (
                  <View style={styles.expandedBox}>
                    <Text style={styles.bodyText}>Email: {currentTenant.email || 'Not provided'}</Text>
                    <Text style={styles.bodyText}>
                      Advance secured: {formatINR(currentTenant.share || property.advance)}
                    </Text>
                    <Text style={styles.meta}>
                      Lease: {toDdMmYyyy(currentTenant.leaseStartDate)} → {toDdMmYyyy(currentTenant.leaseEndDate)}
                      {currentTenant.tenancyMonths ? ` (${currentTenant.tenancyMonths} mo)` : ''}
                    </Text>

                    <View style={styles.secretRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.secretLabel}>PAN</Text>
                        <Text style={styles.bodyText}>
                          {revealed.pan ? currentTenant.pan || 'Not on file' : maskPan(currentTenant.pan ?? '')}
                        </Text>
                      </View>
                      <Pressable hitSlop={8} onPress={() => void toggleReveal('pan')}>
                        {revealed.pan ? (
                          <EyeOff color={theme.primary} size={18} />
                        ) : (
                          <Eye color={theme.primary} size={18} />
                        )}
                      </Pressable>
                    </View>

                    <View style={styles.secretRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.secretLabel}>Aadhaar</Text>
                        <Text style={styles.bodyText}>
                          {revealed.aadhaar
                            ? currentTenant.aadhaar || 'Not on file'
                            : maskAadhaar(currentTenant.aadhaar ?? '')}
                        </Text>
                      </View>
                      <Pressable hitSlop={8} onPress={() => void toggleReveal('aadhaar')}>
                        {revealed.aadhaar ? (
                          <EyeOff color={theme.primary} size={18} />
                        ) : (
                          <Eye color={theme.primary} size={18} />
                        )}
                      </Pressable>
                    </View>

                    <View style={styles.secretRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.secretLabel}>Agreement (Text &amp; Doc)</Text>
                        <Text style={styles.bodyText}>
                          {revealed.agreement
                            ? `TN 4" E-Stamp Lease · Doc: ${agreementDocRef}`
                            : '••••••••-ESTAMP-AGREEMENT (Locked doc)'}
                        </Text>
                      </View>
                      <Pressable hitSlop={8} onPress={() => void toggleReveal('agreement')}>
                        {revealed.agreement ? (
                          <EyeOff color={theme.primary} size={18} />
                        ) : (
                          <Eye color={theme.primary} size={18} />
                        )}
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.hint}>Tap to expand full details, PAN, Aadhaar &amp; Agreement</Text>
                )}
              </Card>
            )}

            <Text style={styles.sectionTitle}>History of Tenants ({pastTenants.length})</Text>
            {pastTenants.length === 0 ? (
              <EmptyNote text="No moved-out tenants in history yet." />
            ) : (
              pastTenants.map((past) => {
                const isOpen = !!expandedPastIds[past.id];
                const months = past.tenancyMonths ?? 1;
                const yrsText =
                  months >= 12
                    ? `${Math.floor(months / 12)} yr${months % 12 ? ` ${months % 12} mo` : ''}`
                    : `${months} mo`;
                const stayText =
                  past.stayLabel ??
                  `${toDdMmYyyy(past.leaseStartDate)} to ${toDdMmYyyy(past.movedOutAt)} (${yrsText})`;

                return (
                  <Card key={past.id} style={styles.stack}>
                    <Pressable onPress={() => togglePastCard(past.id)} style={styles.expandHeader}>
                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={styles.row}>
                          <Text style={styles.cardTitle}>{past.name}</Text>
                          <View style={styles.outBadge}>
                            <Text style={styles.outBadgeText}>OUT</Text>
                          </View>
                        </View>
                        <Text style={styles.outMeta}>Stayed: {stayText}</Text>
                        <Text style={styles.meta}>Phone: {phoneDisplay(past.phone)}</Text>
                      </View>
                      {isOpen ? (
                        <ChevronUp color={theme.muted} size={20} />
                      ) : (
                        <ChevronDown color={theme.muted} size={20} />
                      )}
                    </Pressable>

                    {isOpen ? (
                      <View style={styles.expandedBox}>
                        <Text style={styles.bodyText}>
                          Relation: {past.relationName ? `${past.relationAbbr ?? 'S/O'} ${past.relationName}` : 'Not specified'}
                        </Text>
                        <Text style={styles.bodyText}>Address: {past.permanentAddress || property.address}</Text>
                        <Text style={styles.bodyText}>Email: {past.email || 'Not provided'}</Text>
                        <Text style={styles.meta}>Advance secured: {formatINR(past.share)}</Text>
                      </View>
                    ) : null}
                  </Card>
                );
              })
            )}
          </View>
        )}

        {tab === 'chat' && <ChatIssues property={property} />}
      </ScrollView>

      {gate.sheet}

      <Sheet visible={!!activeSlip} title="Rent Paid Slip" onClose={() => setActiveSlip(null)}>
        {activeSlip ? <SlipSheetBody slip={activeSlip} property={property} /> : null}
      </Sheet>

      <Sheet visible={editOpen} title="Edit Current Tenant Details" onClose={() => setEditOpen(false)}>
        <Field label="Full Name" value={editName} onChangeText={setEditName} />
        <Text style={styles.fieldLabel}>Relation (S/O, D/O, W/O, H/O)</Text>
        <View style={styles.relationCombo}>
          <Pressable style={styles.relationPick} onPress={() => setRelMenuOpen((v) => !v)}>
            <Text style={styles.bold}>{editRelationAbbr}</Text>
            <ChevronDown color={theme.muted} size={16} />
          </Pressable>
          <TextInput
            value={editRelationName}
            onChangeText={setEditRelationName}
            placeholder="Relation full name"
            placeholderTextColor={theme.muted}
            style={styles.relationInput}
          />
        </View>
        {relMenuOpen ? (
          <View style={styles.dropdownList}>
            {RELATIONS.map((rel) => (
              <Pressable
                key={rel}
                style={styles.dropdownItem}
                onPress={() => {
                  setEditRelationAbbr(rel);
                  setRelMenuOpen(false);
                }}
              >
                <Text style={styles.bodyText}>{rel}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Field label="Mobile Number" value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" />
        <Field label="Email" value={editEmail} onChangeText={setEditEmail} autoCapitalize="none" />
        <Field label="Permanent Address" value={editAddress} onChangeText={setEditAddress} />
        <Field label="Advance secured (₹)" value={editShare} onChangeText={setEditShare} keyboardType="number-pad" />
        <Field label="Lease Start (YYYY-MM-DD)" value={editLeaseStart} onChangeText={setEditLeaseStart} />
        <Field label="Lease End (YYYY-MM-DD)" value={editLeaseEnd} onChangeText={setEditLeaseEnd} />
        <Field label="PAN" value={editPan} onChangeText={setEditPan} autoCapitalize="characters" />
        <Field label="Aadhaar" value={editAadhaar} onChangeText={setEditAadhaar} keyboardType="number-pad" />
        <PrimaryButton label="Save Current Tenant Changes" onPress={() => void saveEditedCurrent()} />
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
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '700', flex: 1 },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  bodyText: { color: theme.text, fontSize: 14 },
  bold: { color: theme.text, fontSize: 14, fontWeight: '700' },
  meta: { color: theme.muted, fontSize: 13 },
  hint: { color: theme.primary, fontSize: 12, fontWeight: '700' },
  outMeta: { color: theme.unpaid, fontSize: 12, fontWeight: '700' },
  totalRow: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 10, marginTop: 4 },
  totalLabel: { color: theme.text, fontSize: 15, fontWeight: '700' },
  totalAmount: { color: theme.primary, fontSize: 20, fontWeight: '800' },
  paidNote: { color: theme.paid, fontSize: 13, fontWeight: '600' },
  expandHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  expandedBox: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 10, gap: 10 },
  secretRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: theme.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.line,
  },
  secretLabel: { color: theme.muted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  addChipText: { color: theme.primary, fontSize: 12, fontWeight: '700' },
  currentBadge: { backgroundColor: theme.primarySoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  currentBadgeText: { color: theme.primary, fontSize: 11, fontWeight: '800' },
  outBadge: { backgroundColor: theme.unpaidSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  outBadgeText: { color: theme.unpaid, fontSize: 11, fontWeight: '800' },
  fieldLabel: { color: theme.text, fontSize: 13, fontWeight: '700', marginTop: 4 },
  relationCombo: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    backgroundColor: theme.background,
    overflow: 'hidden',
  },
  relationPick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRightWidth: 1,
    borderRightColor: theme.line,
    backgroundColor: theme.card,
  },
  relationInput: { flex: 1, paddingHorizontal: 12, paddingVertical: 12, color: theme.text, fontSize: 14 },
  dropdownList: {
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    backgroundColor: theme.card,
    overflow: 'hidden',
  },
  dropdownItem: { paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: theme.line },
});
