import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { newId, phoneKey } from './format';
import { DEMO_IDS, seedLedger } from './mock';
import type { Cover, Ledger, LoginHit, PropertyKind, Session } from './types';

const LEDGER_KEY = 'propaxis.ledger.v1';
const SESSION_KEY = 'propaxis.session.v1';

type UtrInput = {
  propertyId: string;
  occupantId?: string;
  amount: number;
  utr: string;
  imageUri?: string;
  covers: Cover;
};

type PhoneInput = {
  propertyId: string;
  occupantId: string;
  newPhone: string;
  reason: string;
};

type ContactInput = {
  propertyId: string;
  name: string;
  phone: string;
  email: string;
  share: number;
};

type PropertyInput = {
  name: string;
  kind: PropertyKind;
  address: string;
  rent: number;
  advance: number;
};

type ExpenseInput = {
  head: string;
  amount: number;
  propertyName: string;
  note: string;
  deductible: boolean;
};

type EbInput = {
  propertyId: string;
  units: number;
  rate: number;
};

type IssueInput = {
  propertyId: string;
  title: string;
  detail: string;
  category: string;
};

type Action =
  | { type: 'hydrate'; ledger: Ledger }
  | { type: 'markPaid'; propertyId: string }
  | { type: 'addProperty'; input: PropertyInput }
  | { type: 'logEb'; input: EbInput }
  | { type: 'addExpense'; input: ExpenseInput }
  | { type: 'addContact'; input: ContactInput }
  | { type: 'sendMessage'; propertyId: string; author: string; from: 'owner' | 'tenant'; text: string }
  | { type: 'addIssue'; input: IssueInput; author: string }
  | { type: 'submitUtr'; input: UtrInput; personName: string }
  | { type: 'requestPhone'; input: PhoneInput; personName: string; oldPhone: string }
  | { type: 'decide'; id: string; status: 'approved' | 'rejected' }
  | { type: 'toggleHra' }
  | { type: 'registerOwner'; owner: Pick<Ledger['owner'], 'name' | 'phone' | 'email' | 'city'> }
  | { type: 'readNotices' };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function slipNumber(ledger: Ledger): string {
  const count = ledger.properties.reduce((sum, property) => sum + property.slips.length, 0) + 40;
  return `PA-2026-12-${String(count).padStart(3, '0')}`;
}

