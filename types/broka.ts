export type UnknownApiRecord = Record<string, unknown>;

export type LoginInput = { phone: string; password: string };
export type TokenEnvelope = { accessToken: string; refreshToken?: string };
export type AdminIdentity = { isAdmin: true; displayName: string; roleLabel: string };

export type ApiResource =
  | "summary" | "users" | "aiSavings" | "ledgerIntegrity" | "auditLogs" | "fraudEvents" | "transactions"
  | "workflowVersions" | "eventMetrics" | "eventCatalog" | "econfirmDiagnostics" | "clientIpDiagnostics" | "health"
  | "opsSnapshot" | "deals" | "listings" | "stores" | "disputes" | "payments" | "financeIntegrity"
  | "serviceHealth" | "zenoActivity" | "userDetail" | "dealDetail"
  | "communications" | "workerDiagnostics" | "communicationDetail" | "communicationRecipients" | "communicationStats"
  | "alerts" | "revenue" | "timeseries" | "productionCosts" | "productionCostSummary" | "productionCostUsage" | "productionCostEntries" | "productionCostAdjustments" | "productionCostPricing" | "listingDetail" | "disputeDetail" | "storeDetail"
  | "intelligencePulse" | "intelligenceInsights" | "intelligenceCategories" | "intelligenceGeography" | "intelligenceFunnel"
  | "intelligenceCohorts" | "intelligenceSellers" | "marketOverview" | "marketRankings" | "marketPerformance" | "marketDemand" | "marketAnomalies" | "marketModels" | "marketListingDetail" | "reports" | "reportPreview" | "reportDetail"
  | "feedback" | "feedbackStats" | "feedbackDetail"
  | "activityLive" | "activityEngagement" | "activityRetention" | "activityUsers" | "activityUserProfile"
  | "userModeration" | "commandCenter"
  | "operations" | "operationsAnomalies" | "reportBuilderCatalog" | "reportBuilderRuns" | "reportBuilderDefinitions" | "reportBuilderRunDetail"
  | "zenoStatus" | "zenoBriefing" | "zenoConversations" | "zenoConversationDetail"
  | "notifications" | "notificationSenders" | "notificationDetail" | "notificationConfig" | "notificationRecipients"
  | "adminAuthStatus" | "adminAuthSessions"
  | "governanceAdministrators" | "governanceRoles" | "governancePermissionsCatalog"
  | "governanceSecuritySettings" | "governanceApprovals"
  | "marketplaceStores" | "marketplaceStoreDetail" | "marketplaceListings" | "marketplaceListingDetail"
  | "marketplaceFeatured" | "marketplaceOrders" | "marketplaceOrderDetail" | "marketplaceRepeatOffenders"
  | "marketplaceInvestigate" | "escrowProviders" | "escrowProviderDetail"
  | "adminGlobalSearch" | "governanceUiPreferences" | "governancePlatformConfig" | "governanceNotificationPrefs"
  | "intelligenceWorkspace" | "intelligenceHistorical" | "integrationHealth" | "operationsJobs"
  | "deliverySummary" | "marketplaceConversations" | "marketplaceConversationThread";

export type StaticAdminResource = Exclude<
  ApiResource,
  "userDetail" | "dealDetail" | "communicationDetail" | "communicationRecipients" | "communicationStats"
  | "listingDetail" | "disputeDetail" | "storeDetail" | "reportDetail" | "feedbackDetail" | "marketListingDetail"
  | "activityUserProfile" | "userModeration" | "reportBuilderRunDetail" | "zenoConversationDetail"
  | "notificationDetail" | "notificationRecipients"
  | "marketplaceStoreDetail" | "marketplaceListingDetail" | "marketplaceOrderDetail" | "escrowProviderDetail"
>;

export type AdminActionName = "flag" | "unflag" | "recompute-trust" | "promote-admin" | "revoke-admin" | "resolve-fraud-event";

export type ApiAvailability = "available" | "not-configured" | "not-documented" | "unauthorized" | "forbidden" | "unavailable";
export type ResourceAvailability = { resource: ApiResource; availability: ApiAvailability; detail: string };
