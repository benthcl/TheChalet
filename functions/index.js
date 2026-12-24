// Once a day, queues personal reminders in `mail`. The Trigger Email extension sends them.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { defineBoolean } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { planReminders, parisDay } from './reminders.js';
import { EMAIL_FROM, EMAIL_REPLY_TO } from './shared/family.js';

const DRY_RUN = defineBoolean('DRY_RUN', { default: true });
const ALREADY_EXISTS = 6;

initializeApp();

export const sendStayReminders = onSchedule({
    schedule: '0 18 * * *',
    timeZone: 'Europe/Paris',
    region: 'europe-west1',
    retryCount: 3, // safe: a reminder that is already queued is skipped
    maxInstances: 1
}, async () => {
    const db = getFirestore();
    const today = parisDay(new Date());

    const [bookings, status, handovers] = await Promise.all([
        db.collection('bookings').where('endDate', '>=', today).get(),
        db.doc('house/status').get(),
        db.collection('handover_reports').orderBy('timestamp', 'desc').limit(50).get()
    ]);

    const reminders = planReminders({
        today,
        bookings: bookings.docs.map(d => ({ ...d.data(), id: d.id })),
        status: status.exists ? status.data() : null,
        handovers: handovers.docs.map(d => {
            const data = d.data();
            return { ...data, day: parisDay(data.timestamp.toDate()) };
        })
    });

    const count = (type) => reminders.filter(r => r.type === type).length;
    logger.info('Reminders due', { today, arrive: count('arrive'), leave: count('leave'), dryRun: DRY_RUN.value() });
    if (DRY_RUN.value()) return;

    let failed = 0;
    for (const { id, type, to, mail } of reminders) {
        try {
            await db.collection('mail').doc(id).create({
                to: [to],
                from: EMAIL_FROM,
                replyTo: EMAIL_REPLY_TO,
                message: mail,
                createdAt: FieldValue.serverTimestamp(),
                meta: { type: `reminder_${type}` }
            });
        } catch (err) {
            if (err.code === ALREADY_EXISTS) continue;
            failed += 1;
            logger.error('Could not queue reminder', { id, message: err.message });
        }
    }
    if (failed) throw new Error(`${failed} reminder(s) could not be queued`);
});