function reduce(state: Ledger, action: Action): Ledger {
  if (action.type === 'hydrate') return action.ledger;
  const next = clone(state);
  const now = new Date().toISOString();

  if (action.type === 'markPaid') {
    const property = next.properties.find((item) => item.id === action.propertyId);
    if (!property || property.status === 'vacant') return state;
    property.status = 'paid';
    property.paidAt = now;
    property.ebStatus = 'paid';
    property.occupants.forEach((occupant) => {
      occupant.shareStatus = 'paid';
      occupant.paidAt = occupant.paidAt ?? now;
    });
    property.slips.unshift({
      id: newId('slip'),
      number: slipNumber(next),
      period: 'Dec 2026',
      rent: property.rent,
      eb: property.ebAmount,
      paidAt: now,
      hra: property.kind !== 'shop',
    });
    next.approvals.forEach((approval) => {
      if (approval.propertyId === property.id && approval.kind === 'utr' && approval.status === 'pending') {
        approval.status = 'approved';
      }
    });
    next.notices.unshift({
      id: newId('n'),
      title: 'Rent marked paid',
      body: `${property.name} was marked paid for December.`,
      at: now,
      read: false,
    });
    return next;
  }

  if (action.type === 'addProperty') {
    next.properties.unshift({
      id: newId('p'),
      name: action.input.name,
      kind: action.input.kind,
      address: action.input.address,
      areaSqft: 0,
      rent: action.input.rent,
      ebAmount: 0,
      ebUnits: 0,
      ebRate: action.input.kind === 'shop' ? 12.5 : 6.5,
      ebStatus: 'unpaid',
      status: 'vacant',
      dueLabel: 'Awaiting a tenant',
      advance: action.input.advance,
      occupants: [],
      messages: [],
      issues: [],
      slips: [],
      docs: [],
      agreementDate: now.slice(0, 10),
    });
    return next;
  }

  if (action.type === 'logEb') {
    const property = next.properties.find((item) => item.id === action.input.propertyId);
    if (!property) return state;
    const amount = Math.round(action.input.units * action.input.rate);
    property.ebUnits = action.input.units;
    property.ebRate = action.input.rate;
    property.ebAmount = amount;
    property.ebStatus = 'unpaid';
    next.notices.unshift({
      id: newId('n'),
      title: 'EB bill logged',
      body: `${property.name}: ${action.input.units} units · ₹${amount.toLocaleString('en-IN')}.`,
      at: now,
      read: false,
    });
    return next;
  }

  if (action.type === 'addExpense') {
    next.expenses.unshift({
      id: newId('e'),
      date: now.slice(0, 10),
      head: action.input.head,
      propertyName: action.input.propertyName,
      amount: action.input.amount,
      deductible: action.input.deductible,
      note: action.input.note,
    });
    return next;
  }

  if (action.type === 'addContact') {
    const property = next.properties.find((item) => item.id === action.input.propertyId);
    if (!property) return state;
    property.occupants.push({
      id: newId('o'),
      name: action.input.name,
      phone: action.input.phone,
      email: action.input.email,
      pan: 'FORMT0000A',
      aadhaar: 'XXXX XXXX 0000',
      share: action.input.share,
      shareStatus: 'unpaid',
      primary: property.occupants.length === 0,
    });
    if (property.status === 'vacant') {
      property.status = 'unpaid';
      property.dueLabel = 'Due 05 Jan 2027';
    }
    return next;
  }

  if (action.type === 'sendMessage') {
    const property = next.properties.find((item) => item.id === action.propertyId);
    if (!property) return state;
    property.messages.push({
      id: newId('m'),
      from: action.from,
      author: action.author,
      text: action.text,
      at: now,
    });
    return next;
  }

  if (action.type === 'addIssue') {
    const property = next.properties.find((item) => item.id === action.input.propertyId);
    if (!property) return state;
    property.issues.unshift({
      id: newId('i'),
      title: action.input.title,
      detail: action.input.detail,
      category: action.input.category,
      status: 'open',
      raisedBy: action.author,
      at: now,
    });
    return next;
  }

  if (action.type === 'submitUtr') {
    const property = next.properties.find((item) => item.id === action.input.propertyId);
    if (!property) return state;
    const occupant = property.occupants.find((item) => item.id === action.input.occupantId);
    if (action.input.covers !== 'eb') {
      if (property.kind === 'shared-home' && occupant) occupant.shareStatus = 'pending';
      else property.status = 'pending';
    }
    if (action.input.covers !== 'rent') property.ebStatus = 'pending';
    next.approvals.unshift({
      id: newId('a'),
      kind: 'utr',
      status: 'pending',
      propertyId: property.id,
      occupantId: occupant?.id,
      personName: action.personName,
      amount: action.input.amount,
      utr: action.input.utr,
      imageUri: action.input.imageUri,
      covers: action.input.covers,
      createdAt: now,
    });
    next.notices.unshift({
      id: newId('n'),
      title: 'UTR uploaded',
      body: `${action.personName} submitted UTR ${action.input.utr}.`,
      at: now,
      read: false,
    });
    return next;
  }

  if (action.type === 'requestPhone') {
    next.approvals.unshift({
      id: newId('a'),
      kind: 'phone',
      status: 'pending',
      propertyId: action.input.propertyId,
      occupantId: action.input.occupantId,
      personName: action.personName,
      oldPhone: action.oldPhone,
      newPhone: action.input.newPhone,
      reason: action.input.reason,
      createdAt: now,
    });
    next.notices.unshift({
      id: newId('n'),
      title: 'Phone change request',
      body: `${action.personName} asked to switch the official contact to ${action.input.newPhone}.`,
      at: now,
      read: false,
    });
    return next;
  }

  if (action.type === 'decide') {
    const approval = next.approvals.find((item) => item.id === action.id);
    if (!approval || approval.status !== 'pending') return state;
    approval.status = action.status;
    const property = next.properties.find((item) => item.id === approval.propertyId);
    const occupant = property?.occupants.find((item) => item.id === approval.occupantId);
    if (approval.kind === 'utr' && property) {
      const paid = action.status === 'approved';
      if (approval.covers !== 'eb') {
        if (property.kind === 'shared-home' && occupant) {
          occupant.shareStatus = paid ? 'paid' : 'unpaid';
          if (paid) occupant.paidAt = now;
          const allPaid = property.occupants.every((item) => item.shareStatus === 'paid');
          property.status = allPaid ? 'paid' : 'unpaid';
          if (allPaid) property.paidAt = now;
        } else {
          property.status = paid ? 'paid' : 'unpaid';
          if (paid) property.paidAt = now;
          if (occupant) {
            occupant.shareStatus = paid ? 'paid' : 'unpaid';
            if (paid) occupant.paidAt = now;
          }
        }
        if (paid && approval.covers !== 'eb') {
          const already = property.slips.some((slip) => slip.period === 'Dec 2026');
          if (!already && property.status === 'paid') {
            property.slips.unshift({
              id: newId('slip'),
              number: slipNumber(next),
              period: 'Dec 2026',
              rent: property.rent,
              eb: property.ebAmount,
              paidAt: now,
              hra: property.kind !== 'shop',
            });
          }
        }
      }
      if (approval.covers !== 'rent') property.ebStatus = paid ? 'paid' : 'unpaid';
    }
    if (approval.kind === 'phone' && action.status === 'approved' && occupant && approval.newPhone) {
      occupant.phone = approval.newPhone;
    }
    return next;
  }

  if (action.type === 'toggleHra') {
    next.hraPanOnSlips = !next.hraPanOnSlips;
    return next;
  }

  if (action.type === 'registerOwner') {
    const slug = action.owner.email.split('@')[0]?.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'owner';
    next.owner = {
      ...next.owner,
      name: action.owner.name,
      phone: action.owner.phone,
      email: action.owner.email,
      city: action.owner.city,
      upi: `${slug}@okhdfcbank`,
    };
    return next;
  }

  if (action.type === 'readNotices') {
    next.notices.forEach((notice) => {
      notice.read = true;
    });
    return next;
  }

  return state;
}

