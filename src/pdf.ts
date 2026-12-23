import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { escapeHtml, formatDay, formatINR, formatWhen, maskAadhaar, maskGst, maskPan, phoneDisplay } from './format';
import type { Ledger, Property, RentSlip } from './types';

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

export async function shareRentSlipPdf(slip: RentSlip, property: Property, ledger: Ledger): Promise<void> {
  const owner = ledger.owner;
  const isShop = property.kind === 'shop';
  const showPan = ledger.hraPanOnSlips && slip.hra && Boolean(owner.pan);
  const tenantLine = slip.hra
    ? property.occupants.map((o) => o.name).join(', ')
    : property.occupants[0]?.name ?? 'the tenant';
  const total = slip.rent + slip.eb;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 24px; }
    body { margin: 0; color: #1A2332; font-family: Arial, sans-serif; padding: 16px; }
    .box { border: 1px solid #CBD5E1; border-radius: 12px; padding: 24px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2B4C7E; padding-bottom: 14px; }
    .brand { color: #2B4C7E; font-size: 20px; font-weight: 800; }
    .badge { background: #ECFDF5; color: #047857; border: 1px solid #10B981; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .muted { color: #5C6B80; font-size: 12px; margin-top: 4px; }
    .grid { display: flex; justify-content: space-between; gap: 20px; margin-top: 18px; }
    .col { flex: 1; font-size: 13px; line-height: 1.6; }
    .label { font-size: 11px; text-transform: uppercase; color: #64748B; font-weight: 700; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
    th, td { border-bottom: 1px solid #E2E8F0; padding: 10px 4px; text-align: left; }
    td.amt, th.amt { text-align: right; }
    .total td { font-weight: 800; font-size: 16px; border-top: 2px solid #2B4C7E; border-bottom: 2px solid #2B4C7E; }
    .foot { margin-top: 18px; font-size: 12px; color: #5C6B80; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="box">
    <div class="top">
      <div>
        <div class="brand">${escapeHtml(owner.firm)}</div>
        <div class="muted">${slip.hra ? 'HRA Rent Slip' : 'Commercial Rent Receipt'} · Non-GST</div>
      </div>
      <div class="badge">PAID</div>
    </div>

    <div class="grid">
      <div class="col">
        <div class="label">Received From</div>
        <div><strong>${escapeHtml(tenantLine || 'Tenant')}</strong></div>
        <div>Unit: ${escapeHtml(property.name)}</div>
        <div>Address: ${escapeHtml(property.address)}</div>
        ${isShop && property.gstin ? `<div>Tenant Shop GST Ref: ${escapeHtml(maskGst(property.gstin))}</div>` : ''}
      </div>
      <div class="col">
        <div class="label">Owner Details</div>
        <div><strong>${escapeHtml(owner.name)}</strong></div>
        <div>Phone: ${escapeHtml(phoneDisplay(owner.phone))}</div>
        <div>UPI: ${escapeHtml(owner.upi)}</div>
        ${showPan ? `<div>Owner PAN (HRA): ${escapeHtml(maskPan(owner.pan))}</div>` : ''}
        <div>Slip #: ${escapeHtml(slip.number)}</div>
        <div>Period: ${escapeHtml(slip.period)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="amt">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Monthly Rent (${escapeHtml(slip.period)})</td>
          <td class="amt">${escapeHtml(formatINR(slip.rent))}</td>
        </tr>
        <tr>
          <td>EB / Electricity Bill</td>
          <td class="amt">${escapeHtml(formatINR(slip.eb))}</td>
        </tr>
        <tr class="total">
          <td>Total Received</td>
          <td class="amt">${escapeHtml(formatINR(total))}</td>
        </tr>
      </tbody>
    </table>

    <div class="foot">
      <div><strong>Received:</strong> ${escapeHtml(formatWhen(slip.paidAt))}</div>
      <div>Note: Clean non-GST receipt. Owner is not GST-registered.</div>
    </div>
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
    dialogTitle: `Rent Slip ${slip.number} - ${property.name}`,
    UTI: 'com.adobe.pdf',
  });
}
