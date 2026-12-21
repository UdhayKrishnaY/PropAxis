export type Role = 'owner' | 'shop' | 'home';
export type PropertyKind = 'shop' | 'home' | 'shared-home';
export type PayStatus = 'paid' | 'unpaid' | 'pending';
export type UnitStatus = PayStatus | 'vacant';
export type DetailTab = 'rent' | 'tenant' | 'vault' | 'chat';
export type Cover = 'rent' | 'eb' | 'both';

export interface Occupant {
  id: string;
  name: string;
  phone: string;
  email: string;
  pan: string;
  aadhaar: string;
  share: number;
  shareStatus: PayStatus;
  paidAt?: string;
  primary?: boolean;
}

export interface ChatMessage {
  id: string;
  from: 'owner' | 'tenant';
  author: string;
  text: string;
  at: string;
}

export interface Issue {
  id: string;
  title: string;
  detail: string;
  category: string;
  status: 'open' | 'in-progress' | 'resolved';
  raisedBy: string;
  at: string;
}

export interface RentSlip {
  id: string;
  number: string;
  period: string;
  rent: number;
  eb: number;
  paidAt: string;
  hra: boolean;
}

export interface VaultDoc {
  id: string;
  title: string;
  detail: string;
}

export interface Property {
  id: string;
  name: string;
  kind: PropertyKind;
  address: string;
  areaSqft: number;
  rent: number;
  ebAmount: number;
  ebUnits: number;
  ebRate: number;
  ebStatus: PayStatus;
  status: UnitStatus;
  paidAt?: string;
  dueLabel: string;
  advance: number;
  gstin?: string;
  occupants: Occupant[];
  messages: ChatMessage[];
  issues: Issue[];
  slips: RentSlip[];
  docs: VaultDoc[];
  agreementDate: string;
}

export interface Expense {
  id: string;
  date: string;
  head: string;
  propertyName: string;
  amount: number;
  deductible: boolean;
  note: string;
}

export interface Approval {
  id: string;
  kind: 'utr' | 'phone';
  status: 'pending' | 'approved' | 'rejected';
  propertyId: string;
  occupantId?: string;
  personName: string;
  amount?: number;
  utr?: string;
  imageUri?: string;
  covers?: Cover;
  oldPhone?: string;
  newPhone?: string;
  reason?: string;
  createdAt: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
}

export interface OwnerProfile {
  name: string;
  phone: string;
  email: string;
  upi: string;
  pan: string;
  city: string;
  firm: string;
}

export interface Ledger {
  version: 1;
  owner: OwnerProfile;
  hraPanOnSlips: boolean;
  properties: Property[];
  expenses: Expense[];
  approvals: Approval[];
  notices: Notice[];
}

export interface Session {
  role: Role;
  name: string;
  phone: string;
  email: string;
  propertyId?: string;
  occupantId?: string;
  sampleBanner?: boolean;
}

export type LoginHit =
  | { kind: 'owner' }
  | { kind: 'tenant'; role: 'shop' | 'home'; propertyId: string; occupantId: string };

export type DashStackParams = {
  DashboardHome: undefined;
  PropertyDetail: { propertyId: string; tab?: DetailTab };
};
