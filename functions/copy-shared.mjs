// Only functions/ is uploaded, so bring in the site files the reminders share.
import { copyFileSync, mkdirSync } from 'node:fs';

const target = new URL('./shared/', import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of ['emailTemplate.js', 'family.js', 'houseChecklist.js']) {
    copyFileSync(new URL(`../js/${file}`, import.meta.url), new URL(file, target));
}
