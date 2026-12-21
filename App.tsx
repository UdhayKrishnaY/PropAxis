import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CheckCircle2, FileText, Home, Lock, MessageSquare, Receipt, User } from 'lucide-react-native';

import { EntryScreen } from './src/screens/EntryScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { DashboardScreen } from './src/screens/owner/DashboardScreen';
import { PropertyDetailScreen } from './src/screens/owner/PropertyDetailScreen';
import { ApprovalsScreen, ExpensesScreen, ProfileScreen } from './src/screens/owner/OwnerTabsScreens';
import { TenantChatScreen, TenantDocsScreen, TenantSlipsScreen, TenantUnitScreen } from './src/screens/owner/TenantAppScreens';
import { AppProvider, useApp } from './src/store';
import { theme } from './src/theme';
import type { DashStackParams } from './src/types';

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
  return (
    <OwnerTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
      }}
    >
      <OwnerTab.Screen
        name="Dashboard"
        component={OwnerDashboardStack}
        options={{ tabBarIcon: ({ color, size }) => <Home color={color} size={size} /> }}
      />
      <OwnerTab.Screen
        name="Expenses & Tax"
        component={ExpensesScreen}
        options={{ tabBarIcon: ({ color, size }) => <Receipt color={color} size={size} /> }}
      />
      <OwnerTab.Screen
        name="Approvals"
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
  return (
    <TenantTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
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
        name="Locked Docs"
        component={TenantDocsScreen}
        options={{ tabBarIcon: ({ color, size }) => <Lock color={color} size={size} /> }}
      />
      <TenantTab.Screen
        name="Chat & Issues"
        component={TenantChatScreen}
        options={{ tabBarIcon: ({ color, size }) => <MessageSquare color={color} size={size} /> }}
      />
    </TenantTab.Navigator>
  );
}

function RootRouter() {
  const { ready, session, toast } = useApp();
  const [registering, setRegistering] = useState(false);

  if (!ready) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {!session ? (
        registering ? (
          <RegisterScreen onBack={() => setRegistering(false)} />
        ) : (
          <EntryScreen onRegister={() => setRegistering(true)} />
        )
      ) : (
        <NavigationContainer>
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
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootRouter />
      </AppProvider>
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
