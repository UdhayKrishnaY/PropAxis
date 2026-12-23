import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, ShieldCheck, SunMoon, Upload } from 'lucide-react-native';

import { formatDay, formatINR, maskAadhaar, maskGst, maskPan, phoneDisplay } from '../../format';
import { useApp } from '../../store';
import { theme } from '../../theme';
import { Card, EmptyNote, FabMenu, Field, PrimaryButton, Screen, SecondaryButton, Sheet, StatusPill, UpiQr } from '../../ui';
import { useVaultGate } from '../../vault';
import type { MovedOutRecord } from './DashboardScreen';

const THEME_KEY = '@propaxis_theme_mode';
const MOVED_OUT_KEY = '@propaxis_moved_out_tenants';
const OWNER_PIC_KEY = '@propaxis_owner_avatar';
const OWNER_UPI_KEY = '@propaxis_owner_upi';
const OWNER_QR_KEY = '@propaxis_owner_qr_image';

const EXPENSE_PRESETS = [
  { head: 'Property Tax', amount: '4500', deductible: true },
  { head: 'Plumbing', amount: '1800', deductible: true },
  { head: 'Electrical / EB', amount: '1200', deductible: true },
  { head: 'AMC & Cleaning', amount: '2500', deductible: true },
];

type StoreExt = {
  updateOwnerProfile?: (patch: {
    name: string;
    phone: string;
    email: string;
    age: string;
    upi: string;
    qrUri?: string | null;
  }) => void;
  exportCaReport?: (monthKey: string, format: 'pdf' | 'csv') => Promise<void> | void;
  setDarkMode?: (enabled: boolean) => void;
};

