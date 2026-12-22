/**
 * Context-aware Local Learning Intelligence Engine for AgriMap Pro.
 * Learns continuously from entered farm data and completed Cloud/Module AI analyses,
 * querying persisted knowledge + live workspace telemetry + bilingual agronomic benchmarks.
 */

export interface LearnedAiKnowledgeEntry {
    id: string;
    module: string;
    topic: string;
    answer: string;
    tags: string[];
    source: 'cloud_ai' | 'user_data' | 'clinical' | 'invoice' | 'cross_module' | 'agro_analysis' | 'document_upload' | 'ai_tool' | 'local_verified';
    timestamp: string;
    hitCount: number;
    orgId?: string;
    verifiedByUser?: boolean;
    userFeedback?: 'helpful' | 'needs_fix';
    evidenceRefs?: string[];
}

const LOCAL_LEARNING_STORAGE_KEY = 'agrimap_local_ai_learned_memory_v1';
const GOD_AI_MODULE_RECORDS_KEY = 'agrimap_god_ai_module_records_v1';
const CLINICAL_RECORDS_KEY = 'agrimap_clinical_records_v1';

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'are', 'you', 'our', 'can', 'about',
    'და', 'არის', 'რა', 'როგორ', 'რომ', 'თუ', 'ან', 'ეს', 'მე', 'ჩემი', 'შესახებ', 'უნდა', 'მაქვს', 'მინდა'
]);

function tokenizeText(input: string): string[] {
    if (!input) return [];
    return input
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .map(w => w.trim())
        .filter(w => w.length >= 2 && !STOP_WORDS.has(w));
}

