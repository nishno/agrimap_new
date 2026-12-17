export type TissueTrendDirection = 'IMPROVING' | 'STABLE' | 'REGRESSING' | 'BASELINE';

export type PhenologySeasonStage =
  | 'auto_detect'
  | 'dormancy_winter'
  | 'bud_break_early_spring'
  | 'flowering_frost_risk'
  | 'fruit_set_summer'
  | 'harvest_maturation'
  | 'post_harvest_autumn';

export type PruningRecommendationType =
  | 'HEAVY_REJUVENATION_CUT'
  | 'HALF_THINNING'
  | 'LIGHT_SANITARY'
  | 'NO_PRUNING_NEEDED';

export type ModuleFreshnessStatus = 'FRESH' | 'AGING' | 'STALE' | 'MISSING';

export type ModuleDigestKey =
  | 'soil'
  | 'nutrition'
  | 'work_pruning'
  | 'weather_frost'
  | 'sensors'
  | 'history';

export interface ModuleDigestRecord {
  moduleKey: ModuleDigestKey;
  labelKa: string;
  labelEn: string;
  lastRecordDate: string | null; // ISO YYYY-MM-DD or null
  daysSinceUpdate: number | null;
  freshness: ModuleFreshnessStatus;
  digestSummary: string;
  recordCount: number;
  sourceType: 'SYSTEM_AUTO' | 'MANUAL_INTAKE' | 'NONE';
  computedAt: string;
}

export interface ManualAgronomyIntake {
  enabled: boolean;
  plantAgeYears?: number | null;
  phenologyStage: PhenologySeasonStage;
  knowsBudCount: boolean;
  prePruningBudsPerPlant?: number | null;
  postPruningBudsPerPlant?: number | null;
  lastPruningDate?: string;
  lastPruningType?: 'none' | 'light' | 'half_thinning' | 'heavy_cut' | 'unknown';
  soilAnalysisDate?: string;
  soilPh?: number | null;
  soilNotes?: string;
  lastNutritionDate?: string;
  nutritionNotes?: string;
  lastTreatmentDate?: string;
  treatmentNotes?: string;
  weatherSummary?: string;
  minFrostTempC?: number | null;
  estimatedFrostLossPct?: number | null;
  manualSensorNotes?: string;
  farmerObservations?: string;
}

export interface TissueMonitoredCamera {
  cameraId: string;
  cameraName: string;
  connectionMode?: 'NVR_CHANNEL' | 'DIRECT_IP';
  nvrId?: string;
  nvrName?: string;
  channel?: number;
  model?: string;
  ipAddress?: string;
  port?: number;
  username?: string;
  password?: string;
  streamUrl?: string;
  snapshotUrl?: string;
  sectorId?: string;
  sectorName: string;
  cropName: string;
  variety?: string;
  areaHa?: number;
  plantAgeYears?: number;
  dailyCaptureEnabled: boolean;
  captureTime: string; // HH:mm e.g., "07:30"
  captureFrequency?: 'daily' | 'every_3_days' | 'weekly';
  macroFocusMode:
    | 'close_up_leaf'
    | 'canopy_cluster'
    | 'fruit_set'
    | 'winter_buds_stems'
    | 'flowering_frost';
  lastCapturedAt?: string | null;
  lastHealthScore?: number | null;
  lastTrend?: TissueTrendDirection;
}

export interface TissueNutrientFinding {
  element: string; // e.g., "N (Nitrogen)", "Fe (Iron)", "Mg (Magnesium)"
  status: 'OPTIMAL' | 'DEFICIENT' | 'EXCESS' | 'MONITOR';
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  visualEvidence: string;
}

export interface PruningDecisionAdvice {
  action: PruningRecommendationType;
  urgency: 'LOW' | 'MEDIUM' | 'HIGH';
  plantAgeContext: string;
  rationale: string;
  targetBudRetentionPct: number;
  shouldEmitNotification: boolean;
  notificationMessage: string;
}

export interface BudFrostYieldFunnel {
  detectedPhenologyStage: Exclude<PhenologySeasonStage, 'auto_detect'>;
  estimatedAutumnBudsPerPlant: number | null;
  postPruningRemainingBudsPerPlant: number | null;
  estimatedSpringFrostLossPct: number;
  survivingProductiveBudsPerPlant: number | null;
  stemAndWoodHealthScore: number; // 0-100 (winter/dormancy critical)
  budDensityAssessment: string;
  frostImpactSummary: string;
}

export interface DiscrepancyAlert {
  id: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  moduleKey: ModuleDigestKey;
  title: string;
  visualEvidence: string;
  systemRecordState: string;
  recommendedUserAction: string;
}

