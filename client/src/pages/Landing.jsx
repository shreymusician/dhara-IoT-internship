// The public front page that anyone can see. Its look follows the internship poster.
import { Link } from 'react-router-dom';

const PILLARS = [
  ['learn', 'Learn', 'Hands-on technology'],
  ['build', 'Build', 'Your own IoT projects'],
  ['impact', 'Impact', 'Ideas that help nature'],
];

// Simple line drawings: a book, a chip and a sprout.
const ICONS = {
  learn: 'M12 7C10 5 6.5 4.5 3 5v13c3.500-.5 7 0 9 2 2-2 5.500-2.500 9-2V5c-3.500-.5-7 0-9 2zM12 7v13',
  build: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  impact: 'M12 21v-9M12 12c0-4-3-6-8-6 0 4 3 6 8 6zM12 14c0-4 3-6 8-6 0 4-3 6-8 6zM7 21h10',
};

const TOPICS = [
  ['IoT Fundamentals', 'How connected devices sense, share and act on data.'],
  ['ESP32 Programming', 'Program a popular Wi-Fi and Bluetooth microcontroller.'],
  ['Sensors and Actuators', 'Read the real world and make things move or switch.'],
  ['Circuit Design', 'Plan and wire circuits safely and clearly.'],
  ['Embedded C and Firmware', 'Write the code that runs inside the device.'],
  ['Wireless Communication', 'Send data without wires.'],
  ['Dashboards', 'Turn readings into pictures people understand.'],
];

const STEPS = [
  ['Apply', 'Create your account with your details.'],
  ['Take the Dhara Quiz', 'Your mentor sends it. Take it when you are ready.'],
  ['Mentor review', 'A mentor checks your application and decides.'],
  ['Start building', 'Open your assignments and share your work.'],
];

// The curved "signal" lines on both sides of the program pill.
const Signal = ({ flip }) => (
  <svg viewBox="0 0 26 44" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <g fill="none" stroke="#0f7f78" strokeWidth="3" strokeLinecap="round">
      <path className="wave" d="M23 2C10 13 10 31 23 42" />
      <path className="wave outer" d="M12 8C4 16 4 28 12 36" />
    </g>
  </svg>
);

const NumberedList = ({ className, items }) => (
  <ol className={className}>
    {items.map(([title, text], i) => (
      <li className="card" key={title}>
        <span className="number" aria-hidden="true">
          {i + 1}
        </span>
        <h3>{title}</h3>
        <p>{text}</p>
      </li>
    ))}
  </ol>
);

export default function Landing() {
  return (
    <div className="landing">
      <header className="topbar">
        <img src="/logo.png" alt="DHARA" className="brand" />
        <nav aria-label="Main navigation">
          <a
            href="https://www.dharaforindia.com/"
            className="official-link"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Visit the official DHARA website (opens in a new tab)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 21c4.97 0 9-4.03 9-9s-4.03-9-9-9-9 4.03-9 9 4.03 9 9 9Z" />
              <path d="M3 12h18M12 3c2.25 2.45 3.5 5.45 3.5 9S14.25 18.55 12 21c-2.25-2.45-3.5-5.45-3.5-9S9.75 5.45 12 3Z" />
            </svg>
            <span>Official DHARA</span>
            <svg className="external-arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M14 5h5v5M19 5l-8 8M19 10v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h7" />
            </svg>
          </a>
        </nav>
        <div className="who">
          <Link to="/login">Log in</Link>
          <Link to="/signup" className="button">
            Apply Now
          </Link>
        </div>
      </header>

      <section className="hero">
        {/* Decorations: sun, leaves and soft circles */}
        <svg className="decor sun" viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r="24" fill="#ffd873" />
          <circle className="rays" cx="40" cy="40" r="36" fill="none" stroke="#f4b63f" strokeWidth="2.5" strokeDasharray="2 8" strokeLinecap="round" />
        </svg>
        <svg className="decor leaves" viewBox="0 0 200 180" aria-hidden="true">
          <path d="M200 6C150 40 130 80 70 110" fill="none" stroke="#2c8d5c" strokeWidth="4" strokeLinecap="round" />
          <path d="M160 34C110 8 76 22 62 48C104 66 140 60 160 34Z" fill="#35a66d" />
          <path d="M150 46C168 84 150 114 120 128C100 92 116 62 150 46Z" fill="#8fd578" />
          <path d="M98 94C62 78 38 96 28 122C60 134 86 122 98 94Z" fill="#1d7c52" />
        </svg>
        <span className="decor blob one" aria-hidden="true" />
        <span className="decor blob two" aria-hidden="true" />

        <div className="hero-inner">
          <div className="hero-text">
            {/* Both official logos, shown as supplied */}
            <div className="logos">
              <img src="/logo.png" alt="DHARA" width="2170" height="725" />
              <div>
                <span>An initiative of</span>
                <img src="/ahf-logo.jpg" alt="Anita Humanitarian Foundation" width="1600" height="668" />
              </div>
            </div>
            <p className="tagline">Restoring Nature. Measuring Impact. Empowering People.</p>
            <p className="kicker">University Initiative</p>
            <h1>
              IoT &amp; Embedded{' '}
              <span className="accent">
                Systems
                <svg className="swoosh" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M3 8C55 1 140 1 197 6" fill="none" stroke="#f4b63f" strokeWidth="4" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            <p className="program">
              <Signal />
              <span>Internship Program</span>
              <Signal flip />
            </p>
            <p className="lead">Connecting Technology, Innovation &amp; Nature.</p>
            <div className="actions">
              <Link to="/signup" className="button big">
                Apply Now
              </Link>
              <Link to="/login" className="button big ghost">
                I already have an account
              </Link>
            </div>
          </div>
        </div>
      </section>

      <ul className="pillars">
        {PILLARS.map(([id, title, text]) => (
          <li key={id}>
            <span className={`orb ${id}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={ICONS[id]} />
              </svg>
            </span>
            <h2>{title}</h2>
            <p>{text}</p>
          </li>
        ))}
      </ul>

      <section className="band">
        <h2>What you will explore</h2>
        <NumberedList className="topics" items={TOPICS} />
      </section>

      <section className="band">
        <h2>How to join</h2>
        <NumberedList className="steps" items={STEPS} />
      </section>

      <section className="closing">
        <h2>Innovate for Tomorrow. Engineer for Nature.</h2>
        <p>Learn. Build. Innovate. Make an Impact.</p>
        <Link to="/signup" className="button big">
          Apply Now
        </Link>
        <svg className="hills" viewBox="0 0 1200 90" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 40C180 0 340 70 560 42S950 4 1200 40V90H0Z" fill="#cdeacb" />
          <path d="M0 62C220 28 420 88 660 62S1010 34 1200 60V90H0Z" fill="#4fa971" />
          <path d="M0 78C240 56 460 94 720 76S1040 62 1200 74V90H0Z" fill="#0f3d2e" />
        </svg>
      </section>

      <footer>
        <strong>DHARA</strong>, an initiative of Anita Humanitarian Foundation
        <br />
        Restoring Nature. Measuring Impact. Empowering People.
      </footer>
    </div>
  );
}
