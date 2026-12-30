
import React, { useState, useMemo, useEffect } from 'react';
import type { 
    Employee, 
    WorkAssignment, 
    PlantationFeature, 
    Machinery, 
    Layer, 
    OperationalLog, 
    ActiveDrawingTool, 
    Role, 
    Permission, 
    DailyLogEntry, 
    NutritionPlan, 
    InventoryItem, 
    LinePlantationFeature, 
    SeedlingPlantationFeature,
    User
} from '../types';
import { isValidCoordinate } from '../types';
import SystemManagementPlanner from './SystemManagementPlanner';
import { MapComponent, MapComponentProps } from './MapComponent';
import { getSphericalPolygonArea } from '../services/geospatialService';
import { Popup } from 'react-leaflet';
import L from 'leaflet';
import { BriefcaseIcon, XIcon, CalendarDaysIcon, TractorIcon, XCircleIcon, ChevronRightIcon, PlusIcon, RefreshCwIcon, ClipboardDocumentIcon } from './Icons';
import {
    SlidersHorizontal, Layers, FileSpreadsheet, MapPin, Tag, Sparkles, Calculator, CheckSquare, Square,
    DollarSign, Users, Clock, Download, ExternalLink, ScanLine, Map as MapLucide,
    Eye, EyeOff, PanelLeftClose, PanelLeftOpen, Plus, Copy, Briefcase, Calendar, FileText, Truck, Package, PenTool
} from 'lucide-react';
import { exportToExcel, exportToGoogleSheetsClipboard, exportToCsv } from '../utils/excelExporter';
import { useAiAssistant } from '../hooks/useAiAssistant';
import { useLanguage } from '../contexts/LanguageContext';
import { getConsumableInventoryItems } from '../utils/inventoryFilters';
import { safeStorage } from '../services/storageService';
import ModuleAiAssistant from './ModuleAiAssistant';
import QrScannerModal from './QrScannerModal';
import { parseUniversalScan } from '../utils/universalScannerParser';
import { findMatchingEmployee } from '../utils/employeeMatching';
import ResizableDivider from './common/ResizableDivider';
import HiddenPanelsDock, { HiddenPanelDescriptor } from './common/HiddenPanelsDock';
import MapContextMenu, { MapContextMenuItem, MapContextMenuState } from './common/MapContextMenu';
import { MapWorkTaskModal } from './MapWorkTaskModal';
import OperationalAreaLogModal from './OperationalAreaLogModal';
import WorkDetailsModal from './WorkDetailsModal';
import WorkVehiclesModal from './WorkVehiclesModal';
import WorkMaterialsModal from './WorkMaterialsModal';
import { FieldAgronomyIntelligenceModal } from './FieldAgronomyIntelligenceModal';
import { toast } from 'sonner';
import '../lib/leafletSafety';
import { extractSafePoints } from '../lib/leafletSafety';
import { isVisibleInWorkAndTasks, isTaskAreaFeature, isMapPlannerSector, getTaskVisualStyle, getWorkerActionLabel } from '../utils/taskMapStyles';

const parseSafeGeometry = (geom: any): [number, number][] => {
    return extractSafePoints(geom);
};

interface TasksAndWorksViewProps {
  systemProps: {
    employees: Employee[];
    onSetEmployees: (employees: Employee[]) => void;
    workAssignments: WorkAssignment[];
    onSetWorkAssignments: (assignments: WorkAssignment[]) => void;
    machinery: Machinery[];
    onSetMachinery: (machinery: Machinery[]) => void;
    plantationFeatures: PlantationFeature[];
    onSetHighlightedFeatureId: (id: string | null) => void;
    operationalLogs: OperationalLog[];
    onSetOperationalLogs: (logs: OperationalLog[] | ((prev: OperationalLog[]) => OperationalLog[])) => void;
    roles: Role[];
    onSetRoles: (roles: Role[]) => void;
    dailyLogs: DailyLogEntry[];
    onSetDailyLogs: (logs: DailyLogEntry[]) => void;
    currentUserPermissions: Set<Permission>;
    nutritionPlans: NutritionPlan[];
    inventoryItems: InventoryItem[];
    onSetInventoryItems?: (items: InventoryItem[]) => void;
    notes: any[];
    checkpoints: any[];
  };
  mapProps: MapComponentProps;
  onLogOnMapRequest: (type: 'work' | 'harvest', id: string) => void;
  onPushOfflineData?: () => Promise<void>;
  isManualOffline?: boolean;
  onToggleOffline?: (offline: boolean) => void;
  onResetSystem?: () => void;
  onExportBackup?: () => void;
  onImportBackup?: (data: any) => void;
  onOpenDataAuditor?: () => void;
  syncDelay?: number;
  onSetSyncDelay?: (delay: number) => void;
  currentUser?: User | null;
  activeOrgId?: string;
}

