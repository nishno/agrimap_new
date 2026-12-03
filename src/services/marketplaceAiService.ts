import type {
    Listing,
    Bid,
    Review,
    PlantationFeature,
    Crop,
    HarvestEvent,
    Organization
} from '../types';
import {
    detectCropFromQuery,
    CROP_MARKET_BENCHMARKS,
    type CropBenchmarkInfo
} from './smartLocalAiEngine';
import { executeWebSearchGroundedCall } from './geminiService';

export type MarketMatchTier = 'best' | 'strong' | 'normal';

export interface RankedInternalListing {
    listing: Listing;
    price: number;
    score: number;
    tier: MarketMatchTier;
    highestBid: number;
    avgRating: number;
    reviewCount: number;
    reason: string;
}

export interface InternalPlantationCropSummary {
    matchingPlantationsCount: number;
    totalAreaHa: number;
    matchingHarvestEventsCount: number;
    totalLoggedHarvestKg: number;
    sampleNames: string[];
    regions: string[];
}

export interface GlobalMarketSource {
    title: string;
    source: string;
    url: string;
    snippet: string;
    kind: 'grounded' | 'benchmark';
}

export interface MarketplaceAiAnalysisResult {
    query: string;
    cropName: string;
    cropBenchmark: CropBenchmarkInfo | null;
    internalSummary: {
        listingsCount: number;
        salesCount: number;
        wantedCount: number;
        minPrice: number | null;
        avgPrice: number | null;
        maxPrice: number | null;
        totalVolume: number;
        unit: string;
        plantations: InternalPlantationCropSummary;
        recommendation: string;
        rankedListings: RankedInternalListing[];
    };
    globalSummary: {
        mode: 'live_google_search' | 'regional_benchmarks';
        aiSummary: string;
        georgiaWholesaleRange: string;
        georgiaRetailRange: string;
        globalExportRange: string;
        peakSeason: string;
        topRegions: string;
        recommendedPriceUsd: number | null;
        recommendedPriceGel: number | null;
        sources: GlobalMarketSource[];
        upstreamNotice?: any;
    };
}

function estimateAreaHa(feature: PlantationFeature): number {
    const anyF = feature as any;
    if (typeof anyF.areaHectares === 'number' && anyF.areaHectares > 0) return anyF.areaHectares;
    if (typeof anyF.areaHa === 'number' && anyF.areaHa > 0) return anyF.areaHa;
    if (typeof anyF.area === 'number' && anyF.area > 0) {
        // If stored in m2 (> 1000), convert to ha
        return anyF.area > 500 ? anyF.area / 10000 : anyF.area;
    }
    return 0;
}

