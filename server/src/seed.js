// Creates the first accounts.
import { config } from './config.js';
import { Assignment } from './models/Assignment.js';
import { Submission } from './models/Submission.js';
import { User } from './models/User.js';
import * as check from './utils/http.js';
import { hashPassword } from './utils/passwords.js';

// MADE-UP practice accounts. They are only ever created in the local practice database.
export const DEMO = {
  // The Cohort Admin (the email says "mentor" for historical reasons).
  admin: { name: 'Demo Cohort Admin', email: 'mentor@dhara.test', password: 'Practice-Mentor-2468' },
  mentor: { name: 'Priya Demo Mentor', email: 'guide@dhara.test', password: 'Practice-Guide-8642' },
  internPassword: 'Practice-Intern-1357',
  interns: [
    { name: 'Asha Demo', email: 'asha@dhara.test', college: 'Sample College A', batch: 'Demo Batch' },
    { name: 'Ravi Sample', email: 'ravi@dhara.test', college: 'Sample College B', batch: 'Demo Batch' },
    { name: 'Meera Example', email: 'meera@dhara.test', college: 'Sample College A', batch: 'Demo Batch' },
  ],
};

export async function seedDemoData() {
  if (await User.exists({})) return false;
  const admin = await User.create({
    name: DEMO.admin.name,
    email: DEMO.admin.email,
    role: 'admin',
    passwordHash: await hashPassword(DEMO.admin.password),
  });
  const mentor = await User.create({
    name: DEMO.mentor.name,
    email: DEMO.mentor.email,
    role: 'mentor',
    passwordHash: await hashPassword(DEMO.mentor.password),
  });
  const passwordHash = await hashPassword(DEMO.internPassword);
  const [asha, ravi, meera] = await User.create(
    // The first two demo interns belong to the demo mentor; the third has none yet.
    DEMO.interns.map((intern, i) => ({ ...intern, role: 'intern', passwordHash, mentor: i < 2 ? mentor._id : null })),
    { ordered: true },
  );
  const everyone = [asha._id, ravi._id, meera._id];
  const [blink, sensor] = await Assignment.create(
    [
      {
        title: 'Blink an LED with ESP32',
        topic: 'ESP32 Programming',
        description:
          'Make an LED blink once per second using an ESP32. Share your code and say which GPIO pin and resistor you used.',
        assignedTo: everyone,
        createdBy: admin._id,
      },
      {
        title: 'Read temperature from a sensor',
        topic: 'Sensors and Actuators',
        description: 'Connect a temperature sensor and print readings to the Serial Monitor. Explain your wiring.',
        assignedTo: everyone,
        createdBy: admin._id,
      },
      {
        title: 'Draw an IoT block diagram',
        topic: 'IoT Fundamentals',
        description: 'Show how data travels from a sensor to a dashboard. Add a link to your diagram.',
        assignedTo: everyone,
        createdBy: admin._id,
      },
    ],
    { ordered: true },
  );
  await Submission.create(
    [
      {
        assignment: blink._id,
        intern: asha._id,
        answer: 'Used GPIO 2 with a 220 ohm resistor. The LED blinks every second.',
        status: 'approved',
        feedback: 'Clean work! Next, try using millis() instead of delay().',
        submittedAt: new Date(),
        reviewedAt: new Date(),
      },
      {
        assignment: sensor._id,
        intern: ravi._id,
        answer: 'Readings appear on the Serial Monitor. Data pin is connected to GPIO 4.',
        submittedAt: new Date(),
      },
    ],
    { ordered: true },
  );
  return true;
}

// Real deployments: create the first admin from the values in .env.
export async function ensureAdmin() {
  if (await User.exists({ role: 'admin' })) return false;
  const { name, email, password } = config.admin;
  if (!email || !password) {
    console.warn('No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env, then restart.');
    return false;
  }
  await User.create({
    name,
    email: check.email(email),
    role: 'admin',
    passwordHash: await hashPassword(check.password(password, 'ADMIN_PASSWORD')),
  });
  console.log('First admin account created. You can now remove ADMIN_PASSWORD from .env.');
  return true;
}
