import React, { useId, useState } from 'react';

export const AGRIMAP_LOGO_URL =
    '/assets/aistudio/Gemini_Generated_Image_bf5afb66bb213634_07c4fea2.jpeg';

export const AGRIMAP_APP_ICON_URL =
    '/assets/aistudio/Gemini_Generated_Image_0cdc89915c293dca_3968b414.jpeg';

interface AgriMapBrandImageProps {
    className?: string;
    alt?: string;
}

/**
 * Full AgriMap emblem logo (Tree of Life + Sacred Geometry Pin + AgriMap wordmark).
 * Renders cleanly on light surfaces and framed elegantly on dark surfaces.
 */
export const AgriMapLogo: React.FC<AgriMapBrandImageProps> = ({
    className = 'h-10 w-auto',
    alt = 'AgriMap — Agricultural Mapping & Spatial Geometry'
}) => {
    const [failed, setFailed] = useState(false);

    if (failed) {
        return (
            <span className="inline-flex items-center gap-1.5 font-extrabold tracking-tight text-[#113b22] dark:text-[#e8f4ed]">
                <span>Agri</span>
                <span className="text-[#c58f2b]">Map</span>
            </span>
        );
    }

    return (
        <img
            src={AGRIMAP_LOGO_URL}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className={`object-contain select-none ${className}`}
        />
    );
};

/**
 * Rounded-square AgriMap App Icon (deep botanical forest green + double gold trim).
 * Slight scale crops outer white margin so the icon fills rounded badges edge-to-edge.
 */
export const AgriMapAppIcon: React.FC<{
    sizeClass?: string;
    roundedClass?: string;
    className?: string;
    alt?: string;
}> = ({
    sizeClass = 'w-9 h-9',
    roundedClass = 'rounded-xl',
    className = '',
    alt = 'AgriMap App Icon'
}) => {
    const [failed, setFailed] = useState(false);

    if (failed) {
        return (
            <span
                className={`${sizeClass} ${roundedClass} inline-flex items-center justify-center bg-[#103821] text-[#d9a63c] font-black text-xs border border-[#c58f2b]/70 shrink-0 ${className}`}
            >
                AM
            </span>
        );
    }

    return (
        <span
            className={`${sizeClass} ${roundedClass} relative inline-flex items-center justify-center overflow-hidden shrink-0 bg-[#103821] shadow-xs ring-1 ring-[#c58f2b]/45 ${className}`}
        >
            <img
                src={AGRIMAP_APP_ICON_URL}
                alt={alt}
                referrerPolicy="no-referrer"
                onError={() => setFailed(true)}
                className="w-full h-full object-cover scale-[1.52] select-none"
            />
        </span>
    );
};

// Exact Seed of Life (7 overlapping circles, vertical-top petal orientation matching reference)
const GEO_CX = 100;
const GEO_CY = 100;
const SEED_R = 42;
const VERTICAL_HEX_ANGLES_DEG = [-90, -30, 30, 90, 150, 210];

const SEED_PETAL_CENTERS = VERTICAL_HEX_ANGLES_DEG.map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return {
        deg,
        cx: +(GEO_CX + SEED_R * Math.cos(rad)).toFixed(3),
        cy: +(GEO_CY + SEED_R * Math.sin(rad)).toFixed(3)
    };
});

// Exact Germ of Life (outer circle R = 84 + 6 internal arcs of radius R passing through center)
const GERM_R = 84;
const GERM_VERTICES = VERTICAL_HEX_ANGLES_DEG.map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return {
        x: +(GEO_CX + GERM_R * Math.cos(rad)).toFixed(3),
        y: +(GEO_CY + GERM_R * Math.sin(rad)).toFixed(3)
    };
});

// Each of the 6 arcs connects vertex (k-1) through the center (100,100) to vertex (k+1) with radius GERM_R
const GERM_ARC_PATHS = GERM_VERTICES.map((_, k) => {
    const prev = GERM_VERTICES[(k + 5) % 6];
    const next = GERM_VERTICES[(k + 1) % 6];
    return `M ${prev.x} ${prev.y} A ${GERM_R} ${GERM_R} 0 0 0 ${next.x} ${next.y}`;
});

