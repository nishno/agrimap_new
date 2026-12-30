import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { WorkAssignment, Employee, Alert, ActiveDrawingTool, DrawingTool, PlantationFeature, LinePlantationFeature, AreaPlantationFeature, User, OperationalLog } from '../types';
import { isValidCoordinate } from '../types';
import { 
    BellIcon, PlusCircleIcon, CalendarDaysIcon, CheckIcon, TrashIcon, 
    MapPinIcon, XCircleIcon, BriefcaseIcon, ChevronLeftIcon, ChevronRightIcon, 
    MicrophoneIcon, AcademicCapIcon, StopIcon, RectangleGroupIcon,
    SearchIcon, RectangleStackIcon, PlayIcon, CircleIcon, MapIcon
} from './Icons';
import {
    MessageSquare, Video, Share2, CheckSquare, EyeOff, Eye,
    PanelLeftClose, PanelLeftOpen, Plus, Crosshair, Copy, FileText, Briefcase, Calendar
} from 'lucide-react';
import ShareToGoogleChatModal from './ShareToGoogleChatModal';
import { formatTasksForGoogleChat, formatPlantationFeatureForGoogleChat } from '../services/googleChatService';
import { useLanguage } from '../contexts/LanguageContext';
import { useAiAssistant } from '../hooks/useAiAssistant';
import { toast } from 'sonner';
import ModuleAiAssistant from './ModuleAiAssistant';
import { generateSeedlingCoordinates, getSphericalPolygonArea } from '../services/geospatialService';
import MapComponent, { MapComponentProps } from './MapComponent';
import { Polyline } from 'react-leaflet';
import L from 'leaflet';
import ResizableDivider from './common/ResizableDivider';
import { safeStorage } from '../services/storageService';
import HiddenPanelsDock, { HiddenPanelDescriptor } from './common/HiddenPanelsDock';
import MapContextMenu, { MapContextMenuItem, MapContextMenuState } from './common/MapContextMenu';
import { MapWorkTaskModal } from './MapWorkTaskModal';
import { isTaskAreaFeature, getTaskVisualStyle, getWorkerActionLabel, detectContainingSector, type TaskAreaCategory } from '../utils/taskMapStyles';

interface PlannerAndRemainderViewProps {
    workAssignments: WorkAssignment[];
    onSetWorkAssignments: (assignments: WorkAssignment[]) => void;
    employees: Employee[];
    checkpoints: any[];
    notes: any[];
    alerts: Alert[];
    onSetAlerts: (alerts: Alert[]) => void;
    onUpdateFeature: (feature: PlantationFeature) => void;
    onSelectFeature: (id: string | null, options?: { fromPanel?: boolean }) => void;
    onDeleteFeature?: (ids: string[]) => void;
    mapProps: MapComponentProps;
    onSetAppMode: (mode: any) => void;
    activeDrawingTool: ActiveDrawingTool;
    onSetActiveDrawingTool: (tool: ActiveDrawingTool) => void;
    onFeatureDrawn: (type: any, geometry: any, clickPos?: any, metadata?: any) => void;
    currentUser?: User | null;
    operationalLogs?: OperationalLog[];
    onSetOperationalLogs?: (logs: OperationalLog[] | ((prev: OperationalLog[]) => OperationalLog[])) => void;
}

/**
 * TaskModal: A clean, focused modal for creating and editing tasks.
 */
const TaskModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onSave: (task: WorkAssignment) => void;
    task: WorkAssignment | null;
    employees: Employee[];
    checkpoints: any[];
    onSendCommand: (cmd: string, context: any) => Promise<void>;
    isAiLoading: boolean;
    isKa?: boolean;
    currentUser?: User | null;
}> = ({ isOpen, onClose, onSave, task, employees, checkpoints, onSendCommand, isAiLoading, isKa, currentUser }) => {
    const defaultAssigner = currentUser?.name || currentUser?.email || (isKa ? 'მენეჯერი' : 'Manager');
    const [formState, setFormState] = useState<Partial<WorkAssignment>>({
        workName: '',
        date: new Date().toISOString().split('T')[0],
        assignedEmployeeIds: [],
        notes: '',
        status: 'planned',
        taskType: 'Other',
        taskCategory: 'task',
        priority: 'medium',
        isUrgent: false,
        assignedBy: defaultAssigner,
        workerCount: 1,
        sectorName: '',
        areaHa: 0,
        measuredAreaM2: 0,
        sectorIds: [],
        checkpointId: '',
        linkedFeatureId: '',
    });
    
    const [taskTime, setTaskTime] = useState('09:00');
    const [addToWorkAssignment, setAddToWorkAssignment] = useState(false);

    const plantationFeatures = (window as any).plantationFeatures || [];

    useEffect(() => {
        if (isOpen) {
            if (task) {
                const d = new Date(task.date);
                const safeDate = !isNaN(d.getTime()) ? d.toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
                const initialCategory: TaskAreaCategory =
                    task.taskCategory || (task.status === 'active' ? 'active_work' : task.status === 'planned' ? 'planning' : 'task');
                setFormState({
                    ...task,
                    date: safeDate,
                    taskCategory: initialCategory,
                    assignedBy: task.assignedBy || defaultAssigner,
                    workerCount: Number.isFinite(task.workerCount) ? task.workerCount : (task.assignedEmployeeIds?.length || 1),
                    isUrgent: Boolean(task.isUrgent || task.priority === 'urgent'),
                    priority: task.priority || (task.isUrgent ? 'urgent' : 'medium'),
                });
                setTaskTime(!isNaN(d.getTime()) ? d.toTimeString().slice(0, 5) : '09:00');
                setAddToWorkAssignment(Boolean(task.addToWorkAssignment || task.status === 'active' || task.status === 'completed' || initialCategory === 'active_work'));
            } else {
                setFormState({
                    workName: '',
                    date: new Date().toISOString().split('T')[0],
                    assignedEmployeeIds: [],
                    notes: '',
                    status: 'pending',
                    taskType: 'Other',
                    taskCategory: 'task',
                    priority: 'medium',
                    isUrgent: false,
                    assignedBy: defaultAssigner,
                    workerCount: 1,
                    sectorName: '',
                    areaHa: 0,
                    measuredAreaM2: 0,
                    sectorIds: [],
                });
                setTaskTime('09:00');
                setAddToWorkAssignment(false);
            }
        }
    }, [task, isOpen, defaultAssigner]);

    const currentCategory = (formState.taskCategory || 'task') as TaskAreaCategory;
    const isUrgent = Boolean(formState.isUrgent || formState.priority === 'urgent');
    const visualStyle = getTaskVisualStyle({
        status: formState.status,
        priority: isUrgent ? 'urgent' : formState.priority,
        taskCategory: currentCategory,
        isUrgent,
        isKa
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const dateObj = new Date(`${formState.date}T${taskTime}`);
        const finalStatus = formState.status || (currentCategory === 'active_work' ? 'active' : currentCategory === 'planning' ? 'planned' : 'pending');
        const finalPriority = isUrgent ? 'urgent' : (formState.priority === 'urgent' ? 'medium' : (formState.priority || 'medium'));
        const finalStyle = getTaskVisualStyle({
            status: finalStatus,
            priority: finalPriority,
            taskCategory: currentCategory,
            isUrgent,
            isKa
        });
        const shouldSyncWork = Boolean(addToWorkAssignment);

        onSave({
            ...formState,
            id: task?.id || `work-${Date.now()}`,
            date: !isNaN(dateObj.getTime()) ? dateObj.toISOString() : new Date().toISOString(),
            workName: formState.workName?.trim() || (isKa ? 'უსახელო დავალება' : 'Untitled Task'),
            status: finalStatus as any,
            taskCategory: currentCategory,
            priority: finalPriority as any,
            isUrgent,
            color: finalStyle.color,
            assignedBy: formState.assignedBy?.trim() || defaultAssigner,
            workerCount: Math.max(0, Number(formState.workerCount) || 0),
            source: 'planner',
            addToWorkAssignment: shouldSyncWork,
        } as WorkAssignment);
    };

    if (!isOpen) return null;

    const areaSq = Number(formState.measuredAreaM2) || Math.round((Number(formState.areaHa) || 0) * 10000);
    const areaHaNum = Number(formState.areaHa) || areaSq / 10000;
    const workerLabel = getWorkerActionLabel(formState.status, currentCategory, isKa);

    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[5000] flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200" onClick={e => e.stopPropagation()}>
                <div className="px-6 py-4 border-b bg-slate-50 flex justify-between items-center gap-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: visualStyle.color }} />
                            <h3 className="text-lg font-bold text-slate-900 truncate">
                                {task?.linkedFeatureId
                                    ? (isKa ? 'რუკაზე მონიშნული დავალება' : 'Map Task Zone')
                                    : task
                                      ? (isKa ? 'დავალების რედაქტირება' : 'Edit Task')
                                      : (isKa ? 'ახალი დავალება' : 'New Task')}
                            </h3>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                            {areaSq > 0
                                ? `${formState.sectorName ? `${formState.sectorName} · ` : ''}${areaHaNum >= 0.01 ? `${areaHaNum.toFixed(2)} ჰა` : `${areaSq.toFixed(0)} მ²`}`
                                : (isKa ? 'დაგეგმვა, დავალება ან მიმდინარე სამუშაო' : 'Planning, Task or Active Work')}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 hover:bg-slate-200 rounded-xl transition-all cursor-pointer">
                        <XCircleIcon className="h-6 w-6 text-slate-400"/>
                    </button>
                </div>
                
                <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
                    {/* Task Name */}
                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            {isKa ? 'დავალების სახელი' : 'Task Title'}
                        </label>
                        <input 
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none transition-all" 
                            value={formState.workName || ''} 
                            onChange={e => setFormState({...formState, workName: e.target.value})} 
                            placeholder={isKa ? 'მაგ: გასხვლა, მორწყვა, გამარგვლა...' : 'e.g. Pruning, Irrigation, Weeding...'}
                            required 
                            autoFocus 
                        />
                    </div>

                    {/* Zone Category: Planning | Task | Active Work */}
                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1.5">
                            {isKa ? 'ფართობის ტიპი (განსაზღვრავს ფერსა და სინქრონიზაციას)' : 'Zone Type (Color & Sync)'}
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { id: 'planning' as const, status: 'planned' as const, color: '#8b5cf6', label: isKa ? 'დაგეგმვა' : 'Planning', sub: isKa ? 'სამომავლო გეგმა' : 'Planned work' },
                                { id: 'task' as const, status: 'pending' as const, color: '#0891b2', label: isKa ? 'დავალება' : 'Task', sub: isKa ? 'მენეჯერის დავალება' : 'Assigned task' },
                                { id: 'active_work' as const, status: 'active' as const, color: '#f59e0b', label: isKa ? 'მიმდინარე სამუშაო' : 'Active Work', sub: isKa ? 'აქტიური სამუშაო' : 'Active field work' },
                            ].map(opt => {
                                const selected = currentCategory === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                            setFormState(prev => ({
                                                ...prev,
                                                taskCategory: opt.id,
                                                status: prev.status === 'completed' ? 'completed' : opt.status
                                            }));
                                        }}
                                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                            selected
                                                ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                        }`}
                                    >
                                        <div className="flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                                            <span className="text-xs font-bold truncate">{opt.label}</span>
                                        </div>
                                        <span className={`block text-[10px] mt-0.5 truncate ${selected ? 'text-slate-300' : 'text-slate-400'}`}>
                                            {opt.sub}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Status + Urgent Checkbox */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                {isKa ? 'სტატუსი' : 'Status'}
                            </label>
                            <select
                                value={formState.status || 'pending'}
                                onChange={e => {
                                    const nextStatus = e.target.value as any;
                                    setFormState(prev => ({
                                        ...prev,
                                        status: nextStatus,
                                        taskCategory: nextStatus === 'active' ? 'active_work' : prev.taskCategory
                                    }));
                                }}
                                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                            >
                                <option value="planned">{isKa ? 'დაგეგმილი (Planned)' : 'Planned'}</option>
                                <option value="pending">{isKa ? 'დანიშნული / მოლოდინში' : 'Assigned / Pending'}</option>
                                <option value="active">{isKa ? 'მიმდინარე' : 'Active'}</option>
                                <option value="completed">{isKa ? 'შესრულებული' : 'Completed'}</option>
                            </select>
                        </div>

                        <div className="flex flex-col justify-end">
                            <label className={`flex items-center gap-2.5 h-10 px-3.5 rounded-xl border cursor-pointer select-none transition-colors ${
                                isUrgent ? 'bg-red-50 border-red-300 text-red-700' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-red-300'
                            }`}>
                                <input
                                    type="checkbox"
                                    checked={isUrgent}
                                    onChange={e => setFormState(prev => ({
                                        ...prev,
                                        isUrgent: e.target.checked,
                                        priority: e.target.checked ? 'urgent' : 'medium'
                                    }))}
                                    className="w-4 h-4 accent-red-600 rounded cursor-pointer"
                                />
                                <span className="text-xs font-bold">
                                    {isKa ? 'სასწრაფო დავალება (წითელი)' : 'Urgent Task (Red)'}
                                </span>
                            </label>
                        </div>
                    </div>

                    {/* Date, Time, Assigned By, Worker Count */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                {isKa ? 'რომელ დღეს' : 'Date'}
                            </label>
                            <input type="date" className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none" value={formState.date || ''} onChange={e => setFormState({...formState, date: e.target.value})} required />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                {isKa ? 'დრო' : 'Time'}
                            </label>
                            <input type="time" className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none" value={taskTime} onChange={e => setTaskTime(e.target.value)} required />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                {isKa ? 'ვინ დანიშნა' : 'Assigned By'}
                            </label>
                            <input
                                type="text"
                                value={formState.assignedBy || ''}
                                onChange={e => setFormState({...formState, assignedBy: e.target.value})}
                                placeholder={defaultAssigner}
                                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                {workerLabel} ({isKa ? 'ადამიანი' : 'people'})
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={500}
                                value={formState.workerCount ?? 1}
                                onChange={e => setFormState({...formState, workerCount: Math.max(0, parseInt(e.target.value, 10) || 0)})}
                                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 tabular-nums outline-none"
                            />
                        </div>
                    </div>

                    {/* Sector / Feature Link + Sync toggle */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                {isKa ? 'სექტორი / ფართობი' : 'Sector / Area'}
                            </label>
                            <select 
                                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none"
                                value={formState.sectorName || ''}
                                onChange={e => setFormState({...formState, sectorName: e.target.value})}
                            >
                                <option value="">{isKa ? 'ავტომატურად / სექტორის გარეშე' : 'Auto / No specific sector'}</option>
                                {plantationFeatures
                                    .filter((f: any) => (f.type === 'sector' || (f.type === 'area' && !isTaskAreaFeature(f))) && !String(f.id).startsWith('boundary-'))
                                    .map((f: any) => (
                                        <option key={f.id} value={f.name}>{f.name}</option>
                                    ))
                                }
                            </select>
                        </div>

                        <div className="flex flex-col justify-end">
                            <label className={`flex items-center gap-2 h-10 px-3 rounded-xl border cursor-pointer select-none text-xs font-bold transition-colors ${
                                addToWorkAssignment
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300'
                            }`}>
                                <input
                                    type="checkbox"
                                    checked={Boolean(addToWorkAssignment)}
                                    onChange={e => setAddToWorkAssignment(e.target.checked)}
                                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                                />
                                <span className="truncate">{isKa ? 'Tasks & Works-ში გადატანა' : 'Send to Tasks & Works'}</span>
                            </label>
                        </div>
                    </div>

                    {/* Notes */}
                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            {isKa ? 'შენიშვნა / ინსტრუქცია' : 'Notes & Instructions'}
                        </label>
                        <textarea 
                            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none min-h-[76px]" 
                            value={formState.notes || ''} 
                            onChange={e => setFormState({...formState, notes: e.target.value})} 
                            placeholder={isKa ? 'დამატებითი მითითებები მენეჯერებისთვის...' : 'Additional instructions for managers...'}
                        />
                    </div>

                    <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <button type="button" onClick={onClose} className="px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition-all cursor-pointer">
                            {isKa ? 'გაუქმება' : 'Cancel'}
                        </button>
                        <button type="submit" className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer">
                            {isKa ? 'შენახვა' : 'Save Task'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

/**
 * CalendarGrid: A compact, stylish calendar for task visualization.
 */
const CalendarGrid: React.FC<{ 
    currentDate: Date, 
    setCurrentDate: (d: Date) => void, 
    tasks: WorkAssignment[],
    selectedDate: string,
    onDateSelect: (d: string) => void 
}> = ({ currentDate, setCurrentDate, tasks, selectedDate, onDateSelect }) => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();

    const days = [];
    for (let i = 0; i < startDayOfWeek; i++) {
        days.push(<div key={`empty-${i}`} className="p-2 border-r border-b bg-slate-50/30"></div>);
    }

    for (let i = 1; i <= daysInMonth; i++) {
        const dateStr = new Date(year, month, i).toISOString().split('T')[0];
        const dayTasks = tasks.filter(t => t.date.startsWith(dateStr));
        const isSelected = dateStr === selectedDate;
        const isToday = new Date().toISOString().split('T')[0] === dateStr;

        days.push(
            <div 
                key={dateStr} 
                onClick={() => onDateSelect(dateStr)}
                className={`min-h-[60px] p-2 border-r border-b cursor-pointer transition-all flex flex-col items-center justify-start relative group ${isSelected ? 'bg-indigo-50/50 ring-2 ring-inset ring-indigo-500 z-10' : 'bg-white hover:bg-slate-50'}`}
            >
                <span className={`text-[10px] font-black rounded-full w-6 h-6 flex items-center justify-center mb-1 transition-all ${isToday ? 'bg-indigo-600 text-white' : isSelected ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'}`}>
                    {i}
                </span>
                {dayTasks.length > 0 && (
                    <div className="flex gap-0.5 mt-auto">
                        {dayTasks.slice(0, 3).map((t, idx) => (
                            <div key={idx} className={`w-1 h-1 rounded-full ${t.status === 'completed' ? 'bg-green-400' : 'bg-indigo-400'}`} />
                        ))}
                        {dayTasks.length > 3 && <div className="w-1 h-1 rounded-full bg-slate-300" />}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="border border-slate-200 rounded-3xl overflow-hidden bg-white shadow-xl shadow-slate-200/40">
            <div className="flex justify-between items-center p-4 bg-slate-50 border-b border-slate-100">
                <button onClick={() => setCurrentDate(new Date(year, month - 1, 1))} className="p-2 hover:bg-white rounded-xl transition-all"><ChevronLeftIcon className="h-4 w-4 text-slate-600"/></button>
                <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-800">{currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })}</h3>
                <button onClick={() => setCurrentDate(new Date(year, month + 1, 1))} className="p-2 hover:bg-white rounded-xl transition-all"><ChevronRightIcon className="h-4 w-4 text-slate-600"/></button>
            </div>
            <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/50 text-[8px] text-slate-400 font-black uppercase tracking-widest text-center py-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d}>{d}</div>)}
            </div>
            <div className="grid grid-cols-7 text-sm">
                {days}
            </div>
        </div>
    );
};

