import { useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Plus, X } from 'lucide-react-native';

import { theme, shadow } from './theme';
import type { PayStatus, UnitStatus } from './types';

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function StatusPill({ status }: { status: PayStatus | UnitStatus }) {
  const palette =
    status === 'paid'
      ? { bg: theme.paidSoft, fg: theme.paid, label: 'Paid' }
      : status === 'pending'
        ? { bg: theme.pendingSoft, fg: theme.pending, label: 'Pending' }
        : status === 'vacant'
          ? { bg: theme.primarySoft, fg: theme.primary, label: 'Vacant' }
          : { bg: theme.unpaidSoft, fg: theme.unpaid, label: 'Unpaid' };
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.pillText, { color: palette.fg }]}>{palette.label}</Text>
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  tone = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'paid' | 'unpaid' | 'pending';
}) {
  const background =
    tone === 'paid' ? theme.paid : tone === 'unpaid' ? theme.unpaid : tone === 'pending' ? theme.pending : theme.primary;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.primary, { backgroundColor: background, opacity: disabled ? 0.45 : pressed ? 0.88 : 1 }]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  ...rest
}: { label: string; value: string; onChangeText: (text: string) => void } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        style={styles.input}
        {...rest}
      />
    </View>
  );
}

export function Segment({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <View style={styles.segment}>
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable key={option.id} onPress={() => onChange(option.id)} style={[styles.segmentItem, active && styles.segmentActive]}>
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={8}>
              <X color={theme.text} size={20} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function FabMenu({ actions }: { actions: { label: string; onPress: () => void }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <View pointerEvents="box-none" style={styles.fabWrap}>
      {open
        ? actions.map((action) => (
            <Pressable
              key={action.label}
              onPress={() => {
                setOpen(false);
                action.onPress();
              }}
              style={styles.fabAction}
            >
              <Text style={styles.fabActionText}>{action.label}</Text>
            </Pressable>
          ))
        : null}
      <Pressable accessibilityLabel={open ? 'Close actions' : 'Open actions'} onPress={() => setOpen((value) => !value)} style={styles.fab}>
        <Plus color="#FFFFFF" size={26} style={{ transform: [{ rotate: open ? '45deg' : '0deg' }] }} />
      </Pressable>
    </View>
  );
}

export function UpiQr({ value, size = 168 }: { value: string; size?: number }) {
  return (
    <View style={styles.qrFrame}>
      <QRCode value={value} size={size} color={theme.text} backgroundColor={theme.card} />
    </View>
  );
}

export function EmptyNote({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  card: { backgroundColor: theme.card, borderRadius: 16, padding: 16, ...shadow },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: '700' },
  primary: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondary: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: theme.primary,
    backgroundColor: theme.card,
    paddingHorizontal: 16,
  },
  secondaryText: { color: theme.primary, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.8 },
  field: { gap: 6 },
  fieldLabel: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: theme.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: theme.text,
  },
  segment: { flexDirection: 'row', backgroundColor: theme.card, borderRadius: 14, padding: 4, gap: 4, ...shadow },
  segmentItem: { flex: 1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: theme.primary },
  segmentText: { color: theme.muted, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  segmentTextActive: { color: '#FFFFFF' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(26, 35, 50, 0.45)' },
  sheet: { maxHeight: '86%', backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  sheetTitle: { color: theme.text, fontSize: 18, fontWeight: '700', flex: 1, paddingRight: 12 },
  sheetBody: { paddingHorizontal: 18, paddingBottom: 28, gap: 12 },
  fabWrap: { position: 'absolute', right: 18, bottom: 18, alignItems: 'flex-end', gap: 10 },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  fabAction: { backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, ...shadow },
  fabActionText: { color: theme.primary, fontWeight: '700' },
  qrFrame: { alignSelf: 'center', padding: 12, borderRadius: 16, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  empty: { color: theme.muted, fontSize: 14, lineHeight: 20 },
});
