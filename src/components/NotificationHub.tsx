import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    UserPlus,
    CheckCheck,
    X,
    ArrowUpRight,
    Trash2,
    Check,
    Bell,
    AtSign,
    Hash,
    MapPin,
    AlertTriangle,
    AlertCircle,
    Info,
} from 'lucide-react';
import { Alert, JoinRequest, User } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

interface NotificationHubProps {
    isOpen: boolean;
    onClose: () => void;
    alerts: Alert[];
    onClearAll: () => void;
    onMarkAsRead: (id: string) => void;
    onDismissAlert?: (id: string) => void;
    onMarkAllRead?: () => void;
    onClearRead?: () => void;
    onAlertClick: (alert: Alert) => void;
    currentUser: User | null;
    joinRequests?: JoinRequest[];
    onApproveJoinRequest?: (request: JoinRequest) => Promise<void> | void;
    onDeclineJoinRequest?: (request: JoinRequest) => Promise<void> | void;
}

const resolveAlertDestinationLabel = (alert: Alert, isKa: boolean): string => {
    if (alert.metadata?.auditUrl || alert.metadata?._sourceCollection === 'localCacheRetention') {
        return isKa ? 'აუდიტი და Diff (/audit.html)' : 'Audit & Diff (/audit.html)';
    }
    if (
        alert.metadata?.coords ||
        alert.metadata?.sectorId ||
        alert.metadata?.featureId ||
        alert.metadata?.seedlingId
    ) {
        return isKa ? 'რუკა / სექტორი' : 'Map / Sector';
    }

    const text = `${alert.title || ''} ${alert.content || ''} ${alert.metadata?._sourceApp || ''}`.toLowerCase();

    if (text.includes('harvest') || text.includes('მოსავალ') || text.includes('კრეფ') || text.includes('აწონვ') || text.includes('სასწორ') || text.includes('ყუთ')) {
        return isKa ? 'მოსავლის აღება' : 'Harvesting';
    }
    if (text.includes('stock') || text.includes('inventory') || text.includes('საწყობ') || text.includes('მარაგ') || text.includes('სასუქ')) {
        return isKa ? 'საწყობი' : 'Stock & Warehouse';
    }
    if (text.includes('agronom') || text.includes('nutrition') || text.includes('spray') || text.includes('აგრონომ') || text.includes('კვებ') || text.includes('წამლობ') || text.includes('ნიადაგ')) {
        return isKa ? 'აგრონომია' : 'Agronomy';
    }
    if (text.includes('task') || text.includes('work') || text.includes('დავალებ') || text.includes('სამუშაო')) {
        return isKa ? 'დავალებები' : 'Tasks';
    }
    if (text.includes('account') || text.includes('payroll') || text.includes('opex') || text.includes('salary') || text.includes('ბუღალტ') || text.includes('ხელფას') || text.includes('ფინანს')) {
        return isKa ? 'ბუღალტერია' : 'Accounting';
    }
    if (text.includes('join') || text.includes('member') || text.includes('hr') || text.includes('attendance') || text.includes('გაწევრიან') || text.includes('დასწრებ') || text.includes('კომპანი')) {
        return isKa ? 'HR & კომპანია' : 'HR & Company';
    }
    if (text.includes('weather') || text.includes('ამინდ') || text.includes('ყინვ')) {
        return isKa ? 'AI მეტეო სადგური' : 'AI Weather';
    }
    if (text.includes('partner') || text.includes('analy') || text.includes('diagnos') || text.includes('დიაგნოსტ') || text.includes('ანალიზ')) {
        return isKa ? 'AI ანალიტიკოსი' : 'AI Analyst';
    }
    if (text.includes('market') || text.includes('bid') || text.includes('listing') || text.includes('მარკეტ') || text.includes('გაყიდვ')) {
        return isKa ? 'მარკეტი' : 'Market';
    }
    if (text.includes('machine') || text.includes('employee') || text.includes('worker') || text.includes('ტექნიკ') || text.includes('პერსონალ') || text.includes('მუშაკ')) {
        return isKa ? 'რესურსები' : 'Resources';
    }
    if (text.includes('camera') || text.includes('drone') || text.includes('gps') || text.includes('sensor') || text.includes('კამერ') || text.includes('დრონ') || text.includes('სენსორ')) {
        return isKa ? 'ტექნიკური ჰაბი' : 'Tech & IoT Hub';
    }
    if (alert.content?.includes('@') || alert.content?.includes('#') || text.includes('chat') || text.includes('forum') || text.includes('message') || text.includes('ფორუმ') || text.includes('ჩატ')) {
        return isKa ? 'კომუნიკატორი' : 'Communicator';
    }
    if (text.includes('sector') || text.includes('field') || text.includes('plot') || text.includes('სექტორ') || text.includes('ნაკვეთ') || text.includes('რუკ')) {
        return isKa ? 'რუკა / GIS' : 'Map / GIS';
    }
    return isKa ? 'მთავარი დაფა' : 'Dashboard';
};

