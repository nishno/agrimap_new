import React, { useState, useCallback } from 'react';
import {
    Sparkles,
    Search,
    Store,
    Globe,
    Sprout,
    ExternalLink,
    Loader2,
    TrendingUp,
    PlusCircle,
    Star,
    AlertCircle,
    MapPin
} from 'lucide-react';
import { toast } from 'sonner';
import type {
    Listing,
    Bid,
    Review,
    PlantationFeature,
    Crop,
    HarvestEvent,
    Organization
} from '../../types';
import {
    analyzeMarketplaceWithAi,
    type MarketplaceAiAnalysisResult,
    type MarketMatchTier
} from '../../services/marketplaceAiService';

interface MarketplaceAiPanelProps {
    listings: Listing[];
    bids: Bid[];
    reviews: Review[];
    plantationFeatures: PlantationFeature[];
    crops?: Crop[];
    harvestEvents?: HarvestEvent[];
    organizations?: Organization[];
    isKa: boolean;
    onSelectListing: (listing: Listing) => void;
    onCreateListingWithRecommendation?: (draft: { cropType: string; pricePerUnit?: number; title: string }) => void;
}

const MARKET_PROMPTS_EN = [
    'What is the price of lemon?',
    'Blueberry wholesale vs export price',
    'Mandarin & citrus prices in Georgia',
    'Hazelnut market demand & listings'
];

const MARKET_PROMPTS_KA = [
    'რა ღირს ლიმონი ბაზარზე?',
    'მოცვის შიდა და საექსპორტო ფასი',
    'მანდარინის ფასი საქართველოში',
    'თხილის ფასები და შეთავაზებები'
];

const tierStyle = (tier: MarketMatchTier) => {
    if (tier === 'best') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (tier === 'strong') return 'bg-sky-50 text-sky-700 border-sky-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
};

const tierLabel = (tier: MarketMatchTier, isKa: boolean) => {
    if (tier === 'best') return isKa ? 'საუკეთესო' : 'Best';
    if (tier === 'strong') return isKa ? 'კარგი' : 'Strong';
    return isKa ? 'ნორმალური' : 'Normal';
};

const isSafeHttpUrl = (url?: string) => typeof url === 'string' && /^https?:\/\//i.test(url.trim());

