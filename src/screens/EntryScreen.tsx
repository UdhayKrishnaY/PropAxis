import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Building2, Lock } from 'lucide-react-native';

import { DEMO_OTP } from '../mock';
import { classifyLogin } from '../store';
import { useApp } from '../store';
import { theme, shadow } from '../theme';
import type { LoginHit } from '../types';
import { PrimaryButton, SecondaryButton } from '../ui';

const LOCK_COPY = 'Access Restricted: Number not assigned to any shop or home. Ask your property owner to add your official contact first.';

export function EntryScreen({ onRegister }: { onRegister: () => void }) {
  const { ledger, enterDemo, enterLogin } = useApp();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState<LoginHit | null>(null);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState('');

  function onChange(text: string) {
    setValue(text);
    setError('');
    setLocked(false);
    setPending(null);
    setOtp('');
    setOtpError('');
  }

  function sendOtp() {
    const result = classifyLogin(value, ledger);
    if (result === 'empty') {
      setError('Enter the registered mobile number or email.');
      setLocked(false);
      return;
    }
    if (result === 'invalid') {
      setError('Enter a 10-digit mobile number or an email address.');
      setLocked(false);
      return;
    }
    if (result === 'unassigned') {
      setError('');
      setLocked(true);
      setPending(null);
      return;
    }
    setLocked(false);
    setError('');
    setPending(result);
  }

  function verify() {
    if (otp.trim() !== DEMO_OTP) {
      setOtpError('That OTP is not correct. Use 482913 for this demo.');
      return;
    }
    if (pending) enterLogin(pending);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Building2 color="#FFFFFF" size={28} />
          </View>
          <View>
            <Text style={styles.brand}>PropAxis</Text>
            <Text style={styles.tag}>Rent, EB, vault, and tenant care in one ledger.</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Registered contact</Text>
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder="Enter Registered Mobile Number or Email"
            placeholderTextColor={theme.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            style={styles.input}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {pending ? (
            <View style={styles.otpBox}>
              <Text style={styles.body}>OTP sent. For this demo, enter 482913.</Text>
              <TextInput
                value={otp}
                onChangeText={(text) => {
                  setOtp(text.replace(/\D/g, '').slice(0, 6));
                  setOtpError('');
                }}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="6-digit OTP"
                placeholderTextColor={theme.muted}
                style={styles.input}
              />
              {otpError ? <Text style={styles.error}>{otpError}</Text> : null}
              <PrimaryButton label="Verify OTP" onPress={verify} />
              <Pressable onPress={() => setPending(null)}>
                <Text style={styles.link}>Use a different contact</Text>
              </Pressable>
            </View>
          ) : (
            <PrimaryButton label="Send OTP" onPress={sendOtp} />
          )}
          {locked ? (
            <View style={styles.lockCard}>
              <Lock color={theme.unpaid} size={22} />
              <Text style={styles.lockText}>{LOCK_COPY}</Text>
            </View>
          ) : null}
        </View>

        <SecondaryButton label="Register as Property Owner" onPress={onRegister} />

        <View style={styles.demoBlock}>
          <Text style={styles.demoTitle}>Quick demo</Text>
          <Text style={styles.tag}>Open a view immediately, without OTP.</Text>
          <DemoButton label="Demo Owner" hint="Kavitha Narayanan · full ledger" onPress={() => enterDemo('owner')} />
          <DemoButton label="Demo Shop Tenant" hint="Senthil Kumar · Annapoorna Provisions" onPress={() => enterDemo('shop')} />
          <DemoButton label="Demo Shared Home Tenant" hint="Rohan Deshmukh · Kumaran Apartments 12C" onPress={() => enterDemo('home')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DemoButton({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.demo, pressed && { opacity: 0.85 }]}>
      <Text style={styles.demoLabel}>{label}</Text>
      <Text style={styles.tag}>{hint}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  content: { padding: 20, gap: 16 },
  brandRow: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 12 },
  logo: { width: 56, height: 56, borderRadius: 16, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  brand: { color: theme.primary, fontSize: 28, fontWeight: '800' },
  tag: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  card: { backgroundColor: theme.card, borderRadius: 16, padding: 16, gap: 12, ...shadow },
  label: { color: theme.text, fontWeight: '700', fontSize: 15 },
  input: {
    backgroundColor: theme.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: theme.text,
  },
  body: { color: theme.text, fontSize: 14, lineHeight: 20 },
  error: { color: theme.unpaid, fontWeight: '600' },
  otpBox: { gap: 10 },
  link: { color: theme.primary, fontWeight: '700', textAlign: 'center' },
  lockCard: { backgroundColor: theme.unpaidSoft, borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: theme.unpaid },
  lockText: { color: theme.unpaid, fontWeight: '700', lineHeight: 20 },
  demoBlock: { gap: 10, marginTop: 4 },
  demoTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
  demo: { backgroundColor: theme.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: theme.line, gap: 2 },
  demoLabel: { color: theme.primary, fontWeight: '800', fontSize: 16 },
});