export async function analyzeMarketplaceWithAi(params: {
    query: string;
    listings: Listing[];
    bids: Bid[];
    reviews: Review[];
    plantationFeatures: PlantationFeature[];
    crops?: Crop[];
    harvestEvents?: HarvestEvent[];
    organizations?: Organization[];
    language: string;
}): Promise<MarketplaceAiAnalysisResult> {
    const isKa = params.language === 'ka';
    const q = params.query.trim();
    const qLower = q.toLowerCase();
    const benchmark = detectCropFromQuery(q);

    const searchTerms = benchmark
        ? benchmark.aliases
        : qLower
            .split(/[\s,.;:!?/()-]+/)
            .filter(w => w.length >= 3 && !['what', 'price', 'cost', 'market', 'find', 'best', 'buy', 'sell', 'how', 'much', 'ფასი', 'რა', 'ღირს', 'ბაზარ'].includes(w));

    const cropLabel = benchmark
        ? (isKa ? benchmark.nameKa : benchmark.nameEn)
        : (searchTerms[0] ? searchTerms[0].charAt(0).toUpperCase() + searchTerms[0].slice(1) : (isKa ? 'ყველა კულტურა' : 'All Crops'));

    // 1. Analyze ALL Internal Plantations & Crops
    const cropIdToName = new Map<string, string>();
    (params.crops || []).forEach(c => {
        cropIdToName.set(c.id, `${c.name || ''} ${(c as any).variety || ''}`.toLowerCase());
    });

    const matchingFeatures = (params.plantationFeatures || []).filter(f => {
        if (searchTerms.length === 0) return f.type === 'area' || f.type === 'sector';
        const anyF = f as any;
        const cropName = anyF.cropId ? (cropIdToName.get(anyF.cropId) || '') : '';
        const hay = `${f.name || ''} ${anyF.crop || ''} ${anyF.cropType || ''} ${anyF.variety || ''} ${cropName} ${anyF.notes || ''}`.toLowerCase();
        return searchTerms.some(t => hay.includes(t));
    });

    const totalAreaHa = Math.round(matchingFeatures.reduce((s, f) => s + estimateAreaHa(f), 0) * 100) / 100;
    const sampleNames = Array.from(new Set(matchingFeatures.map(f => f.name).filter(Boolean))).slice(0, 6);
    const regions = Array.from(
        new Set(
            matchingFeatures
                .map(f => (f as any).region || (f as any).municipality)
                .filter(Boolean)
        )
    ).slice(0, 4);

    const matchingHarvests = (params.harvestEvents || []).filter(ev => {
        if (searchTerms.length === 0) return true;
        const anyEv = ev as any;
        const hay = `${anyEv.name || ''} ${anyEv.crop || ''} ${anyEv.variety || ''}`.toLowerCase();
        return searchTerms.some(t => hay.includes(t));
    });
    const totalLoggedHarvestKg = Math.round(
        matchingHarvests.reduce((s, ev) => s + (Number((ev as any).totalWeightKg || (ev as any).totalHarvestedKg) || 0), 0) * 10
    ) / 10;

    // 2. Analyze ALL Internal Marketplace Listings (Sorted Best -> Normal)
    const matchingListings = (params.listings || []).filter(l => {
        if (searchTerms.length === 0) return true;
        const hay = `${l.title || ''} ${l.description || ''} ${l.cropType || ''} ${l.sellerName || ''}`.toLowerCase();
        return searchTerms.some(t => hay.includes(t));
    });

    const prices = matchingListings
        .map(l => Number(l.pricePerUnit || l.auctionDetails?.currentPrice || 0))
        .filter(p => p > 0);
    const minPrice = prices.length > 0 ? Math.min(...prices) : null;
    const maxPrice = prices.length > 0 ? Math.max(...prices) : null;
    const avgPrice = prices.length > 0
        ? Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100
        : null;

    const totalVolume = Math.round(matchingListings.reduce((s, l) => s + (Number(l.quantity) || 0), 0) * 10) / 10;
    const primaryUnit = matchingListings[0]?.unit || benchmark?.unit || 'kg';
    const salesCount = matchingListings.filter(l => l.type === 'sale').length;
    const wantedCount = matchingListings.filter(l => l.type === 'wanted').length;

    const rankedListings: RankedInternalListing[] = matchingListings.map(l => {
        const price = Number(l.pricePerUnit || l.auctionDetails?.currentPrice || 0);
        const lBids = (params.bids || []).filter(b => b.listingId === l.id);
        const highestBid = lBids.reduce((m, b) => (b.amount > m ? b.amount : m), l.auctionDetails?.currentPrice || 0);
        const lReviews = (params.reviews || []).filter(r => r.listingId === l.id || r.targetId === l.sellerId);
        const avgRating = lReviews.length > 0
            ? Math.round((lReviews.reduce((s, r) => s + r.rating, 0) / lReviews.length) * 10) / 10
            : 4.2;

        let score = 55;
        const reasons: string[] = [];

        if (avgPrice && price > 0) {
            if (price <= avgPrice) {
                score += 18;
                reasons.push(isKa ? 'საშუალოზე კონკურენტული ფასი' : 'Competitive vs internal average');
            } else {
                score += 6;
                reasons.push(isKa ? 'პრემიუმ საფასო სეგმენტი' : 'Premium price tier');
            }
        }
        if (l.availabilityStatus === 'now') {
            score += 12;
            reasons.push(isKa ? 'ხელმისაწვდომია ახლავე' : 'Available immediately');
        }
        if (avgRating >= 4.5) {
            score += 10;
            reasons.push(isKa ? `მაღალი რეიტინგი (${avgRating}★)` : `Top-rated seller (${avgRating}★)`);
        }
        if (l.quantity >= 500) {
            score += 5;
            reasons.push(isKa ? 'საბითუმო მოცულობა' : 'Wholesale volume');
        }

        score = Math.max(25, Math.min(99, score));
        return {
            listing: l,
            price,
            score,
            tier: (score >= 78 ? 'best' : score >= 62 ? 'strong' : 'normal') as MarketMatchTier,
            highestBid,
            avgRating,
            reviewCount: lReviews.length,
            reason: reasons.slice(0, 2).join(' · ') || (isKa ? 'აქტიური შიდა განცხადება' : 'Active internal listing')
        };
    }).sort((a, b) => b.score - a.score);

    const internalRecommendation = matchingListings.length > 0
        ? (isKa
            ? `შიდა სისტემაში ნაპოვნია ${matchingListings.length} განცხადება (${salesCount} გაყიდვა, ${wantedCount} მოთხოვნა) და ${matchingFeatures.length} პლანტაცია (${totalAreaHa} ჰა). საშუალო შიდა ფასია $${avgPrice?.toFixed(2)}/${primaryUnit} (დიაპაზონი: $${minPrice?.toFixed(2)} – $${maxPrice?.toFixed(2)}).`
            : `Found ${matchingListings.length} internal listings (${salesCount} sale, ${wantedCount} wanted) and ${matchingFeatures.length} matching plantations (${totalAreaHa} ha). Internal average price is $${avgPrice?.toFixed(2)}/${primaryUnit} (range: $${minPrice?.toFixed(2)} – $${maxPrice?.toFixed(2)}).`)
        : (isKa
            ? `შიდა მარკეტში „${cropLabel}“-ზე აქტიური განცხადებები ჯერ არ არის (${matchingFeatures.length} პლანტაცია, ${totalAreaHa} ჰა). გამოიყენეთ გლობალური/საქართველოს საბითუმო ფასების ტაბი ოპტიმალური ფასით პირველი განცხადების დასამატებლად.`
            : `No active internal listings for "${cropLabel}" yet (${matchingFeatures.length} matching plantations, ${totalAreaHa} ha tracked). Use the Global / Web benchmark tab to price and publish the first internal listing.`);

    // 3. Global & External Web Market Analysis (Live Google Search Grounding + Regional Benchmarks)
    const activeBench = benchmark || CROP_MARKET_BENCHMARKS[0];
    const encodedCrop = encodeURIComponent(`${cropLabel} price Georgia wholesale export`);
    const benchmarkSources: GlobalMarketSource[] = [
        {
            title: isKa ? `EastFruit Georgia — ${cropLabel} საბითუმო ფასები` : `EastFruit Georgia — ${cropLabel} Wholesale Price Monitor`,
            source: 'east-fruit.com',
            url: `https://www.google.com/search?q=site:east-fruit.com+${encodedCrop}`,
            snippet: isKa ? 'აღმოსავლეთ ევროპის და საქართველოს ყოველკვირეული ხილ-ბოსტნეულის ფასების მონიტორინგი.' : 'Weekly wholesale fruit, berry & citrus price analytics across Georgia and Eastern Europe.',
            kind: 'benchmark'
        },
        {
            title: isKa ? `Tridge Global — ${cropLabel} საერთაშორისო ფასები` : `Tridge Global — ${cropLabel} Export Benchmarks`,
            source: 'tridge.com',
            url: `https://www.google.com/search?q=site:tridge.com+${encodedCrop}`,
            snippet: isKa ? 'გლობალური საექსპორტო ფასები, მიწოდების სეზონები და მყიდველი ქვეყნები.' : 'Global wholesale benchmarks, trade corridors, and seasonal export prices.',
            kind: 'benchmark'
        },
        {
            title: isKa ? `Geostat — საქართველოს აგრო-სტატისტიკა` : `Geostat — Georgia Agricultural Price Statistics`,
            source: 'geostat.ge',
            url: `https://www.google.com/search?q=site:geostat.ge+${encodedCrop}`,
            snippet: isKa ? 'საქართველოს სტატისტიკის ეროვნული სამსახურის ფასების ინდექსი.' : 'National Statistics Office of Georgia official farm-gate and retail price indices.',
            kind: 'benchmark'
        }
    ];

    let globalMode: 'live_google_search' | 'regional_benchmarks' = 'regional_benchmarks';
    let globalAiSummary = benchmark
        ? (isKa
            ? `**${benchmark.nameKa}**: საქართველოს საბითუმო ფასი მერყეობს **${benchmark.georgiaWholesaleGel[0].toFixed(2)}–${benchmark.georgiaWholesaleGel[1].toFixed(2)} ₾/${benchmark.unit}** დიაპაზონში (საცალო: ${benchmark.georgiaRetailGel[0].toFixed(2)}–${benchmark.georgiaRetailGel[1].toFixed(2)} ₾), ხოლო საერთაშორისო/საექსპორტო ბაზარზე — **$${benchmark.globalExportUsd[0].toFixed(2)}–$${benchmark.globalExportUsd[1].toFixed(2)}/${benchmark.unit}**. ${benchmark.peakSeasonKa}.`
            : `**${benchmark.nameEn}**: Georgian wholesale trades around **${benchmark.georgiaWholesaleGel[0].toFixed(2)}–${benchmark.georgiaWholesaleGel[1].toFixed(2)} GEL/${benchmark.unit}** (retail ${benchmark.georgiaRetailGel[0].toFixed(2)}–${benchmark.georgiaRetailGel[1].toFixed(2)} GEL), while international export corridors average **$${benchmark.globalExportUsd[0].toFixed(2)}–$${benchmark.globalExportUsd[1].toFixed(2)}/${benchmark.unit}**. ${benchmark.peakSeasonEn}.`)
        : (isKa
            ? `მოთხოვნა „${q}“: შეადარეთ საქართველოს საბითუმო ბაზრები (თბილისი, ბათუმი, ქუთაისი) და საექსპორტო პორტალები ქვემოთ მოცემული ბმულებით.`
            : `Market analysis for "${q}": compare Georgian wholesale hubs and global export corridors using the market sources below.`);

    let sources: GlobalMarketSource[] = [...benchmarkSources];
    let upstreamNotice: any = undefined;

    try {
        const webRes = await executeWebSearchGroundedCall({
            query: `Current wholesale and export market price in Georgia (GEL and USD per kg) and global market trends for: ${q}. Include seasonal outlook and buyer demand.`,
            scope: 'marketplace',
            region: 'Georgia & Global',
            language: params.language
        });
        if (webRes?.isLive && webRes?.text) {
            globalAiSummary = webRes.text;
            globalMode = 'live_google_search';
            const grounded: GlobalMarketSource[] = (webRes.sources || [])
                .filter((s: any) => typeof s?.uri === 'string' && /^https?:\/\//i.test(s.uri))
                .map((s: any) => ({
                    title: s.title || s.uri,
                    source: (() => {
                        try { return new URL(s.uri).hostname.replace(/^www\./, ''); } catch { return 'web'; }
                    })(),
                    url: s.uri,
                    snippet: isKa ? 'პირდაპირი Google Search Grounding წყარო' : 'Live Google Search Grounding citation',
                    kind: 'grounded' as const
                }));
            if (grounded.length > 0) {
                sources = [...grounded, ...benchmarkSources];
            }
        } else if (webRes?.upstreamNotice) {
            upstreamNotice = webRes.upstreamNotice;
        }
    } catch {
        // Gracefully preserve regional benchmarks offline or on static Firebase Hosting
    }

    const recommendedPriceUsd = benchmark
        ? Math.round(((benchmark.globalExportUsd[0] + benchmark.globalExportUsd[1]) / 2) * 100) / 100
        : avgPrice;
    const recommendedPriceGel = benchmark
        ? Math.round(((benchmark.georgiaWholesaleGel[0] + benchmark.georgiaWholesaleGel[1]) / 2) * 100) / 100
        : (avgPrice ? Math.round(avgPrice * 2.72 * 100) / 100 : null);

    return {
        query: q,
        cropName: cropLabel,
        cropBenchmark: benchmark,
        internalSummary: {
            listingsCount: matchingListings.length,
            salesCount,
            wantedCount,
            minPrice,
            avgPrice,
            maxPrice,
            totalVolume,
            unit: primaryUnit,
            plantations: {
                matchingPlantationsCount: matchingFeatures.length,
                totalAreaHa,
                matchingHarvestEventsCount: matchingHarvests.length,
                totalLoggedHarvestKg,
                sampleNames,
                regions
            },
            recommendation: internalRecommendation,
            rankedListings
        },
        globalSummary: {
            mode: globalMode,
            aiSummary: globalAiSummary,
            georgiaWholesaleRange: benchmark
                ? `${benchmark.georgiaWholesaleGel[0].toFixed(2)} – ${benchmark.georgiaWholesaleGel[1].toFixed(2)} GEL/${benchmark.unit}`
                : (isKa ? 'დააზუსტეთ კულტურა' : 'Specify crop for range'),
            georgiaRetailRange: benchmark
                ? `${benchmark.georgiaRetailGel[0].toFixed(2)} – ${benchmark.georgiaRetailGel[1].toFixed(2)} GEL/${benchmark.unit}`
                : '—',
            globalExportRange: benchmark
                ? `$${benchmark.globalExportUsd[0].toFixed(2)} – $${benchmark.globalExportUsd[1].toFixed(2)}/${benchmark.unit}`
                : (activeBench ? `$${activeBench.globalExportUsd[0].toFixed(2)} – $${activeBench.globalExportUsd[1].toFixed(2)}/${activeBench.unit}` : '—'),
            peakSeason: benchmark ? (isKa ? benchmark.peakSeasonKa : benchmark.peakSeasonEn) : '—',
            topRegions: benchmark ? (isKa ? benchmark.topRegionsKa : benchmark.topRegionsEn) : (isKa ? 'საქართველო' : 'Georgia'),
            recommendedPriceUsd,
            recommendedPriceGel,
            sources,
            upstreamNotice
        }
    };
}
