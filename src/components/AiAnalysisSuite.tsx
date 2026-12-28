import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    Archive,
    Beaker,
    Camera,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    ClipboardList,
    Copy,
    Crosshair,
    FileText,
    Info,
    Loader2,
    Map as MapIcon,
    MapPin,
    Plus,
    RefreshCw,
    Save,
    Search,
    Send,
    Sparkles,
    Stethoscope,
    Trash2,
    Upload,
    UserCheck,
    X
} from 'lucide-react';
import { Marker } from 'react-leaflet';
import { toast } from 'sonner';
import type { NutritionPlan, User } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { executeGeminiCall, openAiManagementConsole } from '../services/geminiService';
import {
    deleteClinicalRecordTombstone,
    loadClinicalRecords,
    saveClinicalRecord,
    type ClinicalAnalysisType,
    type ClinicalRecipeElement,
    type ClinicalSourceCategory,
    type SavedAgroAnalysisRecord
} from '../services/clinicalAnalysisService';
import AdaptiveOverflowBar from './common/AdaptiveOverflowBar';
import MapComponent, { type MapComponentProps } from './MapComponent';
import MapContextMenu, { type MapContextMenuState } from './common/MapContextMenu';

export interface AiAnalysisSuiteProps {
    mode?: 'full' | 'compact';
    initialTool?: 'disease' | 'document' | 'agro_image' | 'history' | 'archive';
    activeOrgId?: string;
    currentUser?: User | null;
    sectorOptions?: string[];
    mapProps?: MapComponentProps;
    onClose?: () => void;
    onAddTask?: (task: any) => void;
    onAddNutritionPlan?: (plan: NutritionPlan) => void | Promise<void>;
    onRequestConsultation?: () => void;
}

interface UploadedFileItem {
    id: string;
    name: string;
    mimeType: string;
    sizeKb: number;
    dataUrl?: string;
    base64?: string;
    textExcerpt?: string;
}

const SEVERITIES: Array<'Mild' | 'Moderate' | 'Severe' | 'Critical'> = ['Mild', 'Moderate', 'Severe', 'Critical'];
const UNITS = ['kg', 'g', 'L', 'mL', 'kg/ha', 'L/ha', 'g/100L', 'mL/100L'];

const emptyRecipeRow = (): ClinicalRecipeElement => ({
    inventoryItemId: '',
    newItemName: '',
    quantity: 0,
    unit: 'kg/ha'
});

const fileToBase64 = (file: File): Promise<{ mimeType: string; data: string; dataUrl: string }> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            resolve({ mimeType: file.type || 'image/jpeg', data: base64, dataUrl });
        };
        reader.onerror = err => reject(err);
        reader.readAsDataURL(file);
    });

const mapToolToTab = (tool?: string): 'disease' | 'document' | 'agro_image' | 'archive' => {
    if (tool === 'history' || tool === 'archive') return 'archive';
    if (tool === 'document') return 'document';
    if (tool === 'agro_image') return 'agro_image';
    return 'disease';
};

