import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { ConfirmProvider } from './components/Confirm.jsx';
import Layout from './components/Layout.jsx';
import Splash from './components/Splash.jsx';
import AiStaff from './pages/AiStaff.jsx';
import Calendar from './pages/Calendar.jsx';
import Companies from './pages/Companies.jsx';
import Docs from './pages/Docs.jsx';
import Login from './pages/Login.jsx';
import Rental from './pages/Rental.jsx';
import Settings from './pages/Settings.jsx';
import Sites from './pages/Sites.jsx';
import Tasks from './pages/Tasks.jsx';
import Vehicles from './pages/Vehicles.jsx';

const ALL_PAGES = {
  ai: 'AI社員',
  tasks: '業務タスク',
  vehicles: '車両一覧',
  rental: 'レンタル掲載',
  sites: 'HP閲覧',
  docs: '各種資料',
  companies: '会社情報',
  calendar: 'カレンダー',
  settings: '設定',
};
// レンタル掲載は、権限のあるユーザーだけに出す
const pagesFor = (user) => Object.fromEntries(Object.entries(ALL_PAGES).filter(([k]) => k !== 'rental' || user?.rental));
const pageFromHash = () => {
  const p = window.location.hash.replace('#/', '');
  return ALL_PAGES[p] ? p : 'tasks';
};

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [page, setPage] = useState(pageFromHash());

  useEffect(() => {
    api
      .me()
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = useCallback((p) => {
    window.location.hash = `#/${p}`;
    setPage(p);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
    }
  }, []);

  // セッション切れで401が返ったらログイン画面へ戻す
  const onAuthError = useCallback((e) => {
    if (e?.status === 401) setUser(null);
  }, []);

  if (checking) return <Splash />;
  if (!user) return <Login onLogin={setUser} />;

  const PAGES = pagesFor(user);
  const shownPage = PAGES[page] ? page : 'tasks';

  return (
    <ConfirmProvider>
      <Layout user={user} page={shownPage} pages={PAGES} onNavigate={go} onLogout={logout}>
        {shownPage === 'ai' && <AiStaff me={user} onAuthError={onAuthError} />}
        {shownPage === 'tasks' && <Tasks me={user} onAuthError={onAuthError} />}
        {shownPage === 'vehicles' && <Vehicles onAuthError={onAuthError} />}
        {shownPage === 'rental' && <Rental onAuthError={onAuthError} />}
        {shownPage === 'sites' && <Sites />}
        {shownPage === 'docs' && <Docs onAuthError={onAuthError} />}
        {shownPage === 'companies' && <Companies me={user} onAuthError={onAuthError} />}
        {shownPage === 'calendar' && <Calendar onAuthError={onAuthError} />}
        {shownPage === 'settings' && <Settings me={user} onMeChange={setUser} onAuthError={onAuthError} />}
      </Layout>
    </ConfirmProvider>
  );
}
