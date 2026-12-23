const path = require('path');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const User = require('./models/User');
const Service = require('./models/Service');
const Booking = require('./models/Booking');
const Review = require('./models/Review');
const SearchLog = require('./models/SearchLog');
const Message = require('./models/Message');
const BlockchainBlock = require('./models/BlockchainBlock');
const { PlatformSetting } = require('./models/PlatformSetting');
const { mintDidForProvider, appendBlock, extractCityFromAddress } = require('./utils/blockchain');

dotenv.config({ path: path.join(__dirname, '.env') });

const SAMPLE_GOVT_ID_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="190" viewBox="0 0 320 190">
      <rect width="320" height="190" rx="14" fill="#eef2ff" stroke="#4f46e5" stroke-width="2"/>
      <rect x="20" y="22" width="280" height="28" rx="6" fill="#4f46e5"/>
      <text x="32" y="41" fill="#ffffff" font-family="Arial" font-size="13" font-weight="bold">VERIFIED GOVT ID CARD (DEMO)</text>
      <rect x="24" y="68" width="66" height="82" rx="8" fill="#c7d2fe"/>
      <text x="108" y="88" fill="#1e293b" font-family="Arial" font-size="14" font-weight="bold">VIKRAM SAHU</text>
      <text x="108" y="110" fill="#475569" font-family="Arial" font-size="12">ID: SB-CG-4901-8821</text>
      <text x="108" y="132" fill="#059669" font-family="Arial" font-size="11" font-weight="bold">Awaiting Admin Blue Tick</text>
    </svg>`
  );

const seedDatabase = async ({ skipConnect = false, skipExit = false } = {}) => {
  try {
    if (!skipConnect) {
      await connectDB();
    }

    await Promise.all([
      Message.deleteMany({}),
      SearchLog.deleteMany({}),
      Review.deleteMany({}),
      Booking.deleteMany({}),
      Service.deleteMany({}),
      User.deleteMany({}),
      PlatformSetting.deleteMany({}),
      BlockchainBlock.deleteMany({}),
    ]);

    await PlatformSetting.create({ key: 'global', requireKycForServices: true });

    // 1. Admin User (credentials requested: admin@skillbridge.com / adminpassword)
    const admin = await User.create({
      name: 'SkillBridge Admin',
      email: 'admin@skillbridge.com',
      password: 'adminpassword',
      role: 'admin',
      addressText: 'Civic Centre, Bhilai, Chhattisgarh',
      location: { type: 'Point', coordinates: [81.3414, 21.22636] },
      phone: '+91 98100 00001',
      isVerified: true,
    });

    // 2. Demo Customers around Bhilai / Durg
    const customers = await User.create([
      {
        name: 'Aarav Sharma',
        email: 'aarav@skillbridge.com',
        password: 'password123',
        role: 'customer',
        addressText: 'Sector 6, Bhilai, Chhattisgarh',
        location: { type: 'Point', coordinates: [81.3414, 21.22636] },
        phone: '+91 98765 43210',
        isVerified: true,
      },
      {
        name: 'Maya Patel',
        email: 'maya@skillbridge.com',
        password: 'password123',
        role: 'customer',
        addressText: 'Nehru Nagar, Bhilai, Chhattisgarh',
        location: { type: 'Point', coordinates: [81.335, 21.221] },
        phone: '+91 98111 22334',
        isVerified: true,
      },
      {
        name: 'Rohit Verma',
        email: 'rohit@skillbridge.com',
        password: 'password123',
        role: 'customer',
        addressText: 'Padmanabhpur, Durg, Chhattisgarh',
        location: { type: 'Point', coordinates: [81.298, 21.196] },
        phone: '+91 98222 33445',
        isVerified: true,
      },
    ]);

    // 3. 6 Verified Service Providers near Bhilai / Durg ([lng, lat]) + 1 Pending for Admin
    const providers = await User.create([
      {
        name: 'Ramesh Kumar',
        email: 'ramesh@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Supela Chowk, Bhilai',
        location: { type: 'Point', coordinates: [81.345, 21.228] },
        phone: '+91 99100 11223',
        bio: 'Certified master electrician for MCB panels, home wiring, and inverter setups.',
        isVerified: true,
        isEmergencyAvailable: true,
        availabilityStartHour: 9,
        availabilityEndHour: 20,
        availableTimeSlots: [
          '09:00 AM - 11:00 AM',
          '11:00 AM - 01:00 PM',
          '02:00 PM - 04:00 PM',
          '04:00 PM - 06:00 PM',
          '06:00 PM - 08:00 PM',
        ],
        isIdentityVerified: true,
        identityStatus: 'verified',
        kycStatus: 'Verified',
        idProofType: 'Aadhar Card',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycVerifiedAt: new Date(),
        subscriptionTier: 'Pro',
      },
      {
        name: 'Suresh Sharma',
        email: 'suresh.p@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Sector 2, Bhilai',
        location: { type: 'Point', coordinates: [81.338, 21.223] },
        phone: '+91 99200 33445',
        bio: 'Experienced plumber for pipe leak repair, bathroom fittings, and geyser installs.',
        isVerified: true,
        isEmergencyAvailable: true,
        availabilityStartHour: 9,
        availabilityEndHour: 18,
        availableTimeSlots: [
          '09:00 AM - 11:00 AM',
          '11:00 AM - 01:00 PM',
          '02:00 PM - 04:00 PM',
          '04:00 PM - 06:00 PM',
        ],
        isIdentityVerified: true,
        identityStatus: 'verified',
        kycStatus: 'Verified',
        idProofType: 'Aadhar Card',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycVerifiedAt: new Date(),
        subscriptionTier: 'Free',
      },
      {
        name: 'Rahul Verma',
        email: 'rahul.ac@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Smriti Nagar, Bhilai',
        location: { type: 'Point', coordinates: [81.35, 21.231] },
        phone: '+91 99300 55667',
        bio: 'AC Repair Specialist handling split/window AC gas refill, foam servicing, and cooling issues.',
        isVerified: true,
        isEmergencyAvailable: true,
        availabilityStartHour: 9,
        availabilityEndHour: 18,
        availableTimeSlots: [
          '09:00 AM - 11:00 AM',
          '11:00 AM - 01:00 PM',
          '02:00 PM - 04:00 PM',
          '04:00 PM - 06:00 PM',
        ],
        isIdentityVerified: true,
        identityStatus: 'verified',
        kycStatus: 'Verified',
        idProofType: 'Aadhar Card',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycVerifiedAt: new Date(),
        subscriptionTier: 'Pro',
      },
      {
        name: 'Priya Singh',
        email: 'priya.tutor@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Nehru Nagar East, Bhilai',
        location: { type: 'Point', coordinates: [81.342, 21.219] },
        phone: '+91 99400 77889',
        bio: 'Home Tutor specializing in Mathematics, Science, and Coding for Classes 8–12.',
        isVerified: true,
        isIdentityVerified: true,
        identityStatus: 'verified',
        kycStatus: 'Verified',
        idProofType: 'Aadhar Card',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycVerifiedAt: new Date(),
        subscriptionTier: 'Free',
      },
      {
        name: 'Vikram Sahu',
        email: 'vikram.carpenter@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Risali Sector, Bhilai',
        location: { type: 'Point', coordinates: [81.355, 21.225] },
        phone: '+91 99500 99001',
        bio: 'Skilled carpenter for modular furniture assembly, door locks, and custom shelving.',
        isVerified: true,
        isIdentityVerified: true,
        identityStatus: 'verified',
        kycStatus: 'Verified',
        idProofType: 'PAN Card',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycVerifiedAt: new Date(),
        subscriptionTier: 'Free',
      },
      {
        name: 'Amit Patel',
        email: 'amit.cleaner@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Mohan Nagar, Durg',
        location: { type: 'Point', coordinates: [81.33, 21.215] },
        phone: '+91 99600 12121',
        bio: 'House Cleaner providing deep home sanitization, sofa vacuuming, and kitchen degreasing.',
        isVerified: true,
        isIdentityVerified: true,
        identityStatus: 'verified',
        kycStatus: 'Verified',
        idProofType: 'Voter ID',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycVerifiedAt: new Date(),
        subscriptionTier: 'Free',
      },
      {
        name: 'Ananya Rao',
        email: 'ananya@skillbridge.com',
        password: 'password123',
        role: 'provider',
        addressText: 'Civic Centre, Bhilai',
        location: { type: 'Point', coordinates: [81.347, 21.221] },
        phone: '+91 99700 45454',
        bio: 'Interior & exterior wall painter awaiting Admin KYC verification.',
        isVerified: false,
        isIdentityVerified: false,
        identityStatus: 'pending',
        kycStatus: 'Pending',
        idProofType: 'Aadhar Card',
        idProofImage: SAMPLE_GOVT_ID_SVG,
        govtIdImage: SAMPLE_GOVT_ID_SVG,
        kycSubmittedAt: new Date(),
        subscriptionTier: 'Free',
      },
    ]);

    // 4. Corresponding Service Records
    await Service.create([
      {
        provider: providers[0]._id,
        category: 'Electrician',
        price: 399,
        experience: 8,
        description:
          'Home wiring diagnostics, MCB trips, ceiling fan installation, and inverter setup.',
        rating: 4.9,
        isEmergencyAvailable: true,
        availabilityStartHour: 9,
        availabilityEndHour: 20,
        availableTimeSlots: [
          '09:00 AM - 11:00 AM',
          '11:00 AM - 01:00 PM',
          '02:00 PM - 04:00 PM',
          '04:00 PM - 06:00 PM',
          '06:00 PM - 08:00 PM',
        ],
      },
      {
        provider: providers[1]._id,
        category: 'Plumber',
        price: 349,
        experience: 7,
        description:
          'Concealed pipe leak repairs, tap/mixer replacement, and water heater installation.',
        rating: 4.8,
        isEmergencyAvailable: true,
        availabilityStartHour: 9,
        availabilityEndHour: 18,
        availableTimeSlots: [
          '09:00 AM - 11:00 AM',
          '11:00 AM - 01:00 PM',
          '02:00 PM - 04:00 PM',
          '04:00 PM - 06:00 PM',
        ],
      },
      {
        provider: providers[2]._id,
        category: 'AC Repair',
        price: 599,
        experience: 6,
        description:
          'Split & window AC jet servicing, refrigerant gas refill, and PCB diagnostics.',
        rating: 4.9,
        isEmergencyAvailable: true,
        availabilityStartHour: 9,
        availabilityEndHour: 18,
        availableTimeSlots: [
          '09:00 AM - 11:00 AM',
          '11:00 AM - 01:00 PM',
          '02:00 PM - 04:00 PM',
          '04:00 PM - 06:00 PM',
        ],
      },
      {
        provider: providers[3]._id,
        category: 'Tutor',
        price: 499,
        experience: 5,
        description:
          '1-on-1 home tutoring in Mathematics, Physics, and Python programming.',
        rating: 5.0,
      },
      {
        provider: providers[4]._id,
        category: 'Carpenter',
        price: 449,
        experience: 9,
        description:
          'Furniture repair, wardrobe assembly, door hinge alignment, and lock replacement.',
        rating: 4.7,
      },
      {
        provider: providers[5]._id,
        category: 'Cleaner',
        price: 699,
        experience: 4,
        description:
          'Deep house cleaning, bathroom descaling, and eco-safe kitchen sanitization.',
        rating: 4.8,
      },
      {
        provider: providers[6]._id,
        category: 'Painter',
        price: 799,
        experience: 6,
        description: 'Waterproof exterior and smooth matte interior home painting.',
        rating: 0,
      },
    ]);

    // 5. Sample Bookings (Completed + Pending) & Reviews
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const toKey = (d) => d.toISOString().slice(0, 10);

    const completedBooking = await Booking.create({
      customer: customers[0]._id,
      provider: providers[0]._id,
      serviceCategory: 'Electrician',
      status: 'Completed',
      paymentMethod: 'Online',
      isPaid: false,
      paymentStatus: 'Held_in_Escrow', // Ready for "Job Satisfied" + "Rate Service" demo
      date: yesterday,
      bookingDateKey: toKey(yesterday),
      timeSlot: '09:00 AM - 11:00 AM',
      address: 'Sector 6, Bhilai, Chhattisgarh',
      problemDescription: 'Main MCB breaker trips whenever the living room AC starts.',
      customerCoordinates: [81.3414, 21.22636],
      basePrice: 399,
      surgeMultiplier: 1,
      totalPrice: 399,
      isReviewed: false,
      completedAt: yesterday,
      statusHistory: [
        { status: 'Pending', note: 'Booking requested by customer', changedBy: 'customer', timestamp: twoDaysAgo },
        { status: 'Accepted', note: 'Accepted by provider', changedBy: 'provider', timestamp: twoDaysAgo },
        { status: 'In Progress', note: '4-digit start code verified', changedBy: 'provider', timestamp: yesterday },
        { status: 'Completed', note: 'Service completed', changedBy: 'provider', timestamp: yesterday },
      ],
    });

    const completedBooking2 = await Booking.create({
      customer: customers[1]._id,
      provider: providers[1]._id,
      serviceCategory: 'Plumber',
      status: 'Completed',
      paymentMethod: 'Online',
      isPaid: true,
      paymentStatus: 'Released',
      date: twoDaysAgo,
      bookingDateKey: toKey(twoDaysAgo),
      timeSlot: '11:00 AM - 01:00 PM',
      address: 'Nehru Nagar, Bhilai, Chhattisgarh',
      problemDescription: 'Kitchen sink drainage pipe leaking continuously under cabinet.',
      customerCoordinates: [81.335, 21.221],
      basePrice: 349,
      surgeMultiplier: 1,
      totalPrice: 349,
      isReviewed: true,
      completedAt: twoDaysAgo,
      statusHistory: [
        { status: 'Pending', note: 'Booking requested by customer', changedBy: 'customer', timestamp: threeDaysAgo },
        { status: 'Accepted', note: 'Accepted by provider', changedBy: 'provider', timestamp: threeDaysAgo },
        { status: 'In Progress', note: '4-digit start code verified', changedBy: 'provider', timestamp: twoDaysAgo },
        { status: 'Completed', note: 'Service completed', changedBy: 'provider', timestamp: twoDaysAgo },
      ],
    });

    const completedBooking3 = await Booking.create({
      customer: customers[2]._id,
      provider: providers[2]._id,
      serviceCategory: 'AC Repair',
      status: 'Completed',
      paymentMethod: 'Online',
      isPaid: true,
      paymentStatus: 'Released',
      date: threeDaysAgo,
      bookingDateKey: toKey(threeDaysAgo),
      timeSlot: '02:00 PM - 04:00 PM',
      address: 'Padmanabhpur, Durg, Chhattisgarh',
      problemDescription: 'Split AC not cooling and water dripping from indoor unit.',
      customerCoordinates: [81.298, 21.196],
      basePrice: 599,
      surgeMultiplier: 1,
      totalPrice: 599,
      isReviewed: true,
      completedAt: threeDaysAgo,
      statusHistory: [
        { status: 'Pending', note: 'Booking requested by customer', changedBy: 'customer', timestamp: threeDaysAgo },
        { status: 'Accepted', note: 'Accepted by provider', changedBy: 'provider', timestamp: threeDaysAgo },
        { status: 'In Progress', note: '4-digit start code verified', changedBy: 'provider', timestamp: threeDaysAgo },
        { status: 'Completed', note: 'Service completed', changedBy: 'provider', timestamp: threeDaysAgo },
      ],
    });

    await Booking.create({
      customer: customers[0]._id,
      provider: providers[0]._id,
      serviceCategory: 'Electrician',
      status: 'Completed',
      paymentMethod: 'Cash',
      isPaid: true,
      paymentStatus: 'Paid',
      date: yesterday,
      bookingDateKey: toKey(yesterday),
      timeSlot: '04:00 PM - 06:00 PM',
      address: 'Sector 6, Bhilai, Chhattisgarh',
      problemDescription: 'Switchboard replacement and kitchen exhaust fan wiring.',
      customerCoordinates: [81.3414, 21.22636],
      basePrice: 399,
      surgeMultiplier: 1,
      totalPrice: 399,
      completedAt: yesterday,
      statusHistory: [
        { status: 'Pending', note: `Requested for ${toKey(yesterday)} (04:00 PM - 06:00 PM) • Payment: Cash`, changedBy: 'customer', timestamp: twoDaysAgo },
        { status: 'Accepted', note: 'Accepted by provider', changedBy: 'provider', timestamp: twoDaysAgo },
        { status: 'In Progress', note: '4-digit start code verified', changedBy: 'provider', timestamp: yesterday },
        { status: 'Completed', note: 'Service marked as Completed by provider', changedBy: 'provider', timestamp: yesterday },
        { status: 'Paid', note: 'Provider confirmed ₹399 cash received', changedBy: 'provider', timestamp: yesterday },
      ],
    });

    const acceptedChatBooking = await Booking.create({
      customer: customers[0]._id,
      provider: providers[0]._id,
      serviceCategory: 'Electrician',
      status: 'Accepted',
      paymentMethod: 'Online',
      isPaid: false,
      paymentStatus: 'Held_in_Escrow',
      startCode: '4829',
      date: tomorrow,
      bookingDateKey: toKey(tomorrow),
      timeSlot: '11:00 AM - 01:00 PM',
      address: 'Sector 6, Bhilai, Chhattisgarh',
      problemDescription: 'Bedroom ceiling fan regulator making buzzing sound.',
      customerCoordinates: [81.3414, 21.22636],
      basePrice: 399,
      surgeMultiplier: 1,
      totalPrice: 399,
      statusHistory: [
        { status: 'Pending', note: `Requested for ${toKey(tomorrow)} (11:00 AM - 01:00 PM)`, changedBy: 'customer', timestamp: yesterday },
        { status: 'Accepted', note: 'Accepted by provider; 4-digit start code issued', changedBy: 'provider', timestamp: now },
      ],
    });

    await Booking.create({
      customer: customers[0]._id,
      provider: providers[3]._id,
      serviceCategory: 'Tutor',
      status: 'Pending',
      paymentMethod: 'Cash',
      isPaid: false,
      paymentStatus: 'Cash_Pending',
      date: tomorrow,
      bookingDateKey: toKey(tomorrow),
      timeSlot: '04:00 PM - 06:00 PM',
      address: 'Sector 6, Bhilai, Chhattisgarh',
      problemDescription: 'Need help preparing for Class 12 Calculus & Integration test.',
      customerCoordinates: [81.3414, 21.22636],
      basePrice: 499,
      surgeMultiplier: 1,
      totalPrice: 499,
      statusHistory: [
        { status: 'Pending', note: `Requested for ${toKey(tomorrow)} (04:00 PM - 06:00 PM)`, changedBy: 'customer', timestamp: now },
      ],
    });

    const { sendNotification } = require('./utils/notify');
    await sendNotification({
      userId: providers[0]._id,
      title: 'Welcome to SkillBridge',
      message: 'Your Electrician profile is verified and live in Bhilai/Durg.',
      type: 'system',
    });

    const seededReviews = await Review.create([
      {
        customer: customers[1]._id,
        provider: providers[1]._id,
        booking: completedBooking2._id,
        rating: 5,
        comment: 'Suresh fixed the kitchen pipe leak cleanly and arrived right on time.',
      },
      {
        customer: customers[2]._id,
        provider: providers[2]._id,
        booking: completedBooking3._id,
        rating: 5,
        comment: 'Rahul serviced our split AC quickly and cooling is back to 100%.',
      },
    ]);

    const seededServices = await Service.find({
      provider: { $in: providers.slice(0, 6).map((p) => p._id) },
    }).lean();
    const catMap = new Map(seededServices.map((s) => [s.provider.toString(), s.category]));

    for (const p of providers.slice(0, 6)) {
      await mintDidForProvider({
        provider: p,
        verifiedCategory: catMap.get(p._id.toString()) || 'Local Expert',
        approvedAt: p.kycVerifiedAt || now,
      });
      await p.save();
    }

    for (const rev of seededReviews) {
      const cat = catMap.get(rev.provider.toString()) || 'Service';
      const blk = await appendBlock({
        eventType: 'REVIEW',
        entityId: rev._id.toString(),
        summary: `Immutable ${rev.rating}★ ${cat} review recorded in Bhilai`,
        city: 'Bhilai',
        category: cat,
        payload: {
          reviewId: rev._id.toString(),
          bookingId: rev.booking.toString(),
          customerId: rev.customer.toString(),
          providerId: rev.provider.toString(),
          rating: rev.rating,
          comment: rev.comment,
        },
      });
      rev.blockIndex = blk.blockIndex;
      rev.blockHash = blk.blockHash;
      rev.previousHash = blk.previousHash;
      await rev.save();
    }

    await SearchLog.create([
      { query: 'pipe leak', category: 'Plumber', createdAt: yesterday },
      { query: 'tap repair', category: 'Plumber', createdAt: yesterday },
      { query: 'sink blocked', category: 'Plumber', createdAt: twoDaysAgo },
      { query: 'water tank leak', category: 'Plumber', createdAt: twoDaysAgo },
      { query: 'pipe burst', category: 'Plumber', createdAt: threeDaysAgo },
      { query: 'bathroom fitting', category: 'Plumber', createdAt: threeDaysAgo },
      { query: 'fan repair', category: 'Electrician', createdAt: yesterday },
      { query: 'mcb trip', category: 'Electrician', createdAt: twoDaysAgo },
      { query: 'inverter wiring', category: 'Electrician', createdAt: threeDaysAgo },
      { query: 'switchboard', category: 'Electrician', createdAt: threeDaysAgo },
      { query: 'ac not cooling', category: 'AC Repair', createdAt: yesterday },
      { query: 'gas refill', category: 'AC Repair', createdAt: twoDaysAgo },
    ]);

    await Message.create([
      {
        bookingId: completedBooking._id,
        senderId: customers[0]._id,
        receiverId: providers[0]._id,
        message: 'Hi Ramesh, please check the main MCB panel when you arrive.',
        isRead: true,
        timestamp: twoDaysAgo,
      },
      {
        bookingId: completedBooking._id,
        senderId: providers[0]._id,
        receiverId: customers[0]._id,
        message: 'Replaced the faulty breaker and tested load. Everything is safe now!',
        isRead: true,
        timestamp: yesterday,
      },
      {
        bookingId: acceptedChatBooking._id,
        senderId: customers[0]._id,
        receiverId: providers[0]._id,
        message: 'Hello, can you bring a modular step regulator?',
        isRead: true,
        timestamp: new Date(now.getTime() - 15 * 60 * 1000),
      },
      {
        bookingId: acceptedChatBooking._id,
        senderId: providers[0]._id,
        receiverId: customers[0]._id,
        message: 'Sure! I am carrying a 5-step regulator and will reach by 11:15 AM.',
        isRead: false,
        timestamp: new Date(now.getTime() - 5 * 60 * 1000),
      },
    ]);

    console.log('Seed completed successfully (Bhilai/Durg GeoJSON Providers)!');
    console.log('Demo Accounts:');
    console.log(` - Admin:             ${admin.email} / adminpassword`);
    console.log(` - Customer:          ${customers[0].email} / password123`);
    console.log(` - Verified Provider: ${providers[0].email} / password123`);
    console.log(` - Pending Provider:  ${providers[6].email} / password123`);
    console.log(` - Completed Booking: ${completedBooking._id}`);

    if (!skipExit) process.exit(0);
  } catch (error) {
    console.error('Seed Error:', error);
    if (!skipExit) process.exit(1);
  }
};

if (require.main === module) {
  seedDatabase();
}

module.exports = { seedDatabase };
