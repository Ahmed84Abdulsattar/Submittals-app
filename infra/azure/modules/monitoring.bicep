// Monitoring (D60): action group, metric alerts, log alerts (log-alerts.bicep), diagnostic settings into Log
// Analytics, the operations workbook and an optional outside-in availability test (availability.bicep).
// Azure Monitor sends the alert e-mails itself; the app sends no e-mail (D62). Queries and thresholds:
// docs/ops/monitoring.md. Every threshold is a parameter with a default; main.bicep passes only the switches.

import { monitoringSettings } from 'shared.bicep'

param location string = resourceGroup().location
param namePrefix string
param tags object = {}
@description('Switches from main.bicep: enabled (checked there), alertEmails, diagnostics, availabilityTest')
param settings monitoringSettings = {}

@description('Log Analytics workspace of the Container Apps environment (environment module output)')
param workspaceId string
@description('Container App names: { web: string, api: string, worker: string }')
param appNames object
param postgresServerName string
@description('Burstable tier: also alert on the CPU credit balance')
param postgresBurstable bool = true
param storageAccountName string
@description('https://<site> (custom domain or default name); the availability test checks <publicUrl>/api/ready')
param publicUrl string
@description('Also log Blob reads (every download; more volume)')
param logBlobReads bool = false

// ----- Thresholds --------------------------------------------------------------------------------------------------------
param appCpuPercent int = 80
param appMemoryPercent int = 85
@description('5xx answers of web or api within 5 minutes')
param http5xxPer5Min int = 10
param pgCpuPercent int = 80
param pgStoragePercent int = 85
@description('Well below max_connections (SHOW max_connections; a few hundred on B2s)')
param pgConnections int = 200
param pgFailedConnectionsPer15Min int = 10
param pgCpuCreditsMin int = 30
param storageAvailabilityPercent int = 99

var webAppName = appNames.web
var apiAppName = appNames.api
var workerAppName = appNames.worker
var alertEmails = settings.?alertEmails ?? []
var enableDiagnostics = settings.?diagnostics ?? true
var availabilityTestUrl = (settings.?availabilityTest ?? false) ? '${publicUrl}/api/ready' : ''
var noDims = []

// One metric alert definition. Evaluation frequency follows the window: PT1M for a 5-minute window, PT5M otherwise.
func rule(name string, text string, sev int, scope string, ns string, metric string, agg string, op string, threshold int, window string, dims array) object => {
  name: name
  text: text
  sev: sev
  scope: scope
  ns: ns
  metric: metric
  agg: agg
  op: op
  threshold: threshold
  window: window
  dims: dims
}

var appNs = 'Microsoft.App/containerApps'
var pgNs = 'Microsoft.DBforPostgreSQL/flexibleServers'
var pgId = resourceId(pgNs, postgresServerName)
var storageId = resourceId('Microsoft.Storage/storageAccounts', storageAccountName)
var fiveXx = [{ name: 'statusCodeCategory', operator: 'Include', values: ['5xx'] }]

var appNameList = [webAppName, apiAppName, workerAppName]
var restartsRules = map(appNameList, app => rule('${app}-restarts', '${app}: a replica restarted (crash, failed liveness probe or out of memory). Stays active until the replica is replaced; reason in ContainerAppSystemLogs_CL.', 2, resourceId(appNs, app), appNs, 'RestartCount', 'Maximum', 'GreaterThan', 0, 'PT15M', noDims))
var cpuRules = map(appNameList, app => rule('${app}-cpu', '${app}: average CPU above ${appCpuPercent}% of the allocation for 15 minutes.', 2, resourceId(appNs, app), appNs, 'CpuPercentage', 'Average', 'GreaterThan', appCpuPercent, 'PT15M', noDims))
var memoryRules = map(appNameList, app => rule('${app}-memory', '${app}: average memory above ${appMemoryPercent}% of the allocation for 15 minutes.', 2, resourceId(appNs, app), appNs, 'MemoryPercentage', 'Average', 'GreaterThan', appMemoryPercent, 'PT15M', noDims))
var perApp = concat(restartsRules, cpuRules, memoryRules)

var http = map([webAppName, apiAppName], app => rule('${app}-5xx', '${app}: more than ${http5xxPer5Min} 5xx answers in 5 minutes (api 5xx also count on web, which forwards /api).', 1, resourceId(appNs, app), appNs, 'Requests', 'Total', 'GreaterThan', http5xxPer5Min, 'PT5M', fiveXx))