function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || m < 1 || m > 12) return key;
  return `${names[m - 1]} ${y}`;
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y || 2026, (m || 12) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ExpensesScreen() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const { ledger, addExpense, showToast } = app;
  const ext = app as unknown as StoreExt;

  const [monthKey, setMonthKey] = useState('2026-12');
  const [open, setOpen] = useState(false);
  const [head, setHead] = useState('');
  const [propertyName, setPropertyName] = useState(ledger.properties[0]?.name ?? 'General');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [deductible, setDeductible] = useState(true);
  const [movedOut, setMovedOut] = useState<MovedOutRecord[]>([]);

  useEffect(() => {
    void AsyncStorage.getItem(MOVED_OUT_KEY).then((raw) => {
      if (!raw) return;
      try {
        setMovedOut(JSON.parse(raw) as MovedOutRecord[]);
      } catch {
        setMovedOut([]);
      }
    });
  }, []);

  const availableMonths = useMemo(() => {
    const set = new Set<string>(['2026-10', '2026-11', '2026-12']);
    for (const exp of ledger.expenses) {
      const k = exp.date?.slice(0, 7);
      if (k && /^\d{4}-\d{2}$/.test(k)) set.add(k);
    }
    for (const mo of movedOut) {
      if (mo.movedOutMonth) set.add(mo.movedOutMonth);
    }
    set.add(monthKey);
    return Array.from(set).sort();
  }, [ledger.expenses, movedOut, monthKey]);

  const monthExpenses = useMemo(
    () =>
      ledger.expenses.filter((exp) => {
        const k = exp.date?.slice(0, 7);
        return k ? k === monthKey : monthKey === '2026-12';
      }),
    [ledger.expenses, monthKey]
  );

  const monthMovedOut = useMemo(
    () => movedOut.filter((rec) => rec.movedOutMonth === monthKey),
    [movedOut, monthKey]
  );

  const totalCollected = ledger.properties
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.rent, 0);
  const totalExpenses = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
  const deductibleTotal = monthExpenses.filter((e) => e.deductible).reduce((sum, e) => sum + e.amount, 0);
  const netCashflow = totalCollected - totalExpenses;

  function applyPreset(preset: (typeof EXPENSE_PRESETS)[number]) {
    setHead(preset.head);
    setAmount(preset.amount);
    setDeductible(preset.deductible);
    if (!propertyName && ledger.properties[0]) {
      setPropertyName(ledger.properties[0].name);
    }
  }

  function saveExpense() {
    const val = Number(amount.replace(/,/g, ''));
    if (!head.trim() || !(val > 0)) {
      showToast('Pick a preset or enter category and amount.');
      return;
    }
    addExpense({
      head: head.trim(),
      propertyName: propertyName.trim() || ledger.owner.firm,
      amount: val,
      note: note.trim() || `${monthLabel(monthKey)} non-GST ledger entry`,
      deductible,
    });
    setHead('');
    setAmount('');
    setNote('');
    setOpen(false);
    showToast(`Saved to ${monthLabel(monthKey)} Report.`);
  }

  async function handleExport(format: 'pdf' | 'csv') {
    if (ext.exportCaReport) {
      await ext.exportCaReport(monthKey, format);
      return;
    }
    const summary = [
      `PropAxis Report (${monthLabel(monthKey)}) - Non-GST Owner Ledger`,
      `Owner: ${ledger.owner.name}`,
      `Rent Collected: ${totalCollected}`,
      `Expenses: ${totalExpenses} (Deductible: ${deductibleTotal})`,
      `Net Cashflow: ${netCashflow}`,
      ...monthExpenses.map((e) => `- ${e.date}: ${e.head} | ${e.propertyName} | Rs.${e.amount}`),
      ...monthMovedOut.map(
        (m) =>
          `- OUT: ${m.tenantName} (${m.propertyName}) | ${m.tenancyMonths} mo | ${formatDay(m.movedOutAt)} | Last Rent Rs.${m.lastRent}`
      ),
    ].join('\n');

    await Share.share({
      title: `PropAxis-Report-${monthKey}.${format}`,
      message: summary,
    }).catch(() => undefined);
    showToast(`${format.toUpperCase()} report ready for ${monthLabel(monthKey)}.`);
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Report</Text>
        <Text style={styles.headerSub}>Non-GST Ledger · {monthLabel(monthKey)}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.stack}>
          <View style={styles.monthBar}>
            <Pressable style={styles.monthBtn} onPress={() => setMonthKey((k) => shiftMonth(k, -1))}>
              <ChevronLeft color={theme.primary} size={18} />
            </Pressable>
            <View style={{ alignItems: 'center' }}>
              <Text style={styles.kicker}>Reporting Month</Text>
              <Text style={styles.cardTitle}>{monthLabel(monthKey)}</Text>
            </View>
            <Pressable style={styles.monthBtn} onPress={() => setMonthKey((k) => shiftMonth(k, 1))}>
              <ChevronRight color={theme.primary} size={18} />
            </Pressable>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {availableMonths.map((k) => {
              const active = k === monthKey;
              return (
                <Pressable key={k} onPress={() => setMonthKey(k)} style={[styles.chip, active && styles.chipOn]}>
                  <Text style={[styles.chipText, active && styles.chipTextOn]}>{monthLabel(k)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.row}>
            <Text style={styles.bodyText}>Rent Collected (Non-GST)</Text>
            <Text style={[styles.bold, { color: theme.paid }]}>{formatINR(totalCollected)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.bodyText}>Expenses ({monthLabel(monthKey)})</Text>
            <Text style={[styles.bold, { color: theme.unpaid }]}>{formatINR(totalExpenses)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.meta}>ITR Deductible</Text>
            <Text style={styles.bold}>{formatINR(deductibleTotal)}</Text>
          </View>
          <View style={[styles.row, styles.divider]}>
            <Text style={styles.bold}>Net Cashflow</Text>
            <Text style={[styles.amount, { color: netCashflow >= 0 ? theme.paid : theme.unpaid }]}>
              {formatINR(netCashflow)}
            </Text>
          </View>

          <View style={styles.btnRow}>
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Export PDF" onPress={() => void handleExport('pdf')} />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton label="Export CSV" onPress={() => void handleExport('csv')} />
            </View>
          </View>
        </Card>

        {monthMovedOut.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Moved Out Tenants ({monthMovedOut.length})</Text>
            {monthMovedOut.map((rec) => (
              <Card key={rec.id} style={styles.stack}>
                <View style={styles.row}>
                  <Text style={styles.cardTitle}>{rec.tenantName}</Text>
                  <StatusPill status="vacant" />
                </View>
                <Text style={styles.meta}>
                  OUT · {rec.propertyName} · {phoneDisplay(rec.phone)} · Rented {rec.tenancyMonths} mo
                </Text>
                <Text style={styles.meta}>
                  Moved out {formatDay(rec.movedOutAt)} · Last rent {formatINR(rec.lastRent)}
                </Text>
              </Card>
            ))}
          </>
        ) : null}

        <Text style={styles.sectionTitle}>
          {monthLabel(monthKey)} Expenses ({monthExpenses.length})
        </Text>
        {monthExpenses.length === 0 ? (
          <EmptyNote text={`No expenses recorded for ${monthLabel(monthKey)}. Tap + to log fast.`} />
        ) : null}
        {monthExpenses.map((exp) => (
          <Card key={exp.id} style={styles.stack}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{exp.head}</Text>
              <Text style={styles.amount}>{formatINR(exp.amount)}</Text>
            </View>
            <Text style={styles.meta}>
              {exp.propertyName} · {formatDay(exp.date)} · {exp.deductible ? 'Deductible' : 'Personal'}
            </Text>
            {exp.note ? <Text style={styles.bodyText}>{exp.note}</Text> : null}
          </Card>
        ))}
      </ScrollView>

      <FabMenu
        actions={[
          {
            label: '+ Quick Log Expense',
            onPress: () => {
              applyPreset(EXPENSE_PRESETS[0]);
              setOpen(true);
            },
          },
          { label: 'Export PDF', onPress: () => void handleExport('pdf') },
          { label: 'Export CSV', onPress: () => void handleExport('csv') },
        ]}
      />

      <Sheet visible={open} title={`Log Expense · ${monthLabel(monthKey)}`} onClose={() => setOpen(false)}>
        <Text style={styles.meta}>Tap a preset to skip manual entry:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {EXPENSE_PRESETS.map((preset) => (
            <Pressable key={preset.head} onPress={() => applyPreset(preset)} style={styles.chip}>
              <Text style={styles.chipText}>
                {preset.head} · ₹{preset.amount}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {ledger.properties.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setPropertyName(p.name)}
              style={[styles.chip, propertyName === p.name && styles.chipOn]}
            >
              <Text style={[styles.chipText, propertyName === p.name && styles.chipTextOn]}>{p.name}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Field label="Category" value={head} onChangeText={setHead} placeholder="Property Tax" />
        <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="4500" />
        <Field label="Receipt Ref (optional)" value={note} onChangeText={setNote} placeholder="Challan / bill #" />
        <Pressable onPress={() => setDeductible((d) => !d)} style={styles.choice}>
          <Text style={styles.bodyText}>{deductible ? 'Deductible for ITR (checked)' : 'Not deductible'}</Text>
        </Pressable>
        <PrimaryButton label="Save to Report" onPress={saveExpense} />
      </Sheet>
    </Screen>
  );
}

export function ApprovalsScreen() {
  const insets = useSafeAreaInsets();
  const { ledger, decide, showToast } = useApp();
  const [filter, setFilter] = useState<'pending' | 'utr' | 'phone'>('pending');

  const filtered = ledger.approvals.filter((item) => {
    if (filter === 'pending') return item.status === 'pending';
    return item.kind === filter;
  });

  const pendingCount = ledger.approvals.filter((a) => a.status === 'pending').length;

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Verify</Text>
        <Text style={styles.headerSub}>
          {pendingCount} pending · 1-tap UTR slip & phone verification
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {(
            [
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'utr', label: 'UPI UTRs' },
              { id: 'phone', label: 'Phone Changes' },
            ] as const
          ).map((tab) => (
            <Pressable
              key={tab.id}
              onPress={() => setFilter(tab.id)}
              style={[styles.chip, filter === tab.id && styles.chipOn]}
            >
              <Text style={[styles.chipText, filter === tab.id && styles.chipTextOn]}>{tab.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {filtered.length === 0 ? <EmptyNote text="All clear. Nothing waiting for approval." /> : null}
        {filtered.map((item) => {
          const prop = ledger.properties.find((p) => p.id === item.propertyId);
          return (
            <Card key={item.id} style={styles.stack}>
              <View style={styles.row}>
                <Text style={styles.kicker}>{item.kind === 'utr' ? 'UPI UTR Proof' : 'Phone Change'}</Text>
                <StatusPill
                  status={item.status === 'approved' ? 'paid' : item.status === 'rejected' ? 'unpaid' : 'pending'}
                />
              </View>
              <Text style={styles.cardTitle}>
                {item.personName} · {prop?.name ?? 'Unit'}
              </Text>
              {item.kind === 'utr' ? (
                <Text style={styles.bodyText}>
                  {formatINR(item.amount ?? 0)} · UTR <Text style={styles.bold}>{item.utr}</Text>
                </Text>
              ) : (
                <Text style={styles.bodyText}>
                  {phoneDisplay(item.oldPhone ?? '')} → <Text style={styles.bold}>{phoneDisplay(item.newPhone ?? '')}</Text>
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
                        showToast(item.kind === 'utr' ? 'Verified & slip issued.' : 'Contact updated.');
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      label="Reject"
                      onPress={() => {
                        decide(item.id, 'rejected');
                        showToast('Rejected.');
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
  const app = useApp();
  const { ledger, toggleHra, signOut, showToast } = app;
  const ext = app as unknown as StoreExt;
  const gate = useVaultGate();

  const ownerWithAge = ledger.owner as typeof ledger.owner & { age?: string | number };

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState(ledger.owner.name);
  const [phone, setPhone] = useState(ledger.owner.phone);
  const [email, setEmail] = useState(ledger.owner.email);
  const [age, setAge] = useState(ownerWithAge.age ? String(ownerWithAge.age) : '42');
  const [upi, setUpi] = useState(ledger.owner.upi);
  const [localAge, setLocalAge] = useState(ownerWithAge.age ? String(ownerWithAge.age) : '42');
  const [localUpi, setLocalUpi] = useState(ledger.owner.upi);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [qrImageUri, setQrImageUri] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(THEME_KEY).then((val) => {
      if (val === 'dark') setDarkMode(true);
    });
    void AsyncStorage.getItem(OWNER_PIC_KEY).then((val) => {
      if (val) setAvatarUri(val);
    });
    void AsyncStorage.getItem(OWNER_UPI_KEY).then((val) => {
      if (val) {
        setLocalUpi(val);
        setUpi(val);
      }
    });
    void AsyncStorage.getItem(OWNER_QR_KEY).then((val) => {
      if (val) setQrImageUri(val);
    });
  }, []);

  async function pickAvatar() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Allow photo access to update profile picture.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      const uri = res.assets[0].uri;
      setAvatarUri(uri);
      await AsyncStorage.setItem(OWNER_PIC_KEY, uri).catch(() => undefined);
      showToast('Profile picture updated.');
    }
  }

  async function pickPaymentQr() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Allow photo access to upload a payment QR.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      const uri = res.assets[0].uri;
      setQrImageUri(uri);
      await AsyncStorage.setItem(OWNER_QR_KEY, uri).catch(() => undefined);
      showToast('Payment QR uploaded.');
    }
  }

  async function clearPaymentQr() {
    setQrImageUri(null);
    await AsyncStorage.removeItem(OWNER_QR_KEY).catch(() => undefined);
    showToast('Reverted to generated UPI QR.');
  }

  async function toggleDark(next: boolean) {
    setDarkMode(next);
    ext.setDarkMode?.(next);
    await AsyncStorage.setItem(THEME_KEY, next ? 'dark' : 'light').catch(() => undefined);
    showToast(next ? 'Dark mode enabled.' : 'Light mode enabled.');
  }

  async function saveOwnerProfile() {
    const nextUpi = upi.trim() || ledger.owner.upi;
    if (ext.updateOwnerProfile) {
      ext.updateOwnerProfile({
        name: name.trim() || ledger.owner.name,
        phone: phone.trim() || ledger.owner.phone,
        email: email.trim() || ledger.owner.email,
        age: age.trim(),
        upi: nextUpi,
        qrUri: qrImageUri,
      });
    }
    setLocalAge(age.trim());
    setLocalUpi(nextUpi);
    await AsyncStorage.setItem(OWNER_UPI_KEY, nextUpi).catch(() => undefined);
    setEditOpen(false);
    showToast('Owner profile & UPI QR updated.');
  }

  const activeUpi = localUpi || ledger.owner.upi;
  const upiQrUrl = `upi://pay?pa=${encodeURIComponent(activeUpi)}&pn=${encodeURIComponent(ledger.owner.name)}&cu=INR`;

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Owner Profile & Vault</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.stack}>
          <View style={styles.row}>
            <Pressable style={styles.avatarWrap} onPress={() => void pickAvatar()}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Camera color={theme.primary} size={22} />
                </View>
              )}
              <Text style={styles.avatarHint}>Change photo</Text>
            </Pressable>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.cardTitle}>{ledger.owner.name}</Text>
              <Text style={styles.bodyText}>{phoneDisplay(ledger.owner.phone)}</Text>
              <Text style={styles.meta}>{ledger.owner.email}</Text>
              <Text style={styles.meta}>Age: {localAge || 'Not set'}</Text>
            </View>
            <Pressable onPress={() => setEditOpen(true)}>
              <Text style={styles.link}>Edit</Text>
            </Pressable>
          </View>

          <View style={[styles.divider, styles.qrBox]}>
            <View style={[styles.row, { width: '100%' }]}>
              <Text style={styles.kicker}>Collection Payment QR</Text>
              <Pressable onPress={() => void pickPaymentQr()}>
                <Text style={styles.link}>{qrImageUri ? 'Replace QR' : 'Upload QR'}</Text>
              </Pressable>
            </View>
            {qrImageUri ? (
              <Image source={{ uri: qrImageUri }} style={styles.qrImg} resizeMode="contain" />
            ) : (
              <UpiQr value={upiQrUrl} />
            )}
            <Text style={styles.meta}>{activeUpi}</Text>
            <View style={styles.btnRow}>
              <View style={{ flex: 1 }}>
                <SecondaryButton label="Upload New QR" onPress={() => void pickPaymentQr()} />
              </View>
              {qrImageUri ? (
                <View style={{ flex: 1 }}>
                  <SecondaryButton label="Use Auto QR" onPress={() => void clearPaymentQr()} />
                </View>
              ) : null}
            </View>
          </View>
        </Card>

        <Card style={styles.stack}>
          <View style={styles.row}>
            <ShieldCheck color={theme.primary} size={20} />
            <Text style={[styles.cardTitle, { flex: 1 }]}>Owner Vault (All Docs)</Text>
          </View>
          <Text style={styles.bodyText}>
            Owner PAN: {gate.unlocked ? ledger.owner.pan : maskPan(ledger.owner.pan)}
          </Text>
          {gate.unlocked ? (
            <View style={styles.vaultDocs}>
              {ledger.properties.map((p) => (
                <View key={p.id} style={styles.vaultRow}>
                  <FileText color={theme.primary} size={16} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bold}>{p.name}</Text>
                    <Text style={styles.meta}>
                      Agreement: TN E-Stamp (4&quot; top margin) · {p.occupants.length} occupant(s)
                    </Text>
                    {p.occupants.map((o) => (
                      <Text key={o.id} style={styles.meta}>
                        {o.name}: PAN {maskPan(o.pan)} · Aadhaar {maskAadhaar(o.aadhaar)}
                      </Text>
                    ))}
                    {p.gstin ? <Text style={styles.meta}>Shop GST Ref: {maskGst(p.gstin)}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.meta}>Unlock to view Owner PAN, tenant IDs, and E-Stamp agreements in one place.</Text>
          )}
          <PrimaryButton
            label={gate.unlocked ? 'Lock Owner Vault' : 'Unlock Vault (Biometrics / PIN: 1947)'}
            onPress={() => (gate.unlocked ? gate.lock() : void gate.request())}
          />
        </Card>

        <Card style={styles.stack}>
          <View style={styles.row}>
            <SunMoon color={theme.primary} size={20} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>Dark Mode</Text>
              <Text style={styles.meta}>Switch between Light and Dark appearance.</Text>
            </View>
            <Switch value={darkMode} onValueChange={(v) => void toggleDark(v)} />
          </View>

          <View style={[styles.row, styles.divider]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>Include My PAN on Home HRA Slips</Text>
              <Text style={styles.meta}>Clean non-GST slips; optional PAN for HRA.</Text>
            </View>
            <Switch value={ledger.hraPanOnSlips} onValueChange={toggleHra} />
          </View>

          <View style={[styles.row, styles.divider]}>
            <FileSpreadsheet color={theme.primary} size={18} />
            <Text style={[styles.bodyText, { flex: 1 }]}>Agreement Standard: Tamil Nadu 4&quot; E-Stamp</Text>
          </View>
        </Card>

        <SecondaryButton label="Sign Out of PropAxis" onPress={signOut} />
      </ScrollView>

      <Sheet visible={editOpen} title="Update Owner & UPI QR" onClose={() => setEditOpen(false)}>
        <Field label="Full Name" value={name} onChangeText={setName} />
        <Field label="Mobile Number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" />
        <Field label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" placeholder="42" />
        <Field
          label="Collection UPI ID"
          value={upi}
          onChangeText={setUpi}
          autoCapitalize="none"
          placeholder="owner@okicici"
        />
        <Pressable style={styles.uploadBtn} onPress={() => void pickPaymentQr()}>
          <Upload color={theme.primary} size={16} />
          <Text style={styles.uploadText}>
            {qrImageUri ? 'Replace Uploaded QR Image' : 'Upload Payment QR Image'}
          </Text>
        </Pressable>
        <PrimaryButton label="Save Profile & QR" onPress={() => void saveOwnerProfile()} />
      </Sheet>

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
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 6, width: '100%' },
  cardTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  kicker: { color: theme.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  bodyText: { color: theme.text, fontSize: 14, lineHeight: 20 },
  bold: { color: theme.text, fontSize: 14, fontWeight: '700' },
  meta: { color: theme.muted, fontSize: 13 },
  amount: { color: theme.primary, fontSize: 16, fontWeight: '800' },
  divider: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 10 },
  monthBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: theme.background,
    borderWidth: 1,
    borderColor: theme.line,
  },
  chipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { color: theme.text, fontWeight: '700', fontSize: 12 },
  chipTextOn: { color: '#FFFFFF' },
  choice: { borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, backgroundColor: theme.background },
  link: { color: theme.primary, fontWeight: '800' },
  qrBox: { alignItems: 'center', gap: 8 },
  qrImg: { width: 180, height: 180, borderRadius: 12, borderWidth: 1, borderColor: theme.line },
  vaultDocs: { gap: 10, paddingTop: 4 },
  vaultRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  avatarWrap: { alignItems: 'center', gap: 4 },
  avatarImg: { width: 64, height: 64, borderRadius: 32 },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.primary,
  },
  avatarHint: { color: theme.primary, fontSize: 11, fontWeight: '700' },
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
  },
  uploadText: { color: theme.primary, fontWeight: '700', fontSize: 13 },
});
