import type { PayStatus, Property, UnitStatus } from './types';

export interface RentPosition {
  collected: number;
  pending: number;
  awaiting: number;
}

export function rentPosition(property: Property): RentPosition {
  if (property.status === 'vacant') return { collected: 0, pending: 0, awaiting: 0 };
  if (property.kind === 'shared-home') {
    return property.occupants.reduce<RentPosition>(
      (acc, occupant) => {
        if (occupant.shareStatus === 'paid') acc.collected += occupant.share;
        else if (occupant.shareStatus === 'pending') acc.awaiting += occupant.share;
        else acc.pending += occupant.share;
        return acc;
      },
      { collected: 0, pending: 0, awaiting: 0 },
    );
  }
  if (property.status === 'paid') return { collected: property.rent, pending: 0, awaiting: 0 };
  if (property.status === 'pending') return { collected: 0, pending: 0, awaiting: property.rent };
  return { collected: 0, pending: property.rent, awaiting: 0 };
}

export function ledgerTotals(properties: Property[]) {
  return properties.reduce(
    (acc, property) => {
      const part = rentPosition(property);
      acc.collected += part.collected;
      acc.pending += part.pending;
      acc.awaiting += part.awaiting;
      if (property.status !== 'vacant' && property.ebStatus !== 'paid') acc.ebDue += property.ebAmount;
      return acc;
    },
    { collected: 0, pending: 0, awaiting: 0, ebDue: 0 },
  );
}

export type BoardFilter = 'all' | 'shops' | 'homes' | 'unpaid' | 'vacant';

export function matchesFilter(property: Property, filter: BoardFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'shops') return property.kind === 'shop';
  if (filter === 'homes') return property.kind === 'home' || property.kind === 'shared-home';
  if (filter === 'vacant') return property.status === 'vacant';
  if (property.status === 'vacant') return false;
  if (property.kind === 'shared-home') return property.occupants.some((occupant) => occupant.shareStatus !== 'paid');
  return property.status === 'unpaid' || property.status === 'pending';
}

export function displayStatus(property: Property): UnitStatus {
  if (property.status === 'vacant') return 'vacant';
  if (property.kind === 'shared-home') {
    const states = property.occupants.map((occupant) => occupant.shareStatus);
    if (states.every((state) => state === 'paid')) return 'paid';
    if (states.some((state) => state === 'pending')) return 'pending';
    return 'unpaid';
  }
  return property.status;
}

export function kindLabel(kind: Property['kind']): string {
  if (kind === 'shop') return 'Shop';
  if (kind === 'shared-home') return 'Shared Home';
  return 'Home';
}

export function statusLabel(status: PayStatus | UnitStatus): string {
  if (status === 'paid') return 'Paid';
  if (status === 'pending') return 'Awaiting approval';
  if (status === 'vacant') return 'Vacant';
  return 'Unpaid';
}
