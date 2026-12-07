import React, { useState } from 'react';
import {
  MessageSquare,
  Lightbulb,
  ClipboardList,
  LayoutGrid,
  Sun,
  Compass,
  Users,
  FileText,
  User,
  Plus,
  LifeBuoy,
  Menu,
  X,
} from 'lucide-react';
import { ChatSession } from '../backend/types';

export type PageId =
  | 'chat'
  | 'insights'
  | 'prepare'
  | 'cards'
  | 'checkin'
  | 'values'
  | 'care'
  | 'summary'
  | 'profile'
  | 'detect'
  | 'pro-demo';

interface SidebarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onOpenAskHelp: () => void;
  forceDemoMode: boolean;
  onToggleDemoMode: () => void;
  serverHasKey: boolean;
}

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'chat', label: 'Home', icon: MessageSquare },
  { id: 'insights', label: 'Insights', icon: Lightbulb },
  { id: 'prepare', label: 'Prepare to Speak', icon: ClipboardList },
  { id: 'cards', label: 'Communication Cards', icon: LayoutGrid },
  { id: 'checkin', label: 'Daily Check-in', icon: Sun },
  { id: 'values', label: 'My Values', icon: Compass },
  { id: 'care', label: 'Care Circle', icon: Users },
  { id: 'summary', label: 'Summary', icon: FileText },
  { id: 'profile', label: 'Profile', icon: User },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onOpenAskHelp,
  forceDemoMode,
  onToggleDemoMode,
  serverHasKey,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDemoActive = forceDemoMode || !serverHasKey;

  const handleNav = (id: PageId) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-[#DCE4F0] p-4">
      <div className="space-y-4">
        <div className="space-y-1 pb-3 border-b border-[#DCE4F0]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleNav('chat')}
              className="flex items-center gap-2 text-left font-display text-lg font-bold tracking-tight text-[#172130]"
            >
              <svg
                width="26"
                height="20"
                viewBox="0 0 28 22"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M2 16C6 6 12 6 14 14C16 6 22 6 26 16"
                  stroke="#2B5F9E"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M5 18C9 12 19 12 23 18"
                  stroke="#2A7B6F"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="14" cy="14" r="2.2" fill="#5B4D8A" />
              </svg>
              <span>CalmBridge AI</span>
            </button>
            <span className="text-xs font-semibold text-[#2B5F9E] whitespace-nowrap">
              {isDemoActive ? 'Demo mode' : 'AI mode'}
            </span>
          </div>
          <p className="text-[11px] leading-snug text-[#435266]">
            Bridging Communication Through Personalised Intelligence.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onNewChat();
            handleNav('chat');
          }}
          className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2B5F9E] px-4 py-2 text-base font-semibold text-white hover:bg-[#214C80] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New chat</span>
        </button>

        {sessions.length > 0 && (
          <div>
            <p className="px-2 text-xs font-semibold text-[#435266]">Recent chats</p>
            <div className="mt-1 max-h-28 space-y-1 overflow-y-auto">
              {sessions.slice(0, 5).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectSession(s.id);
                    handleNav('chat');
                  }}
                  className={`w-full truncate rounded-lg px-2.5 py-1.5 text-left text-sm ${
                    activePage === 'chat' && s.id === activeSessionId
                      ? 'bg-[#EEF4FB] font-semibold text-[#214C80]'
                      : 'text-[#435266] hover:bg-[#F7F9FC] hover:text-[#172130]'
                  }`}
                >
                  {s.title || 'New chat'}
                </button>
              ))}
            </div>
          </div>
        )}

        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activePage === item.id ||
              (item.id === 'care' && activePage === 'pro-demo') ||
              (item.id === 'insights' && activePage === 'detect');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#EEF4FB] text-[#214C80] font-semibold'
                    : 'text-[#314155] hover:bg-[#F7F9FC] hover:text-[#172130]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-5 space-y-3 pt-4 border-t border-[#DCE4F0]">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onOpenAskHelp();
          }}
          className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-3 py-2 text-sm font-semibold text-[#322952] hover:bg-[#E7E1F6] whitespace-nowrap"
        >
          <LifeBuoy className="h-4 w-4" />
          <span>Ask for help</span>
        </button>

        {serverHasKey && (
          <button
            type="button"
            onClick={onToggleDemoMode}
            className="w-full min-h-[36px] rounded-lg border border-[#DCE4F0] bg-[#FAFBFD] px-3 py-1 text-xs font-medium text-[#435266] hover:bg-[#EEF4FB]"
          >
            {forceDemoMode ? 'Switch to AI mode' : 'Test Demo mode'}
          </button>
        )}

        <p className="text-xs leading-relaxed text-[#435266]">
          Supportive communication tool only — not a medical device or diagnostic system. Data stays
          on your device unless you choose to share it.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#DCE4F0] bg-white px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => handleNav('chat')}
          className="flex items-center gap-2 font-display text-lg font-bold text-[#172130] whitespace-nowrap"
        >
          <svg width="22" height="16" viewBox="0 0 28 22" fill="none" aria-hidden="true">
            <path
              d="M2 16C6 6 12 6 14 14C16 6 22 6 26 16"
              stroke="#2B5F9E"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M5 18C9 12 19 12 23 18"
              stroke="#2A7B6F"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span>CalmBridge AI</span>
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAskHelp}
            className="min-h-[40px] rounded-xl bg-[#F2EFFA] px-3 py-1.5 text-sm font-semibold text-[#322952]"
          >
            Ask for help
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#DCE4F0] bg-[#F7F9FC] text-[#172130]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-72 max-w-[85vw] h-full overflow-y-auto">{navContent}</div>
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-slate-900/35"
          />
        </div>
      )}

      <aside className="hidden lg:block lg:w-72 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        {navContent}
      </aside>
    </>
  );
};
