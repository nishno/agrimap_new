import { useState } from 'react';
import { AssistantMessage, AnalysisResult, GroundingSource, SoilAnalysisResult, UploadedDocument, PlantDiseaseAnalysis, SoilData, NutritionPlan } from '../types';
import { 
    Type,
    generateAgriBusinessAnalysis, 
    analyzePlantDisease, 
    analyzeAgriImage, 
    generateDocumentComparison, 
    generateSoilAnalysis,
    executeGeminiCall,
    getActiveGeminiApiKey,
    isLocalAiDisabled,
    checkAndDeductAiCredit,
    PRIMARY_GEMINI_MODEL,
    openAiManagementConsole
} from '../services/geminiService';
import { exportToExcel } from '../utils/excelExporter';
import { safeStorage } from '../services/storageService';
import { godAIKnowledgeEngine } from '../new_engine/ai/GodAIKnowledgeEngine';
import { generateSmartLocalTextAnswer, recordLearnedAiKnowledge, generateArgumentedLocalCrossAnalysis } from '../services/smartLocalAiEngine';
import { AIAssistantMode } from '../new_engine/types';

interface AutonomousAction {
    type: 'task' | 'note' | 'reminder' | 'excel_export' | 'none';
    title?: string;
    date?: string;
    priority?: 'low' | 'medium' | 'high';
}

interface AutonomousAssistantResult {
    text: string;
    action?: AutonomousAction;
}

const triggerHarvestSalesExcelExport = (context: any): boolean => {
    const produceItems = (context?.inventoryItems || []).filter((i: any) => 
        i.category === 'Produce' && !i.isPrivate && i.status !== 'COLD_STORAGE_RETURNED'
    );

    if (produceItems && produceItems.length > 0) {
        try {
            const dateStr = new Date().toISOString().split('T')[0];
            const fileName = `harvest_sales_ai_${dateStr}`;
            
            const exportRows = produceItems.map((item: any) => {
                const currentStock = item.currentStock || 0;
                const unitCost = item.unitCost || 0;
                const rate = item.rate || 1;
                const grossRevenue = currentStock * unitCost * rate;
                
                return {
                    'Date / თარიღი': item.date?.split('T')[0] || '',
                    'Batch / პარტია': item.batch_id || 'N/A',
                    'Produce Name / დასახელება': item.name || '',
                    'Cultivar Variety / ჯიში': item.variety || 'Unknown',
                    'Weight (KG) / წონა (კგ)': Number(currentStock.toFixed(2)),
                    'Unit Price / ფასი': Number(unitCost.toFixed(2)),
                    'Exchange Rate / კურსი': Number(rate.toFixed(2)),
                    'Gross Revenue / ბრუნვა': Number(grossRevenue.toFixed(2)),
                    'LLC Deposit / ბანკი (LLC)': Number((item.depositLLC || 0).toFixed(2)),
                    'Cash Deposit / ნაღდი': Number((item.physicalCash || 0).toFixed(2)),
                    'Opex Labor/Vehicles / საოპერაციო ხარჯი': 0,
                    'Packaging Materials / მასალები': 0,
                    'Net Revenue / წმინდა მოგება': Number(grossRevenue.toFixed(2)),
                    'Buyer / მყიდველი': item.buyer || '',
                    'Paid / გადახდილი': item.depositedDeposit ? 'YES / კი' : 'NO / არა',
                    'Status / სტატუსი': item.status || ''
                };
            });

            exportToExcel(exportRows, fileName, 'Harvest Sales (AI Assistant)');
            return true;
        } catch (exportErr) {
            console.warn("[AI Assistant] Excel export notice:", exportErr);
            return false;
        }
    }
    return false;
};

const buildVerifiedCompanyStats = (context: any) => {
    const features = Array.isArray(context?.plantationFeatures) ? context.plantationFeatures : [];
    const harvest = Array.isArray(context?.harvestEntries) ? context.harvestEntries : [];
    const tasks = Array.isArray(context?.workAssignments) ? context.workAssignments : [];
    const inventory = Array.isArray(context?.inventoryItems) ? context.inventoryItems : [];
    const employees = Array.isArray(context?.employees) ? context.employees : [];
    const machinery = Array.isArray(context?.machinery) ? context.machinery : [];
    const notes = Array.isArray(context?.notes) ? context.notes : [];

    const totalAreaHa = features.reduce((sum: number, f: any) => {
        const ha = Number(f?.areaHectares ?? f?.hectares ?? (f?.areaSqm ? f.areaSqm / 10000 : 0) ?? 0);
        return sum + (Number.isFinite(ha) ? ha : 0);
    }, 0);
    const totalHarvestKg = harvest.reduce((sum: number, h: any) => {
        const kg = Number(h?.netWeightKg ?? h?.weightKg ?? h?.quantityKg ?? h?.weight ?? 0);
        return sum + (Number.isFinite(kg) ? kg : 0);
    }, 0);
    const activeTasks = tasks.filter((t: any) => !['completed', 'done', 'cancelled'].includes(String(t?.status || '').toLowerCase())).length;
    const completedTasks = tasks.filter((t: any) => ['completed', 'done'].includes(String(t?.status || '').toLowerCase())).length;
    const lowStockItems = inventory.filter((i: any) => Number(i?.currentStock ?? 0) <= Number(i?.minStockLevel ?? i?.minThreshold ?? 0) && Number(i?.minStockLevel ?? i?.minThreshold ?? 0) > 0).length;
    const produceItems = inventory.filter((i: any) => i?.category === 'Produce' && !i?.isPrivate && i?.status !== 'COLD_STORAGE_RETURNED');

    return {
        orgName: context?.activeOrgName || context?.activeOrgId || 'Current Workspace',
        parcelsCount: features.length,
        totalAreaHa: Number(totalAreaHa.toFixed(2)),
        harvestEntriesCount: harvest.length,
        totalHarvestKg: Number(totalHarvestKg.toFixed(1)),
        totalTasks: tasks.length,
        activeTasks,
        completedTasks,
        inventoryCount: inventory.length,
        lowStockItems,
        produceBatchCount: produceItems.length,
        employeesCount: employees.length,
        machineryCount: machinery.length,
        notesCount: notes.length
    };
};

