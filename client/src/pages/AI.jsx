// DHARA AI: a personal assistant for every account, using that person's own key.
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Analytics, MyPoints } from '../components/AIPoints.jsx';
import AIChat from '../components/AIChat.jsx';
import AIProviders from '../components/AIProviders.jsx';
import { Loading, PageHead } from '../components/ui.jsx';

// What the assistant offers each kind of account.
const HELP = {
  intern: {
    text: 'Your study coach: check your progress, learn from the resources and get unstuck.',
    ideas: [
      'How am I doing in the internship?',
      'Explain a topic from our resources, then quiz me on it',
      'Give me a hint for my open assignment',
      'How can I improve my skills and contribute more?',
    ],
  },
  mentor: {
    text: 'Your teaching assistant: plan lessons, personalise learning and invent activities.',
    ideas: [
      'Which interns need support right now, and how can I help?',
      'Draft a two-week learning schedule for an intern who is behind',
      'Suggest interesting topics for the next session',
      'Give me three hands-on activity ideas with ESP32',
    ],
  },
  admin: {
    text: 'Your assistant for leading the cohort: teaching help and an overview of how everyone is doing.',
    ideas: [
      'Summarise how the cohort is doing this week',
      'Which interns need support, and why?',
      'How are mentors contributing, and where can they get help?',
      'Give me activity ideas for the whole cohort',
    ],
  },
};

export default function AI() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const pointsLabel = user.role === 'admin' ? 'Analytics' : 'My points';
  const tabs = [
    ['chat', 'Chat'],
    ['points', pointsLabel],
    ['setup', 'Setup'],
  ];
  const tab = tabs.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'chat';
  const open = (id) => setParams(id === 'chat' ? {} : { tab: id }, { replace: true });
  const config = useApi('/ai/config', { live: false });
  const isReady = Boolean(config.data?.enabled && config.data.noticeAccepted && config.data.active);

  return (
    <>
      <PageHead title="DHARA AI" text={HELP[user.role].text} />
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? '' : 'ghost'}
            key={id}
            onClick={() => {
              open(id);
              config.reload(); // the setup may have changed
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'setup' && <AIProviders onReady={config.reload} />}
      {tab === 'points' && (user.role === 'admin' ? <Analytics ready={isReady} /> : <MyPoints />)}
      {tab === 'chat' &&
        (config.data ? (
          <AIChat config={config} help={HELP[user.role]} onSetup={() => open('setup')} />
        ) : (
          <Loading error={config.error} />
        ))}
    </>
  );
}