const renderSafeText = (value: any): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (typeof value === 'object') {
        return value.name || value.workName || value.title || value.taskType || JSON.stringify(value);
    }
    return String(value);
};

/**
 * PlannerAndRemainderView: The main view component.
 */
const PlannerAndRemainderView: React.FC<PlannerAndRemainderViewProps> = (props) => {
    const { 
        workAssignments, onSetWorkAssignments, employees, checkpoints, notes, alerts, onSetAlerts, onUpdateFeature,
        onSelectFeature, mapProps, onSetAppMode, activeDrawingTool, onSetActiveDrawingTool, onFeatureDrawn, onDeleteFeature,
        currentUser, operationalLogs = [], onSetOperationalLogs
    } = props;
    const { t, language } = useLanguage();
    const isKa = language === 'ka';
    const { handleSendCommand, isAssistantLoading } = useAiAssistant('en');
    
    // Resizable Edge Handle state
    const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
        const saved = safeStorage.getItem('planner_sidebar_width');
        const parsed = saved ? parseInt(saved, 10) : 400;
        return Number.isFinite(parsed) && parsed >= 280 ? parsed : 400;
    });

    const [view, setView] = useState<'list' | 'calendar' | 'map'>('list');
    const [isDesktop, setIsDesktop] = useState<boolean>(() => typeof window !== 'undefined' && window.innerWidth >= 1024);

    useEffect(() => {
        const handleResize = () => {
            setIsDesktop(window.innerWidth >= 1024);
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);
    const [dateFilter, setDateFilter] = useState<'today' | 'past' | 'future' | 'all'>('all');
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
    const [mapFilterDate, setMapFilterDate] = useState<string | null>(null);
    const [calendarMonth, setCalendarMonth] = useState(new Date());
    const [editingTask, setEditingTask] = useState<WorkAssignment | null>(null);
    const [pendingDraftFeatureId, setPendingDraftFeatureId] = useState<string | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
    const [openPopupTarget, setOpenPopupTarget] = useState<{ featureId: string | null; key: number }>({ featureId: null, key: 0 });
    const [mapTheme, setMapTheme] = useState<'default' | 'status'>('default');

    const [isTrackingWalk, setIsTrackingWalk] = useState(false);
    const [trackedPath, setTrackedPath] = useState<[number, number][]>([]);
    const watchIdRef = useRef<number | null>(null);

    // Google Chat & Meet Sharing States
    const [isShareModalOpen, setIsShareModalOpen] = useState(false);
    const [sharePayload, setSharePayload] = useState<any>(null);
    const [shareTitle, setShareTitle] = useState('Share Tasks to Google Chat');
    const [shareIncludeMeet, setShareIncludeMeet] = useState(false);
    const [selectedTasksForBatch, setSelectedTasksForBatch] = useState<string[]>([]);
    const [isSelectionMode, setIsSelectionMode] = useState(false);

    // Collapsible / Eye-hideable top sub-panels + Full left-panel toggle + Map context menu & Pop-up
    const [isLeftPanelHidden, setIsLeftPanelHidden] = useState<boolean>(() => {
        try { return safeStorage.getItem('planner_left_panel_hidden') === 'true'; } catch { return false; }
    });
    const [hiddenSubPanels, setHiddenSubPanels] = useState<Record<'stats' | 'controls', boolean>>(() => {
        try {
            const raw = safeStorage.getItem('planner_hidden_subpanels');
            if (raw) return { stats: false, controls: false, ...JSON.parse(raw) };
        } catch {}
        return { stats: false, controls: false };
    });
    const [mapContextMenu, setMapContextMenu] = useState<MapContextMenuState | null>(null);
    const [quickPopupModal, setQuickPopupModal] = useState<{
        open: boolean;
        mode: 'work' | 'task' | 'note';
        coords?: { lat: number; lng: number };
    }>({ open: false, mode: 'task' });

    const toggleLeftPanelHidden = (nextVal?: boolean) => {
        setIsLeftPanelHidden(prev => {
            const next = typeof nextVal === 'boolean' ? nextVal : !prev;
            try { safeStorage.setItem('planner_left_panel_hidden', String(next)); } catch {}
            return next;
        });
    };

    useEffect(() => {
        const fireResize = () => window.dispatchEvent(new Event('resize'));
        const raf = requestAnimationFrame(fireResize);
        const t1 = setTimeout(fireResize, 80);
        const t2 = setTimeout(fireResize, 240);
        return () => {
            cancelAnimationFrame(raf);
            clearTimeout(t1);
            clearTimeout(t2);
        };
    }, [isLeftPanelHidden, sidebarWidth, view]);

    const setSubPanelHidden = (key: 'stats' | 'controls', hidden: boolean) => {
        setHiddenSubPanels(prev => {
            const next = { ...prev, [key]: hidden };
            try { safeStorage.setItem('planner_hidden_subpanels', JSON.stringify(next)); } catch {}
            return next;
        });
    };

    const hiddenDockItems: HiddenPanelDescriptor[] = useMemo(() => {
        const list: HiddenPanelDescriptor[] = [];
        if (hiddenSubPanels.stats) {
            list.push({ id: 'stats', label: isKa ? 'პროგრესი და სტატისტიკა' : 'Progress & Stats' });
        }
        if (hiddenSubPanels.controls) {
            list.push({ id: 'controls', label: isKa ? 'ხედი და თარიღის ფილტრი' : 'View & Date Filters' });
        }
        return list;
    }, [hiddenSubPanels, isKa]);

    const plannerMapContextItems: MapContextMenuItem[] = useMemo(() => {
        const coords = mapContextMenu?.coordinates;
        return [
            {
                id: 'planner_add_task_popup',
                label: isKa ? 'ახალი დავალების რეგისტრაცია (Pop-up)' : 'Register New Task (Pop-up)',
                description: isKa ? 'დაამატებს დავალებას ამ GPS წერტილზე' : 'Creates task pinned to this GPS point',
                icon: <Calendar className="w-4 h-4 text-blue-600" />,
                onClick: () => setQuickPopupModal({ open: true, mode: 'task', coords })
            },
            {
                id: 'planner_add_work_popup',
                label: isKa ? 'ახალი სამუშაო / რეესტრი აქ' : 'Register Work Assignment Here',
                icon: <Briefcase className="w-4 h-4 text-amber-600" />,
                onClick: () => setQuickPopupModal({ open: true, mode: 'work', coords })
            },
            {
                id: 'planner_add_note_popup',
                label: isKa ? 'საველე შენიშვნა ამ ადგილზე' : 'Add Field Note Here',
                icon: <FileText className="w-4 h-4 text-emerald-600" />,
                onClick: () => setQuickPopupModal({ open: true, mode: 'note', coords })
            },
            {
                id: 'planner_toggle_panel',
                label: isDesktop
                    ? (isLeftPanelHidden ? (isKa ? 'მარცხენა პანელის ჩვენება' : 'Show Left Panel') : (isKa ? 'მარცხენა პანელის დამალვა' : 'Hide Left Panel'))
                    : (isKa ? 'დავალებების პანელზე დაბრუნება' : 'Return to Tasks Panel'),
                icon: isLeftPanelHidden ? <PanelLeftOpen className="w-4 h-4 text-emerald-600" /> : <PanelLeftClose className="w-4 h-4 text-slate-600" />,
                onClick: () => {
                    if (isDesktop) toggleLeftPanelHidden();
                    else setView('list');
                }
            },
            ...(hiddenDockItems.length > 0
                ? [
                      {
                          id: 'planner_restore_subpanels',
                          label: isKa ? `დამალული პანელების ჩვენება (${hiddenDockItems.length})` : `Restore Hidden Panels (${hiddenDockItems.length})`,
                          icon: <Eye className="w-4 h-4 text-indigo-600" />,
                          onClick: () => {
                              const reset = { stats: false, controls: false };
                              setHiddenSubPanels(reset);
                              try { safeStorage.setItem('planner_hidden_subpanels', JSON.stringify(reset)); } catch {}
                              if (isDesktop && isLeftPanelHidden) toggleLeftPanelHidden(false);
                          }
                      }
                  ]
                : []),
            {
                id: 'planner_switch_view',
                label: view === 'calendar' ? (isKa ? 'სიის ხედზე გადასვლა' : 'Switch to List View') : (isKa ? 'კალენდრის ხედზე გადასვლა' : 'Switch to Calendar View'),
                icon: <CalendarDaysIcon className="w-4 h-4 text-indigo-600" />,
                onClick: () => {
                    setView(view === 'calendar' ? 'list' : 'calendar');
                    if (isDesktop && isLeftPanelHidden) toggleLeftPanelHidden(false);
                }
            },
            {
                id: 'planner_copy_gps',
                label: isKa ? 'GPS კოორდინატის კოპირება' : 'Copy GPS Coordinates',
                icon: <Copy className="w-4 h-4 text-slate-500" />,
                onClick: () => {
                    if (!coords) return;
                    navigator.clipboard?.writeText(`${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
                    toast.success(isKa ? 'კოორდინატი დაკოპირდა' : 'Coordinates copied');
                }
            }
        ];
    }, [mapContextMenu, isKa, isDesktop, isLeftPanelHidden, hiddenDockItems.length, view]);

    const handleShareSingleTask = (task: WorkAssignment, withMeet: boolean = false) => {
        const payload = formatTasksForGoogleChat([task], withMeet ? 'Google Meet Video Session Requested' : undefined);
        setSharePayload(payload);
        setShareTitle(`Share "${task.workName}" to Google Chat`);
        setShareIncludeMeet(withMeet);
        setIsShareModalOpen(true);
    };

    const handleShareBatchTasks = (withMeet: boolean = false) => {
        const tasksToShare = workAssignments.filter(w => selectedTasksForBatch.includes(w.id));
        if (tasksToShare.length === 0) {
            toast.error("Please select at least one task to share.");
            return;
        }
        const payload = formatTasksForGoogleChat(tasksToShare, withMeet ? 'Urgent Multi-Task Review via Google Meet' : undefined);
        setSharePayload(payload);
        setShareTitle(`Share ${tasksToShare.length} Tasks to Google Chat`);
        setShareIncludeMeet(withMeet);
        setIsShareModalOpen(true);
    };

    const handleShareFeatureNote = (feature: PlantationFeature, withMeet: boolean = false) => {
        const payload = formatPlantationFeatureForGoogleChat(feature, withMeet ? 'Field Review via Google Meet' : undefined);
        setSharePayload(payload);
        setShareTitle(`Share Note "${feature.name}" to Google Chat`);
        setShareIncludeMeet(withMeet);
        setIsShareModalOpen(true);
    };

    const toggleTaskSelection = (taskId: string) => {
        setSelectedTasksForBatch(prev => 
            prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
        );
    };

    const handleSimulateStep = () => {
        setTrackedPath(prev => {
            let last = prev[prev.length - 1];
            if (!isValidCoordinate(last)) {
                const c = mapProps.center;
                if (c && Array.isArray(c) && c.length === 2) {
                    const lat = typeof c[0] === 'string' ? parseFloat(c[0]) : c[0];
                    const lng = typeof c[1] === 'string' ? parseFloat(c[1]) : c[1];
                    if (Number.isFinite(lat) && Number.isFinite(lng)) {
                        last = [lat, lng];
                    } else {
                        last = [42.14, 42.0];
                    }
                } else {
                    last = [42.14, 42.0];
                }
            }
            const lastLat = typeof last[0] === 'string' ? parseFloat(last[0]) : last[0];
            const lastLng = typeof last[1] === 'string' ? parseFloat(last[1]) : last[1];
            const angle = Math.random() * Math.PI * 2;
            const nextLat = lastLat + Math.sin(angle) * 0.00015;
            const nextLng = lastLng + Math.cos(angle) * 0.00015;
            return [...prev, [nextLat, nextLng]];
        });
        toast.info("Walk point simulated! Added path segment.");
    };

    const handleSaveTrackedWalk = () => {
        if (trackedPath.length < 2) {
            toast.error("Tracked walk path must have at least 2 points!");
            return;
        }
        
        const timestamp = new Date();
        const walkName = `WALK ${timestamp.toLocaleDateString()} ${timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
        
        onFeatureDrawn('line', trackedPath, null, {
            name: walkName.toUpperCase(),
            notes: 'Walk path stored in simulation.',
            lineType: 'walk',
            source: 'planner'
        });
        
        setIsTrackingWalk(false);
        setTrackedPath([]);
        if (watchIdRef.current !== null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
        }
        toast.success(`Walk tracking completed! Saved to simulation.`);
    };

    const handleCancelTrackedWalk = () => {
        setIsTrackingWalk(false);
        setTrackedPath([]);
        if (watchIdRef.current !== null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
        }
        toast.info("Walk session canceled.");
    };

    useEffect(() => {
        return () => {
            if (watchIdRef.current !== null) {
                navigator.geolocation.clearWatch(watchIdRef.current);
            }
            if (mapProps) {
                try {
                    mapProps.onSetActiveDrawingTool?.({ tool: null });
                    mapProps.onSelectFeature?.(null);
                } catch (e) {
                    console.warn("Could not reset drawing/selection on unmount:", e);
                }
            }
        };
    }, []);

    const selectedFeatureId = mapProps.selectedFeatureIds?.[0];
    const selectedFeature = useMemo(() => {
        if (!selectedFeatureId) return null;
        return mapProps.plantationFeatures.find(f => f.id === selectedFeatureId);
    }, [selectedFeatureId, mapProps.plantationFeatures]);

    // Trench generation logic inside details
    const handleGenerateSeeds = (feature: LinePlantationFeature) => {
        const spacing = 0.5; // Default 0.5m spacing
        try {
            const coords = typeof feature.geometry === 'string' ? JSON.parse(feature.geometry) : feature.geometry;
            const seedlings = generateSeedlingCoordinates(coords, spacing);
            onUpdateFeature({
                ...feature,
                seedlings: seedlings.map((c, i) => ({ id: `s-${feature.id}-${i}`, lat: c[0], lng: c[1] })),
                status: 'active'
            } as any);
            toast.success(`Generated ${seedlings.length} seeds for ${feature.name}`);
        } catch (e) {
            toast.error("Failed to generate seeds");
        }
    };

    // Sync features for modal usage
    useEffect(() => {
        (window as any).plantationFeatures = mapProps.plantationFeatures;
    }, [mapProps.plantationFeatures]);

    const relevantTasks = useMemo(() => {
        const todayStr = new Date().toISOString().split('T')[0];
        
        // Combine assignments AND drawn features from map labeled for planner (excluding notes and checkpoints from panel)
        const drawnPlannerFeatures = mapProps.plantationFeatures
            .filter(f => f.type !== 'note' && f.type !== 'checkpoint' && ((f as any).source === 'planner' || (f as any).source === 'tasks' || (f as any).source === 'remainder'))
            .map(f => ({
                id: f.id,
                workName: f.name || `Drawn ${f.type}`,
                date: (f as any).date || todayStr,
                status: (f as any).status || 'planned',
                notes: f.notes || '',
                source: (f as any).source || 'planner',
                unifiedType: 'task' as const,
                sectorIds: [f.id]
            }));

        const unifiedList = [
            ...workAssignments.map(w => ({ ...w, unifiedType: 'task' as const })),
            ...drawnPlannerFeatures
        ];

        // Deduplicate by ID
        const uniqueList = Array.from(new Map(unifiedList.map(item => [item.id, item])).values());

        const todayLocal = new Date().toLocaleDateString();

        return (uniqueList as any[]).filter(w => {
            const taskDateLocal = new Date(w.date).toLocaleDateString();
            
            if (view === 'calendar') {
                return taskDateLocal === new Date(selectedDate).toLocaleDateString();
            }

            if (dateFilter === 'today') return taskDateLocal === todayLocal;
            if (dateFilter === 'past') {
                const tDate = new Date(w.date);
                tDate.setHours(0,0,0,0);
                const today = new Date();
                today.setHours(0,0,0,0);
                return tDate.getTime() < today.getTime();
            }
            if (dateFilter === 'future') {
                const tDate = new Date(w.date);
                tDate.setHours(0,0,0,0);
                const today = new Date();
                today.setHours(0,0,0,0);
                return tDate.getTime() > today.getTime();
            }
            return true; // all
        }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }, [workAssignments, notes, checkpoints, mapProps.plantationFeatures, view, selectedDate, dateFilter]);

    const stats = useMemo(() => {
        const total = workAssignments.length;
        const completed = workAssignments.filter(w => w.status === 'completed').length;
        return { total, completed, pending: total - completed, percent: total > 0 ? Math.round((completed / total) * 100) : 0 };
    }, [workAssignments]);

    const syncTaskToOperationalLog = (task: WorkAssignment, feature?: PlantationFeature) => {
        if (!onSetOperationalLogs) return;
        const shouldSync = Boolean(task.addToWorkAssignment);
        const logId = `oplog-${task.id}`;
        if (!shouldSync) {
            // If user unchecked transfer to Tasks & Works, remove any synced operational log cleanly
            onSetOperationalLogs(prev => prev.filter(l => l.id !== logId && l.workAssignmentId !== task.id));
            return;
        }

        const targetFeature = feature || mapProps.plantationFeatures.find(
            f => f.id === task.linkedFeatureId || task.sectorIds?.includes(f.id)
        );
        if (!targetFeature) return;

        let rawGeom: any = targetFeature.geometry;
        if (typeof rawGeom === 'string') {
            try { rawGeom = JSON.parse(rawGeom); } catch { rawGeom = []; }
        }
        const safeGeom: [number, number][] = Array.isArray(rawGeom)
            ? (Array.isArray(rawGeom[0])
                ? rawGeom.filter((p: any) => isValidCoordinate(p)).map((p: any) => [Number(p[0]), Number(p[1])] as [number, number])
                : isValidCoordinate(rawGeom) ? [[Number(rawGeom[0]), Number(rawGeom[1])]] : [])
            : [];
        if (safeGeom.length < 3) return;

        const areaSq = getSphericalPolygonArea(safeGeom);
        const areaHa = areaSq / 10000;
        const style = getTaskVisualStyle({
            status: task.status,
            priority: task.priority,
            taskCategory: task.taskCategory,
            isUrgent: task.isUrgent,
            customColor: task.color,
            isKa
        });

        const logEntry: OperationalLog = {
            id: logId,
            organizationId: task.organizationId || (targetFeature as any).organizationId,
            workAssignmentId: task.id,
            date: task.date,
            geometry: safeGeom,
            notes: task.notes || task.workName,
            areaHa,
            measuredAreaM2: Math.round(areaSq),
            sectorName: task.sectorName || (targetFeature as any).sectorName,
            taskName: task.workName,
            assignedBy: task.assignedBy || currentUser?.name,
            workerCount: task.workerCount,
            status: task.status,
            priority: task.priority,
            isUrgent: task.isUrgent,
            taskCategory: task.taskCategory,
            color: style.color
        };

        onSetOperationalLogs(prev => {
            const exists = prev.some(l => l.id === logId || l.workAssignmentId === task.id);
            if (exists) {
                return prev.map(l => (l.id === logId || l.workAssignmentId === task.id) ? { ...l, ...logEntry, id: l.id } : l);
            }
            return [logEntry, ...prev];
        });
    };

    const handleTaskAreaAction = (feature: PlantationFeature, updates: Partial<WorkAssignment & AreaPlantationFeature>) => {
        const existingTask = workAssignments.find(
            w => w.id === (feature as any).linkedTaskId || w.linkedFeatureId === feature.id || w.sectorIds?.includes(feature.id)
        );
        const updatedFeature = {
            ...feature,
            ...updates,
            source: (feature as any).source || 'planner',
            monitoringType: (feature as any).monitoringType || 'task',
        } as PlantationFeature;
        onUpdateFeature(updatedFeature);

        const nextStatus = (updates.status || existingTask?.status || (feature as any).status || 'pending') as any;
        const nextCategory = (updates.taskCategory || existingTask?.taskCategory || (feature as any).taskCategory || (nextStatus === 'active' ? 'active_work' : 'task')) as TaskAreaCategory;
        // Transfer to Tasks & Works ONLY when explicitly toggled on via button/checkbox
        const shouldSyncWork = updates.addToWorkAssignment !== undefined
            ? Boolean(updates.addToWorkAssignment)
            : Boolean(existingTask?.addToWorkAssignment);

        let savedTask: WorkAssignment;
        if (existingTask) {
            savedTask = {
                ...existingTask,
                ...updates,
                status: nextStatus,
                taskCategory: nextCategory,
                linkedFeatureId: existingTask.linkedFeatureId || feature.id,
                addToWorkAssignment: shouldSyncWork,
            };
            onSetWorkAssignments(workAssignments.map(w => w.id === existingTask.id ? savedTask : w));
        } else {
            savedTask = {
                id: (feature as any).linkedTaskId || `work-${Date.now()}`,
                workName: feature.name || (isKa ? 'მონიშნული დავალება' : 'Marked Task'),
                date: (feature as any).date || new Date().toISOString(),
                status: nextStatus,
                taskType: 'Other',
                taskCategory: nextCategory,
                priority: (updates.priority || feature.priority || 'medium') as any,
                isUrgent: Boolean(updates.isUrgent ?? (feature as any).isUrgent),
                color: updates.color || feature.color,
                assignedBy: updates.assignedBy || (feature as any).assignedBy || currentUser?.name || (isKa ? 'მენეჯერი' : 'Manager'),
                workerCount: Number.isFinite(updates.workerCount) ? Number(updates.workerCount) : (Number((feature as any).workerCount) || 1),
                sectorName: updates.sectorName || (feature as any).sectorName,
                areaHa: updates.areaHa || (feature as any).areaHa,
                measuredAreaM2: updates.areaSqMeters || (feature as any).areaSqMeters,
                assignedEmployeeIds: [],
                notes: feature.notes || '',
                source: 'planner',
                linkedFeatureId: feature.id,
                sectorIds: [feature.id],
                addToWorkAssignment: shouldSyncWork,
            };
            onSetWorkAssignments([savedTask, ...workAssignments]);
            onUpdateFeature({ ...updatedFeature, linkedTaskId: savedTask.id } as any);
        }

        syncTaskToOperationalLog(savedTask, updatedFeature);
    };

    const handleSaveTask = (task: WorkAssignment) => {
        const exists = workAssignments.some(w => w.id === task.id);
        if (exists) {
            onSetWorkAssignments(workAssignments.map(w => w.id === task.id ? task : w));
        } else {
            onSetWorkAssignments([task, ...workAssignments]);
        }

        // Sync full task metadata back to the linked map polygon
        const targetFeatureId = task.linkedFeatureId || task.sectorIds?.[0];
        if (targetFeatureId) {
            const feature = mapProps.plantationFeatures.find(f => f.id === targetFeatureId);
            if (feature && isTaskAreaFeature(feature, [task])) {
                const updatedFeature = {
                    ...feature,
                    name: task.workName || feature.name,
                    notes: task.notes || '',
                    date: task.date,
                    status: task.status,
                    priority: task.priority,
                    isUrgent: task.isUrgent,
                    taskCategory: task.taskCategory,
                    color: task.color,
                    assignedBy: task.assignedBy,
                    workerCount: task.workerCount,
                    sectorName: task.sectorName,
                    areaHa: task.areaHa,
                    areaSqMeters: task.measuredAreaM2,
                    linkedTaskId: task.id,
                    source: 'planner',
                    monitoringType: 'task',
                } as PlantationFeature;
                onUpdateFeature(updatedFeature);
                syncTaskToOperationalLog(task, updatedFeature);
            }
        }

        if (task.addToWorkAssignment) {
            toast.success(isKa ? 'დავალება შენახულია და გადავიდა Tasks & Works-ში!' : 'Task saved and sent to Tasks & Works!');
        } else {
            toast.success(isKa ? 'დავალება შენახულია Planner-ში!' : 'Task saved in Planner!');
        }

        setPendingDraftFeatureId(null);
        setIsModalOpen(false);
        setEditingTask(null);
    };

    const handleZoomToFeature = (featureId: string) => {
        const feature = mapProps.plantationFeatures.find(f => f.id === featureId);
        if (feature) {
            const geometry = typeof feature.geometry === 'string' ? JSON.parse(feature.geometry) : feature.geometry;
            if (Array.isArray(geometry)) {
                if (Array.isArray(geometry[0])) {
                    const validPoints = geometry.filter(p => isValidCoordinate(p)).map(p => [
                        typeof p[0] === 'string' ? parseFloat(p[0]) : p[0],
                        typeof p[1] === 'string' ? parseFloat(p[1]) : p[1]
                    ] as [number, number]);
                    if (validPoints.length > 0) {
                        mapProps.onSetFlyToBounds?.(validPoints);
                    }
                } else if (isValidCoordinate(geometry)) {
                    const lat = typeof geometry[0] === 'string' ? parseFloat(geometry[0]) : geometry[0];
                    const lng = typeof geometry[1] === 'string' ? parseFloat(geometry[1]) : geometry[1];
                    mapProps.onSetMapCenter?.([lat, lng]);
                    mapProps.onSetMapZoom?.(17);
                }
            }
        }
    };

    const handleFeatureDrawnWithModal = (type: any, geometry: any, clickPos?: any) => {
        const now = Date.now();
        const featureId = `task-area-${now}`;
        const taskId = `work-${now}`;
        const isPolygon = type === 'area' && Array.isArray(geometry) && geometry.length >= 3;
        const safePts: [number, number][] = isPolygon
            ? geometry.filter((p: any) => isValidCoordinate(p)).map((p: any) => [Number(p[0]), Number(p[1])] as [number, number])
            : [];
        const areaSq = safePts.length >= 3 ? getSphericalPolygonArea(safePts) : 0;
        const areaHa = areaSq / 10000;
        const detectedSector = safePts.length >= 3 ? detectContainingSector(safePts, mapProps.plantationFeatures) : null;
        const assignerName = currentUser?.name || currentUser?.email || (isKa ? 'მენეჯერი' : 'Manager');

        onFeatureDrawn(type, geometry, clickPos, {
            id: featureId,
            name: detectedSector
                ? (isKa ? `დავალება — ${detectedSector.name}` : `Task — ${detectedSector.name}`)
                : (isKa ? 'ახალი დავალების ფართობი' : 'New Task Area'),
            source: 'planner',
            monitoringType: 'task',
            taskCategory: 'task',
            status: 'pending',
            priority: 'medium',
            isUrgent: false,
            color: '#0891b2',
            assignedBy: assignerName,
            workerCount: 1,
            sectorName: detectedSector?.name || '',
            sectorId: detectedSector?.id,
            areaHa,
            areaSqMeters: Math.round(areaSq),
            linkedTaskId: taskId,
            date: new Date().toISOString(),
        });

        setPendingDraftFeatureId(featureId);
        setEditingTask({
            id: taskId,
            workName: detectedSector
                ? (isKa ? `დავალება — ${detectedSector.name}` : `Task — ${detectedSector.name}`)
                : '',
            date: new Date().toISOString(),
            status: 'pending',
            taskCategory: 'task',
            priority: 'medium',
            isUrgent: false,
            color: '#0891b2',
            assignedBy: assignerName,
            workerCount: 1,
            sectorName: detectedSector?.name || '',
            areaHa,
            measuredAreaM2: Math.round(areaSq),
            assignedEmployeeIds: [],
            notes: '',
            source: 'planner',
            complexity: 'solo',
            plannedTime: 1,
            employeeHours: [],
            linkedFeatureId: featureId,
            sectorIds: [featureId],
            taskType: 'Other'
        });
        setIsModalOpen(true);
    };

    // Filter features for the map based on date and completion
    const filteredFeaturesForMap = useMemo(() => {
        return mapProps.plantationFeatures.map(f => {
            if (mapTheme === 'status') {
                const task = workAssignments.find(w => w.sectorIds?.includes(f.id));
                if (task) {
                    return {
                        ...f,
                        color: task.status === 'completed' ? '#10b981' : task.status === 'active' ? '#f59e0b' : '#6366f1'
                    };
                }
            }
            return f;
        }).filter(f => {
            if (!f) return false;
            let geom: any = null;
            try {
                geom = typeof f.geometry === 'string' ? JSON.parse(f.geometry) : f.geometry;
            } catch (e) {
                return false;
            }
            if (!geom) return false;
            if (f.type === 'seedling' || f.type === 'note' || f.type === 'checkpoint') {
                if (!isValidCoordinate(geom)) return false;
            } else {
                if (!Array.isArray(geom) || geom.length === 0) return false;
                if (!geom.every(p => isValidCoordinate(p))) return false;
            }

            const isFromPlanner = (f as any).source === 'planner' || (f as any).source === 'tasks';
            if (!isFromPlanner) return true;

            // If it's from planner, find its associated task
            const task = workAssignments.find(w => w.sectorIds?.includes(f.id));
            if (task) {
                // If it's a planner task, we check the date if filter is active
                if (mapFilterDate) {
                    const taskDate = task.date.split('T')[0];
                    if (taskDate !== mapFilterDate) return false;
                }
            }
            return true;
        });
    }, [mapProps.plantationFeatures, workAssignments, mapFilterDate, mapTheme]);

    return (
        <main className="flex-1 bg-slate-50 overflow-hidden flex flex-col lg:flex-row h-full w-full relative">
            {/* Sidebar: Tasks & Controls - side-by-side on PC (hideable), toggle on mobile/tablet */}
            {((isDesktop && !isLeftPanelHidden) || (!isDesktop && view !== 'map')) && (
                <div
                    className={`h-full bg-white flex flex-col shadow-sm z-10 flex-shrink-0 overflow-hidden ${isDesktop ? 'border-r border-slate-200' : 'w-full flex-1'}`}
                    style={{ width: isDesktop ? `${sidebarWidth}px` : undefined }}
                >
                {/* Slim Unfrozen Header Bar */}
                <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate leading-tight">
                            {isKa ? 'დამგეგმავი' : 'Planner'}
                        </h2>
                        <p className="text-[10px] font-medium text-slate-400 truncate">
                            Precision Agriculture Sync
                        </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                setEditingTask(null);
                                setIsModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            title={isKa ? 'ახალი დავალება' : 'New Task'}
                        >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isKa ? 'ახალი' : 'New'}</span>
                        </button>
                        {/* Mobile/Tablet Map Switcher */}
                        <button
                            type="button"
                            onClick={() => setView('map')}
                            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            title={isKa ? 'რუკაზე გადასვლა' : 'Switch to Map'}
                        >
                            <MapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{isKa ? 'რუკა' : 'Map'}</span>
                        </button>
                        {/* Desktop Hide Left Panel Toggle */}
                        <button
                            type="button"
                            onClick={() => toggleLeftPanelHidden(true)}
                            className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                            title={isKa ? 'პანელის დამალვა (სრული რუკა)' : 'Hide panel (full map)'}
                        >
                            <PanelLeftClose className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Single Thin Eye-Dock Bar Showing Hidden Sub-Panels Count */}
                <HiddenPanelsDock
                    hiddenPanels={hiddenDockItems}
                    onRestorePanel={(id) => setSubPanelHidden(id as 'stats' | 'controls', false)}
                    onRestoreAll={() => {
                        const reset = { stats: false, controls: false };
                        setHiddenSubPanels(reset);
                        try { safeStorage.setItem('planner_hidden_subpanels', JSON.stringify(reset)); } catch {}
                    }}
                    isKa={isKa}
                />

                {/* SINGLE SCROLLABLE BODY (Unfrozen top panels + Task List) */}
                <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3.5">
                    {/* Sub-Panel 1: Progress & Stats (individually hideable via Eye icon) */}
                    {!hiddenSubPanels.stats && (
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-600">
                                    {isKa ? 'პროგრესი და სტატისტიკა' : 'Progress & Summary'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setSubPanelHidden('stats', true)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                                    title={isKa ? 'ამ პანელის დამალვა' : 'Hide this panel'}
                                >
                                    <EyeOff className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                                    <p className="text-[10px] font-semibold text-slate-500 mb-1">
                                        {isKa ? 'პროგრესი' : 'Progress'}
                                    </p>
                                    <div className="flex items-center gap-2.5">
                                        <span className="text-xl font-bold text-slate-900 tabular-nums">{stats.percent}%</span>
                                        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                            <div className="h-full bg-emerald-600 transition-all duration-700" style={{ width: `${stats.percent}%` }} />
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                                    <p className="text-[10px] font-semibold text-slate-500 mb-1">
                                        {isKa ? 'მიმდინარე' : 'Pending'}
                                    </p>
                                    <span className="text-xl font-bold text-slate-900 tabular-nums">{stats.pending}</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Sub-Panel 2: View Switcher & Date Filters (no redundant Map tab on desktop, non-clipped filter pills) */}
                    {!hiddenSubPanels.controls && (
                        <div className="p-3 rounded-2xl bg-white border border-slate-200/90 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-600">
                                    {isKa ? 'ხედი და თარიღის ფილტრი' : 'View & Date Filters'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setSubPanelHidden('controls', true)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                    title={isKa ? 'ამ პანელის დამალვა' : 'Hide this panel'}
                                >
                                    <EyeOff className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setView('list')}
                                    className={`py-2 px-3 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                        view === 'list' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                >
                                    <RectangleStackIcon className="h-3.5 w-3.5 shrink-0" />
                                    <span>{isKa ? 'სია' : 'List'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setView('calendar')}
                                    className={`py-2 px-3 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                        view === 'calendar' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                >
                                    <CalendarDaysIcon className="h-3.5 w-3.5 shrink-0" />
                                    <span>{isKa ? 'კალენდარი' : 'Calendar'}</span>
                                </button>
                            </div>

                            {view === 'list' && (
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {[
                                        { id: 'past', label: isKa ? 'წარსული' : 'Past' },
                                        { id: 'today', label: isKa ? 'დღეს' : 'Today' },
                                        { id: 'future', label: isKa ? 'მომავალი' : 'Future' },
                                        { id: 'all', label: isKa ? 'ყველა' : 'All' }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setDateFilter(f.id as any)}
                                            className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                                dateFilter === f.id
                                                    ? 'bg-emerald-700 text-white'
                                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {selectedFeature ? (() => {
                        const isSelectedTaskArea = isTaskAreaFeature(selectedFeature, workAssignments);
                        const linkedTask = isSelectedTaskArea
                            ? workAssignments.find(w => w.id === (selectedFeature as any).linkedTaskId || w.linkedFeatureId === selectedFeature.id || w.sectorIds?.includes(selectedFeature.id))
                            : undefined;
                        let geomPts: [number, number][] = [];
                        try {
                            const raw = typeof selectedFeature.geometry === 'string' ? JSON.parse(selectedFeature.geometry) : selectedFeature.geometry;
                            if (Array.isArray(raw) && Array.isArray(raw[0])) {
                                geomPts = raw.filter((p: any) => isValidCoordinate(p)).map((p: any) => [Number(p[0]), Number(p[1])] as [number, number]);
                            }
                        } catch {}
                        const computedAreaSq = geomPts.length >= 3 ? getSphericalPolygonArea(geomPts) : ((selectedFeature as any).areaSqMeters || 0);
                        const computedAreaHa = computedAreaSq / 10000;
                        const detectedSec = isSelectedTaskArea
                            ? (linkedTask?.sectorName || (selectedFeature as any).sectorName || (geomPts.length >= 3 ? detectContainingSector(geomPts, mapProps.plantationFeatures)?.name : '') || '')
                            : '';

                        if (isSelectedTaskArea) {
                            const st = linkedTask?.status || (selectedFeature as any).status || 'pending';
                            const pr = linkedTask?.priority || selectedFeature.priority || 'medium';
                            const urg = Boolean(linkedTask?.isUrgent ?? (selectedFeature as any).isUrgent ?? pr === 'urgent');
                            const cat = (linkedTask?.taskCategory || (selectedFeature as any).taskCategory || (st === 'active' ? 'active_work' : st === 'planned' ? 'planning' : 'task')) as TaskAreaCategory;
                            const style = getTaskVisualStyle({ status: st, priority: pr, taskCategory: cat, isUrgent: urg, isKa });
                            const assigner = linkedTask?.assignedBy || (selectedFeature as any).assignedBy || currentUser?.name || (isKa ? 'მენეჯერი' : 'Manager');
                            const workers = Number.isFinite(linkedTask?.workerCount) ? Number(linkedTask?.workerCount) : (Number((selectedFeature as any).workerCount) || 0);
                            const dt = linkedTask?.date || (selectedFeature as any).date || new Date().toISOString();

                            return (
                                <div className="space-y-4 animate-in slide-in-from-left duration-200">
                                    <button 
                                        type="button"
                                        onClick={() => onSelectFeature(null)}
                                        className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                                    >
                                        <ChevronLeftIcon className="h-4 w-4" /> {isKa ? 'დავალებების სიაში დაბრუნება' : 'Back to Task List'}
                                    </button>

                                    <div className="p-4 rounded-2xl border-2 bg-white shadow-sm space-y-3" style={{ borderColor: style.color }}>
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}>
                                                        {style.label}
                                                    </span>
                                                    {urg && !style.isCompleted && (
                                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-600 text-white">
                                                            {isKa ? 'სასწრაფო' : 'URGENT'}
                                                        </span>
                                                    )}
                                                </div>
                                                <h3 className="text-base font-bold text-slate-900 leading-snug break-words">
                                                    {linkedTask?.workName || selectedFeature.name}
                                                </h3>
                                            </div>
                                            <span className="w-4 h-4 rounded-full shrink-0 mt-1" style={{ backgroundColor: style.color }} />
                                        </div>

                                        <div className="grid grid-cols-2 gap-2 text-xs">
                                            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                                <p className="text-[10px] font-bold text-slate-400">{isKa ? 'ფართი / სექტორი' : 'Area / Sector'}</p>
                                                <p className="font-bold text-slate-900 truncate mt-0.5">
                                                    {detectedSec ? `${detectedSec} · ` : ''}
                                                    {computedAreaHa >= 0.01 ? `${computedAreaHa.toFixed(2)} ჰა` : `${computedAreaSq.toFixed(0)} მ²`}
                                                </p>
                                            </div>
                                            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                                <p className="text-[10px] font-bold text-slate-400">{isKa ? 'რომელ დღეს' : 'Date'}</p>
                                                <p className="font-bold text-slate-900 tabular-nums mt-0.5">{new Date(dt).toLocaleDateString()}</p>
                                            </div>
                                            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                                <p className="text-[10px] font-bold text-slate-400">{isKa ? 'ვინ დანიშნა' : 'Assigned By'}</p>
                                                <p className="font-bold text-slate-900 truncate mt-0.5">{assigner}</p>
                                            </div>
                                            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                                <p className="text-[10px] font-bold text-slate-400">{getWorkerActionLabel(st, cat, isKa)}</p>
                                                <div className="flex items-center gap-1.5 mt-1">
                                                    <button type="button" onClick={() => handleTaskAreaAction(selectedFeature, { workerCount: Math.max(0, workers - 1) })} className="w-6 h-6 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">-</button>
                                                    <span className="font-bold text-slate-900 tabular-nums">{workers} {isKa ? 'ადამ.' : 'ppl'}</span>
                                                    <button type="button" onClick={() => handleTaskAreaAction(selectedFeature, { workerCount: workers + 1 })} className="w-6 h-6 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">+</button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Checkboxes: Completed & Urgent */}
                                        <div className="grid grid-cols-2 gap-2">
                                            <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${style.isCompleted ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                                <input
                                                    type="checkbox"
                                                    checked={style.isCompleted}
                                                    onChange={(e) => handleTaskAreaAction(selectedFeature, {
                                                        status: e.target.checked ? 'completed' : 'active'
                                                    })}
                                                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                                                />
                                                <span>{isKa ? 'შესრულებული' : 'Completed'}</span>
                                            </label>
                                            <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${urg ? 'bg-red-50 border-red-300 text-red-700' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                                <input
                                                    type="checkbox"
                                                    checked={urg}
                                                    onChange={(e) => handleTaskAreaAction(selectedFeature, {
                                                        isUrgent: e.target.checked,
                                                        priority: e.target.checked ? 'urgent' : 'medium'
                                                    })}
                                                    className="w-4 h-4 accent-red-600 rounded cursor-pointer"
                                                />
                                                <span>{isKa ? 'სასწრაფო' : 'Urgent'}</span>
                                            </label>
                                        </div>

                                        {/* Stage Switcher */}
                                        <div className="grid grid-cols-3 gap-1.5">
                                            {[
                                                { id: 'planning' as const, status: 'planned' as const, label: isKa ? 'დაგეგმვა' : 'Planning' },
                                                { id: 'task' as const, status: 'pending' as const, label: isKa ? 'დავალება' : 'Task' },
                                                { id: 'active_work' as const, status: 'active' as const, label: isKa ? 'მიმდინარე' : 'Active' },
                                            ].map(stage => (
                                                <button
                                                    key={stage.id}
                                                    type="button"
                                                    onClick={() => handleTaskAreaAction(selectedFeature, {
                                                        taskCategory: stage.id,
                                                        status: stage.status
                                                    })}
                                                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                                                        !style.isCompleted && cat === stage.id
                                                            ? 'bg-slate-900 text-white border-slate-900'
                                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                                    }`}
                                                >
                                                    {stage.label}
                                                </button>
                                            ))}
                                        </div>

                                        {/* Explicit Transfer Toggle to Tasks & Works */}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const nextSynced = !Boolean(linkedTask?.addToWorkAssignment);
                                                handleTaskAreaAction(selectedFeature, { addToWorkAssignment: nextSynced });
                                                toast.success(
                                                    nextSynced
                                                        ? (isKa ? 'გადავიდა Tasks & Works-ში!' : 'Sent to Tasks & Works!')
                                                        : (isKa ? 'მოიხსნა Tasks & Works-დან' : 'Removed from Tasks & Works')
                                                );
                                            }}
                                            className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                                                linkedTask?.addToWorkAssignment
                                                    ? 'bg-indigo-50 border-indigo-300 text-indigo-800 hover:bg-indigo-100'
                                                    : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-700'
                                            }`}
                                        >
                                            {linkedTask?.addToWorkAssignment
                                                ? (isKa ? '✓ გადატანილია Tasks & Works-ში (მოხსნა)' : '✓ In Tasks & Works (Remove)')
                                                : (isKa ? '→ გადატანა Tasks & Works-ში' : '→ Send to Tasks & Works')}
                                        </button>

                                        {(linkedTask?.notes || selectedFeature.notes) && (
                                            <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl">
                                                <p className="text-[10px] font-bold text-slate-400 mb-1">{isKa ? 'შენიშვნა' : 'Notes'}</p>
                                                <p className="text-xs text-slate-700 leading-relaxed">{linkedTask?.notes || selectedFeature.notes}</p>
                                            </div>
                                        )}

                                        <div className="flex gap-2 pt-1">
                                            {linkedTask?.addToWorkAssignment && (
                                                <button
                                                    type="button"
                                                    onClick={() => onSetAppMode('system')}
                                                    className="flex-1 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                                                >
                                                    {isKa ? 'Tasks & Works-ში ნახვა' : 'Open Tasks & Works'}
                                                </button>
                                            )}
                                            {linkedTask && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setEditingTask(linkedTask); setIsModalOpen(true); }}
                                                    className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
                                                >
                                                    {isKa ? 'რედაქტ.' : 'Edit'}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onDeleteFeature?.([selectedFeature.id]);
                                                    onSelectFeature(null);
                                                    toast.success(isKa ? 'დავალების ფართობი წაიშალა' : 'Task area removed');
                                                }}
                                                className="px-3.5 py-2.5 bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 rounded-xl text-xs font-bold cursor-pointer"
                                            >
                                                {isKa ? 'წაშლა' : 'Delete'}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        }

                        // Sector / Plantation Asset Inspector (strictly separated from Tasks)
                        return (
                            <div className="space-y-4 animate-in slide-in-from-left duration-200">
                                <button 
                                    type="button"
                                    onClick={() => onSelectFeature(null)}
                                    className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                    <ChevronLeftIcon className="h-4 w-4" /> {isKa ? 'დავალებების სიაში დაბრუნება' : 'Back to Task List'}
                                </button>

                                <div className="p-4 bg-emerald-950 rounded-2xl text-white shadow-lg relative overflow-hidden">
                                    <div className="relative z-10">
                                        <span className="px-2.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded-md text-[10px] font-bold mb-2 inline-block border border-emerald-400/30">
                                            {selectedFeature.type === 'sector' || selectedFeature.type === 'area'
                                                ? (isKa ? 'პლანტაციის სექტორი' : 'Plantation Sector')
                                                : selectedFeature.type}
                                        </span>
                                        <h3 className="text-lg font-bold tracking-tight leading-snug">{selectedFeature.name || (isKa ? 'უსახელო სექტორი' : 'Unnamed Sector')}</h3>
                                        {(selectedFeature as any).cropType && (
                                            <p className="text-xs text-emerald-200 mt-1">{(selectedFeature as any).cropType}</p>
                                        )}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    {(selectedFeature.type === 'area' || selectedFeature.type === 'sector' || selectedFeature.type === 'boundary') && (
                                        <div className="p-3 bg-white border border-slate-200 rounded-xl">
                                            <p className="text-[10px] font-bold text-slate-400">{isKa ? 'ფართობი' : 'Area'}</p>
                                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                                                {computedAreaHa >= 0.01 ? `${computedAreaHa.toFixed(2)} ჰა` : `${computedAreaSq.toFixed(0)} მ²`}
                                            </span>
                                        </div>
                                    )}
                                    <div className="p-3 bg-white border border-slate-200 rounded-xl">
                                        <p className="text-[10px] font-bold text-slate-400">{isKa ? 'კატეგორია' : 'Asset Type'}</p>
                                        <span className="text-sm font-bold text-emerald-700">
                                            {isKa ? 'სექტორი (არა დავალება)' : 'Sector (Not a Task)'}
                                        </span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        onSetActiveDrawingTool({ ...activeDrawingTool, tool: 'area', color: '#0891b2' });
                                        toast.info(isKa ? 'მოხაზეთ დავალების ფართობი ამ სექტორზე' : 'Draw a task area on this sector');
                                    }}
                                    className="w-full py-2.5 px-4 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
                                >
                                    {isKa ? '+ ამ სექტორზე დავალების მოხაზვა' : '+ Draw Task Zone on This Sector'}
                                </button>

                                {selectedFeature.notes && (
                                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                                        <label className="text-[10px] font-bold text-slate-400 mb-1 block">{isKa ? 'შენიშვნა' : 'Notes'}</label>
                                        <p className="text-xs text-slate-700 leading-relaxed">{selectedFeature.notes}</p>
                                    </div>
                                )}
                            </div>
                        );
                    })() : (
                        <>
                            {view === 'calendar' && (
                                <div className="mb-6">
                                    <CalendarGrid 
                                        currentDate={calendarMonth} 
                                        setCurrentDate={setCalendarMonth} 
                                        tasks={workAssignments} 
                                        selectedDate={selectedDate}
                                        onDateSelect={setSelectedDate}
                                    />
                                </div>
                            )}

                            <div className="space-y-3">
                                <div className="flex justify-between items-center px-2">
                                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        {view === 'list' ? 'Active Tasks' : `Tasks for ${new Date(selectedDate).toLocaleDateString()}`}
                                    </h3>
                                    <button
                                        onClick={() => {
                                            setIsSelectionMode(!isSelectionMode);
                                            if (isSelectionMode) setSelectedTasksForBatch([]);
                                        }}
                                        className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 ${
                                            isSelectionMode 
                                            ? 'bg-emerald-100 text-emerald-800' 
                                            : 'bg-slate-100 text-slate-500 hover:text-slate-800'
                                        }`}
                                    >
                                        <CheckSquare size={12} />
                                        <span>{isSelectionMode ? 'Cancel Selection' : 'Multi-Select for Chat'}</span>
                                    </button>
                                </div>

                                {/* Floating Batch Actions Bar */}
                                {isSelectionMode && selectedTasksForBatch.length > 0 && (
                                    <div className="p-3 bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-2xl shadow-xl flex items-center justify-between gap-2 animate-in slide-in-from-top duration-200">
                                        <div className="text-[10px] font-black uppercase tracking-wider pl-2">
                                            {selectedTasksForBatch.length} Selected
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                onClick={() => handleShareBatchTasks(false)}
                                                className="px-3 py-1.5 bg-white text-emerald-800 hover:bg-emerald-50 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1 shadow-sm"
                                            >
                                                <MessageSquare size={12} className="text-emerald-600" />
                                                <span>Share to Google Chat</span>
                                            </button>
                                            <button
                                                onClick={() => handleShareBatchTasks(true)}
                                                className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1 shadow-sm"
                                                title="Share and Attach Instant Google Meet"
                                            >
                                                <Video size={12} />
                                                <span>Chat + Meet</span>
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {relevantTasks
                                    .filter(t => t.status !== 'completed' && t.status !== 'note' && t.status !== 'checkpoint')
                                    .map(task => {
                                    const linkedId = task.linkedFeatureId || task.sectorIds?.[0];
                                    const isActive = task.status === 'active' || task.taskCategory === 'active_work';
                                    const isSelected = selectedTasksForBatch.includes(task.id);
                                    const cardStyle = getTaskVisualStyle({
                                        status: task.status,
                                        priority: task.priority,
                                        taskCategory: task.taskCategory,
                                        isUrgent: task.isUrgent,
                                        isKa
                                    });
                                    const workersCount = Number.isFinite(task.workerCount) ? task.workerCount : (task.assignedEmployeeIds?.length || 0);
                                    return (
                                        <div 
                                            key={task.id} 
                                            onMouseEnter={() => linkedId && setHighlightedIds([linkedId])}
                                            onMouseLeave={() => setHighlightedIds([])}
                                            style={{ borderLeftWidth: '4px', borderLeftColor: cardStyle.color }}
                                            className={`group p-4 bg-white border border-slate-200/80 rounded-2xl shadow-xs hover:shadow-md transition-all relative overflow-hidden ${isSelected ? 'ring-2 ring-emerald-500 bg-emerald-50/20' : ''}`}
                                        >
                                            <div className="flex justify-between items-start gap-2 relative z-10">
                                                <div className="flex gap-3 items-start min-w-0 flex-1">
                                                    {isSelectionMode ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleTaskSelection(task.id)}
                                                            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all mt-0.5 shrink-0 cursor-pointer ${
                                                                isSelected 
                                                                ? 'bg-emerald-600 border-emerald-600 text-white' 
                                                                : 'border-slate-300 hover:border-emerald-500 bg-white'
                                                            }`}
                                                        >
                                                            {isSelected && <CheckIcon className="h-3 w-3 stroke-[3]" />}
                                                        </button>
                                                    ) : (
                                                        <button 
                                                            type="button"
                                                            onClick={() => {
                                                                const linkedFeat = linkedId ? mapProps.plantationFeatures.find(f => f.id === linkedId) : undefined;
                                                                if (linkedFeat && isTaskAreaFeature(linkedFeat, workAssignments)) {
                                                                    handleTaskAreaAction(linkedFeat, { status: 'completed' });
                                                                } else {
                                                                    const updated = { ...task, status: 'completed' as const };
                                                                    onSetWorkAssignments(workAssignments.map(w => w.id === task.id ? updated : w));
                                                                }
                                                                toast.success(isKa ? 'მონიშნულია შესრულებულად ✓' : 'Marked as Completed ✓');
                                                            }}
                                                            title={isKa ? 'შესრულებულად მონიშვნა' : 'Mark Completed'}
                                                            className="w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all border-slate-300 hover:border-emerald-500 hover:bg-emerald-50 mt-0.5 shrink-0 cursor-pointer"
                                                        >
                                                            <CheckIcon className="h-3.5 w-3.5 text-slate-300 hover:text-emerald-600"/>
                                                        </button>
                                                    )}
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${cardStyle.badgeBg} ${cardStyle.badgeText} ${cardStyle.badgeBorder}`}>
                                                                {cardStyle.label}
                                                            </span>
                                                            {cardStyle.isUrgent && (
                                                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-600 text-white">
                                                                    {isKa ? 'სასწრაფო' : 'URGENT'}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">{renderSafeText(task.workName)}</h4>
                                                        <div className="flex items-center gap-2 mt-1.5 flex-wrap text-[10px] font-semibold text-slate-500">
                                                            <span className="flex items-center gap-1 tabular-nums">
                                                                <CalendarDaysIcon className="h-3 w-3"/> {new Date(task.date).toLocaleDateString()}
                                                            </span>
                                                            {task.sectorName && (
                                                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 truncate max-w-[120px]">{task.sectorName}</span>
                                                            )}
                                                            {workersCount > 0 && (
                                                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/70">
                                                                    {getWorkerActionLabel(task.status, task.taskCategory, isKa)}: {workersCount}
                                                                </span>
                                                            )}
                                                            {task.assignedBy && (
                                                                <span className="text-slate-400 truncate max-w-[110px]">{task.assignedBy}</span>
                                                            )}
                                                            {linkedId && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        onSelectFeature(linkedId);
                                                                        handleZoomToFeature(linkedId);
                                                                        setOpenPopupTarget({ featureId: linkedId, key: Date.now() });
                                                                    }}
                                                                    className="text-cyan-700 flex items-center gap-0.5 hover:underline cursor-pointer"
                                                                >
                                                                    <MapPinIcon className="h-3 w-3"/> {isKa ? 'რუკაზე' : 'On Map'}
                                                                </button>
                                                            )}
                                                        </div>
                                                        {/* Explicit opt-in Transfer Button to Tasks & Works */}
                                                        <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const nextSync = !Boolean(task.addToWorkAssignment);
                                                                    const linkedFeat = linkedId ? mapProps.plantationFeatures.find(f => f.id === linkedId) : undefined;
                                                                    if (linkedFeat && isTaskAreaFeature(linkedFeat, workAssignments)) {
                                                                        handleTaskAreaAction(linkedFeat, { addToWorkAssignment: nextSync });
                                                                    } else {
                                                                        const updated = { ...task, addToWorkAssignment: nextSync };
                                                                        onSetWorkAssignments(workAssignments.map(w => w.id === task.id ? updated : w));
                                                                        syncTaskToOperationalLog(updated);
                                                                    }
                                                                    toast.success(
                                                                        nextSync
                                                                            ? (isKa ? 'გადავიდა Tasks & Works-ში!' : 'Sent to Tasks & Works!')
                                                                            : (isKa ? 'მოიხსნა Tasks & Works-დან' : 'Removed from Tasks & Works')
                                                                    );
                                                                }}
                                                                className={`px-2 py-0.5 rounded-lg border text-[9.5px] font-bold transition-colors cursor-pointer ${
                                                                    task.addToWorkAssignment
                                                                        ? 'bg-indigo-50 border-indigo-300 text-indigo-800 hover:bg-indigo-100'
                                                                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-400 hover:text-indigo-700'
                                                                }`}
                                                            >
                                                                {task.addToWorkAssignment
                                                                    ? (isKa ? '✓ Tasks & Works-შია' : '✓ In Tasks & Works')
                                                                    : (isKa ? '→ Tasks & Works-ში გადატანა' : '→ Send to Tasks & Works')}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex flex-col gap-1 items-end shrink-0">
                                                    <div className="flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleShareSingleTask(task, false)}
                                                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 border border-emerald-100 rounded-lg transition-all cursor-pointer"
                                                            title="Share Task to Google Chat"
                                                        >
                                                            <MessageSquare size={12} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const nextStatus = isActive ? 'planned' : 'active';
                                                                const nextCat: TaskAreaCategory = isActive ? 'planning' : 'active_work';
                                                                const linkedFeat = linkedId ? mapProps.plantationFeatures.find(f => f.id === linkedId) : undefined;
                                                                if (linkedFeat && isTaskAreaFeature(linkedFeat, workAssignments)) {
                                                                    handleTaskAreaAction(linkedFeat, {
                                                                        status: nextStatus,
                                                                        taskCategory: nextCat
                                                                    });
                                                                } else {
                                                                    onSetWorkAssignments(workAssignments.map(w => w.id === task.id ? { ...w, status: nextStatus, taskCategory: nextCat } : w));
                                                                }
                                                            }}
                                                            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${isActive ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'}`}
                                                        >
                                                            {isActive ? (isKa ? 'პაუზა' : 'Pause') : (isKa ? 'დაწყება' : 'Start')}
                                                        </button>
                                                    </div>
                                                    <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-all">
                                                        <button type="button" onClick={() => { setEditingTask(task); setIsModalOpen(true); }} className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-all cursor-pointer"><PlusCircleIcon className="h-3.5 w-3.5 rotate-45"/></button>
                                                        <button type="button" onClick={() => onSetWorkAssignments(workAssignments.filter(w => w.id !== task.id))} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all cursor-pointer"><TrashIcon className="h-3.5 w-3.5"/></button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}



                                {/* Completed Tasks Section */}
                                <div className="pt-6 border-t border-slate-50">
                                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-2 mb-3">Completed Tasks</h3>
                                    <div className="space-y-2">
                                        {relevantTasks.filter(t => t.status === 'completed').map(task => (
                                            <div key={task.id} className="p-4 bg-emerald-50/30 border border-emerald-100/50 rounded-2xl flex items-center gap-3 group opacity-70 hover:opacity-100 transition-all">
                                                <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-white">
                                                    <CheckIcon className="h-3 w-3"/>
                                                </div>
                                                <div className="flex-1">
                                                    <p className="text-[10px] font-black uppercase text-slate-500 line-through">{renderSafeText(task.workName)}</p>
                                                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">Done at {new Date(task.date).toLocaleDateString()}</p>
                                                </div>
                                                <button 
                                                    onClick={() => onSetWorkAssignments(workAssignments.map(w => w.id === task.id ? { ...w, status: 'planned' } : w))}
                                                    className="opacity-0 group-hover:opacity-100 p-2 text-slate-300 hover:text-indigo-500 transition-all text-[8px] font-black uppercase tracking-widest"
                                                >
                                                    Restore
                                                </button>
                                            </div>
                                        ))}
                                        {relevantTasks.filter(t => t.status === 'completed').length === 0 && (
                                            <p className="text-[8px] font-black text-slate-300 uppercase tracking-widest text-center py-4">No completed records</p>
                                        )}
                                    </div>
                                </div>

                                {relevantTasks.length === 0 && (
                                    <div className="text-center py-12 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200">
                                        <CheckIcon className="h-12 w-12 mx-auto text-slate-200 mb-2"/>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">No tasks found</p>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>
            )}

            {/* Resizable Divider on PC Desktop (only when left panel is visible) */}
            {!isLeftPanelHidden && (
                <ResizableDivider
                    direction="horizontal"
                    currentSize={sidebarWidth}
                    onResize={setSidebarWidth}
                    minSize={320}
                    maxSize={typeof window !== 'undefined' ? Math.max(window.innerWidth - 300, 750) : 850}
                    storageKey="planner_sidebar_width"
                    isKa={isKa}
                    className="hidden lg:flex"
                />
            )}

            {/* Main Content: Map - side-by-side on PC (or full screen if panel hidden), full toggle on mobile/tablet */}
            {(isDesktop || view === 'map') && (
                <div className="w-full lg:w-auto h-full flex-1 relative bg-slate-200 min-w-0">
                    {/* Floating Restore Left Panel Button on Desktop when hidden */}
                    {isDesktop && isLeftPanelHidden && (
                        <div className="absolute top-4 left-4 z-[1005]">
                            <button
                                type="button"
                                onClick={() => toggleLeftPanelHidden(false)}
                                className="px-3.5 py-2.5 bg-slate-900/95 hover:bg-black text-white rounded-2xl shadow-xl flex items-center gap-2 border border-slate-700/80 backdrop-blur-md text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                                <PanelLeftOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span>{isKa ? 'პანელის ჩვენება' : 'Show Panel'}</span>
                            </button>
                        </div>
                    )}

                    <MapComponent
                        {...mapProps}
                        appMode="tasks"
                        plantationFeatures={filteredFeaturesForMap}
                        workAssignments={workAssignments}
                        operationalLogs={operationalLogs}
                        onTaskAreaAction={handleTaskAreaAction}
                        openPopupFeatureId={openPopupTarget.featureId}
                        openPopupRequestKey={openPopupTarget.key}
                        showSearch={true}
                        topLeftSlot={
                            <button
                                type="button"
                                onClick={() => setView('list')}
                                className="lg:hidden min-h-0 h-[40px] px-3 bg-slate-900/95 hover:bg-black text-white rounded-xl shadow-lg flex items-center gap-1.5 border border-slate-700/80 backdrop-blur-md active:scale-95 transition-all text-xs font-semibold cursor-pointer whitespace-nowrap"
                                title={isKa ? 'პანელზე დაბრუნება' : 'Back to Panel / Task List'}
                            >
                                <RectangleStackIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span>{isKa ? 'პანელი' : 'Panel'}</span>
                            </button>
                        }
                        activeDrawingTool={activeDrawingTool}
                        highlightedFeatureIds={highlightedIds}
                        onFeatureDrawn={handleFeatureDrawnWithModal}
                        onSetActiveDrawingTool={onSetActiveDrawingTool}
                        onUpdateFeature={onUpdateFeature}
                        onDeleteFeature={(ids) => {
                            // Strictly protect Map Planner plantation sectors from deletion inside Planner
                            const safeIds = ids.filter(id => {
                                const feat = mapProps.plantationFeatures.find(f => f.id === id);
                                if (!feat) return true;
                                if (feat.type === 'sector' || feat.type === 'boundary' || String(feat.id).startsWith('boundary-')) return false;
                                if (feat.type === 'area') return isTaskAreaFeature(feat, workAssignments);
                                return true;
                            });
                            if (safeIds.length > 0) {
                                onDeleteFeature?.(safeIds);
                            }
                        }}
                        onMapContextMenu={(screenPoint, coords) => {
                            setMapContextMenu({ x: screenPoint.x, y: screenPoint.y, coordinates: coords });
                        }}
                    >
                        {isTrackingWalk && trackedPath.filter(isValidCoordinate).length >= 2 && (
                            <Polyline
                                positions={trackedPath.filter(isValidCoordinate).map(p => [
                                    typeof p[0] === 'string' ? parseFloat(p[0]) : p[0],
                                    typeof p[1] === 'string' ? parseFloat(p[1]) : p[1]
                                ] as [number, number])}
                                pathOptions={{ color: '#f97316', weight: 6, dashArray: '8, 8', lineCap: 'round', lineJoin: 'round' }}
                            />
                        )}
                    </MapComponent>

                    <MapContextMenu
                        state={mapContextMenu}
                        title={isKa ? 'დამგეგმავის რუკის მენიუ' : 'Planner Map Menu'}
                        items={plannerMapContextItems}
                        onClose={() => setMapContextMenu(null)}
                    />

                    {/* Coordinated Non-Overlapping Secondary Map Row (Date Filter + Quick Draw Tools) cleanly above bottom MapComponent controls */}
                    <div className="absolute bottom-14 sm:bottom-16 left-3 right-3 z-[2005] pointer-events-none flex flex-wrap items-center justify-between gap-2">
                        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                            {/* Compact Date Filter Pill */}
                            <div className="bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-lg rounded-xl px-2.5 py-1.5 flex items-center gap-2">
                                <CalendarDaysIcon className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                                <span className="hidden sm:inline text-[10px] font-bold text-slate-500 whitespace-nowrap">
                                    {isKa ? 'თარიღი:' : 'Date:'}
                                </span>
                                <input 
                                    type="date" 
                                    value={mapFilterDate || ''} 
                                    onChange={(e) => setMapFilterDate(e.target.value)} 
                                    className="text-[11px] font-bold text-slate-800 bg-transparent outline-none min-h-0 py-0 w-[112px] sm:w-[122px]"
                                />
                                {mapFilterDate && (
                                    <button
                                        type="button"
                                        onClick={() => setMapFilterDate(null)}
                                        className="min-h-0 px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-rose-50 text-[10px] font-bold text-slate-600 hover:text-rose-600 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                        {isKa ? 'გასუფთავება' : 'Clear'}
                                    </button>
                                )}
                            </div>

                            {/* Compact Quick Draw Toolbar */}
                            <div className="flex items-center gap-1 bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-lg rounded-xl p-1">
                                <button
                                    type="button"
                                    onClick={() => onSetActiveDrawingTool({...activeDrawingTool, tool: activeDrawingTool.tool === 'note' ? null : 'note'})}
                                    className={`w-7 h-7 sm:w-8 sm:h-8 min-h-0 flex items-center justify-center rounded-lg transition-all cursor-pointer ${activeDrawingTool.tool === 'note' ? 'bg-emerald-600 text-white shadow-sm' : 'hover:bg-slate-100 text-slate-600'}`}
                                    title={isKa ? 'ჩანაწერის დამატება' : 'Add Note'}
                                >
                                    <MapPinIcon size={15}/>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onSetActiveDrawingTool({...activeDrawingTool, tool: activeDrawingTool.tool === 'checkpoint' ? null : 'checkpoint'})}
                                    className={`w-7 h-7 sm:w-8 sm:h-8 min-h-0 flex items-center justify-center rounded-lg transition-all cursor-pointer ${activeDrawingTool.tool === 'checkpoint' ? 'bg-emerald-600 text-white shadow-sm' : 'hover:bg-slate-100 text-slate-600'}`}
                                    title={isKa ? 'საკონტროლო წერტილი' : 'Add Checkpoint'}
                                >
                                    <BellIcon size={15}/>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onSetActiveDrawingTool({...activeDrawingTool, tool: activeDrawingTool.tool === 'area' ? null : 'area', color: '#0891b2'})}
                                    className={`h-7 sm:h-8 px-2.5 min-h-0 flex items-center justify-center gap-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${activeDrawingTool.tool === 'area' ? 'bg-cyan-600 text-white shadow-sm' : 'bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200'}`}
                                    title={isKa ? 'დავალების ფართობის მოხაზვა რუკაზე (Log on Map)' : 'Draw Task Area on Map'}
                                >
                                    <RectangleGroupIcon size={14}/>
                                    <span>{isKa ? 'დავალების მოხაზვა' : 'Draw Task'}</span>
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* AI Assistant anchored cleanly at bottom-right without colliding with bottom-left map controls */}
                    <div className="absolute bottom-3 right-3 z-[2015]">
                        <ModuleAiAssistant 
                            onSendCommand={handleSendCommand} 
                            isLoading={isAssistantLoading} 
                            context={{ workAssignments, alerts }}
                            title="Planner AI"
                            placeholder={isKa ? 'ჰკითხეთ დამგეგმავ AI-ს...' : 'Ask anything about your schedule...'}
                        />
                    </div>
                </div>
            )}

            {isModalOpen && (
                <TaskModal 
                    isOpen={isModalOpen} 
                    onClose={() => {
                        if (pendingDraftFeatureId && onDeleteFeature) {
                            onDeleteFeature([pendingDraftFeatureId]);
                        }
                        setPendingDraftFeatureId(null);
                        setIsModalOpen(false);
                        setEditingTask(null);
                    }} 
                    onSave={handleSaveTask} 
                    task={editingTask} 
                    employees={employees} 
                    checkpoints={checkpoints}
                    onSendCommand={handleSendCommand}
                    isAiLoading={isAssistantLoading}
                    isKa={isKa}
                    currentUser={currentUser}
                />
            )}

            {isShareModalOpen && sharePayload && (
                <ShareToGoogleChatModal
                    isOpen={isShareModalOpen}
                    onClose={() => {
                        setIsShareModalOpen(false);
                        setSharePayload(null);
                    }}
                    title={shareTitle}
                    moduleName="Planner & Operations"
                    itemsSummary={<span className="text-xs font-semibold text-slate-700">{shareTitle}</span>}
                    formattedPayload={sharePayload}
                    currentUser={currentUser}
                />
            )}

            {/* Direct Map Event / Task / Work / Note Registration Pop-up (same as Dashboard) */}
            {quickPopupModal.open && (
                <MapWorkTaskModal
                    isOpen={quickPopupModal.open}
                    onClose={() => setQuickPopupModal(prev => ({ ...prev, open: false }))}
                    coordinates={quickPopupModal.coords}
                    initialMode={quickPopupModal.mode}
                    employees={employees}
                    isKa={isKa}
                    onSaveTask={(taskData) => {
                        const markerId = taskData.createMapMarker ? `task-marker-${Date.now()}` : undefined;
                        if (markerId && taskData.coordinates) {
                            onFeatureDrawn('checkpoint', [taskData.coordinates.lat, taskData.coordinates.lng], undefined, {
                                id: markerId,
                                name: taskData.title,
                                monitoringType: 'task',
                                source: 'planner',
                                status: 'pending',
                                priority: taskData.priority,
                                color: taskData.color || '#3b82f6',
                                notes: taskData.notes
                            });
                        }
                        const newTask: WorkAssignment = {
                            id: `work-${Date.now()}`,
                            workName: taskData.title,
                            date: `${taskData.dueDate}T${taskData.dueTime || '09:00'}:00`,
                            status: 'planned',
                            assignedEmployeeIds: taskData.assignedEmployeeId ? [taskData.assignedEmployeeId] : [],
                            notes: taskData.notes,
                            source: 'planner',
                            complexity: 'solo',
                            plannedTime: 1,
                            employeeHours: [],
                            sectorIds: markerId ? [markerId] : [],
                            taskType: 'Other'
                        };
                        onSetWorkAssignments([newTask, ...workAssignments]);
                        toast.success(isKa ? 'დავალება დაემატა დამგეგმავში და რუკაზე!' : 'Task registered and pinned to map!');
                    }}
                    onSaveWork={(workData) => {
                        const markerId = workData.createMapMarker ? `work-marker-${Date.now()}` : undefined;
                        if (markerId && workData.coordinates) {
                            onFeatureDrawn('checkpoint', [workData.coordinates.lat, workData.coordinates.lng], undefined, {
                                id: markerId,
                                name: workData.workName,
                                monitoringType: 'work',
                                taskType: workData.taskType,
                                source: 'tasks',
                                status: 'pending',
                                priority: workData.priority,
                                color: workData.color || '#f59e0b',
                                notes: workData.notes
                            });
                        }
                        const newWork: WorkAssignment = {
                            id: `work-${Date.now()}`,
                            workName: workData.workName,
                            date: workData.date,
                            status: 'planned',
                            assignedEmployeeIds: workData.assignedEmployeeIds || [],
                            notes: workData.notes,
                            source: 'tasks',
                            complexity: (workData.assignedEmployeeIds?.length || 0) > 1 ? 'team' : 'solo',
                            plannedTime: workData.plannedHours || 4,
                            employeeHours: (workData.assignedEmployeeIds || []).map(id => ({ employeeId: id, hours: workData.plannedHours || 4 })),
                            sectorIds: markerId ? [markerId] : [],
                            taskType: workData.taskType || 'Other'
                        };
                        onSetWorkAssignments([newWork, ...workAssignments]);
                        toast.success(isKa ? 'სამუშაო დაემატა რუკაზე და რეესტრში!' : 'Work assignment added & pinned to map!');
                    }}
                    onSaveNote={(noteData) => {
                        if (noteData.createMapMarker && noteData.coordinates) {
                            onFeatureDrawn('note', [noteData.coordinates.lat, noteData.coordinates.lng], undefined, {
                                id: `note-marker-${Date.now()}`,
                                name: noteData.title,
                                monitoringType: 'note',
                                source: 'planner',
                                priority: noteData.priority,
                                color: noteData.color || '#10b981',
                                notes: noteData.content
                            });
                        }
                        toast.success(isKa ? 'შენიშვნა დასმულია რუკაზე!' : 'Field note pinned to map!');
                    }}
                />
            )}
        </main>
    );
};

export default PlannerAndRemainderView;
