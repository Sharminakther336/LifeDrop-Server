// Seed sample data so the demo looks alive on first run.
// Usage: npm run seed
//
// Safe to run again: every document has a seedKey and is upserted,
// so re-running updates the same sample rows instead of duplicating them.
// NOTE: this creates NO auth users/passwords - register real users in the client.
import { closeDb, getCollection } from '../config/db.js';

const daysFromNow = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const sampleRequests = [
  {
    seedKey: 'seed-request-1',
    requesterId: 'sample-requester-1',
    requesterName: 'Sample Requester One',
    requesterEmail: 'sample.requester1@example.com',
    recipientName: 'Abdul Karim',
    recipientDistrict: 'Dhaka',
    recipientUpazila: 'Mirpur',
    hospitalName: 'Dhaka Medical College Hospital',
    fullAddress: 'Ward 5, Dhaka Medical College Hospital, Dhaka',
    bloodGroup: 'B+',
    donationDate: daysFromNow(2),
    donationTime: '10:00',
    requestMessage: 'Operation er jonno 2 bag B+ rokto lagbe. Please help.',
    status: 'pending',
  },
  {
    seedKey: 'seed-request-2',
    requesterId: 'sample-requester-2',
    requesterName: 'Sample Requester Two',
    requesterEmail: 'sample.requester2@example.com',
    recipientName: 'Fatema Begum',
    recipientDistrict: 'Chattogram',
    recipientUpazila: 'Panchlaish',
    hospitalName: 'Chattogram Medical College Hospital',
    fullAddress: 'Emergency unit, Chattogram Medical College Hospital',
    bloodGroup: 'O-',
    donationDate: daysFromNow(1),
    donationTime: '14:30',
    requestMessage: 'Urgent O- blood needed for my mother. Donor er jawa-ashar khoroch deya hobe.',
    status: 'pending',
  },
  {
    seedKey: 'seed-request-3',
    requesterId: 'sample-requester-3',
    requesterName: 'Sample Requester Three',
    requesterEmail: 'sample.requester3@example.com',
    recipientName: 'Rahim Uddin',
    recipientDistrict: 'Khulna',
    recipientUpazila: 'Sonadanga',
    hospitalName: 'Khulna Medical College Hospital',
    fullAddress: 'Blood bank desk, Khulna Medical College Hospital',
    bloodGroup: 'A+',
    donationDate: daysFromNow(4),
    donationTime: '09:00',
    requestMessage: 'Thalassemia patient er jonno regular A+ rokto lage.',
    status: 'pending',
  },
  {
    seedKey: 'seed-request-4',
    requesterId: 'sample-requester-4',
    requesterName: 'Sample Requester Four',
    requesterEmail: 'sample.requester4@example.com',
    recipientName: 'Nasrin Akter',
    recipientDistrict: 'Rajshahi',
    recipientUpazila: 'Boalia',
    hospitalName: 'Rajshahi Medical College Hospital',
    fullAddress: 'Gyne ward, Rajshahi Medical College Hospital',
    bloodGroup: 'AB+',
    donationDate: daysFromNow(3),
    donationTime: '11:00',
    requestMessage: 'Delivery er age AB+ donor ready thakle valo hoy.',
    status: 'pending',
  },
  {
    seedKey: 'seed-request-5',
    requesterId: 'sample-requester-5',
    requesterName: 'Sample Requester Five',
    requesterEmail: 'sample.requester5@example.com',
    recipientName: 'Tanvir Hasan',
    recipientDistrict: 'Sylhet',
    recipientUpazila: 'Sylhet Sadar',
    hospitalName: 'Sylhet MAG Osmani Medical College Hospital',
    fullAddress: 'ICU gate, Osmani Medical College Hospital, Sylhet',
    bloodGroup: 'O+',
    donationDate: daysFromNow(5),
    donationTime: '16:00',
    requestMessage: 'Accident patient er jonno O+ rokto lagbe.',
    status: 'pending',
  },
  {
    seedKey: 'seed-request-6',
    requesterId: 'sample-requester-6',
    requesterName: 'Sample Requester Six',
    requesterEmail: 'sample.requester6@example.com',
    recipientName: 'Shirin Sultana',
    recipientDistrict: 'Barishal',
    recipientUpazila: 'Barishal Sadar',
    hospitalName: 'Sher-e-Bangla Medical College Hospital',
    fullAddress: 'Ward 12, Sher-e-Bangla Medical College Hospital',
    bloodGroup: 'A-',
    donationDate: daysFromNow(6),
    donationTime: '10:30',
    requestMessage: 'A- rare group, donor pele khub upokar hobe.',
    status: 'pending',
  },
];

const sampleFunds = [
  { seedKey: 'seed-fund-1', userId: 'sample-funder-1', name: 'Sample Funder One', email: 'sample.funder1@example.com', amount: 25 },
  { seedKey: 'seed-fund-2', userId: 'sample-funder-2', name: 'Sample Funder Two', email: 'sample.funder2@example.com', amount: 50 },
  { seedKey: 'seed-fund-3', userId: 'sample-funder-3', name: 'Sample Funder Three', email: 'sample.funder3@example.com', amount: 10 },
];

const sampleMessages = [
  {
    seedKey: 'seed-contact-1',
    name: 'Sample Visitor',
    email: 'sample.visitor@example.com',
    subject: 'How to become a donor?',
    message: 'Assalamu alaikum, ami donor hote chai. Ki korte hobe?',
    status: 'unread',
  },
  {
    seedKey: 'seed-contact-2',
    name: 'Sample Supporter',
    email: 'sample.supporter@example.com',
    subject: 'Great initiative',
    message: 'LifeDrop is a wonderful idea. Best wishes!',
    status: 'read',
  },
];

async function upsertAll(collectionName, docs, extra) {
  const collection = await getCollection(collectionName);
  for (const doc of docs) {
    await collection.updateOne(
      { seedKey: doc.seedKey },
      { $set: { ...doc, ...extra, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
  }
  console.log(`${collectionName}: ${docs.length} sample documents ready.`);
}

try {
  await upsertAll('donationRequests', sampleRequests, {
    donorId: null,
    donorName: null,
    donorEmail: null,
    respondedAt: null,
  });
  await upsertAll('funds', sampleFunds, {
    currency: 'usd',
    stripeSessionId: null,
    paymentStatus: 'paid',
  });
  // Funds need a unique-ish session id per seed row for display purposes.
  const funds = await getCollection('funds');
  for (const fund of sampleFunds) {
    await funds.updateOne({ seedKey: fund.seedKey }, { $set: { stripeSessionId: `seed_${fund.seedKey}` } });
  }
  await upsertAll('contactMessages', sampleMessages, {});
  console.log('Seed complete. Sample requester emails use example.com - no real users were created.');
} catch (error) {
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