export type SacredGeometryKind = 'seed' | 'germ';

interface SacredGeometryCardOverlayProps {
    /**
     * 'seed' = pure Seed of Life (7 overlapping circles — Dashboard & main widgets)
     * 'germ' = pure Germ of Life (outer circle + 6-petal rosette — inner module widgets)
     */
    geometry?: SacredGeometryKind;
    /**
     * When true (e.g. Harvest & Weigh Station), elevates the golden warmth subtly at rest
     * and glows brightly on hover.
     */
    accentGolden?: boolean;
    /**
     * 'card' for widget cards (right half 50%), 'panel' for larger container panels.
     */
    variant?: 'card' | 'panel';
}

/**
 * Clean Sacred Geometry inner widget backdrop:
 * - Left side: Concentric semicircles radiating from the left edge.
 * - Right half (~50% of card width): Pure Seed of Life (7 circles) OR Germ of Life (circle + 6 petals).
 * - Hover effect: The exact geometry illuminates cleanly into bright, luminous gold without any extra lines.
 */
export const SacredGeometryCardOverlay: React.FC<SacredGeometryCardOverlayProps> = ({
    geometry = 'seed',
    accentGolden = false,
    variant = 'card'
}) => {
    const uid = useId().replace(/:/g, '');
    const goldGradId = `sg-gold-${uid}`;
    const glowFilterId = `sg-glow-${uid}`;
    const rightHaloId = `sg-halo-${uid}`;

    const isPanel = variant === 'panel';

    const renderGeometryShapes = (stroke: string, strokeWidth: number) => {
        if (geometry === 'germ') {
            return (
                <>
                    <circle cx={GEO_CX} cy={GEO_CY} r={GERM_R} stroke={stroke} strokeWidth={strokeWidth} />
                    {GERM_ARC_PATHS.map((d, idx) => (
                        <path key={`germ-arc-${idx}`} d={d} stroke={stroke} strokeWidth={strokeWidth} />
                    ))}
                </>
            );
        }

        // Pure Seed of Life: 1 center circle + 6 surrounding circles (exact 7-circle composition)
        return (
            <>
                <circle cx={GEO_CX} cy={GEO_CY} r={SEED_R} stroke={stroke} strokeWidth={strokeWidth} />
                {SEED_PETAL_CENTERS.map((petal) => (
                    <circle
                        key={`seed-c-${petal.deg}`}
                        cx={petal.cx}
                        cy={petal.cy}
                        r={SEED_R}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                    />
                ))}
            </>
        );
    };

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] select-none"
        >
            {/* Warm Golden Radiant Wash across the card on hover */}
            <div
                className={`absolute inset-0 transition-opacity duration-300 ease-out motion-reduce:transition-none ${
                    accentGolden
                        ? 'opacity-30 group-hover:opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                }`}
                style={{
                    background:
                        'radial-gradient(circle at 76% 50%, rgba(234, 179, 8, 0.20) 0%, rgba(212, 160, 58, 0.10) 42%, rgba(212, 160, 58, 0.03) 72%, transparent 100%)'
                }}
            />

            {/* LEFT SIDE: Concentric Sacred Semicircles */}
            <svg
                viewBox="0 0 110 200"
                preserveAspectRatio="xMinYMid slice"
                fill="none"
                className={`absolute left-0 top-0 h-full w-[42%] max-w-[140px] transition-[color,opacity] duration-300 ease-out motion-reduce:transition-none ${
                    isPanel
                        ? 'text-[#1c5636]/[0.11] dark:text-[#6db58e]/[0.12] group-hover:text-[#c9922a]/55 dark:group-hover:text-[#f2c453]/60'
                        : accentGolden
                            ? 'text-[#b98728]/35 dark:text-[#d8a93e]/35 group-hover:text-[#d49a24]/85 dark:group-hover:text-[#fbcf56]/85'
                            : 'text-[#1b5435]/[0.16] dark:text-[#7bc49d]/[0.16] group-hover:text-[#c99124]/75 dark:group-hover:text-[#f5c851]/80'
                }`}
            >
                <circle cx="0" cy="100" r="24" stroke="currentColor" strokeWidth="1.05" />
                <circle cx="0" cy="100" r="44" stroke="currentColor" strokeWidth="1.05" />
                <circle cx="0" cy="100" r="64" stroke="currentColor" strokeWidth="1.0" />
                <circle cx="0" cy="100" r="84" stroke="currentColor" strokeWidth="0.95" />
                <circle cx="0" cy="100" r="104" stroke="currentColor" strokeWidth="0.85" />
            </svg>

            {/* RIGHT HALF (occupies 50% of the entire widget card): Pure Seed of Life OR Germ of Life */}
            <div className="absolute right-0 top-0 bottom-0 w-1/2 flex items-center justify-end overflow-hidden">
                <svg
                    viewBox="0 0 200 200"
                    preserveAspectRatio="xMidYMid meet"
                    fill="none"
                    className="h-[112%] w-full max-w-none translate-x-[5%] transition-transform duration-300 ease-out group-hover:scale-[1.035] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                >
                    <defs>
                        <linearGradient id={goldGradId} x1="15%" y1="10%" x2="85%" y2="90%">
                            <stop offset="0%" stopColor="#fef08a" />
                            <stop offset="48%" stopColor="#eab308" />
                            <stop offset="100%" stopColor="#b88116" />
                        </linearGradient>
                        <radialGradient id={rightHaloId} cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stopColor="#facc15" stopOpacity="0.32" />
                            <stop offset="55%" stopColor="#d49b27" stopOpacity="0.11" />
                            <stop offset="100%" stopColor="#d49b27" stopOpacity="0" />
                        </radialGradient>
                        <filter id={glowFilterId} x="-25%" y="-25%" width="150%" height="150%">
                            <feGaussianBlur stdDeviation="2.4" result="blur" />
                            <feMerge>
                                <feMergeNode in="blur" />
                                <feMergeNode in="SourceGraphic" />
                            </feMerge>
                        </filter>
                    </defs>

                    {/* Soft Golden Ambient Halo behind the Geometry on Hover */}
                    <circle
                        cx={GEO_CX}
                        cy={GEO_CY}
                        r="94"
                        fill={`url(#${rightHaloId})`}
                        className={`transition-opacity duration-300 ease-out motion-reduce:transition-none ${
                            accentGolden
                                ? 'opacity-40 group-hover:opacity-100'
                                : 'opacity-0 group-hover:opacity-100'
                        }`}
                    />

                    {/* Resting Geometry Layer (subtle botanical green / warm antique gold) */}
                    <g
                        className={`transition-[color,opacity] duration-300 ease-out motion-reduce:transition-none ${
                            isPanel
                                ? 'text-[#1c5636]/[0.14] dark:text-[#7bc49d]/[0.15] group-hover:opacity-0'
                                : accentGolden
                                    ? 'text-[#b98728]/40 dark:text-[#d8a93e]/45 group-hover:opacity-0'
                                    : 'text-[#195133]/[0.19] dark:text-[#82cca4]/[0.21] group-hover:opacity-0'
                        }`}
                    >
                        {renderGeometryShapes('currentColor', 1.25)}
                    </g>

                    {/* Hover Golden Illumination Layer — EXACT same Seed of Life or Germ of Life glowing in rich gold */}
                    <g
                        filter={`url(#${glowFilterId})`}
                        className={`transition-opacity duration-300 ease-out motion-reduce:transition-none ${
                            isPanel
                                ? 'opacity-0 group-hover:opacity-80'
                                : accentGolden
                                    ? 'opacity-30 group-hover:opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                        }`}
                    >
                        {renderGeometryShapes(`url(#${goldGradId})`, 1.55)}
                    </g>
                </svg>
            </div>
        </div>
    );
};