const TasksAndWorksView: React.FC<TasksAndWorksViewProps> = (props) => {
    const { 
        systemProps, 
        mapProps, 
        onPushOfflineData, 
        isManualOffline,
        onToggleOffline,
        onResetSystem,
        onExportBackup,
        onImportBackup,
        onOpenDataAuditor,
        syncDelay,
        onSetSyncDelay,
        currentUser,
        activeOrgId
    } = props;
    const [isSyncing, setIsSyncing] = useState(false);
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target?.result as string);
                onImportBackup?.(data);
            } catch (err) {
                toast.error("Invalid backup file format.");
            }
        };
        reader.readAsText(file);
    };

    const { center: mapCenter, zoom, plantationFeatures = [], layers } = mapProps || {};
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const { handleSendCommand, isAssistantLoading } = useAiAssistant(isKa ? 'ka' : 'en');
    const [highlightedFeatureId, setHighlightedFeatureId] = useState<string | null>(null);
    const [logDate, setLogDate] = useState(new Date().toISOString().split('T')[0]);
    const [activeDrawingTool, setActiveDrawingTool] = useState<ActiveDrawingTool>({ tool: null, color: '#f97316', activeLayerId: 'log-layer' });
    const [loggingForAssignment, setLoggingForAssignment] = useState<WorkAssignment | null>(null);
    const [opLogPopup, setOpLogPopup] = useState<{ log: OperationalLog; latlng: L.LatLng; trenchCount: number; cropCount: number; } | null>(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);
    const [viewMode, setViewMode] = useState<'panel' | 'map'>('panel');
    const [isDesktop, setIsDesktop] = useState<boolean>(() => typeof window !== 'undefined' && window.innerWidth >= 1024);

    useEffect(() => {
        const handleResize = () => {
            setIsDesktop(window.innerWidth >= 1024);
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const [isScannerOpen, setIsScannerOpen] = useState(false);

    // Resizable Edge Handle state
    const [terminalWidth, setTerminalWidth] = useState<number>(() => {
        const saved = safeStorage.getItem('tasks_terminal_width');
        const parsed = saved ? parseInt(saved, 10) : 450;
        return Number.isFinite(parsed) && parsed >= 280 ? parsed : 450;
    });

    // Map Area Log Modal State
    const [pendingDrawnGeometry, setPendingDrawnGeometry] = useState<[number, number][] | null>(null);
    const [isAreaLogModalOpen, setIsAreaLogModalOpen] = useState(false);

    // Work Details & Payroll Control Modal (Yield control like)
    const [selectedWorkForYieldModal, setSelectedWorkForYieldModal] = useState<WorkAssignment | null>(null);

    // Selected Registries for Aggregated OPEX / Salaries Calculation
    const [selectedWorkIds, setSelectedWorkIds] = useState<string[]>([]);
    const [standingWorkId, setStandingWorkId] = useState<string | null>(null);
    const [openPopupTarget, setOpenPopupTarget] = useState<{ featureId: string | null; key: number }>({ featureId: null, key: 0 });
    const [isFieldAgroModalOpen, setIsFieldAgroModalOpen] = useState(false);
    const [isVehiclesModalOpen, setIsVehiclesModalOpen] = useState(false);
    const [isMaterialsModalOpen, setIsMaterialsModalOpen] = useState(false);

    // Day filter state synchronized with Universal Summary & Mission List
    const [dayFilter, setDayFilter] = useState<'today' | 'past' | 'future' | 'choose' | 'all'>('all');
    const [startDate, setStartDate] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]);
    const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);

    // Collapsible / Eye-hideable top sub-panels + Full left-panel toggle + Map Context Menu & Pop-up Registration
    const [isLeftPanelHidden, setIsLeftPanelHidden] = useState<boolean>(() => {
        try { return safeStorage.getItem('field_cmd_left_panel_hidden') === 'true'; } catch { return false; }
    });
    const [hiddenSubPanels, setHiddenSubPanels] = useState<Record<'economics' | 'standing', boolean>>(() => {
        try {
            const raw = safeStorage.getItem('field_cmd_hidden_subpanels');
            if (raw) return { economics: false, standing: false, ...JSON.parse(raw) };
        } catch {}
        return { economics: false, standing: false };
    });
    const [mapContextMenu, setMapContextMenu] = useState<MapContextMenuState | null>(null);
    const [quickPopupModal, setQuickPopupModal] = useState<{
        open: boolean;
        mode: 'work' | 'task' | 'note';
        coords?: { lat: number; lng: number };
    }>({ open: false, mode: 'work' });

    const toggleLeftPanelHidden = (nextVal?: boolean) => {
        setIsLeftPanelHidden(prev => {
            const next = typeof nextVal === 'boolean' ? nextVal : !prev;
            try { safeStorage.setItem('field_cmd_left_panel_hidden', String(next)); } catch {}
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
    }, [isLeftPanelHidden, terminalWidth, viewMode]);

    const setSubPanelHidden = (key: 'economics' | 'standing', hidden: boolean) => {
        setHiddenSubPanels(prev => {
            const next = { ...prev, [key]: hidden };
            try { safeStorage.setItem('field_cmd_hidden_subpanels', JSON.stringify(next)); } catch {}
            return next;
        });
    };

    const hiddenDockItems: HiddenPanelDescriptor[] = useMemo(() => {
        const list: HiddenPanelDescriptor[] = [];
        if (hiddenSubPanels.economics) {
            list.push({ id: 'economics', label: isKa ? 'ეკონომიკა & OPEX შეჯამება' : 'Economics & OPEX Summary' });
        }
        if (hiddenSubPanels.standing) {
            list.push({ id: 'standing', label: isKa ? 'მიმდინარე რეესტრი' : 'Active Standing Registry' });
        }
        return list;
    }, [hiddenSubPanels, isKa]);

    // Assignments filtered by time range
    const dateFilteredAssignments = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const seenIds = new Set<string>();
        return (systemProps.workAssignments || []).filter(w => {
            if (!isVisibleInWorkAndTasks(w)) return false;
            if (seenIds.has(w.id)) return false;
            seenIds.add(w.id);

            if (dayFilter === 'all') return true;

            const d = new Date(w.date);
            d.setHours(0, 0, 0, 0);

            if (isNaN(d.getTime())) return true;
            if (dayFilter === 'today') return d.getTime() === today.getTime();
            if (dayFilter === 'past') return d.getTime() < today.getTime();
            if (dayFilter === 'future') return d.getTime() > today.getTime();
            if (dayFilter === 'choose') {
                const start = new Date(startDate);
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                return d >= start && d <= end;
            }
            return true;
        });
    }, [systemProps.workAssignments, dayFilter, startDate, endDate]);

    // Compute aggregated financial and operational summary for selected registries
    const targetRegistries = useMemo(() => {
        if (selectedWorkIds.length > 0) {
            return dateFilteredAssignments.filter(w => selectedWorkIds.includes(w.id));
        }
        return dateFilteredAssignments;
    }, [dateFilteredAssignments, selectedWorkIds]);

    const standingWork = useMemo(() => {
        const assignments = systemProps.workAssignments || [];
        if (standingWorkId) {
            const found = assignments.find(w => w && w.id === standingWorkId);
            if (found) return found;
        }
        if (selectedWorkIds.length > 0) {
            const lastId = selectedWorkIds[selectedWorkIds.length - 1];
            const found = assignments.find(w => w && w.id === lastId);
            if (found) return found;
        }
        return dateFilteredAssignments[0] || null;
    }, [standingWorkId, selectedWorkIds, systemProps.workAssignments, dateFilteredAssignments]);

    const primarySelectedWork = standingWork;

    const aggregatedRegistryStats = useMemo(() => {
        let totalLabor = 0;
        let totalMaterial = 0;
        let totalVehiclesCost = 0;
        let totalHours = 0;
        const activeWorkerSet = new Set<string>();
        const employeesList = systemProps.employees || [];
        const inventoryList = systemProps.inventoryItems || [];

        (targetRegistries || []).forEach(w => {
            if (!w) return;
            // 1. Labor & Hours calculation
            let taskLabor = 0;
            let taskHours = 0;

            const laborCostNum = Number(w.totalLaborCost);
            if (Number.isFinite(laborCostNum) && laborCostNum >= 0 && typeof w.totalLaborCost === 'number') {
                // Explicit labor cost exists
                taskLabor = Math.max(0, laborCostNum);
                if (w.employeeHours && w.employeeHours.length > 0) {
                    w.employeeHours.forEach(eh => {
                        const h = Number(eh.hours) || 0;
                        taskHours += h;
                        if (h > 0 && eh.employeeId) activeWorkerSet.add(eh.employeeId);
                    });
                } else if (taskLabor > 0 && w.assignedEmployeeIds && w.assignedEmployeeIds.length > 0) {
                    w.assignedEmployeeIds.forEach(id => activeWorkerSet.add(id));
                }
            } else if (w.employeeHours && w.employeeHours.length > 0) {
                // Calculate strictly from recorded employee hours
                w.employeeHours.forEach(eh => {
                    const emp = employeesList.find(e => e.id === eh.employeeId);
                    const rate = Number(emp?.paymentRate) || 0;
                    const hours = Number(eh.hours) || 0;
                    taskHours += hours;
                    if (hours > 0) {
                        if (emp?.paymentType === 'daily') {
                            taskLabor += (hours / 8) * rate;
                        } else if (emp?.paymentType === 'salary' || emp?.paymentType === 'fixed') {
                            // Fixed monthly salaries do not add to hourly task labor
                        } else {
                            taskLabor += hours * rate;
                        }
                        if (eh.employeeId) activeWorkerSet.add(eh.employeeId);
                    }
                });
            } else {
                taskLabor = 0;
                taskHours = 0;
            }

            // 2. Material calculation
            let taskMaterial = 0;
            const matCostNum = Number(w.totalMaterialCost);
            if (Number.isFinite(matCostNum) && matCostNum >= 0 && typeof w.totalMaterialCost === 'number') {
                taskMaterial = Math.max(0, matCostNum);
            } else if (w.materialsUsed && w.materialsUsed.length > 0) {
                w.materialsUsed.forEach(m => {
                    const item = inventoryList.find(i => i.id === m.inventoryItemId);
                    const unitCost = Number((m as any).unitCost || (m as any).cost || item?.unitCost) || 0;
                    taskMaterial += (Number(m.quantity) || 0) * unitCost;
                });
            } else {
                taskMaterial = 0;
            }

            // 3. Vehicle & Machinery calculation
            let taskVehicles = 0;
            if (w.assignedVehicles && w.assignedVehicles.length > 0) {
                w.assignedVehicles.forEach(v => {
                    if (!v.isOwned) {
                        taskVehicles += (Number(v.usageHours) || 0) * (Number(v.hiredCost) || 0);
                    }
                });
            }

            // 4. Overall OPEX check for consistency:
            let taskOPEX = taskLabor + taskMaterial + taskVehicles;
            const totalCostNum = Number(w.totalCost);
            if (taskOPEX === 0 && Number.isFinite(totalCostNum) && totalCostNum > 0) {
                taskOPEX = totalCostNum;
                taskLabor = totalCostNum;
            }

            totalLabor += taskLabor;
            totalMaterial += taskMaterial;
            totalHours += taskHours;
            totalVehiclesCost += taskVehicles;
        });

        const totalOPEX = totalLabor + totalMaterial + totalVehiclesCost;

        return {
            count: targetRegistries.length,
            totalAvailable: dateFilteredAssignments.length,
            isSelectedOnly: selectedWorkIds.length > 0,
            totalLabor: Number.isFinite(totalLabor) ? totalLabor : 0,
            totalMaterial: Number.isFinite(totalMaterial) ? totalMaterial : 0,
            totalVehiclesCost: Number.isFinite(totalVehiclesCost) ? totalVehiclesCost : 0,
            totalOPEX: Number.isFinite(totalOPEX) ? totalOPEX : 0,
            totalHours: Number.isFinite(totalHours) ? totalHours : 0,
            activeWorkersCount: activeWorkerSet.size
        };
    }, [targetRegistries, dateFilteredAssignments, systemProps.employees, systemProps.inventoryItems, selectedWorkIds]);

    const handleExportRegistryExcel = () => {
        if (!targetRegistries.length) {
            toast.error(isKa ? "რეესტრის ჩანაწერები ვერ მოიძებნა" : "No registry items found to export");
            return;
        }
        const rows = targetRegistries.map(w => {
            const taskName = typeof w.workName === 'string' ? w.workName : (w.workName as any)?.title || 'Task';
            const workers = (w.assignedEmployeeIds || []).map(id => {
                const emp = (systemProps.employees || []).find(e => e.id === id);
                return emp ? emp.name : id;
            }).join(', ');

            let labor = w.totalLaborCost || 0;
            let hours = 0;
            if (!labor && w.employeeHours?.length) {
                w.employeeHours.forEach(eh => {
                    const emp = (systemProps.employees || []).find(e => e.id === eh.employeeId);
                    const rate = emp?.paymentRate || 10;
                    hours += eh.hours || 0;
                    labor += emp?.paymentType === 'daily' ? ((eh.hours || 0) / 8) * rate : (eh.hours || 0) * rate;
                });
            } else if (!labor && w.assignedEmployeeIds?.length) {
                w.assignedEmployeeIds.forEach(empId => {
                    const emp = (systemProps.employees || []).find(e => e.id === empId);
                    const rate = emp?.paymentRate || 10;
                    const h = w.plannedTime || 8;
                    hours += h;
                    labor += emp?.paymentType === 'daily' ? (h / 8) * rate : h * rate;
                });
            }

            let matCost = w.totalMaterialCost || 0;
            const materials = (w.materialsUsed || []).map(m => {
                const item = (systemProps.inventoryItems || []).find(i => i.id === m.inventoryItemId);
                return `${item?.name || 'Material'} (${m.quantity} ${m.unit || ''})`;
            }).join('; ');

            const opex = labor + matCost;

            return {
                [isKa ? 'დავალების დასახელება' : 'Task / Mission']: taskName,
                [isKa ? 'თარიღი' : 'Date']: new Date(w.date).toLocaleDateString(),
                [isKa ? 'სტატუსი' : 'Status']: (w.status || 'planned').toUpperCase(),
                [isKa ? 'მუშახელი' : 'Workers']: workers || 'None',
                [isKa ? 'სამუშაო საათები' : 'Hours']: Number(hours.toFixed(1)),
                [isKa ? 'ხელფასები (£)' : 'Salaries (£)']: Number(labor.toFixed(2)),
                [isKa ? 'მასალები' : 'Materials Used']: materials || 'None',
                [isKa ? 'მასალების ხარჯი (£)' : 'Material Cost (£)']: Number(matCost.toFixed(2)),
                [isKa ? 'სრული OPEX (£)' : 'Total OPEX (£)']: Number(opex.toFixed(2)),
                [isKa ? 'შენიშვნა' : 'Notes']: w.notes || ''
            };
        });

        exportToExcel(rows, `Registry_Economics_${new Date().toISOString().split('T')[0]}`, 'Registry_Economics');
        toast.success(isKa ? "რეესტრი წარმატებით ექსპორტირდა Excel-ში!" : "Registry economics successfully exported to Excel!");
    };

    const handleExportGoogleSheets = () => {
        if (!targetRegistries.length) {
            toast.error(isKa ? "რეესტრის ჩანაწერები ვერ მოიძებნა" : "No registry items found to export");
            return;
        }
        const rows = targetRegistries.map(w => {
            const taskName = typeof w.workName === 'string' ? w.workName : (w.workName as any)?.title || 'Task';
            const workers = (w.assignedEmployeeIds || []).map(id => {
                const emp = (systemProps.employees || []).find(e => e.id === id);
                return emp ? emp.name : id;
            }).join(', ');

            let labor = w.totalLaborCost || 0;
            let hours = 0;
            if (!labor && w.employeeHours?.length) {
                w.employeeHours.forEach(eh => {
                    const emp = (systemProps.employees || []).find(e => e.id === eh.employeeId);
                    const rate = emp?.paymentRate || 10;
                    hours += eh.hours || 0;
                    labor += emp?.paymentType === 'daily' ? ((eh.hours || 0) / 8) * rate : (eh.hours || 0) * rate;
                });
            } else if (!labor && w.assignedEmployeeIds?.length) {
                w.assignedEmployeeIds.forEach(empId => {
                    const emp = (systemProps.employees || []).find(e => e.id === empId);
                    const rate = emp?.paymentRate || 10;
                    const h = w.plannedTime || 8;
                    hours += h;
                    labor += emp?.paymentType === 'daily' ? (h / 8) * rate : h * rate;
                });
            }

            let matCost = w.totalMaterialCost || 0;
            const opex = labor + matCost;

            return {
                'Task / Mission': taskName,
                'Date': new Date(w.date).toLocaleDateString(),
                'Status': (w.status || 'planned').toUpperCase(),
                'Workers': workers || 'None',
                'Hours': Number(hours.toFixed(1)),
                'Salaries (£)': Number(labor.toFixed(2)),
                'Material Cost (£)': Number(matCost.toFixed(2)),
                'Total OPEX (£)': Number(opex.toFixed(2)),
                'Notes': w.notes || ''
            };
        });

        const copied = exportToGoogleSheetsClipboard(rows);
        if (copied) {
            toast.success(
                isKa 
                ? "მონაცემები დაკოპირდა ბუფერში! იხსნება Google Sheets..." 
                : "Registry copied to clipboard! Opening Google Sheets (Paste with Ctrl+V)...",
                {
                    action: {
                        label: isKa ? "Sheets გახსნა" : "Open Sheets",
                        onClick: () => window.open('https://sheets.new', '_blank')
                    },
                    duration: 6000
                }
            );
            window.open('https://sheets.new', '_blank');
        } else {
            exportToCsv(rows, `Registry_GoogleSheets_${new Date().toISOString().split('T')[0]}`);
            toast.info("Downloaded CSV ready for Google Sheets import");
        }
    };

    const handleExportCsv = () => {
        if (!targetRegistries.length) {
            toast.error(isKa ? "რეესტრის ჩანაწერები ვერ მოიძებნა" : "No registry items found to export");
            return;
        }
        const rows = targetRegistries.map(w => ({
            'Task': typeof w.workName === 'string' ? w.workName : (w.workName as any)?.title || 'Task',
            'Date': new Date(w.date).toLocaleDateString(),
            'Status': (w.status || 'planned').toUpperCase(),
            'Salaries (£)': Number((w.totalLaborCost || 0).toFixed(2)),
            'Material Cost (£)': Number((w.totalMaterialCost || 0).toFixed(2)),
            'Total OPEX (£)': Number(((w.totalLaborCost || 0) + (w.totalMaterialCost || 0)).toFixed(2))
        }));
        exportToCsv(rows, `Registry_Data_${new Date().toISOString().split('T')[0]}`);
        toast.success("CSV file downloaded successfully!");
    };


    const handleFeatureDrawn = (type: any, geometry: any) => {
        const safeGeom = parseSafeGeometry(geometry);
        if (safeGeom.length >= 3) {
            setPendingDrawnGeometry(safeGeom);
            setIsAreaLogModalOpen(true);
        } else if (safeGeom.length >= 2 && (type === 'line' || type === 'polyline')) {
            setPendingDrawnGeometry(safeGeom);
            setIsAreaLogModalOpen(true);
        } else {
            toast.error(isKa ? "გთხოვთ მონიშნოთ ვალიდური ფართობი (მინიმუმ 3 წერტილი)" : "Please draw a valid area boundary (at least 3 coordinates)");
        }
    };

    const handleSaveAreaLog = (newLog: OperationalLog, linkedWork?: WorkAssignment) => {
        systemProps.onSetOperationalLogs(prev => [...prev, newLog]);
        if (linkedWork) {
            const exists = systemProps.workAssignments.some(w => w.id === linkedWork.id);
            if (exists) {
                systemProps.onSetWorkAssignments(
                    systemProps.workAssignments.map(w => w.id === linkedWork.id ? linkedWork : w)
                );
            } else {
                systemProps.onSetWorkAssignments([...systemProps.workAssignments, linkedWork]);
            }
        }
        setPendingDrawnGeometry(null);
        setIsAreaLogModalOpen(false);
        setLoggingForAssignment(null);
        setActiveDrawingTool({ tool: null });
        toast.success(isKa ? "სამუშაო ფართობი და ლოგი წარმატებით შეინახა რუკაზე!" : "Operational area & log successfully saved to map!");
    };
    
    const handleLogOnMapRequest = (assignment: WorkAssignment) => {
        setLoggingForAssignment(assignment);
        setActiveDrawingTool({ tool: 'area', color: '#3b82f6', activeLayerId: 'operational-logs' });
        setViewMode('map');
        toast.info(isKa ? `დახაზეთ სამუშაო ზონა რუკაზე (${assignment.workName})` : `Draw work zone on the map for: ${assignment.workName}`);
    };
    
    const scrollRegistryCardIntoView = (workId: string) => {
        window.setTimeout(() => {
            const el = document.getElementById(`registry-card-${workId}`);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 80);
    };

    const handleOpLogClick = (log: OperationalLog, latlng: L.LatLng) => {
        if (!latlng || !Number.isFinite(latlng.lat) || !Number.isFinite(latlng.lng)) return;
        const validLogGeom = parseSafeGeometry(log.geometry);
        if (validLogGeom.length < 1) return;
        try {
            // Two-way sync: highlight & scroll matching Registry Entry when clicking a log polygon on map
            if (log.workAssignmentId) {
                const matchedWork = (systemProps.workAssignments || []).find(w => w.id === log.workAssignmentId);
                if (matchedWork) {
                    setStandingWorkId(matchedWork.id);
                    scrollRegistryCardIntoView(matchedWork.id);
                }
            }

            // High-performance Axis-Aligned Bounding Box calculation
            let logMinLat = Infinity, logMaxLat = -Infinity;
            let logMinLng = Infinity, logMaxLng = -Infinity;
            for (const p of validLogGeom) {
                if (p[0] < logMinLat) logMinLat = p[0];
                if (p[0] > logMaxLat) logMaxLat = p[0];
                if (p[1] < logMinLng) logMinLng = p[1];
                if (p[1] > logMaxLng) logMaxLng = p[1];
            }
        
            const trenchesInLog = plantationFeatures.filter(f => {
                if (f.type !== 'line' || (f as LinePlantationFeature).lineType !== 'row') return false;
                const geom = (f as LinePlantationFeature).geometry;
                if (!geom) return false;
                const validTrenchGeom = parseSafeGeometry(geom);
                if (validTrenchGeom.length < 1) return false;
                return validTrenchGeom.some((point: [number, number]) => {
                    const lat = point[0];
                    const lng = point[1];
                    return lat >= logMinLat && lat <= logMaxLat && lng >= logMinLng && lng <= logMaxLng;
                });
            }) as LinePlantationFeature[];
        
            const trenchIds = new Set(trenchesInLog.map(t => t.id));
            const cropsInLog = plantationFeatures.filter(f => 
                f.type === 'seedling' && f.parentId && trenchIds.has(f.parentId)
            ).length;
        
            setOpLogPopup({ log, latlng, trenchCount: trenchesInLog.length, cropCount: cropsInLog });
        } catch (e) {
            console.error("Failed to compute operational log details on click:", e);
        }
    };

    // Two-way sync: Map Feature Click -> Highlight & Scroll matching Registry Entry
    const handleMapFeatureSelected = (featureId: string | null) => {
        setHighlightedFeatureId(featureId);
        if (!featureId) return;
        const clickedFeat = plantationFeatures.find(f => f.id === featureId);
        const linkedTaskId = (clickedFeat as any)?.linkedTaskId;
        const isSectorFeat = isMapPlannerSector(clickedFeat, systemProps.workAssignments);

        const matchedWork = (systemProps.workAssignments || []).find(w => {
            if (linkedTaskId && w.id === linkedTaskId) return true;
            if (w.linkedFeatureId === featureId || w.checkpointId === featureId) return true;
            if (!isSectorFeat && w.sectorIds?.includes(featureId)) return true;
            return false;
        });

        if (matchedWork) {
            setStandingWorkId(matchedWork.id);
            scrollRegistryCardIntoView(matchedWork.id);
        }
    };

    // Two-way sync: Registry Entry Click -> Pan/Zoom Map & Open its Popup
    const handleSelectStandingWorkAndFocusMap = (workId: string) => {
        setStandingWorkId(workId);
        const work = (systemProps.workAssignments || []).find(w => w.id === workId);
        if (!work) return;

        // 1. Prefer matching PlantationFeature (Task Area polygon or Marker)
        const matchedFeature = plantationFeatures.find(f => {
            if (work.linkedFeatureId && f.id === work.linkedFeatureId) return true;
            if ((f as any).linkedTaskId && (f as any).linkedTaskId === work.id) return true;
            if (work.checkpointId && f.id === work.checkpointId) return true;
            if (isTaskAreaFeature(f, systemProps.workAssignments) && work.sectorIds?.includes(f.id)) return true;
            return false;
        });

        if (matchedFeature) {
            setOpLogPopup(null);
            setHighlightedFeatureId(matchedFeature.id);
            const pts = parseSafeGeometry(matchedFeature.geometry);
            if (pts.length >= 2) {
                mapProps.onSetFlyToBounds?.(pts);
            } else if (pts.length === 1) {
                mapProps.onSetFlyToBounds?.([
                    [pts[0][0] - 0.0008, pts[0][1] - 0.0008],
                    [pts[0][0] + 0.0008, pts[0][1] + 0.0008]
                ]);
            }
            setOpenPopupTarget({ featureId: matchedFeature.id, key: Date.now() });
            return;
        }

        // 2. Fallback to matching OperationalLog polygon on the map
        const matchedLog = (systemProps.operationalLogs || []).find(l => l.workAssignmentId === work.id);
        if (matchedLog) {
            const pts = parseSafeGeometry(matchedLog.geometry);
            if (pts.length >= 1) {
                if (pts.length >= 2) {
                    mapProps.onSetFlyToBounds?.(pts);
                } else {
                    mapProps.onSetFlyToBounds?.([
                        [pts[0][0] - 0.0008, pts[0][1] - 0.0008],
                        [pts[0][0] + 0.0008, pts[0][1] + 0.0008]
                    ]);
                }
                const avgLat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
                const avgLng = pts.reduce((s, p) => s + p[1], 0) / pts.length;
                window.setTimeout(() => {
                    handleOpLogClick(matchedLog, L.latLng(avgLat, avgLng));
                }, 220);
            }
        }
    };

    const handlePatchOpLog = (log: OperationalLog, patch: Partial<OperationalLog & WorkAssignment>) => {
        const nextLog: OperationalLog = { ...log, ...patch };
        systemProps.onSetOperationalLogs(prev => prev.map(l => l.id === log.id ? nextLog : l));
        setOpLogPopup(prev => prev && prev.log.id === log.id ? { ...prev, log: nextLog } : prev);

        if (log.workAssignmentId) {
            const existing = (systemProps.workAssignments || []).find(w => w.id === log.workAssignmentId);
            if (existing) {
                const workPatch: Partial<WorkAssignment> = {};
                if (patch.status !== undefined) workPatch.status = patch.status as any;
                if (patch.priority !== undefined) workPatch.priority = patch.priority as any;
                if (patch.isUrgent !== undefined) workPatch.isUrgent = patch.isUrgent;
                if (patch.color !== undefined) workPatch.color = patch.color;
                if (patch.taskCategory !== undefined) workPatch.taskCategory = patch.taskCategory;
                systemProps.onSetWorkAssignments(
                    systemProps.workAssignments.map(w => w.id === existing.id ? { ...w, ...workPatch } : w)
                );
                if (existing.linkedFeatureId) {
                    const feat = plantationFeatures.find(f => f.id === existing.linkedFeatureId);
                    if (feat) {
                        mapProps.onUpdateFeature?.({ ...feat, ...workPatch, customColor: patch.color ?? (feat as any).customColor } as any);
                    }
                }
            }
        }
    };

    const workAssignmentForLog = opLogPopup ? (systemProps.workAssignments || []).find(w => w && w.id === opLogPopup.log.workAssignmentId) : null;

    const handleVoiceAnalysis = async () => {
        const assignments = systemProps.workAssignments || [];
        const prompt = `Analyze the current field command and work assignments. Here are the assignments: ${JSON.stringify(assignments)}. 
        Provide a status report on fleet orchestration and personnel allocation. Suggest any improvements for efficiency.`;
        
        await handleSendCommand(prompt, {
            workAssignments: assignments,
            onAddTask: (suggestion: string) => {
                const newTask: WorkAssignment = {
                    id: `work-${Date.now()}`,
                    workName: suggestion,
                    date: new Date().toISOString(),
                    status: 'planned',
                    assignedEmployeeIds: [],
                    notes: 'AI Suggested Command',
                    source: 'tasks',
                    complexity: 'solo',
                    plannedTime: 1,
                    employeeHours: [],
                    sectorIds: [],
                    taskType: 'Other'
                };
                systemProps.onSetWorkAssignments([...assignments, newTask]);
                toast.success("AI added a new command to your field terminal");
            }
        });
    };

    const openVehiclesForActiveWork = () => {
        if (standingWork) {
            setIsVehiclesModalOpen(true);
        } else if (systemProps.workAssignments && systemProps.workAssignments.length > 0) {
            setStandingWorkId(systemProps.workAssignments[0].id);
            setIsVehiclesModalOpen(true);
        } else {
            const newWork: WorkAssignment = {
                id: `work-reg-${Date.now()}`,
                workName: isKa ? 'მიმდინარე საველე ოპერაცია' : 'Active Field Operation',
                date: new Date().toISOString().split('T')[0],
                status: 'in-progress',
                taskType: 'Other',
                employeeHours: [],
                sectorIds: [],
                assignedEmployeeIds: [],
                assignedVehicles: [],
                materialsUsed: []
            };
            systemProps.onSetWorkAssignments([newWork, ...(systemProps.workAssignments || [])]);
            setStandingWorkId(newWork.id);
            setIsVehiclesModalOpen(true);
            toast.success(isKa ? 'ახალი რეესტრი შეიქმნა ავტომობილებისთვის' : 'Active registry initialized for vehicles');
        }
    };

    const openMaterialsForActiveWork = () => {
        if (standingWork) {
            setIsMaterialsModalOpen(true);
        } else if (systemProps.workAssignments && systemProps.workAssignments.length > 0) {
            setStandingWorkId(systemProps.workAssignments[0].id);
            setIsMaterialsModalOpen(true);
        } else {
            const newWork: WorkAssignment = {
                id: `work-reg-${Date.now()}`,
                workName: isKa ? 'მიმდინარე საველე ოპერაცია' : 'Active Field Operation',
                date: new Date().toISOString().split('T')[0],
                status: 'in-progress',
                taskType: 'Other',
                employeeHours: [],
                sectorIds: [],
                assignedEmployeeIds: [],
                assignedVehicles: [],
                materialsUsed: []
            };
            systemProps.onSetWorkAssignments([newWork, ...(systemProps.workAssignments || [])]);
            setStandingWorkId(newWork.id);
            setIsMaterialsModalOpen(true);
            toast.success(isKa ? 'ახალი რეესტრი შეიქმნა მასალებისთვის' : 'Active registry initialized for materials');
        }
    };

    const fieldMapContextItems: MapContextMenuItem[] = useMemo(() => {
        const coords = mapContextMenu?.coordinates;
        return [
            {
                id: 'field_add_registry_popup',
                label: isKa ? 'ახალი რეესტრი / სამუშაო (Pop-up)' : 'New Registry / Work (Pop-up)',
                description: isKa ? 'დაამატებს სამუშაოს ამ GPS წერტილზე' : 'Creates work registry at clicked GPS',
                icon: <Briefcase className="w-4 h-4 text-amber-600" />,
                onClick: () => setQuickPopupModal({ open: true, mode: 'work', coords })
            },
            {
                id: 'field_add_task_popup',
                label: isKa ? 'ახალი დავალება აქ' : 'Register Task Here',
                icon: <Calendar className="w-4 h-4 text-blue-600" />,
                onClick: () => setQuickPopupModal({ open: true, mode: 'task', coords })
            },
            {
                id: 'field_add_note_popup',
                label: isKa ? 'საველე შენიშვნა აქ' : 'Add Field Note Here',
                icon: <FileText className="w-4 h-4 text-emerald-600" />,
                onClick: () => setQuickPopupModal({ open: true, mode: 'note', coords })
            },
            {
                id: 'field_qr_scanner',
                label: isKa ? 'QR სკანერი (მუშები / მასალები)' : 'QR Scanner (Workers / Materials)',
                icon: <ScanLine className="w-4 h-4 text-emerald-700" />,
                onClick: () => setIsScannerOpen(true)
            },
            {
                id: 'field_add_vehicles',
                label: isKa ? 'ავტომობილების დამატება' : 'Add Vehicles & Fleet',
                icon: <Truck className="w-4 h-4 text-emerald-600" />,
                onClick: openVehiclesForActiveWork
            },
            {
                id: 'field_add_materials',
                label: isKa ? 'მასალების დამატება' : 'Add Materials & Stock',
                icon: <Package className="w-4 h-4 text-amber-600" />,
                onClick: openMaterialsForActiveWork
            },
            {
                id: 'field_draw_zone',
                label: isKa ? 'სამუშაო ზონის დახაზვა რუკაზე' : 'Draw Operational Work Zone',
                icon: <PenTool className="w-4 h-4 text-indigo-600" />,
                onClick: () => {
                    setActiveDrawingTool({ tool: 'area', color: '#3b82f6', activeLayerId: 'operational-logs' });
                    toast.info(isKa ? 'დახაზეთ სამუშაო ფართობი რუკაზე' : 'Draw work area polygon on map');
                }
            },
            {
                id: 'field_toggle_panel',
                label: isDesktop
                    ? (isLeftPanelHidden ? (isKa ? 'მარცხენა პანელის ჩვენება' : 'Show Left Panel') : (isKa ? 'მარცხენა პანელის დამალვა' : 'Hide Left Panel'))
                    : (isKa ? 'რეესტრების პანელზე დაბრუნება' : 'Back to Registry Panel'),
                icon: isLeftPanelHidden ? <PanelLeftOpen className="w-4 h-4 text-emerald-600" /> : <PanelLeftClose className="w-4 h-4 text-slate-600" />,
                onClick: () => {
                    if (isDesktop) toggleLeftPanelHidden();
                    else setViewMode('panel');
                }
            },
            ...(hiddenDockItems.length > 0
                ? [
                      {
                          id: 'field_restore_subpanels',
                          label: isKa ? `დამალული პანელების ჩვენება (${hiddenDockItems.length})` : `Restore Hidden Panels (${hiddenDockItems.length})`,
                          icon: <Eye className="w-4 h-4 text-indigo-600" />,
                          onClick: () => {
                              const reset = { economics: false, standing: false };
                              setHiddenSubPanels(reset);
                              try { safeStorage.setItem('field_cmd_hidden_subpanels', JSON.stringify(reset)); } catch {}
                              if (isDesktop && isLeftPanelHidden) toggleLeftPanelHidden(false);
                          }
                      }
                  ]
                : []),
            {
                id: 'field_copy_gps',
                label: isKa ? 'GPS კოორდინატის კოპირება' : 'Copy GPS Coordinates',
                icon: <Copy className="w-4 h-4 text-slate-500" />,
                onClick: () => {
                    if (!coords) return;
                    navigator.clipboard?.writeText(`${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
                    toast.success(isKa ? 'კოორდინატი დაკოპირდა' : 'Coordinates copied');
                }
            }
        ];
    }, [mapContextMenu, isKa, isDesktop, isLeftPanelHidden, hiddenDockItems.length, standingWork, systemProps.workAssignments]);

    return (
        <main className="flex-1 flex flex-col lg:flex-row overflow-hidden h-full w-full bg-[#f8fafc] relative">
            {/* Panel View - side-by-side on PC (hideable), toggle on mobile/tablet */}
            {((isDesktop && !isLeftPanelHidden) || (!isDesktop && viewMode === 'panel')) && (
                <div
                    className={`h-full flex flex-col bg-white overflow-hidden flex-shrink-0 ${isDesktop ? 'border-r border-slate-200 shadow-xs' : 'w-full flex-1'}`}
                    style={{ width: isDesktop ? `${terminalWidth}px` : undefined }}
                >
                    {/* Slim Unfrozen Header Bar */}
                    <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0 z-20">
                        <div className="flex flex-col min-w-0">
                            <h1 className="text-base sm:text-lg font-bold text-[#3b36db] tracking-tight truncate leading-tight">
                                {isKa ? 'ველი ბრძანება' : 'Field Command'}
                            </h1>
                            <p className="text-[10px] font-medium text-slate-400 truncate">
                                {isKa ? 'პერსონალისა და ფლოტის ტერმინალი' : 'Personnel & Fleet Terminal'}
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            {/* Quick Register New Work Pop-up */}
                            <button
                                type="button"
                                onClick={() => setQuickPopupModal({ open: true, mode: 'work' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                title={isKa ? 'ახალი რეესტრის / სამუშაოს დამატება' : 'Add New Work Registry'}
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">{isKa ? 'დამატება' : 'Add'}</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    if (standingWork) {
                                        setSelectedWorkForYieldModal(standingWork);
                                    } else {
                                        toast.info(isKa ? 'რეესტრი არ არის არჩეული' : 'No registry selected');
                                    }
                                }}
                                className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                title={isKa ? 'არჩეული რეესტრის გახსნა' : 'Open Selected Registry Details'}
                            >
                                <ClipboardDocumentIcon className="w-3.5 h-3.5" />
                                <span>{isKa ? 'რეესტრი' : 'Registry'}</span>
                            </button>

                            {/* Map switcher toggle button (Tablet & Mobile only) */}
                            <button
                                type="button"
                                onClick={() => setViewMode('map')}
                                className="lg:hidden px-2.5 py-1.5 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                title={isKa ? 'მხოლოდ რუკის ჩვენება' : 'Switch to Map View'}
                            >
                                <MapLucide className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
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
                        onRestorePanel={(id) => setSubPanelHidden(id as 'economics' | 'standing', false)}
                        onRestoreAll={() => {
                            const reset = { economics: false, standing: false };
                            setHiddenSubPanels(reset);
                            try { safeStorage.setItem('field_cmd_hidden_subpanels', JSON.stringify(reset)); } catch {}
                        }}
                        isKa={isKa}
                    />

                    {/* SINGLE SCROLLABLE BODY (Unfrozen top panels + Registry Records List) */}
                    <div className="flex-1 overflow-y-auto min-h-0 custom-scrollbar p-4 space-y-4">
                        {/* Sub-Panel 1: Universal Registry Economic & OPEX Summary (individually hideable via Eye icon) */}
                        {!hiddenSubPanels.economics && (
                        <div className="bg-[#0f172a] text-white p-4 sm:p-5 rounded-2xl border border-slate-800 shadow-lg relative overflow-hidden">
                            {/* Header with Title, Selection Reset/SelectAll & Eye Hide Button */}
                            <div className="flex items-center justify-between gap-2 mb-3">
                                <div className="flex items-center gap-2 min-w-0">
                                    <div className="h-7 w-7 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
                                        <Calculator className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <h4 className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-200 truncate">
                                            {isKa ? "რეესტრის ეკონომიკა & OPEX შეჯამება" : "Registry Economics & OPEX Summary"}
                                        </h4>
                                        <p className="text-[9px] font-medium text-slate-400 truncate tabular-nums">
                                            {aggregatedRegistryStats.isSelectedOnly 
                                                ? (isKa ? `არჩეულია: ${aggregatedRegistryStats.count} / ${aggregatedRegistryStats.totalAvailable} რეესტრი` : `Selected: ${aggregatedRegistryStats.count} of ${aggregatedRegistryStats.totalAvailable} Registries`)
                                                : (isKa ? `ყველა რეესტრი (${aggregatedRegistryStats.count} ჩანაწერი)` : `All Active Registries (${aggregatedRegistryStats.count} in view)`)
                                            }
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    {selectedWorkIds.length > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedWorkIds([])}
                                            className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-slate-300 rounded-lg text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                                            title="Clear Selection"
                                        >
                                            {isKa ? "გასუფთავება" : "Clear"}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedWorkIds(dateFilteredAssignments.map(w => w.id))}
                                            className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-indigo-300 rounded-lg text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                                            title="Select All in Current Filter"
                                        >
                                            {isKa ? "ყველას მონიშვნა" : "Select All"}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setSubPanelHidden('economics', true)}
                                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
                                        title={isKa ? 'OPEX პანელის დამალვა' : 'Hide OPEX summary panel'}
                                    >
                                        <EyeOff className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>

                            {/* Day Filter Controls (Merged from Economic Snapshot) */}
                            <div className="mb-3 space-y-2">
                                <div className="flex bg-white/10 p-1 rounded-xl">
                                    <button onClick={() => setDayFilter('all')} className={`flex-1 py-1 text-[8px] font-black uppercase rounded-lg transition-all ${dayFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-white'}`}>All</button>
                                    <button onClick={() => setDayFilter('past')} className={`flex-1 py-1 text-[8px] font-black uppercase rounded-lg transition-all ${dayFilter === 'past' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-white'}`}>Past</button>
                                    <button onClick={() => setDayFilter('today')} className={`flex-1 py-1 text-[8px] font-black uppercase rounded-lg transition-all ${dayFilter === 'today' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-white'}`}>Today</button>
                                    <button onClick={() => setDayFilter('future')} className={`flex-1 py-1 text-[8px] font-black uppercase rounded-lg transition-all ${dayFilter === 'future' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-white'}`}>Future</button>
                                    <button onClick={() => setDayFilter('choose')} className={`flex-1 py-1 text-[8px] font-black uppercase rounded-lg transition-all ${dayFilter === 'choose' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-white'}`}>Custom</button>
                                </div>

                                {dayFilter === 'choose' && (
                                    <div className="flex items-center gap-2 bg-white/5 p-2 rounded-xl border border-white/10">
                                        <input 
                                            type="date" 
                                            value={startDate} 
                                            onChange={e => setStartDate(e.target.value)} 
                                            className="bg-transparent text-[9.5px] font-black text-blue-400 outline-none uppercase tracking-widest w-full"
                                        />
                                        <span className="text-slate-500 text-[9px] font-bold uppercase">to</span>
                                        <input 
                                            type="date" 
                                            value={endDate} 
                                            onChange={e => setEndDate(e.target.value)} 
                                            className="bg-transparent text-[9.5px] font-black text-blue-400 outline-none uppercase tracking-widest w-full"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Metrics Bento Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-3">
                                <div className="bg-white/5 border border-white/10 p-2.5 rounded-xl">
                                    <p className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                        <BriefcaseIcon className="w-3 h-3 text-indigo-400" />
                                        {isKa ? "მისიები" : "Missions"}
                                    </p>
                                    <p className="text-lg sm:text-xl font-black text-white italic tracking-tight">
                                        {aggregatedRegistryStats.count}
                                    </p>
                                    <span className="text-[7.5px] font-medium text-slate-400">
                                        {aggregatedRegistryStats.totalAvailable} in view
                                    </span>
                                </div>

                                <div className="bg-white/5 border border-white/10 p-2.5 rounded-xl">
                                    <p className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                        <DollarSign className="w-3 h-3 text-emerald-400" />
                                        {isKa ? "ხელფასები" : "Salaries"}
                                    </p>
                                    <p className="text-lg sm:text-xl font-black text-emerald-400 italic tracking-tight">
                                        £{aggregatedRegistryStats.totalLabor.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                    </p>
                                    <span className="text-[7.5px] font-medium text-slate-400">
                                        {aggregatedRegistryStats.activeWorkersCount} {isKa ? "მუშახელი" : "workers"}
                                    </span>
                                </div>

                                <div className="bg-white/5 border border-white/10 p-2.5 rounded-xl">
                                    <p className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                        <Layers className="w-3 h-3 text-amber-400" />
                                        {isKa ? "მასალები" : "Materials"}
                                    </p>
                                    <p className="text-lg sm:text-xl font-black text-amber-300 italic tracking-tight">
                                        £{aggregatedRegistryStats.totalMaterial.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                    </p>
                                    <span className="text-[7.5px] font-medium text-slate-400">
                                        {isKa ? "ინპუტები" : "Agro-inputs"}
                                    </span>
                                </div>

                                <div className="bg-white/5 border border-white/10 p-2.5 rounded-xl col-span-2 sm:col-span-2">
                                    <p className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                        <Sparkles className="w-3 h-3 text-indigo-400" />
                                        {isKa ? "სრული OPEX (Burn)" : "Total OPEX Burn"}
                                    </p>
                                    <p className="text-xl sm:text-2xl font-black text-white italic tracking-tight">
                                        £{aggregatedRegistryStats.totalOPEX.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                    </p>
                                    <span className="text-[7.5px] font-medium text-slate-400">
                                        {isKa ? "ხელფასი + მასალები" : "Salaries + Materials"}
                                    </span>
                                </div>

                                <div className="bg-white/5 border border-white/10 p-2.5 rounded-xl">
                                    <p className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-blue-400" />
                                        {isKa ? "საათები" : "Logged Hours"}
                                    </p>
                                    <p className="text-lg sm:text-xl font-black text-blue-300 italic tracking-tight">
                                        {aggregatedRegistryStats.totalHours.toFixed(1)}h
                                    </p>
                                    <span className="text-[7.5px] font-medium text-slate-400">
                                        {isKa ? "დრო" : "Recorded"}
                                    </span>
                                </div>
                            </div>

                            {/* Export Toolbar */}
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleExportRegistryExcel}
                                    className="flex-1 py-1.5 px-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[8.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 shadow-sm transition-all active:scale-95 cursor-pointer"
                                    title={isKa ? "ექსპორტი Excel-ში (.xls)" : "Export to Excel (.xls)"}
                                >
                                    <FileSpreadsheet className="w-3 h-3" />
                                    <span>Excel (.xls)</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleExportGoogleSheets}
                                    className="flex-1 py-1.5 px-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[8.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 shadow-sm transition-all active:scale-95 cursor-pointer"
                                    title={isKa ? "Google Sheets-ში გახსნა / კოპირება" : "Copy & Open in Google Sheets"}
                                >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>Google Sheets</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleExportCsv}
                                    className="py-1.5 px-2 bg-white/10 hover:bg-white/20 text-slate-300 rounded-xl text-[8.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                                    title={isKa ? "CSV ჩამოტვირთვა" : "Download CSV"}
                                >
                                    <Download className="w-3 h-3" />
                                    <span>CSV</span>
                                </button>
                            </div>
                        </div>
                        )}

                        {/* Sub-Panel 2: ACTIVE STANDING REGISTRY INSPECTION BAR (individually hideable via Eye icon) */}
                        {!hiddenSubPanels.standing && (
                        <div className="bg-gradient-to-r from-indigo-50/95 via-blue-50/80 to-slate-50 border border-indigo-200/90 rounded-2xl p-3 sm:p-3.5 shadow-sm space-y-2.5">
                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-indigo-100/80">
                                <span className="text-[10px] font-bold text-indigo-900 uppercase tracking-wider">
                                    {isKa ? "მიმდინარე რეესტრი" : "Active Standing Registry"}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setSubPanelHidden('standing', true)}
                                    className="p-1 rounded-lg text-indigo-400 hover:text-indigo-800 hover:bg-indigo-100/80 transition-colors cursor-pointer"
                                    title={isKa ? 'ამ პანელის დამალვა' : 'Hide active registry panel'}
                                >
                                    <EyeOff className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm shadow-indigo-300">
                                        <ClipboardDocumentIcon className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                            <p className="text-[8.5px] font-black uppercase tracking-wider text-indigo-900">
                                                {isKa ? "მიმდინარე რეესტრი" : "Active Standing Registry"}
                                            </p>
                                            {standingWork && (
                                                <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md ${
                                                    standingWork.status === 'completed' ? 'bg-emerald-100 text-emerald-800' :
                                                    standingWork.status === 'in-progress' ? 'bg-blue-100 text-blue-800' :
                                                    'bg-slate-200 text-slate-700'
                                                }`}>
                                                    {standingWork.status}
                                                </span>
                                            )}
                                            {standingWork?.date && (
                                                <span className="text-[8px] font-mono font-bold text-slate-500">
                                                    {new Date(standingWork.date).toLocaleDateString()}
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs sm:text-sm font-black text-slate-900 truncate uppercase tracking-tight">
                                            {standingWork ? (
                                                typeof standingWork.workName === 'string' 
                                                    ? standingWork.workName 
                                                    : (standingWork.workName as any)?.title || 'Registry Entry'
                                            ) : (
                                                isKa ? "მონიშნეთ ან დააწკაპუნეთ რეესტრზე ქვემოთ" : "Select or click a registry entry below"
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setIsScannerOpen(true)}
                                        className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[9.5px] font-black uppercase tracking-wider shadow-sm flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                                        title={isKa ? "QR სკანერი (მუშები / მასალები)" : "QR Scanner (Workers / Materials)"}
                                    >
                                        <ScanLine size={13} className="text-emerald-400" />
                                        <span>{isKa ? "QR სკანერი" : "Scan QR"}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (standingWork) {
                                                setSelectedWorkForYieldModal(standingWork);
                                            } else {
                                                toast.info(isKa ? "რეესტრი არ არის არჩეული" : "No registry selected");
                                            }
                                        }}
                                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-[9.5px] font-black uppercase tracking-wider shadow-sm flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                                        title={isKa ? "არჩეული რეესტრის გახსნა" : "Open Registry Details"}
                                    >
                                        <ChevronRightIcon className="h-3.5 w-3.5" />
                                        <span>{isKa ? "რეესტრის გახსნა" : "Registry Details"}</span>
                                    </button>
                                </div>
                            </div>

                            {/* "Add Vehicles" & "Add Materials" Option (matches Harvest Live Monitoring bar) */}
                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-indigo-100/80">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (standingWork) {
                                            setIsVehiclesModalOpen(true);
                                        } else if (systemProps.workAssignments && systemProps.workAssignments.length > 0) {
                                            const firstWork = systemProps.workAssignments[0];
                                            setStandingWorkId(firstWork.id);
                                            setIsVehiclesModalOpen(true);
                                        } else {
                                            const newWork: WorkAssignment = {
                                                id: `work-reg-${Date.now()}`,
                                                workName: isKa ? 'მიმდინარე საველე ოპერაცია' : 'Active Field Operation',
                                                date: new Date().toISOString().split('T')[0],
                                                status: 'in-progress',
                                                taskType: 'Other',
                                                employeeHours: [],
                                                sectorIds: [],
                                                assignedEmployeeIds: [],
                                                assignedVehicles: [],
                                                materialsUsed: []
                                            };
                                            systemProps.onSetWorkAssignments([newWork, ...(systemProps.workAssignments || [])]);
                                            setStandingWorkId(newWork.id);
                                            setIsVehiclesModalOpen(true);
                                            toast.success(isKa ? "ახალი რეესტრი შეიქმნა ავტომობილებისთვის" : "Active registry initialized for vehicles");
                                        }
                                    }}
                                    className="bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-800 py-2.5 px-3 rounded-xl text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs group cursor-pointer active:scale-95"
                                    title={isKa ? "ავტომობილების და ტექნიკის დამატება" : "Add Vehicles & Machinery"}
                                >
                                    <span className="text-sm group-hover:scale-110 transition-transform">🚜</span>
                                    <span className="truncate">{isKa ? "ავტომობილების დამატება" : "Add Vehicles"}</span>
                                    {standingWork && (standingWork.assignedVehicles?.length || 0) > 0 && (
                                        <span className="ml-0.5 px-1.5 py-0.5 bg-emerald-200 text-emerald-900 rounded-md text-[9px] font-mono font-bold">
                                            {standingWork.assignedVehicles?.length}
                                        </span>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        if (standingWork) {
                                            setIsMaterialsModalOpen(true);
                                        } else if (systemProps.workAssignments && systemProps.workAssignments.length > 0) {
                                            const firstWork = systemProps.workAssignments[0];
                                            setStandingWorkId(firstWork.id);
                                            setIsMaterialsModalOpen(true);
                                        } else {
                                            const newWork: WorkAssignment = {
                                                id: `work-reg-${Date.now()}`,
                                                workName: isKa ? 'მიმდინარე საველე ოპერაცია' : 'Active Field Operation',
                                                date: new Date().toISOString().split('T')[0],
                                                status: 'in-progress',
                                                taskType: 'Other',
                                                employeeHours: [],
                                                sectorIds: [],
                                                assignedEmployeeIds: [],
                                                assignedVehicles: [],
                                                materialsUsed: []
                                            };
                                            systemProps.onSetWorkAssignments([newWork, ...(systemProps.workAssignments || [])]);
                                            setStandingWorkId(newWork.id);
                                            setIsMaterialsModalOpen(true);
                                            toast.success(isKa ? "ახალი რეესტრი შეიქმნა მასალებისთვის" : "Active registry initialized for materials");
                                        }
                                    }}
                                    className="bg-amber-50 border border-amber-200 hover:bg-amber-100 active:bg-amber-200 text-amber-800 py-2.5 px-3 rounded-xl text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-2xs group cursor-pointer active:scale-95"
                                    title={isKa ? "საწყობიდან მასალების ჩამოწერა / დამატება" : "Add Materials & Stock"}
                                >
                                    <span className="text-sm group-hover:scale-110 transition-transform">📦</span>
                                    <span className="truncate">{isKa ? "მასალების დამატება" : "Add Materials"}</span>
                                    {standingWork && (standingWork.materialsUsed?.length || 0) > 0 && (
                                        <span className="ml-0.5 px-1.5 py-0.5 bg-amber-200 text-amber-900 rounded-md text-[9px] font-mono font-bold">
                                            {standingWork.materialsUsed?.length}
                                        </span>
                                    )}
                                </button>
                            </div>
                        </div>
                        )}

                        {/* Missions & Registry Records List (scrolls seamlessly with top panels!) */}
                        <SystemManagementPlanner 
                            {...systemProps} 
                            onSetHighlightedFeatureId={setHighlightedFeatureId} 
                            onLogOnMapRequest={handleLogOnMapRequest}
                            selectedWorkIds={selectedWorkIds}
                            onToggleSelectWork={(id) => {
                                setSelectedWorkIds(prev => 
                                    prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
                                );
                            }}
                            standingWorkId={standingWorkId || standingWork?.id || null}
                            onSelectStandingWork={handleSelectStandingWorkAndFocusMap}
                            onOpenRegistryModal={(work) => setSelectedWorkForYieldModal(work)}
                            dayFilter={dayFilter}
                            onSetDayFilter={setDayFilter}
                            startDate={startDate}
                            onSetStartDate={setStartDate}
                            endDate={endDate}
                            onSetEndDate={setEndDate}
                        />
                    </div>
                </div>
            )}
            
            <QrScannerModal 
                isOpen={isScannerOpen} 
                onClose={() => setIsScannerOpen(false)} 
                mockEmployees={systemProps.employees}
                inventoryItems={getConsumableInventoryItems(systemProps.inventoryItems)}
                initialCategory="auto"
                title={isKa ? "სამუშაო რეესტრის QR სკანერი" : "Work Registry QR Scanner"}
                description={isKa ? "დაასკანერეთ მუშაკის ID ბარათი ან მასალის QR/შტრიხკოდი" : "Scan worker badge or material barcode"}
                onScan={(result, cat, parsedData) => {
                    const code = String(result).trim();
                    const consumableInventory = getConsumableInventoryItems(systemProps.inventoryItems);
                    const parsed = parsedData || parseUniversalScan(code, systemProps.employees, consumableInventory, 'auto');

                    // 1. Worker Identification
                    if (parsed.detectedType === 'worker' || parsed.employee) {
                        const emp = parsed.employee || findMatchingEmployee(systemProps.employees, code) || systemProps.employees.find(e => e.id === code || e.barcode === code || e.idNumber === code);
                        if (emp) {
                            let targetWork = standingWork;
                            if (!targetWork) {
                                targetWork = {
                                    id: `work-reg-${Date.now()}`,
                                    workName: isKa ? 'მიმდინარე საველე ოპერაცია' : 'Active Field Operation',
                                    date: new Date().toISOString().split('T')[0],
                                    status: 'in-progress',
                                    taskType: 'Other',
                                    employeeHours: [{ employeeId: emp.id, hours: 8 }],
                                    sectorIds: [],
                                    assignedEmployeeIds: [emp.id],
                                    assignedVehicles: [],
                                    materialsUsed: []
                                };
                                systemProps.onSetWorkAssignments([targetWork, ...systemProps.workAssignments]);
                                setStandingWorkId(targetWork.id);
                            } else {
                                const alreadyAssigned = (targetWork.assignedEmployeeIds || []).includes(emp.id);
                                if (!alreadyAssigned) {
                                    const updated: WorkAssignment = {
                                        ...targetWork,
                                        assignedEmployeeIds: [...(targetWork.assignedEmployeeIds || []), emp.id],
                                        employeeHours: [...(targetWork.employeeHours || []), { employeeId: emp.id, hours: 8 }]
                                    };
                                    systemProps.onSetWorkAssignments(
                                        systemProps.workAssignments.map(w => w.id === targetWork.id ? updated : w)
                                    );
                                }
                            }
                            toast.success(isKa ? `✓ მუშაკი ${emp.name} დაემატა რეესტრში!` : `✓ Worker ${emp.name} assigned to registry!`);
                            return;
                        }
                    }

                    // 2. Material Identification (strictly operational consumables — never harvested produce)
                    if (parsed.detectedType === 'material' || parsed.material) {
                        const mat = parsed.material?.item || consumableInventory.find(i => 
                            i.id === code || (i as any).sku === code || (i as any).barcode === code
                        );
                        if (mat) {
                            const qty = parsed.material?.quantity || 1;
                            let targetWork = standingWork;
                            if (!targetWork) {
                                targetWork = {
                                    id: `work-reg-${Date.now()}`,
                                    workName: isKa ? 'მიმდინარე საველე ოპერაცია' : 'Active Field Operation',
                                    date: new Date().toISOString().split('T')[0],
                                    status: 'in-progress',
                                    taskType: 'Other',
                                    employeeHours: [],
                                    sectorIds: [],
                                    assignedEmployeeIds: [],
                                    assignedVehicles: [],
                                    materialsUsed: [{ inventoryItemId: mat.id, quantity: qty }]
                                };
                                systemProps.onSetWorkAssignments([targetWork, ...systemProps.workAssignments]);
                                setStandingWorkId(targetWork.id);
                            } else {
                                const existingIdx = (targetWork.materialsUsed || []).findIndex(m => m.inventoryItemId === mat.id);
                                const updatedMaterials = (targetWork.materialsUsed || []).map(m => ({ ...m }));
                                if (existingIdx >= 0) {
                                    updatedMaterials[existingIdx] = {
                                        ...updatedMaterials[existingIdx],
                                        quantity: (Number(updatedMaterials[existingIdx].quantity) || 0) + qty
                                    };
                                } else {
                                    updatedMaterials.push({ inventoryItemId: mat.id, quantity: qty });
                                }
                                const updated: WorkAssignment = { ...targetWork, materialsUsed: updatedMaterials };
                                systemProps.onSetWorkAssignments(
                                    systemProps.workAssignments.map(w => w.id === targetWork.id ? updated : w)
                                );
                            }
                            toast.success(isKa ? `✓ მასალა ${mat.name} (${qty}) დაემატა რეესტრში!` : `✓ Material ${mat.name} (${qty}) added to registry!`);
                            return;
                        }
                    }

                    toast.warning(isKa ? `კოდი ვერ მოიძებნა: ${code}` : `Unrecognized code: ${code}`);
                }}
            />

            {/* Resizable Divider on PC Desktop (only when left panel is visible) */}
            {!isLeftPanelHidden && (
                <ResizableDivider
                    direction="horizontal"
                    currentSize={terminalWidth}
                    onResize={setTerminalWidth}
                    minSize={320}
                    maxSize={typeof window !== 'undefined' ? Math.max(window.innerWidth - 300, 750) : 850}
                    storageKey="tasks_terminal_width"
                    isKa={isKa}
                    className="hidden lg:flex"
                />
            )}

            {/* Map Area - side-by-side on PC (or full screen if panel hidden), full toggle on mobile/tablet */}
            {(isDesktop || viewMode === 'map') && (
                <div className="w-full lg:w-auto h-full flex-1 flex flex-col relative overflow-hidden bg-slate-200 min-w-0">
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

                    {/* Floating Return to Panel Button when in Map View (Mobile / Tablet only) */}
                    <div className="lg:hidden absolute top-4 left-4 z-[1005]">
                        <button
                            type="button"
                            onClick={() => setViewMode('panel')}
                            className="px-4 py-2.5 bg-slate-900/95 hover:bg-black text-white rounded-2xl shadow-2xl flex items-center gap-2 border border-slate-700/80 backdrop-blur-md active:scale-95 transition-all text-xs font-semibold cursor-pointer"
                            title={isKa ? "პანელზე დაბრუნება" : "Back to Panel"}
                        >
                            <BriefcaseIcon size={16} className="text-emerald-400 shrink-0" />
                            <span>{isKa ? 'პანელი' : 'Back to Panel'}</span>
                        </button>
                    </div>
                <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                    accept=".json"
                />
                {/* Top Controls */}
                <div className={`absolute top-4 md:top-6 ${isDesktop && isLeftPanelHidden ? 'left-44' : 'left-4 md:left-6'} right-4 md:right-6 z-[1000] flex items-center justify-start pointer-events-none transition-all`}>
                    <div className="flex items-center gap-2 md:gap-3 p-1.5 md:p-2 bg-white border border-slate-200 rounded-2xl shadow-xl pointer-events-auto">
                        <div className="flex items-center gap-2 md:gap-3 px-3 md:px-4 py-1.5 md:py-2 bg-white rounded-xl">
                            <CalendarDaysIcon className="h-4 w-4 md:h-5 md:w-5 text-[#3b36db]" />
                            <input
                                type="date"
                                value={logDate}
                                onChange={e => setLogDate(e.target.value)}
                                className="font-black text-slate-800 outline-none text-xs md:text-sm bg-transparent"
                            />
                        </div>
                        <button className="p-2 md:p-3 bg-[#10b981] text-white rounded-xl hover:bg-[#059669] transition-colors">
                            <svg className="h-4 w-4 md:h-5 md:w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                        </button>
                    </div>
                </div>

                {/* Overlays */}
                <div className="absolute bottom-6 right-6 z-[1000] flex flex-col gap-2 pointer-events-none">
                    <div className="bg-white/90 backdrop-blur-md px-4 py-2 rounded-xl border border-white shadow-xl flex items-center gap-3 pointer-events-auto">
                        <div className="flex -space-x-2">
                            <div className="h-6 w-6 rounded-full bg-blue-100 border-2 border-white flex items-center justify-center">
                                <BriefcaseIcon className="h-3 w-3 text-blue-600" />
                            </div>
                        </div>
                        <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Workforce Overlay: Active</span>
                    </div>
                    <div className="bg-white/90 backdrop-blur-md px-4 py-2 rounded-xl border border-white shadow-xl flex items-center gap-3 pointer-events-auto">
                        <div className="h-6 w-6 rounded-full bg-orange-100 border-2 border-white flex items-center justify-center">
                            <TractorIcon className="h-3 w-3 text-orange-600" />
                        </div>
                        <span className="text-[10px] font-black text-orange-600 uppercase tracking-widest">Machinery Overlay: Active</span>
                    </div>
                </div>

                <div className="flex-1 relative">
                     <MapComponent
                        {...mapProps}
                        showSearch={false}
                        appMode="system"
                        workAssignments={systemProps.workAssignments}
                        openPopupFeatureId={openPopupTarget.featureId}
                        openPopupRequestKey={openPopupTarget.key}
                        onSelectFeature={handleMapFeatureSelected}
                        onTaskAreaAction={(feature, updates) => {
                            mapProps.onUpdateFeature?.({ ...feature, ...updates } as any);
                            const existing = (systemProps.workAssignments || []).find(
                                w => w.id === (feature as any).linkedTaskId || w.linkedFeatureId === feature.id || (!isMapPlannerSector(feature, systemProps.workAssignments) && w.sectorIds?.includes(feature.id))
                            );
                            if (existing) {
                                systemProps.onSetWorkAssignments(
                                    systemProps.workAssignments.map(w => w.id === existing.id ? { ...w, ...updates } : w)
                                );
                                systemProps.onSetOperationalLogs(prev => prev.map(l =>
                                    l.workAssignmentId === existing.id
                                        ? {
                                            ...l,
                                            status: (updates.status as any) ?? l.status,
                                            priority: (updates.priority as any) ?? l.priority,
                                            isUrgent: updates.isUrgent ?? l.isUrgent,
                                            color: updates.color ?? l.color,
                                            taskCategory: updates.taskCategory ?? l.taskCategory,
                                            workerCount: updates.workerCount ?? l.workerCount
                                        }
                                        : l
                                ));
                            }
                        }}
                        highlightedFeatureIds={highlightedFeatureId ? [highlightedFeatureId] : []}
                        activeDrawingTool={activeDrawingTool}
                        onFeatureDrawn={handleFeatureDrawn}
                        onSetActiveDrawingTool={setActiveDrawingTool}
                        operationalLogs={systemProps.operationalLogs}
                        onOperationalLogClick={handleOpLogClick}
                        onMapContextMenu={(screenPoint, coords) => {
                            setMapContextMenu({ x: screenPoint.x, y: screenPoint.y, coordinates: coords });
                        }}
                    >
                        {opLogPopup && (() => {
                            const st = workAssignmentForLog?.status || opLogPopup.log.status || 'active';
                            const pr = (workAssignmentForLog?.priority || opLogPopup.log.priority || 'medium') as 'urgent' | 'high' | 'medium' | 'low';
                            const urg = Boolean(workAssignmentForLog?.isUrgent ?? opLogPopup.log.isUrgent ?? pr === 'urgent');
                            const cat = workAssignmentForLog?.taskCategory || opLogPopup.log.taskCategory || 'active_work';
                            const curColor = opLogPopup.log.color || workAssignmentForLog?.color;
                            const vStyle = getTaskVisualStyle({ status: st, priority: pr, taskCategory: cat, isUrgent: urg, customColor: curColor, isKa });
                            const taskTitle = typeof workAssignmentForLog?.workName === 'string'
                                ? workAssignmentForLog.workName
                                : (opLogPopup.log.taskName || (workAssignmentForLog?.workName as any)?.title || (isKa ? 'სამუშაო ფართობი' : 'Work Area Log'));
                            const workerCnt = workAssignmentForLog?.workerCount || opLogPopup.log.workerCount || workAssignmentForLog?.assignedEmployeeIds?.length || 0;

                            return (
                                <Popup position={opLogPopup.latlng} eventHandlers={{ remove: () => setOpLogPopup(null) }} className="harvest-log-popup" minWidth={268} maxWidth={310}>
                                    <div className="p-2.5 text-slate-900 space-y-2" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                                        {/* Header */}
                                        <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1 flex-wrap mb-1">
                                                    <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${vStyle.badgeBg} ${vStyle.badgeText} ${vStyle.badgeBorder}`}>
                                                        {vStyle.label}
                                                    </span>
                                                    <span className={`text-[9px] font-black uppercase ${vStyle.isCompleted ? 'text-emerald-600' : 'text-amber-600'}`}>
                                                        {vStyle.isCompleted ? (isKa ? '✓ შესრულებული' : '✓ Completed') : (isKa ? '● აქტიური' : '● Active')}
                                                    </span>
                                                </div>
                                                <h4 className="text-xs font-black text-slate-900 leading-snug break-words">{taskTitle}</h4>
                                            </div>
                                            <button type="button" onClick={() => setOpLogPopup(null)} className="p-1 rounded-full hover:bg-slate-100 cursor-pointer shrink-0">
                                                <XIcon className="h-3.5 w-3.5 text-slate-400" />
                                            </button>
                                        </div>

                                        {/* Meta grid */}
                                        <div className="grid grid-cols-2 gap-1.5 bg-slate-50 rounded-xl p-2 border border-slate-200/80 text-[10px]">
                                            <div>
                                                <span className="text-[8px] font-bold uppercase text-slate-400 block">{isKa ? 'ფართი / სექტორი' : 'Area / Sector'}</span>
                                                <span className="font-bold text-slate-800 block truncate">
                                                    {opLogPopup.log.sectorName ? `${opLogPopup.log.sectorName} · ` : ''}
                                                    {(opLogPopup.log.areaHa || 0) >= 0.01 ? `${opLogPopup.log.areaHa?.toFixed(2)} ჰა` : `${Math.round((opLogPopup.log.areaHa || 0) * 10000)} მ²`}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-[8px] font-bold uppercase text-slate-400 block">{isKa ? 'თარიღი' : 'Date'}</span>
                                                <span className="font-mono font-bold text-slate-800 block truncate">{new Date(opLogPopup.log.date).toLocaleDateString()}</span>
                                            </div>
                                            {(workAssignmentForLog?.assignedBy || opLogPopup.log.assignedBy) && (
                                                <div>
                                                    <span className="text-[8px] font-bold uppercase text-slate-400 block">{isKa ? 'ვინ დანიშნა' : 'Assigned By'}</span>
                                                    <span className="font-bold text-slate-800 block truncate">{workAssignmentForLog?.assignedBy || opLogPopup.log.assignedBy}</span>
                                                </div>
                                            )}
                                            <div>
                                                <span className="text-[8px] font-bold uppercase text-slate-400 block">{getWorkerActionLabel(st, cat, isKa)}</span>
                                                <span className="font-bold text-slate-800 block truncate">
                                                    {workerCnt > 0 ? `${workerCnt} ${isKa ? 'ადამ.' : 'ppl'}` : `${opLogPopup.trenchCount} ${isKa ? 'ბაზო' : 'rows'}`}
                                                </span>
                                            </div>
                                        </div>

                                        {opLogPopup.log.notes && (
                                            <p className="text-[11px] text-slate-600 leading-snug bg-slate-50 border border-slate-200 rounded-lg p-2">
                                                {opLogPopup.log.notes}
                                            </p>
                                        )}

                                        {/* Priority & Color Picker (matches Field Marker Popup) */}
                                        <div className="p-2 bg-slate-50/95 rounded-xl border border-slate-200">
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span className="text-[9px] font-black text-slate-500 uppercase tracking-wider">
                                                    {isKa ? 'პრიორიტეტი & ფერი' : 'Priority & Color'}
                                                </span>
                                                <span className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase ${
                                                    pr === 'urgent' ? 'bg-red-100 text-red-700' :
                                                    pr === 'high' ? 'bg-rose-100 text-rose-700' :
                                                    pr === 'low' ? 'bg-slate-200 text-slate-700' :
                                                    'bg-amber-100 text-amber-700'
                                                }`}>
                                                    {pr.toUpperCase()}
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-4 gap-1 mb-2">
                                                {[
                                                    { id: 'urgent' as const, hex: '#dc2626', dot: 'bg-red-400', label: isKa ? 'სასწრ' : 'Urg', active: 'bg-red-600 text-white shadow-sm ring-2 ring-red-400', idle: 'bg-white border border-red-200 text-red-700 hover:bg-red-50' },
                                                    { id: 'high' as const, hex: '#ef4444', dot: 'bg-rose-400', label: isKa ? 'მაღალი' : 'High', active: 'bg-rose-500 text-white shadow-sm ring-2 ring-rose-300', idle: 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50' },
                                                    { id: 'medium' as const, hex: '#f59e0b', dot: 'bg-amber-400', label: isKa ? 'საშ' : 'Med', active: 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-300', idle: 'bg-white border border-amber-200 text-amber-700 hover:bg-amber-50' },
                                                    { id: 'low' as const, hex: '#64748b', dot: 'bg-slate-400', label: isKa ? 'დაბალი' : 'Low', active: 'bg-slate-600 text-white shadow-sm ring-2 ring-slate-400', idle: 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100' },
                                                ].map(p => (
                                                    <button
                                                        key={p.id}
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handlePatchOpLog(opLogPopup.log, {
                                                                priority: p.id,
                                                                isUrgent: p.id === 'urgent',
                                                                color: p.hex
                                                            });
                                                            toast.success(isKa ? `პრიორიტეტი: ${p.label}` : `Priority: ${p.label}`);
                                                        }}
                                                        className={`py-1 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                                            pr === p.id ? p.active : p.idle
                                                        }`}
                                                    >
                                                        <span className={`w-1.5 h-1.5 rounded-full ${p.dot}`} />
                                                        {p.label}
                                                    </button>
                                                ))}
                                            </div>

                                            <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-200">
                                                <span className="text-[8px] font-bold text-slate-400 uppercase">{isKa ? 'ფერის არჩევა:' : 'Select Color:'}</span>
                                                <div className="flex items-center gap-1">
                                                    {['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#64748b'].map(hex => (
                                                        <button
                                                            key={hex}
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handlePatchOpLog(opLogPopup.log, { color: hex });
                                                                toast.success(isKa ? 'ფერი შეიცვალა' : 'Color updated');
                                                            }}
                                                            style={{ backgroundColor: hex }}
                                                            className={`w-4 h-4 rounded-full border border-white shadow-sm transition-transform hover:scale-125 cursor-pointer ${
                                                                (curColor || vStyle.color) === hex ? 'ring-2 ring-indigo-500 scale-110' : ''
                                                            }`}
                                                        />
                                                    ))}
                                                    <label className="relative w-4 h-4 rounded-full overflow-hidden border border-slate-300 cursor-pointer shadow-sm hover:scale-110 transition-transform" onClick={e => e.stopPropagation()}>
                                                        <input
                                                            type="color"
                                                            value={vStyle.color || '#ef4444'}
                                                            onChange={e => handlePatchOpLog(opLogPopup.log, { color: e.target.value })}
                                                            className="absolute -top-2 -left-2 w-8 h-8 opacity-0 cursor-pointer"
                                                        />
                                                        <span className="w-full h-full block bg-gradient-to-tr from-rose-500 via-amber-400 to-indigo-500" />
                                                    </label>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Action stack matching Marker Popup */}
                                        <div className="space-y-1.5 pt-1">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const nextCompleted = !vStyle.isCompleted;
                                                    handlePatchOpLog(opLogPopup.log, {
                                                        status: nextCompleted ? 'completed' : 'active',
                                                        color: nextCompleted ? '#10b981' : '#f59e0b'
                                                    });
                                                    toast.success(nextCompleted ? (isKa ? 'მონიშნულია შესრულებულად ✓' : 'Marked as Completed ✓') : (isKa ? 'დაბრუნდა მიმდინარე სტატუსზე' : 'Reopened work'));
                                                }}
                                                className={`w-full py-2 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm ${
                                                    vStyle.isCompleted
                                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200'
                                                        : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                                }`}
                                            >
                                                {vStyle.isCompleted ? (isKa ? '✓ შესრულებულია (დაბრუნება)' : '✓ COMPLETED (REOPEN)') : (isKa ? 'შესრულებულად მონიშვნა' : 'MARK COMPLETED')}
                                            </button>

                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const targetTask = workAssignmentForLog || {
                                                        id: opLogPopup.log.workAssignmentId || `work-${Date.now()}`,
                                                        workName: opLogPopup.log.taskName || opLogPopup.log.notes || 'Field Operation Log',
                                                        date: opLogPopup.log.date,
                                                        status: st as any,
                                                        assignedEmployeeIds: [],
                                                        notes: opLogPopup.log.notes || '',
                                                        source: 'tasks',
                                                        complexity: 'solo',
                                                        plannedTime: 8,
                                                        employeeHours: [],
                                                        sectorIds: opLogPopup.log.sectorId ? [opLogPopup.log.sectorId] : [],
                                                        taskType: 'Other',
                                                        trenchRange: opLogPopup.log.trenchRange,
                                                        measuredAreaM2: opLogPopup.log.measuredAreaM2 || Math.round((opLogPopup.log.areaHa || 0) * 10000)
                                                    } as WorkAssignment;
                                                    setSelectedWorkForYieldModal(targetTask);
                                                }}
                                                className="w-full py-1.5 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                                            >
                                                <SlidersHorizontal size={12} />
                                                <span>{isKa ? 'რეესტრის დეტალები და ხელფასი' : 'Open Registry Details / Payroll'}</span>
                                            </button>

                                            <button
                                                id="delete-work-log-btn"
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    systemProps.onSetOperationalLogs(prev => prev.filter(l => l.id !== opLogPopup.log.id));
                                                    setOpLogPopup(null);
                                                    toast.success(isKa ? 'სამუშაო ფართობი წაიშალა რუკიდან' : 'Work area removed from map');
                                                }}
                                                className="w-full py-1.5 px-3 bg-white hover:bg-red-600 text-red-600 hover:text-white border border-red-200 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                                            >
                                                {isKa ? 'რუკიდან წაშლა' : 'REMOVE FROM MAP'}
                                            </button>
                                        </div>
                                    </div>
                                </Popup>
                            );
                        })()}
                    </MapComponent>

                    <MapContextMenu
                        state={mapContextMenu}
                        title={isKa ? 'ველის ბრძანების რუკის მენიუ' : 'Field Command Map Menu'}
                        items={fieldMapContextItems}
                        onClose={() => setMapContextMenu(null)}
                    />
                </div>
            </div>
            )}

            {/* Operational Area Log Modal (triggered when user draws boundary on map) */}
            {pendingDrawnGeometry && (
                <OperationalAreaLogModal 
                    isOpen={isAreaLogModalOpen}
                    onClose={() => {
                        setIsAreaLogModalOpen(false);
                        setPendingDrawnGeometry(null);
                        setActiveDrawingTool({ tool: null });
                    }}
                    geometry={pendingDrawnGeometry}
                    workAssignments={systemProps.workAssignments}
                    initialAssignmentId={loggingForAssignment?.id}
                    plantationFeatures={plantationFeatures}
                    activeOrgId={activeOrgId}
                    currentUser={currentUser}
                    onSaveLog={handleSaveAreaLog}
                />
            )}

            {/* Work Details & Payroll Modal (Comprehensive Yield/Payroll Control) */}
            {selectedWorkForYieldModal && (
                <WorkDetailsModal 
                    isOpen={!!selectedWorkForYieldModal}
                    onClose={() => setSelectedWorkForYieldModal(null)}
                    work={selectedWorkForYieldModal}
                    employees={systemProps.employees}
                    inventoryItems={systemProps.inventoryItems || []}
                    machinery={systemProps.machinery || []}
                    currentUser={currentUser}
                    onSaveWork={(updatedWork) => {
                        systemProps.onSetWorkAssignments(
                            systemProps.workAssignments.map(w => w.id === updatedWork.id ? updatedWork : w)
                        );
                        setSelectedWorkForYieldModal(updatedWork);
                    }}
                />
            )}

            {/* Quick Vehicles & Machinery Modal */}
            {isVehiclesModalOpen && standingWork && (
                <WorkVehiclesModal
                    isOpen={isVehiclesModalOpen}
                    onClose={() => setIsVehiclesModalOpen(false)}
                    work={standingWork}
                    machinery={systemProps.machinery || []}
                    onSetMachinery={systemProps.onSetMachinery}
                    employees={systemProps.employees || []}
                    onSaveWork={(updatedWork) => {
                        systemProps.onSetWorkAssignments(
                            systemProps.workAssignments.map(w => w.id === updatedWork.id ? updatedWork : w)
                        );
                        if (selectedWorkForYieldModal?.id === updatedWork.id) {
                            setSelectedWorkForYieldModal(updatedWork);
                        }
                    }}
                />
            )}

            {/* Quick Materials & Stock Supplies Modal */}
            {isMaterialsModalOpen && standingWork && (
                <WorkMaterialsModal
                    isOpen={isMaterialsModalOpen}
                    onClose={() => setIsMaterialsModalOpen(false)}
                    work={standingWork}
                    inventoryItems={systemProps.inventoryItems || []}
                    onSetInventoryItems={systemProps.onSetInventoryItems}
                    onSaveWork={(updatedWork) => {
                        systemProps.onSetWorkAssignments(
                            systemProps.workAssignments.map(w => w.id === updatedWork.id ? updatedWork : w)
                        );
                        if (selectedWorkForYieldModal?.id === updatedWork.id) {
                            setSelectedWorkForYieldModal(updatedWork);
                        }
                    }}
                />
            )}

            {/* AI Field Agronomy & Registry Intelligence Modal (AI Assistant for all registry entries) */}
            {isFieldAgroModalOpen && (
                <FieldAgronomyIntelligenceModal
                    isOpen={isFieldAgroModalOpen}
                    onClose={() => setIsFieldAgroModalOpen(false)}
                    workAssignments={systemProps.workAssignments}
                    employees={systemProps.employees}
                    inventoryItems={systemProps.inventoryItems || []}
                    plantationFeatures={plantationFeatures}
                    operationalLogs={systemProps.operationalLogs}
                    nutritionPlans={systemProps.nutritionPlans || []}
                    activeOrgId={activeOrgId}
                    currentUser={currentUser}
                    onAddSuggestedTask={(newTask) => {
                        const completeTask: WorkAssignment = {
                            id: `task-ai-${Date.now()}`,
                            workName: newTask.workName || 'AI Mission',
                            date: newTask.date || new Date().toISOString(),
                            status: newTask.status || 'planned',
                            assignedEmployeeIds: newTask.assignedEmployeeIds || [],
                            employeeHours: newTask.employeeHours || [],
                            materialsUsed: newTask.materialsUsed || [],
                            notes: newTask.notes || 'Generated by Field Agronomy AI',
                            source: 'tasks',
                            complexity: 'solo',
                            plannedTime: newTask.plannedTime || 4,
                            sectorIds: newTask.sectorIds || [],
                            taskType: (newTask.taskType as any) || 'Other'
                        };
                        systemProps.onSetWorkAssignments([...systemProps.workAssignments, completeTask]);
                        toast.success(isKa ? "AI რეკომენდებული მისია დაემატა ტერმინალში!" : "AI recommended mission added to terminal!");
                    }}
                />
            )}

            {/* Direct Map Registry / Task / Note Registration Pop-up (same as Dashboard) */}
            {quickPopupModal.open && (
                <MapWorkTaskModal
                    isOpen={quickPopupModal.open}
                    onClose={() => setQuickPopupModal(prev => ({ ...prev, open: false }))}
                    coordinates={quickPopupModal.coords}
                    initialMode={quickPopupModal.mode}
                    employees={systemProps.employees || []}
                    isKa={isKa}
                    onSaveWork={(workData) => {
                        const markerId = workData.createMapMarker ? `work-marker-${Date.now()}` : undefined;
                        if (markerId && workData.coordinates && mapProps.onFeatureDrawn) {
                            (mapProps.onFeatureDrawn as any)('checkpoint', [workData.coordinates.lat, workData.coordinates.lng], undefined, {
                                id: markerId,
                                name: workData.workName,
                                monitoringType: 'work',
                                taskType: workData.taskType,
                                source: 'tasks',
                                status: 'pending',
                                priority: workData.priority,
                                color: workData.color || '#f59e0b',
                                notes: workData.notes,
                                organizationId: activeOrgId || 'personal'
                            });
                        }
                        const newWork: WorkAssignment = {
                            id: `work-reg-${Date.now()}`,
                            workName: workData.workName,
                            date: workData.date,
                            status: 'planned',
                            assignedEmployeeIds: workData.assignedEmployeeIds || [],
                            employeeHours: (workData.assignedEmployeeIds || []).map(id => ({ employeeId: id, hours: workData.plannedHours || 4 })),
                            materialsUsed: [],
                            assignedVehicles: [],
                            notes: workData.notes,
                            source: 'tasks',
                            complexity: (workData.assignedEmployeeIds?.length || 0) > 1 ? 'team' : 'solo',
                            plannedTime: workData.plannedHours || 4,
                            sectorIds: markerId ? [markerId] : [],
                            taskType: workData.taskType || 'Other'
                        };
                        systemProps.onSetWorkAssignments([newWork, ...(systemProps.workAssignments || [])]);
                        setStandingWorkId(newWork.id);
                        toast.success(isKa ? 'ახალი რეესტრი დაემატა და მოინიშნა რუკაზე!' : 'Work registry created & pinned to map!');
                    }}
                    onSaveTask={(taskData) => {
                        const markerId = taskData.createMapMarker ? `task-marker-${Date.now()}` : undefined;
                        if (markerId && taskData.coordinates && mapProps.onFeatureDrawn) {
                            (mapProps.onFeatureDrawn as any)('checkpoint', [taskData.coordinates.lat, taskData.coordinates.lng], undefined, {
                                id: markerId,
                                name: taskData.title,
                                monitoringType: 'task',
                                source: 'planner',
                                status: 'pending',
                                priority: taskData.priority,
                                color: taskData.color || '#3b82f6',
                                notes: taskData.notes,
                                organizationId: activeOrgId || 'personal'
                            });
                        }
                        const newTask: WorkAssignment = {
                            id: `work-${Date.now()}`,
                            workName: taskData.title,
                            date: `${taskData.dueDate}T${taskData.dueTime || '09:00'}:00`,
                            status: 'planned',
                            assignedEmployeeIds: taskData.assignedEmployeeId ? [taskData.assignedEmployeeId] : [],
                            employeeHours: [],
                            notes: taskData.notes,
                            source: 'planner',
                            complexity: 'solo',
                            plannedTime: 1,
                            sectorIds: markerId ? [markerId] : [],
                            taskType: 'Other'
                        };
                        systemProps.onSetWorkAssignments([newTask, ...(systemProps.workAssignments || [])]);
                        setStandingWorkId(newTask.id);
                        toast.success(isKa ? 'დავალება დაემატა რეესტრში და რუკაზე!' : 'Task registered & pinned to map!');
                    }}
                    onSaveNote={(noteData) => {
                        if (noteData.createMapMarker && noteData.coordinates && mapProps.onFeatureDrawn) {
                            (mapProps.onFeatureDrawn as any)('note', [noteData.coordinates.lat, noteData.coordinates.lng], undefined, {
                                id: `note-marker-${Date.now()}`,
                                name: noteData.title,
                                monitoringType: 'note',
                                source: 'tasks',
                                priority: noteData.priority,
                                color: noteData.color || '#10b981',
                                notes: noteData.content,
                                organizationId: activeOrgId || 'personal'
                            });
                        }
                        toast.success(isKa ? 'შენიშვნა დასმულია რუკაზე!' : 'Field note pinned to map!');
                    }}
                />
            )}
        </main>
    );
};

export default TasksAndWorksView;
