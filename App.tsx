import { createContext, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CheckCircle2, FileText, Home, MessageSquare, Receipt, User } from 'lucide-react-native';

import { EntryScreen } from './src/screens/EntryScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { DashboardScreen } from './src/screens/owner/DashboardScreen';
import { PropertyDetailScreen } from './src/screens/owner/PropertyDetailScreen';
import { ApprovalsScreen, ExpensesScreen, ProfileScreen } from './src/screens/owner/OwnerTabsScreens';
import { TenantChatScreen, TenantSlipsScreen, TenantUnitScreen } from './src/screens/owner/TenantAppScreens';
import { AppProvider, useApp } from './src/store';
import { theme } from './src/theme';
import type { DashStackParams } from './src/types';

const THEME_KEY = '@propaxis_theme_mode';

type ThemeCtx = { dark: boolean; setDark: (v: boolean) => void };
const ThemeContext = createContext<ThemeCtx>({ dark: false, setDark: () => undefined });
export const useThemeMode = () => useContext(ThemeContext);

const OwnerStack = createNativeStackNavigator<DashStackParams>();
const OwnerTab = createBottomTabNavigator();
const TenantTab = createBottomTabNavigator();

function OwnerDashboardStack() {
  return (
    <OwnerStack.Navigator screenOptions={{ headerShown: false }}>
      <OwnerStack.Screen name="DashboardHome" component={DashboardScreen} />
      <OwnerStack.Screen name="PropertyDetail" component={PropertyDetailScreen} />
    </OwnerStack.Navigator>
  );
}

function OwnerNavigator() {
  const { dark } = useThemeMode();
  return (
    <OwnerTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: dark ? '#93C5FD' : theme.primary,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: {
          backgroundColor: dark ? '#0F172A' : '#FFFFFF',
          borderTopColor: dark ? '#1E293B' : theme.line,
        },
      }}
    >
      <OwnerTab.Screen
        name="Dashboard"
        component={OwnerDashboardStack}
        options={{ tabBarIcon: ({ color, size }) => <Home color={color} size={size} /> }}
      />
      <OwnerTab.Screen
        name="Report"
        component={ExpensesScreen}
        options={{ tabBarIcon: ({ color, size }) => <Receipt color={color} size={size} /> }}
      />
      <OwnerTab.Screen
        name="Verify"
        component={ApprovalsScreen}
        options={{ tabBarIcon: ({ color, size }) => <CheckCircle2 color={color} size={size} /> }}
      />
      <OwnerTab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }}
      />
    </OwnerTab.Navigator>
  );
}

function TenantNavigator({ isShop }: { isShop: boolean }) {
  const { dark } = useThemeMode();
  return (
    <TenantTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: dark ? '#93C5FD' : theme.primary,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: {
          backgroundColor: dark ? '#0F172A' : '#FFFFFF',
          borderTopColor: dark ? '#1E293B' : theme.line,
        },
      }}
    >
      <TenantTab.Screen
        name={isShop ? 'My Shop' : 'My Home'}
        component={TenantUnitScreen}
        options={{ tabBarIcon: ({ color, size }) => <Home color={color} size={size} /> }}
      />
      <TenantTab.Screen
        name="Rent Slips"
        component={TenantSlipsScreen}
        options={{ tabBarIcon: ({ color, size }) => <FileText color={color} size={size} /> }}
      />
      <TenantTab.Screen
        name="Chat & Action"
        component={TenantChatScreen}
        options={{ tabBarIcon: ({ color, size }) => <MessageSquare color={color} size={size} /> }}
      />
    </TenantTab.Navigator>
  );
}

function RootRouter() {
  const { ready, session, toast } = useApp();
  const { dark } = useThemeMode();
  const [registering, setRegistering] = useState(false);

  if (!ready) {
    return (
      <View style={[styles.loader, dark && { backgroundColor: '#0B1120' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: dark ? '#0B1120' : theme.background }}>
      {!session ? (
        registering ? (
          <RegisterScreen onBack={() => setRegistering(false)} />
        ) : (
          <EntryScreen onRegister={() => setRegistering(true)} />
        )
      ) : (
        <NavigationContainer theme={dark ? DarkTheme : DefaultTheme}>
          {session.role === 'owner' ? (
            <OwnerNavigator />
          ) : (
            <TenantNavigator isShop={session.role === 'shop'} />
          )}
        </NavigationContainer>
      )}

      {toast ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function App() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(THEME_KEY).then((val) => {
      if (val === 'dark') setDark(true);
    });
  }, []);

  async function updateDark(v: boolean) {
    setDark(v);
    await AsyncStorage.setItem(THEME_KEY, v ? 'dark' : 'light').catch(() => undefined);
  }

  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={{ dark, setDark: (v) => void updateDark(v) }}>
        <AppProvider>
          <RootRouter />
        </AppProvider>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background },
  toast: {
    position: 'absolute',
    bottom: 84,
    left: 20,
    right: 20,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
});
