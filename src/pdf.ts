import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { escapeHtml, formatDay, formatINR, maskAadhaar, maskGst, maskPan, phoneDisplay } from './format';
import type { Ledger, Property } from './types';

export async function shareAgreement(property: Property, ledger: Ledger): Promise<void> {
  const owner = ledger.owner;
  const tenants = property.occupants
    .map((occupant) => {
      const pan = ledger.hraPanOnSlips || property.kind === 'shop' ? occupant.pan : maskPan(occupant.pan);
      return `<li><strong>${escapeHtml(occupant.name)}</strong> · ${escapeHtml(phoneDisplay(occupant.phone))} · ${escapeHtml(occupant.email)} · PAN ${escapeHtml(pan)} · Aadhaar ${escapeHtml(maskAadhaar(occupant.aadhaar))} · share ${escapeHtml(formatINR(occupant.share))}</li>`;
    })
    .join('');
  const ownerPan = ledger.hraPanOnSlips || property.kind === 'shop' ? owner.pan : `${maskPan(owner.pan)} (withheld on HRA copies)`;
  const gst = property.gstin ? `<p>Shop GSTIN: ${escapeHtml(property.gstin)}</p>` : '';
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 0; }
    body { margin: 0; color: #1A2332; font-family: Arial, sans-serif; }
    .stamp {
      height: 4in;
      box-sizing: border-box;
      border-bottom: 1px dashed #94A3B8;
      padding: 0 48px 16px;
      display: flex;
      align-items: flex-end;
      color: #64748B;
      font-size: 12px;
    }
    .page { padding: 28px 48px 56px; }
    h1 { color: #2B4C7E; font-size: 22px; margin: 0 0 4px; }
    h2 { color: #2B4C7E; font-size: 15px; margin: 22px 0 8px; }
    p, li { font-size: 13px; line-height: 1.5; }
    .meta { color: #5C6B80; font-size: 12px; }
  </style>
</head>
<body>
  <div class="stamp">4-inch blank margin reserved for the Tamil Nadu e-stamp certificate. Do not print over this area.</div>
  <div class="page">
    <p class="meta">${escapeHtml(owner.firm)} · PropAxis ledger</p>
    <h1>Rental agreement</h1>
    <p class="meta">${escapeHtml(property.kind === 'shop' ? 'Commercial premises' : 'Residential premises, let as one unit')}</p>
    <h2>Parties</h2>
    <p><strong>Owner:</strong> ${escapeHtml(owner.name)}, ${escapeHtml(owner.firm)}, ${escapeHtml(phoneDisplay(owner.phone))}, ${escapeHtml(owner.email)}, PAN ${escapeHtml(ownerPan)}.</p>
    <p><strong>Tenant${property.occupants.length > 1 ? 's' : ''}:</strong></p>
    <ul>${tenants || '<li>Vacant — no official contact on file.</li>'}</ul>
    <h2>Premises</h2>
    <p>${escapeHtml(property.name)}<br/>${escapeHtml(property.address)}<br/>${property.areaSqft ? `${property.areaSqft} sq ft · ` : ''}Agreement date ${escapeHtml(formatDay(property.agreementDate))}</p>
    ${gst}
    <h2>Rent, EB, and advance</h2>
    <p>Monthly rent ${escapeHtml(formatINR(property.rent))}, payable on or before the 5th. Current EB reading charge ${escapeHtml(formatINR(property.ebAmount))} for ${property.ebUnits} units at ${escapeHtml(formatINR(property.ebRate))} per unit. Interest-free advance held: ${escapeHtml(formatINR(property.advance))}.</p>
    <p>${property.kind === 'shared-home' ? 'This shared home is one household and one rent unit. Co-occupant shares are only a collection convenience.' : 'The premises are let as a single unit.'}</p>
    <h2>House rent and tax</h2>
    <p>${property.kind === 'shop' ? 'This is commercial rent. It is not an HRA receipt.' : 'This agreement supports House Rent Allowance claims for the household. The owner PAN is printed only when the HRA PAN toggle is on.'}</p>
    <p>Jurisdiction: Chennai, Tamil Nadu. Generated from PropAxis on ${escapeHtml(formatDay(new Date().toISOString()))}.</p>
  </div>
</body>
</html>`;

  const file = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    dialogTitle: `${property.name} e-stamp agreement`,
    UTI: 'com.adobe.pdf',
  });
}