function isLedger(value: unknown): value is Ledger {
  if (!value || typeof value !== 'object') return false;
  const ledger = value as Ledger;
  return ledger.version === 1 && !!ledger.owner && Array.isArray(ledger.properties);
}

export function classifyLogin(raw: string, ledger: Ledger): 'empty' | 'invalid' | 'unassigned' | LoginHit {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  const email = trimmed.toLowerCase();
  const phone = phoneKey(trimmed);
  if (email === ledger.owner.email.toLowerCase() || (phone.length === 10 && phone === ledger.owner.phone)) {
    return { kind: 'owner' };
  }
  for (const property of ledger.properties) {
    for (const occupant of property.occupants) {
      const match = email === occupant.email.toLowerCase() || (phone.length === 10 && phone === occupant.phone);
      if (!match) continue;
      return {
        kind: 'tenant',
        role: property.kind === 'shop' ? 'shop' : 'home',
        propertyId: property.id,
        occupantId: occupant.id,
      };
    }
  }
  const looksLikePhone = phone.length === 10 && /^\d{10}$/.test(phone) && !trimmed.includes('@');
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (looksLikePhone || looksLikeEmail) return 'unassigned';
  return 'invalid';
}

interface AppContextValue {
  ready: boolean;
  ledger: Ledger;
  session: Session | null;
  toast: string | null;
  showToast: (message: string) => void;
  dismissToast: () => void;
  enterDemo: (which: 'owner' | 'shop' | 'home') => void;
  enterLogin: (hit: LoginHit) => void;
  registerOwner: (input: { name: string; phone: string; email: string; city: string }) => void;
  signOut: () => void;
  dismissBanner: () => void;
  markPaid: (propertyId: string) => void;
  addProperty: (input: PropertyInput) => void;
  logEb: (input: EbInput) => void;
  addExpense: (input: ExpenseInput) => void;
  addContact: (input: ContactInput) => void;
  sendMessage: (propertyId: string, text: string) => void;
  addIssue: (input: IssueInput) => void;
  submitUtr: (input: UtrInput) => void;
  requestPhone: (input: PhoneInput) => void;
  decide: (id: string, status: 'approved' | 'rejected') => void;
  toggleHra: () => void;
  readNotices: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function ownerSession(ledger: Ledger, sampleBanner = false): Session {
  return {
    role: 'owner',
    name: ledger.owner.name,
    phone: ledger.owner.phone,
    email: ledger.owner.email,
    sampleBanner,
  };
}

function tenantSession(ledger: Ledger, propertyId: string, occupantId: string): Session | null {
  const property = ledger.properties.find((item) => item.id === propertyId);
  const occupant = property?.occupants.find((item) => item.id === occupantId);
  if (!property || !occupant) return null;
  return {
    role: property.kind === 'shop' ? 'shop' : 'home',
    name: occupant.name,
    phone: occupant.phone,
    email: occupant.email,
    propertyId,
    occupantId,
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ledger, dispatch] = useReducerSafe(seedLedger());
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      let nextLedger = seedLedger();
      try {
        const rawLedger = await AsyncStorage.getItem(LEDGER_KEY);
        if (rawLedger) {
          const parsed: unknown = JSON.parse(rawLedger);
          if (isLedger(parsed)) nextLedger = parsed;
        }
      } catch {
        nextLedger = seedLedger();
      }
      if (!live) return;
      dispatch({ type: 'hydrate', ledger: nextLedger });
      try {
        const rawSession = await AsyncStorage.getItem(SESSION_KEY);
        if (rawSession) {
          const parsed = JSON.parse(rawSession) as Session;
          if (parsed.role === 'owner') setSession({ ...ownerSession(nextLedger), sampleBanner: parsed.sampleBanner });
          else {
            const restored = tenantSession(nextLedger, parsed.propertyId ?? '', parsed.occupantId ?? '');
            setSession(restored);
          }
        }
      } catch {
        setSession(null);
      }
      if (live) setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(LEDGER_KEY, JSON.stringify(ledger)).catch(() => undefined);
  }, [ledger, ready]);

  useEffect(() => {
    if (!ready) return;
    if (session) AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session)).catch(() => undefined);
    else AsyncStorage.removeItem(SESSION_KEY).catch(() => undefined);
  }, [session, ready]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo<AppContextValue>(() => {
    return {
      ready,
      ledger,
      session,
      toast,
      showToast: setToast,
      dismissToast: () => setToast(null),
      enterDemo: (which) => {
        if (which === 'owner') setSession(ownerSession(ledger));
        if (which === 'shop') setSession(tenantSession(ledger, DEMO_IDS.shopProperty, DEMO_IDS.shopOccupant));
        if (which === 'home') setSession(tenantSession(ledger, DEMO_IDS.homeProperty, DEMO_IDS.homeOccupant));
      },
      enterLogin: (hit) => {
        if (hit.kind === 'owner') setSession(ownerSession(ledger));
        else setSession(tenantSession(ledger, hit.propertyId, hit.occupantId));
      },
      registerOwner: (input) => {
        dispatch({ type: 'registerOwner', owner: input });
        setSession({
          role: 'owner',
          name: input.name,
          phone: input.phone,
          email: input.email,
          sampleBanner: true,
        });
      },
      signOut: () => setSession(null),
      dismissBanner: () => setSession((current) => (current ? { ...current, sampleBanner: false } : current)),
      markPaid: (propertyId) => dispatch({ type: 'markPaid', propertyId }),
      addProperty: (input) => dispatch({ type: 'addProperty', input }),
      logEb: (input) => dispatch({ type: 'logEb', input }),
      addExpense: (input) => dispatch({ type: 'addExpense', input }),
      addContact: (input) => dispatch({ type: 'addContact', input }),
      sendMessage: (propertyId, text) => {
        if (!session) return;
        dispatch({
          type: 'sendMessage',
          propertyId,
          author: session.name,
          from: session.role === 'owner' ? 'owner' : 'tenant',
          text,
        });
      },
      addIssue: (input) => {
        if (!session) return;
        dispatch({ type: 'addIssue', input, author: session.name });
      },
      submitUtr: (input) => {
        if (!session) return;
        dispatch({ type: 'submitUtr', input, personName: session.name });
      },
      requestPhone: (input) => {
        if (!session) return;
        dispatch({ type: 'requestPhone', input, personName: session.name, oldPhone: session.phone });
      },
      decide: (id, status) => {
        const approval = ledger.approvals.find((item) => item.id === id);
        dispatch({ type: 'decide', id, status });
        if (approval?.kind === 'phone' && status === 'approved' && approval.newPhone && session?.occupantId === approval.occupantId) {
          setSession({ ...session, phone: approval.newPhone });
        }
      },
      toggleHra: () => dispatch({ type: 'toggleHra' }),
      readNotices: () => dispatch({ type: 'readNotices' }),
    };
  }, [ledger, ready, session, toast]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function useReducerSafe(initial: Ledger): [Ledger, (action: Action) => void] {
  const [state, setState] = useState(initial);
  const dispatch = (action: Action) => setState((current) => reduce(current, action));
  return [state, dispatch];
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
