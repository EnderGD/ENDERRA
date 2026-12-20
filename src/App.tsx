import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  Coins,
  Cpu,
  Layers,
  Menu,
  Music2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AccountState, ByokKeySummary, WorkspaceId } from './shared/types';
import { MODEL_REGISTRY } from './shared/modelRegistry';
import { fetchStudioState } from './lib/api';
import { getFirebaseHandles } from './lib/firebase';
import { CreateWorkspace } from './components/CreateWorkspace';
import { MusicWorkspace } from './components/MusicWorkspace';
import { VoiceWorkspace } from './components/VoiceWorkspace';
import { VerifyWorkspace } from './components/VerifyWorkspace';
import { CreditsWorkspace } from './components/CreditsWorkspace';
import { ModelHubWorkspace } from './components/ModelHubWorkspace';

const NAV_ITEMS: Array<{
  id: WorkspaceId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'create', label: 'Create', icon: Layers },
  { id: 'music', label: 'Music & Vocals', icon: Music2 },
  { id: 'voice', label: 'Voice & Dubbing', icon: AudioLines },
  { id: 'verify', label: 'Verify', icon: ShieldCheck },
  { id: 'credits', label: 'Credits & Pro', icon: Coins },
  { id: 'models', label: 'Model Hub', icon: Cpu },
];

const WORKSPACE_TITLES: Record<WorkspaceId, string> = {
  create: 'Create',
  music: 'Music & Vocals',
  voice: 'Voice & Dubbing',
  verify: 'Verify',
  credits: 'Credits & Pro',
  models: 'Model Hub',
};

const EMPTY_ACCOUNT: AccountState = {
  sessionId: '',
  plan: 'free',
  freeDailyCredits: 40,
  freeDailyAllowance: 40,
  premiumDailyCredits: 0,
  premiumDailyAllowance: 0,
  bonusCredits: 25,
  lastDailyResetAt: new Date().toISOString(),
  nextDailyResetAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  canClaimDaily: false,
  ledger: [],
  geminiConfigured: false,
};

function resolveInitialTab(): WorkspaceId {
  try {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param && ['create', 'music', 'voice', 'verify', 'credits', 'models'].includes(param)) {
      return param as WorkspaceId;
    }
  } catch {
    // ignore
  }
  return 'create';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceId>(resolveInitialTab);
  const [account, setAccount] = useState<AccountState>(EMPTY_ACCOUNT);
  const [byokKeys, setByokKeys] = useState<ByokKeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    // Initialize Firebase project handles cleanly for optional cloud sync
    getFirebaseHandles();

    let cancelled = false;
    fetchStudioState()
      .then((res) => {
        if (cancelled) return;
        setAccount(res.account);
        setByokKeys(res.byokKeys);
        setLoadError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to reach server ledger. Check that the backend is running.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const totalCredits =
    account.freeDailyCredits + account.premiumDailyCredits + account.bonusCredits;

  const navigate = (tab: WorkspaceId) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col border-r border-hairline bg-surface">
        <div className="flex h-16 items-center px-6 border-b border-hairline">
          <button
            type="button"
            onClick={() => navigate('create')}
            className="font-display text-lg font-bold tracking-[0.06em] text-ink whitespace-nowrap shrink-0"
          >
            ENDERRA
          </button>
        </div>

        <nav aria-label="Primary workspaces" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-elevated text-ink'
                    : 'text-muted hover:bg-elevated/60 hover:text-ink'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-accent' : 'text-subtle'}`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-hairline p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Studio balance</span>
            <span className="font-mono font-semibold tabular-nums text-ink">
              {loading ? '...' : `${totalCredits} cr`}
            </span>
          </div>
          <div className="text-[11px] text-subtle">
            {MODEL_REGISTRY.length} model adapters · {account.geminiConfigured ? 'Gemini live' : 'Fallback ready'}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/70"
          />
          <aside className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-surface border-r border-hairline">
            <div className="flex h-14 items-center justify-between px-5 border-b border-hairline">
              <span className="font-display text-base font-bold tracking-[0.06em] text-ink">
                ENDERRA
              </span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="text-muted hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Mobile workspaces" className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
                      active ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-accent' : 'text-subtle'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-hairline p-4 text-xs flex justify-between">
              <span className="text-muted">Balance</span>
              <span className="font-mono font-semibold tabular-nums text-ink">{totalCredits} cr</span>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 lg:h-16 items-center justify-between gap-4 border-b border-hairline bg-canvas/95 backdrop-blur px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-md p-1.5 text-muted hover:bg-elevated hover:text-ink"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-sm font-semibold text-ink lg:hidden">
              ENDERRA
            </span>
            <span className="hidden lg:inline text-sm text-muted whitespace-nowrap">
              Workspace / <span className="text-ink font-medium">{WORKSPACE_TITLES[activeTab]}</span>
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate('credits')}
              className="font-mono text-xs tabular-nums text-ink hover:text-accent transition-colors whitespace-nowrap shrink-0"
            >
              {loading ? '...' : `${totalCredits} credits`}
            </button>
            <button
              type="button"
              onClick={() => navigate(activeTab === 'verify' ? 'create' : 'verify')}
              className="rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-[#0a0c10] hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
            >
              {activeTab === 'verify' ? 'Open Create' : 'Verify Media'}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-7 sm:px-8 sm:py-9">
          {loadError && (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200"
            >
              {loadError}
            </div>
          )}

          {activeTab === 'create' && (
            <CreateWorkspace
              account={account}
              onAccountUpdate={setAccount}
              onNavigateModels={() => navigate('models')}
            />
          )}
          {activeTab === 'music' && (
            <MusicWorkspace account={account} onAccountUpdate={setAccount} />
          )}
          {activeTab === 'voice' && (
            <VoiceWorkspace account={account} onAccountUpdate={setAccount} />
          )}
          {activeTab === 'verify' && (
            <VerifyWorkspace account={account} onAccountUpdate={setAccount} />
          )}
          {activeTab === 'credits' && (
            <CreditsWorkspace
              account={account}
              byokKeys={byokKeys}
              onAccountUpdate={setAccount}
              onByokKeysUpdate={setByokKeys}
            />
          )}
          {activeTab === 'models' && <ModelHubWorkspace />}
        </main>

        <footer className="border-t border-hairline px-4 py-5 sm:px-8 text-xs text-subtle flex flex-wrap items-center justify-between gap-2">
          <span>ENDERRA Studio</span>
          <span>Live Gemini text & verification · Simulated media preview fallbacks</span>
        </footer>
      </div>
    </div>
  );
}
