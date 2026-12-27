import React, { useState, useMemo } from 'react';
import { CalendarDaysIcon } from '../Icons';
import { useLanguage } from '../../contexts/LanguageContext';
import { Employee, DailyLogEntry, Permission } from '../../types';
import { getPermanentEmployees, getDailyAndSeasonalWorkers } from '../../utils/employeeFilters';

interface DailyLogManagerProps {
    employees: Employee[];
    dailyLogs: DailyLogEntry[];
    onSetDailyLogs: (logs: DailyLogEntry[]) => void;
    currentUserPermissions: Set<Permission>;
}

const DailyLogManager: React.FC<DailyLogManagerProps> = ({ employees, dailyLogs, onSetDailyLogs }) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
    const [rosterTab, setRosterTab] = useState<'permanent' | 'daily'>('permanent');

    const permanentStaff = useMemo(() => getPermanentEmployees(employees), [employees]);
    const dailyWorkers = useMemo(() => getDailyAndSeasonalWorkers(employees), [employees]);
    const visibleEmployees = rosterTab === 'permanent' ? permanentStaff : dailyWorkers;

    const handleLog = (employeeId: string, type: DailyLogEntry['logType']) => {
        const existing = dailyLogs.find(l => l.employeeId === employeeId && l.date.startsWith(date));
        if (existing && existing.logType === type) {
            return;
        }
        const newLog: DailyLogEntry = {
            id: existing ? existing.id : `dl-${employeeId}-${date}`,
            employeeId,
            date,
            logType: type
        };
        const filtered = dailyLogs.filter(l => !(l.employeeId === employeeId && l.date.startsWith(date)));
        onSetDailyLogs([...filtered, newLog]);
    };

    const getStatus = (empId: string) => {
        const log = dailyLogs.find(l => l.employeeId === empId && l.date.startsWith(date));
        return log?.logType;
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex items-center gap-3.5">
                    <div className="h-11 w-11 bg-slate-50 rounded-xl flex items-center justify-center border border-slate-100 shrink-0">
                        <CalendarDaysIcon className="h-5 w-5 text-slate-500" />
                    </div>
                    <div>
                        <h3 className="text-base sm:text-lg font-black text-slate-800 tracking-tight">
                            {isKa ? 'ყოველდღიური დასწრება' : 'Daily Attendance'}
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-400">
                            {rosterTab === 'permanent'
                                ? (isKa ? 'მუდმივი თანამშრომლები და სპეციალისტები' : 'Permanent staff & specialists')
                                : (isKa ? 'მკრეფავები და დღიური/სეზონური მუშები' : 'Pickers & daily / seasonal workers')}
                        </p>
                    </div>
                </div>
                <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="bg-slate-50 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 outline-none border border-slate-200 self-start sm:self-auto"
                />
            </div>

            {/* Strict Separation Tabs: Permanent Staff vs Pickers & Daily Workers */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl w-fit border border-slate-200/80">
                <button
                    type="button"
                    onClick={() => setRosterTab('permanent')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-2 ${
                        rosterTab === 'permanent'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <span>{isKa ? 'მუდმივი პერსონალი' : 'Permanent Staff'}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-black">
                        {permanentStaff.length}
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() => setRosterTab('daily')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-2 ${
                        rosterTab === 'daily'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <span>{isKa ? 'მკრეფავები & დღიური' : 'Pickers & Daily'}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">
                        {dailyWorkers.length}
                    </span>
                </button>
            </div>

            <div className="space-y-2">
                {visibleEmployees.length === 0 ? (
                    <div className="p-8 bg-white border border-dashed border-slate-200 rounded-2xl text-center text-xs font-semibold text-slate-400">
                        {rosterTab === 'permanent'
                            ? (isKa ? 'მუდმივი თანამშრომლები დამატებული არ არის.' : 'No permanent staff members found.')
                            : (isKa ? 'მკრეფავები ან დღიური მუშები დამატებული არ არის.' : 'No pickers or daily workers found.')}
                    </div>
                ) : (
                    visibleEmployees.map(emp => {
                        const status = getStatus(emp.id);
                        return (
                            <div key={emp.id} className="flex flex-wrap justify-between items-center gap-2 p-3.5 sm:p-4 bg-white border border-slate-100 rounded-2xl hover:border-blue-200 transition-all">
                                <div className="min-w-0">
                                    <span className="text-sm font-extrabold text-slate-800 block truncate">{emp.name}</span>
                                    <p className="text-[11px] font-semibold text-slate-400 truncate">
                                        {emp.role || emp.employeeType || (rosterTab === 'permanent' ? (isKa ? 'მუდმივი' : 'Permanent') : (isKa ? 'დღიური' : 'Daily'))}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => handleLog(emp.id, 'Present')}
                                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                                            status === 'Present'
                                                ? 'bg-emerald-600 text-white shadow-xs'
                                                : 'bg-slate-50 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 border border-slate-200'
                                        }`}
                                    >
                                        {isKa ? 'ესწრება' : 'Present'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleLog(emp.id, 'Late')}
                                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                                            status === 'Late'
                                                ? 'bg-amber-500 text-white shadow-xs'
                                                : 'bg-slate-50 text-slate-500 hover:text-amber-700 hover:bg-amber-50 border border-slate-200'
                                        }`}
                                    >
                                        {isKa ? 'დააგვიანა' : 'Late'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleLog(emp.id, 'Absent')}
                                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                                            status === 'Absent'
                                                ? 'bg-rose-600 text-white shadow-xs'
                                                : 'bg-slate-50 text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200'
                                        }`}
                                    >
                                        {isKa ? 'არ ესწრება' : 'Absent'}
                                    </button>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default DailyLogManager;
