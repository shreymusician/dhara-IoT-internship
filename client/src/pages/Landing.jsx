// The public front page that anyone can see.
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';

const TOPICS = [
  ['🌐', 'IoT Fundamentals', 'How connected devices sense, share and act on data.'],
  ['🔌', 'ESP32 Programming', 'Program a popular Wi-Fi and Bluetooth microcontroller.'],
  ['🌡️', 'Sensors and Actuators', 'Read the real world and make things move or switch.'],
  ['⚡', 'Circuit Design', 'Plan and wire circuits safely and clearly.'],
  ['💾', 'Embedded C and Firmware', 'Write the code that runs inside the device.'],
  ['📡', 'Wireless Communication', 'Send data without wires.'],
  ['📊', 'Dashboards', 'Turn readings into pictures people understand.'],
];

const STEPS = [
  ['Create your account', 'Sign up with your name, email and college.'],
  ['Get approved', 'A mentor checks your request and approves it.'],
  ['Start building', 'Log in, open your assignments and share your work.'],
];

// Fades and slides an element in when it scrolls into view.
const reveal = (delay = 0) => ({
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.5, delay },
});

export default function Landing() {
  return (
    <div className="landing">
      <header className="topbar">
        <img src="/logo.png" alt="DHARA" className="brand" />
        <nav />
        <div className="who">
          <Link to="/login">Log in</Link>
          <Link to="/signup" className="button">
            Join
          </Link>
        </div>
      </header>

      <section className="hero">
        {/* Soft floating circles, purely decorative */}
        <span className="blob one" aria-hidden="true" />
        <span className="blob two" aria-hidden="true" />
        <motion.p className="eyebrow" {...reveal()}>
          Restoring Nature. Measuring Impact. Empowering People.
        </motion.p>
        <motion.h1 {...reveal(0.1)}>
          IoT and Embedded Systems <span>Internship</span>
        </motion.h1>
        <motion.p className="lead" {...reveal(0.2)}>
          Learn by building: from your first blinking LED to a dashboard fed by real sensors.
        </motion.p>
        <motion.div className="actions" {...reveal(0.3)}>
          <Link to="/signup" className="button big">
            Join as an intern
          </Link>
          <Link to="/login" className="button big ghost">
            I already have an account
          </Link>
        </motion.div>
      </section>

      <section className="band">
        <h2>What you will explore</h2>
        <div className="grid">
          {TOPICS.map(([icon, title, text], index) => (
            <motion.article className="card topic-card" key={title} {...reveal((index % 4) * 0.08)}>
              <span className="icon" aria-hidden="true">
                {icon}
              </span>
              <h3>{title}</h3>
              <p className="muted">{text}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <section className="band">
        <h2>How to join</h2>
        <ol className="steps">
          {STEPS.map(([title, text], index) => (
            <motion.li className="card" key={title} {...reveal(index * 0.12)}>
              <strong className="step-number">{index + 1}</strong>
              <h3>{title}</h3>
              <p className="muted">{text}</p>
            </motion.li>
          ))}
        </ol>
      </section>

      <footer>
        <strong>DHARA</strong>, an initiative of Anita Humanitarian Foundation
        <br />
        Restoring Nature. Measuring Impact. Empowering People.
      </footer>
    </div>
  );
}
