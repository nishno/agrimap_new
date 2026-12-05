import React from 'react';
import { AppMode } from '../types';

interface ProfileEarningsSwitcherProps {
  activeTab: 'profile' | 'my_work';
  onSelect: (mode: AppMode) => void;
  language: string;
}

export const ProfileEarningsSwitcher: React.FC<ProfileEarningsSwitcherProps> = ({
  activeTab,
  onSelect,
  language,
}) => {
  const isKa = language === 'ka';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-2 sm:p-2.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 px-2">
        <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
            />
          </svg>
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
            {isKa ? 'პირადი კაბინეტი' : 'Personal Hub'}
          </div>
          <div className="text-sm font-black text-slate-900 truncate">
            {isKa ? 'ჩემი პროფილი და შემოსავალი' : 'My Profile & Earnings'}
          </div>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={isKa ? 'პროფილის და შემოსავლის გადამრთველი' : 'Switch between My Profile and Work & Earnings'}
        className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'profile'}
          onClick={() => onSelect('profile')}
          className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
            activeTab === 'profile'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
          }`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0z"
            />
          </svg>
          <span>{isKa ? 'ჩემი პროფილი' : 'My Profile'}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'my_work'}
          onClick={() => onSelect('my_work')}
          className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
            activeTab === 'my_work'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
          }`}
        >
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
            />
          </svg>
          <span>{isKa ? 'სამუშაო და შემოსავალი' : 'Work & Earnings'}</span>
        </button>
      </div>
    </div>
  );
};

export default ProfileEarningsSwitcher;