export const NotificationHub: React.FC<NotificationHubProps> = ({
    isOpen,
    onClose,
    alerts,
    onClearAll,
    onMarkAsRead,
    onDismissAlert,
    onMarkAllRead,
    onClearRead,
    onAlertClick,
    joinRequests = [],
    onApproveJoinRequest,
    onDeclineJoinRequest,
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
    const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');

    const pendingJoinRequests = useMemo(
        () => joinRequests.filter(r => r.status === 'pending'),
        [joinRequests]
    );

    const unreadAlertsCount = useMemo(
        () => alerts.filter(a => !a.isRead).length,
        [alerts]
    );

    const readAlertsCount = useMemo(
        () => alerts.filter(a => a.isRead).length,
        [alerts]
    );

    const visibleAlerts = useMemo(
        () => (filterTab === 'unread' ? alerts.filter(a => !a.isRead) : alerts),
        [alerts, filterTab]
    );

    const totalCount = alerts.length + pendingJoinRequests.length;
    const totalUnread = unreadAlertsCount + pendingJoinRequests.length;

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[4000]"
                    />
                    <motion.div
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 28, stiffness: 260 }}
                        className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-white shadow-2xl z-[4001] flex flex-col pt-safe border-l border-slate-200"
                    >
                        {/* Header */}
                        <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-900 text-white shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center shrink-0">
                                    <Bell className="w-5 h-5 text-white" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <h2 className="text-base font-black tracking-tight leading-none truncate">
                                            {isKa ? 'შეტყობინებები' : 'Notifications'}
                                        </h2>
                                        {totalUnread > 0 && (
                                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-black tabular-nums leading-none">
                                                {totalUnread}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] font-medium text-slate-300 mt-1 truncate">
                                        {isKa
                                            ? 'დააჭირეთ შეტყობინებას შესაბამის ველზე გადასასვლელად'
                                            : 'Click any alert to jump directly to its field or module'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                title={isKa ? 'დახურვა' : 'Close'}
                                className="p-2 hover:bg-white/10 rounded-xl text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Filter & Quick Management Toolbar */}
                        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
                            <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setFilterTab('all')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                            filterTab === 'all'
                                                ? 'bg-slate-900 text-white'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isKa ? `ყველა (${totalCount})` : `All (${totalCount})`}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFilterTab('unread')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                            filterTab === 'unread'
                                                ? 'bg-slate-900 text-white'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isKa ? `წაუკითხავი (${totalUnread})` : `Unread (${totalUnread})`}
                                    </button>
                                </div>

                                {alerts.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={onClearAll}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 transition-colors whitespace-nowrap cursor-pointer"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        {isKa ? 'გასუფთავება' : 'Clear all'}
                                    </button>
                                )}
                            </div>

                            {(unreadAlertsCount > 0 || readAlertsCount > 0) && (
                                <div className="flex items-center gap-2 flex-wrap">
                                    {unreadAlertsCount > 0 && onMarkAllRead && (
                                        <button
                                            type="button"
                                            onClick={onMarkAllRead}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-200 transition-colors whitespace-nowrap cursor-pointer"
                                        >
                                            <CheckCheck className="w-3.5 h-3.5" />
                                            {isKa ? 'ყველას წაკითხვა' : 'Mark all read'}
                                        </button>
                                    )}
                                    {readAlertsCount > 0 && onClearRead && (
                                        <button
                                            type="button"
                                            onClick={onClearRead}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                            {isKa ? `წაკითხულის წაშლა (${readAlertsCount})` : `Clear read (${readAlertsCount})`}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Alert List */}
                        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                            {pendingJoinRequests.length > 0 && (
                                <div className="space-y-2.5 pb-3 border-b border-slate-200">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                                            <UserPlus className="w-3.5 h-3.5" />
                                            {isKa ? 'გაწევრიანების მოთხოვნები' : 'Pending Join Requests'}
                                        </span>
                                        <span className="text-[11px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                                            {pendingJoinRequests.length}
                                        </span>
                                    </div>
                                    {pendingJoinRequests.map(req => {
                                        const isBusy = busyRequestId === req.id;
                                        return (
                                            <div
                                                key={req.id}
                                                className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2"
                                            >
                                                <div className="min-w-0">
                                                    <h4 className="font-bold text-slate-900 text-xs truncate">{req.userName}</h4>
                                                    {req.userEmail && (
                                                        <p className="text-[11px] text-slate-600 truncate">{req.userEmail}</p>
                                                    )}
                                                    <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                                                        {req.organizationName} • {new Date(req.createdAt).toLocaleDateString()}
                                                    </p>
                                                </div>
                                                {req.message && (
                                                    <p className="text-xs text-slate-700 leading-relaxed">{req.message}</p>
                                                )}
                                                <div className="flex items-center gap-2 pt-0.5">
                                                    <button
                                                        type="button"
                                                        disabled={isBusy || !onApproveJoinRequest}
                                                        onClick={async (e) => {
                                                            e.stopPropagation();
                                                            if (!onApproveJoinRequest) return;
                                                            setBusyRequestId(req.id);
                                                            try {
                                                                await onApproveJoinRequest(req);
                                                            } finally {
                                                                setBusyRequestId(null);
                                                            }
                                                        }}
                                                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
                                                    >
                                                        {isBusy ? '...' : (isKa ? 'დადასტურება' : 'Approve')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isBusy || !onDeclineJoinRequest}
                                                        onClick={async (e) => {
                                                            e.stopPropagation();
                                                            if (!onDeclineJoinRequest) return;
                                                            setBusyRequestId(req.id);
                                                            try {
                                                                await onDeclineJoinRequest(req);
                                                            } finally {
                                                                setBusyRequestId(null);
                                                            }
                                                        }}
                                                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-600 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                                                    >
                                                        {isKa ? 'უარყოფა' : 'Decline'}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {visibleAlerts.length === 0 && (filterTab === 'unread' ? pendingJoinRequests.length === 0 : totalCount === 0) ? (
                                <div className="py-16 flex flex-col items-center justify-center text-center px-6">
                                    <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mb-4">
                                        <Bell className="w-7 h-7 text-slate-400" />
                                    </div>
                                    <h3 className="font-bold text-slate-900 text-sm">
                                        {filterTab === 'unread'
                                            ? (isKa ? 'წაუკითხავი შეტყობინება არ არის' : 'No unread notifications')
                                            : (isKa ? 'ყველაფერი გასუფთავებულია' : 'All caught up')}
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed max-w-[260px]">
                                        {isKa
                                            ? 'ახალი შეტყობინებები აქ გამოჩნდება და ერთი დაჭერით გადაგიყვანთ შესაბამის განყოფილებაში.'
                                            : 'New system alerts will appear here and route directly to their module.'}
                                    </p>
                                </div>
                            ) : (
                                visibleAlerts.map(alert => {
                                    const destinationLabel = resolveAlertDestinationLabel(alert, isKa);
                                    const isUnread = !alert.isRead;
                                    const hasCoordsOrSector = Boolean(
                                        alert.metadata?.coords ||
                                        alert.metadata?.sectorId ||
                                        alert.metadata?.featureId
                                    );

                                    return (
                                        <motion.div
                                            key={alert.id}
                                            layout
                                            initial={{ opacity: 0, y: 6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, x: 24 }}
                                            onClick={() => {
                                                if (alert.metadata?.auditUrl) {
                                                    window.location.href = String(alert.metadata.auditUrl);
                                                    return;
                                                }
                                                onAlertClick(alert);
                                            }}
                                            className={`p-3.5 rounded-2xl border transition-all cursor-pointer group ${
                                                alert.type === 'error'
                                                    ? isUnread
                                                        ? 'bg-rose-50/70 border-rose-200 hover:border-rose-300 shadow-xs'
                                                        : 'bg-white border-slate-200 hover:border-rose-200 opacity-75 hover:opacity-100'
                                                    : alert.type === 'warning'
                                                        ? isUnread
                                                            ? 'bg-amber-50/70 border-amber-200 hover:border-amber-300 shadow-xs'
                                                            : 'bg-white border-slate-200 hover:border-amber-200 opacity-75 hover:opacity-100'
                                                        : isUnread
                                                            ? 'bg-white border-emerald-200 hover:border-emerald-300 shadow-xs'
                                                            : 'bg-slate-50/60 border-slate-200 hover:border-slate-300 opacity-75 hover:opacity-100'
                                            }`}
                                        >
                                            <div className="flex items-start gap-3">
                                                {/* Type icon */}
                                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                                    alert.type === 'error'
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : alert.type === 'warning'
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : hasCoordsOrSector
                                                                ? 'bg-emerald-100 text-emerald-700'
                                                                : 'bg-slate-100 text-slate-700'
                                                }`}>
                                                    {hasCoordsOrSector ? (
                                                        <MapPin className="w-4 h-4" />
                                                    ) : alert.content?.includes('@') ? (
                                                        <AtSign className="w-4 h-4" />
                                                    ) : alert.content?.includes('#') ? (
                                                        <Hash className="w-4 h-4" />
                                                    ) : alert.type === 'error' ? (
                                                        <AlertCircle className="w-4 h-4" />
                                                    ) : alert.type === 'warning' ? (
                                                        <AlertTriangle className="w-4 h-4" />
                                                    ) : (
                                                        <Info className="w-4 h-4" />
                                                    )}
                                                </div>

                                                {/* Body */}
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <h4 className={`text-xs leading-snug break-words ${isUnread ? 'font-black text-slate-900' : 'font-semibold text-slate-700'}`}>
                                                                    {alert.title}
                                                                </h4>
                                                                {isUnread && (
                                                                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider shrink-0">
                                                                        {isKa ? 'ახალი' : 'New'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {/* Always-accessible quick controls */}
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            {isUnread && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onMarkAsRead(alert.id);
                                                                    }}
                                                                    title={isKa ? 'წაკითხულად მონიშვნა' : 'Mark as read'}
                                                                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-colors cursor-pointer"
                                                                >
                                                                    <Check className="w-3.5 h-3.5" />
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    if (onDismissAlert) {
                                                                        onDismissAlert(alert.id);
                                                                    } else {
                                                                        onMarkAsRead(alert.id);
                                                                    }
                                                                }}
                                                                title={isKa ? 'წაშლა / დამალვა' : 'Dismiss'}
                                                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                                                            >
                                                                <X className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <p className="text-xs text-slate-600 leading-relaxed mt-1 break-words">
                                                        {renderContentWithMentions(alert.content)}
                                                    </p>

                                                    {/* Footer: timestamp + jump target */}
                                                    <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                                                        <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                                                            {alert.timestamp
                                                                ? `${new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • ${new Date(alert.timestamp).toLocaleDateString()}`
                                                                : ''}
                                                        </span>
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 group-hover:text-emerald-800 whitespace-nowrap">
                                                            {destinationLabel}
                                                            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                                                        </span>
                                                    </div>

                                                    {/* Action buttons (Join request approve/decline etc.) */}
                                                    {alert.metadata?.resolvedStatus === 'approved' || alert.metadata?.resolvedStatus === 'declined' ? (
                                                        <div className="mt-2.5">
                                                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                                                                alert.metadata.resolvedStatus === 'approved'
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                                            }`}>
                                                                {alert.metadata.resolvedStatus === 'approved'
                                                                    ? (isKa ? '✓ დადასტურებულია' : '✓ Approved')
                                                                    : (isKa ? '✕ უარყოფილია' : '✕ Declined')}
                                                            </span>
                                                        </div>
                                                    ) : alert.actions && alert.actions.length > 0 ? (
                                                        <div className="mt-2.5 flex flex-wrap gap-2">
                                                            {alert.actions.map((action, i) => {
                                                                const isDecline = action.actionType === 'decline_join';
                                                                const isApprove = action.actionType === 'approve_join';
                                                                const localizedLabel = isApprove && isKa
                                                                    ? 'დადასტურება'
                                                                    : isDecline && isKa
                                                                        ? 'უარყოფა'
                                                                        : action.label;
                                                                return (
                                                                    <button
                                                                        key={i}
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            onAlertClick({ ...alert, metadata: { ...alert.metadata, _clickedAction: action } });
                                                                        }}
                                                                        className={`px-3 py-1.5 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                                                                            isDecline
                                                                                ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-600 hover:text-white'
                                                                                : isApprove
                                                                                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                                                                    : 'bg-slate-900 text-white hover:bg-slate-800'
                                                                        }`}
                                                                    >
                                                                        {localizedLabel}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })
                            )}
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
};

const renderContentWithMentions = (content?: string) => {
    if (!content) return null;
    const parts = content.split(/(@\w+|#\w+)/g);
    return parts.map((part, i) => {
        if (part.startsWith('@')) {
            return <span key={i} className="text-indigo-700 font-bold px-1 py-0.5 bg-indigo-50 rounded mx-0.5">{part}</span>;
        }
        if (part.startsWith('#')) {
            return <span key={i} className="text-emerald-700 font-bold px-1 py-0.5 bg-emerald-50 rounded mx-0.5">{part}</span>;
        }
        return part;
    });
};
