import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';

import { phoneKey } from '../format';
import { useApp } from '../store';
import { theme } from '../theme';
import { Field, PrimaryButton } from '../ui';

export function RegisterScreen({ onBack }: { onBack: () => void }) {
  const { registerOwner } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Chennai');
  const [error, setError] = useState('');

  function submit() {
    const digits = phoneKey(phone);
    if (name.trim().length < 3) {
      setError('Enter the owner’s full name.');
      return;
    }
    if (!/^\d{10}$/.test(digits)) {
      setError('Enter a 10-digit Indian mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    registerOwner({ name: name.trim(), phone: digits, email: email.trim().toLowerCase(), city: city.trim() || 'Chennai' });
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={onBack} style={styles.back} hitSlop={8}>
          <ChevronLeft color={theme.primary} size={22} />
          <Text style={styles.backText}>Entry door</Text>
        </Pressable>
        <Text style={styles.title}>Register as Property Owner</Text>
        <Text style={styles.body}>A sample Chennai portfolio is loaded so you can try the ledger immediately.</Text>
        <View style={styles.form}>
          <Field label="Full name" value={name} onChangeText={setName} placeholder="Kavitha Narayanan" />
          <Field label="Mobile number" value={phone} onChangeText={setPhone} placeholder="9840011220" keyboardType="phone-pad" />
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@firm.in" autoCapitalize="none" keyboardType="email-address" />
          <Field label="City" value={city} onChangeText={setCity} placeholder="Chennai" />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton label="Create owner account" onPress={submit} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  content: { padding: 20, gap: 12 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: theme.primary, fontWeight: '700' },
  title: { color: theme.text, fontSize: 26, fontWeight: '800' },
  body: { color: theme.muted, lineHeight: 20 },
  form: { gap: 12, marginTop: 8 },
  error: { color: theme.unpaid, fontWeight: '600' },
});
