import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Determines whether a booking is eligible for invoice download.
 */
export function isInvoiceDownloadable(booking) {
  if (!booking) return false;
  return (
    booking.status === 'Completed' ||
    booking.paymentStatus === 'Paid' ||
    booking.paymentStatus === 'Released' ||
    Boolean(booking.isPaid)
  );
}

/**
 * Formats an amount cleanly using ASCII "Rs." for standard jsPDF Helvetica fonts.
 */
function formatInrPdf(amount) {
  const numeric = Number(amount || 0);
  return `Rs. ${numeric.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Formats a date or timestamp safely for display in the PDF invoice.
 */
function formatPdfTimestamp(dateInput) {
  if (!dateInput) return 'N/A';
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
  return parsed.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Generates and downloads a branded SkillBridge PDF invoice for a Completed/Paid booking.
 * Returns the generated filename on success.
 */
export function generateInvoicePdf(booking) {
  if (!isInvoiceDownloadable(booking)) {
    throw new Error('Invoice can only be generated for Completed or Paid bookings.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const bookingId = String(booking._id || '000000');
  const shortId = bookingId.slice(-8).toUpperCase();
  const invoiceNumber = `INV-${shortId}`;

  const isPaid =
    Boolean(booking.isPaid) ||
    booking.paymentStatus === 'Paid' ||
    booking.paymentStatus === 'Released';
  const displayPaymentStatus = isPaid
    ? 'Paid'
    : booking.paymentStatus === 'Held_in_Escrow'
    ? 'Paid (In Escrow)'
    : 'Cash Pending';

  const completedTimestamp =
    booking.completedAt || booking.updatedAt || booking.date || new Date().toISOString();
  const providerName = booking.provider?.name || 'Verified Provider';
  const customerName = booking.customer?.name || 'Customer';
  const paymentMethod = booking.paymentMethod === 'Cash' ? 'Cash' : 'Online';
  const basePrice = Number(booking.basePrice || booking.totalPrice || 0);
  const totalPrice = Number(booking.totalPrice || basePrice);
  const surgeAmount = Math.max(0, totalPrice - basePrice);

  // Header Banner
  doc.setFillColor(79, 70, 229); // Indigo-600
  doc.rect(0, 0, pageWidth, 108, 'F');

  // SkillBridge Vector Logo Badge
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(40, 28, 44, 44, 8, 8, 'F');
  doc.setTextColor(79, 70, 229);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('SB', 49, 56);

  // Brand Title & Tagline
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('SkillBridge', 96, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Local Service Provider Finder & Booking Platform', 96, 65);

  // Invoice Label on Right
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('SERVICE INVOICE', pageWidth - 40, 46, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Invoice #: ${invoiceNumber}`, pageWidth - 40, 64, { align: 'right' });

  // Paid Status Pill in Header
  doc.setFillColor(isPaid ? 16 : 245, isPaid ? 185 : 158, isPaid ? 129 : 11);
  doc.roundedRect(pageWidth - 130, 74, 90, 20, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`STATUS: ${isPaid ? 'PAID' : displayPaymentStatus.toUpperCase()}`, pageWidth - 85, 87, {
    align: 'center',
  });

  // Booking & Invoice Details Block
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Booking & Transaction Details', 40, 140);

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, 148, pageWidth - 80, 96, 6, 6, 'FD');

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Booking ID:', 54, 170);
  doc.text('Completed Date:', 54, 190);
  doc.text('Scheduled Slot:', 54, 210);
  doc.text('Payment Method:', 54, 230);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(bookingId, 152, 170);
  doc.text(formatPdfTimestamp(completedTimestamp), 152, 190);
  doc.text(
    `${booking.bookingDateKey || 'N/A'} (${booking.timeSlot || 'Standard'})`,
    152,
    210
  );
  doc.text(`${paymentMethod} (${displayPaymentStatus})`, 152, 230);

  // Provider & Customer Info on Right Half
  const rightColX = pageWidth / 2 + 20;
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Provider:', rightColX, 170);
  doc.text('Customer:', rightColX, 190);
  doc.text('Service Location:', rightColX, 210);
  doc.text('Invoice Status:', rightColX, 230);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(providerName, rightColX + 95, 170);
  doc.text(customerName, rightColX + 95, 190);
  const clippedAddress =
    String(booking.address || 'Local Area').length > 32
      ? `${String(booking.address).slice(0, 32)}...`
      : String(booking.address || 'Local Area');
  doc.text(clippedAddress, rightColX + 95, 210);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(isPaid ? 5 : 180, isPaid ? 150 : 83, isPaid ? 105 : 9);
  doc.text(displayPaymentStatus, rightColX + 95, 230);

  const isRemoteSession =
    booking.serviceType === 'Remote Support' || booking.callDurationSeconds > 0;
  const durationMinutes =
    booking.callDurationSeconds > 0
      ? Math.max(1, Math.ceil(booking.callDurationSeconds / 60))
      : 0;
  const itemLabel = isRemoteSession
    ? `${booking.serviceCategory || 'Remote Support'} (${
        durationMinutes > 0
          ? `${durationMinutes} min • ${
              booking.billingMode === 'Per_Minute'
                ? `Rs. ${booking.ratePerMinute || 15}/min`
                : 'Fixed Fee'
            }`
          : 'Remote Video Consultation'
      })`
    : booking.serviceCategory || 'Home Service';

  // Itemized Table using jspdf-autotable
  autoTable(doc, {
    startY: 268,
    margin: { left: 40, right: 40 },
    head: [['Service Category', 'Payment Method', 'Payment Status', 'Price']],
    body: [
      [
        itemLabel,
        paymentMethod,
        displayPaymentStatus,
        formatInrPdf(basePrice),
      ],
      ...(surgeAmount > 0
        ? [
            [
              `Peak / Late-Hour Surge (${booking.surgeMultiplier}x)`,
              paymentMethod,
              displayPaymentStatus,
              formatInrPdf(surgeAmount),
            ],
          ]
        : []),
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [79, 70, 229],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 10,
      cellPadding: 8,
    },
    bodyStyles: {
      textColor: [30, 41, 59],
      fontSize: 10,
      cellPadding: 8,
    },
    columnStyles: {
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const tableEndY = doc.lastAutoTable?.finalY || 360;

  // Problem Summary Box
  if (booking.problemDescription) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text('Service Scope / Description:', 40, tableEndY + 28);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    const wrappedDesc = doc.splitTextToSize(booking.problemDescription, pageWidth - 260);
    doc.text(wrappedDesc, 40, tableEndY + 44);
  }

  // Grand Total Box on Right
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(pageWidth - 210, tableEndY + 18, 170, 56, 6, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(67, 56, 202);
  doc.text('TOTAL AMOUNT', pageWidth - 196, tableEndY + 38);
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(formatInrPdf(totalPrice), pageWidth - 54, tableEndY + 60, { align: 'right' });

  // Footer
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(226, 232, 240);
  doc.line(40, pageHeight - 64, pageWidth - 40, pageHeight - 64);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated electronically by SkillBridge • Verified Booking #${shortId}`,
    40,
    pageHeight - 44
  );
  doc.text(`Status: ${displayPaymentStatus} • Method: ${paymentMethod}`, pageWidth - 40, pageHeight - 44, {
    align: 'right',
  });

  const fileName = `SkillBridge-Invoice-${shortId}.pdf`;
  doc.save(fileName);
  return fileName;
}
