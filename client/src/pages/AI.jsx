// DHARA AI used to be a page. It is now the floating button, so old links
// (such as /ai?tab=setup) open it on top of the home page instead.
import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAssistant } from '../components/AIAssistant.jsx';

export default function AI() {
  const [params] = useSearchParams();
  const assistant = useAssistant();
  const tab = ['points', 'setup'].includes(params.get('tab')) ? params.get('tab') : 'chat';
  useEffect(() => assistant.open(tab), []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Navigate to="/" replace />;
}
