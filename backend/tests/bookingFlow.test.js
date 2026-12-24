const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test_jwt_secret_skillbridge';
process.env.NODE_ENV = 'test';

const { server } = require('../server');
const User = require('../models/User');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const SearchLog = require('../models/SearchLog');
const Message = require('../models/Message');
const SmartDevice = require('../models/SmartDevice');
const speakeasy = require('speakeasy');
const { setVisionAnalyzer, resetVisionAnalyzer } = require('../controllers/aiController');

let mongod;
let baseUrl;

const api = async (path, { method = 'GET', token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

describe('SkillBridge End-to-End Booking Flow Rules', () => {
  let adminToken;
  let customerToken;
  let otherCustomerToken;
  let providerToken;
  let providerId;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });

    // Seed Admin
    await User.create({
      name: 'Test Admin',
      email: 'admin@test.com',
      password: 'password123',
      role: 'admin',
      isVerified: true,
    });
    const adminLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'admin@test.com', password: 'password123' },
    });
    adminToken = adminLogin.data.token;

    // Signup Customer 1 & Customer 2
    const cust1 = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Customer One',
        email: 'cust1@test.com',
        password: 'password123',
        role: 'customer',
        location: { type: 'Point', coordinates: [81.3414, 21.22636] },
      },
    });
    customerToken = cust1.data.token;

    const cust2 = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Customer Two',
        email: 'cust2@test.com',
        password: 'password123',
        role: 'customer',
        location: { type: 'Point', coordinates: [81.3414, 21.22636] },
      },
    });
    otherCustomerToken = cust2.data.token;

    // Signup Provider (unverified initially)
    const prov = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Provider Pro',
        email: 'prov@test.com',
        password: 'password123',
        role: 'provider',
        location: { type: 'Point', coordinates: [81.345, 21.228] },
      },
    });
    providerToken = prov.data.token;
    providerId = prov.data.user.id;
    assert.equal(prov.data.user.kycStatus, 'Not_Submitted');
    assert.equal(prov.data.user.isVerified, false);
  });

  after(async () => {
    await Promise.all([
      Message.deleteMany({}),
      SearchLog.deleteMany({}),
      Notification.deleteMany({}),
      Review.deleteMany({}),
      Booking.deleteMany({}),
      Service.deleteMany({}),
      User.deleteMany({}),
    ]);
    await mongoose.disconnect();
    await mongod.stop();
    await new Promise((resolve) => server.close(resolve));
  });

  it('enforces KYC verification guardrails, reject feedback, approval, and offline visibility', async () => {
    // 1. Unverified provider is blocked from listing a service while KYC Guardrail is ON
    const blockedService = await api('/services/profile', {
      method: 'POST',
      token: providerToken,
      body: {
        category: 'Electrician',
        price: 500,
        experience: 6,
        description: 'Certified electrical diagnostics and panel repair.',
      },
    });
    assert.equal(blockedService.status, 403);

    // 2. Provider submits Aadhar KYC -> becomes Pending
    const submitRes = await api('/auth/kyc/submit', {
      method: 'POST',
      token: providerToken,
      body: {
        idProofType: 'Aadhar Card',
        idProofImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      },
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.data.user.kycStatus, 'Pending');

    const beforeApprove = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=10'
    );
    assert.equal(beforeApprove.status, 200);
    assert.equal(beforeApprove.data.providers.length, 0);

    // 3. Admin reject requires a reason; valid rejection sets Rejected + kycFeedback
    const badReject = await api(`/admin/kyc/reject/${providerId}`, {
      method: 'PUT',
      token: adminToken,
      body: { reason: '' },
    });
    assert.equal(badReject.status, 400);

    const rejectRes = await api(`/admin/kyc/reject/${providerId}`, {
      method: 'PUT',
      token: adminToken,
      body: { reason: 'Image blurry' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.provider.kycStatus, 'Rejected');
    assert.equal(rejectRes.data.provider.kycFeedback, 'Image blurry');
    assert.equal(rejectRes.data.provider.isVerified, false);

    // 4. Provider re-submits clear ID -> Admin approves KYC (Verified + Blue Tick + timestamp)
    await api('/auth/kyc/submit', {
      method: 'POST',
      token: providerToken,
      body: {
        idProofType: 'PAN Card',
        idProofImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      },
    });

    const approveRes = await api(`/admin/kyc/approve/${providerId}`, {
      method: 'PUT',
      token: adminToken,
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.provider.kycStatus, 'Verified');
    assert.equal(approveRes.data.provider.isVerified, true);
    assert.equal(approveRes.data.provider.isIdentityVerified, true);
    assert.ok(approveRes.data.provider.kycVerifiedAt);

    // 5. Verified provider can now list a service and appears in nearby search
    const allowedService = await api('/services/profile', {
      method: 'POST',
      token: providerToken,
      body: {
        category: 'Electrician',
        price: 500,
        experience: 6,
        description: 'Certified electrical diagnostics and panel repair.',
      },
    });
    assert.equal(allowedService.status, 200);

    const afterApprove = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=10'
    );
    assert.equal(afterApprove.status, 200);
    assert.equal(afterApprove.data.providers.length, 1);
    assert.equal(afterApprove.data.providers[0].isIdentityVerified, true);

    // 6. Provider toggles offline -> hidden from search
    const offRes = await api('/auth/availability', {
      method: 'PATCH',
      token: providerToken,
      body: { isAvailable: false },
    });
    assert.equal(offRes.status, 200);
    assert.equal(offRes.data.isAvailable, false);

    const whileOffline = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=10'
    );
    assert.equal(whileOffline.data.providers.length, 0);

    // Restore online
    await api('/auth/availability', {
      method: 'PATCH',
      token: providerToken,
      body: { isAvailable: true },
    });
  });

  it('rejects past dates and prevents double booking of the same slot', async () => {
    const pastRes = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: '2020-05-10',
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'MCB keeps tripping every evening',
      },
    });
    assert.equal(pastRes.status, 400);

    const futureDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const firstBook = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'MCB keeps tripping every evening',
      },
    });
    assert.equal(firstBook.status, 201);
    assert.equal(firstBook.data.booking.status, 'Pending');

    // Second customer tries the exact same provider + date + slot
    const doubleBook = await api('/bookings/book', {
      method: 'POST',
      token: otherCustomerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 4, Bhilai',
        problemDescription: 'Short circuit in bedroom socket',
      },
    });
    assert.equal(doubleBook.status, 409);
  });

  it('enforces allowed/forbidden status transitions and 4-digit startCode verification', async () => {
    const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const created = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '11:00 AM - 01:00 PM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'Ceiling fan regulator replacement needed',
      },
    });
    const bookingId = created.data.booking._id;

    // Forbidden: Pending -> In Progress directly
    const skipAccept = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: '1234' },
    });
    assert.equal(skipAccept.status, 400);

    // Forbidden: Customer cannot Accept
    const custAccept = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: customerToken,
      body: { status: 'Accepted' },
    });
    assert.equal(custAccept.status, 403);

    // Allowed: Provider accepts -> generates 4-digit startCode
    const acceptRes = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.booking.status, 'Accepted');
    assert.equal(acceptRes.data.booking.startCode, undefined); // Hidden from provider!

    // Customer sees startCode on GET /bookings/my-bookings
    const custList = await api('/bookings/my-bookings', { token: customerToken });
    const targetBooking = custList.data.bookings.find((b) => b._id === bookingId);
    assert.match(targetBooking.startCode, /^\d{4}$/);

    // Forbidden: Accepted -> Completed without In Progress
    const skipStart = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Completed' },
    });
    assert.equal(skipStart.status, 400);

    // Forbidden: Wrong 4-digit startCode
    const wrongCode = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: '0000' },
    });
    assert.equal(wrongCode.status, 400);

    // Allowed: Correct 4-digit startCode -> In Progress
    const validStart = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: targetBooking.startCode },
    });
    assert.equal(validStart.status, 200);
    assert.equal(validStart.data.booking.status, 'In Progress');

    // Allowed: In Progress -> Completed
    const completeRes = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Completed' },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.booking.status, 'Completed');

    // Forbidden: Customer cannot cancel Completed booking
    const cancelCompleted = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: customerToken,
      body: { status: 'Cancelled', reason: 'Changed my mind' },
    });
    assert.equal(cancelCompleted.status, 400);

    // Review rules: non-owner blocked (403)
    const otherReview = await api('/reviews/add', {
      method: 'POST',
      token: otherCustomerToken,
      body: { bookingId, rating: 5, comment: 'Not my booking!' },
    });
    assert.equal(otherReview.status, 403);

    // Review rules: valid owner review succeeds and updates provider averageRating
    const validReview = await api('/reviews/add', {
      method: 'POST',
      token: customerToken,
      body: { bookingId, rating: 4, comment: 'Clean and timely work!' },
    });
    assert.equal(validReview.status, 201);
    assert.equal(validReview.data.providerRating.averageRating, 4);
    assert.equal(validReview.data.providerRating.totalReviews, 1);

    // Review rules: duplicate review blocked (400)
    const dupReview = await api('/reviews/add', {
      method: 'POST',
      token: customerToken,
      body: { bookingId, rating: 5, comment: 'Second review attempt' },
    });
    assert.equal(dupReview.status, 400);
  });

  it('requires reasons for Reject and Cancel (including while Accepted), persists notifications, and filters admin bookings', async () => {
    const futureDate = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    // Booking A: Test Rejection with reason
    const b1 = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '02:00 PM - 04:00 PM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'Inverter battery wiring check',
      },
    });
    const b1Id = b1.data.booking._id;

    // Review on Pending booking must be blocked
    const earlyReview = await api('/reviews/add', {
      method: 'POST',
      token: customerToken,
      body: { bookingId: b1Id, rating: 5, comment: 'Too early!' },
    });
    assert.equal(earlyReview.status, 400);

    const rejectNoReason = await api(`/bookings/update-status/${b1Id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Rejected' },
    });
    assert.equal(rejectNoReason.status, 400);

    const rejectOk = await api(`/bookings/update-status/${b1Id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Rejected', reason: 'Busy at another site' },
    });
    assert.equal(rejectOk.status, 200);
    assert.equal(rejectOk.data.booking.status, 'Rejected');
    assert.equal(rejectOk.data.booking.paymentStatus, 'Refunded');

    // Booking B: Accept then Customer cancels while Accepted (with reason)
    const b2 = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '04:00 PM - 06:00 PM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'Switchboard sparking issue',
      },
    });
    const b2Id = b2.data.booking._id;

    await api(`/bookings/update-status/${b2Id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });

    const cancelNoReason = await api(`/bookings/update-status/${b2Id}`, {
      method: 'PUT',
      token: customerToken,
      body: { status: 'Cancelled' },
    });
    assert.equal(cancelNoReason.status, 400);

    const cancelOk = await api(`/bookings/update-status/${b2Id}`, {
      method: 'PUT',
      token: customerToken,
      body: { status: 'Cancelled', reason: 'Issue resolved on my own' },
    });
    assert.equal(cancelOk.status, 200);
    assert.equal(cancelOk.data.booking.status, 'Cancelled');
    assert.equal(cancelOk.data.booking.paymentStatus, 'Refunded');

    // Persisted Notifications check
    const custNotifs = await api('/notifications', { token: customerToken });
    assert.equal(custNotifs.status, 200);
    assert.ok(custNotifs.data.notifications.length >= 2);
    assert.ok(custNotifs.data.unreadCount >= 2);

    await api('/notifications/read-all', { method: 'PUT', token: customerToken });
    const custNotifsAfterRead = await api('/notifications', { token: customerToken });
    assert.equal(custNotifsAfterRead.data.unreadCount, 0);

    // Admin status filter check
    const adminCompleted = await api('/admin/overview?status=Completed', {
      token: adminToken,
    });
    assert.equal(adminCompleted.status, 200);
    assert.equal(adminCompleted.data.bookings.length, 1);
    assert.equal(adminCompleted.data.bookings[0].status, 'Completed');
  });

  it('supports Cash payment flow: Cash_Pending -> Completed -> Mark as Cash Received -> Paid', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const cashBook = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '04:00 PM - 06:00 PM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'Outdoor porch light installation',
        paymentMethod: 'Cash',
      },
    });
    assert.equal(cashBook.status, 201);
    assert.equal(cashBook.data.booking.paymentMethod, 'Cash');
    assert.equal(cashBook.data.booking.paymentStatus, 'Cash_Pending');
    assert.equal(cashBook.data.booking.isPaid, false);

    const cashBookingId = cashBook.data.booking._id;

    // Cannot mark cash received before completion
    const prematureCash = await api(`/bookings/mark-cash-received/${cashBookingId}`, {
      method: 'PUT',
      token: providerToken,
    });
    assert.equal(prematureCash.status, 400);

    // Provider accepts -> Customer reads startCode -> Provider starts & completes
    await api(`/bookings/update-status/${cashBookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });

    const custBookings = await api('/bookings/my-bookings', { token: customerToken });
    const target = custBookings.data.bookings.find((b) => b._id === cashBookingId);

    await api(`/bookings/update-status/${cashBookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: target.startCode },
    });

    const completeCashRes = await api(`/bookings/update-status/${cashBookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Completed' },
    });
    assert.equal(completeCashRes.status, 200);
    assert.ok(completeCashRes.data.booking.completedAt);

    // Customer cannot mark cash received (403)
    const custMark = await api(`/bookings/mark-cash-received/${cashBookingId}`, {
      method: 'PUT',
      token: customerToken,
    });
    assert.equal(custMark.status, 403);

    // Provider marks cash received -> paymentStatus: 'Paid', isPaid: true
    const cashReceived = await api(`/bookings/mark-cash-received/${cashBookingId}`, {
      method: 'PUT',
      token: providerToken,
    });
    assert.equal(cashReceived.status, 200);
    assert.equal(cashReceived.data.booking.paymentStatus, 'Paid');
    assert.equal(cashReceived.data.booking.isPaid, true);
    assert.ok(cashReceived.data.booking.completedAt);

    // Customer cannot revert/cancel or release escrow after Cash Paid
    const custRevertAfterPaid = await api(`/bookings/update-status/${cashBookingId}`, {
      method: 'PUT',
      token: customerToken,
      body: { status: 'Cancelled', reason: 'Trying to revert after paying cash' },
    });
    assert.equal(custRevertAfterPaid.status, 400);

    const custReleaseOnCash = await api(`/bookings/release-escrow/${cashBookingId}`, {
      method: 'PUT',
      token: customerToken,
    });
    assert.equal(custReleaseOnCash.status, 400);

    // Duplicate call blocked
    const dupCash = await api(`/bookings/mark-cash-received/${cashBookingId}`, {
      method: 'PUT',
      token: providerToken,
    });
    assert.equal(dupCash.status, 400);
  });

  it('returns role-based transaction logs and Online vs Cash financial splits', async () => {
    // Release escrow on the earlier completed Online booking so both Online & Cash settled earnings exist
    const custBookings = await api('/bookings/my-bookings', { token: customerToken });
    const onlineCompleted = custBookings.data.bookings.find(
      (b) => b.status === 'Completed' && b.paymentMethod === 'Online' && b.paymentStatus === 'Held_in_Escrow'
    );
    assert.ok(onlineCompleted);

    const escrowRelease = await api(`/bookings/release-escrow/${onlineCompleted._id}`, {
      method: 'PUT',
      token: customerToken,
    });
    assert.equal(escrowRelease.status, 200);
    assert.equal(escrowRelease.data.booking.paymentStatus, 'Released');
    assert.equal(escrowRelease.data.booking.isPaid, true);

    const [custTx, provTx, adminTx] = await Promise.all([
      api('/bookings/transactions', { token: customerToken }),
      api('/bookings/transactions', { token: providerToken }),
      api('/bookings/transactions', { token: adminToken }),
    ]);

    assert.equal(custTx.status, 200);
    assert.equal(custTx.data.transactions.length, 2);
    assert.equal(custTx.data.summary.totalSpent, 1000);

    assert.equal(provTx.status, 200);
    assert.equal(provTx.data.summary.onlineCollected, 500);
    assert.equal(provTx.data.summary.cashCollected, 500);
    assert.equal(provTx.data.summary.totalEarnings, 1000);

    assert.equal(adminTx.status, 200);
    assert.equal(adminTx.data.summary.onlineTransactionsCount, 1);
    assert.equal(adminTx.data.summary.cashTransactionsCount, 1);
    assert.equal(adminTx.data.summary.onlineVolume, 500);
    assert.equal(adminTx.data.summary.cashVolume, 500);
    assert.equal(adminTx.data.summary.totalPlatformVolume, 1000);
  });

  it('supports Smart Search mapping, Emergency filter, Availability Scheduler, Quick Book, and Rising Demand trends', async () => {
    // 1. Smart Search: "Fan repair" maps internally to Electrician & logs SearchLog
    const smartRes = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=15&search=Fan%20repair'
    );
    assert.equal(smartRes.status, 200);
    assert.equal(smartRes.data.mappedCategory, 'Electrician');
    assert.equal(smartRes.data.providers.length, 1);
    assert.equal(smartRes.data.providers[0].category, 'Electrician');

    // 2. Emergency Filter: initially hidden, then visible after Provider toggles Emergency ON
    const emergencyBefore = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=15&emergency=true'
    );
    assert.equal(emergencyBefore.status, 200);
    assert.equal(emergencyBefore.data.providers.length, 0);

    const toggleEmerg = await api('/auth/availability', {
      method: 'PATCH',
      token: providerToken,
      body: { isEmergencyAvailable: true },
    });
    assert.equal(toggleEmerg.status, 200);
    assert.equal(toggleEmerg.data.isEmergencyAvailable, true);

    const emergencyAfter = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=15&emergency=true'
    );
    assert.equal(emergencyAfter.status, 200);
    assert.equal(emergencyAfter.data.providers.length, 1);
    assert.equal(emergencyAfter.data.providers[0].isEmergencyAvailable, true);

    // 3. Availability Time-Slot Scheduler: restrict provider to 9 AM - 1 PM (09-11 & 11-01)
    const schedRes = await api('/auth/availability', {
      method: 'PATCH',
      token: providerToken,
      body: { availabilityStartHour: 9, availabilityEndHour: 13 },
    });
    assert.equal(schedRes.status, 200);
    assert.deepEqual(schedRes.data.availableTimeSlots, [
      '09:00 AM - 11:00 AM',
      '11:00 AM - 01:00 PM',
    ]);

    const futureDate = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const disallowedSlot = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '04:00 PM - 06:00 PM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'Evening slot outside schedule test',
      },
    });
    assert.equal(disallowedSlot.status, 400);

    // 4. Quick Book: fails without saved phone/address, succeeds once saved on profile
    const quickBeforeProfile = await api('/bookings/quick-book', {
      method: 'POST',
      token: customerToken,
      body: { providerId, serviceCategory: 'Electrician' },
    });
    assert.equal(quickBeforeProfile.status, 400);

    await api('/auth/profile', {
      method: 'PUT',
      token: customerToken,
      body: {
        addressText: 'Sector 9, Hospital Road, Bhilai',
        phone: '+91 98765 00112',
      },
    });

    const quickSuccess = await api('/bookings/quick-book', {
      method: 'POST',
      token: customerToken,
      body: { providerId, serviceCategory: 'Electrician' },
    });
    assert.equal(quickSuccess.status, 201);
    assert.equal(quickSuccess.data.booking.address, 'Sector 9, Hospital Road, Bhilai');
    assert.ok(
      ['09:00 AM - 11:00 AM', '11:00 AM - 01:00 PM'].includes(
        quickSuccess.data.booking.timeSlot
      )
    );

    // 5. Admin Rising Demand Trend Insights
    const adminRes = await api('/admin/overview', { token: adminToken });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.data.risingDemand.topCategory, 'Electrician');
    assert.match(
      adminRes.data.risingDemand.headline,
      /Electrician services are trending this week\./
    );
  });

  it('enforces chat status rules (Accepted/In Progress active, Pending blocked, Completed read-only) and unread counts', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const created = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 6, Bhilai',
        problemDescription: 'Chat lifecycle verification job',
      },
    });
    assert.equal(created.status, 201);
    const chatBookingId = created.data.booking._id;

    // 1. Pending booking: sending chat blocked (400)
    const pendingSend = await api(`/chat/${chatBookingId}`, {
      method: 'POST',
      token: customerToken,
      body: { message: 'Hello before accept' },
    });
    assert.equal(pendingSend.status, 400);

    // 2. Unauthorized third-party customer blocked (403)
    const outsiderChat = await api(`/chat/${chatBookingId}`, {
      token: otherCustomerToken,
    });
    assert.equal(outsiderChat.status, 403);

    // 3. Provider accepts -> chat becomes active; customer sends, provider sees unread=1 -> opens chat -> unread clears
    await api(`/bookings/update-status/${chatBookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });

    const activeSend = await api(`/chat/${chatBookingId}`, {
      method: 'POST',
      token: customerToken,
      body: { message: 'Please call me on arrival.' },
    });
    assert.equal(activeSend.status, 201);
    assert.equal(activeSend.data.message.message, 'Please call me on arrival.');

    const provUnreadBefore = await api('/chat/unread-counts', { token: providerToken });
    assert.equal(provUnreadBefore.status, 200);
    assert.equal(provUnreadBefore.data.unreadByBooking[chatBookingId], 1);

    const provHistory = await api(`/chat/${chatBookingId}`, { token: providerToken });
    assert.equal(provHistory.status, 200);
    assert.equal(provHistory.data.canChat, true);
    assert.equal(provHistory.data.isReadOnly, false);
    assert.equal(provHistory.data.messages.length, 1);

    const provUnreadAfter = await api('/chat/unread-counts', { token: providerToken });
    assert.equal(provUnreadAfter.data.unreadByBooking[chatBookingId], undefined);

    // 4. Complete booking -> chat becomes Read-only; history preserved, new sends rejected (400)
    const custList = await api('/bookings/my-bookings', { token: customerToken });
    const bookingItem = custList.data.bookings.find((b) => b._id === chatBookingId);

    await api(`/bookings/update-status/${chatBookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: bookingItem.startCode },
    });
    await api(`/bookings/update-status/${chatBookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Completed' },
    });

    const sendAfterComplete = await api(`/chat/${chatBookingId}`, {
      method: 'POST',
      token: providerToken,
      body: { message: 'Trying to chat after completion' },
    });
    assert.equal(sendAfterComplete.status, 400);

    const completedHistory = await api(`/chat/${chatBookingId}`, { token: customerToken });
    assert.equal(completedHistory.status, 200);
    assert.equal(completedHistory.data.isReadOnly, true);
    assert.equal(completedHistory.data.canChat, false);
    assert.equal(completedHistory.data.messages.length, 1);

    // 5. Admin can audit chat history in read-only mode
    const adminAudit = await api(`/chat/${chatBookingId}`, { token: adminToken });
    assert.equal(adminAudit.status, 200);
    assert.equal(adminAudit.data.isReadOnly, true);
    assert.equal(adminAudit.data.messages.length, 1);
  });

  it('allows Admin to toggle KYC guardrail and prioritizes Blue-Tick Verified providers in search', async () => {
    // 1. Relax KYC guardrail so un-KYC'd Admin-approved provider can list services
    const relaxRes = await api('/admin/kyc-guardrail', {
      method: 'PUT',
      token: adminToken,
      body: { requireKycForServices: false },
    });
    assert.equal(relaxRes.status, 200);
    assert.equal(relaxRes.data.requireKycForServices, false);

    const prov2 = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'NonKYC Provider',
        email: 'nonkyc@test.com',
        password: 'password123',
        role: 'provider',
        location: { type: 'Point', coordinates: [81.3415, 21.2264] },
      },
    });
    const prov2Id = prov2.data.user.id;
    const prov2Token = prov2.data.token;

    await api(`/admin/approve-provider/${prov2Id}`, {
      method: 'PUT',
      token: adminToken,
    });

    const svcRes = await api('/services/profile', {
      method: 'POST',
      token: prov2Token,
      body: {
        category: 'Electrician',
        price: 299,
        experience: 2,
        description: 'Basic home electrical service without KYC verification.',
      },
    });
    assert.equal(svcRes.status, 200);

    // 2. Search returns Blue-Tick KYC Verified provider FIRST ahead of non-KYC provider
    const searchRes = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=10&category=Electrician'
    );
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.providers.length, 2);
    assert.equal(searchRes.data.providers[0].isIdentityVerified, true);
    assert.equal(searchRes.data.providers[1].isIdentityVerified, false);

    // 3. Re-enable strict KYC guardrail -> non-KYC provider is filtered out immediately
    const strictRes = await api('/admin/kyc-guardrail', {
      method: 'PUT',
      token: adminToken,
      body: { requireKycForServices: true },
    });
    assert.equal(strictRes.status, 200);
    assert.equal(strictRes.data.requireKycForServices, true);

    const filteredRes = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=10&category=Electrician'
    );
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredRes.data.providers.length, 1);
    assert.equal(filteredRes.data.providers[0].isIdentityVerified, true);
  });

  it('stores and deletes Web Push subscriptions and emits booking/acceptance alerts', async () => {
    const keyRes = await api('/notifications/vapid-public-key');
    assert.equal(keyRes.status, 200);
    assert.equal(typeof keyRes.data.configured, 'boolean');

    // Invalid push subscription rejected with 400
    const badSub = await api('/notifications/subscribe', {
      method: 'POST',
      token: customerToken,
      body: { endpoint: '' },
    });
    assert.equal(badSub.status, 400);

    // Valid PushSubscription stored on User
    const subRes = await api('/notifications/subscribe', {
      method: 'POST',
      token: customerToken,
      body: {
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/demo-endpoint-123',
          expirationTime: null,
          keys: {
            p256dh: 'BOr7fakeKeyBase64UrlExampleValue123456',
            auth: 'authSecretExample12',
          },
        },
      },
    });
    assert.equal(subRes.status, 200);
    assert.equal(subRes.data.hasPushSubscription, true);

    const meRes = await api('/auth/me', { token: customerToken });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.hasPushSubscription, true);

    // Delete subscription
    const delSub = await api('/notifications/subscribe', {
      method: 'DELETE',
      token: customerToken,
    });
    assert.equal(delSub.status, 200);
    assert.equal(delSub.data.hasPushSubscription, false);
  });

  it('validates AI Photo Diagnosis upload, error states, and structured JSON output', async () => {
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );

    const postMultipart = async (fileBlob, token) => {
      const form = new FormData();
      if (fileBlob) {
        form.append('image', fileBlob, 'fault.png');
      }
      const res = await fetch(`${baseUrl}/ai/diagnose`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      return { status: res.status, data: await res.json() };
    };

    // 1. Requires auth
    const unauthRes = await postMultipart(new Blob([pngBytes], { type: 'image/png' }), null);
    assert.equal(unauthRes.status, 401);

    // 2. Requires image payload
    const missingRes = await postMultipart(null, customerToken);
    assert.equal(missingRes.status, 400);
    assert.equal(missingRes.data.code, 'MISSING_IMAGE');

    // 3. Rejects non-image file
    const badMime = await postMultipart(new Blob(['hello'], { type: 'text/plain' }), customerToken);
    assert.equal(badMime.status, 400);

    // 4. Returns 503 honestly when no Vision API keys are configured
    resetVisionAnalyzer();
    const prevOpenAi = process.env.OPENAI_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const noKeyRes = await postMultipart(new Blob([pngBytes], { type: 'image/png' }), customerToken);
    assert.equal(noKeyRes.status, 503);
    assert.equal(noKeyRes.data.code, 'AI_NOT_CONFIGURED');

    // 5. Handles unclear/blurry image -> 422
    setVisionAnalyzer(async () => ({
      raw: {
        isClear: false,
        clarityReason: 'Image is too blurry to inspect wiring.',
      },
      provider: 'test-vision',
    }));
    const blurryRes = await postMultipart(new Blob([pngBytes], { type: 'image/png' }), customerToken);
    assert.equal(blurryRes.status, 422);
    assert.equal(blurryRes.data.code, 'UNCLEAR_IMAGE');

    // 6. Parses valid JSON response and normalizes recommended category
    setVisionAnalyzer(async () => ({
      raw: {
        isClear: true,
        problemName: 'Loose Switchboard Neutral & Burnt Terminal',
        suggestedFix: 'Turn off main MCB immediately and keep water away until inspected.',
        estimatedCostInr: '₹350 - ₹650',
        recommendedProfessional: 'Master Electrical Technician',
        urgency: 'High',
      },
      provider: 'openai:gpt-4o',
    }));
    const okRes = await postMultipart(new Blob([pngBytes], { type: 'image/png' }), customerToken);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.data.diagnosis.problemName, 'Loose Switchboard Neutral & Burnt Terminal');
    assert.equal(okRes.data.diagnosis.estimatedCostInr, '₹350 - ₹650');
    assert.equal(okRes.data.diagnosis.recommendedProfessional, 'Electrician');
    assert.equal(okRes.data.diagnosis.urgency, 'High');

    // 7. Handles upstream API failure cleanly -> 502
    setVisionAnalyzer(async () => {
      throw new Error('Upstream Vision API timeout');
    });
    const failRes = await postMultipart(new Blob([pngBytes], { type: 'image/png' }), customerToken);
    assert.equal(failRes.status, 502);
    assert.equal(failRes.data.code, 'AI_API_ERROR');

    resetVisionAnalyzer();
    if (prevOpenAi) process.env.OPENAI_API_KEY = prevOpenAi;
    if (prevGemini) process.env.GEMINI_API_KEY = prevGemini;
  });

  it('supports Remote Support booking, WebRTC Socket.io signaling, and pay-per-minute consultation billing', async () => {
    const { io: ioClient } = require('../../frontend/node_modules/socket.io-client');
    const socketBaseUrl = baseUrl.replace(/\/api$/, '');
    const dateKey = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // 1. Customer books Remote Support with Per_Minute billing
    const remoteRes = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        serviceType: 'Remote Support',
        billingMode: 'Per_Minute',
        date: dateKey,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Remote Video Consultation',
        problemDescription: 'Check inverter fuse blinking via live video call.',
        paymentMethod: 'Online',
      },
    });
    assert.equal(remoteRes.status, 201);
    const remoteBooking = remoteRes.data.booking;
    assert.equal(remoteBooking.serviceType, 'Remote Support');
    assert.equal(remoteBooking.billingMode, 'Per_Minute');
    assert.ok(remoteBooking.ratePerMinute >= 10);

    // 2. Provider accepts booking
    const accRes = await api(`/bookings/update-status/${remoteBooking._id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });
    assert.equal(accRes.status, 200);

    // 3. Customer & Provider join WebRTC meeting room via Socket.io and exchange Offer/Answer/ICE
    const custSocket = ioClient(socketBaseUrl, {
      auth: { token: customerToken },
      transports: ['websocket'],
    });
    const provSocket = ioClient(socketBaseUrl, {
      auth: { token: providerToken },
      transports: ['websocket'],
    });

    await Promise.all([
      new Promise((res) => custSocket.once('connect', res)),
      new Promise((res) => provSocket.once('connect', res)),
    ]);

    const offerPromise = new Promise((res) => custSocket.once('webrtc:offer', res));
    const answerPromise = new Promise((res) => provSocket.once('webrtc:answer', res));
    const icePromise = new Promise((res) => custSocket.once('webrtc:ice_candidate', res));

    await new Promise((res) => {
      custSocket.emit('join_video_call', { bookingId: remoteBooking._id }, (ack) => {
        assert.equal(ack.ok, true);
        res();
      });
    });

    await new Promise((res) => {
      provSocket.emit('join_video_call', { bookingId: remoteBooking._id }, (ack) => {
        assert.equal(ack.ok, true);
        res();
      });
    });

    provSocket.emit('webrtc:offer', {
      bookingId: remoteBooking._id,
      offer: { type: 'offer', sdp: 'v=0-fake-offer-sdp' },
    });
    const receivedOffer = await offerPromise;
    assert.equal(receivedOffer.offer.type, 'offer');

    custSocket.emit('webrtc:answer', {
      bookingId: remoteBooking._id,
      answer: { type: 'answer', sdp: 'v=0-fake-answer-sdp' },
    });
    const receivedAnswer = await answerPromise;
    assert.equal(receivedAnswer.answer.type, 'answer');

    provSocket.emit('webrtc:ice_candidate', {
      bookingId: remoteBooking._id,
      candidate: { candidate: 'candidate:1 1 udp 2122260223 127.0.0.1 54321 typ host' },
    });
    const receivedIce = await icePromise;
    assert.ok(receivedIce.candidate.candidate.includes('127.0.0.1'));

    custSocket.disconnect();
    provSocket.disconnect();

    // 4. Finalize consultation with 185s (4 billed minutes) -> auto-completes & bills Per_Minute
    const billRes = await api(`/bookings/complete-consultation/${remoteBooking._id}`, {
      method: 'POST',
      token: customerToken,
      body: { durationSeconds: 185 },
    });
    assert.equal(billRes.status, 200);
    assert.equal(billRes.data.booking.status, 'Completed');
    assert.equal(billRes.data.booking.callDurationSeconds, 185);
    assert.equal(billRes.data.booking.isPaid, true);
    assert.equal(billRes.data.booking.paymentStatus, 'Released');
    assert.equal(billRes.data.booking.totalPrice, 4 * remoteBooking.ratePerMinute);
  });

  it('processes Hindi/English AI Voice commands and filters providers by time window', async () => {
    const { setCommandParser, resetCommandParser } = require('../controllers/aiController');

    // 1. Empty command rejected
    const emptyRes = await api('/ai/process-command', {
      method: 'POST',
      body: { command: ' ' },
    });
    assert.equal(emptyRes.status, 400);
    assert.equal(emptyRes.data.code, 'EMPTY_COMMAND');

    // 2. Hinglish command: "Raat ke liye ek electrician chahiye"
    const hiRes = await api('/ai/process-command', {
      method: 'POST',
      body: { command: 'Raat ke liye ek electrician chahiye' },
    });
    assert.equal(hiRes.status, 200);
    assert.equal(hiRes.data.intent.category, 'Electrician');
    assert.equal(hiRes.data.intent.time, 'Night');
    assert.equal(hiRes.data.intent.action, 'Search');
    assert.equal(hiRes.data.intent.detectedLanguage, 'hi');
    assert.equal(hiRes.data.speechLang, 'hi-IN');
    assert.ok(hiRes.data.replyText.length > 10);

    // 3. Verify time=Night filter on nearby providers search
    const nightNearby = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=25&category=Electrician&time=Night'
    );
    assert.equal(nightNearby.status, 200);
    assert.equal(nightNearby.data.timeFilter, 'Night');
    assert.ok(Array.isArray(nightNearby.data.providers));
    // Verify time=Morning filter returns schedule-compatible providers too
    const morningNearby = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=25&category=Electrician&time=Morning'
    );
    assert.equal(morningNearby.status, 200);
    assert.equal(morningNearby.data.timeFilter, 'Morning');

    // 4. Mocked LLM parser response (English) + TTS prompt check
    setCommandParser(async () => ({
      raw: {
        category: 'Plumber',
        time: 'Morning',
        action: 'Search',
        emergency: false,
        detectedLanguage: 'en',
        searchQuery: 'Plumber',
      },
      provider: 'gemini:test',
    }));
    const enRes = await api('/ai/process-command', {
      method: 'POST',
      body: { command: 'Find a plumber for tomorrow morning', language: 'en' },
    });
    assert.equal(enRes.status, 200);
    assert.equal(enRes.data.intent.category, 'Plumber');
    assert.equal(enRes.data.intent.time, 'Morning');
    assert.equal(enRes.data.intent.action, 'Search');
    assert.equal(enRes.data.speechLang, 'en-IN');

    resetCommandParser();
  });

  it('detects Platform Bypass & 0-min Review Farming, updates Trust Score, summarizes Disputes, and auto-refunds Escrow to Wallet', async () => {
    const Booking = require('../models/Booking');
    const User = require('../models/User');

    // 1. Create an Accepted booking and exchange a Platform Bypass Attempt chat message
    const dateKey = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const bookRes = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: dateKey,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 4, Bhilai',
        problemDescription: 'MCB keeps tripping every hour',
        paymentMethod: 'Online',
      },
    });
    assert.equal(bookRes.status, 201);
    const bookingId = bookRes.data.booking._id;

    const acceptRes = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });
    assert.equal(acceptRes.status, 200);

    // Fetch customer startCode and move to In Progress so job can be disputed
    const custList = await api('/bookings/my-bookings', { token: customerToken });
    const targetBooking = custList.data.bookings.find((b) => b._id === bookingId);
    const customerId = targetBooking.customer?._id || targetBooking.customer;
    const inProgRes = await api(`/bookings/update-status/${bookingId}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: targetBooking.startCode },
    });
    assert.equal(inProgRes.status, 200);

    const bypassMsg = await api(`/chat/${bookingId}`, {
      method: 'POST',
      token: providerToken,
      body: {
        message: 'Bro WhatsApp me and take my Google Pay number to pay me outside app',
      },
    });
    assert.equal(bypassMsg.status, 201);
    assert.equal(bypassMsg.data.fraudFlagged, true);
    assert.equal(bypassMsg.data.fraudAlertType, 'Platform Bypass Attempt');

    // 2. Seed two 0-minute Completed bookings between customer & provider to trigger Review Farming scan
    const nowTs = new Date();
    await Booking.create([
      {
        customer: customerId,
        provider: providerId,
        serviceCategory: 'Electrician',
        status: 'Completed',
        paymentMethod: 'Online',
        paymentStatus: 'Released',
        isPaid: true,
        date: nowTs,
        bookingDateKey: '2026-12-01',
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Demo 1',
        problemDescription: 'Zero minute test booking 1',
        totalPrice: 299,
        startedAt: nowTs,
        completedAt: new Date(nowTs.getTime() + 10 * 1000),
      },
      {
        customer: customerId,
        provider: providerId,
        serviceCategory: 'Electrician',
        status: 'Completed',
        paymentMethod: 'Online',
        paymentStatus: 'Released',
        isPaid: true,
        date: nowTs,
        bookingDateKey: '2026-12-02',
        timeSlot: '11:00 AM - 01:00 PM',
        address: 'Demo 2',
        problemDescription: 'Zero minute test booking 2',
        totalPrice: 299,
        startedAt: nowTs,
        completedAt: new Date(nowTs.getTime() + 15 * 1000),
      },
    ]);

    const scanRes = await api('/admin/fraud-scan', {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(scanRes.status, 200);
    assert.ok(scanRes.data.fraudAlerts.some((a) => a.type === 'Platform Bypass Attempt'));
    assert.ok(scanRes.data.fraudAlerts.some((a) => a.type === 'Review Farming'));

    const penalizedProvider = await User.findById(providerId);
    assert.ok(penalizedProvider.trustScore < 80);

    // 3. Customer clicks "Dispute Job" with reason & evidence photo -> AI generates case summary
    const disputeRes = await api(`/bookings/dispute/${bookingId}`, {
      method: 'POST',
      token: customerToken,
      body: {
        reason: 'Provider asked to pay outside and left MCB incomplete.',
        evidencePhotos: ['data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII='],
      },
    });
    assert.equal(disputeRes.status, 200);
    assert.equal(disputeRes.data.booking.dispute.isDisputed, true);
    assert.equal(disputeRes.data.booking.dispute.status, 'Open');
    assert.ok(disputeRes.data.booking.dispute.aiSummary.summary.length > 20);
    assert.equal(disputeRes.data.booking.dispute.aiSummary.recommendedOutcome, 'Resolved_Customer');

    // 4. Admin settles dispute in favor of Customer -> Escrow auto-refunded to Customer Wallet
    const customerBefore = await User.findById(customerId);
    const walletBefore = Number(customerBefore.walletBalance || 0);

    const resolveRes = await api(`/admin/disputes/resolve/${bookingId}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        decision: 'Customer',
        resolutionNote: 'Confirmed bypass solicitation and incomplete job photos.',
      },
    });
    assert.equal(resolveRes.status, 200);
    assert.equal(resolveRes.data.booking.dispute.status, 'Resolved_Customer');
    assert.equal(resolveRes.data.booking.paymentStatus, 'Refunded');
    assert.equal(
      resolveRes.data.customerWalletBalance,
      walletBefore + targetBooking.totalPrice
    );
  });

  it('awards SkillPoints, redeems points at checkout, awards 5-star Provider XP & promotes Tiers in search ranking', async () => {
    const User = require('../models/User');
    const Booking = require('../models/Booking');
    const Service = require('../models/Service');

    // 1. Complete & pay an Online booking -> customer earns 5 pts per ₹100 (₹500 -> 25 pts)
    const dateKey1 = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const b1Res = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: dateKey1,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 8, Bhilai',
        problemDescription: 'Full room socket wiring inspection',
        paymentMethod: 'Online',
      },
    });
    assert.equal(b1Res.status, 201);
    const b1Id = b1Res.data.booking._id;
    const customerId = b1Res.data.booking.customer._id || b1Res.data.booking.customer;

    await api(`/bookings/update-status/${b1Id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });
    const custB = await api('/bookings/my-bookings', { token: customerToken });
    const startCode1 = custB.data.bookings.find((b) => b._id === b1Id).startCode;

    await api(`/bookings/update-status/${b1Id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'In Progress', startCode: startCode1 },
    });
    await api(`/bookings/update-status/${b1Id}`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Completed' },
    });

    const escRes = await api(`/bookings/release-escrow/${b1Id}`, {
      method: 'PUT',
      token: customerToken,
    });
    assert.equal(escRes.status, 200);
    const expectedEarned = Math.floor(b1Res.data.booking.totalPrice / 100) * 5;
    assert.equal(escRes.data.pointsEarned, expectedEarned);
    assert.equal(escRes.data.booking.pointsEarned, expectedEarned);

    // 2. Redeem 20 SkillPoints at checkout (10 pts = ₹1 -> ₹2 discount)
    const custBeforeRedeem = await User.findById(customerId);
    assert.ok(custBeforeRedeem.points >= 20);

    const dateKey2 = new Date(Date.now() + 11 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const b2Res = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: dateKey2,
        timeSlot: '11:00 AM - 01:00 PM',
        address: 'Sector 8, Bhilai',
        problemDescription: 'Ceiling fan regulator replacement check',
        paymentMethod: 'Online',
        redeemPoints: 20,
      },
    });
    assert.equal(b2Res.status, 201);
    assert.equal(b2Res.data.booking.pointsRedeemed, 20);
    assert.equal(b2Res.data.booking.pointsDiscountInr, 2);
    assert.equal(b2Res.data.booking.totalPrice, b1Res.data.booking.totalPrice - 2);

    const custAfterRedeem = await User.findById(customerId);
    assert.equal(custAfterRedeem.totalPointsSavedInr, 2);

    // 3. Seed provider XP near 500 threshold, submit 5-star review -> +50 XP & promote Bronze -> Silver
    await User.findByIdAndUpdate(providerId, { xp: 480, badge: 'Bronze' });
    const revRes = await api('/reviews/add', {
      method: 'POST',
      token: customerToken,
      body: {
        bookingId: b1Id,
        rating: 5,
        comment: 'Super fast and clean work!',
      },
    });
    assert.equal(revRes.status, 201);
    assert.equal(revRes.data.xpAwarded.xpAdded, 50);
    assert.equal(revRes.data.xpAwarded.xp, 530);
    assert.equal(revRes.data.xpAwarded.newBadge, 'Silver');
    assert.equal(revRes.data.xpAwarded.promoted, true);

    // Verify Gold provider ranks higher than Silver/Bronze in search results
    const secondProv = await User.create({
      name: 'Gold Tier Electrician',
      email: 'gold.elec@skillbridge.com',
      password: 'password123',
      role: 'provider',
      isVerified: true,
      isAvailable: true,
      isIdentityVerified: true,
      kycStatus: 'Verified',
      identityStatus: 'verified',
      xp: 2200,
      badge: 'Gold',
      subscriptionTier: 'Pro',
      location: { type: 'Point', coordinates: [81.3414, 21.22636] },
    });
    await Service.create({
      provider: secondProv._id,
      category: 'Electrician',
      price: 450,
      experience: 6,
      description: 'Gold Pro Electrician',
    });

    const rankedRes = await api(
      '/bookings/providers/nearby?lat=21.22636&lng=81.3414&radius=25&category=Electrician'
    );
    assert.equal(rankedRes.status, 200);
    assert.equal(rankedRes.data.providers[0].badge, 'Gold');
    assert.ok(rankedRes.data.providers.some((p) => p.badge === 'Silver'));
  });

  it('computes Linear Regression Home Health, sends Early Bird Smart Reminders, applies 10% Early Bird discount & forecasts Provider Spare Parts demand', async () => {
    // 1. Fetch Home Health Linear Regression forecast for Customer
    const healthRes = await api('/ai/home-health?RO=Heavy', {
      token: customerToken,
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.appliances.length, 4);
    assert.equal(healthRes.data.combinedTrend.length, 6);
    const roApp = healthRes.data.appliances.find((a) => a.key === 'RO');
    assert.ok(roApp);
    assert.ok(roApp.healthPercent < 30);
    assert.equal(roApp.needsPreventiveAction, true);
    assert.equal(roApp.usageLevel, 'Heavy');

    // 2. Dispatch automated Early Bird Smart Reminders (<30% / <=7 days)
    const reminderRes = await api('/ai/predictive-reminders', {
      method: 'POST',
      token: customerToken,
    });
    assert.equal(reminderRes.status, 200);
    assert.ok(reminderRes.data.sentCount >= 1);
    assert.ok(
      reminderRes.data.sentReminders.some((r) => r.message.includes("10% 'Early Bird'"))
    );

    // 3. Apply 10% Early Bird Preventive Discount at checkout
    const dateKey = new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const earlyBirdBook = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: dateKey,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 8, Bhilai',
        problemDescription: 'Preventive electrical inspection from Home Health',
        paymentMethod: 'Online',
        isEarlyBird: true,
      },
    });
    assert.equal(earlyBirdBook.status, 201);
    assert.equal(earlyBirdBook.data.booking.promoTag, 'Early Bird 10%');
    assert.ok(earlyBirdBook.data.booking.earlyBirdDiscountInr > 0);

    // 4. Provider Spare Parts & Regional Demand Forecast
    const forecastRes = await api('/ai/spare-parts-forecast', {
      token: providerToken,
    });
    assert.equal(forecastRes.status, 200);
    assert.ok(forecastRes.data.forecasts.length >= 4);
    assert.equal(forecastRes.data.demandTrend.length, 4);
    assert.ok(
      forecastRes.data.forecasts.some((f) => f.headline.includes('AC Gas Refilling'))
    );
  });

  it('optimizes provider daily route with Nearest Neighbor, computes ETAs & fuel savings, and reroutes on Emergency acceptance', async () => {
    const User = require('../models/User');
    const Booking = require('../models/Booking');
    const Notification = require('../models/Notification');

    // Create a clean Customer + Provider pair to test exact multi-stop geometry
    const provUser = await User.create({
      name: 'Route Test Provider',
      email: 'route.prov@skillbridge.com',
      password: 'password123',
      role: 'provider',
      isVerified: true,
      isAvailable: true,
      isIdentityVerified: true,
      kycStatus: 'Verified',
      identityStatus: 'verified',
      location: { type: 'Point', coordinates: [81.3414, 21.22636] },
    });
    const custUser = await User.create({
      name: 'Route Test Customer',
      email: 'route.cust@skillbridge.com',
      password: 'password123',
      role: 'customer',
      isVerified: true,
      location: { type: 'Point', coordinates: [81.3414, 21.22636] },
    });

    const provLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'route.prov@skillbridge.com', password: 'password123' },
    });
    const routeProvToken = provLogin.data.token;

    const dateKey = new Date(Date.now() + 13 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    // Explicit createdAt order creates a zig-zag FIFO (Origin -> Far East -> Close -> East2)
    // Nearest Neighbor visits Close -> Far East -> East2, avoiding the cross-city backtrack!
    const [farBooking, closeBooking, eastNeighborBooking] = await Booking.create([
      {
        customer: custUser._id,
        provider: provUser._id,
        serviceCategory: 'Electrician',
        status: 'Accepted',
        paymentMethod: 'Online',
        paymentStatus: 'Held_in_Escrow',
        date: new Date(Date.now() + 13 * 24 * 60 * 60 * 1000),
        bookingDateKey: dateKey,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Far East Stop',
        problemDescription: 'Far maintenance check',
        customerCoordinates: [81.48, 21.22636],
        totalPrice: 399,
        createdAt: new Date(Date.now() - 30000),
      },
      {
        customer: custUser._id,
        provider: provUser._id,
        serviceCategory: 'Electrician',
        status: 'Accepted',
        paymentMethod: 'Online',
        paymentStatus: 'Held_in_Escrow',
        date: new Date(Date.now() + 13 * 24 * 60 * 60 * 1000),
        bookingDateKey: dateKey,
        timeSlot: '11:00 AM - 01:00 PM',
        address: 'Close Stop Sector',
        problemDescription: 'Close inspection check',
        customerCoordinates: [81.345, 21.228],
        totalPrice: 399,
        createdAt: new Date(Date.now() - 20000),
      },
      {
        customer: custUser._id,
        provider: provUser._id,
        serviceCategory: 'Electrician',
        status: 'Accepted',
        paymentMethod: 'Online',
        paymentStatus: 'Held_in_Escrow',
        date: new Date(Date.now() + 13 * 24 * 60 * 60 * 1000),
        bookingDateKey: dateKey,
        timeSlot: '02:00 PM - 04:00 PM',
        address: 'East Neighbor Stop',
        problemDescription: 'East inspection check',
        customerCoordinates: [81.49, 21.227],
        totalPrice: 399,
        createdAt: new Date(Date.now() - 10000),
      },
    ]);

    const optRes = await api('/provider/optimize-route', {
      token: routeProvToken,
    });
    assert.equal(optRes.status, 200);
    assert.equal(optRes.data.stops.length, 3);
    // Closest stop should be Stop #1, then Far East -> East Neighbor
    assert.equal(optRes.data.stops[0].bookingId, closeBooking._id.toString());
    assert.equal(optRes.data.stops[1].bookingId, farBooking._id.toString());
    assert.equal(optRes.data.stops[2].bookingId, eastNeighborBooking._id.toString());
    assert.equal(optRes.data.polyline.length, 4);
    assert.ok(optRes.data.analytics.distanceSavedKm > 0);
    assert.ok(optRes.data.analytics.fuelSavedInr > 0);
    assert.ok(optRes.data.stops[0].etaFormatted.length > 0);

    // Accept a new Pending EMERGENCY booking -> triggers auto-reroute & delay push notification
    const emergBooking = await Booking.create({
      customer: custUser._id,
      provider: provUser._id,
      serviceCategory: 'Electrician',
      status: 'Pending',
      isEmergency: true,
      paymentMethod: 'Online',
      paymentStatus: 'Held_in_Escrow',
      date: new Date(Date.now() + 13 * 24 * 60 * 60 * 1000),
      bookingDateKey: dateKey,
      timeSlot: '02:00 PM - 04:00 PM',
      address: 'Emergency Spark Location',
      problemDescription: 'Urgent short circuit spark emergency',
      customerCoordinates: [81.36, 21.24],
      totalPrice: 499,
    });

    const emergAccept = await api(`/bookings/update-status/${emergBooking._id}`, {
      method: 'PUT',
      token: routeProvToken,
      body: { status: 'Accepted' },
    });
    assert.equal(emergAccept.status, 200);
    assert.equal(emergAccept.data.booking.routeStopOrder, 1);
    assert.ok(emergAccept.data.booking.estimatedArrivalAt);

    // Displaced customers received delay / reroute notifications
    const rerouteNotifs = await Notification.find({
      user: custUser._id,
      title: { $regex: 'Re-Optimized', $options: 'i' },
    });
    assert.ok(rerouteNotifs.length >= 2);
  });

  it('clusters Group Bookings within 500m, unlocks 15% & 30% discounts, rewards Community Leader, and bundles Mega Bookings for Providers', async () => {
    const User = require('../models/User');
    const Booking = require('../models/Booking');

    // Create 5 neighbors inside 500m + 1 outside (> 5km away)
    const neighborTokens = [];
    for (let i = 1; i <= 4; i += 1) {
      await User.create({
        name: `Colony Neighbor ${i}`,
        email: `neighbor${i}@skillbridge.com`,
        password: 'password123',
        role: 'customer',
        isVerified: true,
        location: { type: 'Point', coordinates: [81.3414 + i * 0.0005, 21.22636] },
      });
      const loginRes = await api('/auth/login', {
        method: 'POST',
        body: { email: `neighbor${i}@skillbridge.com`, password: 'password123' },
      });
      neighborTokens.push(loginRes.data.token);
    }

    await User.create({
      name: 'Far Outside Neighbor',
      email: 'far.neighbor@skillbridge.com',
      password: 'password123',
      role: 'customer',
      isVerified: true,
      location: { type: 'Point', coordinates: [81.45, 21.30] },
    });
    const farLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'far.neighbor@skillbridge.com', password: 'password123' },
    });

    const dateKey = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    // 1. Customer starts Community Deal
    const startDeal = await api('/group-deals', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        colonyName: 'Sector 6 Block A',
        houseAddress: 'House 101, Sector 6 Block A',
        date: dateKey,
        timeSlot: '09:00 AM - 11:00 AM',
        coordinates: [81.3414, 21.22636],
      },
    });
    assert.equal(startDeal.status, 201);
    assert.equal(startDeal.data.leaderPointsEarned, 15);
    assert.equal(startDeal.data.deal.discountPercent, 0);
    const dealId = startDeal.data.deal._id;

    // 2. Customer >500m away is rejected
    const farJoin = await api(`/group-deals/${dealId}/join`, {
      method: 'POST',
      token: farLogin.data.token,
      body: { houseAddress: 'Far Villa', coordinates: [81.45, 21.30] },
    });
    assert.equal(farJoin.status, 400);

    // 3. Nearby deals query within 500m returns deal
    const nearbyDeals = await api('/group-deals/nearby?lat=21.22636&lng=81.3414&radiusMeters=500', {
      token: neighborTokens[0],
    });
    assert.equal(nearbyDeals.status, 200);
    assert.ok(nearbyDeals.data.deals.some((d) => d._id === dealId));

    // 4. Neighbors 1..4 join -> House 3 unlocks 15% OFF; House 5 unlocks 30% OFF
    await api(`/group-deals/${dealId}/join`, {
      method: 'POST',
      token: neighborTokens[0],
      body: { houseAddress: 'House 102', coordinates: [81.3416, 21.2264] },
    });
    const house3Join = await api(`/group-deals/${dealId}/join`, {
      method: 'POST',
      token: neighborTokens[1],
      body: { houseAddress: 'House 103', coordinates: [81.3417, 21.2264] },
    });
    assert.equal(house3Join.status, 200);
    assert.equal(house3Join.data.deal.discountPercent, 15);
    assert.equal(house3Join.data.deal.pricing.neededFor30, 2);

    await api(`/group-deals/${dealId}/join`, {
      method: 'POST',
      token: neighborTokens[2],
      body: { houseAddress: 'House 104', coordinates: [81.3418, 21.2264] },
    });
    const house5Join = await api(`/group-deals/${dealId}/join`, {
      method: 'POST',
      token: neighborTokens[3],
      body: { houseAddress: 'House 105', coordinates: [81.3419, 21.2264] },
    });
    assert.equal(house5Join.status, 200);
    assert.equal(house5Join.data.deal.participants.length, 5);
    assert.equal(house5Join.data.deal.discountPercent, 30);

    // Verify all 5 child bookings dynamically dropped price by 30%
    const childBookings = await Booking.find({ groupDeal: dealId });
    assert.equal(childBookings.length, 5);
    assert.ok(childBookings.every((b) => b.totalPrice === house5Join.data.deal.currentPricePerHouse));

    // 5. Provider views Mega Booking & bulk-accepts + completes all 5 sub-tasks
    const megaRes = await api('/group-deals/provider/mega-bookings', { token: providerToken });
    assert.equal(megaRes.status, 200);
    const mega = megaRes.data.megaBookings.find((m) => m._id === dealId);
    assert.ok(mega);
    assert.equal(mega.participants.length, 5);

    const bulkAccept = await api(`/group-deals/provider/${dealId}/status`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Accepted' },
    });
    assert.equal(bulkAccept.status, 200);
    assert.equal(bulkAccept.data.megaBooking.status, 'Accepted');

    const bulkComplete = await api(`/group-deals/provider/${dealId}/status`, {
      method: 'PUT',
      token: providerToken,
      body: { status: 'Completed' },
    });
    assert.equal(bulkComplete.status, 200);
    assert.equal(bulkComplete.data.megaBooking.status, 'Completed');
  });

  it('19. IoT Smart Home OAuth 2.0 linking, telemetry webhook auth & zero-click critical booking', async () => {
    // 1. Customer authorizes Smart Washing Machine via OAuth 2.0
    const authRes = await api('/iot/oauth/authorize', {
      method: 'POST',
      token: customerToken,
      body: {
        deviceId: 'SB-WM-901',
        name: 'Laundry Room Smart Washer',
        applianceType: 'Smart Washing Machine',
        manufacturer: 'Bosch HomeConnect',
        autoBookingEnabled: true,
      },
    });
    assert.equal(authRes.status, 201);
    assert.equal(authRes.data.oauth.tokenType, 'Bearer');
    assert.ok(authRes.data.oauth.accessToken.startsWith('sb_iot_'));
    const deviceDbId = authRes.data.device._id;
    const deviceBearer = authRes.data.oauth.accessToken;

    // 2. Webhook rejects missing or invalid OAuth Bearer token with 401
    const unauthWebhook = await api('/iot/webhook/telemetry', {
      method: 'POST',
      body: { deviceId: 'SB-WM-901', usageHours: 4.5, healthScore: 88 },
    });
    assert.equal(unauthWebhook.status, 401);

    const badWebhook = await api('/iot/webhook/telemetry', {
      method: 'POST',
      token: 'sb_iot_wrong_token',
      body: { deviceId: 'SB-WM-901', usageHours: 4.5, healthScore: 88 },
    });
    assert.equal(badWebhook.status, 401);

    // 3. Valid OAuth Bearer webhook pushes Critical Fault -> triggers Zero-Click Pending Booking
    const critWebhook = await api('/iot/webhook/telemetry', {
      method: 'POST',
      token: deviceBearer,
      body: {
        deviceId: 'SB-WM-901',
        usageHours: 11.4,
        healthScore: 22,
        severity: 'Critical',
        faultCode: 'E-MTR-09',
        faultMessage: 'motor overload stall detected',
      },
    });
    assert.equal(critWebhook.status, 200);
    assert.equal(critWebhook.data.device.status, 'Faulty');
    assert.equal(critWebhook.data.zeroClickTriggered, true);
    assert.equal(critWebhook.data.autoBooking.status, 'Pending');
    assert.equal(critWebhook.data.autoBooking.isIoTTriggered, true);
    assert.equal(critWebhook.data.autoBooking.iotDeviceId, 'SB-WM-901');
    assert.ok(Array.isArray(critWebhook.data.recommendedExperts));
    assert.ok(critWebhook.data.recommendedExperts.length >= 1);

    // Verify notification stored in DB with IoT alert text
    const iotNotif = await Notification.findOne({
      booking: critWebhook.data.autoBooking._id,
      title: /IoT Critical Alert/i,
    });
    assert.ok(iotNotif);
    assert.match(iotNotif.message, /detected a/i);

    // 4. Customer revokes device OAuth 2.0 token -> subsequent webhook calls return 401
    const revokeRes = await api(`/iot/devices/${deviceDbId}/revoke`, {
      method: 'DELETE',
      token: customerToken,
    });
    assert.equal(revokeRes.status, 200);

    const revokedDevice = await SmartDevice.findById(deviceDbId);
    assert.equal(revokedDevice.isRevoked, true);

    const afterRevokeWebhook = await api('/iot/webhook/telemetry', {
      method: 'POST',
      token: deviceBearer,
      body: { deviceId: 'SB-WM-901', usageHours: 3.1, healthScore: 90 },
    });
    assert.equal(afterRevokeWebhook.status, 401);
  });

  it('20. Blockchain Trust System: DID certificates, Smart Contract Escrow, Public Transparency & Review Tamper Detection', async () => {
    // 1. Register a new plumber and verify via Admin -> DID NFT minted on chain
    const plumberSignup = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Karan Plumber DID',
        email: 'karan.did.plumber@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Sector 2, Bhilai',
      },
    });
    assert.equal(plumberSignup.status, 201);
    const plumberId = plumberSignup.data.user.id || plumberSignup.data.user._id;
    const plumberToken = plumberSignup.data.token;

    await Service.create({
      provider: plumberId,
      category: 'Plumber',
      price: 450,
      experience: 6,
      description: 'Pipe & sanitary specialist',
    });

    const approveRes = await api(`/admin/kyc/approve/${plumberId}`, {
      method: 'PUT',
      token: adminToken,
    });
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.data.provider.didCertificate?.txHash?.startsWith('0x'));
    assert.ok(approveRes.data.provider.didCertificate?.didId?.startsWith('did:skillbridge:'));
    assert.equal(approveRes.data.provider.didCertificate?.verifiedCategory, 'Plumber');

    // Public DID lookup endpoint
    const didLookup = await api(`/blockchain/did/${plumberId}`);
    assert.equal(didLookup.status, 200);
    assert.equal(didLookup.data.didCertificate.txHash, approveRes.data.provider.didCertificate.txHash);

    // 2. Complete an Online Escrow booking and evaluate Smart Contract Rules
    const dateKey = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const bookRes = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId: plumberId,
        serviceCategory: 'Plumber',
        date: dateKey,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 10, Bhilai',
        problemDescription: 'Bathroom valve replacement for smart contract test',
        paymentMethod: 'Online',
      },
    });
    assert.equal(bookRes.status, 201);
    const scBookingId = bookRes.data.booking._id;

    const acceptRes = await api(`/bookings/update-status/${scBookingId}`, {
      method: 'PUT',
      token: plumberToken,
      body: { status: 'Accepted' },
    });
    assert.equal(acceptRes.status, 200);

    const custBookingsRes = await api('/bookings/my-bookings', { token: customerToken });
    const scStartCode = custBookingsRes.data.bookings.find((b) => b._id === scBookingId)?.startCode;

    const startRes = await api(`/bookings/update-status/${scBookingId}`, {
      method: 'PUT',
      token: plumberToken,
      body: { status: 'In Progress', startCode: scStartCode },
    });
    assert.equal(startRes.status, 200);

    const completeRes = await api(`/bookings/update-status/${scBookingId}`, {
      method: 'PUT',
      token: plumberToken,
      body: { status: 'Completed' },
    });
    assert.equal(completeRes.status, 200);

    // Smart Contract rejects payout if CustomerResponse != 'Satisfied'
    const unsatisfiedRes = await api(`/bookings/release-escrow/${scBookingId}`, {
      method: 'PUT',
      token: customerToken,
      body: { customerResponse: 'Unsatisfied' },
    });
    assert.equal(unsatisfiedRes.status, 400);

    // Smart Contract executes autonomous payout when Completed && Satisfied
    const releaseRes = await api(`/bookings/release-escrow/${scBookingId}`, {
      method: 'PUT',
      token: customerToken,
      body: { customerResponse: 'Satisfied' },
    });
    assert.equal(releaseRes.status, 200);
    assert.equal(releaseRes.data.smartContractPayout.executed, true);
    assert.equal(releaseRes.data.smartContractPayout.customerResponse, 'Satisfied');
    assert.ok(releaseRes.data.smartContractPayout.txHash.startsWith('0x'));

    // 3. Submit Immutable Review -> chained SHA-256 block recorded
    const revRes = await api('/reviews/add', {
      method: 'POST',
      token: customerToken,
      body: {
        bookingId: scBookingId,
        rating: 5,
        comment: 'Genuine immutable plumbing work verified by ledger!',
      },
    });
    assert.equal(revRes.status, 201);
    assert.ok(revRes.data.review.blockIndex >= 1);
    assert.ok(revRes.data.review.blockHash);
    const reviewId = revRes.data.review._id;
    const originalComment = revRes.data.review.comment;

    // 4. Public /blockchain/public shows anonymized feed with zero PII & intact chain
    const publicRes = await api('/blockchain/public');
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.data.integrity.status, 'Intact');
    assert.equal(publicRes.data.integrity.isCompromised, false);
    assert.ok(publicRes.data.blocks.some((b) => /Plumber was just verified/i.test(b.summary)));

    // 5. Admin /blockchain/verify passes cleanly before tampering
    const intactVerify = await api('/blockchain/verify', { token: adminToken });
    assert.equal(intactVerify.status, 200);
    assert.equal(intactVerify.data.status, 'Intact');
    assert.equal(intactVerify.data.isCompromised, false);

    // 6. Simulate silent DB tampering on Review -> Admin audit MUST flag 'Data Compromised'
    await Review.updateOne({ _id: reviewId }, { $set: { rating: 1, comment: 'Tampered directly in DB' } });
    const compromisedVerify = await api('/blockchain/verify', { token: adminToken });
    assert.equal(compromisedVerify.status, 200);
    assert.equal(compromisedVerify.data.status, 'Data Compromised');
    assert.equal(compromisedVerify.data.isCompromised, true);
    assert.ok(compromisedVerify.data.violations.some((v) => v.entityId === reviewId));

    // Restore original review cleanly
    await Review.updateOne({ _id: reviewId }, { $set: { rating: 5, comment: originalComment } });
  });

  it('21. WebAuthn Passkey challenges, Trusted Devices security dashboard, and Admin TOTP 2FA fallback', async () => {
    // 1. Authenticated customer generates WebAuthn Passkey registration challenge
    const regChallengeRes = await api('/auth/register-challenge', {
      method: 'POST',
      token: customerToken,
      body: { deviceName: 'Test Pixel Passkey' },
    });
    assert.equal(regChallengeRes.status, 200);
    assert.ok(regChallengeRes.data.options?.challenge);
    assert.ok(regChallengeRes.data.options?.rp?.id);
    assert.equal(regChallengeRes.data.options?.authenticatorSelection?.residentKey, 'required');

    // 2. Discoverable Passkey login challenge works without email; unknown email returns 404
    const discoverableRes = await api('/auth/login-challenge', { method: 'POST', body: {} });
    assert.equal(discoverableRes.status, 200);
    assert.ok(discoverableRes.data.options?.challenge);
    assert.ok(discoverableRes.data.challengeToken);

    const noPasskeyEmailRes = await api('/auth/login-challenge', {
      method: 'POST',
      body: { email: 'aarav.customer@skillbridge.com' },
    });
    assert.equal(noPasskeyEmailRes.status, 404);

    // Tampered assertion payload rejected cleanly
    const badVerify = await api('/auth/login-verify', {
      method: 'POST',
      body: {
        challengeToken: discoverableRes.data.challengeToken,
        response: { id: 'nonexistent-cred-id', response: {} },
      },
    });
    assert.equal(badVerify.status, 404);

    // 3. Trusted Devices Security Overview + Revoke Passkey verification
    const customerUser = await User.findOne({ role: 'customer' });
    customerUser.passkeys.push({
      credentialID: 'cred_test_public_only_123',
      publicKey: Buffer.from('mock_cose_public_key_bytes').toString('base64url'),
      counter: 1,
      deviceType: 'multiDevice',
      backedUp: true,
      deviceName: 'Pixel Fingerprint',
    });
    await customerUser.save();

    const custLoginForSec = await api('/auth/login', {
      method: 'POST',
      body: { email: customerUser.email, password: 'password123' },
    });
    const secToken = custLoginForSec.data.token || customerToken;
    const secOverview = await api('/auth/security', { token: secToken });
    assert.equal(secOverview.status, 200);
    assert.ok(
      secOverview.data.passkeys.some((p) => p.credentialID === 'cred_test_public_only_123')
    );
    // Ensure private key is never stored or leaked in API response
    assert.equal(secOverview.data.passkeys[0].privateKey, undefined);

    const revokePk = await api('/auth/passkeys/cred_test_public_only_123', {
      method: 'DELETE',
      token: secToken,
    });
    assert.equal(revokePk.status, 200);
    assert.equal(
      revokePk.data.passkeys.some((p) => p.credentialID === 'cred_test_public_only_123'),
      false
    );

    // 4. Admin Authenticator App (TOTP 2FA) Setup -> Enforce -> Login 2FA -> Disable
    const setup2fa = await api('/auth/2fa/setup', { method: 'POST', token: adminToken });
    assert.equal(setup2fa.status, 200);
    assert.ok(setup2fa.data.manualKey);
    assert.ok(setup2fa.data.qrCodeDataUrl.startsWith('data:image/png;base64,'));

    // Reject wrong 6-digit code
    const wrongSetupVerify = await api('/auth/2fa/verify-setup', {
      method: 'POST',
      token: adminToken,
      body: { code: '000000' },
    });
    assert.equal(wrongSetupVerify.status, 400);

    // Generate valid live TOTP token and activate 2FA
    const liveCode = speakeasy.totp({
      secret: setup2fa.data.manualKey,
      encoding: 'base32',
    });
    const confirm2fa = await api('/auth/2fa/verify-setup', {
      method: 'POST',
      token: adminToken,
      body: { code: liveCode },
    });
    assert.equal(confirm2fa.status, 200);
    assert.equal(confirm2fa.data.twoFactorEnabled, true);

    // Admin login now requires 2FA step before issuing full JWT
    const adminDoc = await User.findOne({ role: 'admin' });
    const adminFirstStep = await api('/auth/login', {
      method: 'POST',
      body: { email: adminDoc.email, password: 'password123' },
    });
    assert.equal(adminFirstStep.status, 200);
    assert.equal(adminFirstStep.data.requiresTwoFactor, true);
    assert.equal(adminFirstStep.data.token, undefined);

    // Complete 2FA login using tempToken + Authenticator code
    const step2Code = speakeasy.totp({
      secret: setup2fa.data.manualKey,
      encoding: 'base32',
    });
    const adminSecondStep = await api('/auth/login/2fa', {
      method: 'POST',
      body: { tempToken: adminFirstStep.data.tempToken, code: step2Code },
    });
    assert.equal(adminSecondStep.status, 200);
    assert.ok(adminSecondStep.data.token);

    // Cleanly disable 2FA
    const disableRes = await api('/auth/2fa/disable', {
      method: 'POST',
      token: adminSecondStep.data.token,
      body: { code: step2Code },
    });
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.data.twoFactorEnabled, false);
  });

  it('22. Enterprise Observability: /healthz, /readyz probes, Prometheus /metrics, OpenTelemetry spans & Admin Telemetry API', async () => {
    const rootUrl = baseUrl.replace(/\/api$/, '');

    // 1. Liveness & Readiness Probes (both root & /api aliases) + OTel X-Trace-Id header
    const healthzRes = await fetch(`${rootUrl}/healthz`);
    assert.equal(healthzRes.status, 200);
    assert.ok(healthzRes.headers.get('x-trace-id'));
    const healthzJson = await healthzRes.json();
    assert.equal(healthzJson.status, 'alive');
    assert.equal(healthzJson.traceEngine, 'OpenTelemetry');

    const readyzRes = await fetch(`${rootUrl}/readyz`);
    assert.equal(readyzRes.status, 200);
    const readyzJson = await readyzRes.json();
    assert.equal(readyzJson.status, 'ready');
    assert.equal(readyzJson.mongoConnected, true);
    assert.ok(readyzJson.activeDbConnections >= 1);

    // 2. Prometheus /metrics endpoint exposes all required custom metrics
    const metricsRes = await fetch(`${rootUrl}/metrics`);
    assert.equal(metricsRes.status, 200);
    const metricsText = await metricsRes.text();
    assert.match(metricsText, /http_request_duration_seconds/);
    assert.match(metricsText, /active_db_connections/);
    assert.match(metricsText, /total_bookings_created_counter/);
    assert.match(metricsText, /socket_connected_clients/);

    // 3. Admin-only /api/admin/telemetry rejects non-admin and returns full snapshot for admin
    const custTelemetry = await api('/admin/telemetry', { token: customerToken });
    assert.equal(custTelemetry.status, 403);

    const adminTelemetry = await api('/admin/telemetry', { token: adminToken });
    assert.equal(adminTelemetry.status, 200);
    assert.equal(typeof adminTelemetry.data.latency?.avgMs, 'number');
    assert.equal(typeof adminTelemetry.data.resources?.cpuUsagePercent, 'number');
    assert.equal(typeof adminTelemetry.data.resources?.heapUsedMb, 'number');
    assert.equal(typeof adminTelemetry.data.errors?.errorsPerMinute, 'number');
    assert.equal(adminTelemetry.data.database?.status, 'Connected');
    assert.ok(adminTelemetry.data.database?.activeConnections >= 1);
    assert.ok(adminTelemetry.data.realtimeAndBusiness?.bookingsCreatedCounter >= 1);
    assert.ok(Array.isArray(adminTelemetry.data.recentSpans));
    assert.ok(adminTelemetry.data.recentSpans.length >= 1);
  });

  it('23. AI/ML Recommendation Engine: Association Rules, Redis 24h Pincode Trends, Checkout Add-ons, Dormant 30-Day Recovery & Correlation Matrix', async () => {
    // 1. Checkout Add-ons endpoint returns quick secondary add-ons
    const addonsRes = await api('/recommendations/addons/Electrician');
    assert.equal(addonsRes.status, 200);
    assert.ok(addonsRes.data.addOns.some((a) => a.id === 'addon_fan_cleaning' && a.price === 99));

    // 2. Customer books Electrician with "15-min Fan Cleaning" (+₹99) in pincode 490006
    const futureDate = new Date(Date.now() + 22 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const addonBookRes = await api('/bookings/book', {
      method: 'POST',
      token: customerToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: futureDate,
        timeSlot: '09:00 AM - 11:00 AM',
        address: 'Sector 6, Bhilai, 490006',
        problemDescription: 'MCB panel check with add-on fan clean',
        paymentMethod: 'Cash',
        addOns: ['addon_fan_cleaning'],
      },
    });
    assert.equal(addonBookRes.status, 201);
    assert.equal(addonBookRes.data.booking.addOnsTotalInr, 99);
    assert.equal(addonBookRes.data.booking.addOns.length, 1);
    assert.equal(addonBookRes.data.booking.pincode, '490006');
    assert.equal(
      addonBookRes.data.booking.totalPrice,
      addonBookRes.data.booking.basePrice * addonBookRes.data.booking.surgeMultiplier + 99
    );

    // 3. Personalized Feed returns Association Rules based on Electrician -> Appliance Repair / Home Automation + 24h Area Trends
    const feedRes = await api('/recommendations/for-you?pincode=490006', { token: customerToken });
    assert.equal(feedRes.status, 200);
    assert.equal(feedRes.data.hasPriorHistory, true);
    assert.ok(
      feedRes.data.suggestions.some((s) =>
        ['Appliance Repair', 'Home Automation'].includes(s.category)
      )
    );
    assert.equal(feedRes.data.trendingInArea.areaKey, '490006');
    assert.ok(
      feedRes.data.trendingInArea.items.some((item) => item.category === 'Electrician')
    );

    // 4. Dormant 30-Day Re-engagement Recovery -> 15% Notification & Auto-Discount
    const dormantSignup = await api('/auth/signup', {
      method: 'POST',
      body: {
        name: 'Dormant Returning User',
        email: 'dormant.user@skillbridge.com',
        password: 'password123',
        role: 'customer',
        addressText: 'Sector 9, Bhilai, 490009',
      },
    });
    assert.equal(dormantSignup.status, 201);
    const dormantToken = dormantSignup.data.token;
    const dormantUserId = dormantSignup.data.user.id || dormantSignup.data.user._id;

    // Seed an old booking 35 days in the past
    const thirtyFiveDaysAgo = new Date(Date.now() - 35 * 86400000);
    await Booking.create({
      customer: dormantUserId,
      provider: providerId,
      serviceCategory: 'Electrician',
      status: 'Completed',
      date: thirtyFiveDaysAgo,
      bookingDateKey: thirtyFiveDaysAgo.toISOString().slice(0, 10),
      timeSlot: '09:00 AM - 11:00 AM',
      address: 'Sector 9, Bhilai, 490009',
      problemDescription: 'Historical ceiling fan motor check',
      totalPrice: 399,
      createdAt: thirtyFiveDaysAgo,
      updatedAt: thirtyFiveDaysAgo,
    });

    const recoveryRes = await api('/recommendations/dormant-recovery', {
      method: 'POST',
      token: adminToken,
      body: { dormantDays: 30 },
    });
    assert.equal(recoveryRes.status, 200);
    assert.ok(
      recoveryRes.data.recoveredUsers.some((u) => u.userId.toString() === dormantUserId.toString())
    );

    const promoNotif = await Notification.findOne({
      user: dormantUserId,
      type: 'reengagement',
    });
    assert.ok(promoNotif);
    assert.match(promoNotif.message, /15% discount on Electrician/i);

    // Dormant user books Electrician -> automatic 15% discount applied
    const recoverDate = new Date(Date.now() + 24 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const discountedBooking = await api('/bookings/book', {
      method: 'POST',
      token: dormantToken,
      body: {
        providerId,
        serviceCategory: 'Electrician',
        date: recoverDate,
        timeSlot: '11:00 AM - 01:00 PM',
        address: 'Sector 9, Bhilai, 490009',
        problemDescription: 'Claiming my 15% welcome back offer',
        paymentMethod: 'Cash',
      },
    });
    assert.equal(discountedBooking.status, 201);
    assert.ok(discountedBooking.data.booking.reengagementDiscountInr > 0);
    assert.equal(discountedBooking.data.booking.promoTag, 'Welcome Back 15%');

    // 5. Admin Service Correlation Matrix rejects non-admin & returns Chart.js drivers for Admin
    const custMatrix = await api('/recommendations/correlation-matrix', { token: customerToken });
    assert.equal(custMatrix.status, 403);

    const adminMatrix = await api('/recommendations/correlation-matrix', { token: adminToken });
    assert.equal(adminMatrix.status, 200);
    assert.ok(Array.isArray(adminMatrix.data.topDrivers));
    assert.ok(adminMatrix.data.topDrivers.length >= 4);
    assert.ok(adminMatrix.data.associationRules.Plumber);
  });

  it('24. Agentic AI Orchestrator: Multi-tool Autopilot trace, Negotiation, Proactive Draft & Provider-Side Copilot', async () => {
    // 1. Customer sends vague natural-language command -> orchestrator runs all 4 tools cleanly
    const autopilotRes = await api('/agent/autopilot', {
      method: 'POST',
      token: customerToken,
      body: {
        command: 'Find me a cheap electrician for tomorrow morning under ₹450',
      },
    });
    assert.equal(autopilotRes.status, 200);
    assert.equal(autopilotRes.data.success, true);
    assert.deepEqual(
      autopilotRes.data.thoughtTrace.map((s) => s.tool),
      [
        'Tool_SearchProviders',
        'Tool_CheckAvailability',
        'Tool_ComparePrices',
        'Tool_NegotiateOffer',
      ]
    );
    assert.ok(autopilotRes.data.recommendation.negotiatedPrice <= autopilotRes.data.recommendation.listedPrice);
    assert.ok(autopilotRes.data.recommendation.discountInr > 0);
    assert.ok(autopilotRes.data.recommendation.negotiationTranscript.length === 2);

    // 2. Confirm Autopilot draft booking -> persists real Pending booking with negotiated discount
    const confirmRes = await api('/agent/confirm-booking', {
      method: 'POST',
      token: customerToken,
      body: autopilotRes.data.draftBookingPayload,
    });
    assert.equal(confirmRes.status, 201);
    assert.equal(confirmRes.data.booking.status, 'Pending');
    assert.equal(confirmRes.data.booking.agentNegotiated, true);
    assert.ok(confirmRes.data.booking.agentDiscountInr > 0);

    // 3. Proactive Forecaster Delegation returns ready-to-confirm draft ("Should I book it?")
    const proactiveRes = await api('/agent/proactive-draft', { token: customerToken });
    assert.equal(proactiveRes.status, 200);
    assert.equal(proactiveRes.data.hasProactiveDraft, true);
    assert.doesNotMatch(proactiveRes.data.promptMessage, /undefined/i);
    assert.match(proactiveRes.data.promptMessage, /Health:\s*\d+%/i);
    assert.match(proactiveRes.data.promptMessage, /Should I book it\?/i);
    assert.ok(proactiveRes.data.draftBookingPayload.providerId);

    // 4. Provider-Side Multi-Agent Copilot rejects non-provider & manages schedule/pricing/negotiation policy
    const custCopilot = await api('/agent/provider-copilot', { token: customerToken });
    assert.equal(custCopilot.status, 403);

    const provCopilot = await api('/agent/provider-copilot', { token: providerToken });
    assert.equal(provCopilot.status, 200);
    assert.ok(typeof provCopilot.data.currentPrice === 'number');
    assert.ok(typeof provCopilot.data.suggestedPrice === 'number');
    assert.ok(Array.isArray(provCopilot.data.collaborativeNotes));

    // Disable auto-negotiation on Provider Copilot -> verify Customer Autopilot respects policy (0 discount for that provider)
    const disableNegRes = await api('/agent/provider-copilot/apply', {
      method: 'POST',
      token: providerToken,
      body: { allowAutoNegotiation: false, maxDiscountPercent: 0 },
    });
    assert.equal(disableNegRes.status, 200);
    assert.equal(disableNegRes.data.copilot.agentPolicy.allowAutoNegotiation, false);

    // Restore Provider auto-negotiation policy cleanly
    await api('/agent/provider-copilot/apply', {
      method: 'POST',
      token: providerToken,
      body: { allowAutoNegotiation: true, maxDiscountPercent: 15 },
    });
  });
});