export const AiAnalysisSuite: React.FC<AiAnalysisSuiteProps> = ({
    initialTool,
    activeOrgId = '',
    currentUser = null,
    sectorOptions = [],
    mapProps,
    onAddNutritionPlan,
    onRequestConsultation
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';

    const canDispatchToAgronomy = Boolean(activeOrgId && activeOrgId !== 'ALL' && onAddNutritionPlan);

    const [activeTab, setActiveTab] = useState<'disease' | 'document' | 'agro_image' | 'archive'>(() => mapToolToTab(initialTool));

    useEffect(() => {
        if (initialTool) {
            setActiveTab(mapToolToTab(initialTool));
        }
    }, [initialTool]);

    // AI Analysis Input & Uploaded Files State
    const [analysisTitle, setAnalysisTitle] = useState('');
    const [symptomsOrPrompt, setSymptomsOrPrompt] = useState('');
    const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [aiError, setAiError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Interactive Diagnostics Map Sector / GPS Picker State
    const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);
    const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [diagMapContextMenu, setDiagMapContextMenu] = useState<MapContextMenuState | null>(null);

    // Explicit AI-Generated Plan Section
    const [aiRawResult, setAiRawResult] = useState<any>(null);
    const [aiSummaryText, setAiSummaryText] = useState('');
    const [aiSuggestedPlan, setAiSuggestedPlan] = useState('');

    // Collapsible Agronomist Conclusion & Prescription Editor (collapsed by default!)
    const [isAgronomistPanelOpen, setIsAgronomistPanelOpen] = useState(false);
    const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
    const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
    const [severity, setSeverity] = useState<'Mild' | 'Moderate' | 'Severe' | 'Critical'>('Moderate');
    const [targetSector, setTargetSector] = useState('');
    const [conclusionNotes, setConclusionNotes] = useState('');
    const [treatmentNotes, setTreatmentNotes] = useState('');
    const [nutritionNotes, setNutritionNotes] = useState('');
    const [preventionNotes, setPreventionNotes] = useState('');
    const [recipeRows, setRecipeRows] = useState<ClinicalRecipeElement[]>([]);

    const [isSaving, setIsSaving] = useState(false);
    const [isDispatching, setIsDispatching] = useState(false);

    // Archive State
    const [archiveRecords, setArchiveRecords] = useState<SavedAgroAnalysisRecord[]>([]);
    const [archiveLoading, setArchiveLoading] = useState(false);
    const [archiveSearch, setArchiveSearch] = useState('');
    const [archiveFilter, setArchiveFilter] = useState<'ALL' | ClinicalSourceCategory>('ALL');
    const [selectedArchiveRecord, setSelectedArchiveRecord] = useState<SavedAgroAnalysisRecord | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    const refreshArchive = useCallback(async () => {
        setArchiveLoading(true);
        try {
            const rows = await loadClinicalRecords({
                ownerId: currentUser?.id,
                organizationId: activeOrgId,
                authorName: currentUser?.name
            });
            setArchiveRecords(rows);
        } finally {
            setArchiveLoading(false);
        }
    }, [currentUser?.id, currentUser?.name, activeOrgId]);

    useEffect(() => {
        refreshArchive();
    }, [refreshArchive]);

    // Agronomist-authored / verified consultation records shown as numbered badges (#1, #2...) with hover preview
    const agronomistRecords = useMemo(() => {
        return archiveRecords.filter(
            r =>
                r.sourceCategory === 'Agronomist-created' ||
                r.sourceCategory === 'Combined' ||
                Boolean(r.agronomistConclusion?.notes?.trim())
        );
    }, [archiveRecords]);

    const filteredArchive = useMemo(() => {
        const q = archiveSearch.trim().toLowerCase();
        return archiveRecords.filter(r => {
            if (archiveFilter !== 'ALL' && (r.sourceCategory || 'AI-generated') !== archiveFilter) {
                return false;
            }
            if (!q) return true;
            const hay = `${r.title} ${r.agronomistConclusion?.targetSectorOrPlot || ''} ${r.agronomistConclusion?.notes || ''} ${(r.fileNames || []).join(' ')} ${r.sourceCategory || ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [archiveRecords, archiveSearch, archiveFilter]);

    const primaryImageFile = useMemo(
        () => uploadedFiles.find(f => f.mimeType.startsWith('image/') && f.dataUrl),
        [uploadedFiles]
    );
    const primaryPayloadFile = useMemo(
        () => uploadedFiles.find(f => Boolean(f.base64)),
        [uploadedFiles]
    );

    const resetEditor = () => {
        setEditingRecordId(null);
        setAnalysisTitle('');
        setSymptomsOrPrompt('');
        setUploadedFiles([]);
        setAiError(null);
        setAiRawResult(null);
        setAiSummaryText('');
        setAiSuggestedPlan('');
        setSeverity('Moderate');
        setTargetSector('');
        setConclusionNotes('');
        setTreatmentNotes('');
        setNutritionNotes('');
        setPreventionNotes('');
        setRecipeRows([]);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        setAiError(null);

        const nextItems: UploadedFileItem[] = [];
        for (const file of Array.from(files)) {
            const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const sizeKb = Math.max(1, Math.round(file.size / 1024));
            if (file.type.startsWith('image/') || file.type === 'application/pdf') {
                const encoded = await fileToBase64(file);
                nextItems.push({
                    id,
                    name: file.name,
                    mimeType: encoded.mimeType,
                    sizeKb,
                    dataUrl: file.type.startsWith('image/') ? encoded.dataUrl : undefined,
                    base64: encoded.data
                });
            } else {
                const text = await file.text().catch(() => '');
                nextItems.push({
                    id,
                    name: file.name,
                    mimeType: file.type || 'text/plain',
                    sizeKb,
                    textExcerpt: text.slice(0, 4000)
                });
                if (text) {
                    setSymptomsOrPrompt(prev =>
                        prev ? `${prev}\n\n[${file.name}]\n${text.slice(0, 3500)}` : `[${file.name}]\n${text.slice(0, 3500)}`
                    );
                }
            }
        }
        setUploadedFiles(prev => [...prev, ...nextItems]);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleRemoveUploadedFile = (fileId: string) => {
        setUploadedFiles(prev => prev.filter(f => f.id !== fileId));
        toast.info(isKa ? 'ფაილი მოიშალა' : 'Attachment removed');
    };

    const handleSaveDocumentsOnly = async () => {
        if (uploadedFiles.length === 0 && !symptomsOrPrompt.trim()) {
            toast.error(isKa ? 'ჯერ ატვირთეთ დოკუმენტი/ფოტო ან შეიყვანეთ ჩანაწერი.' : 'Upload a document/photo or enter notes first.');
            return;
        }
        setIsSaving(true);
        try {
            const defaultTitle =
                activeTab === 'document'
                    ? uploadedFiles[0]?.name || (isKa ? 'ატვირთული ლაბ-დოკუმენტი' : 'Uploaded Lab Document')
                    : activeTab === 'agro_image'
                    ? uploadedFiles[0]?.name || (isKa ? 'ველის ფოტო ინსპექტირება' : 'Field Photo Inspection')
                    : isKa
                    ? 'დაავადების წინასწარი ჩანაწერი'
                    : 'Disease Observation Record';

            const saved = await saveClinicalRecord({
                id: editingRecordId || undefined,
                ownerId: currentUser?.id,
                organizationId: canDispatchToAgronomy ? activeOrgId : '',
                sourceCategory: resolveSourceCategory(),
                type: (activeTab === 'archive' ? 'document' : activeTab) as ClinicalAnalysisType,
                title: analysisTitle.trim() || defaultTitle,
                imageDataUrl: primaryImageFile?.dataUrl,
                fileNames: uploadedFiles.map(f => f.name),
                rawAiResult: aiRawResult || { summary: symptomsOrPrompt.trim() || '' },
                agronomistConclusion: {
                    notes: conclusionNotes.trim() || symptomsOrPrompt.trim(),
                    severity,
                    prescribedTreatment: treatmentNotes.trim(),
                    activeIngredients: recipeRows.filter(r => r.newItemName.trim()).map(r => r.newItemName.trim()),
                    recommendedDosage: '',
                    prescribedNutrition: nutritionNotes.trim(),
                    preventiveMeasures: preventionNotes.trim(),
                    targetSectorOrPlot: targetSector.trim(),
                    authorName: currentUser?.name || currentUser?.email || 'User',
                    authorRole: currentUser?.roles?.[0] || 'User',
                    authorId: currentUser?.id,
                    isVerified: false,
                    updatedAt: new Date().toISOString()
                }
            });
            setEditingRecordId(saved.id);
            await refreshArchive();
            toast.success(isKa ? 'დოკუმენტი / ჩანაწერი შენახულია არქივში' : 'Document / record saved to archive');
        } catch (err: any) {
            toast.error(err?.message || (isKa ? 'შენახვა ვერ მოხერხდა' : 'Failed to save document'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteCurrentAnalysis = async () => {
        if (editingRecordId) {
            const target = archiveRecords.find(r => r.id === editingRecordId);
            if (target) {
                await deleteClinicalRecordTombstone(target);
                await refreshArchive();
            }
        }
        resetEditor();
        toast.success(isKa ? 'მიმდინარე ანალიზი წაიშალა' : 'Current analysis deleted');
    };

    const handleRunAiAnalysis = async () => {
        if (!symptomsOrPrompt.trim() && uploadedFiles.length === 0) {
            toast.error(isKa ? 'შეიყვანეთ სიმპტომები/დოკუმენტი ან ატვირთეთ ფოტო.' : 'Enter symptoms/notes or upload a photo/document first.');
            return;
        }
        setIsAnalyzing(true);
        setAiError(null);
        try {
            const modeContext =
                activeTab === 'disease'
                    ? 'Plant pathology & pest symptom triage (identify probable biotic/abiotic causes, diagnostic checks, and field containment advice).'
                    : activeTab === 'document'
                    ? 'Laboratory soil/water/tissue document interpretation (extract key pH, EC, NPK, micronutrients, anomalies, and agronomic implications).'
                    : 'Visual canopy & leaf close-up photo inspection (assess visible chlorosis, necrosis, pest damage, mechanical stress, and irrigation signs).';

            const parts: any[] = [
                {
                    text: [
                        `Task: ${modeContext}`,
                        `Language: ${isKa ? 'Georgian (ka)' : 'English (en)'}.`,
                        `Safety rule: Do NOT fabricate lab values, recovery percentages, or unverified chemical dosages. Separate observations from suggested next steps and remind that final treatment requires a licensed agronomist.`,
                        targetSector ? `Target Sector/Plot: ${targetSector}` : '',
                        uploadedFiles.length > 0 ? `Attached files: ${uploadedFiles.map(f => f.name).join(', ')}` : '',
                        `User input:\n${symptomsOrPrompt.trim() || 'Inspect the attached plant/field image or laboratory document.'}`
                    ]
                        .filter(Boolean)
                        .join('\n')
                }
            ];

            if (primaryPayloadFile?.base64) {
                parts.push({
                    inlineData: {
                        mimeType: primaryPayloadFile.mimeType,
                        data: primaryPayloadFile.base64
                    }
                });
            }

            const resp = await executeGeminiCall({
                contents: [{ role: 'user', parts }]
            });

            const text =
                typeof resp === 'string'
                    ? resp
                    : resp?.text ||
                      resp?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('\n') ||
                      '';

            if (!text.trim()) {
                throw new Error(isKa ? 'AI-მ პასუხი ვერ დააბრუნა.' : 'AI returned an empty response.');
            }

            const title =
                analysisTitle.trim() ||
                (activeTab === 'disease'
                    ? isKa ? 'მცენარის დაავადების AI შეფასება' : 'AI Plant Disease Assessment'
                    : activeTab === 'document'
                    ? isKa ? 'ლაბ-დოკუმენტის AI ინტერპრეტაცია' : 'AI Lab Document Interpretation'
                    : isKa ? 'ფოტო ინსპექტირების AI შეფასება' : 'AI Field Photo Inspection');

            setAnalysisTitle(title);
            setAiRawResult({ text, model: resp?.modelUsed || resp?.model || 'gemini', analyzedAt: new Date().toISOString() });
            setAiSummaryText(text);
            setAiSuggestedPlan(text);

            const saved = await saveClinicalRecord({
                id: editingRecordId || undefined,
                ownerId: currentUser?.id,
                organizationId: canDispatchToAgronomy ? activeOrgId : '',
                sourceCategory: 'AI-generated',
                type: activeTab as ClinicalAnalysisType,
                title,
                imageDataUrl: primaryImageFile?.dataUrl,
                fileNames: uploadedFiles.length ? uploadedFiles.map(f => f.name) : undefined,
                rawAiResult: { text, analyzedAt: new Date().toISOString() },
                agronomistConclusion: {
                    notes: conclusionNotes.trim(),
                    severity,
                    prescribedTreatment: treatmentNotes.trim(),
                    activeIngredients: [],
                    recommendedDosage: '',
                    prescribedNutrition: nutritionNotes.trim(),
                    preventiveMeasures: preventionNotes.trim(),
                    targetSectorOrPlot: targetSector,
                    authorName: currentUser?.name || 'User',
                    authorRole: currentUser?.roles?.[0] || 'User',
                    authorId: currentUser?.id,
                    isVerified: false,
                    updatedAt: new Date().toISOString()
                }
            });

            setEditingRecordId(saved.id);
            await refreshArchive();
            toast.success(isKa ? 'AI ანალიზი დასრულდა და დაარქივდა' : 'AI analysis completed and archived');
        } catch (err: any) {
            const code = err?.statusCode || err?.upstreamNotice?.code;
            const msg =
                code === 402
                    ? (isKa
                        ? 'AI დიაგნოსტიკა შეჩერებულია: კრედიტები ამოიწურა (Code 402). შეავსეთ კრედიტები ან გამოიყენეთ AI მართვის კონსოლი.'
                        : 'Cloud Vision Diagnostic paused: AI credits are depleted (Code 402). Top up credits or open AI Management Console.')
                    : (err?.message || (isKa ? 'AI ანალიზი ვერ შესრულდა' : 'AI analysis failed'));
            setAiError(msg);
            toast.error(msg);
        } finally {
            setIsAnalyzing(false);
        }
    };

    const resolveSourceCategory = (): ClinicalSourceCategory => {
        const hasAi = Boolean(aiRawResult || aiSummaryText.trim());
        const hasManual = Boolean(
            conclusionNotes.trim() ||
                treatmentNotes.trim() ||
                nutritionNotes.trim() ||
                preventionNotes.trim() ||
                recipeRows.some(r => r.newItemName.trim())
        );
        if (hasAi && hasManual) return 'Combined';
        if (hasManual) return 'Agronomist-created';
        return 'AI-generated';
    };

    const handleAddRecipeRow = () => setRecipeRows(prev => [...prev, emptyRecipeRow()]);
    const handleUpdateRecipeRow = (index: number, patch: Partial<ClinicalRecipeElement>) =>
        setRecipeRows(prev => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
    const handleRemoveRecipeRow = (index: number) =>
        setRecipeRows(prev => prev.filter((_, idx) => idx !== index));

    const buildRecordPayload = () => {
        const cleanedElements = recipeRows
            .filter(r => r.newItemName.trim().length > 0)
            .map(r => ({
                ...r,
                newItemName: r.newItemName.trim(),
                quantity: Number(r.quantity) || 0,
                unit: r.unit || 'kg/ha'
            }));

        const title =
            analysisTitle.trim() ||
            (targetSector.trim()
                ? `${isKa ? 'დანიშნულება' : 'Prescription'} — ${targetSector.trim()}`
                : isKa ? 'აგრონომიული დასკვნა' : 'Agronomist Conclusion');

        const sourceCategory = resolveSourceCategory();

        return {
            id: editingRecordId || undefined,
            ownerId: currentUser?.id,
            organizationId: canDispatchToAgronomy ? activeOrgId : '',
            sourceCategory,
            type: (activeTab === 'archive' ? 'disease' : activeTab) as ClinicalAnalysisType,
            title,
            imageDataUrl: primaryImageFile?.dataUrl,
            fileNames: uploadedFiles.length ? uploadedFiles.map(f => f.name) : undefined,
            rawAiResult: aiRawResult || { summary: aiSummaryText || '' },
            plan: {
                treatment: treatmentNotes.trim(),
                dosage: cleanedElements.map(e => `${e.newItemName}: ${e.quantity} ${e.unit}`).join('; '),
                nutrition: nutritionNotes.trim(),
                prevention: preventionNotes.trim(),
                elements: cleanedElements
            },
            agronomistConclusion: {
                notes: conclusionNotes.trim(),
                severity,
                prescribedTreatment: treatmentNotes.trim(),
                activeIngredients: cleanedElements.map(e => e.newItemName),
                recommendedDosage: cleanedElements.map(e => `${e.quantity} ${e.unit}`).join(', '),
                prescribedNutrition: nutritionNotes.trim(),
                preventiveMeasures: preventionNotes.trim(),
                targetSectorOrPlot: targetSector.trim(),
                authorName: currentUser?.name || currentUser?.email || 'Agronomist',
                authorRole: currentUser?.roles?.[0] || 'Agronomist',
                authorId: currentUser?.id,
                isVerified: sourceCategory !== 'AI-generated',
                updatedAt: new Date().toISOString()
            }
        };
    };

    const handleSaveOnly = async (): Promise<SavedAgroAnalysisRecord | null> => {
        const hasAnyContent =
            analysisTitle.trim() ||
            conclusionNotes.trim() ||
            treatmentNotes.trim() ||
            nutritionNotes.trim() ||
            preventionNotes.trim() ||
            aiSummaryText.trim() ||
            uploadedFiles.length > 0 ||
            recipeRows.some(r => r.newItemName.trim());

        if (!hasAnyContent) {
            toast.error(isKa ? 'შეავსეთ დასკვნა ან დანიშნულება შენახვამდე.' : 'Add a conclusion or prescription before saving.');
            return null;
        }

        setIsSaving(true);
        try {
            const saved = await saveClinicalRecord(buildRecordPayload());
            setEditingRecordId(saved.id);
            await refreshArchive();
            toast.success(
                isKa
                    ? 'ჩანაწერი შენახულია არქივში (მარაგი არ ჩამოწერილა).'
                    : 'Record saved to clinical archive (no treatment executed or stock deducted).'
            );
            return saved;
        } catch (err: any) {
            toast.error(err?.message || (isKa ? 'შენახვა ვერ მოხერხდა' : 'Could not save clinical record'));
            return null;
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveAndDispatchToAgronomy = async () => {
        if (!canDispatchToAgronomy || !onAddNutritionPlan) {
            toast.error(isKa ? 'აგრონომიაში გადაცემა ხელმისაწვდომია მხოლოდ მენეჯმენტისთვის.' : 'Dispatching to Agronomy is restricted to company management.');
            return;
        }
        if (!targetSector.trim()) {
            toast.error(isKa ? 'მიუთითეთ სამიზნე სექტორი აგრონომიაში გადაცემამდე.' : 'Target sector is required before dispatching to Agronomy.');
            return;
        }
        const validElements = recipeRows.filter(r => r.newItemName.trim().length > 0);
        if (validElements.length === 0) {
            toast.error(isKa ? 'დაამატეთ მინიმუმ ერთი პრეპარატი/მასალა რაოდენობით.' : 'Add at least one recipe material with quantity before dispatching.');
            return;
        }
        const missingQty = validElements.find(r => !Number.isFinite(Number(r.quantity)) || Number(r.quantity) <= 0);
        if (missingQty) {
            toast.error(
                isKa
                    ? `მიუთითეთ დადებითი რაოდენობა მასალისთვის: ${missingQty.newItemName}`
                    : `Specify a positive quantity for material: ${missingQty.newItemName}`
            );
            return;
        }

        setIsDispatching(true);
        try {
            const saved = await handleSaveOnly();
            if (!saved) return;

            const stablePlanId = `clinical-${saved.id}`;
            const nowIso = new Date().toISOString();
            const plan: NutritionPlan = {
                id: stablePlanId,
                organizationId: activeOrgId,
                name: `${saved.title} (${targetSector.trim()})`,
                targetFeatureIds: [],
                crop: targetSector.trim(),
                purpose: 'Treatment',
                status: 'Planned',
                startDate: nowIso.slice(0, 10),
                endDate: nowIso.slice(0, 10),
                notes: [
                    `Severity: ${severity}`,
                    conclusionNotes.trim() ? `Conclusion: ${conclusionNotes.trim()}` : '',
                    treatmentNotes.trim() ? `Treatment: ${treatmentNotes.trim()}` : '',
                    nutritionNotes.trim() ? `Nutrition: ${nutritionNotes.trim()}` : '',
                    preventionNotes.trim() ? `Prevention: ${preventionNotes.trim()}` : ''
                ]
                    .filter(Boolean)
                    .join('\n'),
                elements: validElements.map(r => ({
                    inventoryItemId: r.inventoryItemId || '',
                    name: r.newItemName.trim(),
                    quantity: Number(r.quantity),
                    unit: r.unit || 'kg/ha'
                })) as any,
                createdAt: saved.createdAt,
                updatedAt: nowIso
            } as NutritionPlan;

            await onAddNutritionPlan(plan);
            toast.success(
                isKa
                    ? 'დანიშნულება შენახულია და გადაეცა აგრონომიის მოდულს.'
                    : 'Prescription saved and dispatched to Agronomy.'
            );
        } catch (err: any) {
            toast.error(err?.message || (isKa ? 'აგრონომიაში გადაცემა ვერ მოხერხდა' : 'Failed to dispatch plan to Agronomy'));
        } finally {
            setIsDispatching(false);
        }
    };

    const handleLoadFromArchive = (rec: SavedAgroAnalysisRecord, asReuse: boolean, openAgronomistEditor = false) => {
        setEditingRecordId(asReuse ? null : rec.id);
        setAnalysisTitle(asReuse ? `${rec.title} (${isKa ? 'ასლი' : 'Copy'})` : rec.title);
        setTargetSector(rec.agronomistConclusion?.targetSectorOrPlot || '');
        setSeverity(rec.agronomistConclusion?.severity || 'Moderate');
        setConclusionNotes(rec.agronomistConclusion?.notes || '');
        setTreatmentNotes(rec.plan?.treatment || rec.agronomistConclusion?.prescribedTreatment || '');
        setNutritionNotes(rec.plan?.nutrition || rec.agronomistConclusion?.prescribedNutrition || '');
        setPreventionNotes(rec.plan?.prevention || rec.agronomistConclusion?.preventiveMeasures || '');
        setRecipeRows(rec.plan?.elements ? rec.plan.elements.map(e => ({ ...e })) : []);
        setAiRawResult(rec.rawAiResult || null);
        setAiSummaryText(rec.rawAiResult?.text || rec.rawAiResult?.summary || '');
        setAiSuggestedPlan(rec.rawAiResult?.text || '');
        const restoredFiles: UploadedFileItem[] = [];
        if (rec.imageDataUrl) {
            restoredFiles.push({
                id: `restored-img-${rec.id}`,
                name: rec.fileNames?.[0] || 'sample-photo.jpg',
                mimeType: 'image/jpeg',
                sizeKb: 0,
                dataUrl: rec.imageDataUrl
            });
        } else if (rec.fileNames?.length) {
            rec.fileNames.forEach((fname, idx) => {
                restoredFiles.push({
                    id: `restored-doc-${rec.id}-${idx}`,
                    name: fname,
                    mimeType: 'application/octet-stream',
                    sizeKb: 0
                });
            });
        }
        setUploadedFiles(restoredFiles);
        if (openAgronomistEditor || rec.agronomistConclusion?.notes) {
            setIsAgronomistPanelOpen(true);
        }
        setActiveTab(rec.type === 'document' ? 'document' : rec.type === 'agro_image' ? 'agro_image' : 'disease');
        toast.info(asReuse ? (isKa ? 'ჩანაწერი გახსნილია ახალ შაბლონად' : 'Loaded as reusable draft') : (isKa ? 'ჩანაწერი გახსნილია რედაქტირებისთვის' : 'Loaded record for editing'));
    };

    const handleConfirmDelete = async (rec: SavedAgroAnalysisRecord) => {
        await deleteClinicalRecordTombstone(rec);
        if (selectedArchiveRecord?.id === rec.id) setSelectedArchiveRecord(null);
        if (editingRecordId === rec.id) setEditingRecordId(null);
        setConfirmDeleteId(null);
        await refreshArchive();
        toast.success(isKa ? 'ჩანაწერი წაიშალა არქივიდან' : 'Record removed from archive');
    };

    const categoryBadgeClass = (cat?: ClinicalSourceCategory) => {
        if (cat === 'Agronomist-created') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (cat === 'Combined') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
        return 'bg-amber-50 text-amber-700 border-amber-200';
    };

    // Mode-specific tailored copy, instructions, placeholders, and accepted file types
    const modeConfig = useMemo(() => {
        if (activeTab === 'document') {
            return {
                heading: isKa ? 'დოკუმენტები & ლაბორატორიული ანალიზი' : 'Documents & Lab Analysis',
                instruction: isKa
                    ? 'ატვირთეთ ნიადაგის, წყლის ან ფოთლის ლაბორატორიული დასკვნა (PDF, CSV, TXT, სკანი). შეგიძლიათ შეინახოთ ან წაშალოთ დოკუმენტები პირდაპირ, ან გაუშვათ AI ინტერპრეტაცია.'
                    : 'Upload soil, water, or leaf lab reports (PDF, CSV, TXT, or scan). Save or delete documents directly, or run AI interpretation.',
                titlePlaceholder: isKa ? 'მაგ: ნიადაგის pH და NPK ლაბ-ანალიზი — სექტორი 2' : 'e.g. Soil pH & NPK Lab Report — Sector 2',
                notesLabel: isKa ? 'ლაბორატორიული მონაცემები / დამატებითი შენიშვნა' : 'Lab Report Values / Context Notes',
                notesPlaceholder: isKa
                    ? 'ჩასვით ან აღწერეთ pH, EC, აზოტი, ფოსფორი, კალიუმი ან წყლის მარილიანობის მაჩვენებლები...'
                    : 'Paste or summarize pH, EC, NPK, salinity, or water test values...',
                uploadLabel: isKa ? 'ლაბ-დოკუმენტის ატვირთვა (PDF, CSV, TXT, ფოტო)' : 'Upload Lab Documents (PDF, CSV, TXT, Image)',
                accept: '.pdf,.txt,.csv,.json,.md,image/*',
                ctaLabel: isKa ? 'დოკუმენტის AI ანალიზი' : 'Run Document AI Analysis',
                quickTags: isKa
                    ? ['ნიადაგის pH', 'წყლის EC / მარილიანობა', 'NPK დეფიციტი', 'მიკროელემენტები']
                    : ['Soil pH', 'Water EC / Salinity', 'NPK Balance', 'Micronutrients']
            };
        }
        if (activeTab === 'agro_image') {
            return {
                heading: isKa ? 'ველის ფოტო ინსპექტირება' : 'Field Photo Inspection',
                instruction: isKa
                    ? 'გადაუღეთ მცენარეს 20–40 სმ დისტანციიდან ბუნებრივ განათებაზე (ფოთლის ორივე მხარე და ღერო). შეგიძლიათ შეინახოთ ფოტო არქივში, წაშალოთ ან გაუშვათ AI ხედვის შეფასება.'
                    : 'Capture plant foliage from 20–40 cm in natural daylight (leaf underside & stem). Save the photo record directly, delete it, or run AI Vision.',
                titlePlaceholder: isKa ? 'მაგ: ფოთლის ვიზუალური დათვალიერება — რიგი 14' : 'e.g. Canopy Visual Inspection — Row 14',
                notesLabel: isKa ? 'გადაღების ადგილი და ვიზუალური დაკვირვება' : 'Capture Location & Visual Context',
                notesPlaceholder: isKa
                    ? 'მიუთითეთ რომელი კულტურაა, ასაკი, მორწყვის რეჟიმი და რა ჩანს ფოტოზე...'
                    : 'Specify crop variety, plant age, irrigation status, and visible signs...',
                uploadLabel: isKa ? 'ფოტოს ატვირთვა ან კამერით გადაღება' : 'Upload or Capture Field Photo',
                accept: 'image/*',
                ctaLabel: isKa ? 'ფოტოს AI ინსპექტირება' : 'Run AI Photo Inspection',
                quickTags: isKa
                    ? ['ფოთლის ქვედა მხარე', 'ღეროს დაზიანება', 'ნაყოფის დეფორმაცია', 'მზის დამწვრობა']
                    : ['Leaf Underside', 'Stem Lesion', 'Fruit Deformity', 'Sunscald']
            };
        }
        return {
            heading: isKa ? 'დაავადებისა და მავნებლის შეფასება' : 'Disease & Pest Assessment',
            instruction: isKa
                ? 'აღწერეთ მცენარის სიმპტომები, გავრცელების მასშტაბი და ბოლო წამლობა/ამინდი. მიამაგრეთ ფოტო სურვილისამებრ — AI გამოყოფს სავარაუდო მიზეზებს.'
                : 'Describe crop symptoms, affected area percentage, and recent weather/sprays. Attach an optional photo for AI diagnostic triage.',
            titlePlaceholder: isKa ? 'მაგ: ფოთლის სიყვითლე და ლაქიანობა — ბლოკი B' : 'e.g. Leaf Chlorosis & Spotting — Block B',
            notesLabel: isKa ? 'სიმპტომების და ველის აღწერა' : 'Symptoms & Field Observations',
            notesPlaceholder: isKa
                ? 'აღწერეთ ფოთლის ფერის ცვლილება, ლაქები, მავნებლები, გავრცელების % და ამინდი...'
                : 'Describe discoloration, lesions, pests, spread %, and recent weather...',
            uploadLabel: isKa ? 'დაზიანებული ნაწილის ფოტო (არასავალდებულო)' : 'Attach Affected Plant Photo (optional)',
            accept: 'image/*',
            ctaLabel: isKa ? 'დაავადების AI შეფასება' : 'Run Disease AI Assessment',
            quickTags: isKa
                ? ['ფოთლის სიყვითლე (ქლოროზი)', 'სოკოვანი ლაქიანობა', 'მწერები / ბუგრი', 'ფესვის ლპობა']
                : ['Chlorosis / Yellowing', 'Fungal Spots', 'Insect / Aphids', 'Root Stress']
        };
    }, [activeTab, isKa]);

    return (
        <div className="flex-1 h-full overflow-y-auto bg-slate-50/70 p-4 sm:p-6">
            <div className="max-w-5xl mx-auto space-y-4">
                {/* Top Suite Navigation (Adaptive 3-line menu on the left when narrow) */}
                <div className="bg-white rounded-2xl border border-slate-200 p-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex-1 min-w-0">
                        <AdaptiveOverflowBar
                            variant="pills"
                            gap={6}
                            menuButtonTitle={isKa ? 'დიაგნოსტიკის სხვა განყოფილებები' : 'More diagnostics tabs'}
                            items={[
                                {
                                    id: 'disease',
                                    label: isKa ? 'დაავადების შეფასება' : 'Disease Assessment',
                                    icon: <Stethoscope size={14} />,
                                    active: activeTab === 'disease',
                                    activeClassName: 'bg-emerald-600 text-white border-emerald-600',
                                    onClick: () => setActiveTab('disease')
                                },
                                {
                                    id: 'document',
                                    label: isKa ? 'დოკუმენტები / ანალიზი' : 'Documents & Lab',
                                    icon: <FileText size={14} />,
                                    active: activeTab === 'document',
                                    activeClassName: 'bg-indigo-600 text-white border-indigo-600',
                                    onClick: () => setActiveTab('document')
                                },
                                {
                                    id: 'agro_image',
                                    label: isKa ? 'ფოტო ინსპექტირება' : 'Photo Inspection',
                                    icon: <Camera size={14} />,
                                    active: activeTab === 'agro_image',
                                    activeClassName: 'bg-teal-600 text-white border-teal-600',
                                    onClick: () => setActiveTab('agro_image')
                                },
                                {
                                    id: 'archive',
                                    label: isKa ? 'არქივი' : 'Archive',
                                    icon: <Archive size={14} />,
                                    badge: archiveRecords.length,
                                    active: activeTab === 'archive',
                                    activeClassName: 'bg-slate-900 text-white border-slate-900',
                                    onClick: () => setActiveTab('archive')
                                }
                            ]}
                        />
                    </div>

                    {activeTab !== 'archive' && (
                        <button
                            type="button"
                            onClick={resetEditor}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                            <RefreshCw size={13} />
                            <span className="hidden sm:inline">{isKa ? 'ახალი' : 'New'}</span>
                        </button>
                    )}
                </div>

                {/* ARCHIVE TAB */}
                {activeTab === 'archive' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="relative">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={archiveSearch}
                                    onChange={e => setArchiveSearch(e.target.value)}
                                    placeholder={isKa ? 'ძიება სათაურით, ფაილით ან სექტორით...' : 'Search by title, file or sector...'}
                                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                />
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                                {(['ALL', 'AI-generated', 'Agronomist-created', 'Combined'] as const).map(cat => (
                                    <button
                                        key={cat}
                                        type="button"
                                        onClick={() => setArchiveFilter(cat)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                            archiveFilter === cat
                                                ? 'bg-slate-900 text-white border-slate-900'
                                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                        }`}
                                    >
                                        {cat === 'ALL' ? (isKa ? 'ყველა' : 'All') : cat}
                                    </button>
                                ))}
                            </div>

                            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                                {archiveLoading ? (
                                    <div className="py-10 flex items-center justify-center text-slate-400 text-xs gap-2">
                                        <Loader2 size={15} className="animate-spin" />
                                        <span>{isKa ? 'იტვირთება...' : 'Loading archive...'}</span>
                                    </div>
                                ) : filteredArchive.length === 0 ? (
                                    <div className="py-10 text-center text-xs text-slate-400">
                                        {isKa ? 'არქივში ჩანაწერები არ მოიძებნა.' : 'No archived clinical records found.'}
                                    </div>
                                ) : (
                                    filteredArchive.map(rec => {
                                        const isSelected = selectedArchiveRecord?.id === rec.id;
                                        return (
                                            <button
                                                key={rec.id}
                                                type="button"
                                                onClick={() => setSelectedArchiveRecord(rec)}
                                                className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                                                    isSelected
                                                        ? 'bg-emerald-50/60 border-emerald-400'
                                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <p className="text-xs font-bold text-slate-900 line-clamp-1">{rec.title}</p>
                                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0 ${categoryBadgeClass(rec.sourceCategory)}`}>
                                                        {rec.sourceCategory || 'AI-generated'}
                                                    </span>
                                                </div>
                                                <div className="flex items-center justify-between text-[11px] text-slate-500 gap-2">
                                                    <span className="truncate">
                                                        {rec.fileNames?.length
                                                            ? `📎 ${rec.fileNames.join(', ')}`
                                                            : rec.agronomistConclusion?.targetSectorOrPlot || (isKa ? 'პერსონალური ჩანაწერი' : 'Personal record')}
                                                    </span>
                                                    <span className="tabular-nums shrink-0">{new Date(rec.updatedAt || rec.createdAt).toLocaleDateString()}</span>
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
                            {!selectedArchiveRecord ? (
                                <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center text-slate-400 p-6">
                                    <Archive size={28} className="mb-2 opacity-60" />
                                    <p className="text-xs font-semibold text-slate-600">
                                        {isKa ? 'აირჩიეთ ჩანაწერი დეტალების სანახავად ან წასაშლელად' : 'Select an archived record to inspect or delete'}
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="text-base font-bold text-slate-900">{selectedArchiveRecord.title}</h3>
                                                <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${categoryBadgeClass(selectedArchiveRecord.sourceCategory)}`}>
                                                    {selectedArchiveRecord.sourceCategory || 'AI-generated'}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500 mt-1 tabular-nums">
                                                {new Date(selectedArchiveRecord.createdAt).toLocaleString()}
                                                {selectedArchiveRecord.agronomistConclusion?.targetSectorOrPlot
                                                    ? ` · ${selectedArchiveRecord.agronomistConclusion.targetSectorOrPlot}`
                                                    : ''}
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleLoadFromArchive(selectedArchiveRecord, false, true)}
                                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                                            >
                                                {isKa ? 'გახსნა / რედაქტირება' : 'Open / Edit'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleLoadFromArchive(selectedArchiveRecord, true, true)}
                                                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold cursor-pointer"
                                            >
                                                {isKa ? 'ასლის შექმნა' : 'Reuse'}
                                            </button>
                                            {confirmDeleteId === selectedArchiveRecord.id ? (
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleConfirmDelete(selectedArchiveRecord)}
                                                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                                                    >
                                                        {isKa ? 'დადასტურება' : 'Confirm'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteId(null)}
                                                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold cursor-pointer"
                                                    >
                                                        {isKa ? 'გაუქმება' : 'Cancel'}
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(selectedArchiveRecord.id)}
                                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                                                    title={isKa ? 'წაშლა' : 'Delete'}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {selectedArchiveRecord.imageDataUrl && (
                                        <img
                                            src={selectedArchiveRecord.imageDataUrl}
                                            alt={selectedArchiveRecord.title}
                                            className="w-full max-h-56 object-cover rounded-xl border border-slate-200"
                                        />
                                    )}

                                    {selectedArchiveRecord.fileNames && selectedArchiveRecord.fileNames.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {selectedArchiveRecord.fileNames.map((fn, i) => (
                                                <span key={i} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium flex items-center gap-1.5">
                                                    <FileText size={12} className="text-slate-500" />
                                                    <span>{fn}</span>
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {selectedArchiveRecord.agronomistConclusion?.notes && (
                                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                                            <p className="text-[11px] font-bold text-slate-500">
                                                {isKa ? 'აგრონომის დასკვნა' : 'Agronomist Conclusion'}
                                            </p>
                                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                                {selectedArchiveRecord.agronomistConclusion.notes}
                                            </p>
                                        </div>
                                    )}

                                    {selectedArchiveRecord.plan?.elements && selectedArchiveRecord.plan.elements.length > 0 && (
                                        <div className="space-y-2">
                                            <p className="text-[11px] font-bold text-slate-500">
                                                {isKa ? 'რეცეპტის შემადგენლობა' : 'Structured Recipe'}
                                            </p>
                                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                                                {selectedArchiveRecord.plan.elements.map((el, idx) => (
                                                    <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between text-xs bg-white">
                                                        <span className="font-semibold text-slate-900">{el.newItemName}</span>
                                                        <span className="font-bold text-emerald-700 tabular-nums">
                                                            {el.quantity} {el.unit}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {(selectedArchiveRecord.rawAiResult?.text || selectedArchiveRecord.rawAiResult?.summary) && (
                                        <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/80 space-y-1.5">
                                            <p className="text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                                                <Sparkles size={12} />
                                                {isKa ? 'AI შეფასება (საჭიროებს სპეციალისტის გადამოწმებას)' : 'AI-Generated Output (Requires Agronomist Review)'}
                                            </p>
                                            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                                                {selectedArchiveRecord.rawAiResult.text || selectedArchiveRecord.rawAiResult.summary}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    /* DIAGNOSTIC WORKSPACE */
                    <div className="space-y-4">
                        {/* 1. Primary Diagnostic Card (Tailored per Disease / Document / Photo mode) */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                                <div className="space-y-1.5">
                                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                        {activeTab === 'document' ? (
                                            <FileText size={16} className="text-indigo-600 shrink-0" />
                                        ) : activeTab === 'agro_image' ? (
                                            <Camera size={16} className="text-teal-600 shrink-0" />
                                        ) : (
                                            <Stethoscope size={16} className="text-emerald-600 shrink-0" />
                                        )}
                                        <span>{modeConfig.heading}</span>
                                    </h2>
                                    <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 leading-relaxed">
                                        <Info size={14} className="text-slate-400 shrink-0 mt-0.5" />
                                        <span>{modeConfig.instruction}</span>
                                    </div>
                                </div>

                                {aiError && (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-2">
                                        <div className="flex items-start gap-2">
                                            <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                                            <p className="leading-relaxed font-medium">{aiError}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => openAiManagementConsole({ tab: 'diagnostics' })}
                                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                                        >
                                            {isKa ? 'AI მართვის კონსოლის გახსნა' : 'Open AI Management Console'}
                                        </button>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            {isKa ? 'სათაური' : 'Case Title'}
                                        </label>
                                        <input
                                            type="text"
                                            value={analysisTitle}
                                            onChange={e => setAnalysisTitle(e.target.value)}
                                            placeholder={modeConfig.titlePlaceholder}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                        />
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between gap-2 mb-1">
                                            <label className="block text-[11px] font-semibold text-slate-600">
                                                {isKa ? 'სექტორი / რუკის ლოკაცია' : 'Target Sector / Map Location'}
                                            </label>
                                            {mapProps && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsMapPickerOpen(true)}
                                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap"
                                                >
                                                    <MapPin size={12} />
                                                    <span>{isKa ? 'რუკიდან მიბმა' : 'Pin on Map'}</span>
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <input
                                                type="text"
                                                list="clinical-sector-options"
                                                value={targetSector}
                                                onChange={e => setTargetSector(e.target.value)}
                                                placeholder={isKa ? 'აირჩიეთ სექტორი ან მონიშნეთ რუკაზე' : 'Select sector or pin on map'}
                                                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                            />
                                            {mapProps && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsMapPickerOpen(true)}
                                                    title={isKa ? 'რუკის გახსნა სექტორის ან GPS-ის მისაბმელად' : 'Open map to attach sector or GPS'}
                                                    className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                                                        pinnedCoords
                                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                                                    }`}
                                                >
                                                    <MapIcon size={15} />
                                                </button>
                                            )}
                                        </div>
                                        {pinnedCoords && (
                                            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-emerald-700 font-mono tabular-nums">
                                                <span className="truncate">
                                                    GPS: {pinnedCoords.lat.toFixed(5)}, {pinnedCoords.lng.toFixed(5)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setPinnedCoords(null)}
                                                    className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                                    title={isKa ? 'წაშლა' : 'Clear'}
                                                >
                                                    <X size={12} />
                                                </button>
                                            </div>
                                        )}
                                        <datalist id="clinical-sector-options">
                                            {sectorOptions.map(opt => (
                                                <option key={opt} value={opt} />
                                            ))}
                                        </datalist>
                                    </div>
                                </div>

                                {/* Mode-specific Quick Tags */}
                                <div className="flex flex-wrap gap-1.5">
                                    {modeConfig.quickTags.map(tag => (
                                        <button
                                            key={tag}
                                            type="button"
                                            onClick={() =>
                                                setSymptomsOrPrompt(prev =>
                                                    prev.includes(tag) ? prev : prev ? `${prev}, ${tag}` : tag
                                                )
                                            }
                                            className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 hover:border-emerald-200 text-[11px] font-medium transition-colors cursor-pointer"
                                        >
                                            + {tag}
                                        </button>
                                    ))}
                                </div>

                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        {modeConfig.notesLabel}
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={symptomsOrPrompt}
                                        onChange={e => setSymptomsOrPrompt(e.target.value)}
                                        placeholder={modeConfig.notesPlaceholder}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                    />
                                </div>

                                {/* Upload Zone with Save & Individual Delete for Uploaded Documents / Photos */}
                                <div className="space-y-2.5">
                                    <label className="block text-[11px] font-semibold text-slate-600">
                                        {modeConfig.uploadLabel}
                                    </label>
                                    <div
                                        onClick={() => fileInputRef.current?.click()}
                                        className="border border-dashed border-slate-300 hover:border-emerald-400 bg-slate-50/70 hover:bg-emerald-50/30 rounded-xl p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                                                <Upload size={15} />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-slate-800 truncate">
                                                    {isKa ? 'აირჩიეთ ფაილი ან ფოტო' : 'Choose file or photo'}
                                                </p>
                                                <p className="text-[11px] text-slate-500 truncate">
                                                    {activeTab === 'document'
                                                        ? 'PDF, CSV, TXT, JSON, JPG, PNG'
                                                        : 'JPG, PNG, WEBP'}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 shrink-0">
                                            {isKa ? 'ატვირთვა' : 'Browse'}
                                        </span>
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            multiple={activeTab === 'document'}
                                            accept={modeConfig.accept}
                                            onChange={handleFileUpload}
                                            className="hidden"
                                        />
                                    </div>

                                    {/* Uploaded Attachments List with Save & Delete */}
                                    {uploadedFiles.length > 0 && (
                                        <div className="space-y-2">
                                            {uploadedFiles.map(file => (
                                                <div
                                                    key={file.id}
                                                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                                                >
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        {file.dataUrl ? (
                                                            <img
                                                                src={file.dataUrl}
                                                                alt={file.name}
                                                                className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                                            />
                                                        ) : (
                                                            <FileText size={15} className="text-indigo-600 shrink-0" />
                                                        )}
                                                        <div className="min-w-0">
                                                            <p className="font-semibold text-slate-800 truncate">{file.name}</p>
                                                            {file.sizeKb > 0 && (
                                                                <p className="text-[10px] text-slate-500 tabular-nums">{file.sizeKb} KB</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveUploadedFile(file.id)}
                                                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                                                        title={isKa ? 'ფაილის წაშლა' : 'Remove file'}
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </div>
                                            ))}
                                            {primaryImageFile?.dataUrl && (
                                                <img
                                                    src={primaryImageFile.dataUrl}
                                                    alt="Uploaded sample"
                                                    className="w-full h-40 object-cover rounded-xl border border-slate-200"
                                                />
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Primary Action Row: Run AI + Direct Save Document/Case */}
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                        type="button"
                                        disabled={isAnalyzing}
                                        onClick={handleRunAiAnalysis}
                                        className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                                    >
                                        {isAnalyzing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                        <span>{isAnalyzing ? (isKa ? 'მიმდინარეობს ანალიზი...' : 'Analyzing...') : modeConfig.ctaLabel}</span>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isSaving || (uploadedFiles.length === 0 && !symptomsOrPrompt.trim())}
                                        onClick={handleSaveDocumentsOnly}
                                        className="py-2.5 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                        title={isKa ? 'ატვირთული ფაილისა და ჩანაწერის შენახვა არქივში' : 'Save uploaded files & notes to archive'}
                                    >
                                        <Save size={14} />
                                        <span>{isKa ? 'შენახვა' : 'Save'}</span>
                                    </button>
                                </div>
                            </div>

                            {/* Right Column: AI-Generated Output with Explicit Save & Delete */}
                            <div className="lg:col-span-5 bg-white rounded-2xl border border-amber-200/90 p-5 flex flex-col justify-between gap-3">
                                <div className="space-y-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                                <Sparkles size={14} className="text-amber-600 shrink-0" />
                                                <span>{isKa ? 'AI ანალიზის შედეგი' : 'AI Diagnostic Output'}</span>
                                            </h3>
                                            <p className="text-[11px] text-amber-800 mt-0.5">
                                                {isKa
                                                    ? 'საჭიროებს აგრონომის გადამოწმებას და დადასტურებას.'
                                                    : 'Requires licensed agronomist verification.'}
                                            </p>
                                        </div>
                                        {(aiSuggestedPlan || editingRecordId) && (
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={isSaving}
                                                    onClick={handleSaveOnly}
                                                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer"
                                                    title={isKa ? 'ანალიზის შენახვა' : 'Save analysis'}
                                                >
                                                    <Save size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={handleDeleteCurrentAnalysis}
                                                    className="p-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 transition-colors cursor-pointer"
                                                    title={isKa ? 'ანალიზის წაშლა' : 'Delete analysis'}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {aiSuggestedPlan ? (
                                        <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/70 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[340px] overflow-y-auto">
                                            {aiSuggestedPlan}
                                        </div>
                                    ) : (
                                        <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 space-y-1.5">
                                            <p className="text-xs font-semibold text-slate-600">
                                                {isKa ? 'შედეგი ჯერ არ არის გენერირებული' : 'No AI result generated yet'}
                                            </p>
                                            <p className="text-[11px] text-slate-400">
                                                {isKa
                                                    ? 'შეავსეთ ველი მარცხნივ და გაუშვით AI ანალიზი, ან გახსენით ქვემოთ აგრონომის დასკვნა.'
                                                    : 'Run AI analysis on the left, or open the Agronomist Conclusion section below.'}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                    <span>{isKa ? 'სულ არქივში:' : 'Saved records:'}</span>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('archive')}
                                        className="font-semibold text-emerald-700 hover:underline tabular-nums cursor-pointer"
                                    >
                                        {archiveRecords.length} {isKa ? 'ჩანაწერი →' : 'records →'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* 2. COLLAPSIBLE Agronomist Conclusion & Recipes Panel (Collapsed by Default!) */}
                        <div className="bg-white rounded-2xl border border-slate-200 overflow-visible">
                            {/* Clean, Non-Overlapping Header Bar */}
                            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                                        <ClipboardList size={16} />
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="text-sm font-bold text-slate-900 truncate">
                                            {isKa ? 'აგრონომის დასკვნა და რეცეპტები' : 'Agronomist Conclusion & Recipes'}
                                        </h3>
                                        <p className="text-[11px] text-slate-500 truncate">
                                            {isKa
                                                ? 'სურვილის შემთხვევაში გახსენით რეცეპტის შესადგენად ან მოითხოვეთ კონსულტაცია'
                                                : 'Expand to write a prescription or request a specialist consultation'}
                                        </p>
                                    </div>
                                </div>

                                {/* Numbered Agronomist Consultation Notes Badges (#1, #2...) with Hover Popover */}
                                {agronomistRecords.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] font-medium text-slate-500 mr-0.5">
                                            {isKa ? 'ჩანაწერები:' : 'Notes:'}
                                        </span>
                                        {agronomistRecords.slice(0, 8).map((rec, idx) => (
                                            <div
                                                key={rec.id}
                                                className="relative"
                                                onMouseEnter={() => setHoveredNoteId(rec.id)}
                                                onMouseLeave={() => setHoveredNoteId(prev => (prev === rec.id ? null : prev))}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => handleLoadFromArchive(rec, false, true)}
                                                    className={`h-7 min-w-[30px] px-2 rounded-lg text-[11px] font-bold tabular-nums border transition-colors cursor-pointer ${
                                                        editingRecordId === rec.id
                                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                                    }`}
                                                >
                                                    #{idx + 1}
                                                </button>

                                                {/* Hover Tooltip / Preview Card */}
                                                {hoveredNoteId === rec.id && (
                                                    <div className="absolute left-0 sm:left-auto sm:right-0 bottom-full mb-2 w-64 p-3 rounded-xl bg-slate-900 text-white shadow-xl z-[200] pointer-events-none space-y-1">
                                                        <p className="text-[10px] font-bold text-emerald-400">
                                                            {isKa ? `აგრონომის ჩანაწერი #${idx + 1}` : `Agronomist Record #${idx + 1}`}
                                                        </p>
                                                        <p className="text-xs font-semibold line-clamp-1">{rec.title}</p>
                                                        {rec.agronomistConclusion?.notes && (
                                                            <p className="text-[11px] text-slate-300 line-clamp-2 leading-snug">
                                                                {rec.agronomistConclusion.notes}
                                                            </p>
                                                        )}
                                                        <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-700/80 flex items-center justify-between">
                                                            <span className="truncate">{rec.agronomistConclusion?.authorName || 'Agronomist'}</span>
                                                            <span className="tabular-nums shrink-0">{new Date(rec.updatedAt || rec.createdAt).toLocaleDateString()}</span>
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Clean Action Controls */}
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    {onRequestConsultation && (
                                        <button
                                            type="button"
                                            onClick={onRequestConsultation}
                                            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                            <UserCheck size={14} />
                                            <span>{isKa ? 'კონსულტაციის მოთხოვნა' : 'Request Consultation'}</span>
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setIsAgronomistPanelOpen(prev => !prev)}
                                        aria-expanded={isAgronomistPanelOpen}
                                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                        <span>
                                            {isAgronomistPanelOpen
                                                ? isKa ? 'აკეცვა' : 'Collapse'
                                                : isKa ? 'გაშლა / რეცეპტი' : 'Open Editor'}
                                        </span>
                                        {isAgronomistPanelOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                    </button>
                                </div>
                            </div>

                            {/* Expanded Editor Body */}
                            {isAgronomistPanelOpen && (
                                <div className="px-5 pb-5 pt-4 border-t border-slate-100 space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                {isKa ? 'სიმძიმის ხარისხი' : 'Severity'}
                                            </label>
                                            <div className="grid grid-cols-4 gap-1.5">
                                                {SEVERITIES.map(level => (
                                                    <button
                                                        key={level}
                                                        type="button"
                                                        onClick={() => setSeverity(level)}
                                                        className={`py-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                                            severity === level
                                                                ? level === 'Critical' || level === 'Severe'
                                                                    ? 'bg-rose-600 text-white border-rose-600'
                                                                    : 'bg-slate-900 text-white border-slate-900'
                                                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        {level}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                {isKa ? 'სამიზნე სექტორი / ნაკვეთი' : 'Target Sector / Plot'}
                                            </label>
                                            <input
                                                type="text"
                                                list="clinical-sector-options"
                                                value={targetSector}
                                                onChange={e => setTargetSector(e.target.value)}
                                                placeholder={isKa ? 'აირჩიეთ ან ჩაწერეთ სექტორი' : 'Select or type sector / plot'}
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            {isKa ? 'აგრონომის დასკვნა / კომენტარი' : 'Agronomist Conclusion / Comment'}
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={conclusionNotes}
                                            onChange={e => setConclusionNotes(e.target.value)}
                                            placeholder={isKa ? 'ჩაწერეთ თქვენი პროფესიული დასკვნა და დაკვირვებები...' : 'Enter verified clinical conclusion and specialist comments...'}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                        />
                                    </div>

                                    <div className="space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                                                <Beaker size={13} className="text-emerald-600" />
                                                <span>{isKa ? 'რეცეპტის მასალები (მასალა, რაოდენობა, ერთეული)' : 'Prescription Recipe (Material, Quantity, Unit)'}</span>
                                            </label>
                                            <button
                                                type="button"
                                                onClick={handleAddRecipeRow}
                                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                            >
                                                <Plus size={13} />
                                                <span>{isKa ? 'მასალის დამატება' : 'Add Material'}</span>
                                            </button>
                                        </div>

                                        {recipeRows.length === 0 ? (
                                            <div className="p-3.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center text-xs text-slate-500">
                                                {isKa
                                                    ? 'პრეპარატები ავტომატურად არ ემატება. დააჭირეთ „მასალის დამატებას“ რეცეპტის შესადგენად.'
                                                    : 'No default chemicals are prefilled. Click "Add Material" to specify verified inputs.'}
                                            </div>
                                        ) : (
                                            <div className="space-y-2">
                                                {recipeRows.map((row, idx) => (
                                                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                                                        <input
                                                            type="text"
                                                            value={row.newItemName}
                                                            onChange={e => handleUpdateRecipeRow(idx, { newItemName: e.target.value })}
                                                            placeholder={isKa ? 'მასალის / პრეპარატის დასახელება' : 'Material / product name'}
                                                            className="col-span-6 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                                        />
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            value={row.quantity || ''}
                                                            onChange={e => handleUpdateRecipeRow(idx, { quantity: parseFloat(e.target.value) || 0 })}
                                                            placeholder={isKa ? 'რაოდ.' : 'Qty'}
                                                            className="col-span-3 px-3 py-2 rounded-xl border border-slate-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                                        />
                                                        <select
                                                            value={row.unit}
                                                            onChange={e => handleUpdateRecipeRow(idx, { unit: e.target.value })}
                                                            className="col-span-2 px-2 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                                        >
                                                            {UNITS.map(u => (
                                                                <option key={u} value={u}>
                                                                    {u}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveRecipeRow(idx)}
                                                            className="col-span-1 p-2 rounded-lg text-rose-500 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                                                            title={isKa ? 'წაშლა' : 'Remove'}
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                {isKa ? 'დამუშავების ინსტრუქცია' : 'Treatment Notes'}
                                            </label>
                                            <textarea
                                                rows={2}
                                                value={treatmentNotes}
                                                onChange={e => setTreatmentNotes(e.target.value)}
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                {isKa ? 'კვების პროტოკოლი' : 'Nutrition Notes'}
                                            </label>
                                            <textarea
                                                rows={2}
                                                value={nutritionNotes}
                                                onChange={e => setNutritionNotes(e.target.value)}
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                {isKa ? 'პრევენცია' : 'Prevention'}
                                            </label>
                                            <textarea
                                                rows={2}
                                                value={preventionNotes}
                                                onChange={e => setPreventionNotes(e.target.value)}
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                            />
                                        </div>
                                    </div>

                                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                                            <span>
                                                {canDispatchToAgronomy
                                                    ? isKa
                                                        ? 'შენახვა არ ჩამოწერს საწყობის მარაგს.'
                                                        : 'Saving never deducts warehouse inventory.'
                                                    : isKa
                                                    ? 'პერსონალური რეჟიმი: ინახება პირად არქივში.'
                                                    : 'Personal mode: saved privately to your archive.'}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={isSaving || isDispatching}
                                                onClick={handleSaveOnly}
                                                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                            >
                                                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                                <span>{isKa ? 'შენახვა' : 'Save'}</span>
                                            </button>

                                            {canDispatchToAgronomy && (
                                                <button
                                                    type="button"
                                                    disabled={isSaving || isDispatching}
                                                    onClick={handleSaveAndDispatchToAgronomy}
                                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                                >
                                                    {isDispatching ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                                    <span>{isKa ? 'შენახვა და აგრონომიაში დამატება' : 'Save & Add to Agronomy'}</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Interactive Floating Diagnostics Map Modal (Sector & GPS Attachment + Right-Click/Long-Press Menu) */}
            {isMapPickerOpen && mapProps && (
                <div className="fixed inset-0 z-[7000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fade-in">
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl h-[82vh] flex flex-col overflow-hidden">
                        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
                            <div className="min-w-0">
                                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                    <MapPin size={16} className="text-emerald-600 shrink-0" />
                                    <span className="truncate">
                                        {isKa ? 'სექტორის ან ლოკაციის მიბმა დიაგნოზზე' : 'Attach Sector or GPS Location to Diagnosis'}
                                    </span>
                                </h3>
                                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                    {isKa
                                        ? 'დააწკაპუნეთ სექტორზე ან ნებისმიერ წერტილზე · მარჯვენა კლიკით ან ხანგრძლივი შეხებით გახსენით მენიუ.'
                                        : 'Click a sector or any map point · Right-click or long-press for Diagnostics menu.'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsMapPickerOpen(false)}
                                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="flex-1 relative min-h-0 bg-slate-100">
                            <MapComponent
                                {...mapProps}
                                showSearch={true}
                                onSelectFeature={(featureId) => {
                                    if (!featureId) return;
                                    const feat = (mapProps.plantationFeatures || []).find((f) => f.id === featureId);
                                    if (feat?.name) {
                                        setTargetSector(feat.name);
                                        toast.success(
                                            isKa
                                                ? `სექტორი მიება დიაგნოზს: ${feat.name}`
                                                : `Sector attached: ${feat.name}`
                                        );
                                    }
                                }}
                                onMapClick={(ll) => {
                                    setPinnedCoords({ lat: ll.lat, lng: ll.lng });
                                    const coordTag = `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`;
                                    setTargetSector((prev) => {
                                        const clean = prev.replace(/\s*\(GPS:[^)]*\)/g, '').trim();
                                        return clean ? `${clean} (GPS: ${coordTag})` : `GPS: ${coordTag}`;
                                    });
                                    toast.success(
                                        isKa
                                            ? `ლოკაცია მიება: ${coordTag}`
                                            : `Location pinned: ${coordTag}`
                                    );
                                }}
                                onMapContextMenu={(pt, coords) => {
                                    setDiagMapContextMenu({ x: pt.x, y: pt.y, coordinates: coords });
                                }}
                            >
                                {pinnedCoords && (
                                    <Marker position={[pinnedCoords.lat, pinnedCoords.lng]} />
                                )}
                            </MapComponent>
                        </div>

                        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                            <div className="text-xs text-slate-600 truncate">
                                <span className="font-semibold text-slate-900">{isKa ? 'მიბმული:' : 'Attached:'}</span>{' '}
                                {targetSector || (isKa ? 'ჯერ არ არის არჩეული' : 'None selected')}
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsMapPickerOpen(false)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                                {isKa ? 'დადასტურება' : 'Confirm Location'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Diagnostics Right-Click / Long-Press Contextual Map Menu */}
            <MapContextMenu
                state={diagMapContextMenu}
                title={isKa ? 'დიაგნოსტიკის მენიუ' : 'Diagnostics Map Menu'}
                onClose={() => setDiagMapContextMenu(null)}
                items={[
                    {
                        id: 'attach_gps',
                        label: isKa ? 'ამ წერტილის მიბმა დიაგნოზზე' : 'Attach This Point to Diagnosis',
                        icon: <Crosshair className="w-4 h-4 text-emerald-600" />,
                        onClick: () => {
                            const coords = diagMapContextMenu?.coordinates;
                            if (!coords) return;
                            setPinnedCoords(coords);
                            const coordTag = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
                            setTargetSector((prev) => {
                                const clean = prev.replace(/\s*\(GPS:[^)]*\)/g, '').trim();
                                return clean ? `${clean} (GPS: ${coordTag})` : `GPS: ${coordTag}`;
                            });
                            setIsMapPickerOpen(false);
                            toast.success(isKa ? `GPS მიება დიაგნოზს: ${coordTag}` : `GPS attached: ${coordTag}`);
                        }
                    },
                    {
                        id: 'switch_disease',
                        label: isKa ? 'დაავადების შეფასება' : 'Disease Assessment',
                        icon: <Stethoscope className="w-4 h-4 text-emerald-600" />,
                        onClick: () => {
                            setActiveTab('disease');
                            setIsMapPickerOpen(false);
                        }
                    },
                    {
                        id: 'switch_document',
                        label: isKa ? 'დოკუმენტები & ლაბ-ანალიზი' : 'Documents & Lab Analysis',
                        icon: <FileText className="w-4 h-4 text-indigo-600" />,
                        onClick: () => {
                            setActiveTab('document');
                            setIsMapPickerOpen(false);
                        }
                    },
                    {
                        id: 'switch_photo',
                        label: isKa ? 'ფოტო-ინსპექტირება' : 'Photo Inspection',
                        icon: <Camera className="w-4 h-4 text-teal-600" />,
                        onClick: () => {
                            setActiveTab('agro_image');
                            setIsMapPickerOpen(false);
                        }
                    },
                    ...(onRequestConsultation
                        ? [
                              {
                                  id: 'book_agro',
                                  label: isKa ? 'აგრონომის კონსულტაცია' : 'Request Agronomist',
                                  icon: <UserCheck className="w-4 h-4 text-emerald-700" />,
                                  onClick: () => {
                                      setIsMapPickerOpen(false);
                                      onRequestConsultation();
                                  }
                              }
                          ]
                        : []),
                    {
                        id: 'copy_gps',
                        label: isKa ? 'GPS კოორდინატის კოპირება' : 'Copy GPS Coordinates',
                        icon: <Copy className="w-4 h-4 text-slate-500" />,
                        onClick: () => {
                            const coords = diagMapContextMenu?.coordinates;
                            if (!coords) return;
                            navigator.clipboard?.writeText(`${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
                            toast.success(isKa ? 'კოორდინატი დაკოპირდა' : 'Coordinates copied');
                        }
                    }
                ]}
            />
        </div>
    );
};

export default AiAnalysisSuite;
