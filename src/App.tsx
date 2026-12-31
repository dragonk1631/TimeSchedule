import { Calendar, FileText, Repeat, Settings, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import { CalendarTab } from './components/CalendarTab.tsx';
import { ClientsTab } from './components/ClientsTab.tsx';
import { ExportTab } from './components/ExportTab.tsx';
import { RoutineTab } from './components/RoutineTab.tsx';
import { SettingsTab } from './components/SettingsTab.tsx';
import { TopHeader } from './components/TopHeader.tsx';
import { useAuth } from './context/AuthContext.tsx';
import { createSampleState, usePlanStore } from './storage/usePlanStore.ts';
import { formatDateParts } from './utils/holidays.ts';

type TabKey = 'calendar' | 'routine' | 'clients' | 'export' | 'settings';

function getInitialYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getInitialDate(yearMonth: string): string {
  const now = new Date();
  const todayYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (todayYm === yearMonth) {
    return formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  return `${yearMonth}-01`;
}

function shiftYearMonth(yearMonth: string, offset: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function App() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('calendar');
  const [yearMonth, setYearMonth] = useState<string>(getInitialYearMonth);
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getInitialDate(getInitialYearMonth()),
  );
  const [selectedClientId, setSelectedClientId] = useState<string>('ALL');

  const {
    state,
    upsertClient,
    deleteClient,
    upsertEntry,
    addManyEntries,
    deleteEntry,
    deleteRoutineGeneratedInMonth,
    upsertRoutine,
    deleteRoutine,
    updateSettings,
    replaceAllState,
  } = usePlanStore(user.id);

  const handleChangeMonth = (offset: number) => {
    const nextYm = shiftYearMonth(yearMonth, offset);
    setYearMonth(nextYm);
    setSelectedDate(`${nextYm}-01`);
  };

  const showOnboardingBanner =
    state.clients.length === 0 && state.entries.length === 0 && activeTab === 'calendar';

  return (
    <div className="app-shell">
      <TopHeader
        yearMonth={yearMonth}
        onChangeMonth={handleChangeMonth}
        clients={state.clients}
        selectedClientId={selectedClientId}
        onSelectClient={setSelectedClientId}
        entries={state.entries}
        settings={state.settings}
      />

      <main className="main-content">
        {showOnboardingBanner && (
          <div
            className="alert alert-info"
            style={{ flexShrink: 0, justifyContent: 'space-between', alignItems: 'center' }}
          >
            <div style={{ fontSize: 12 }}>
              <strong>처음이신가요?</strong> 예시를 불러와 바로 체험해 보세요.
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flexShrink: 0 }}
              onClick={() => replaceAllState(createSampleState(yearMonth, false))}
            >
              <Sparkles size={13} /> 예시 체험
            </button>
          </div>
        )}

        {activeTab === 'calendar' && (
          <CalendarTab
            yearMonth={yearMonth}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            selectedClientId={selectedClientId}
            clients={state.clients}
            entries={state.entries}
            settings={state.settings}
            onSaveEntry={upsertEntry}
            onAddManyEntries={addManyEntries}
            onDeleteEntry={deleteEntry}
            onGoToClients={() => setActiveTab('clients')}
          />
        )}

        {activeTab === 'routine' && (
          <RoutineTab
            yearMonth={yearMonth}
            selectedClientId={selectedClientId}
            clients={state.clients}
            routines={state.routines}
            entries={state.entries}
            settings={state.settings}
            onSaveRoutine={upsertRoutine}
            onDeleteRoutine={deleteRoutine}
            onApplyEntries={addManyEntries}
            onClearRoutineEntriesInMonth={deleteRoutineGeneratedInMonth}
            onGoToClients={() => setActiveTab('clients')}
          />
        )}

        {activeTab === 'clients' && (
          <ClientsTab
            clients={state.clients}
            entries={state.entries}
            yearMonth={yearMonth}
            settings={state.settings}
            onSaveClient={upsertClient}
            onDeleteClient={(id) => {
              deleteClient(id);
              if (selectedClientId === id) setSelectedClientId('ALL');
            }}
            onSelectClientFilter={(id) => {
              setSelectedClientId(id);
              setActiveTab('calendar');
            }}
          />
        )}

        {activeTab === 'export' && (
          <ExportTab
            yearMonth={yearMonth}
            selectedClientId={selectedClientId}
            clients={state.clients}
            entries={state.entries}
            settings={state.settings}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            state={state}
            yearMonth={yearMonth}
            onUpdateSettings={updateSettings}
            onReplaceAllState={replaceAllState}
          />
        )}
      </main>

      <nav className="bottom-nav no-print" aria-label="주 메뉴">
        <button
          type="button"
          className={`nav-btn nav-routine ${activeTab === 'routine' ? 'active' : ''}`}
          onClick={() => setActiveTab('routine')}
        >
          <Repeat size={19} />
          <span>루틴자동</span>
        </button>
        <button
          type="button"
          className={`nav-btn nav-clients ${activeTab === 'clients' ? 'active' : ''}`}
          onClick={() => setActiveTab('clients')}
        >
          <Users size={19} />
          <span>이용자</span>
        </button>
        <button
          type="button"
          className={`nav-btn nav-calendar ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveTab('calendar')}
        >
          <Calendar size={21} />
          <span>달력</span>
        </button>
        <button
          type="button"
          className={`nav-btn nav-export ${activeTab === 'export' ? 'active' : ''}`}
          onClick={() => setActiveTab('export')}
        >
          <FileText size={19} />
          <span>계획서</span>
        </button>
        <button
          type="button"
          className={`nav-btn nav-settings ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={19} />
          <span>설정</span>
        </button>
      </nav>
    </div>
  );
}

export default App;