export const MarketplaceAiPanel: React.FC<MarketplaceAiPanelProps> = ({
    listings,
    bids,
    reviews,
    plantationFeatures,
    crops = [],
    harvestEvents = [],
    organizations = [],
    isKa,
    onSelectListing,
    onCreateListingWithRecommendation
}) => {
    const [query, setQuery] = useState('');
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [result, setResult] = useState<MarketplaceAiAnalysisResult | null>(null);
    const [subTab, setSubTab] = useState<'INTERNAL' | 'GLOBAL'>('INTERNAL');

    const runAnalysis = useCallback(
        async (rawInput: string) => {
            const clean = rawInput.trim();
            if (!clean) return;
            setIsAnalyzing(true);
            try {
                const res = await analyzeMarketplaceWithAi({
                    query: clean,
                    listings,
                    bids,
                    reviews,
                    plantationFeatures,
                    crops,
                    harvestEvents,
                    organizations,
                    language: isKa ? 'ka' : 'en'
                });
                setResult(res);
            } catch (err: any) {
                toast.error(err?.message || (isKa ? 'ბაზრის AI ანალიზის შეცდომა' : 'Market AI analysis error'));
            } finally {
                setIsAnalyzing(false);
            }
        },
        [listings, bids, reviews, plantationFeatures, crops, harvestEvents, organizations, isKa]
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        runAnalysis(query);
    };

    const prompts = isKa ? MARKET_PROMPTS_KA : MARKET_PROMPTS_EN;

    return (
        <div className="flex flex-col h-full bg-slate-50/70 overflow-hidden">
            {/* Prompt Input Header */}
            <div className="p-4 bg-white border-b border-slate-200 space-y-3 shrink-0">
                <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{isKa ? 'AI ბაზრის და ფასების ანალიტიკოსი' : 'AI Market & Price Intelligence'}</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                        {isKa
                            ? 'აანალიზებს სისტემის ყველა პლანტაციასა და განცხადებას + გარე/გლობალურ ფასებს ცალ-ცალკე.'
                            : 'Analyzes all internal plantations & marketplace listings alongside external Georgian & global market prices.'}
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder={isKa ? 'მაგ: რა ღირს ლიმონი?' : 'e.g. What is the price of lemon?'}
                            className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition-all"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={isAnalyzing || !query.trim()}
                        className="px-4 py-2.5 bg-slate-900 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                    >
                        {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
                        <span>{isKa ? 'ანალიზი' : 'Analyze'}</span>
                    </button>
                </form>

                <div className="flex flex-wrap gap-1.5">
                    {prompts.map((p, idx) => (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => {
                                setQuery(p);
                                runAnalysis(p);
                            }}
                            className="text-[11px] font-medium px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg border border-slate-200/80 transition-colors text-left cursor-pointer"
                        >
                            {p}
                        </button>
                    ))}
                </div>
            </div>

            {/* Internal vs Global Tabs */}
            {result && (
                <div className="px-4 pt-2 bg-white border-b border-slate-200 flex gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setSubTab('INTERNAL')}
                        className={`flex-1 py-2 text-xs font-semibold border-b-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            subTab === 'INTERNAL'
                                ? 'border-emerald-600 text-emerald-700'
                                : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <Store className="w-3.5 h-3.5" />
                        <span>
                            {isKa ? 'შიდა სისტემა' : 'Internal System'} ({result.internalSummary.listingsCount})
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setSubTab('GLOBAL')}
                        className={`flex-1 py-2 text-xs font-semibold border-b-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            subTab === 'GLOBAL'
                                ? 'border-indigo-600 text-indigo-700'
                                : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <Globe className="w-3.5 h-3.5" />
                        <span>
                            {isKa ? 'გლობალური & ვები' : 'Global & Web'} ({result.globalSummary.sources.length})
                        </span>
                    </button>
                </div>
            )}

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {!result && !isAnalyzing && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2.5">
                        <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                            <TrendingUp className="w-5 h-5" />
                        </div>
                        <h4 className="text-sm font-bold text-slate-900">
                            {isKa ? 'ჰკითხეთ AI-ს ნებისმიერი კულტურის ფასი ან ბაზრის ანალიზი' : 'Ask AI about any crop price, supply, or buyer demand'}
                        </h4>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                            {isKa
                                ? 'მაგ: „რა ღირს ლიმონი?“ — AI გააანალიზებს სისტემის ყველა ლიმონის პლანტაციასა და ბაზრის განცხადებას, ხოლო ცალკე ტაბში მოგაწვდით საქართველოსა და გლობალურ ფასებს.'
                                : 'Example: "What is the price of lemon?" — AI scans all lemon plantations & internal listings, then compares them with Georgian wholesale and global export prices.'}
                        </p>
                    </div>
                )}

                {isAnalyzing && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col items-center justify-center gap-3">
                        <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
                        <p className="text-xs font-semibold text-slate-600">
                            {isKa ? 'მიმდინარეობს პლანტაციების, ბაზრის და გლობალური ფასების ანალიზი...' : 'Scanning plantations, internal marketplace & global prices...'}
                        </p>
                    </div>
                )}

                {/* TAB 1: INTERNAL SYSTEM */}
                {result && !isAnalyzing && subTab === 'INTERNAL' && (
                    <div className="space-y-3.5">
                        {/* Internal Recommendation Banner */}
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 text-xs text-emerald-950 leading-relaxed">
                            <span className="font-bold block mb-1">
                                {isKa ? `შიდა სისტემის დასკვნა · ${result.cropName}` : `Internal System Summary · ${result.cropName}`}
                            </span>
                            {result.internalSummary.recommendation}
                        </div>

                        {/* Plantations + Listings KPI Grid */}
                        <div className="grid grid-cols-2 gap-2.5">
                            <div className="bg-white border border-slate-200 rounded-xl p-3">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                                    <Sprout className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>{isKa ? 'პლანტაციები' : 'Plantations'}</span>
                                </div>
                                <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
                                    {result.internalSummary.plantations.matchingPlantationsCount}{' '}
                                    <span className="text-xs font-medium text-slate-500">
                                        ({result.internalSummary.plantations.totalAreaHa.toFixed(2)} ha)
                                    </span>
                                </p>
                                {result.internalSummary.plantations.totalLoggedHarvestKg > 0 && (
                                    <p className="text-[11px] text-emerald-700 font-medium mt-0.5 tabular-nums">
                                        {isKa ? 'მოსავალი' : 'Logged'}: {result.internalSummary.plantations.totalLoggedHarvestKg.toFixed(0)} kg
                                    </p>
                                )}
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                                    <Store className="w-3.5 h-3.5 text-indigo-600" />
                                    <span>{isKa ? 'შიდა ფასი (საშ.)' : 'Internal Avg Price'}</span>
                                </div>
                                <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
                                    {result.internalSummary.avgPrice !== null
                                        ? `$${result.internalSummary.avgPrice.toFixed(2)}/${result.internalSummary.unit}`
                                        : '—'}
                                </p>
                                {result.internalSummary.minPrice !== null && result.internalSummary.maxPrice !== null && (
                                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                        ${result.internalSummary.minPrice.toFixed(2)} – ${result.internalSummary.maxPrice.toFixed(2)}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Matched Plantation Regions */}
                        {result.internalSummary.plantations.sampleNames.length > 0 && (
                            <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
                                <p className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                                    <MapPin className="w-3 h-3 text-emerald-600" />
                                    {isKa ? 'შესაბამისი პლანტაციები სისტემაში' : 'Matching Plantations in System'}
                                </p>
                                <p className="text-xs text-slate-700 font-medium">
                                    {result.internalSummary.plantations.sampleNames.join(' · ')}
                                </p>
                            </div>
                        )}

                        {/* Ranked Internal Listings (Best -> Normal) */}
                        <div className="space-y-2">
                            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                                {isKa ? 'ბაზრის შეთავაზებები (საუკეთესო → ნორმალური)' : 'Ranked Internal Listings (Best → Normal)'}
                            </h4>
                            {result.internalSummary.rankedListings.length === 0 ? (
                                <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-500">
                                    {isKa
                                        ? 'ამ კულტურაზე შიდა ბაზარში განცხადება ჯერ არ არის. გადადით „გლობალური & ვები“ ტაბში საბაზრო ფასის სანახავად ან შექმენით პირველი განცხადება.'
                                        : 'No internal listings found for this crop yet. Check the Global & Web tab for market pricing or publish the first listing.'}
                                </div>
                            ) : (
                                result.internalSummary.rankedListings.map((item) => (
                                    <button
                                        key={item.listing.id}
                                        type="button"
                                        onClick={() => onSelectListing(item.listing)}
                                        className="w-full text-left bg-white border border-slate-200 hover:border-emerald-400 rounded-xl p-3 space-y-1.5 transition-all cursor-pointer shadow-xs"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-xs font-bold text-slate-900 truncate">{item.listing.title}</span>
                                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${tierStyle(item.tier)}`}>
                                                        {tierLabel(item.tier, isKa)} · {item.score}%
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-500 mt-0.5">
                                                    {item.listing.sellerName} · {item.listing.quantity} {item.listing.unit}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0 tabular-nums">
                                                <div className="text-sm font-bold text-emerald-700">${item.price.toFixed(2)}</div>
                                                <div className="text-[10px] text-slate-400">/{item.listing.unit}</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                                            <span>{item.reason}</span>
                                            {item.reviewCount > 0 && (
                                                <span className="inline-flex items-center gap-0.5 text-amber-600 font-semibold">
                                                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                                    {item.avgRating.toFixed(1)}
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                ))
                            )}
                        </div>
                    </div>
                )}

                {/* TAB 2: GLOBAL & WEB MARKET */}
                {result && !isAnalyzing && subTab === 'GLOBAL' && (
                    <div className="space-y-3.5">
                        {/* Price Benchmark Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="bg-white border border-slate-200 rounded-xl p-3">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">{isKa ? 'საქ. საბითუმო' : 'Georgia Wholesale'}</p>
                                <p className="text-xs font-bold text-slate-900 tabular-nums mt-1">{result.globalSummary.georgiaWholesaleRange}</p>
                            </div>
                            <div className="bg-white border border-slate-200 rounded-xl p-3">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">{isKa ? 'საქ. საცალო' : 'Georgia Retail'}</p>
                                <p className="text-xs font-bold text-slate-900 tabular-nums mt-1">{result.globalSummary.georgiaRetailRange}</p>
                            </div>
                            <div className="bg-white border border-emerald-200 bg-emerald-50/40 rounded-xl p-3">
                                <p className="text-[10px] font-bold text-emerald-700 uppercase">{isKa ? 'გლობ. ექსპორტი' : 'Global Export'}</p>
                                <p className="text-xs font-bold text-emerald-800 tabular-nums mt-1">{result.globalSummary.globalExportRange}</p>
                            </div>
                        </div>

                        {/* AI Summary */}
                        <div className="bg-white border border-indigo-200 rounded-2xl p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                                    <Globe className="w-4 h-4 text-indigo-600" />
                                    {result.globalSummary.mode === 'live_google_search'
                                        ? (isKa ? 'პირდაპირი Google Search ბაზრის ანალიზი' : 'Live Google Search Market Analysis')
                                        : (isKa ? 'რეგიონული და გლობალური ბაზრის ანალიზი' : 'Regional & Global Market Benchmarks')}
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    {result.globalSummary.mode === 'live_google_search' ? 'LIVE WEB' : 'BENCHMARK'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">{result.globalSummary.aiSummary}</p>
                            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1">
                                <span><strong>{isKa ? 'სეზონი' : 'Peak'}:</strong> {result.globalSummary.peakSeason}</span>
                                <span><strong>{isKa ? 'რეგიონები' : 'Regions'}:</strong> {result.globalSummary.topRegions}</span>
                            </div>
                            {result.globalSummary.upstreamNotice && result.globalSummary.mode !== 'live_google_search' && (
                                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{result.globalSummary.upstreamNotice.message}</span>
                                </p>
                            )}
                        </div>

                        {/* 1-Click Create Listing at Recommended Price */}
                        {onCreateListingWithRecommendation && result.globalSummary.recommendedPriceUsd && (
                            <button
                                type="button"
                                onClick={() =>
                                    onCreateListingWithRecommendation({
                                        cropType: result.cropName,
                                        pricePerUnit: result.globalSummary.recommendedPriceUsd || undefined,
                                        title: `${result.cropName} — Wholesale Lot`
                                    })
                                }
                                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                            >
                                <PlusCircle className="w-4 h-4" />
                                <span>
                                    {isKa
                                        ? `განცხადების შექმნა რეკომენდებული ფასით ($${result.globalSummary.recommendedPriceUsd.toFixed(2)}/კგ)`
                                        : `Create Listing at Recommended Price ($${result.globalSummary.recommendedPriceUsd.toFixed(2)}/kg)`}
                                </span>
                            </button>
                        )}

                        {/* Verified Global & Regional Sources */}
                        <div className="space-y-2">
                            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                                {isKa ? 'ვებ-წყაროები და ბაზრის პორტალები' : 'Web Market Sources & Price Monitors'}
                            </h4>
                            {result.globalSummary.sources.map((src, idx) => (
                                <div key={`${src.source}-${idx}`} className="bg-white border border-slate-200 rounded-xl p-3 flex items-start justify-between gap-3">
                                    <div className="min-w-0 space-y-0.5">
                                        <span className="text-[10px] font-bold uppercase text-indigo-700">{src.source}</span>
                                        <p className="text-xs font-bold text-slate-900">{src.title}</p>
                                        <p className="text-[11px] text-slate-500">{src.snippet}</p>
                                    </div>
                                    {isSafeHttpUrl(src.url) && (
                                        <a
                                            href={src.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
                                        >
                                            <span>{isKa ? 'ნახვა' : 'Open'}</span>
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default MarketplaceAiPanel;