var platform = [
  rule('${namePrefix}-pg-alive', 'PostgreSQL does not answer (is_db_alive).', 0, pgId, pgNs, 'is_db_alive', 'Minimum', 'LessThan', 1, 'PT5M', noDims)
  rule('${namePrefix}-pg-cpu', 'PostgreSQL CPU above ${pgCpuPercent}% for 15 minutes.', 2, pgId, pgNs, 'cpu_percent', 'Average', 'GreaterThan', pgCpuPercent, 'PT15M', noDims)
  rule('${namePrefix}-pg-storage', 'PostgreSQL storage above ${pgStoragePercent}% (auto-grow is on; check growth and cost).', 2, pgId, pgNs, 'storage_percent', 'Average', 'GreaterThan', pgStoragePercent, 'PT30M', noDims)
  rule('${namePrefix}-pg-connections', 'PostgreSQL active connections above ${pgConnections}.', 2, pgId, pgNs, 'active_connections', 'Maximum', 'GreaterThan', pgConnections, 'PT15M', noDims)
  rule('${namePrefix}-pg-failed-connections', 'More than ${pgFailedConnectionsPer15Min} failed PostgreSQL connections in 15 minutes (wrong password after a rotation, or someone guessing).', 1, pgId, pgNs, 'connections_failed', 'Total', 'GreaterThan', pgFailedConnectionsPer15Min, 'PT15M', noDims)
  rule('${namePrefix}-storage-availability', 'Blob storage availability below ${storageAvailabilityPercent}% (uploads and downloads fail).', 1, storageId, 'Microsoft.Storage/storageAccounts', 'Availability', 'Average', 'LessThan', storageAvailabilityPercent, 'PT15M', noDims)
]

var burstable = postgresBurstable ? [
  rule('${namePrefix}-pg-cpu-credits', 'PostgreSQL (Burstable) CPU credits below ${pgCpuCreditsMin}: the server will be throttled to its base CPU. Consider a larger SKU.', 2, pgId, pgNs, 'cpu_credits_remaining', 'Average', 'LessThan', pgCpuCreditsMin, 'PT30M', noDims)
] : []

var metricRules = concat(perApp, http, platform, burstable)

resource actionGroup 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: '${namePrefix}-alerts'
  location: 'global'
  tags: tags
  properties: {
    groupShortName: take(namePrefix, 12)
    enabled: true
    emailReceivers: [for (email, i) in alertEmails: { name: 'email-${i}', emailAddress: email, useCommonAlertSchema: true }]
  }
}

resource metricAlerts 'Microsoft.Insights/metricAlerts@2018-03-01' = [
  for r in metricRules: {
    name: r.name
    location: 'global'
    tags: tags
    properties: {
      description: r.text
      severity: r.sev
      enabled: true
      scopes: [r.scope]
      evaluationFrequency: r.window == 'PT5M' ? 'PT1M' : 'PT5M'
      windowSize: r.window
      autoMitigate: true
      criteria: {
        'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
        allOf: [
          {
            criterionType: 'StaticThresholdCriterion'
            name: 'condition'
            metricNamespace: r.ns
            metricName: r.metric
            timeAggregation: r.agg
            operator: r.op
            threshold: r.threshold
            dimensions: r.dims
          }
        ]
      }
      actions: [{ actionGroupId: actionGroup.id }]
    }
  }
]

module logAlerts 'log-alerts.bicep' = {
  name: 'log-alerts'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    workspaceId: workspaceId
    actionGroupId: actionGroup.id
    webAppName: webAppName
    apiAppName: apiAppName
    workerAppName: workerAppName
  }
}

// ----- Diagnostic settings: PostgreSQL logs (failed sign-ins of database logins, errors) and Blob write / delete -----
resource pgServer 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' existing = {
  name: postgresServerName
}

resource storageAccount 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageAccountName
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' existing = {
  parent: storageAccount
  name: 'default'
}

resource pgDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = if (enableDiagnostics) {
  name: 'to-log-analytics'
  scope: pgServer
  properties: {
    workspaceId: workspaceId
    logs: [{ category: 'PostgreSQLLogs', enabled: true }]
    metrics: [{ category: 'AllMetrics', enabled: true }]
  }
}

resource blobDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = if (enableDiagnostics) {
  name: 'to-log-analytics'
  scope: blobService
  properties: {
    workspaceId: workspaceId
    logs: [
      { category: 'StorageWrite', enabled: true }
      { category: 'StorageDelete', enabled: true }
      { category: 'StorageRead', enabled: logBlobReads }
    ]
    metrics: [{ category: 'Transaction', enabled: true }]
  }
}

// ----- Workbook "<prefix> operations" (Azure portal -> Monitor -> Workbooks); also importable by hand ---------------
var workbookTokens = [
  { token: '__WORKSPACE_ID__', value: workspaceId }
  { token: '__WEB_ID__', value: resourceId(appNs, webAppName) }
  { token: '__API_ID__', value: resourceId(appNs, apiAppName) }
  { token: '__WORKER_ID__', value: resourceId(appNs, workerAppName) }
  { token: '__WEB__', value: webAppName }
  { token: '__API__', value: apiAppName }
  { token: '__WORKER__', value: workerAppName }
]
var workbookJson = reduce(workbookTokens, loadTextContent('../monitoring/workbook.json'), (text, t) => replace(text, t.token, t.value))

resource workbook 'Microsoft.Insights/workbooks@2023-06-01' = {
  name: guid(resourceGroup().id, namePrefix, 'operations-workbook')
  location: location
  tags: tags
  kind: 'shared'
  properties: {
    displayName: '${namePrefix} operations'
    category: 'workbook'
    sourceId: workspaceId
    serializedData: workbookJson
  }
}

module availability 'availability.bicep' = if (!empty(availabilityTestUrl)) {
  name: 'availability'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    workspaceId: workspaceId
    actionGroupId: actionGroup.id
    url: availabilityTestUrl
  }
}

output actionGroupId string = actionGroup.id
output workbookId string = workbook.id
output alertNames array = concat(map(metricRules, r => r.name), logAlerts.outputs.ruleNames)