export interface VariantAPureVisionResult {
  visualHealthScore: number; // 0-100 strictly from image(s)
  detectedPhenology: string;
  visualOnlyDiagnosis: string;
  visibleStructuralSigns: string[]; // e.g. fresh pruning cuts, winter buds, frost burn, leaf chlorosis
  visualOnlyYieldRangeKgPerHa: string;
  confidencePct: number;
}

export interface VariantBSystemCorrelatedResult {
  correlatedHealthScore: number; // 0-100
  correlatedDiagnosis: string;
  usedModulesCount: number;
  totalModulesCount: number;
  staleOrMissingModules: string[];
  dataProvenanceLedger: ModuleDigestRecord[];
  discrepancies: DiscrepancyAlert[];
  confidencePct: number;
}

export interface VariantCManualIntakeResult {
  intakeUsed: boolean;
  intakeHealthScore: number; // 0-100
  intakeBasedDiagnosis: string;
  intakeBasedYieldKgPerHa: number;
  intakeBasedTotalTons: number;
  intakeConfidencePct: number;
  keyFactorsFromUserInput: string[];
  recommendedNextLogs: string[];
}

export interface TissueCrossCorrelation {
  soilComparison: string;
  nutritionComparison: string;
  treatmentWorkComparison: string;
  weatherAndFrostComparison: string;
  sensorComparison: string;
  dataPillarsUsed: {
    leafVision: boolean;
    soilAnalysis: boolean;
    nutritionPlans: boolean;
    workAndTreatments: boolean;
    weatherAndFrost: boolean;
    sensors: boolean;
    historicalTrend: boolean;
    manualIntake: boolean;
  };
}

export interface TissueYieldPrediction {
  estimatedYieldKgPerHa: number;
  estimatedTotalOrchardKg: number;
  estimatedTotalTons: number;
  varianceVsBaselinePct: number;
  projectedQualityGrade: string;
  confidencePct: number;
  confidenceExplanation: string;
  harvestWindowEstimate: string;
  keyYieldDrivers: string[];
}

export interface PlantTissueAnalysisReport {
  id: string;
  organizationId: string;
  createdAt: string;
  analysisDate: string; // YYYY-MM-DD
  captureSource: 'INTEGRATED_CAMERA' | 'MANUAL_UPLOAD_GUIDED';
  cameraIds: string[];
  cameraNames: string[];
  sectorId?: string;
  sectorName: string;
  cropName: string;
  areaHa: number;
  plantAgeYears?: number | null;
  healthScore: number; // 0-100
  chlorophyllIndex: number; // 0-100 SPAD-equivalent estimate (or wood/bud vitality in winter)
  trendDirection: TissueTrendDirection;
  trendDeltaScore: number;
  progressRegressionSummary: string;
  overallDiagnosis: string;
  detectedDiseasesOrPests: string[];
  abioticStressFactors: string[];
  nutrientFindings: TissueNutrientFinding[];
  // 4-Season Phenology, Buds/Stems, Pruning & Frost Funnel
  budFrostFunnel: BudFrostYieldFunnel;
  pruningAdvice: PruningDecisionAdvice;
  // Separated A / B / C Outputs
  variantA: VariantAPureVisionResult;
  variantB: VariantBSystemCorrelatedResult;
  variantC?: VariantCManualIntakeResult | null;
  manualIntakeSnapshot?: ManualAgronomyIntake | null;
  // Legacy & unified cross-correlation + recommendations
  crossCorrelation: TissueCrossCorrelation;
  nutritionRecommendations: string[];
  treatmentRecommendations: string[];
  yieldPrediction: TissueYieldPrediction;
  // God AI learning attestation
  fedToGodAiTraining: boolean;
  godAiSampleId?: string;
  // Ephemeral image purge attestation (0 bytes stored on disk/cloud)
  imagePurgedAfterAnalysis: true;
  storedImageBytes: 0;
  purgedAt: string;
  createdByUserId?: string;
  createdByName?: string;
}

export interface TissueCorrelationContext {
  organizationId: string;
  soilAnalysisSummary: string;
  hasSoilData: boolean;
  nutritionSummary: string;
  hasNutritionData: boolean;
  treatmentsAndWorkSummary: string;
  hasWorkData: boolean;
  weatherAndFrostSummary: string;
  hasWeatherData: boolean;
  sensorsSummary: string;
  hasSensorData: boolean;
  moduleDigests: ModuleDigestRecord[];
  orchardAreaHa: number;
  cropName: string;
  sectorName: string;
  plantAgeYears?: number | null;
  phenologyStage: PhenologySeasonStage;
  historicalReports: PlantTissueAnalysisReport[];
  manualIntake?: ManualAgronomyIntake | null;
}
