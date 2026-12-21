import { useRef, useState, type ReactNode } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import { Text } from 'react-native';

import { DEMO_PIN } from './mock';
import { theme } from './theme';
import { Field, PrimaryButton, Sheet } from './ui';

export function useVaultGate() {
  const [unlocked, setUnlocked] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const pending = useRef<((ok: boolean) => void) | null>(null);

  async function request(): Promise<boolean> {
    if (unlocked) return true;
    return new Promise((resolve) => {
      pending.current = resolve;
      void (async () => {
        try {
          const has = await LocalAuthentication.hasHardwareAsync();
          const enrolled = await LocalAuthentication.isEnrolledAsync();
          if (has && enrolled) {
            const result = await LocalAuthentication.authenticateAsync({
              promptMessage: 'Unlock PropAxis vault',
              cancelLabel: 'Use demo PIN',
              disableDeviceFallback: true,
            });
            if (result.success) {
              setUnlocked(true);
              pending.current = null;
              resolve(true);
              return;
            }
          }
        } catch {
          // The PIN sheet below covers phones without biometrics.
        }
        setError('');
        setPin('');
        setPinOpen(true);
      })();
    });
  }

  function submitPin() {
    if (pin.trim() === DEMO_PIN) {
      setUnlocked(true);
      setPinOpen(false);
      setPin('');
      setError('');
      pending.current?.(true);
      pending.current = null;
      return;
    }
    setError('Wrong PIN. The demo PIN is 1947.');
  }

  function closePin() {
    setPinOpen(false);
    pending.current?.(false);
    pending.current = null;
  }

  const sheet: ReactNode = (
    <Sheet visible={pinOpen} title="Unlock vault" onClose={closePin}>
      <Field label="Demo PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={4} placeholder="1947" />
      {error ? <Text style={{ color: theme.unpaid, fontWeight: '600' }}>{error}</Text> : null}
      <PrimaryButton label="Unlock" onPress={submitPin} />
    </Sheet>
  );

  return { unlocked, request, lock: () => setUnlocked(false), sheet };
}