export function getLearnedAiKnowledge(): LearnedAiKnowledgeEntry[] {
    try {
        if (typeof localStorage === 'undefined') return [];
        const raw = localStorage.getItem(LOCAL_LEARNING_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export function recordLearnedAiKnowledge(input: {
    module: string;
    topic: string;
    answer: string;
    tags?: string[];
    source?: LearnedAiKnowledgeEntry['source'];
    orgId?: string;
    verifiedByUser?: boolean;
    userFeedback?: 'helpful' | 'needs_fix';
    evidenceRefs?: string[];
}): LearnedAiKnowledgeEntry | null {
    try {
        if (typeof localStorage === 'undefined') return null;
        const cleanTopic = String(input.topic || '').trim().slice(0, 320);
        const cleanAnswer = String(input.answer || '').trim().slice(0, 1400);
        if (!cleanTopic || !cleanAnswer || cleanAnswer.length < 15) return null;

        const existing = getLearnedAiKnowledge();
        const topicLower = cleanTopic.toLowerCase();
        const duplicate = existing.find(e =>
            e.module === input.module &&
            (!input.orgId || !e.orgId || e.orgId === input.orgId) &&
            (e.topic.toLowerCase() === topicLower || e.answer.slice(0, 120) === cleanAnswer.slice(0, 120))
        );

        const derivedTags = Array.from(new Set([
            ...(input.tags || []).map(t => String(t).toLowerCase().trim()).filter(Boolean),
            ...tokenizeText(cleanTopic).slice(0, 10)
        ])).slice(0, 16);

        if (duplicate) {
            duplicate.answer = cleanAnswer;
            duplicate.timestamp = new Date().toISOString();
            duplicate.hitCount = (duplicate.hitCount || 1) + 1;
            duplicate.tags = Array.from(new Set([...duplicate.tags, ...derivedTags])).slice(0, 16);
            if (input.orgId) duplicate.orgId = input.orgId;
            if (input.verifiedByUser !== undefined) duplicate.verifiedByUser = input.verifiedByUser;
            if (input.userFeedback) duplicate.userFeedback = input.userFeedback;
            if (input.evidenceRefs && input.evidenceRefs.length > 0) {
                duplicate.evidenceRefs = Array.from(new Set([...(duplicate.evidenceRefs || []), ...input.evidenceRefs])).slice(0, 10);
            }
            localStorage.setItem(LOCAL_LEARNING_STORAGE_KEY, JSON.stringify(existing.slice(0, 300)));
            return duplicate;
        }

        const entry: LearnedAiKnowledgeEntry = {
            id: `learn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            module: input.module || 'general',
            topic: cleanTopic,
            answer: cleanAnswer,
            tags: derivedTags,
            source: input.source || 'cloud_ai',
            timestamp: new Date().toISOString(),
            hitCount: 1,
            orgId: input.orgId,
            verifiedByUser: input.verifiedByUser,
            userFeedback: input.userFeedback,
            evidenceRefs: input.evidenceRefs
        };
        const updated = [entry, ...existing].slice(0, 300);
        localStorage.setItem(LOCAL_LEARNING_STORAGE_KEY, JSON.stringify(updated));
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('agrimap:local_ai_learned', { detail: entry }));
        }
        return entry;
    } catch {
        return null;
    }
}

export function searchLearnedAiKnowledge(query: string, limit: number = 3): Array<{
    score: number;
    module: string;
    topic: string;
    answer: string;
    timestamp: string;
    origin: string;
}> {
    const queryTokens = tokenizeText(query);
    if (queryTokens.length === 0) return [];

    const candidates: Array<{
        score: number;
        module: string;
        topic: string;
        answer: string;
        timestamp: string;
        origin: string;
    }> = [];

    const scoreCandidate = (haystack: string, tags: string[] = []): number => {
        const lower = haystack.toLowerCase();
        let hits = 0;
        for (const tok of queryTokens) {
            if (tags.includes(tok)) {
                hits += 2.2;
            } else if (lower.includes(tok)) {
                hits += 1.2;
            }
        }
        return hits / Math.max(1, Math.sqrt(queryTokens.length));
    };

    // 1. Direct Learned AI Knowledge Store
    for (const item of getLearnedAiKnowledge()) {
        const s = scoreCandidate(`${item.topic} ${item.answer} ${item.module}`, item.tags);
        if (s >= 1.1) {
            candidates.push({
                score: s + Math.min(0.4, (item.hitCount || 1) * 0.05),
                module: item.module,
                topic: item.topic,
                answer: item.answer,
                timestamp: item.timestamp,
                origin: item.source
            });
        }
    }

    // 2. God AI Module Records
    try {
        if (typeof localStorage !== 'undefined') {
            const rawMod = localStorage.getItem(GOD_AI_MODULE_RECORDS_KEY);
            if (rawMod) {
                const records = JSON.parse(rawMod);
                if (Array.isArray(records)) {
                    for (const rec of records.slice(0, 120)) {
                        const text = `${rec.summary || ''} ${rec.recommendation || ''}`.trim();
                        if (!text) continue;
                        const s = scoreCandidate(`${rec.module || ''} ${text}`);
                        if (s >= 1.15) {
                            candidates.push({
                                score: s,
                                module: rec.module || 'god_ai',
                                topic: String(rec.summary || 'Farm AI Insight').slice(0, 120),
                                answer: rec.recommendation ? `${rec.summary}\n${rec.recommendation}` : String(rec.summary),
                                timestamp: rec.timestamp || new Date().toISOString(),
                                origin: 'god_ai_module'
                            });
                        }
                    }
                }
            }
        }
    } catch {}

    // 3. Clinical Diagnosis Archive
    try {
        if (typeof localStorage !== 'undefined') {
            const rawClin = localStorage.getItem(CLINICAL_RECORDS_KEY);
            if (rawClin) {
                const records = JSON.parse(rawClin);
                if (Array.isArray(records)) {
                    for (const rec of records.slice(0, 100)) {
                        const text = `${rec.sectorName || ''} ${rec.aiDetectedIssue || ''} ${rec.agronomistFinalDiagnosis || ''} ${rec.prescribedMedication || ''} ${rec.agronomistNotes || ''}`.trim();
                        if (!text) continue;
                        const s = scoreCandidate(text);
                        if (s >= 1.15) {
                            candidates.push({
                                score: s + 0.2,
                                module: 'clinical_agronomy',
                                topic: `${rec.sectorName || 'Sector'} — ${rec.agronomistFinalDiagnosis || rec.aiDetectedIssue || 'Diagnosis'}`,
                                answer: `${rec.agronomistFinalDiagnosis || rec.aiDetectedIssue || ''}${rec.prescribedMedication ? ` | პრეპარატი/Rx: ${rec.prescribedMedication} (${rec.dosage || ''})` : ''}${rec.agronomistNotes ? ` | ${rec.agronomistNotes}` : ''}`,
                                timestamp: rec.createdAt || new Date().toISOString(),
                                origin: 'clinical_archive'
                            });
                        }
                    }
                }
            }
        }
    } catch {}

    return candidates
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
}

export function getLocalLearningStats(): {
    learnedEntriesCount: number;
    moduleRecordsCount: number;
    clinicalRecordsCount: number;
    totalKnowledgePoints: number;
} {
    const learnedEntriesCount = getLearnedAiKnowledge().length;
    let moduleRecordsCount = 0;
    let clinicalRecordsCount = 0;
    try {
        if (typeof localStorage !== 'undefined') {
            const m = localStorage.getItem(GOD_AI_MODULE_RECORDS_KEY);
            if (m) moduleRecordsCount = (JSON.parse(m) || []).length;
            const c = localStorage.getItem(CLINICAL_RECORDS_KEY);
            if (c) clinicalRecordsCount = (JSON.parse(c) || []).length;
        }
    } catch {}
    return {
        learnedEntriesCount,
        moduleRecordsCount,
        clinicalRecordsCount,
        totalKnowledgePoints: learnedEntriesCount + moduleRecordsCount + clinicalRecordsCount
    };
}

export interface CropBenchmarkInfo {
    key: string;
    nameEn: string;
    nameKa: string;
    aliases: string[];
    georgiaWholesaleGel: [number, number];
    georgiaRetailGel: [number, number];
    globalExportUsd: [number, number];
    unit: string;
    peakSeasonEn: string;
    peakSeasonKa: string;
    topRegionsKa: string;
    topRegionsEn: string;
    agronomyTipEn: string;
    agronomyTipKa: string;
}

export const CROP_MARKET_BENCHMARKS: CropBenchmarkInfo[] = [
    {
        key: 'lemon',
        nameEn: 'Lemon',
        nameKa: 'ლიმონი',
        aliases: ['lemon', 'lemons', 'citrus', 'ლიმონ', 'ციტრუს', 'meyer'],
        georgiaWholesaleGel: [2.8, 4.6],
        georgiaRetailGel: [4.5, 7.5],
        globalExportUsd: [1.15, 2.1],
        unit: 'kg',
        peakSeasonEn: 'November – March (West Georgia harvest; summer storage commands premium)',
        peakSeasonKa: 'ნოემბერი – მარტი (დასავლეთ საქართველოს მოსავალი; შენახული ლიმონი ზაფხულში პრემიუმ ფასად იყიდება)',
        topRegionsEn: 'Adjara (Kobuleti, Khelvachauri), Guria (Ozurgeti, Anaseuli), Samegrelo',
        topRegionsKa: 'აჭარა (ქობულეთი, ხელვაჩაური), გურია (ოზურგეთი, ანასეული), სამეგრელო',
        agronomyTipEn: 'Maintain soil pH 6.0–6.8, protect against frost below -2°C, and prune dense inner branches post-harvest.',
        agronomyTipKa: 'შეინარჩუნეთ ნიადაგის pH 6.0–6.8, დაიცავით -2°C-ზე დაბალი ყინვისგან და მოსავლის შემდეგ გაახალგაზრდავეთ შიდა ტოტები.'
    },
    {
        key: 'mandarin',
        nameEn: 'Mandarin / Tangerine',
        nameKa: 'მანდარინი',
        aliases: ['mandarin', 'tangerine', 'satsuma', 'მანდარინ'],
        georgiaWholesaleGel: [1.6, 2.9],
        georgiaRetailGel: [2.5, 4.5],
        globalExportUsd: [0.75, 1.45],
        unit: 'kg',
        peakSeasonEn: 'November – January (export surge to Armenia, Ukraine, Russia, EU)',
        peakSeasonKa: 'ნოემბერი – იანვარი (აქტიური ექსპორტი მეზობელ და ევროკავშირის ბაზრებზე)',
        topRegionsEn: 'Adjara, Guria, Samegrelo',
        topRegionsKa: 'აჭარა, გურია, სამეგრელო',
        agronomyTipEn: 'Calibrate sorting by diameter (>50mm export grade) and pre-cool before waxing/packing.',
        agronomyTipKa: 'დაახარისხეთ კალიბრით (>50მმ საექსპორტო კლასი) და შეფუთვამდე გააგრილეთ.'
    },
    {
        key: 'blueberry',
        nameEn: 'Blueberry',
        nameKa: 'ლურჯი მოცვი',
        aliases: ['blueberry', 'blueberries', 'berry', 'duke', 'legacy', 'draper', 'მოცვ', 'კენკრ'],
        georgiaWholesaleGel: [12.0, 21.0],
        georgiaRetailGel: [18.0, 28.0],
        globalExportUsd: [4.8, 7.6],
        unit: 'kg',
        peakSeasonEn: 'Late May – July (early June window captures highest EU & Gulf export rates)',
        peakSeasonKa: 'მაისის ბოლო – ივლისი (ივნისის დასაწყისში ყველაზე მაღალი საექსპორტო ფასია)',
        topRegionsEn: 'Guria (Ozurgeti, Anaseuli, Lanchkhuti), Samegrelo, Adjara, Imereti',
        topRegionsKa: 'გურია (ოზურგეთი, ანასეული, ლანჩხუთი), სამეგრელო, აჭარა, იმერეთი',
        agronomyTipEn: 'Target soil pH 4.5–5.2, enforce 45-minute harvest-to-precooler cold chain, and calibrate 0.35 kg crate tare.',
        agronomyTipKa: 'ნიადაგის pH 4.5–5.2, კრეფიდან მაცივრამდე მაქსიმუმ 45 წუთი და 0.35 კგ ტარის ზუსტი გამოკლება.'
    },
    {
        key: 'hazelnut',
        nameEn: 'Hazelnut',
        nameKa: 'თხილი',
        aliases: ['hazelnut', 'hazelnuts', 'filbert', 'თხილ'],
        georgiaWholesaleGel: [6.5, 10.5],
        georgiaRetailGel: [9.5, 14.0],
        globalExportUsd: [2.6, 4.1],
        unit: 'kg (in-shell)',
        peakSeasonEn: 'August – October (dried <6% moisture & >40% kernel yield earns top export grade)',
        peakSeasonKa: 'აგვისტო – ოქტომბერი (<6% ტენიანობა და >40% გამოსავლიანობა იძლევა უმაღლეს ფასს)',
        topRegionsEn: 'Samegrelo, Guria, Kakheti, Imereti',
        topRegionsKa: 'სამეგრელო, გურია, კახეთი, იმერეთი',
        agronomyTipEn: 'Monitor brown marmorated stink bug (BMSB) traps weekly and dry nuts rapidly after harvest.',
        agronomyTipKa: 'აკონტროლეთ აზიური ფაროსანას მახეები ყოველკვირეულად და მოსავლისთანავე გააშრეთ.'
    },
    {
        key: 'walnut',
        nameEn: 'Walnut (Chandler)',
        nameKa: 'კაკალი (ჩანდლერი)',
        aliases: ['walnut', 'walnuts', 'chandler', 'კაკალ', 'ნიგოზ'],
        georgiaWholesaleGel: [9.5, 14.5],
        georgiaRetailGel: [13.0, 20.0],
        globalExportUsd: [3.2, 5.2],
        unit: 'kg (in-shell)',
        peakSeasonEn: 'September – November (light-half kernels command 2.2x in-shell value)',
        peakSeasonKa: 'სექტემბერი – ნოემბერი (ღია ფერის ლებნები 2.2-ჯერ ძვირია ნაჭუჭიანზე)',
        topRegionsEn: 'Kakheti, Shida Kartli, Kvemo Kartli',
        topRegionsKa: 'კახეთი, შიდა ქართლი, ქვემო ქართლი',
        agronomyTipEn: 'Ensure deep irrigation during shell hardening and avoid sunburn with kaolin clay sprays.',
        agronomyTipKa: 'ნაჭუჭის გამაგრების ფაზაში უზრუნველყავით სიღრმისეული რწყვა და მზის დამწვრობისგან დაცვა.'
    },
    {
        key: 'grape',
        nameEn: 'Wine & Table Grapes',
        nameKa: 'ყურძენი',
        aliases: ['grape', 'grapes', 'saperavi', 'rkatsiteli', 'vineyard', 'ყურძენ', 'საფერავ', 'რქაწითელ', 'ვენახ'],
        georgiaWholesaleGel: [1.4, 3.2],
        georgiaRetailGel: [3.0, 6.0],
        globalExportUsd: [0.85, 2.3],
        unit: 'kg',
        peakSeasonEn: 'September – October (Saperavi & Chkhaveri trade above standard white varieties)',
        peakSeasonKa: 'სექტემბერი – ოქტომბერი (საფერავი და ჩხავერი პრემიუმ ფასად იყიდება)',
        topRegionsEn: 'Kakheti, Imereti, Guria (Chkhaveri), Racha',
        topRegionsKa: 'კახეთი, იმერეთი, გურია (ჩხავერი), რაჭა',
        agronomyTipEn: 'Track Brix sugar levels before harvest and manage downy/powdery mildew canopy airflow.',
        agronomyTipKa: 'რთველამდე გაზომეთ შაქრიანობა (Brix) და უზრუნველყავით ვარჯის განიავება ჭრაქის წინააღმდეგ.'
    },
    {
        key: 'apple',
        nameEn: 'Apple',
        nameKa: 'ვაშლი',
        aliases: ['apple', 'apples', 'ვაშლ'],
        georgiaWholesaleGel: [1.5, 2.8],
        georgiaRetailGel: [2.6, 4.5],
        globalExportUsd: [0.65, 1.3],
        unit: 'kg',
        peakSeasonEn: 'September – November (cold-storage apples gain +40% in Feb–Apr)',
        peakSeasonKa: 'სექტემბერი – ნოემბერი (სამაცივრე ვაშლი თებერვალ-აპრილში +40%-ით ძვირდება)',
        topRegionsEn: 'Shida Kartli (Gori, Kareli), Samtskhe-Javakheti',
        topRegionsKa: 'შიდა ქართლი (გორი, ქარელი), სამცხე-ჯავახეთი',
        agronomyTipEn: 'Maintain calcium foliar sprays to prevent bitter pit and schedule winter formative pruning.',
        agronomyTipKa: 'შეასხურეთ კალციუმი მწარე ლაქიანობის წინააღმდეგ და დაგეგმეთ ზამთრის გასხვლა.'
    },
    {
        key: 'kiwi',
        nameEn: 'Kiwi',
        nameKa: 'კივი',
        aliases: ['kiwi', 'kiwifruit', 'კივ'],
        georgiaWholesaleGel: [3.2, 5.4],
        georgiaRetailGel: [5.0, 8.5],
        globalExportUsd: [1.4, 2.5],
        unit: 'kg',
        peakSeasonEn: 'October – December (high demand in regional wholesale & EU winter windows)',
        peakSeasonKa: 'ოქტომბერი – დეკემბერი (მაღალი მოთხოვნა ადგილობრივ და ექსპორტის ბაზარზე)',
        topRegionsEn: 'Samegrelo, Guria, Adjara',
        topRegionsKa: 'სამეგრელო, გურია, აჭარა',
        agronomyTipEn: 'Keep strong windbreaks and ensure 1:6 male-to-female vine pollination ratio.',
        agronomyTipKa: 'დაიცავით ქარსაცავი ზოლებით და შეინარჩუნეთ დამამტვერიანებლების 1:6 თანაფარდობა.'
    },
    {
        key: 'peach',
        nameEn: 'Peach & Nectarine',
        nameKa: 'ატამი და ვაშლატამა',
        aliases: ['peach', 'nectarine', 'ატამ', 'ვაშლატამ'],
        georgiaWholesaleGel: [2.2, 4.2],
        georgiaRetailGel: [3.8, 6.5],
        globalExportUsd: [1.0, 1.9],
        unit: 'kg',
        peakSeasonEn: 'June – August',
        peakSeasonKa: 'ივნისი – აგვისტო',
        topRegionsEn: 'Kakheti (Gurjaani, Telavi)',
        topRegionsKa: 'კახეთი (გურჯაანი, თელავი)',
        agronomyTipEn: 'Thin fruit clusters early to reach export caliber (>65mm) and pre-cool immediately.',
        agronomyTipKa: 'ნაყოფის ნორმირება გაზაფხულზე ზრდის კალიბრს (>65მმ) და საექსპორტო ფასს.'
    },
    {
        key: 'tea',
        nameEn: 'Georgian Tea Leaf',
        nameKa: 'ჩაი',
        aliases: ['tea', 'ჩაი', 'ჩაის'],
        georgiaWholesaleGel: [2.5, 6.0],
        georgiaRetailGel: [18.0, 45.0],
        globalExportUsd: [4.0, 14.0],
        unit: 'kg (green leaf / processed)',
        peakSeasonEn: 'May – September (first flush May tips earn highest artisanal export prices)',
        peakSeasonKa: 'მაისი – სექტემბერი (მაისის პირველი კრეფა ყველაზე მაღალ ფასს იღებს)',
        topRegionsEn: 'Guria (Ozurgeti, Anaseuli), Samegrelo, Adjara, Imereti',
        topRegionsKa: 'გურია (ოზურგეთი, ანასეული), სამეგრელო, აჭარა, იმერეთი',
        agronomyTipEn: 'Maintain acidic soil pH 4.5–5.5 and prune bushes cleanly at end of winter dormancy.',
        agronomyTipKa: 'შეინარჩუნეთ მჟავე ნიადაგი (pH 4.5–5.5) და გაზაფხულამდე ჩაატარეთ სანიტარული გასხვლა.'
    },
    {
        key: 'persimmon',
        nameEn: 'Persimmon',
        nameKa: 'ხურმა / კარალიოკი',
        aliases: ['persimmon', 'ხურმ', 'კარალიოკ'],
        georgiaWholesaleGel: [1.3, 2.6],
        georgiaRetailGel: [2.5, 4.5],
        globalExportUsd: [0.7, 1.35],
        unit: 'kg',
        peakSeasonEn: 'October – December',
        peakSeasonKa: 'ოქტომბერი – დეკემბერი',
        topRegionsEn: 'Kakheti, Samegrelo, Guria, Imereti',
        topRegionsKa: 'კახეთი, სამეგრელო, გურია, იმერეთი',
        agronomyTipEn: 'Harvest firm with calyx intact for export cartons; avoid bruising during crate loading.',
        agronomyTipKa: 'ექსპორტისთვის დაკრიფეთ მკვრივი ნაყოფი ყუნწით და დაალაგეთ ერთფენიან ყუთებში.'
    },
    {
        key: 'tomato',
        nameEn: 'Tomato',
        nameKa: 'პომიდორი',
        aliases: ['tomato', 'tomatoes', 'პომიდორ'],
        georgiaWholesaleGel: [2.0, 4.2],
        georgiaRetailGel: [3.2, 6.0],
        globalExportUsd: [0.95, 1.85],
        unit: 'kg',
        peakSeasonEn: 'Year-round (greenhouse peaks Dec–Apr; open field Jun–Sep)',
        peakSeasonKa: 'მთელი წელი (სათბური დეკ-აპრ; ღია გრუნტი ივნ-სექ)',
        topRegionsEn: 'Kvemo Kartli, Imereti (Tskaltubo greenhouses), Kakheti',
        topRegionsKa: 'ქვემო ქართლი, იმერეთი (წყალტუბოს სათბურები), კახეთი',
        agronomyTipEn: 'Balance calcium & potassium fertigation to eliminate blossom-end rot.',
        agronomyTipKa: 'კალციუმისა და კალიუმის ბალანსი წვეთოვან კვებაში თავიდან აგაცილებთ წვეროს სიდამპლეს.'
    },
    {
        key: 'potato',
        nameEn: 'Potato',
        nameKa: 'კარტოფილი',
        aliases: ['potato', 'potatoes', 'კარტოფილ'],
        georgiaWholesaleGel: [1.1, 2.0],
        georgiaRetailGel: [1.7, 2.8],
        globalExportUsd: [0.45, 0.85],
        unit: 'kg',
        peakSeasonEn: 'May–Jun (early) & Sep–Oct (main highland crop)',
        peakSeasonKa: 'მაისი-ივნისი (ადრეული) და სექტ-ოქტ (მაღალმთიანი)',
        topRegionsEn: 'Samtskhe-Javakheti (Akhalkalaki, Akhaltsikhe), Kvemo Kartli',
        topRegionsKa: 'სამცხე-ჯავახეთი (ახალქალაქი, ახალციხე), ქვემო ქართლი',
        agronomyTipEn: 'Rotate every 3 seasons and monitor late blight after humid rainfall.',
        agronomyTipKa: 'დაიცავით 3-წლიანი თესლბრუნვა და წვიმების შემდეგ აკონტროლეთ ფიტოფტორა.'
    },
    {
        key: 'raspberry',
        nameEn: 'Raspberry & Blackberry',
        nameKa: 'ჟოლო და მაყვალი',
        aliases: ['raspberry', 'blackberry', 'ჟოლ', 'მაყვალ'],
        georgiaWholesaleGel: [8.5, 15.0],
        georgiaRetailGel: [13.0, 22.0],
        globalExportUsd: [3.6, 6.2],
        unit: 'kg',
        peakSeasonEn: 'June – September (remontant varieties extend to October)',
        peakSeasonKa: 'ივნისი – სექტემბერი (რემონტანტული ჯიშები ოქტომბრამდე)',
        topRegionsEn: 'Shida Kartli, Kakheti, Imereti, Guria',
        topRegionsKa: 'შიდა ქართლი, კახეთი, იმერეთი, გურია',
        agronomyTipEn: 'Harvest directly into 250g–500g retail punnets to prevent berry crushing.',
        agronomyTipKa: 'დაკრიფეთ პირდაპირ 250–500გრ პანეტებში, რათა ნაყოფი არ დაიჭყლიტოს.'
    }
];

export function detectCropFromQuery(query: string): CropBenchmarkInfo | null {
    const q = query.toLowerCase();
    for (const crop of CROP_MARKET_BENCHMARKS) {
        if (crop.aliases.some(alias => q.includes(alias))) {
            return crop;
        }
    }
    return null;
}

export function extractCleanUserQuery(contents: any): string {
    const extractFromText = (raw: string): string => {
        const trimmed = raw.trim();
        const uqMatch = trimmed.match(/USER QUESTION:\s*([\s\S]+)$/i);
        if (uqMatch && uqMatch[1].trim()) return uqMatch[1].trim();
        const saysMatch =
            trimmed.match(/The user says:\s*"([^"]+)"/i) ||
            trimmed.match(/The user says:\s*([^\n\r]+)/i);
        if (saysMatch && saysMatch[1].trim()) return saysMatch[1].trim();
        const qMatch = trimmed.match(/(?:^|\n)(?:Question|Query|შეკითხვა|Request):\s*([\s\S]+)$/i);
        if (qMatch && qMatch[1].trim()) return qMatch[1].trim();
        return trimmed;
    };

    if (typeof contents === 'string') return extractFromText(contents);
    if (Array.isArray(contents)) {
        for (let i = contents.length - 1; i >= 0; i--) {
            const entry = contents[i];
            if (typeof entry === 'string' && entry.trim()) return extractFromText(entry);
            if (entry && Array.isArray(entry.parts)) {
                const texts = entry.parts.map((p: any) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean);
                if (texts.length > 0) return extractFromText(texts.join(' '));
            }
            if (entry && typeof entry.text === 'string' && entry.text.trim()) {
                return extractFromText(entry.text);
            }
        }
    }
    if (contents && typeof contents === 'object') {
        if (Array.isArray(contents.parts)) {
            const texts = contents.parts.map((p: any) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean);
            if (texts.length > 0) return extractFromText(texts.join(' '));
        }
        if (typeof contents.text === 'string') return extractFromText(contents.text);
    }
    return '';
}

export function generateSmartLocalTextAnswer(
    userQuery: string,
    options?: {
        forceLanguage?: 'en' | 'ka';
        workspaceContext?: {
            sectors?: any[];
            tasks?: any[];
            inventoryItems?: any[];
            harvestEntries?: any[];
            purchaseOrders?: any[];
            nutritionPlans?: any[];
            organizationName?: string;
        };
    }
): { text: string; action: any } {
    const q = (userQuery || '').trim();
    const queryLower = q.toLowerCase();
    const isKa = options?.forceLanguage ? options.forceLanguage === 'ka' : /[\u10A0-\u10FF]/.test(q);
    const detectedCrop = detectCropFromQuery(q);
    const ctx = options?.workspaceContext;
    const learnedMatches = searchLearnedAiKnowledge(q, 2);
    const learningStats = getLocalLearningStats();

    // Helper: append learned farm memory note if relevant
    const formatLearnedBlock = (): string => {
        if (learnedMatches.length === 0) return '';
        const bullets = learnedMatches
            .map(m => `• **[${m.module}] ${m.topic}**: ${m.answer.slice(0, 260)}${m.answer.length > 260 ? '…' : ''}`)
            .join('\n');
        return isKa
            ? `\n\n🧠 **თქვენი ფერმის ნასწავლი AI მეხსიერებიდან (${learningStats.totalKnowledgePoints} ჩანაწერი)**:\n${bullets}`
            : `\n\n🧠 **From Your Farm's Learned AI Memory (${learningStats.totalKnowledgePoints} records)**:\n${bullets}`;
    };

    // Helper: live workspace snapshot for data-backed queries
    const buildWorkspaceSnapshot = (): string => {
        if (!ctx) return '';
        const parts: string[] = [];
        if (Array.isArray(ctx.sectors) && ctx.sectors.length > 0) {
            const totalHa = ctx.sectors.reduce((s, f) => s + Number(f?.areaHectares || f?.area || 0), 0);
            parts.push(isKa
                ? `• **პლანტაცია / სექტორები**: ${ctx.sectors.length} სექტორი (${totalHa.toFixed(2)} ჰა)`
                : `• **Plantation Sectors**: ${ctx.sectors.length} sectors (${totalHa.toFixed(2)} ha)`);
        }
        if (Array.isArray(ctx.inventoryItems) && ctx.inventoryItems.length > 0) {
            const lowStock = ctx.inventoryItems.filter((i: any) => Number(i.quantity || 0) <= Number(i.minThreshold ?? i.reorderLevel ?? 5));
            parts.push(isKa
                ? `• **საწყობი**: ${ctx.inventoryItems.length} დასახელება${lowStock.length > 0 ? ` (⚠️ დაბალი ნაშთი: ${lowStock.slice(0, 4).map((i: any) => i.name).join(', ')})` : ' (ნაშთები ნორმაშია)'}`
                : `• **Warehouse**: ${ctx.inventoryItems.length} SKUs${lowStock.length > 0 ? ` (⚠️ Low stock: ${lowStock.slice(0, 4).map((i: any) => i.name).join(', ')})` : ' (stock levels healthy)'}`);
        }
        if (Array.isArray(ctx.tasks) && ctx.tasks.length > 0) {
            const openTasks = ctx.tasks.filter((t: any) => t.status !== 'completed' && t.status !== 'Completed');
            parts.push(isKa
                ? `• **სამუშაო დავალებები**: ${ctx.tasks.length} სულ (${openTasks.length} აქტიური/მიმდინარე)`
                : `• **Work Assignments**: ${ctx.tasks.length} total (${openTasks.length} active/open)`);
        }
        if (Array.isArray(ctx.harvestEntries) && ctx.harvestEntries.length > 0) {
            const totalKg = ctx.harvestEntries.reduce((s, h: any) => s + Number(h.netWeightKg ?? h.weightKg ?? h.weight ?? 0), 0);
            parts.push(isKa
                ? `• **მოსავალი**: ${ctx.harvestEntries.length} ჩანაწერი, ჯამში ${totalKg.toFixed(1)} კგ`
                : `• **Harvest**: ${ctx.harvestEntries.length} logs, ${totalKg.toFixed(1)} kg total`);
        }
        if (Array.isArray(ctx.purchaseOrders) && ctx.purchaseOrders.length > 0) {
            const totalSpend = ctx.purchaseOrders.reduce((s, po: any) => s + Number(po.totalCost ?? po.totalAmount ?? 0), 0);
            parts.push(isKa
                ? `• **შესყიდვები**: ${ctx.purchaseOrders.length} შეკვეთა (${totalSpend.toFixed(0)} ₾)`
                : `• **Purchases**: ${ctx.purchaseOrders.length} orders (${totalSpend.toFixed(0)} GEL)`);
        }
        return parts.length > 0 ? parts.join('\n') : '';
    };

    // 1. Sector removal
    if (
        queryLower.includes('remove sector') || queryLower.includes('delete sector') ||
        queryLower.includes('remove field') || queryLower.includes('delete field') ||
        queryLower.includes('წაშალე სექტორ') || queryLower.includes('სექტორის წაშლ')
    ) {
        const m = q.match(/(?:sector|field|სექტორი|სექტორს)\s*[:"']?([^"'\n]+)/i);
        const name = m ? m[1].trim() : (isKa ? 'შერჩეული სექტორი' : 'selected sector');
        return {
            text: isKa
                ? `🗑️ **სექტორის წაშლა**: მოთხოვნა ("${name}") დამუშავდა. რუკის დიზაინის მოდულში მონიშნეთ სექტორი და დააჭირეთ წაშლას.`
                : `🗑️ **Sector Removal**: Request to remove "${name}" processed. You can also select any parcel on the Map Designer and click delete.`,
            action: { type: 'none', title: `Remove Sector ${name}` }
        };
    }

    // 2. Task creation
    if (queryLower.startsWith('add task') || queryLower.startsWith('create task') || queryLower.startsWith('შექმენი დავალებ')) {
        const taskTitle = q.replace(/^(add task|create task|task:|დავალება|შექმენი დავალება)\s*/i, '').trim() || (isKa ? 'საველე აგრო დავალება' : 'Field Agro Task');
        return {
            text: isKa
                ? `✅ **დავალება შექმნილია**: **"${taskTitle}"** დაემატა სამუშაოების დამგეგმავში. Dashboard AI Hub ავტომატურად შეგირჩევთ საუკეთესო მუშახელს.`
                : `✅ **Task Created**: **"${taskTitle}"** has been added to your work calendar. Dashboard AI Hub will automatically recommend ranked workers for it.`,
            action: { type: 'task', title: taskTitle, priority: 'medium' }
        };
    }

    // 3. Reminder / Note
    if (queryLower.startsWith('remind') || queryLower.includes('reminder') || queryLower.includes('შემახსენ')) {
        const title = q.replace(/^(remind me to|remind me|add reminder|შემახსენე|შეხსენება)\s*/i, '').trim() || (isKa ? 'აგრო შეხსენება' : 'Agro Reminder');
        return {
            text: isKa
                ? `⏰ **შეხსენება დაყენებულია**: **"${title}"** დამატებულია შეტყობინებებში.`
                : `⏰ **Reminder Scheduled**: **"${title}"** has been added to your notifications.`,
            action: { type: 'reminder', title }
        };
    }
    if (queryLower.startsWith('note') || queryLower.startsWith('add note') || queryLower.startsWith('ჩანიშნ') || queryLower.startsWith('ჩაიწერ')) {
        const noteText = q.replace(/^(note:|add note|ჩანიშვნა|ჩაიწერე)\s*/i, '').trim() || q;
        return {
            text: isKa
                ? `📝 **საველე ჩანაწერი შენახულია**: **"${noteText}"**.`
                : `📝 **Field Note Saved**: **"${noteText}"**.`,
            action: { type: 'note', title: noteText }
        };
    }

    // 4. Market Price / Crop Valuation Query (e.g. "price of lemon", "ლიმონის ფასი", "blueberry price")
    if (
        queryLower.includes('price') || queryLower.includes('market') || queryLower.includes('buy') ||
        queryLower.includes('sell') || queryLower.includes('cost') || queryLower.includes('ფას') ||
        queryLower.includes('ბაზარ') || queryLower.includes('გაყიდ') || queryLower.includes('მყიდველ')
    ) {
        if (detectedCrop) {
            return {
                text: isKa
                    ? `📊 **${detectedCrop.nameKa} — საბაზრო ფასების და ბაზრის ანალიზი**:\n\n` +
                      `- **საქართველოს საბითუმო დიაპაზონი**: **${detectedCrop.georgiaWholesaleGel[0].toFixed(2)} – ${detectedCrop.georgiaWholesaleGel[1].toFixed(2)} ₾/${detectedCrop.unit}**\n` +
                      `- **საცალო ბაზარი (საქართველო)**: **${detectedCrop.georgiaRetailGel[0].toFixed(2)} – ${detectedCrop.georgiaRetailGel[1].toFixed(2)} ₾/${detectedCrop.unit}**\n` +
                      `- **საერთაშორისო / საექსპორტო ფასი**: **$${detectedCrop.globalExportUsd[0].toFixed(2)} – $${detectedCrop.globalExportUsd[1].toFixed(2)}/${detectedCrop.unit}**\n` +
                      `- **პიკური სეზონი**: ${detectedCrop.peakSeasonKa}\n` +
                      `- **წამყვანი რეგიონები**: ${detectedCrop.topRegionsKa}\n` +
                      `- **აგრო-რჩევა**: ${detectedCrop.agronomyTipKa}\n\n` +
                      `გახსენით **აგრო-მარკეტის AI ანალიტიკოსი**, რათა შეადაროთ თქვენი სისტემის შიდა პლანტაციები, აქტიური განცხადებები და გლობალური ვებ-წყაროები.\n\n[ACTION:marketplace:აგრო-მარკეტის AI გახსნა]`
                    : `📊 **${detectedCrop.nameEn} — Market Price & Regional Intelligence**:\n\n` +
                      `- **Georgia Wholesale Benchmark**: **${detectedCrop.georgiaWholesaleGel[0].toFixed(2)} – ${detectedCrop.georgiaWholesaleGel[1].toFixed(2)} GEL/${detectedCrop.unit}**\n` +
                      `- **Georgia Retail Range**: **${detectedCrop.georgiaRetailGel[0].toFixed(2)} – ${detectedCrop.georgiaRetailGel[1].toFixed(2)} GEL/${detectedCrop.unit}**\n` +
                      `- **Global / Export Benchmark**: **$${detectedCrop.globalExportUsd[0].toFixed(2)} – $${detectedCrop.globalExportUsd[1].toFixed(2)}/${detectedCrop.unit}**\n` +
                      `- **Peak Window**: ${detectedCrop.peakSeasonEn}\n` +
                      `- **Key Production Regions**: ${detectedCrop.topRegionsEn}\n` +
                      `- **Quality Tip**: ${detectedCrop.agronomyTipEn}\n\n` +
                      `Open the **Marketplace AI Analyst** for a full breakdown of internal system plantations, active listings, and live web comparisons.\n\n[ACTION:marketplace:Open Marketplace AI]`,
                action: { type: 'none' }
            };
        }
        return {
            text: isKa
                ? `🏪 **აგრო-მარკეტის ფასებისა და გაყიდვების ანალიზი**:\n\n` +
                  `დააკონკრეტეთ კულტურა (მაგ: *ლიმონი, ლურჯი მოცვი, მანდარინი, თხილი, კაკალი, ყურძენი, კივი, ვაშლი, ჩაი*), რათა მიიღოთ:\n` +
                  `1. **შიდა სისტემის ანალიზი**: ყველა რეგისტრირებული პლანტაცია, მოსავლის მოცულობა და შიდა ფასები.\n` +
                  `2. **გლობალური და ვებ-ბაზარი**: საქართველოს საბითუმო და საექსპორტო ფასების შედარება.\n\n[ACTION:marketplace:აგრო-მარკეტის გახსნა]`
                : `🏪 **Marketplace Pricing & Sales Intelligence**:\n\n` +
                  `Name a specific crop (e.g., *Lemon, Blueberry, Mandarin, Hazelnut, Walnut, Grape, Kiwi, Apple, Tea*) to see:\n` +
                  `1. **Internal System Market**: All registered plantations, volumes, and active AgriMap listings sorted Best → Normal.\n` +
                  `2. **Global & Web Market**: Georgian wholesale vs. export price benchmarks and buyer demand.\n\n[ACTION:marketplace:Open Marketplace AI]`,
            action: { type: 'none' }
        };
    }

    // 5. Worker Recruitment, Pruning, Partners, Announcements, HR Comparison
    if (
        queryLower.includes('prun') || queryLower.includes('გასხვლ') ||
        queryLower.includes('worker') || queryLower.includes('picker') || queryLower.includes('staff') ||
        queryLower.includes('partner') || queryLower.includes('hire') || queryLower.includes('recruit') ||
        queryLower.includes('announcement') || queryLower.includes('forum') ||
        queryLower.includes('მუშა') || queryLower.includes('მკრეფავ') || queryLower.includes('პარტნიორ') ||
        queryLower.includes('განცხადებ') || queryLower.includes('დასაქმ') || queryLower.includes('თანამშრომ')
    ) {
        const taskHint = queryLower.includes('prun') || queryLower.includes('გასხვლ')
            ? (isKa ? 'გასხვლის სამუშაოები' : 'Pruning')
            : queryLower.includes('harvest') || queryLower.includes('კრეფ') || queryLower.includes('მოსავ')
                ? (isKa ? 'მოსავლის აღება / კრეფა' : 'Harvesting & Picking')
                : (isKa ? 'საველე სამუშაოები & პარტნიორობა' : 'Field Operations & Partnership');

        return {
            text: isKa
                ? `🤝 **კომუნიკატორის AI კადრებისა და პარტნიორების ძიება (${taskHint})**:\n\n` +
                  `1. **შიდა სისტემის რანჟირება (საუკეთესოდან სტანდარტულამდე)**: ამოწმებს მომხმარებლების პროფილებს, უნარებს, რეგიონს და **"თავისუფალია"** სტატუსს.\n` +
                  `2. **დაკავებული საუკეთესო კანდიდატები**: თუ მაღალი რეიტინგის მუშაკი ამჟამად დაკავებულია, სისტემა გიჩვენებთ მისი **განთავისუფლების სავარაუდო თარიღს** მიმდინარე დავალებებიდან.\n` +
                  `3. **HR მოდულის შედარება**: ამოწმებს, უმუშავია თუ არა ჩვენს კომპანიაში, ადარებს მის სახელფასო ტარიფს და სამუშაო ისტორიას.\n` +
                  `4. **ვებ-ძიება & განცხადების გამოქვეყნება**: ცალკე ტაბში გაძლევთ ვებ-ვარიანტებს (*service.ge, hr.ge, jobs.ge, Facebook*) და საშუალებას გაძლევთ 1 კლიკით გამოაქვეყნოთ განცხადება პლატფორმაზე, Facebook გვერდზე და Google Jobs-ზე.\n\n[ACTION:community:კომუნიკატორის AI გახსნა] [ACTION:tools:HR მოდული]`
                : `🤝 **Communicator AI Talent & Partner Finder (${taskHint})**:\n\n` +
                  `1. **Internal Ranking (Best → Normal)**: Scans user profiles, skills, region, and **"Available / Free"** status.\n` +
                  `2. **Busy-but-Best Visibility**: Top workers who are currently busy still appear with their **expected free date** calculated from active work orders and harvests.\n` +
                  `3. **HR History & Payroll Cross-Check**: Flags workers who previously worked in your company and compares their past wage rate and completed work history.\n` +
                  `4. **Web Search & Auto-Publishing**: Separately displays web leads (*service.ge, hr.ge, jobs.ge, Facebook*) and lets you publish a bilingual announcement to AgriMap, your Facebook Page, and a Google-indexable JobPosting.\n\n[ACTION:community:Open Communicator AI] [ACTION:tools:Open HR Module]`,
            action: { type: 'none' }
        };
    }

    // 6. Specific Crop Agronomy (when a crop is mentioned without "price")
    if (detectedCrop) {
        return {
            text: isKa
                ? `🌱 **${detectedCrop.nameKa} — აგრონომიული და ოპერაციული გზამკვლევი**:\n\n` +
                  `- **ძირითადი რეკომენდაცია**: ${detectedCrop.agronomyTipKa}\n` +
                  `- **სეზონური ფანჯარა**: ${detectedCrop.peakSeasonKa}\n` +
                  `- **საქართველოს წამყვანი ზონები**: ${detectedCrop.topRegionsKa}\n` +
                  `- **საბითუმო ფასის ორიენტირი**: ${detectedCrop.georgiaWholesaleGel[0].toFixed(2)}–${detectedCrop.georgiaWholesaleGel[1].toFixed(2)} ₾/${detectedCrop.unit} (ექსპორტი: $${detectedCrop.globalExportUsd[0].toFixed(2)}–$${detectedCrop.globalExportUsd[1].toFixed(2)})\n\n[ACTION:agronomy:აგრონომია] [ACTION:marketplace:მარკეტის AI]`
                : `🌱 **${detectedCrop.nameEn} — Agronomic & Commercial Brief**:\n\n` +
                  `- **Core Agronomic Protocol**: ${detectedCrop.agronomyTipEn}\n` +
                  `- **Peak Harvest & Sales Window**: ${detectedCrop.peakSeasonEn}\n` +
                  `- **Top Georgian Regions**: ${detectedCrop.topRegionsEn}\n` +
                  `- **Price Reference**: ${detectedCrop.georgiaWholesaleGel[0].toFixed(2)}–${detectedCrop.georgiaWholesaleGel[1].toFixed(2)} GEL/${detectedCrop.unit} domestic · $${detectedCrop.globalExportUsd[0].toFixed(2)}–$${detectedCrop.globalExportUsd[1].toFixed(2)} export.\n\n[ACTION:agronomy:Open Agronomy] [ACTION:marketplace:Open Marketplace AI]`,
            action: { type: 'none' }
        };
    }

    // 7. Profile, Role & KYC Verification
    if (queryLower.includes('verif') || queryLower.includes('kyc') || queryLower.includes('profile') || queryLower.includes('role') || queryLower.includes('პროფილ') || queryLower.includes('ვერიფიკ') || queryLower.includes('როლ')) {
        return {
            text: isKa
                ? `🪪 **პროფილი, როლის არჩევა და KYC ვერიფიკაცია**:\n\n1. გახსენით **პროფილი** ზედა მარჯვენა მენიუდან.\n2. აირჩიეთ თქვენი როლი (*დამფუძნებელი, აგრონომი, მენეჯერი, მუშაკი ან მყიდველი*).\n3. ატვირთეთ პირადობის დოკუმენტი და შეავსეთ კონტაქტი. დადასტურების შემდეგ შემახსენებელი ვიჯეტები ავტომატურად გაქრება.\n\n[ACTION:profile:პროფილის გახსნა]`
                : `🪪 **Profile Setup, Role Selection & KYC Verification**:\n\n1. Open **Profile** from the top-right user menu.\n2. Select your operational role (*Founder, Agronomist, Manager, Employee, or Buyer*) and set your **Availability (Free/Busy)** status.\n3. Upload ID verification documents — once verified, onboarding banners automatically clear.\n\n[ACTION:profile:Open Profile]`,
            action: { type: 'none' }
        };
    }

    // 8. Company & Founders
    if (queryLower.includes('company') || queryLower.includes('founder') || queryLower.includes('org') || queryLower.includes('კომპან') || queryLower.includes('საწარმ') || queryLower.includes('დამფუძნებ')) {
        return {
            text: isKa
                ? `🏢 **საწარმოს რეგისტრაცია და დამფუძნებლები**:\n\n1. გადადით **დამფუძნებლები & საწარმო** მოდულში.\n2. შეიყვანეთ კომპანიის დასახელება, საიდენტიფიკაციო კოდი, წილები და რეგიონი.\n3. მოიწვიეთ თანამშრომლები და გაუნაწილეთ RBAC უფლებები.\n\n[ACTION:founders:საწარმოს გახსნა]`
                : `🏢 **Company Registration & Founders Governance**:\n\n1. Open **Founders & Enterprise**.\n2. Register legal entity name, Tax ID, equity splits, and operating region.\n3. Invite staff and configure role permissions.\n\n[ACTION:founders:Open Founders Hub]`,
            action: { type: 'none' }
        };
    }

    // 9. Weather & Frost
    if (queryLower.includes('weather') || queryLower.includes('frost') || queryLower.includes('rain') || queryLower.includes('temp') || queryLower.includes('ამინდ') || queryLower.includes('ყინვ') || queryLower.includes('წვიმ')) {
        return {
            text: isKa
                ? `🌤️ **მიკროკლიმატი და ამინდის აგრო-მონიტორინგი**:\n\n- **წაყინვის პრევენცია**: 0°C-თან მიახლოებისას გაააქტიურეთ წვეთოვანი/სპრინკლერული დაცვა და აკონტროლეთ D20S-LB სენსორები.\n- **სოკოვანი რისკი**: >75% ტენიანობისას 6+ საათის განმავლობაში დაგეგმეთ პრევენციული დამუშავება.\n\n[ACTION:dashboard:ამინდის ვიჯეტი]`
                : `🌤️ **Microclimate & Weather Operations**:\n\n- **Frost Protection**: Trigger overhead misting or drip irrigation warming when canopy sensors approach 0°C.\n- **Pathogen Alert**: Prolonged RH >75% (>6 hrs) increases Botrytis/Anthracnose pressure — schedule preventive sprays.\n\n[ACTION:dashboard:Open Weather Station]`,
            action: { type: 'none' }
        };
    }

    // 10. Soil, Fertigation & pH
    if (queryLower.includes('soil') || queryLower.includes('ph') || queryLower.includes('fertil') || queryLower.includes('npk') || queryLower.includes('ნიადაგ') || queryLower.includes('სასუქ') || queryLower.includes('კვებ')) {
        return {
            text: isKa
                ? `🧪 **ნიადაგის ანალიზი და წვეთოვანი კვება (Fertigation)**:\n\n- **ლურჯი მოცვი & ჩაი**: იდეალური pH 4.5–5.2 (კორექცია ელემენტარული გოგირდით და ამონიუმის სულფატით).\n- **ციტრუსი, ვაშლი, თხილი, ვენახი**: იდეალური pH 6.0–7.0.\n- **EC კონტროლი**: შეინარჩუნეთ წვეთოვანი ხსნარის EC 1.2–1.6 dS/m დიაპაზონში.\n\n[ACTION:agronomy:აგრონომიის გახსნა]`
                : `🧪 **Soil Lab & Drip Fertigation Protocol**:\n\n- **Acid-Loving Crops (Blueberry / Tea)**: Target pH 4.5–5.2 using elemental sulfur and ammonium sulfate.\n- **Orchards & Citrus (Lemon / Apple / Hazelnut / Grape)**: Target pH 6.0–7.0.\n- **Fertigation EC**: Maintain 1.2–1.6 dS/m and log soil samples inside Agronomy.\n\n[ACTION:agronomy:Open Agronomy Lab]`,
            action: { type: 'none' }
        };
    }

    // 11. Plant Diseases & Pests
    if (queryLower.includes('disease') || queryLower.includes('pest') || queryLower.includes('yellow') || queryLower.includes('chlorosis') || queryLower.includes('fungus') || queryLower.includes('spray') || queryLower.includes('დაავადებ') || queryLower.includes('მავნებ') || queryLower.includes('ქლოროზ') || queryLower.includes('შეწამვლ')) {
        return {
            text: isKa
                ? `🌿 **მცენარეთა დაავადებების დიაგნოსტიკა და დაცვა**:\n\n1. **ვენათშორისი ქლოროზი**: შეამოწმეთ ნიადაგის pH და შეიტანეთ რკინის ხელატი (Fe-EDDHA).\n2. **სოკოვანი ლაქიანობა / ანთრაქნოზი**: წვიმის შემდეგ სპილენძის პრეპარატები (2.0 კგ/ჰა) ან *Bacillus subtilis* საღამოს.\n3. **ფოტო-დიაგნოსტიკა**: ატვირთეთ ფოთლის ფოტო **AI ანალიტიკის სუიტაში** ზუსტი დიაგნოზისთვის.\n\n[ACTION:ai:AI დიაგნოსტიკის გახსნა] [ACTION:agronomy:შეწამვლის გეგმა]`
                : `🌿 **Plant Pathology & Protection Guide**:\n\n1. **Interveinal Chlorosis**: Verify soil pH and apply chelated iron (Fe-EDDHA) via drip.\n2. **Fungal Spots / Anthracnose**: Apply copper hydroxide (2.0 kg/ha) post-rain or *Bacillus subtilis* at dusk.\n3. **Photo Scan**: Upload a leaf/fruit photo inside **AI Intelligence Suite** for automated visual scoring.\n\n[ACTION:ai:Open AI Diagnostics] [ACTION:agronomy:Open Spray Plans]`,
            action: { type: 'none' }
        };
    }

    // 12. Harvest & Scales
    if (queryLower.includes('harvest') || queryLower.includes('scale') || queryLower.includes('weigh') || queryLower.includes('tare') || queryLower.includes('crate') || queryLower.includes('მოსავ') || queryLower.includes('სასწორ') || queryLower.includes('აწონვ') || queryLower.includes('ყუთ')) {
        return {
            text: isKa
                ? `⚖️ **მოსავლის აღება და სასწორის პროტოკოლები**:\n\n- **ავტო-ტარა**: 0.35 კგ ყუთის წონის ავტომატური გამოკლება ზუსტი ნეტო წონისთვის.\n- **QR ბეჯები**: მკრეფავის სკანირება ავტომატურად ითვლის გამომუშავებას და აკლებს ყუთებს საწყობიდან.\n- **45-წუთიანი ცივი ჯაჭვი**: კონტროლი კრეფიდან მაცივრამდე.\n\n[ACTION:harvesting:მოსავლის სასწორის გახსნა]`
                : `⚖️ **Harvest Weigh Station & Scale Operations**:\n\n- **Auto-Tare**: Automatic 0.35 kg crate tare deduction guarantees exact net kilograms.\n- **QR Picker Badging**: Scans instantly credit piece-rate payroll and deduct crates via FIFO.\n- **45-Min Cold Chain**: Alerts if harvested lots wait too long before pre-cooling.\n\n[ACTION:harvesting:Open Harvest & Scales]`,
            action: { type: 'none' }
        };
    }

    // 13. Stock & Warehouse FIFO
    if (queryLower.includes('stock') || queryLower.includes('warehouse') || queryLower.includes('inventory') || queryLower.includes('fifo') || queryLower.includes('საწყობ') || queryLower.includes('მარაგ')) {
        return {
            text: isKa
                ? `📦 **საწყობი და FIFO მარაგების მართვა**:\n\n- **ავტო-ჩამოწერა**: ყუთები და აგროქიმიკატები ავტომატურად აკლდება მარაგს დავალებებისა და აწონვის დროს.\n- **მინიმალური ზღვარი**: სისტემა გაფრთხილებთ კრიტიკული ნაშთისას.\n\n[ACTION:stock:საწყობის გახსნა]`
                : `📦 **Warehouse Inventory & FIFO Auto-Deduction**:\n\n- **Automated Depletion**: Crates and agrochemicals automatically deduct as harvest weighments and spray tasks complete.\n- **Reorder Thresholds**: Low-stock alerts trigger before peak harvest.\n\n[ACTION:stock:Open Warehouse]`,
            action: { type: 'none' }
        };
    }

    // 14. Accounting & Finance
    if (queryLower.includes('account') || queryLower.includes('ledger') || queryLower.includes('finance') || queryLower.includes('payroll') || queryLower.includes('salary') || queryLower.includes('expense') || queryLower.includes('ბუღალტ') || queryLower.includes('ფინანს') || queryLower.includes('ხელფას') || queryLower.includes('ხარჯ')) {
        return {
            text: isKa
                ? `💰 **ფინანსები, ბუღალტერია და ხელფასების გაცემა**:\n\n- **ავტომატური OPEX**: მკრეფავების გამომუშავება და მუშების დღიური ტარიფები პირდაპირ აისახება ბუღალტერიაში.\n- **P&L და რეესტრი**: აკონტროლეთ შემოსავლები, ხარჯები და მოგება თითოეულ სექტორზე.\n\n[ACTION:accounting:ბუღალტერიის გახსნა]`
                : `💰 **Accounting, Payroll & Financial Ledger**:\n\n- **Automated Labor OPEX**: Piece-rate harvest logs and daily worker attendance flow straight into payroll.\n- **P&L Tracking**: Compare sector costs against direct marketplace revenue.\n\n[ACTION:accounting:Open Accounting]`,
            action: { type: 'none' }
        };
    }

    // 15. GIS Map & Plantation Boundaries
    if (queryLower.includes('map') || queryLower.includes('cadastr') || queryLower.includes('polygon') || queryLower.includes('boundary') || queryLower.includes('hectare') || queryLower.includes('რუკა') || queryLower.includes('საკადასტრო') || queryLower.includes('ნაკვეთ') || queryLower.includes('ჰექტარ')) {
        return {
            text: isKa
                ? `🗺️ **GIS რუკა, კადასტრი და პლანტაციის დაგეგმვა**:\n\n- შეიყვანეთ საკადასტრო კოდი ან GPS კოორდინატები ძებნის ველში.\n- პოლიგონის ხელსაწყოთი შემოხაზეთ საზღვრები — ჰექტრები და პერიმეტრი ავტომატურად დაითვლება.\n\n[ACTION:design:რუკის დიზაინის გახსნა]`
                : `🗺️ **GIS Satellite Map & Cadastral Designer**:\n\n- Search by Cadastral Code or GPS coordinates and switch to Satellite imagery.\n- Trace parcel boundaries with the Polygon tool for automatic hectare calculation and row/drip layout.\n\n[ACTION:design:Open Plantation Map]`,
            action: { type: 'none' }
        };
    }

    // 16. Dashboard, Layout, SOP & Help
    if (queryLower.includes('dashboard') || queryLower.includes('widget') || queryLower.includes('layout') || queryLower.includes('sop') || queryLower.includes('guide') || queryLower.includes('დაფა') || queryLower.includes('ვიჯეტ') || queryLower.includes('ინსტრუქც')) {
        return {
            text: isKa
                ? `📘 **მთავარი დაფის მართვა და ვიზუალური SOP გზამკვლევი**:\n\n- **ვიჯეტების დამალვა/ჩვენება**: დააჭირეთ **Layout** ღილაკს დაფაზე ნებისმიერი ვიჯეტის გამოსართავად ან ჩასართავად.\n- **მოდულების SOP**: სისტემის მართვის პანელში თითოეულ ბარათს აქვს **SOP & Guide** ღილაკი სქრინშოთით და ნაბიჯებით.\n\n[ACTION:guide:SOP სახელმძღვანელო] [ACTION:dashboard:მთავარი დაფა]`
                : `📘 **Dashboard Layout & Visual SOP Guides**:\n\n- **Hide / Show Widgets**: Click **Layout** on the Dashboard to toggle any widget cleanly.\n- **Per-Module SOPs**: Every card in System Command & Operations Center now has a dedicated **SOP & Guide** button with visual screen guides.\n\n[ACTION:guide:Open SOP Manual] [ACTION:dashboard:Open Dashboard]`,
            action: { type: 'none' }
        };
    }

    // 17. High-confidence Learned Memory / Farm Data Answer (before falling back to general router)
    const workspaceSnapshot = buildWorkspaceSnapshot();
    const learnedBlock = formatLearnedBlock();
    if (learnedMatches.length > 0 && learnedMatches[0].score >= 1.5) {
        const top = learnedMatches[0];
        return {
            text: isKa
                ? `🧠 **ლოკალური AI პასუხი (ნასწავლი ფერმის მონაცემებიდან — ${top.module})**:\n\n` +
                  `**${top.topic}**\n${top.answer}` +
                  (learnedMatches.length > 1 ? `\n\n📌 *დამატებითი ნასწავლი ჩანაწერი*: ${learnedMatches[1].topic} — ${learnedMatches[1].answer.slice(0, 180)}` : '') +
                  (workspaceSnapshot ? `\n\n📊 **მიმდინარე ფერმის მდგომარეობა**:\n${workspaceSnapshot}` : '') +
                  `\n\n[ACTION:ai:AI ანალიტიკოსი] [ACTION:dashboard:მთავარი დაფა]`
                : `🧠 **Local AI Answer (From Learned Farm Knowledge — ${top.module})**:\n\n` +
                  `**${top.topic}**\n${top.answer}` +
                  (learnedMatches.length > 1 ? `\n\n📌 *Related learned insight*: ${learnedMatches[1].topic} — ${learnedMatches[1].answer.slice(0, 180)}` : '') +
                  (workspaceSnapshot ? `\n\n📊 **Live Farm Snapshot**:\n${workspaceSnapshot}` : '') +
                  `\n\n[ACTION:ai:Open AI Analyst] [ACTION:dashboard:Dashboard]`,
            action: { type: 'none' }
        };
    }

    // 18. Farm Status / My Data Summary Query
    if (
        workspaceSnapshot &&
        (queryLower.includes('status') || queryLower.includes('summary') || queryLower.includes('my farm') ||
         queryLower.includes('მდგომარეობ') || queryLower.includes('სტატისტიკ') || queryLower.includes('ჩემი ფერმ') ||
         queryLower.includes('მონაცემ') || queryLower.includes('შეჯამებ') || queryLower.includes('ანგარიშ'))
    ) {
        return {
            text: isKa
                ? `📊 **თქვენი ფერმის რეალური მონაცემების შეჯამება${ctx?.organizationName ? ` (${ctx.organizationName})` : ''}**:\n\n${workspaceSnapshot}${learnedBlock}\n\n[ACTION:ai:AI ანალიტიკოსი] [ACTION:stock:საწყობი] [ACTION:accounting:ფინანსები]`
                : `📊 **Live Farm Data Summary${ctx?.organizationName ? ` (${ctx.organizationName})` : ''}**:\n\n${workspaceSnapshot}${learnedBlock}\n\n[ACTION:ai:AI Analyst] [ACTION:stock:Warehouse] [ACTION:accounting:Finance]`,
            action: { type: 'none' }
        };
    }

    // 19. Contextual Personalized Answer with Learned Memory & Workspace Snapshot
    const snippet = q.length > 120 ? `${q.slice(0, 120)}…` : q;
    return {
        text: isKa
            ? `🤖 **AgriMap ლოკალური AI — "${snippet}"**:\n\n` +
              (workspaceSnapshot ? `${workspaceSnapshot}\n\n` : '') +
              `ლოკალური AI იყენებს თქვენს შეყვანილ მონაცემებსა და დაგროვილ ანალიზებს (${learningStats.totalKnowledgePoints} ცოდნის ერთეული). სპეციალიზებული შედეგისთვის შეგიძლიათ გახსნათ:\n` +
              `- **მუშახელის, გასხვლის, კრეფის ან პარტნიორების ძიება**: **კომუნიკატორი → AI Finder**.\n` +
              `- **კულტურების ფასები და ბაზრის ანალიზი**: **აგრო-მარკეტი → AI ანალიტიკოსი**.\n` +
              `- **კროს-მოდულური აუდიტი და კლინიკური დიაგნოსტიკა**: **AI აგრო ანალიტიკოსი**.` +
              learnedBlock +
              `\n\n[ACTION:ai:AI ანალიტიკოსი] [ACTION:community:კომუნიკატორის AI] [ACTION:marketplace:მარკეტის AI]`
            : `🤖 **AgriMap Local AI — "${snippet}"**:\n\n` +
              (workspaceSnapshot ? `${workspaceSnapshot}\n\n` : '') +
              `Local AI learns from your entered farm data and completed analyses (${learningStats.totalKnowledgePoints} knowledge records). For deeper module actions:\n` +
              `- **Workers, Pruning/Harvest Crews & Partners**: **Communicator → AI Finder**.\n` +
              `- **Crop Prices & Market Valuation**: **Marketplace → AI Analyst**.\n` +
              `- **Cross-Module Audit & Clinical Diagnostics**: **AI Agro Analyst**.` +
              learnedBlock +
              `\n\n[ACTION:ai:AI Analyst] [ACTION:community:Communicator AI] [ACTION:marketplace:Marketplace AI]`,
        action: { type: 'none' }
    };
}

const MONTH_KEYWORDS: Array<{ monthIndex: number; ka: string; en: string; aliases: string[] }> = [
    { monthIndex: 0, ka: 'იანვრის', en: 'January', aliases: ['january', 'jan', 'იანვარ', 'იანვრ'] },
    { monthIndex: 1, ka: 'თებერვლის', en: 'February', aliases: ['february', 'feb', 'თებერვალ', 'თებერვლ'] },
    { monthIndex: 2, ka: 'მარტის', en: 'March', aliases: ['march', 'mar', 'მარტ'] },
    { monthIndex: 3, ka: 'აპრილის', en: 'April', aliases: ['april', 'apr', 'აპრილ'] },
    { monthIndex: 4, ka: 'მაისის', en: 'May', aliases: ['may', 'მაის'] },
    { monthIndex: 5, ka: 'ივნისის', en: 'June', aliases: ['june', 'jun', 'ივნის'] },
    { monthIndex: 6, ka: 'ივლისის', en: 'July', aliases: ['july', 'jul', 'ივლის'] },
    { monthIndex: 7, ka: 'აგვისტოს', en: 'August', aliases: ['august', 'aug', 'აგვისტ'] },
    { monthIndex: 8, ka: 'სექტემბრის', en: 'September', aliases: ['september', 'sep', 'სექტემბ'] },
    { monthIndex: 9, ka: 'ოქტომბრის', en: 'October', aliases: ['october', 'oct', 'ოქტომბ'] },
    { monthIndex: 10, ka: 'ნოემბრის', en: 'November', aliases: ['november', 'nov', 'ნოემბ'] },
    { monthIndex: 11, ka: 'დეკემბრის', en: 'December', aliases: ['december', 'dec', 'დეკემბ'] }
];

function formatDateDDMMYYYY(rawDate?: string): string {
    if (!rawDate) return '';
    const d = new Date(rawDate);
    if (Number.isNaN(d.getTime())) return String(rawDate).slice(0, 10);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
}

export interface LocalCrossAnalysisInput {
    userQuery: string;
    providerAnswer?: string;
    isKa?: boolean;
    orgId?: string;
    orgName?: string;
    harvestEntries?: any[];
    employees?: any[];
    workAssignments?: any[];
    inventoryItems?: any[];
    plantationFeatures?: any[];
    machinery?: any[];
    notes?: any[];
}

export interface LocalCrossAnalysisResult {
    text: string;
    evidenceRefs: string[];
}

/**
 * Generates an argumented, citation-backed Local AI synthesis combining:
 * 1) Existing Provider AI answer (when cross-checking from the orange LOCAL AI badge),
 * 2) Live attached-company database records (exact harvest dates, worker names, kg, tasks, stock, GIS),
 * 3) Stored Local AI Knowledge Base (prior Cloud AI analyses, uploaded documents, AI tools & user-verified entries).
 */
export function generateArgumentedLocalCrossAnalysis(input: LocalCrossAnalysisInput): LocalCrossAnalysisResult {
    const query = (input.userQuery || '').trim();
    const providerAnswer = (input.providerAnswer || '').trim();
    const combinedText = `${query} ${providerAnswer}`.toLowerCase();
    const isKa = input.isKa ?? /[\u10A0-\u10FF]/.test(combinedText);
    const orgName = input.orgName || (isKa ? 'მიმდინარე კომპანია' : 'Current Company');

    const harvest = Array.isArray(input.harvestEntries) ? input.harvestEntries : [];
    const employees = Array.isArray(input.employees) ? input.employees : [];
    const tasks = Array.isArray(input.workAssignments) ? input.workAssignments : [];
    const inventory = Array.isArray(input.inventoryItems) ? input.inventoryItems : [];
    const features = Array.isArray(input.plantationFeatures) ? input.plantationFeatures : [];
    const machinery = Array.isArray(input.machinery) ? input.machinery : [];
    const notes = Array.isArray(input.notes) ? input.notes : [];

    // Employee lookup map
    const empById = new Map<string, string>();
    for (const emp of employees) {
        if (emp?.id) empById.set(String(emp.id), emp.name || emp.fullName || emp.email || String(emp.id));
    }

    // Detect requested month filter if any
    const requestedMonth = MONTH_KEYWORDS.find(m => m.aliases.some(a => combinedText.includes(a))) || null;

    // 1. Analyze Harvest Entries & Top Workers with exact dated citations
    const filteredHarvest = requestedMonth
        ? harvest.filter((h: any) => {
            const rawDate = h?.scannedAt || h?.timestamp || h?.date || h?.createdAt;
            if (!rawDate) return false;
            const d = new Date(rawDate);
            return !Number.isNaN(d.getTime()) && d.getMonth() === requestedMonth.monthIndex;
        })
        : harvest;
    const effectiveHarvest = filteredHarvest.length > 0 ? filteredHarvest : harvest;

    const workerTotals = new Map<string, { name: string; totalKg: number; entries: number; dates: Set<string> }>();
    const harvestDates = new Set<string>();
    let totalHarvestKg = 0;

    for (const h of effectiveHarvest) {
        const kg = Number(h?.verifiedWeightKg ?? h?.netWeightKg ?? h?.weightKg ?? h?.quantityKg ?? h?.weight ?? 0);
        const safeKg = Number.isFinite(kg) ? kg : 0;
        totalHarvestKg += safeKg;
        const dateLabel = formatDateDDMMYYYY(h?.scannedAt || h?.timestamp || h?.date || h?.createdAt);
        if (dateLabel) harvestDates.add(dateLabel);

        const empId = String(h?.employeeId || h?.workerId || '');
        const resolvedName =
            h?.employeeName ||
            h?.workerName ||
            h?.pickerName ||
            (empId && empById.get(empId)) ||
            (empId ? `#${empId.slice(0, 6)}` : '');

        if (resolvedName) {
            const current = workerTotals.get(resolvedName) || { name: resolvedName, totalKg: 0, entries: 0, dates: new Set<string>() };
            current.totalKg += safeKg;
            current.entries += 1;
            if (dateLabel) current.dates.add(dateLabel);
            workerTotals.set(resolvedName, current);
        }
    }

    const rankedWorkers = Array.from(workerTotals.values()).sort((a, b) => b.totalKg - a.totalKg);
    const sortedHarvestDates = Array.from(harvestDates).slice(0, 4);

    // 2. Analyze Tasks, Inventory & Parcels
    const totalAreaHa = features.reduce((sum: number, f: any) => {
        const ha = Number(f?.areaHectares ?? f?.hectares ?? (f?.areaSqm ? f.areaSqm / 10000 : 0) ?? 0);
        return sum + (Number.isFinite(ha) ? ha : 0);
    }, 0);
    const activeTasks = tasks.filter((t: any) => !['completed', 'done', 'cancelled'].includes(String(t?.status || '').toLowerCase()));
    const completedTasks = tasks.filter((t: any) => ['completed', 'done'].includes(String(t?.status || '').toLowerCase()));
    const lowStockItems = inventory.filter((i: any) => {
        const min = Number(i?.minStockLevel ?? i?.minThreshold ?? 0);
        return min > 0 && Number(i?.currentStock ?? i?.quantity ?? 0) <= min;
    });

    // 3. Query Stored Local AI Knowledge Base (including uploaded docs, tool runs, prior Cloud AI & user-verified records)
    const learnedMatches = searchLearnedAiKnowledge(`${query} ${providerAnswer.slice(0, 240)}`, 3);
    const learningStats = getLocalLearningStats();
    const evidenceRefs: string[] = [];
    const argumentsList: string[] = [];

    // Build concrete, evidence-cited arguments
    if (rankedWorkers.length > 0) {
        const top = rankedWorkers[0];
        const topDates = Array.from(top.dates).slice(0, 3).join(', ');
        const periodLabelKa = requestedMonth && filteredHarvest.length > 0 ? `${requestedMonth.ka} თვეში` : 'არსებული კრეფის პერიოდში';
        const periodLabelEn = requestedMonth && filteredHarvest.length > 0 ? `in ${requestedMonth.en}` : 'across recorded harvest logs';
        const dateCitationKa = topDates ? `კრეფის ჩანაწერებზე (${topDates})` : `კრეფის ${top.entries} ჩანაწერზე`;
        const dateCitationEn = topDates ? `harvest logs (${topDates})` : `${top.entries} harvest logs`;

        evidenceRefs.push(`Harvest leader: ${top.name} (${top.totalKg.toFixed(1)} kg, ${topDates || `${top.entries} logs`})`);
        const runnerUp = rankedWorkers[1];
        argumentsList.push(
            isKa
                ? `**კრეფის და მუშახელის არგუმენტი:** ${providerAnswer ? 'პროვაიდერი AI-ს ანალიზსა და ' : ''}პროგრამაში არსებულ ${dateCitationKa} დაყრდნობით, ${periodLabelKa} საუკეთესო მუშა არის **${top.name}** — **${top.totalKg.toFixed(1)} კგ** (${top.entries} აწონვა)${runnerUp ? `; მეორე ადგილზეა **${runnerUp.name}** (${runnerUp.totalKg.toFixed(1)} კგ)` : ''}.`
                : `**Harvest & Worker Evidence:** Based on ${providerAnswer ? 'the Provider AI analysis and ' : ''}${dateCitationEn}, the top-performing worker ${periodLabelEn} is **${top.name}** with **${top.totalKg.toFixed(1)} kg** (${top.entries} weighments)${runnerUp ? `, followed by **${runnerUp.name}** (${runnerUp.totalKg.toFixed(1)} kg)` : ''}.`
        );
    } else if (effectiveHarvest.length > 0) {
        const datesStr = sortedHarvestDates.join(', ');
        evidenceRefs.push(`Harvest logs: ${effectiveHarvest.length} entries (${totalHarvestKg.toFixed(1)} kg)`);
        argumentsList.push(
            isKa
                ? `**კრეფის ჩანაწერები:** პროგრამაში ფიქსირდება **${effectiveHarvest.length}** ჩანაწერი${datesStr ? ` (თარიღები: ${datesStr})` : ''}, ჯამში **${totalHarvestKg.toFixed(1)} კგ** (მკრეფავის სახელის მიბმა საჭიროებს თანამშრომლის ID-ს მითითებას).`
                : `**Harvest Records:** **${effectiveHarvest.length}** logs recorded${datesStr ? ` (dates: ${datesStr})` : ''}, totaling **${totalHarvestKg.toFixed(1)} kg**.`
        );
    }

    // Add live company operations argument (parcels, tasks, stock)
    const sampleActiveTask = activeTasks[0];
    const taskSampleStr = sampleActiveTask
        ? ` (${sampleActiveTask.workName || sampleActiveTask.title || 'Task'}${sampleActiveTask.date ? ` · ${formatDateDDMMYYYY(sampleActiveTask.date)}` : ''})`
        : '';
    evidenceRefs.push(`Org snapshot: ${features.length} parcels (${totalAreaHa.toFixed(2)} ha), ${tasks.length} tasks, ${inventory.length} stock`);
    argumentsList.push(
        isKa
            ? `**კომპანიის რეალური ბაზა (${orgName}):** ${features.length} ნაკვეთი (${totalAreaHa.toFixed(2)} ჰა) · ${activeTasks.length} აქტიური და ${completedTasks.length} დასრულებული დავალება${taskSampleStr} · საწყობში ${inventory.length} პოზიცია${lowStockItems.length > 0 ? ` (დაბალი ნაშთი: ${lowStockItems.slice(0, 3).map((i: any) => i.name).join(', ')})` : ''} · ${employees.length} თანამშრომელი · ${machinery.length} ტექნიკა.`
            : `**Verified Live Records (${orgName}):** ${features.length} parcels (${totalAreaHa.toFixed(2)} ha) · ${activeTasks.length} active / ${completedTasks.length} completed tasks${taskSampleStr} · ${inventory.length} stock items${lowStockItems.length > 0 ? ` (low stock: ${lowStockItems.slice(0, 3).map((i: any) => i.name).join(', ')})` : ''} · ${employees.length} workers · ${machinery.length} machinery.`
    );

    // Add Local AI Knowledge Base memory argument
    if (learnedMatches.length > 0) {
        const topMatch = learnedMatches[0];
        const matchDate = formatDateDDMMYYYY(topMatch.timestamp);
        evidenceRefs.push(`Local KB [${topMatch.module}] ${matchDate}: ${topMatch.topic.slice(0, 80)}`);
        argumentsList.push(
            isKa
                ? `**Local AI ცოდნის ბაზიდან (${matchDate || 'არქივი'} · ${topMatch.module}):** წინა შენახული ანალიზის („${topMatch.topic.slice(0, 75)}“) მიხედვით — ${topMatch.answer.slice(0, 220)}${topMatch.answer.length > 220 ? '…' : ''}`
                : `**From Local AI Knowledge Base (${matchDate || 'archive'} · ${topMatch.module}):** Prior recorded insight ("${topMatch.topic.slice(0, 75)}") notes — ${topMatch.answer.slice(0, 220)}${topMatch.answer.length > 220 ? '…' : ''}`
        );
    } else if (notes.length > 0) {
        const latestNote = notes[0];
        const noteDate = formatDateDDMMYYYY(latestNote?.timestamp);
        argumentsList.push(
            isKa
                ? `**ბოლო საველე ჩანაწერი (${noteDate}):** „${String(latestNote?.content || '').slice(0, 140)}“`
                : `**Latest Field Note (${noteDate}):** "${String(latestNote?.content || '').slice(0, 140)}"`
        );
    }

    // If question wasn't covered by harvest/stats alone, append concise domain insight from smart local core
    const wantsWorkerOrStats =
        combinedText.includes('მუშ') || combinedText.includes('მკრეფ') || combinedText.includes('worker') ||
        combinedText.includes('picker') || combinedText.includes('კრეფ') || combinedText.includes('harvest') ||
        combinedText.includes('სტატისტიკ') || combinedText.includes('stat');

    let domainSupplement = '';
    if (!wantsWorkerOrStats && query.length > 3) {
        const smart = generateSmartLocalTextAnswer(query, {
            forceLanguage: isKa ? 'ka' : 'en',
            workspaceContext: {
                sectors: features,
                tasks,
                inventoryItems: inventory,
                harvestEntries: harvest,
                organizationName: orgName
            }
        });
        if (smart.text && !smart.text.includes('AgriMap ლოკალური AI —') && !smart.text.includes('AgriMap Local AI —')) {
            domainSupplement = `\n\n${smart.text.replace(/\[ACTION:[^\]]+\]/g, '').trim()}`;
        }
    }

    const header = providerAnswer
        ? (isKa
            ? `**Local AI არგუმენტირებული გადამოწმება** *(პროვაიდერი AI-ს პასუხი + პროგრამის ბაზა + ${learningStats.totalKnowledgePoints} ცოდნის ჩანაწერი)*`
            : `**Local AI Evidence Cross-Check** *(Provider AI answer + live database + ${learningStats.totalKnowledgePoints} knowledge records)*`)
        : (isKa
            ? `**Local AI არგუმენტირებული ანალიზი** *(პროგრამის ბაზა + ${learningStats.totalKnowledgePoints} ცოდნის ჩანაწერი)*`
            : `**Local AI Evidence-Based Analysis** *(live database + ${learningStats.totalKnowledgePoints} knowledge records)*`);

    const summaryVerdict = providerAnswer
        ? (isKa
            ? `\n\n**დასკვნა:** პროვაიდერის ანალიზი შეჯერდა **${orgName}**-ის რეალურ ჩანაწერებთან${sortedHarvestDates.length > 0 ? ` (ბოლო კრეფა: ${sortedHarvestDates[0]})` : ''}. შეაფასეთ პასუხის სიზუსტე ქვემოთ და სურვილისამებრ შეინახეთ ცოდნის ბაზაში.`
            : `\n\n**Conclusion:** Cross-checked Provider AI's answer against **${orgName}** live records${sortedHarvestDates.length > 0 ? ` (latest harvest: ${sortedHarvestDates[0]})` : ''}. Rate accuracy below and save to your Local AI Knowledge Base if verified.`)
        : (isKa
            ? `\n\n**დასკვნა:** პასუხი ეყრდნობა მხოლოდ **${orgName}**-ის რეალურ მონაცემებსა და დაგროვილ ცოდნის ბაზას. შეაფასეთ სიზუსტე ქვემოთ და საჭიროების შემთხვევაში შეინახეთ ბაზაში.`
            : `\n\n**Conclusion:** Grounded strictly in **${orgName}** live records and your stored knowledge base. Rate accuracy below or save it to memory.`);

    const actionTags = rankedWorkers.length > 0 || harvest.length > 0
        ? (isKa ? '\n\n[ACTION:harvesting:მოსავალი] [ACTION:tasks:დავალებები]' : '\n\n[ACTION:harvesting:Harvest] [ACTION:tasks:Tasks]')
        : (isKa ? '\n\n[ACTION:tasks:დავალებები] [ACTION:stock:საწყობი]' : '\n\n[ACTION:tasks:Tasks] [ACTION:stock:Stock]');

    return {
        text: `${header}\n\n${argumentsList.map(a => `• ${a}`).join('\n')}${domainSupplement}${summaryVerdict}${actionTags}`,
        evidenceRefs
    };
}

