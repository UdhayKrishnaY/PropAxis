import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Bell, ChevronDown, ChevronRight, Fingerprint, Pencil, Trash2, Upload, UserCheck, X } from 'lucide-react-native';

import { formatINR, formatWhen, maskAadhaar, maskGst, maskPan, phoneDisplay } from '../../format';
import { displayStatus, kindLabel, ledgerTotals, matchesFilter, rentPosition, type BoardFilter } from '../../selectors';
import { useApp } from '../../store';
import { theme, shadow } from '../../theme';
import type { DashStackParams, Property, PropertyKind } from '../../types';
import { Card, FabMenu, Field, PrimaryButton, SecondaryButton, Sheet, StatusPill } from '../../ui';
import { useVaultGate } from '../../vault';

const MOVED_OUT_KEY = '@propaxis_moved_out_tenants';
const PROP_OVERRIDES_KEY = '@propaxis_property_overrides';
const TENANT_OVERRIDES_KEY = '@propaxis_tenant_overrides';

const FILTERS: { id: BoardFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'shops', label: 'Shops' },
  { id: 'homes', label: 'Homes' },
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'vacant', label: 'Vacant' },
];

const RELATIONS = [
  { abbr: 'S/O', label: 'Son of' },
  { abbr: 'D/O', label: 'Daughter of' },
  { abbr: 'W/O', label: 'Wife of' },
  { abbr: 'H/O', label: 'Husband of' },
] as const;
type RelationOption = (typeof RELATIONS)[number];
const LEASE_MONTH_PRESETS = [6, 11, 12, 24, 36];
const SHARED_COUNT_OPTIONS = [2, 3, 4, 5, 6, 8];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEARS = [2024, 2025, 2026, 2027, 2028, 2029, 2030];

export type MovedOutRecord = {
  id: string;
  propertyId: string;
  propertyName: string;
  tenantName: string;
  phone: string;
  email?: string;
  permanentAddress?: string;
  relationAbbr?: string;
  relationName?: string;
  share?: number;
  leaseStartDate: string;
  movedOutMonth: string;
  movedOutAt: string;
  stayLabel: string;
  tenancyMonths: number;
  lastRent: number;
};

type PropertyPatch = {
  name: string;
  kind: PropertyKind;
  ebNumber: string;
  address: string;
  rent: number;
  advance: number;
  sharedCount?: number;
};

type SharedTenantDraft = {
  name: string;
  relationAbbr: RelationOption['abbr'];
  relationLabel: RelationOption['label'];
  relationName: string;
  phone: string;
  address: string;
  aadhaar: string;
  aadhaarUri: string | null;
};

type AssignPayload = {
  propertyId: string;
  name: string;
  phone: string;
  email: string;
  permanentAddress: string;
  aadhaar: string;
  pan: string;
  panType: 'personal' | 'business';
  securityDeposit: number;
  leaseMonths: number;
  leaseStartDate: string;
  leaseEndDate: string;
  relationAbbr: RelationOption['abbr'];
  relationLabel: RelationOption['label'];
  relationName: string;
  occupancyStatus: 'primary' | 'current';
  agreementUri?: string;
  aadhaarUri?: string;
  panUri?: string;
  generateInitialSlip?: boolean;
  sharedTenants?: SharedTenantDraft[];
};

type StoreExtensions = {
  deleteProperty?: (propertyId: string) => void;
  updateProperty?: (propertyId: string, patch: PropertyPatch) => void;
  moveOutTenant?: (propertyId: string, record: MovedOutRecord) => void;
  assignTenantWithDocs?: (payload: AssignPayload) => void;
};

function ownerGreetingName(rawName: string): string {
  const cleaned = rawName.trim();
  if (/^(mr\.|mrs\.|ms\.)/i.test(cleaned)) return cleaned;
  return `Mr./Mrs. ${cleaned}`;
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDdMmYyyy(input?: string): string {
  if (!input) return '—';
  const isoMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

function addMonthsToIsoDate(isoStart: string, months: number): string {
  const [y, m, d] = isoStart.split('-').map(Number);
  if (!y || !m || !d) return isoStart;
  const end = new Date(y, m - 1 + Math.max(1, months), d - 1);
  return formatIsoDate(end);
}

function calcTenancyMonths(startIso?: string, endIso?: string): number {
  const end = endIso ? new Date(endIso) : new Date();
  const start = startIso ? new Date(startIso) : new Date(end.getFullYear(), end.getMonth() - 11, end.getDate());
  const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  return Math.max(1, months);
}

function formatStayDuration(months: number): string {
  if (months >= 12) {
    const yrs = Math.floor(months / 12);
    const rem = months % 12;
    return rem > 0 ? `${yrs} yr ${rem} mo` : `${yrs} yr`;
  }
  return `${months} mo`;
}

function emptySharedDraft(): SharedTenantDraft {
  return {
    name: '',
    relationAbbr: RELATIONS[0].abbr,
    relationLabel: RELATIONS[0].label,
    relationName: '',
    phone: '',
    address: '',
    aadhaar: '',
    aadhaarUri: null,
  };
}

async function pickDocumentImage(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.8,
  });
  if (res.canceled || !res.assets?.[0]?.uri) return null;
  return res.assets[0].uri;
}