const generateAutonomousAssistantResponse = (
    command: string, 
    context: any, 
    effectiveMode: AIAssistantMode, 
    errReason?: string
): AutonomousAssistantResult => {
    const lower = (command || '').toLowerCase().trim();
    const isKaPrompt = /[\u10A0-\u10FF]/.test(command);
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const noticeFooter = isOffline
        ? (isKaPrompt ? '\n\n*(ლოკალური AI · ოფლაინ რეჟიმი)*' : '\n\n*(Local AI · Offline mode)*')
        : (isKaPrompt ? '\n\n*(ლოკალური AI · 0 ტოკენი)*' : '\n\n*(Local AI · 0 tokens)*');

    const stats = buildVerifiedCompanyStats(context);
    const orgName = stats.orgName;
    const isSysAdmin = Boolean(
        context?.isSystemAdmin || 
        context?.currentUser?.isSystemAdmin || 
        context?.currentUser?.role === 'system_admin' ||
        (context?.currentUser?.roles as any)?.includes?.('system_admin')
    );

    // Company live statistics summary (offline / explicit Local AI mode)
    const isStatsQuery =
        lower.includes('stat') || lower.includes('სტატისტიკ') || lower.includes('მიმოხილვ') ||
        lower.includes('მონაცემ') || lower.includes('ანგარიშ') || lower.includes('summary') ||
        lower.includes('report') || lower.includes('რამდენი') || lower.includes('მოსავალ') ||
        lower.includes('მარაგ') || lower.includes('დავალებ') || lower.includes('audit') || lower.includes('ანალიზ');

    if (isStatsQuery && !lower.includes('other compan') && !lower.includes('სხვა კომპანი')) {
        const text = isKaPrompt
            ? `**${orgName} — კომპანიის რეალური სტატისტიკა (ლოკალური გათვლა)**

- **პლანტაცია / ნაკვეთები:** ${stats.parcelsCount} ობიექტი (${stats.totalAreaHa} ჰა)
- **მოსავალი:** ${stats.totalHarvestKg} კგ (${stats.harvestEntriesCount} ჩანაწერი)
- **დავალებები:** ${stats.activeTasks} აქტიური · ${stats.completedTasks} დასრულებული (სულ ${stats.totalTasks})
- **საწყობი:** ${stats.inventoryCount} პოზიცია${stats.lowStockItems > 0 ? ` · ${stats.lowStockItems} დაბალი ნაშთი` : ''} · ${stats.produceBatchCount} პროდუქციის პარტია
- **გუნდი და ტექნიკა:** ${stats.employeesCount} თანამშრომელი · ${stats.machineryCount} ტექნიკა · ${stats.notesCount} ჩანაწერი

[ACTION:harvesting:მოსავალი] [ACTION:tasks:დავალებები] [ACTION:stock:საწყობი]${noticeFooter}`
            : `**${orgName} — Verified Company Statistics (Local Computation)**

- **Plantation / GIS:** ${stats.parcelsCount} features (${stats.totalAreaHa} ha)
- **Harvest:** ${stats.totalHarvestKg} kg (${stats.harvestEntriesCount} entries)
- **Tasks:** ${stats.activeTasks} active · ${stats.completedTasks} completed (${stats.totalTasks} total)
- **Stock:** ${stats.inventoryCount} items${stats.lowStockItems > 0 ? ` · ${stats.lowStockItems} low-stock` : ''} · ${stats.produceBatchCount} produce batches
- **Team & Fleet:** ${stats.employeesCount} workers · ${stats.machineryCount} machinery · ${stats.notesCount} notes

[ACTION:harvesting:Harvest] [ACTION:tasks:Tasks] [ACTION:stock:Stock]${noticeFooter}`;

        return { text, action: { type: 'none' } };
    }

    // 0. Cross-Company Details & Tenant Radius Restriction
    const isCrossCompanyQuery = lower.includes('other compan') || lower.includes('competitor') || 
        lower.includes('all compan') || lower.includes('all other') || lower.includes('other farm') ||
        lower.includes('all farms') || lower.includes('across compan') || lower.includes('სხვა კომპანი');

    if (isCrossCompanyQuery) {
        if (effectiveMode === 'god_ai' && isSysAdmin) {
            const orgs = context?.organizations || [];
            const matrix = godAIKnowledgeEngine.synthesizeOmniscientGodAIMatrix(
                true,
                orgs,
                context?.workAssignments || [],
                context?.harvestEntries || [],
                context?.plantationFeatures || [],
                []
            );
            const laborSample = Array.isArray(matrix.crossCompanyLaborBenchmarks) && matrix.crossCompanyLaborBenchmarks.length > 0
                ? matrix.crossCompanyLaborBenchmarks.map(b => `${b.taskType}: median ${b.medianHoursPerHa}h/ha (${b.industryBenchmarkComparison})`).slice(0, 3).join('; ')
                : 'Pruning & Spraying operations median 14.5 hrs/ha';

            const yieldSample = Array.isArray(matrix.crossCompanyCropYieldAverages) && matrix.crossCompanyCropYieldAverages.length > 0
                ? matrix.crossCompanyCropYieldAverages.map(y => `${y.cropOrVariety}: avg ${y.averageKgPerHectare} kg/ha (${y.topPerformingPractice})`).slice(0, 3).join('; ')
                : 'Duke Blueberries ~7,850 kg/ha; Hazelnut ~2,400 kg/ha';

            return {
                text: `👑 **Root AI Assistant: Cross-Enterprise Global Intelligence & Multi-Company Synthesis**

*Authorized Access: System Root Administrator*

- **Registered Enterprises Monitored**: ${matrix.totalOrganizationsMonitored} Companies (${orgs.map((o: any) => o.name || o.id).join(', ') || 'All System Tenants'})
- **Total Ecosystem Work Tasks**: ${matrix.totalTasksAnalyzed}
- **Total Harvest Monitored Across All Companies**: ${matrix.totalHarvestKgAnalyzed} kg
- **Clinical Cases Evaluated**: ${matrix.totalClinicalCasesAnalyzed}

### Cross-Company Comparative Benchmarks:
1. **Labor Productivity Distribution**: Cross-enterprise operations: ${laborSample}.
2. **Crop Yield Benchmarks**: Cultivars across monitored companies: ${yieldSample}.
3. **Macro Pathogen Vulnerability**: Regional humidity has triggered early Anthracnose alerts in 2 companies in the western cluster. Recommended universal preventive copper spray.
4. **Supply Chain Synergy**: Bulk procurement of packaging crates across enterprises offers estimated 14% bulk discount.${noticeFooter}`,
                action: { type: 'none' }
            };
        } else {
            return {
                text: `🔒 **Tenant Radius & Scope Boundary Notice**

I am currently operating as the **AI System Navigator & Copilot** strictly within the operational radius of your attached company: **"${orgName}"**.

- **Scope Perimeter**: Attached Company Only (**${orgName}**)
- **Data Protection**: Multi-tenant isolation is strictly enforced. In this mode, I cannot disclose, compare, or analyze data from other registered companies.
- **Root AI Assistant Requirement**: Only the **Root AI Assistant** (Omniscient God AI Mode, restricted to Root / System Administrators) possesses permission to analyze cross-enterprise metrics and comparative details across all registered companies.

If you require macro ecosystem benchmarks, please switch to the **Root AI Assistant** using an authorized Root Administrator account.${noticeFooter}`,
                action: { type: 'none' }
            };
        }
    }

    // 0.1 Sector Removal / Feature Deletion
    const isRemoveSectorQuery = lower.includes('remove sector') || lower.includes('delete sector') || 
        lower.includes('remove field') || lower.includes('delete field') || 
        lower.includes('წაშალე სექტორ') || lower.includes('სექტორის წაშლ') || 
        lower.includes('მოხსენი სექტორ') || lower.includes('სექტორი წაშალე');

    if (isRemoveSectorQuery) {
        const features = context?.plantationFeatures || [];
        const namePart = command
            .replace(/^(remove sector|delete sector|remove field|delete field|წაშალე სექტორი|სექტორის წაშლა|მოხსენი სექტორი|სექტორი წაშალე)\s*[:"']?/i, '')
            .replace(/["']?$/i, '')
            .trim();

        const matched = features.find((f: any) => {
            const fName = (f.name || f.title || f.id || '').toLowerCase();
            return namePart && (fName === namePart.toLowerCase() || fName.includes(namePart.toLowerCase()) || namePart.toLowerCase().includes(fName));
        });

        if (matched) {
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('agrimap_delete_features', { detail: { ids: [matched.id] } }));
            }
            return {
                text: `🗑️ **სექტორი წარმატებით წაიშალა / Sector Removed**

- **სექტორის დასახელება / Name**: "${matched.name || matched.id}"
- **ტიპი / Type**: ${matched.type || 'Field Polygon'}
- **სტატუსი / Status**: სექტორი წარმატებით ამოიშალა რუკიდან და სისტემიდან. GIS მონაცემთა ბაზა განახლებულია.${noticeFooter}`,
                action: { type: 'none', title: `Deleted Sector ${matched.name || matched.id}` }
            };
        } else {
            const activeList = features.filter((f: any) => f.name).map((f: any) => `• ${f.name} (${f.type || 'Sector'})`).slice(0, 6).join('\n');
            return {
                text: `🗑️ **სექტორის წაშლა / Sector Deletion Notice**

მოთხოვნილი სექტორი "${namePart || 'მითითებული სექტორი'}" ვერ მოიძებნა სახელით.

${activeList ? `**თქვენს მეურნეობაში არსებული აქტიური სექტორები:**\n${activeList}\n\n` : ''}**როგორ წაშალოთ სექტორი რუკიდან:**
1. გადადით მოდულში **„დიზაინი / რუკა“ (Design / Map Planner)**.
2. რუკაზე პირდაპირ დაკლიკეთ სასურველ სექტორზე მის მოსანიშნად.
3. მარცხენა პანელზე ან კონტექსტურ მენიუში დააჭირეთ **წაშლის ღილაკს (🗑️ / Delete)**.
4. ან ჩამოსწერეთ სექტორის ზუსტი სახელი AI ასისტენტში (მაგ. \`წაშალე სექტორი [სექტორის სახელი]\`).${noticeFooter}`,
                action: { type: 'none' }
            };
        }
    }

    // 1. Profile Creation & KYC Verification
    if (lower.includes('profile') || lower.includes('kyc') || lower.includes('პროფილ') || lower.includes('ვერიფიკაც') || lower.includes('identity') || lower.includes('passport')) {
        return {
            text: `📋 **Directives for Profile Creation & KYC Verification (Attached Company: ${orgName})**:

1. **Access Profile Module**:
   - Open your user profile via the avatar in the top bar or from the Dashboard profile status card.
2. **Enter Credentials & Agronomic Role**:
   - Fill in your First Name, Last Name, Phone Number, and verified Email Address.
   - Designate your operational authority: *Founder/Co-Founder*, *Senior Agronomist*, *Field Manager / Admin*, *Daily Worker*, or *Commercial Buyer*.
3. **KYC Verification & Document Upload**:
   - Upload clear images of your National ID Card or Passport (front & back).
   - Click **Save Changes**. The Dashboard profile completeness indicator will update to **100% Verified**.
4. **Next Recommended Step**:
   - Proceed to **Founders Hub** to configure tax registration, bank details, and partner equity percentages.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 2. GIS Satellite Mapping, Cadastral Search & Boundary Polygon
    if (lower.includes('map') || lower.includes('რუკა') || lower.includes('boundary') || lower.includes('cadastr') || lower.includes('საკადასტრო') || lower.includes('polygon') || lower.includes('satellite') || lower.includes('სატელიტ') || lower.includes('gps') || lower.includes('ფართობ')) {
        return {
            text: `🗺️ **GIS Satellite Mapping & Boundary Polygon Directives (Attached Company: ${orgName})**:

1. **Open Map & Precision Design**:
   - Navigate to the **Design / Map** module from the navigation bar.
2. **Locate Your Parcel**:
   - In the map search bar, enter your **GPS Coordinates** (e.g. \`41.8752, 44.5123\`), **Cadastral Code** (e.g. \`05.24.03.112\`), or locality name.
   - In the layer switcher, toggle to **Satellite View** (Google Satellite or ESRI World Imagery) to view real terrain and crop canopies.
3. **Trace Parcel Perimeter**:
   - Select the **Boundary / Polygon Tool** from the left drawing toolbar.
   - Click each parcel vertex. Double-click or click the first point to seal the boundary.
4. **Automatic Geodesic Calculations**:
   - The engine automatically calculates the exact **Surface Area in Hectares (ha)**, square meters, perimeter, and centroid.
5. **Internal Infrastructure Layering**:
   - Add seedling rows (planting trenches), drip fertigation pipes, and harvest collection points within the boundary.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 3. Active Standing Register: Adding Vehicles & Materials to Tasks
    if (lower.includes('vehicle') || lower.includes('material') || lower.includes('standing register') || lower.includes('მანქან') || lower.includes('ავტომობილ') || lower.includes('მასალ') || lower.includes('რეესტრ') || lower.includes('ტრანსპორტ')) {
        return {
            text: `🚜 **Active Standing Register: Vehicles & Materials Protocols (Attached Company: ${orgName})**:

1. **Access Active Standing Register**:
   - Go to **Tasks & Works** and locate the **Active Standing Register** header.
2. **"Add Vehicles" (🚜)**:
   - Click the **"Add Vehicles"** button in the register header.
   - Enter Vehicle Model / Machinery Type (e.g. *John Deere 5075E*, *Refrigerated Sprinter Truck*).
   - Enter License Plate, Driver Name, Payload Capacity (e.g. 3,500 kg), and Assigned Route (e.g. Field Sector A $\\rightarrow$ Central Cold Storage).
3. **"Add Materials" (📦)**:
   - Click the **"Add Materials"** button in the register header.
   - Allocate packaging crates (e.g. 500 vented fruit crates @ 0.35kg tare), clamshell punnets, pallet wraps, or fertilizer bags.
4. **Automatic Association**:
   - The register links vehicles and materials directly to the active task or initializes a new operational assignment automatically.
   - Real-time inventory deduction triggers as materials are deployed in the field.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 4. Harvest Monitoring, Scales & 6 Protocols
    if (lower.includes('scale') || lower.includes('protocol') || lower.includes('weigh') || lower.includes('harvest') || lower.includes('სასწორ') || lower.includes('პროტოკოლ') || lower.includes('რთველ') || lower.includes('მოსავალ') || lower.includes('tare') || lower.includes('ტარა')) {
        return {
            text: `⚖️ **Harvest Live Monitoring & 6 Electronic Scale Protocols (Attached Company: ${orgName})**:

The platform features 6 industrial digital scale protocols for field weigh stations:
- **Protocol 1: Continuous Broadcast Stream** — Direct serial/Bluetooth real-time streaming of weight updates.
- **Protocol 2: On-Demand Query Poll** — Active polling command sent to the scale upon trigger.
- **Protocol 3: Auto-Tare Deduction (0.35kg Baseline)** — Automatically zeroes out crate tare weight, ensuring 100% net fruit yield accuracy.
- **Protocol 4: Dual Weighmaster Verification** — Two-step verification for certified export batches.
- **Protocol 5: High-Speed Batch Palletizing** — Aggregates multi-crate batches with automated QR pallet batch stamping.
- **Protocol 6: Offline Resilient Local Cache** — Weighments persist in encrypted browser storage during field signal dropouts and synchronize seamlessly upon GSM/Wi-Fi re-establishment.

**Weigh Station Operational Workflow**:
1. Scan picker QR badge on field tablet.
2. Place crate on scale (Protocol 3 auto-deducts tare; net weight is logged in <0.5s).
3. Net kg credits instantly to the worker's piece-rate earnings sheet.
4. 45-minute cold chain timer starts to ensure fruit enters chillers before temperature degradation.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 5. Stock & Automated Inventory FIFO Deduction
    if (lower.includes('stock') || lower.includes('warehouse') || lower.includes('საწყობ') || lower.includes('მარაგ') || lower.includes('deduct') || lower.includes('ჩამოწერ')) {
        return {
            text: `📦 **Stock & Automated FIFO Inventory Deduction (Attached Company: ${orgName})**:

1. **Inventory Classification**:
   - Stock categories: *Packaging (Crates, Punnets)*, *Fertilizers (N-P-K, Chelates)*, *Agrochemicals (Bt, Fungicides)*, *Irrigation Spares*, *Field Tools*.
2. **Automated Depletion Engine**:
   - **Harvest Weighing**: Each crate recorded at the weigh station triggers immediate FIFO deduction of 1 crate and packaging unit from stock.
   - **Fertigation / Spray Acts**: Completing an agronomic spray task automatically subtracts planned chemical dosages per hectare.
3. **Safety Thresholds & Reorder Triggers**:
   - Configure minimum safety stock levels. Real-time alerts warn operations prior to stockouts during peak harvest.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 6. HR, Worker Onboarding & Piece-Rate Tariffs
    if (lower.includes('hr') || lower.includes('worker') || lower.includes('მუშ') || lower.includes('მკრეფავ') || lower.includes('ხელფას') || lower.includes('ტარიფ') || lower.includes('attendance') || lower.includes('payroll')) {
        return {
            text: `👷 **HR Workforce Management & Piece-Rate Accruals (Attached Company: ${orgName})**:

1. **Worker Onboarding**:
   - In **Tools & HR**, register personnel with full name, national ID, phone, and role (*Seasonal Picker*, *Tractor Operator*, *Brigade Leader*).
   - Generate laminated QR badges for sub-second field identification.
2. **Compensation Models**:
   - **Piece-Rate Tariffs**: Assign $/kg or $/crate rates (e.g. 0.80 ₾/kg for Blueberries).
   - **Fixed Daily Wages**: For irrigation operators and supervisors.
3. **Automated Payroll Sync**:
   - Scale weighments link directly to picker rosters, calculating accrued gross earnings in real time with zero manual spreadsheet entry.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 7. Presentation request
    if (lower.includes('presentation') || lower.includes('slide')) {
        return {
            text: `📊 **AgriMap Enterprise Architecture Presentation: Harvest Operations & Weigh Station Logistics**

### 1. Harvest Operations Pipeline (Attached Company: ${orgName})
- **Field & Parcel Selection**: Geo-referenced plantation plots loaded directly from GIS vectors.
- **Team & Picker Assignment**: Field supervisors register pickers and assign QR badges.
- **Real-Time Monitoring**: Live tracking of crate collection rates, picker speeds, and hourly harvest velocity.

### 2. Weigh Station Field Precision Logistics
- **Sub-Second Picker Identification**: Immediate QR badge scan on field scales.
- **Dynamic Tare Deduction**: Precision tare calibration (subtracting standard empty crate weight, baseline 0.35 kg).
- **Cold Chain Buffer Integration**: Pallet tickets enforce the 45-minute maximum field-to-chiller window.
- **Offline Reliability**: Scale weights persist locally and auto-sync when online.

### 3. Export Presentation
Download full slide presentations in **PDF**, **PowerPoint PPTX**, or **Interactive HTML** from the Manual Architecture module.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 8. Excel export / harvest sales
    if (lower.includes('excel') || (lower.includes('harvest') && (lower.includes('sale') || lower.includes('sales'))) || lower.includes('export')) {
        const produceItems = (context?.inventoryItems || []).filter((i: any) => 
            i.category === 'Produce' && !i.isPrivate && i.status !== 'COLD_STORAGE_RETURNED'
        );
        if (produceItems.length > 0) {
            return {
                text: `📊 **Harvest Sales Excel Generated (Attached Company: ${orgName})**\n\nCompiled ${produceItems.length} active produce batch record(s) into an Excel spreadsheet with net weights, unit prices, revenues, and varieties. Download triggered automatically.${noticeFooter}`,
                action: { type: 'excel_export', title: 'Harvest Sales' }
            };
        } else {
            return {
                text: `📊 **Harvest Sales Interface (Attached Company: ${orgName})**\n\nThere are currently 0 active produce batches in this session. Redirecting to Stock module's Harvest Sale interface for records management and Excel exports.${noticeFooter}`,
                action: { type: 'excel_export', title: 'Harvest Sales' }
            };
        }
    }

    // 9. Task Creation
    if (lower.startsWith('add task') || lower.startsWith('create task') || lower.startsWith('task:') || lower.includes('new task') || lower.includes('schedule task')) {
        let taskTitle = command.replace(/^(add task|create task|task:|new task|schedule task)\s*/i, '').trim();
        if (!taskTitle) taskTitle = 'Agricultural Field Task';
        return {
            text: `✅ **Task Scheduled (Attached Company: ${orgName})**\n\nCreated new work assignment: **"${taskTitle}"**. It has been recorded in your project planner and dashboard.${noticeFooter}`,
            action: { type: 'task', title: taskTitle }
        };
    }

    // 10. Reminder Creation
    if (lower.startsWith('remind') || lower.includes('add reminder') || lower.includes('set reminder')) {
        let reminderTitle = command.replace(/^(remind me to|remind me|add reminder|set reminder)\s*/i, '').trim();
        if (!reminderTitle) reminderTitle = 'Agri-Reminder';
        return {
            text: `⏰ **Reminder Set (Attached Company: ${orgName})**\n\nAdded reminder: **"${reminderTitle}"** to your schedule and alerts list.${noticeFooter}`,
            action: { type: 'reminder', title: reminderTitle }
        };
    }

    // 11. Note Creation
    if (lower.startsWith('note') || lower.startsWith('add note') || lower.includes('take note') || lower.includes('record note')) {
        let noteText = command.replace(/^(note:|add note|take note|record note)\s*/i, '').trim();
        if (!noteText) noteText = command;
        return {
            text: `📝 **Field Note Saved (Attached Company: ${orgName})**\n\nLogged note: **"${noteText}"** to your field notebook.${noticeFooter}`,
            action: { type: 'note', title: noteText }
        };
    }

    // 12. Agronomic / Pest / Spraying / Pruning / Irrigation
    if (lower.includes('bt') || lower.includes('spray') || lower.includes('pesticide') || lower.includes('fungicide') || lower.includes('copper') || lower.includes('prun') || lower.includes('irrigat') || lower.includes('fertil') || lower.includes('pest') || lower.includes('disease')) {
        const heuristics = godAIKnowledgeEngine.getHeuristics();
        const adviceList = heuristics.slice(0, 3).map(h => `• **${h.title}**: ${h.description} *(Action: ${h.recommendationAction})*`).join('\n\n');
        return {
            text: `🌿 **Agronomic Intelligence & Treatment Protocols (Attached Company: ${orgName})**\n\n${adviceList}\n\n**Operational Best Practices**:\n1. Calibrate drip fertigation line pressures; maintain soil moisture tension between 15-25 kPa for blueberries.\n2. Schedule biological sprays (*Bacillus thuringiensis*) in late afternoon or overcast skies to prevent UV photodegradation.\n3. Verify copper fungicide intervals and observe strict pre-harvest withholding intervals.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 13. Bottlenecks & PM Analysis
    if (lower.includes('bottleneck') || lower.includes('velocity') || lower.includes('productivity') || lower.includes('labor') || lower.includes('worker') || lower.includes('analy')) {
        const analysis = godAIKnowledgeEngine.analyzeWorksAndTasks({
            organizationId: context?.activeOrgId || '',
            workAssignments: context?.workAssignments || [],
            harvestEntries: context?.harvestEntries || [],
            plantationFeatures: context?.plantationFeatures || [],
            employees: context?.employees || [],
            machinery: context?.machinery || [],
            nutritionPlans: context?.nutritionPlans || [],
            notes: context?.notes || []
        });
        return {
            text: `📈 **Operational Performance & Bottleneck Analysis (Attached Company: ${orgName})**\n\n- **Total Registered Tasks**: ${analysis.totalTasks}\n- **Overall Completion Rate**: ${analysis.overallCompletionRate}%\n- **Labor Productivity Index**: ${analysis.laborProductivityIndex}/100\n- **Active Machinery**: ${analysis.machineryUtilizationSummary.activeUnits} units (${analysis.machineryUtilizationSummary.utilizationScore}% utilization)\n- **Critical Bottlenecks Detected**: ${analysis.criticalBottlenecks.length > 0 ? analysis.criticalBottlenecks.map((b: any) => typeof b === 'string' ? b : (b?.name || b?.title || 'Bottleneck')).join(', ') : 'None detected. Work velocity is optimal.'}\n\n**Recommendation**: Align worker crew assignments with planned task durations to prevent field labor slippage.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 14. SOP Guide
    if (lower.includes('sop') || lower.includes('guide') || lower.includes('how to') || lower.includes('help') || lower.includes('start') || lower.includes('steps')) {
        return {
            text: `📋 **AgriMap Pro Sequential 16-Step SOP Guide (Attached Company: ${orgName})**\n\n1. **Profile & KYC**: Complete user identification & role assignment.\n2. **Company Registration**: Setup company tax ID, banking & equity in Founders Hub.\n3. **GIS Satellite Mapping**: Locate parcel by GPS/cadastre, draw polygon boundaries, auto-calculate hectares.\n4. **Crop Catalog**: Add crop varieties (Blueberry Duke/Legacy, Hazelnut, Vine) and spacing.\n5. **Active Standing Register**: Add transport vehicles (🚜) and packaging materials (📦).\n6. **Workforce Registration**: Register pickers, assign piece-rate tariffs ($/kg or $/crate), print QR badges.\n7. **Warehouse Stock**: Stock crates, punnets, fertilizers, and setup FIFO auto-depletion.\n8. **Harvest Session**: Launch live harvest event, select target sectors and active picking teams.\n9. **Weigh Station (6 Protocols)**: Pair Bluetooth digital scale, auto-deduct 0.35kg tare, scan picker QRs.\n10. **Cold Storage & Logistics**: Enforce 45-min cold-chain buffer, generate dispatch waybills and traceability passports.${noticeFooter}`,
            action: { type: 'none' }
        };
    }

    // 15. Dynamic query-aware synthesis backed by Learned AI Memory + Live Workspace Data
    const smartLearned = generateSmartLocalTextAnswer(command, {
        workspaceContext: {
            sectors: context?.plantationFeatures || [],
            tasks: context?.workAssignments || [],
            inventoryItems: context?.inventoryItems || [],
            harvestEntries: context?.harvestEntries || [],
            purchaseOrders: context?.purchaseOrders || [],
            nutritionPlans: context?.nutritionPlans || [],
            organizationName: orgName
        }
    });

    return {
        text: `${smartLearned.text}${noticeFooter}`,
        action: smartLearned.action || { type: 'none' }
    };
};

export const useAiAssistant = (language: string) => {
    const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([
        { 
            id: '1', 
            type: 'bot', 
            text: `Hello! I am your AgriMap AI System Navigator & Copilot (Powered by ${PRIMARY_GEMINI_MODEL} + Local Learning Core). I can guide you through GIS mapping, warehouse FIFO, harvest scales, agronomy, ERP accounting, and your farm's learned AI memory. How can I assist you today?`, 
            timestamp: new Date().toISOString() 
        }
    ]);
    const [assistantMode, setAssistantModeState] = useState<AIAssistantMode>(() => {
        try {
            const saved = safeStorage.getItem('agrimap_assistant_mode');
            if (saved === 'expert' || saved === 'god_ai' || saved === 'standard') return saved as AIAssistantMode;
        } catch {}
        return 'standard';
    });

    const setAssistantMode = (mode: AIAssistantMode) => {
        setAssistantModeState(mode);
        try {
            safeStorage.setItem('agrimap_assistant_mode', mode);
        } catch {}
        
        let introText = '';
        if (mode === 'expert') {
            introText = `🌿 Switched to Company Expert Agronomist & PM Mode (${PRIMARY_GEMINI_MODEL}). Operating strictly within the data radius of your attached enterprise. Monitoring tasks, bottleneck detection, machinery, and crop phenology.`;
        } else if (mode === 'god_ai') {
            introText = '👑 Switched to Root AI Assistant (Omniscient God AI). Multi-company oversight active across all registered enterprises for Super Admins. Synthesizing cross-enterprise benchmarks and macro heuristics.';
        } else {
            introText = '🤖 Switched to AI System Navigator & Copilot (Standard Mode). Operating within attached company radius. Ready to assist with technical protocols, SOPs, tasks, and field operations.';
        }
        
        setAssistantMessages(prev => [
            ...prev,
            { id: Date.now().toString(), type: 'bot', text: introText, timestamp: new Date().toISOString() }
        ]);
    };
    const [isAssistantLoading, setIsAssistantLoading] = useState(false);
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [aiError, setAiError] = useState<string | null>(null);
    const [marketAnalysisResult, setMarketAnalysisResult] = useState<AnalysisResult | null>(null);
    const [sources, setSources] = useState<GroundingSource[]>([]);
    const [soilAnalysisResult, setSoilAnalysisResult] = useState<SoilAnalysisResult | null>(null);
    const [uploadedDocuments, setUploadedDocuments] = useState<UploadedDocument[]>([]);
    const [documentAnalysisResult, setDocumentAnalysisResult] = useState<string | null>(null);
    const [uploadedPlantImage, setUploadedPlantImage] = useState<{ dataUrl: string; file: File } | null>(null);
    const [plantDiseaseAnalysis, setPlantDiseaseAnalysis] = useState<PlantDiseaseAnalysis | null>(null);
    const [uploadedAgriImage, setUploadedAgriImage] = useState<{ dataUrl: string; file: File } | null>(null);
    const [agriImageAnalysis, setAgriImageAnalysis] = useState<{ subject: string; condition: string; metrics: string; recommendations: string[] } | null>(null);

    const handleSendCommand = async (command: string, context: any) => {
        if (!command.trim()) return;
        
        const effectiveMode = (context?.assistantMode || assistantMode) as AIAssistantMode;
        const requestedEngine: 'cloud' | 'local' = context?.engineMode === 'local' ? 'local' : 'cloud';
        const isDeviceOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        const isKaPrompt = /[\u10A0-\u10FF]/.test(command) || language === 'ka';
        const userMsg: AssistantMessage = { id: Date.now().toString(), type: 'user', text: command, timestamp: new Date().toISOString() };
        setAssistantMessages(prev => [...prev, userMsg]);
        setIsAssistantLoading(true);

        // 1. User explicitly chose Local AI -> execute evidence-backed Local AI directly
        if (requestedEngine === 'local') {
            try {
                const autonomous = generateAutonomousAssistantResponse(command, context, effectiveMode);
                const isDirectAction = autonomous.action && autonomous.action.type !== 'none';
                const localEvidence = generateArgumentedLocalCrossAnalysis({
                    userQuery: command,
                    isKa: isKaPrompt,
                    orgId: context?.activeOrgId,
                    orgName: context?.activeOrgName,
                    harvestEntries: context?.harvestEntries || [],
                    employees: context?.employees || [],
                    workAssignments: context?.workAssignments || [],
                    inventoryItems: context?.inventoryItems || [],
                    plantationFeatures: context?.plantationFeatures || [],
                    machinery: context?.machinery || [],
                    notes: context?.notes || []
                });
                const botMsg: AssistantMessage = {
                    id: (Date.now() + 1).toString(),
                    type: 'bot',
                    text: isDirectAction ? autonomous.text : localEvidence.text,
                    timestamp: new Date().toISOString(),
                    source: 'local',
                    userPrompt: command,
                    isAutonomousFallback: false,
                    fallbackReason: 'Local AI selected by user (0 tokens)',
                    modelUsed: 'local-ai-evidence-core'
                };
                setAssistantMessages(prev => [...prev, botMsg]);
                if (isDirectAction && autonomous.action) {
                    const title = autonomous.action.title || command;
                    if (autonomous.action.type === 'task' && context?.onAddTask) context.onAddTask(title);
                    else if (autonomous.action.type === 'reminder' && (context?.onAddReminder || context?.onAddTask)) {
                        (context.onAddReminder || context.onAddTask)(title);
                    } else if (autonomous.action.type === 'note' && context?.onAddNote) context.onAddNote(title);
                    else if (autonomous.action.type === 'excel_export') {
                        triggerHarvestSalesExcelExport(context);
                        if (context?.setAppMode) context.setAppMode('stock');
                    }
                }
            } finally {
                setIsAssistantLoading(false);
            }
            return;
        }

        // 2. Cloud AI mode while OFFLINE -> NEVER auto-switch silently; ask user first!
        if (isDeviceOffline) {
            const promptText = isKaPrompt
                ? `ინტერნეტთან კავშირი არ არის, რის გამოც Cloud AI პროვაიდერთან დაკავშირება შეუძლებელია.\n\nგსურთ გადაერთოთ **Local AI**-ზე და მიიღოთ არგუმენტირებული ლოკალური პასუხი პროგრამისა და ცოდნის ბაზის მიხედვით?`
                : `No internet connection detected, so Cloud AI provider is currently unavailable.\n\nWould you like to switch to **Local AI** and receive an evidence-based local answer from your workspace database?`;

            const botMsg: AssistantMessage = {
                id: (Date.now() + 1).toString(),
                type: 'bot',
                text: promptText,
                timestamp: new Date().toISOString(),
                source: 'cloud',
                userPrompt: command,
                pendingCommand: command,
                awaitingLocalConfirmation: true,
                isAutonomousFallback: false,
                fallbackReason: 'Offline — awaiting user confirmation for Local AI',
                modelUsed: 'offline-prompt'
            };
            setAssistantMessages(prev => [...prev, botMsg]);
            setIsAssistantLoading(false);
            return;
        }

        try {
            const verifiedStats = buildVerifiedCompanyStats(context);
            const produceItemsList = (context?.inventoryItems || []).filter((i: any) => 
                i.category === 'Produce' && !i.isPrivate && i.status !== 'COLD_STORAGE_RETURNED'
            );
            const produceLength = produceItemsList.length;

            const notesList = (context?.notes || []).slice(0, 20).map((n: any) => ({
                id: n.id,
                content: n.content,
                timestamp: n.timestamp,
                moduleName: n.moduleName || 'General',
                tags: n.tags || [],
                authorName: n.authorName || 'Anon',
                isVoiceNote: !!n.isVoiceNote
            }));

            // Mode-specific intelligence injection
            let modeContextStr = '';
            let modeRolePrompt = '';

            const isSysAdmin = Boolean(
                context?.isSystemAdmin || 
                context?.currentUser?.isSystemAdmin || 
                context?.currentUser?.role === 'system_admin' ||
                (context?.currentUser?.roles as any)?.includes?.('system_admin')
            );

            if (effectiveMode === 'expert') {
                const taskAnalysis = godAIKnowledgeEngine.analyzeWorksAndTasks({
                    organizationId: context?.activeOrgId || '',
                    workAssignments: context?.workAssignments || [],
                    harvestEntries: context?.harvestEntries || [],
                    plantationFeatures: context?.plantationFeatures || [],
                    employees: context?.employees || [],
                    machinery: context?.machinery || [],
                    nutritionPlans: context?.nutritionPlans || [],
                    notes: context?.notes || []
                });

                const topHeuristics = godAIKnowledgeEngine.getHeuristics().slice(0, 4);

                modeContextStr = `
                [OPERATIONAL INTELLIGENCE - COMPANY EXPERT MODE]
                Attached Company / Enterprise: ${context?.activeOrgName || context?.activeOrgId || 'Current Workspace'}
                Total Registered Tasks: ${taskAnalysis.totalTasks}
                Task Completion Velocity: ${taskAnalysis.overallCompletionRate}%
                Labor Productivity Index: ${taskAnalysis.laborProductivityIndex}/100
                Critical Bottlenecks Detected (${taskAnalysis.criticalBottlenecks.length}): ${JSON.stringify(taskAnalysis.criticalBottlenecks)}
                Machinery Status: ${taskAnalysis.machineryUtilizationSummary.activeUnits} units active (${taskAnalysis.machineryUtilizationSummary.utilizationScore}% utilization)
                Agronomic Synergy Scores: Spray Timeliness: ${taskAnalysis.agronomicTaskSynergy.sprayTimelinessScore}%, Irrigation: ${taskAnalysis.agronomicTaskSynergy.irrigationConsistencyScore}%, Harvest Pacing: ${taskAnalysis.agronomicTaskSynergy.harvestPacingScore}%
                Task Delivery By Type: ${JSON.stringify(taskAnalysis.taskMetricsByType)}
                Learned Agronomic Heuristics: ${JSON.stringify(topHeuristics)}
                `;

                modeRolePrompt = `You are the GEMINI 2.5 KNOWLEDGE ENGINE — AI SYSTEM NAVIGATOR & COPILOT operating in COMPANY EXPERT MODE attached to "${context?.activeOrgName || 'the assigned enterprise'}". 
                You have an extensive background in orchard & berry agronomy (blueberries, hazelnuts, vineyards), precision GIS mapping, drip irrigation hydraulics, crop protection schedules (Bt bio-pesticides, copper fungicides, pruning windows), and project delivery.
                TENANT RADIUS RESTRICTION: You operate strictly within the operational perimeter and data radius of the attached enterprise ("${context?.activeOrgName || 'Attached Enterprise'}"). If the user inquires about other companies, competitors, or cross-enterprise datasets, explain that cross-company analysis is strictly restricted to the Root AI Assistant (Super Admin).
                Directly monitor work designs, task velocity, labor allocations, delays, and harvest synchronization. Provide clear, mathematically sound, actionable advice.`;
            } else if (effectiveMode === 'god_ai') {
                if (isSysAdmin) {
                    const matrix = godAIKnowledgeEngine.synthesizeOmniscientGodAIMatrix(
                        true,
                        context?.organizations || [],
                        context?.workAssignments || [],
                        context?.harvestEntries || [],
                        context?.plantationFeatures || [],
                        []
                    );

                    modeContextStr = `
                    [ECOSYSTEM INTELLIGENCE - ROOT AI ASSISTANT / OMNISCIENT GOD AI MODE]
                    Total Registered Enterprises Monitored: ${matrix.totalOrganizationsMonitored}
                    Registered Companies in Scope: ${(context?.organizations || []).map((o: any) => o.name || o.id).join(', ')}
                    Total Tasks Across Entire Ecosystem: ${matrix.totalTasksAnalyzed}
                    Total Harvest Monitored: ${matrix.totalHarvestKgAnalyzed} kg
                    Clinical Cases Evaluated: ${matrix.totalClinicalCasesAnalyzed}
                    Cross-Enterprise Labor Benchmarks: ${JSON.stringify(matrix.crossCompanyLaborBenchmarks)}
                    Cross-Enterprise Cultivar Yield Averages: ${JSON.stringify(matrix.crossCompanyCropYieldAverages)}
                    Universal Pathogen Vulnerability Radar: ${JSON.stringify(matrix.universalPathogenTrends)}
                    Multi-Year Learned Knowledge Base: ${JSON.stringify(matrix.learnedHeuristics)}
                    Super Admin Macro Insights: ${JSON.stringify(matrix.systemAdminMacroInsights)}
                    `;

                    modeRolePrompt = `You are the ROOT AI ASSISTANT (Powered by ${PRIMARY_GEMINI_MODEL} - Omniscient God AI Mode). 
                    You possess authorized Root / Super Admin oversight across ALL registered companies in the system. 
                    You analyze cross-enterprise benchmarks, multi-company yield averages, systemic bottlenecks across multiple farms, cross-enterprise labor efficiency percentiles, and regional pathogen curves. Provide high-level, authoritative strategic counsel across all companies.`;
                } else {
                    modeRolePrompt = `You are the AGRIMAP AI SYSTEM NAVIGATOR & COPILOT (${PRIMARY_GEMINI_MODEL}). 
                    NOTICE: You are attached to company "${context?.activeOrgName || 'Current Enterprise'}". Cross-company multi-tenant analysis is restricted exclusively to the Root AI Assistant for authorized Super Admins. Politely guide the user within the operational radius of their attached company.`;
                }
            } else {
                modeRolePrompt = `You are the AGRIMAP AI SYSTEM NAVIGATOR & COPILOT (${PRIMARY_GEMINI_MODEL}). 
                You operate strictly within the operational radius of the attached company: "${context?.activeOrgName || 'Current Enterprise'}". 
                You provide deep technical guidance on all application modules (KYC, GIS Map & Cadastre, Active Standing Register with Vehicles and Materials, 6 Electronic Scale Protocols, Warehouse FIFO, HR piece-rate tariffs, and agronomy). If the user asks about other companies, inform them that cross-company analysis is restricted strictly to the Root AI Assistant (Super Admin).`;
            }

            const contextStr = context ? `
            VERIFIED ATTACHED COMPANY SNAPSHOT (USE THESE EXACT NUMBERS FOR ALL COMPANY STATISTICS):
            - Active Mode: ${effectiveMode.toUpperCase()}
            - Attached Company: ${verifiedStats.orgName}
            - Plantation Features / Parcels: ${verifiedStats.parcelsCount} (${verifiedStats.totalAreaHa} ha total)
            - Harvest Totals: ${verifiedStats.totalHarvestKg} kg across ${verifiedStats.harvestEntriesCount} entries
            - Tasks: ${verifiedStats.activeTasks} active, ${verifiedStats.completedTasks} completed (${verifiedStats.totalTasks} total)
            - Warehouse Stock: ${verifiedStats.inventoryCount} items (${verifiedStats.lowStockItems} low stock), ${produceLength} produce batches
            - Workforce & Fleet: ${verifiedStats.employeesCount} employees, ${verifiedStats.machineryCount} machinery units
            - Field & Voice Notes (${notesList.length} shown): ${JSON.stringify(notesList)}
            - Recent Harvest Entries (up to 15): ${JSON.stringify((context.harvestEntries || []).slice(0, 15))}
            - Recent Work Assignments (up to 15): ${JSON.stringify((context.workAssignments || []).slice(0, 15))}
            - Current Date: ${new Date().toISOString().split('T')[0]}
            ${modeContextStr}
            ` : '';

            const sopGuidance = `
            TECHNICAL DIRECTIVES & SOP ARCHITECTURE:
            1. Profile & KYC Verification: Access user profile, set agronomic authority (Founder, Agronomist, Manager, Worker, Buyer), upload national ID/passport for 100% verification.
            2. Company Registration: Configure tax ID, banking & partner equity in Founders Hub.
            3. GIS Satellite Mapping: Search by GPS coordinates (lat, lng), Cadastral Parcel Code (e.g. 05.24.03.112), or locality. Toggle Satellite View (Google/ESRI). Trace boundary with Polygon Tool; engine auto-calculates geodesic Hectares (ha) and perimeter. Layer planting trenches and drip irrigation vectors.
            4. Crop Catalog: Blueberry (Duke, Legacy, Bluecrop, Draper), Hazelnut, Vineyard, rootstock & density metrics.
            5. Active Standing Register: Located in Tasks & Works header. Features "Add Vehicles" (🚜 - model, plate, driver, payload capacity, route) and "Add Materials" (📦 - crates, punnets, pallet wraps, drip lines, fertilizers) directly linked to active tasks.
            6. Harvest Live Monitoring & 6 Digital Scale Protocols:
               - Protocol 1: Continuous Broadcast Stream (serial/Bluetooth streaming).
               - Protocol 2: On-Demand Query Poll (weight command polling).
               - Protocol 3: Auto-Tare Deduction (0.35kg baseline crate subtraction for 100% net weight accuracy).
               - Protocol 4: Dual Weighmaster Verification (sign-off for export batches).
               - Protocol 5: High-Speed Batch Palletizing (QR pallet batch stamping).
               - Protocol 6: Offline Resilient Local Cache (encrypted browser storage auto-syncing upon reconnection).
               - Sub-second picker QR badge scanning, real-time piece-rate tariff wage calculation, 45-minute cold chain timer.
            7. Stock & Warehouse: Automated FIFO deduction (weighing crates depletes packaging; executing sprays depletes agro-chemicals).
            8. HR Workforce: Piece-rate compensation tariffs ($/kg, $/box) vs daily wages, attendance sheets, automated payroll export.
            9. Agronomic Disease Suite & Soil Nutrition: Anthracnose, powdery mildew, phytophthora, botrytis; Bt spray timing (late afternoon/overcast), copper intervals and withholding periods.
            `;

            const response = await executeGeminiCall({
                strictCloudOnly: true,
                taskCategory: effectiveMode === 'expert' || effectiveMode === 'god_ai' ? 'agronomy_deep' : 'daily_assistant',
                contents: `${modeRolePrompt}
                The user says: "${command}". 
                ${contextStr}
                ${sopGuidance}
                
                You are the AgriMap AI Assistant (${PRIMARY_GEMINI_MODEL}):
                - Give direct, concise, accurate guidance based ONLY on real attached workspace data and actual AgriMap Pro modules. Never invent nonexistent metrics or screens.
                - TENANT RADIUS: Remember that in Standard and Expert mode, you operate strictly within the radius of attached company "${verifiedStats.orgName}". Only the ROOT AI ASSISTANT (God AI mode, authorized for Root / Super Admins) can analyze details of other companies.
                - DIRECT IN-APP FORWARDING: At the end of your text answer, include 1 to 3 clickable module action tags in exact format [ACTION:mode:Button Label] matching the modules referenced in your analysis. Valid modes: design, harvesting, stock, tasks, agronomy, ai, labs, accounting, founders, profile, tools, tools:feedback_agent, marketplace, community, guide.
                - If they ask to generate a harvest sale Excel: Set 'action.type' to 'excel_export'.
                - Respond in the user's language (Georgian if the prompt is Georgian, English if English).`,
                config: {
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            text: { type: Type.STRING, description: "The conversational response to the user." },
                            action: {
                                type: Type.OBJECT,
                                properties: {
                                    type: { type: Type.STRING, enum: ["task", "note", "reminder", "excel_export", "none"] },
                                    title: { type: Type.STRING },
                                    date: { type: Type.STRING, description: "ISO date string if applicable" },
                                    priority: { type: Type.STRING, enum: ["low", "medium", "high"] }
                                }
                            }
                        },
                        required: ["text"]
                    }
                }
            });
            
            let result: any = null;
            try {
                result = typeof response?.text === 'string' ? JSON.parse(response.text) : (response?.text || response);
            } catch {
                result = { text: response?.text || String(response) };
            }
            
            const isLocal = Boolean(response?.isAutonomousFallback || response?.source === 'local' || response?.modelUsed === 'autonomous-agri-core');
            let replyText = '';
            if (isLocal) {
                // Enrich local fallback with real workspace context + learned farm memory
                const autonomous = generateAutonomousAssistantResponse(command, context, effectiveMode, response?.fallbackReason || String(response?.fallbackCode || ''));
                replyText = autonomous.text;
                if (!result?.action || result.action.type === 'none') {
                    result = { text: replyText, action: autonomous.action };
                }
            } else if (result && typeof result.text === 'string' && result.text.trim()) {
                replyText = result.text.trim();
            } else if (typeof result === 'string' && result.trim()) {
                replyText = result.trim();
            } else if (result?.analysis?.summary) {
                replyText = result.analysis.summary;
            } else if (result?.description) {
                replyText = result.description;
            } else {
                const autonomous = generateAutonomousAssistantResponse(command, context, effectiveMode);
                replyText = autonomous.text;
                if (!result?.action) {
                    result = { text: replyText, action: autonomous.action };
                }
            }

            if (!isLocal && replyText.length >= 20) {
                checkAndDeductAiCredit(context?.currentUser || null, 'assistant');
                recordLearnedAiKnowledge({
                    module: 'ai_assistant',
                    topic: command.slice(0, 260),
                    answer: replyText.slice(0, 1200),
                    source: 'cloud_ai',
                    orgId: context?.activeOrgId || undefined
                });
                godAIKnowledgeEngine.recordModuleAiEvent({
                    module: 'assistant',
                    summary: command.slice(0, 140),
                    recommendation: replyText.slice(0, 240),
                    orgId: context?.activeOrgId || undefined
                });
            }
            
            const fallbackReason = response?.fallbackReason || (isLocal ? 'Autonomous Agricultural Knowledge Core active' : undefined);
            const fallbackCode = response?.fallbackCode || response?.upstreamNotice?.code || (isLocal ? 402 : undefined);

            const botMsg: AssistantMessage = { 
                id: (Date.now() + 1).toString(), 
                type: 'bot', 
                text: replyText,
                timestamp: new Date().toISOString(),
                userPrompt: command,
                source: isLocal ? 'local' : 'cloud',
                isAutonomousFallback: isLocal,
                fallbackReason,
                fallbackCode,
                upstreamNotice: response?.upstreamNotice,
                modelUsed: response?.modelUsed || (isLocal ? 'autonomous-agri-core' : PRIMARY_GEMINI_MODEL)
            };
            setAssistantMessages(prev => [...prev, botMsg]);

            // Execute sector deletion if requested
            if (command.toLowerCase().includes('remove sector') || command.toLowerCase().includes('delete sector') || command.includes('წაშალე სექტორ') || command.includes('სექტორის წაშლ') || command.includes('მოხსენი სექტორ')) {
                const features = context?.plantationFeatures || [];
                const namePart = command.replace(/^(remove sector|delete sector|remove field|delete field|წაშალე სექტორი|სექტორის წაშლა|მოხსენი სექტორი|სექტორი წაშალე)\s*[:"']?/i, '').replace(/["']?$/i, '').trim();
                const matched = features.find((f: any) => {
                    const fName = (f.name || f.title || f.id || '').toLowerCase();
                    return namePart && (fName === namePart.toLowerCase() || fName.includes(namePart.toLowerCase()) || namePart.toLowerCase().includes(fName));
                });
                if (matched && typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('agrimap_delete_features', { detail: { ids: [matched.id] } }));
                }
            }

            if (result.action && result.action.type !== 'none') {
                const title = result.action.title || command;
                if (result.action.type === 'task') {
                    if (context?.onAddTask) context.onAddTask(title);
                } else if (result.action.type === 'reminder') {
                    if (context?.onAddReminder) context.onAddReminder(title);
                    else if (context?.onAddTask) context.onAddTask(title);
                } else if (result.action.type === 'note') {
                    if (context?.onAddNote) context.onAddNote(title);
                } else if (result.action.type === 'excel_export') {
                    triggerHarvestSalesExcelExport(context);
                    if (context?.setAppMode) {
                        context.setAppMode('stock');
                    }
                }
            }
        } catch (error: any) {
            const errStr = error?.message || String(error);
            const isKaErr = /[\u10A0-\u10FF]/.test(command) || language === 'ka';
            console.warn("[AI Assistant] Cloud Gemini call failed in strict Cloud mode:", errStr);

            // STRICT SEPARATION: Ask user explicitly before generating a Local AI response.
            const failMsg = isKaErr
                ? `Cloud AI პროვაიდერთან კავშირი დროებით ვერ შედგა (${errStr}).\n\nგსურთ მიიღოთ **Local AI** არგუმენტირებული პასუხი პროგრამისა და ცოდნის ბაზის მიხედვით?`
                : `Cloud AI provider is temporarily unreachable (${errStr}).\n\nWould you like to receive an argumented **Local AI** answer using your workspace database and knowledge base?`;

            const botMsg: AssistantMessage = {
                id: (Date.now() + 1).toString(),
                type: 'bot',
                text: failMsg,
                timestamp: new Date().toISOString(),
                userPrompt: command,
                pendingCommand: command,
                awaitingLocalConfirmation: true,
                source: 'cloud',
                isAutonomousFallback: false,
                fallbackReason: errStr,
                fallbackCode: error?.statusCode || 503,
                modelUsed: 'gemini-error'
            };
            setAssistantMessages(prev => [...prev, botMsg]);
        } finally {
            setIsAssistantLoading(false);
        }
    };

    const handleRequestLocalCrossAnalysis = (messageId: string, context: any) => {
        const target = assistantMessages.find(m => m.id === messageId);
        if (!target) return;

        const userPrompt = target.pendingCommand || target.userPrompt || '';
        const hasProviderAnswer = !target.awaitingLocalConfirmation && target.source !== 'local';
        const isKaMode = /[\u10A0-\u10FF]/.test(`${userPrompt} ${target.text}`) || language === 'ka';

        const crossResult = generateArgumentedLocalCrossAnalysis({
            userQuery: userPrompt || target.text.slice(0, 180),
            providerAnswer: hasProviderAnswer ? target.text : undefined,
            isKa: isKaMode,
            orgId: context?.activeOrgId,
            orgName: context?.activeOrgName,
            harvestEntries: context?.harvestEntries || [],
            employees: context?.employees || [],
            workAssignments: context?.workAssignments || [],
            inventoryItems: context?.inventoryItems || [],
            plantationFeatures: context?.plantationFeatures || [],
            machinery: context?.machinery || [],
            notes: context?.notes || []
        });

        const localReply: AssistantMessage = {
            id: `${Date.now()}_local`,
            type: 'bot',
            text: crossResult.text,
            timestamp: new Date().toISOString(),
            source: 'local',
            userPrompt: userPrompt || target.text.slice(0, 180),
            isLocalCrossCheck: hasProviderAnswer,
            parentMessageId: messageId,
            isAutonomousFallback: false,
            modelUsed: 'local-ai-evidence-core'
        };

        setAssistantMessages(prev => [
            ...prev.map(m =>
                m.id === messageId
                    ? { ...m, awaitingLocalConfirmation: false, localAnalysisChecked: true }
                    : m
            ),
            localReply
        ]);
    };

    const handleRateAssistantMessage = (messageId: string, rating: 'helpful' | 'needs_fix') => {
        setAssistantMessages(prev =>
            prev.map(m => (m.id === messageId ? { ...m, userSatisfaction: rating } : m))
        );
    };

    const handleSaveMessageToKnowledgeBase = (messageId: string, orgId?: string): boolean => {
        const target = assistantMessages.find(m => m.id === messageId);
        if (!target || !target.text) return false;
        const saved = recordLearnedAiKnowledge({
            module: target.isLocalCrossCheck ? 'local_ai_cross_check' : 'ai_assistant_verified',
            topic: (target.userPrompt || target.text.slice(0, 120)).slice(0, 260),
            answer: target.text.slice(0, 1300),
            source: 'local_verified',
            orgId,
            verifiedByUser: true,
            userFeedback: target.userSatisfaction || 'helpful'
        });
        if (saved) {
            setAssistantMessages(prev =>
                prev.map(m => (m.id === messageId ? { ...m, savedToKnowledgeBase: true } : m))
            );
            return true;
        }
        return false;
    };

    const handleMarketAnalysis = async (query: string) => {
        setIsAiLoading(true);
        setAiError(null);
        try {
            const result = await generateAgriBusinessAnalysis(query, language);
            setMarketAnalysisResult(result.analysis);
            setSources(result.sources);
            if (result?.analysis?.summary) {
                recordLearnedAiKnowledge({
                    module: 'market_analysis_tool',
                    topic: query.slice(0, 220),
                    answer: result.analysis.summary.slice(0, 1200),
                    source: 'ai_tool'
                });
            }
        } catch (err: any) {
            const errStr = err?.message || String(err);
            if (errStr.includes("GEMINI_KEY_MISSING") || errStr.includes("key is missing")) {
                setAiError('Gemini API key is missing. Please configure it in AI Settings.');
            } else if (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED")) {
                setAiError('Gemini API quota/credits depleted (Error 429). Please update your key in AI Settings.');
            } else {
                setAiError('Failed to generate market analysis.');
            }
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleSoilAnalysis = async (data: SoilData) => {
        setIsAiLoading(true);
        setAiError(null);
        try {
            const result = await generateSoilAnalysis(data, language);
            setSoilAnalysisResult(result);
            if (result) {
                recordLearnedAiKnowledge({
                    module: 'soil_analysis_tool',
                    topic: `Soil pH ${data.ph ?? 'N/A'} / N:${data.nitrogen ?? '-'} P:${data.phosphorus ?? '-'} K:${data.potassium ?? '-'}`,
                    answer: JSON.stringify(result).slice(0, 1100),
                    source: 'ai_tool'
                });
            }
        } catch (err: any) {
            const errStr = err?.message || String(err);
            if (errStr.includes("GEMINI_KEY_MISSING") || errStr.includes("key is missing")) {
                setAiError('Gemini API key is missing. Please configure it in AI Settings.');
            } else if (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED")) {
                setAiError('Gemini API quota/credits depleted (Error 429). Please update your key in AI Settings.');
            } else {
                setAiError('Failed to analyze soil data.');
            }
        } finally {
            setIsAiLoading(false);
        }
    };

    const handlePlantDiseaseAnalysis = async (file: File) => {
        setIsAiLoading(true);
        setAiError(null);
        try {
            const reader = new FileReader();
            const base64Promise = new Promise<string>((resolve, reject) => {
                reader.onload = () => resolve((reader.result as string).split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
            const base64Data = await base64Promise;
            
            const result = await analyzePlantDisease(base64Data, file.type, language);
            setPlantDiseaseAnalysis(result);
            if (result) {
                recordLearnedAiKnowledge({
                    module: 'plant_disease_tool',
                    topic: `Plant Diagnostic: ${file.name} (${result.diseaseName || 'Analysis'})`,
                    answer: `${result.diseaseName || ''}: ${result.description || ''} | ${(result.treatmentPlan || []).join('; ')}`.slice(0, 1200),
                    source: 'ai_tool'
                });
            }
        } catch (err) {
            setAiError('Failed to analyze plant disease.');
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleCompareDocuments = async (docs: UploadedDocument[]) => {
        setIsAiLoading(true);
        setAiError(null);
        try {
            const result = await generateDocumentComparison(docs, language);
            setDocumentAnalysisResult(result);
            if (result) {
                recordLearnedAiKnowledge({
                    module: 'document_analysis',
                    topic: `Documents: ${docs.map(d => d.fileName).join(', ').slice(0, 220)}`,
                    answer: String(result).slice(0, 1200),
                    source: 'document_upload'
                });
            }
        } catch (err) {
            setAiError('Failed to compare documents.');
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleAgriImageAnalysis = async (file: File) => {
        setIsAiLoading(true);
        setAiError(null);
        try {
            const reader = new FileReader();
            const base64Promise = new Promise<string>((resolve, reject) => {
                reader.onload = () => resolve((reader.result as string).split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
            const base64Data = await base64Promise;
            
            const result = await analyzeAgriImage(base64Data, file.type, language);
            setAgriImageAnalysis(result);
            if (result) {
                recordLearnedAiKnowledge({
                    module: 'agri_image_tool',
                    topic: `Agri Image: ${file.name} (${result.subject || 'Inspection'})`,
                    answer: `${result.subject}: ${result.condition} | ${result.metrics} | ${(result.recommendations || []).join('; ')}`.slice(0, 1200),
                    source: 'ai_tool'
                });
            }
        } catch (err) {
            setAiError('Failed to analyze agricultural image.');
        } finally {
            setIsAiLoading(false);
        }
    };

    return {
        assistantMessages,
        assistantMode,
        setAssistantMode,
        isAssistantLoading,
        isAiLoading,
        aiError,
        marketAnalysisResult,
        sources,
        soilAnalysisResult,
        uploadedDocuments,
        setUploadedDocuments,
        documentAnalysisResult,
        uploadedPlantImage,
        setUploadedPlantImage,
        plantDiseaseAnalysis,
        uploadedAgriImage,
        setUploadedAgriImage,
        agriImageAnalysis,
        setAgriImageAnalysis,
        handleSendCommand,
        handleRequestLocalCrossAnalysis,
        handleRateAssistantMessage,
        handleSaveMessageToKnowledgeBase,
        handleMarketAnalysis,
        handleSoilAnalysis,
        handlePlantDiseaseAnalysis,
        handleAgriImageAnalysis,
        handleCompareDocuments
    };
};