export function DashboardScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<DashStackParams>>();
  const insets = useSafeAreaInsets();
  const app = useApp();
  const { ledger, session, markPaid, showToast, readNotices } = app;
  const ext = app as unknown as StoreExtensions;

  const [filter, setFilter] = useState<BoardFilter>('all');
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [ebOpen, setEbOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);

  const [assignTarget, setAssignTarget] = useState<Property | null>(null);
  const [editTarget, setEditTarget] = useState<Property | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<Property | null>(null);
  const [localDeletedIds, setLocalDeletedIds] = useState<string[]>([]);
  const [movedOutList, setMovedOutList] = useState<MovedOutRecord[]>([]);
  const [propOverrides, setPropOverrides] = useState<Record<string, PropertyPatch>>({});
  const [tenantOverrides, setTenantOverrides] = useState<Record<string, Record<string, unknown>>>({});

  const gate = useVaultGate();
  const totals = ledgerTotals(ledger.properties);
  const unread = ledger.notices.filter((notice) => !notice.read).length;

  useEffect(() => {
    void AsyncStorage.getItem(MOVED_OUT_KEY).then((raw) => {
      if (!raw) return;
      try {
        setMovedOutList(JSON.parse(raw) as MovedOutRecord[]);
      } catch {
        setMovedOutList([]);
      }
    });
    void AsyncStorage.getItem(PROP_OVERRIDES_KEY).then((raw) => {
      if (!raw) return;
      try {
        setPropOverrides(JSON.parse(raw) as Record<string, PropertyPatch>);
      } catch {
        setPropOverrides({});
      }
    });
    void AsyncStorage.getItem(TENANT_OVERRIDES_KEY).then((raw) => {
      if (!raw) return;
      try {
        setTenantOverrides(JSON.parse(raw) as Record<string, Record<string, unknown>>);
      } catch {
        setTenantOverrides({});
      }
    });
  }, []);

  const properties = useMemo(
    () =>
      ledger.properties
        .filter((p) => !localDeletedIds.includes(p.id))
        .map((p) => {
          const patch = propOverrides[p.id];
          const tPatch = tenantOverrides[p.id];
          const occupants = tPatch?.occupants ? (tPatch.occupants as Property['occupants']) : p.occupants;
          return {
            ...p,
            ...(patch ?? {}),
            occupants,
          } as Property;
        }),
    [ledger.properties, localDeletedIds, propOverrides, tenantOverrides]
  );

  const visible = properties.filter((property) => matchesFilter(property, filter));
  const pendingTotal = totals.pending + totals.awaiting;
  const denom = totals.collected + pendingTotal;
  const pct = denom === 0 ? 0 : Math.round((totals.collected / denom) * 100);
  const pctColor = pct >= 70 ? theme.paid : theme.unpaid;

  async function openVault() {
    const ok = await gate.request();
    if (ok) setVaultOpen(true);
  }

  async function handleSavePropertyEdit(propertyId: string, patch: PropertyPatch) {
    ext.updateProperty?.(propertyId, patch);
    const nextOverrides = { ...propOverrides, [propertyId]: patch };
    setPropOverrides(nextOverrides);
    await AsyncStorage.setItem(PROP_OVERRIDES_KEY, JSON.stringify(nextOverrides)).catch(() => undefined);
    setEditTarget(null);
    showToast(`${patch.name} details updated.`);
  }

  async function archiveAndMoveOut(property: Property, assignNewAfter: boolean) {
    const now = new Date();
    const nowIso = now.toISOString();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const propMeta = property as Property & { leaseStartDate?: string };
    const startIso = propMeta.leaseStartDate ?? formatIsoDate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()));
    const tenureMonths = calcTenancyMonths(startIso, nowIso);
    const stayLabel = `${toDdMmYyyy(startIso)} to ${toDdMmYyyy(nowIso)} (${formatStayDuration(tenureMonths)})`;

    const activeOccs = property.occupants.filter(
      (occ) => (occ as unknown as { occupancyStatus?: string }).occupancyStatus !== 'out'
    );

    const newRecords: MovedOutRecord[] = activeOccs.map((occ) => {
      const oMeta = occ as unknown as {
        relationAbbr?: string;
        relationName?: string;
        permanentAddress?: string;
      };
      return {
        id: `mo-${Date.now()}-${occ.id}`,
        propertyId: property.id,
        propertyName: property.name,
        tenantName: occ.name,
        phone: occ.phone,
        email: occ.email,
        permanentAddress: oMeta.permanentAddress,
        relationAbbr: oMeta.relationAbbr,
        relationName: oMeta.relationName,
        share: occ.share,
        leaseStartDate: startIso,
        movedOutMonth: monthKey,
        movedOutAt: nowIso,
        stayLabel,
        tenancyMonths: tenureMonths,
        lastRent: property.rent,
      };
    });

    if (newRecords.length > 0) {
      const updated = [...newRecords, ...movedOutList];
      setMovedOutList(updated);
      await AsyncStorage.setItem(MOVED_OUT_KEY, JSON.stringify(updated)).catch(() => undefined);
      newRecords.forEach((rec) => ext.moveOutTenant?.(property.id, rec));
    }

    const updatedOccupants = property.occupants.map((occ) => ({
      ...occ,
      occupancyStatus: 'out' as const,
      movedOutAt: nowIso,
      stayLabel,
      tenancyMonths: tenureMonths,
    }));

    const nextTenantMap = {
      ...tenantOverrides,
      [property.id]: {
        ...(tenantOverrides[property.id] ?? {}),
        occupants: updatedOccupants,
      },
    };
    setTenantOverrides(nextTenantMap);
    await AsyncStorage.setItem(TENANT_OVERRIDES_KEY, JSON.stringify(nextTenantMap)).catch(() => undefined);

    const propertyWithOutStatus: Property = {
      ...property,
      status: 'vacant',
      occupants: updatedOccupants as unknown as Property['occupants'],
    };

    setReplaceTarget(null);
    if (assignNewAfter) {
      setAssignTarget(propertyWithOutStatus);
      showToast(`Moved to History (${stayLabel}). Assign new CURRENT tenant.`);
    } else if (ext.deleteProperty) {
      ext.deleteProperty(property.id);
      showToast(`${property.name} removed. History kept in Report.`);
    } else {
      setLocalDeletedIds((prev) => [...prev, property.id]);
      showToast(`${property.name} removed. History kept in Report.`);
    }
  }

  async function handleTenantAssigned(property: Property, payload: AssignPayload) {
    if (ext.assignTenantWithDocs) {
      ext.assignTenantWithDocs(payload);
    }

    const existingOut =
      (tenantOverrides[property.id]?.occupants as Record<string, unknown>[] | undefined) ??
      (property.occupants as unknown as Record<string, unknown>[]).filter((o) => o.occupancyStatus === 'out');

    let newOccupants: Record<string, unknown>[];

    if (property.kind === 'shared-home' && payload.sharedTenants && payload.sharedTenants.length > 0) {
      const perPersonShare = Math.round((payload.securityDeposit || property.advance || 0) / payload.sharedTenants.length);
      newOccupants = payload.sharedTenants.map((member, idx) => ({
        id: `occ-${Date.now()}-${idx}`,
        name: member.name,
        phone: member.phone,
        email: '',
        share: perPersonShare,
        shareStatus: 'pending',
        permanentAddress: member.address,
        aadhaar: member.aadhaar,
        aadhaarUri: member.aadhaarUri ?? undefined,
        pan: '',
        relationAbbr: member.relationAbbr,
        relationLabel: member.relationLabel,
        relationName: member.relationName,
        leaseStartDate: payload.leaseStartDate,
        leaseEndDate: payload.leaseEndDate,
        tenancyMonths: payload.leaseMonths,
        occupancyStatus: 'current',
        agreementUri: payload.agreementUri,
      }));
    } else {
      newOccupants = [
        {
          id: `occ-${Date.now()}`,
          name: payload.name,
          phone: payload.phone,
          email: payload.email,
          share: payload.securityDeposit || property.rent,
          shareStatus: 'pending',
          permanentAddress: payload.permanentAddress,
          aadhaar: payload.aadhaar,
          pan: payload.pan,
          panType: payload.panType,
          relationAbbr: payload.relationAbbr,
          relationLabel: payload.relationLabel,
          relationName: payload.relationName,
          leaseStartDate: payload.leaseStartDate,
          leaseEndDate: payload.leaseEndDate,
          tenancyMonths: payload.leaseMonths,
          occupancyStatus: payload.occupancyStatus,
          agreementUri: payload.agreementUri,
          aadhaarUri: payload.aadhaarUri,
          panUri: payload.panUri,
        },
      ];
    }

    const nextOccupants = [...newOccupants, ...existingOut];
    const nextTenantMap = {
      ...tenantOverrides,
      [property.id]: {
        ...(tenantOverrides[property.id] ?? {}),
        occupants: nextOccupants,
      },
    };
    setTenantOverrides(nextTenantMap);
    await AsyncStorage.setItem(TENANT_OVERRIDES_KEY, JSON.stringify(nextTenantMap)).catch(() => undefined);
    setAssignTarget(null);
    showToast(
      property.kind === 'shared-home'
        ? `${newOccupants.length} shared tenants assigned to ${property.name}.`
        : `${payload.name} is now CURRENT tenant for ${property.name}.`
    );
  }

  const displayName = ownerGreetingName(session?.name ?? ledger.owner.name);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerText}>
          <Text style={styles.greet}>Hello</Text>
          <Text style={styles.name}>{displayName}</Text>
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
          {unread > 0 ? (
            <View style={styles.dot}>
              <Text style={styles.dotText}>{unread}</Text>
            </View>
          ) : null}
        </Pressable>
        <Pressable accessibilityLabel="Vault quick access" style={styles.iconBtn} onPress={() => void openVault()}>
          <Fingerprint color="#FFFFFF" size={20} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {session?.sampleBanner ? <SampleBanner /> : null}

        <Card>
          <View style={styles.summaryTop}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.kicker}>Rent Summary</Text>
              <View style={styles.metrics}>
                <Metric label="Collected" value={formatINR(totals.collected)} color={theme.paid} />
                <Metric label="Pending" value={formatINR(pendingTotal)} color={theme.unpaid} />
              </View>
            </View>
            <View style={[styles.pctRing, { borderColor: pctColor }]}>
              <Text style={[styles.pctText, { color: pctColor }]}>{pct}%</Text>
            </View>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${pct}%`, backgroundColor: pctColor }]} />
          </View>
          <Text style={styles.meta}>EB due: {formatINR(totals.ebDue)}</Text>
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
            onEdit={() => setEditTarget(property)}
            onPaid={() => {
              markPaid(property.id);
              showToast(`${property.name} marked paid. Slip saved inside property.`);
            }}
            onRemind={() => {
              const names = property.occupants
                .filter((occupant) => occupant.shareStatus !== 'paid')
                .map((occupant) => occupant.name);
              const who = names.length ? names.join(', ') : 'the tenant';
              showToast(`Reminder sent to ${who}.`);
            }}
            onReplaceOrDelete={() => setReplaceTarget(property)}
            onAssignTenant={() => setAssignTarget(property)}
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
        <Text style={styles.body}>
          Authenticated vault for {phoneDisplay(ledger.owner.phone)}. PAN, GST, Aadhaar, and Rent Agreement stay protected.
        </Text>
        {properties.map((property) => (
          <Card key={property.id}>
            <Text style={styles.cardTitle}>{property.name}</Text>
            {property.occupants.map((occupant) => (
              <View key={occupant.id} style={styles.vaultBlock}>
                <Text style={styles.meta}>
                  {occupant.name} · PAN {maskPan(occupant.pan)} · Aadhaar {maskAadhaar(occupant.aadhaar)}
                </Text>
              </View>
            ))}
            {property.gstin ? <Text style={styles.meta}>Tenant Shop GST Ref: {maskGst(property.gstin)}</Text> : null}
            {property.occupants.length === 0 ? <Text style={styles.meta}>No official contact yet.</Text> : null}
            <SecondaryButton
              label="Open property details"
              onPress={() => {
                setVaultOpen(false);
                navigation.navigate('PropertyDetail', { propertyId: property.id, tab: 'tenant' });
              }}
            />
          </Card>
        ))}
      </Sheet>
      {gate.sheet}

      <AddPropertySheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onCreatedAndAssign={(created) => {
          setAddOpen(false);
          setAssignTarget(created);
        }}
      />

      <EditPropertySheet
        visible={!!editTarget}
        property={editTarget}
        onClose={() => setEditTarget(null)}
        onSave={(patch) => {
          if (editTarget) void handleSavePropertyEdit(editTarget.id, patch);
        }}
      />

      <AssignTenantSheet
        visible={!!assignTarget}
        property={assignTarget}
        onClose={() => setAssignTarget(null)}
        onSave={(payload) => {
          if (assignTarget) void handleTenantAssigned(assignTarget, payload);
        }}
      />

      <Sheet visible={!!replaceTarget} title="Tenant / Property Action" onClose={() => setReplaceTarget(null)}>
        {replaceTarget ? (
          <View style={styles.vaultBlock}>
            <Text style={styles.body}>
              Moving <Text style={styles.bold}>{replaceTarget.name}</Text> tenant out records their exact stay dates &amp;
              duration as <Text style={styles.bold}>OUT</Text> in History of Tenants and Report.
            </Text>
            <PrimaryButton
              label="Move Old Tenant Out & Assign New"
              onPress={() => void archiveAndMoveOut(replaceTarget, true)}
            />
            <SecondaryButton
              label="Archive Tenant & Remove Property"
              onPress={() => void archiveAndMoveOut(replaceTarget, false)}
            />
            <SecondaryButton label="Cancel" onPress={() => setReplaceTarget(null)} />
          </View>
        ) : null}
      </Sheet>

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
      <Pressable onPress={dismissBanner}>
        <Text style={styles.link}>Dismiss</Text>
      </Pressable>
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
  onEdit,
  onPaid,
  onRemind,
  onReplaceOrDelete,
  onAssignTenant,
}: {
  property: Property;
  onOpen: () => void;
  onEdit: () => void;
  onPaid: () => void;
  onRemind: () => void;
  onReplaceOrDelete: () => void;
  onAssignTenant: () => void;
}) {
  const status = displayStatus(property);
  const position = rentPosition(property);
  const accent =
    status === 'paid'
      ? theme.paid
      : status === 'pending'
      ? theme.pending
      : status === 'vacant'
      ? theme.primary
      : theme.unpaid;

  return (
    <View style={styles.property}>
      <View style={[styles.accent, { backgroundColor: accent }]} />
      <View style={styles.propertyBody}>
        <Pressable onPress={onOpen} style={styles.openRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.titleRow}>
              <Text style={styles.cardTitle}>{property.name}</Text>
              <StatusPill status={status} />
              <Pressable hitSlop={8} onPress={onEdit} style={styles.editIconBtn}>
                <Pencil color={theme.primary} size={15} />
              </Pressable>
            </View>
            <Text style={styles.meta}>
              {kindLabel(property.kind)} → {property.address}
            </Text>
            <Text style={styles.rent}>
              {property.status === 'vacant' ? `Asking ${formatINR(property.rent)}` : formatINR(property.rent)}
            </Text>
            {property.kind === 'shared-home' && property.status !== 'vacant' ? (
              <Text style={styles.meta}>
                {formatINR(position.collected)} of {formatINR(property.rent)} collected from co-occupants
              </Text>
            ) : null}
            {status === 'paid' && property.paidAt ? (
              <Text style={styles.paidLine}>Paid · {formatWhen(property.paidAt)}</Text>
            ) : null}
            {property.status !== 'vacant' && property.ebStatus !== 'paid' ? (
              <Text style={styles.ebLine}>
                EB {formatINR(property.ebAmount)} · {property.ebStatus === 'pending' ? 'proof pending' : 'unpaid'}
              </Text>
            ) : null}
          </View>
          <ChevronRight color={theme.muted} size={18} />
        </Pressable>

        {status === 'unpaid' || status === 'pending' ? (
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Mark Paid" tone="paid" onPress={onPaid} />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton label="Remind" onPress={onRemind} />
            </View>
          </View>
        ) : null}

        <View style={styles.metaActions}>
          {property.status === 'vacant' ? (
            <Pressable style={styles.miniAction} onPress={onAssignTenant}>
              <Text style={styles.miniActionText}>Assign Tenant</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.miniDanger} onPress={onReplaceOrDelete}>
              <UserCheck color={theme.primary} size={14} />
              <Text style={styles.miniActionText}>Move Out</Text>
            </Pressable>
          )}
          {property.status === 'vacant' ? (
            <Pressable style={styles.miniDanger} onPress={onReplaceOrDelete}>
              <Trash2 color={theme.unpaid} size={14} />
              <Text style={styles.miniDangerText}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function AddPropertySheet({
  visible,
  onClose,
  onCreatedAndAssign,
}: {
  visible: boolean;
  onClose: () => void;
  onCreatedAndAssign: (created: Property) => void;
}) {
  const { ledger, addProperty } = useApp();
  const [kind, setKind] = useState<PropertyKind>('shop');
  const [sharedCount, setSharedCount] = useState(4);
  const [countMenuOpen, setCountMenuOpen] = useState(false);
  const [name, setName] = useState('');
  const [ebNumber, setEbNumber] = useState('');
  const [address, setAddress] = useState('');
  const [rent, setRent] = useState('');
  const [advance, setAdvance] = useState('');
  const [error, setError] = useState('');

  function save() {
    const rentValue = Number(rent.replace(/,/g, ''));
    const advanceValue = Number(advance.replace(/,/g, '') || '0');
    if (
      name.trim().length < 2 ||
      ebNumber.trim().length < 3 ||
      address.trim().length < 4 ||
      !Number.isFinite(rentValue) ||
      rentValue <= 0
    ) {
      setError('Property type, name, EB number, address, and monthly rent are required.');
      return;
    }

    const beforeIds = new Set(ledger.properties.map((p) => p.id));
    addProperty({
      name: name.trim(),
      kind,
      address: address.trim(),
      rent: rentValue,
      advance: advanceValue,
    });

    const syntheticCreated = {
      ...(ledger.properties[0] ?? ({} as Property)),
      id: `prop-${Date.now()}`,
      name: name.trim(),
      kind,
      address: address.trim(),
      rent: rentValue,
      advance: advanceValue,
      status: 'vacant',
      ebStatus: 'paid',
      ebUnits: 0,
      ebAmount: 0,
      occupants: [],
      slips: [],
      issues: [],
      messages: [],
      ebNumber: ebNumber.trim(),
      ...(kind === 'shared-home' ? { sharedCount } : {}),
    } as Property;

    const newlyAdded = ledger.properties.find((p) => !beforeIds.has(p.id));
    const target = newlyAdded
      ? ({
          ...newlyAdded,
          ebNumber: ebNumber.trim(),
          ...(kind === 'shared-home' ? { sharedCount } : {}),
        } as Property)
      : syntheticCreated;

    setName('');
    setEbNumber('');
    setAddress('');
    setRent('');
    setAdvance('');
    setSharedCount(4);
    setCountMenuOpen(false);
    setError('');
    onCreatedAndAssign(target);
  }

  return (
    <Sheet visible={visible} title="Add Property" onClose={onClose}>
      <Text style={styles.fieldLabel}>Property type</Text>
      <View style={styles.actions}>
        {(['shop', 'home', 'shared-home'] as PropertyKind[]).map((item) => (
          <Pressable
            key={item}
            onPress={() => {
              setKind(item);
              setCountMenuOpen(false);
            }}
            style={[styles.chip, kind === item && styles.chipOn]}
          >
            <Text style={[styles.chipText, kind === item && styles.chipTextOn]}>{kindLabel(item)}</Text>
          </Pressable>
        ))}
      </View>

      {kind === 'shared-home' ? (
        <>
          <Text style={styles.fieldLabel}>How many persons? (Shared Home)</Text>
          <Pressable style={styles.dropdown} onPress={() => setCountMenuOpen((v) => !v)}>
            <Text style={styles.body}>{sharedCount} persons</Text>
            <ChevronDown color={theme.muted} size={18} />
          </Pressable>
          {countMenuOpen ? (
            <View style={styles.dropdownList}>
              {SHARED_COUNT_OPTIONS.map((count) => (
                <Pressable
                  key={count}
                  style={styles.dropdownItem}
                  onPress={() => {
                    setSharedCount(count);
                    setCountMenuOpen(false);
                  }}
                >
                  <Text style={[styles.body, sharedCount === count && styles.link]}>{count} persons</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <Field label="Property name" value={name} onChangeText={setName} placeholder="Annapoorna Provisions / 12C" />
      <Field label="EB number (Consumer No.)" value={ebNumber} onChangeText={setEbNumber} placeholder="09-123-456-789" />
      <Field label="Address" value={address} onChangeText={setAddress} placeholder="Street, area, Chennai" />
      <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="number-pad" placeholder="28000" />
      <Field
        label="Advance secured (₹)"
        value={advance}
        onChangeText={setAdvance}
        keyboardType="number-pad"
        placeholder="56000"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        label={kind === 'shared-home' ? `Save & Assign ${sharedCount} Tenants` : 'Save & Assign Tenant'}
        onPress={save}
      />
    </Sheet>
  );
}

function EditPropertySheet({
  visible,
  property,
  onClose,
  onSave,
}: {
  visible: boolean;
  property: Property | null;
  onClose: () => void;
  onSave: (patch: PropertyPatch) => void;
}) {
  const propWithEb = property as (Property & { ebNumber?: string; sharedCount?: number }) | null;
  const [kind, setKind] = useState<PropertyKind>('shop');
  const [name, setName] = useState('');
  const [ebNumber, setEbNumber] = useState('');
  const [address, setAddress] = useState('');
  const [rent, setRent] = useState('');
  const [advance, setAdvance] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (propWithEb) {
      setKind(propWithEb.kind);
      setName(propWithEb.name);
      setEbNumber(propWithEb.ebNumber ?? '');
      setAddress(propWithEb.address);
      setRent(String(propWithEb.rent));
      setAdvance(String(propWithEb.advance));
      setError('');
    }
  }, [propWithEb]);

  if (!property) return null;

  function submit() {
    const rentVal = Number(rent.replace(/,/g, ''));
    const advVal = Number(advance.replace(/,/g, '') || '0');
    if (name.trim().length < 2 || address.trim().length < 4 || !Number.isFinite(rentVal) || rentVal <= 0) {
      setError('Enter valid property name, address, and rent.');
      return;
    }
    onSave({
      kind,
      name: name.trim(),
      ebNumber: ebNumber.trim(),
      address: address.trim(),
      rent: rentVal,
      advance: advVal,
    });
  }

  return (
    <Sheet visible={visible} title="Edit Property Details" onClose={onClose}>
      <Text style={styles.fieldLabel}>Property type</Text>
      <View style={styles.actions}>
        {(['shop', 'home', 'shared-home'] as PropertyKind[]).map((item) => (
          <Pressable key={item} onPress={() => setKind(item)} style={[styles.chip, kind === item && styles.chipOn]}>
            <Text style={[styles.chipText, kind === item && styles.chipTextOn]}>{kindLabel(item)}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Shop / Property name" value={name} onChangeText={setName} />
      <Field label="EB number" value={ebNumber} onChangeText={setEbNumber} placeholder="09-123-456-789" />
      <Field label="Address" value={address} onChangeText={setAddress} />
      <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="number-pad" />
      <Field label="Advance secured (₹)" value={advance} onChangeText={setAdvance} keyboardType="number-pad" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label="Update Property" onPress={submit} />
    </Sheet>
  );
}

function AssignTenantSheet({
  visible,
  property,
  onClose,
  onSave,
}: {
  visible: boolean;
  property: Property | null;
  onClose: () => void;
  onSave: (payload: AssignPayload) => void;
}) {
  const app = useApp();
  const isShared = property?.kind === 'shared-home';
  const isShop = property?.kind === 'shop';
  const propSharedCount = (property as (Property & { sharedCount?: number }) | null)?.sharedCount ?? 4;

  // Single-tenant state (Shop & Home)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [panType, setPanType] = useState<'personal' | 'business'>('personal');
  const [pan, setPan] = useState('');
  const [relation, setRelation] = useState<RelationOption>(RELATIONS[0]);
  const [relationName, setRelationName] = useState('');
  const [relationMenuOpen, setRelationMenuOpen] = useState(false);
  const [aadhaarUri, setAadhaarUri] = useState<string | null>(null);
  const [panUri, setPanUri] = useState<string | null>(null);

  // Shared-home state (N tenants)
  const [sharedDrafts, setSharedDrafts] = useState<SharedTenantDraft[]>([]);
  const [openRelIdx, setOpenRelIdx] = useState<number | null>(null);

  // Common lease & docs state
  const [deposit, setDeposit] = useState('');
  const [leaseMonths, setLeaseMonths] = useState(11);
  const [leaseStartDate, setLeaseStartDate] = useState(() => formatIsoDate(new Date()));
  const [leaseEndOverride, setLeaseEndOverride] = useState<string | null>(null);
  const [agreementUri, setAgreementUri] = useState<string | null>(null);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<'start' | 'end'>('start');
  const initialDate = new Date();
  const [calDay, setCalDay] = useState(initialDate.getDate());
  const [calMonth, setCalMonth] = useState(initialDate.getMonth());
  const [calYear, setCalYear] = useState(initialDate.getFullYear());
  const [error, setError] = useState('');

  useEffect(() => {
    if (property) {
      const now = new Date();
      setDeposit(property.advance ? String(property.advance) : '');
      setPanType(property.kind === 'shop' ? 'business' : 'personal');
      setLeaseMonths(11);
      setLeaseStartDate(formatIsoDate(now));
      setLeaseEndOverride(null);
      setRelation(RELATIONS[0]);
      setRelationName('');
      setEmail('');
      setCalDay(now.getDate());
      setCalMonth(now.getMonth());
      setCalYear(now.getFullYear());
      setAgreementUri(null);
      setAadhaarUri(null);
      setPanUri(null);
      setOpenRelIdx(null);
      setError('');
      if (property.kind === 'shared-home') {
        const count = (property as Property & { sharedCount?: number }).sharedCount ?? 4;
        setSharedDrafts(Array.from({ length: count }, () => emptySharedDraft()));
      } else {
        setSharedDrafts([]);
      }
    }
  }, [property]);

  const computedEndDate = useMemo(
    () => addMonthsToIsoDate(leaseStartDate, leaseMonths),
    [leaseStartDate, leaseMonths]
  );
  const leaseEndDate = leaseEndOverride ?? computedEndDate;

  const daysInMonth = useMemo(() => new Date(calYear, calMonth + 1, 0).getDate(), [calYear, calMonth]);

  if (!property) return null;

  function updateSharedDraft(index: number, patch: Partial<SharedTenantDraft>) {
    setSharedDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function openCalendar(which: 'start' | 'end') {
    const source = which === 'start' ? leaseStartDate : leaseEndDate;
    const [y, m, d] = source.split('-').map(Number);
    setCalYear(y || new Date().getFullYear());
    setCalMonth((m || 1) - 1);
    setCalDay(d || 1);
    setCalendarTarget(which);
    setCalendarOpen(true);
  }

  function applyCalendarDate() {
    const safeDay = Math.min(calDay, daysInMonth);
    const iso = formatIsoDate(new Date(calYear, calMonth, safeDay));
    if (calendarTarget === 'start') {
      setLeaseStartDate(iso);
      setLeaseEndOverride(null);
    } else {
      setLeaseEndOverride(iso);
    }
    setCalendarOpen(false);
  }

  async function uploadDoc(kind: 'agreement' | 'aadhaar' | 'pan', sharedIndex?: number) {
    const uri = await pickDocumentImage();
    if (!uri) {
      app.showToast('Allow photo access to upload documents.');
      return;
    }
    if (kind === 'agreement') setAgreementUri(uri);
    if (kind === 'pan') setPanUri(uri);
    if (kind === 'aadhaar') {
      if (typeof sharedIndex === 'number') {
        updateSharedDraft(sharedIndex, { aadhaarUri: uri });
      } else {
        setAadhaarUri(uri);
      }
    }
    app.showToast(`${kind.toUpperCase()} uploaded.`);
  }

  function saveTenant() {
    const depositValue = Number(deposit.replace(/,/g, '') || '0');

    if (isShared) {
      for (let i = 0; i < sharedDrafts.length; i += 1) {
        const d = sharedDrafts[i];
        const cleanPhone = d.phone.replace(/\D/g, '').slice(-10);
        const cleanAadhaar = d.aadhaar.replace(/\D/g, '');
        if (d.name.trim().length < 2) {
          setError(`Tenant ${i + 1}: enter full name.`);
          return;
        }
        if (d.relationName.trim().length < 2) {
          setError(`Tenant ${i + 1}: enter ${d.relationAbbr}'s name.`);
          return;
        }
        if (!/^\d{10}$/.test(cleanPhone)) {
          setError(`Tenant ${i + 1}: enter valid 10-digit phone number.`);
          return;
        }
        if (d.address.trim().length < 6) {
          setError(`Tenant ${i + 1}: enter permanent address.`);
          return;
        }
        if (!/^\d{12}$/.test(cleanAadhaar)) {
          setError(`Tenant ${i + 1}: enter valid 12-digit Aadhaar number.`);
          return;
        }
      }

      const first = sharedDrafts[0];
      onSave({
        propertyId: property!.id,
        name: first?.name.trim() ?? 'Shared Tenant',
        phone: (first?.phone ?? '').replace(/\D/g, '').slice(-10),
        email: '',
        permanentAddress: first?.address.trim() ?? '',
        aadhaar: (first?.aadhaar ?? '').replace(/\D/g, ''),
        pan: '',
        panType: 'personal',
        securityDeposit: depositValue,
        leaseMonths,
        leaseStartDate,
        leaseEndDate,
        relationAbbr: first?.relationAbbr ?? RELATIONS[0].abbr,
        relationLabel: first?.relationLabel ?? RELATIONS[0].label,
        relationName: first?.relationName.trim() ?? '',
        occupancyStatus: 'current',
        agreementUri: agreementUri ?? undefined,
        generateInitialSlip: true,
        sharedTenants: sharedDrafts.map((d) => ({
          ...d,
          name: d.name.trim(),
          relationName: d.relationName.trim(),
          phone: d.phone.replace(/\D/g, '').slice(-10),
          address: d.address.trim(),
          aadhaar: d.aadhaar.replace(/\D/g, ''),
        })),
      });
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanAadhaar = aadhaar.replace(/\D/g, '');
    const cleanPan = pan.trim().toUpperCase();
    const effectivePanType: 'personal' | 'business' = isShop ? panType : 'personal';

    if (name.trim().length < 2) {
      setError('Enter tenant full name.');
      return;
    }
    if (relationName.trim().length < 2) {
      setError(`Enter ${relation.abbr}'s full name in the relation box.`);
      return;
    }
    if (!/^\d{10}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (permanentAddress.trim().length < 6) {
      setError('Enter permanent address as per Aadhaar.');
      return;
    }
    if (!/^\d{12}$/.test(cleanAadhaar)) {
      setError('Enter a valid 12-digit Aadhaar number.');
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      setError(`Enter a valid 10-character ${effectivePanType === 'business' ? 'Business' : 'Personal'} PAN.`);
      return;
    }

    onSave({
      propertyId: property!.id,
      name: name.trim(),
      phone: cleanPhone,
      email: email.trim().toLowerCase(),
      permanentAddress: permanentAddress.trim(),
      aadhaar: cleanAadhaar,
      pan: cleanPan,
      panType: effectivePanType,
      securityDeposit: depositValue,
      leaseMonths,
      leaseStartDate,
      leaseEndDate,
      relationAbbr: relation.abbr,
      relationLabel: relation.label,
      relationName: relationName.trim(),
      occupancyStatus: 'primary',
      agreementUri: agreementUri ?? undefined,
      aadhaarUri: aadhaarUri ?? undefined,
      panUri: panUri ?? undefined,
      generateInitialSlip: true,
    });
  }

  return (
    <Sheet
      visible={visible}
      title={isShared ? `Assign ${propSharedCount} Tenants · ${property.name}` : `Assign Tenant · ${property.name}`}
      onClose={onClose}
    >
      {isShared ? (
        <>
          <Text style={styles.meta}>
            Shared Home unit: enter each tenant&apos;s personal details below, then the common advance, lease period &amp;
            agreement deed.
          </Text>

          {sharedDrafts.map((draft, idx) => (
            <View key={`shared-${idx}`} style={styles.sharedCard}>
              <Text style={styles.kicker}>Tenant {idx + 1}</Text>
              <Field
                label="Tenant full name"
                value={draft.name}
                onChangeText={(t) => updateSharedDraft(idx, { name: t })}
                placeholder={`Roommate ${idx + 1} name`}
              />

              <Text style={styles.fieldLabel}>Relation (pop-down + name)</Text>
              <View style={styles.relationCombo}>
                <Pressable
                  style={styles.relationPick}
                  onPress={() => setOpenRelIdx((cur) => (cur === idx ? null : idx))}
                >
                  <Text style={styles.bold}>{draft.relationAbbr}</Text>
                  <ChevronDown color={theme.muted} size={16} />
                </Pressable>
                <TextInput
                  value={draft.relationName}
                  onChangeText={(t) => updateSharedDraft(idx, { relationName: t })}
                  placeholder={`${draft.relationLabel} name`}
                  placeholderTextColor={theme.muted}
                  style={styles.relationInput}
                />
              </View>
              {openRelIdx === idx ? (
                <View style={styles.dropdownList}>
                  {RELATIONS.map((rel) => (
                    <Pressable
                      key={rel.abbr}
                      style={styles.dropdownItem}
                      onPress={() => {
                        updateSharedDraft(idx, { relationAbbr: rel.abbr, relationLabel: rel.label });
                        setOpenRelIdx(null);
                      }}
                    >
                      <Text style={[styles.body, draft.relationAbbr === rel.abbr && styles.link]}>
                        {rel.abbr} — {rel.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Field
                label="Phone number"
                value={draft.phone}
                onChangeText={(t) => updateSharedDraft(idx, { phone: t })}
                keyboardType="phone-pad"
                placeholder="10-digit mobile"
              />
              <Field
                label="Address"
                value={draft.address}
                onChangeText={(t) => updateSharedDraft(idx, { address: t })}
                placeholder="Permanent address as per Aadhaar"
              />

              <Text style={styles.fieldLabel}>Aadhaar number + upload</Text>
              <View style={styles.inlineDocRow}>
                <TextInput
                  value={draft.aadhaar}
                  onChangeText={(t) => updateSharedDraft(idx, { aadhaar: t.replace(/\D/g, '').slice(0, 12) })}
                  keyboardType="number-pad"
                  placeholder="12-digit Aadhaar"
                  placeholderTextColor={theme.muted}
                  style={styles.inlineInput}
                />
                <Pressable style={styles.inlineUploadBtn} onPress={() => void uploadDoc('aadhaar', idx)}>
                  <Upload color={theme.primary} size={15} />
                  <Text style={styles.inlineUploadText}>{draft.aadhaarUri ? 'Saved' : 'Upload'}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </>
      ) : (
        <>
          <Text style={styles.meta}>
            Contact uniqueness is per-property. Newly assigned tenant is marked PRIMARY.
          </Text>

          <Field label="Tenant full name" value={name} onChangeText={setName} placeholder="Senthil Kumar" />

          <Text style={styles.fieldLabel}>Tenant relation (pop-down + name)</Text>
          <View style={styles.relationCombo}>
            <Pressable style={styles.relationPick} onPress={() => setRelationMenuOpen((v) => !v)}>
              <Text style={styles.bold}>{relation.abbr}</Text>
              <ChevronDown color={theme.muted} size={16} />
            </Pressable>
            <TextInput
              value={relationName}
              onChangeText={setRelationName}
              placeholder={`${relation.label} name`}
              placeholderTextColor={theme.muted}
              style={styles.relationInput}
            />
          </View>
          {relationMenuOpen ? (
            <View style={styles.dropdownList}>
              {RELATIONS.map((rel) => (
                <Pressable
                  key={rel.abbr}
                  style={styles.dropdownItem}
                  onPress={() => {
                    setRelation(rel);
                    setRelationMenuOpen(false);
                  }}
                >
                  <Text style={[styles.body, relation.abbr === rel.abbr && styles.link]}>
                    {rel.abbr} — {rel.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Field
            label="Mobile number"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="9840011223"
          />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="tenant@email.com"
          />
          <Field
            label="Permanent address (as per Aadhaar)"
            value={permanentAddress}
            onChangeText={setPermanentAddress}
            placeholder="Door no, street, village/city, PIN"
          />

          <Text style={styles.fieldLabel}>Aadhaar number + upload</Text>
          <View style={styles.inlineDocRow}>
            <TextInput
              value={aadhaar}
              onChangeText={(t) => setAadhaar(t.replace(/\D/g, '').slice(0, 12))}
              keyboardType="number-pad"
              placeholder="12-digit Aadhaar"
              placeholderTextColor={theme.muted}
              style={styles.inlineInput}
            />
            <Pressable style={styles.inlineUploadBtn} onPress={() => void uploadDoc('aadhaar')}>
              <Upload color={theme.primary} size={15} />
              <Text style={styles.inlineUploadText}>{aadhaarUri ? 'Saved' : 'Upload'}</Text>
            </Pressable>
          </View>

          {isShop ? (
            <>
              <Text style={styles.fieldLabel}>PAN type</Text>
              <View style={styles.actions}>
                {(['personal', 'business'] as const).map((type) => (
                  <Pressable
                    key={type}
                    onPress={() => setPanType(type)}
                    style={[styles.chip, panType === type && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, panType === type && styles.chipTextOn]}>
                      {type === 'personal' ? 'Personal PAN' : 'Business PAN'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          <Text style={styles.fieldLabel}>
            {isShop && panType === 'business' ? 'Business PAN + upload' : 'Personal PAN + upload'}
          </Text>
          <View style={styles.inlineDocRow}>
            <TextInput
              value={pan}
              onChangeText={(t) => setPan(t.toUpperCase().slice(0, 10))}
              autoCapitalize="characters"
              placeholder="ABCDE1234F"
              placeholderTextColor={theme.muted}
              style={styles.inlineInput}
            />
            <Pressable style={styles.inlineUploadBtn} onPress={() => void uploadDoc('pan')}>
              <Upload color={theme.primary} size={15} />
              <Text style={styles.inlineUploadText}>{panUri ? 'Saved' : 'Upload'}</Text>
            </Pressable>
          </View>
        </>
      )}

      <Field
        label={isShared ? 'Common advance secured (₹)' : 'Advance secured (₹)'}
        value={deposit}
        onChangeText={setDeposit}
        keyboardType="number-pad"
        placeholder={String(property.advance || property.rent * 2)}
      />

      <Text style={styles.fieldLabel}>Lease period (months, default 11)</Text>
      <View style={styles.filters}>
        {LEASE_MONTH_PRESETS.map((m) => (
          <Pressable
            key={m}
            onPress={() => {
              setLeaseMonths(m);
              setLeaseEndOverride(null);
            }}
            style={[styles.chip, leaseMonths === m && styles.chipOn]}
          >
            <Text style={[styles.chipText, leaseMonths === m && styles.chipTextOn]}>{m}m</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.leaseDatesRow}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.fieldLabel}>Lease start</Text>
          <Pressable style={styles.dateBtn} onPress={() => openCalendar('start')}>
            <Text style={styles.dateBtnText}>{toDdMmYyyy(leaseStartDate)}</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.fieldLabel}>Lease end</Text>
          <Pressable style={styles.dateReadonly} onPress={() => openCalendar('end')}>
            <Text style={styles.body}>{toDdMmYyyy(leaseEndDate)}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable style={styles.uploadBtn} onPress={() => void uploadDoc('agreement')}>
        <Upload color={theme.primary} size={16} />
        <Text style={styles.uploadText}>
          {agreementUri ? 'Agreement Deed uploaded (TN E-Stamp)' : 'Upload Agreement Deed'}
        </Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        label={isShared ? `Save ${sharedDrafts.length} Tenants & Docs` : 'Save Tenant & Vault Docs'}
        onPress={saveTenant}
      />

      <Modal visible={calendarOpen} transparent animationType="fade" onRequestClose={() => setCalendarOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {calendarTarget === 'start' ? 'Lease Start Date' : 'Lease End Date'}
              </Text>
              <Pressable onPress={() => setCalendarOpen(false)}>
                <X color={theme.text} size={20} />
              </Pressable>
            </View>

            <Text style={styles.fieldLabel}>Year</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {YEARS.map((yr) => (
                <Pressable
                  key={yr}
                  style={[styles.dayChip, calYear === yr && styles.chipOn]}
                  onPress={() => setCalYear(yr)}
                >
                  <Text style={[styles.dayText, calYear === yr && styles.chipTextOn]}>{yr}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.fieldLabel}>Month</Text>
            <View style={styles.dayGrid}>
              {MONTHS.map((mName, idx) => (
                <Pressable
                  key={mName}
                  style={[styles.dayChip, calMonth === idx && styles.chipOn]}
                  onPress={() => setCalMonth(idx)}
                >
                  <Text style={[styles.dayText, calMonth === idx && styles.chipTextOn]}>{mName}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Day</Text>
            <View style={styles.dayGrid}>
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((dNum) => (
                <Pressable
                  key={dNum}
                  style={[styles.dayChip, calDay === dNum && styles.chipOn]}
                  onPress={() => setCalDay(dNum)}
                >
                  <Text style={[styles.dayText, calDay === dNum && styles.chipTextOn]}>{dNum}</Text>
                </Pressable>
              ))}
            </View>

            <PrimaryButton label="Confirm Date" onPress={applyCalendarDate} />
          </View>
        </View>
      </Modal>
    </Sheet>
  );
}

function EbSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { ledger, logEb, showToast } = useApp();
  const billable = ledger.properties.filter((property) => property.status !== 'vacant');
  const [propertyId, setPropertyId] = useState(billable[0]?.id ?? '');
  const selected = billable.find((property) => property.id === propertyId) ?? billable[0];
  const [ebAmount, setEbAmount] = useState('');
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function pickProof() {
    const uri = await pickDocumentImage();
    if (!uri) {
      showToast('Allow photo access to upload EB payment proof.');
      return;
    }
    setProofUri(uri);
    showToast('EB payment proof attached.');
  }

  function save() {
    const amt = Number(ebAmount.replace(/,/g, ''));
    if (!selected || !Number.isFinite(amt) || amt <= 0) {
      setError('Choose a property and enter the EB bill amount.');
      return;
    }
    logEb({ propertyId: selected.id, units: amt, rate: 1 });
    showToast(`EB bill of ${formatINR(amt)} logged for ${selected.name}${proofUri ? ' (proof attached).' : '.'}`);
    setEbAmount('');
    setProofUri(null);
    setError('');
    onClose();
  }

  return (
    <Sheet visible={visible} title="Log EB Bill" onClose={onClose}>
      {billable.map((property) => (
        <Pressable
          key={property.id}
          onPress={() => setPropertyId(property.id)}
          style={[styles.choice, property.id === selected?.id && styles.choiceOn]}
        >
          <Text style={styles.body}>{property.name}</Text>
        </Pressable>
      ))}
      <Field label="EB Amount (₹)" value={ebAmount} onChangeText={setEbAmount} keyboardType="number-pad" placeholder="e.g. 1450" />
      <Pressable style={styles.uploadBtn} onPress={() => void pickProof()}>
        <Upload color={theme.primary} size={16} />
        <Text style={styles.uploadText}>{proofUri ? 'Payment proof uploaded' : 'Upload Payment Proof (from device)'}</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label="Save EB Bill" onPress={save} />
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
    showToast('Expense added to Report.');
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
          <Pressable
            key={name}
            onPress={() => setPropertyName(name)}
            style={[styles.chip, propertyName === name && styles.chipOn]}
          >
            <Text style={[styles.chipText, propertyName === name && styles.chipTextOn]}>{name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Field label="Note" value={note} onChangeText={setNote} placeholder="What was this for?" />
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
  header: {
    backgroundColor: theme.primary,
    paddingHorizontal: 16,
    paddingBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerText: { flex: 1 },
  greet: { color: '#D6E2F2', fontSize: 13 },
  name: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.unpaid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dotText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  content: { padding: 16, gap: 12, paddingBottom: 110 },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metrics: { flexDirection: 'row', gap: 12 },
  metric: { flex: 1, gap: 2 },
  metricValue: { fontSize: 18, fontWeight: '800' },
  pctRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.background,
  },
  pctText: { fontSize: 14, fontWeight: '800' },
  track: { height: 8, borderRadius: 8, backgroundColor: theme.background, marginTop: 12, overflow: 'hidden' },
  fill: { height: 8 },
  meta: { color: theme.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
  filters: { gap: 8, paddingVertical: 2, flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
  },
  chipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { color: theme.text, fontWeight: '700' },
  chipTextOn: { color: '#FFFFFF' },
  property: { flexDirection: 'row', backgroundColor: theme.card, borderRadius: 16, overflow: 'hidden', ...shadow },
  accent: { width: 6 },
  propertyBody: { flex: 1, padding: 14, gap: 10 },
  openRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, alignItems: 'center' },
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '800', flex: 1 },
  editIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rent: { color: theme.text, fontSize: 18, fontWeight: '800' },
  paidLine: { color: theme.paid, fontWeight: '700' },
  ebLine: { color: theme.pending, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  metaActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  miniAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: theme.primarySoft,
  },
  miniActionText: { color: theme.primary, fontSize: 12, fontWeight: '700' },
  miniDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: theme.unpaidSoft,
  },
  miniDangerText: { color: theme.unpaid, fontSize: 12, fontWeight: '700' },
  body: { color: theme.text, fontSize: 14, lineHeight: 20 },
  bold: { color: theme.text, fontWeight: '700' },
  banner: { gap: 8, backgroundColor: theme.primarySoft },
  link: { color: theme.primary, fontWeight: '800' },
  error: { color: theme.unpaid, fontWeight: '700' },
  choice: { borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, backgroundColor: theme.background },
  choiceOn: { borderColor: theme.primary, backgroundColor: theme.primarySoft },
  vaultBlock: { gap: 8 },
  sharedCard: {
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 14,
    padding: 12,
    gap: 8,
    backgroundColor: theme.card,
  },
  fieldLabel: { color: theme.text, fontSize: 13, fontWeight: '700', marginTop: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  dropdown: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: theme.background,
  },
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
  inlineDocRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  inlineInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: theme.text,
    backgroundColor: theme.background,
    fontSize: 14,
  },
  inlineUploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 11,
    backgroundColor: theme.primarySoft,
  },
  inlineUploadText: { color: theme.primary, fontSize: 12, fontWeight: '700' },
  leaseDatesRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  dateBtn: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: theme.primarySoft,
    alignItems: 'center',
  },
  dateBtnText: { color: theme.primary, fontWeight: '700' },
  dateReadonly: {
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: theme.card,
    alignItems: 'center',
  },
  dropdownList: {
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    backgroundColor: theme.card,
    overflow: 'hidden',
  },
  dropdownItem: { paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: theme.line },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: theme.primary,
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: theme.primarySoft,
    marginTop: 4,
  },
  uploadText: { color: theme.primary, fontWeight: '700', fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: theme.card, borderRadius: 16, padding: 16, gap: 10 },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dayChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.background,
  },
  dayText: { color: theme.text, fontSize: 12, fontWeight: '700' },
});
