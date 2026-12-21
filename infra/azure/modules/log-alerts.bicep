// Log search alerts on the Container Apps logs in Log Analytics (D60). The KQL lives in
// infra/azure/monitoring/alerts/*.kql (copy them into Log Analytics to investigate; replace __API__ etc. by the app names).
// The tables appear only after the first log line arrives, so query validation is skipped at deployment.

param location string
param namePrefix string
param tags object = {}
param workspaceId string
param actionGroupId string
param webAppName string
param apiAppName string
param workerAppName string

@description('api 5xx share in percent (health probes excluded) over 15 minutes')
param api5xxPercent int = 5
@description('Minimum api requests in the window before the 5xx share counts')
param api5xxMinRequests int = 20
@description('Probe failures + non-200 /api/ready answers in 15 minutes (a few are normal while a replica drains)')
param readinessFailures int = 5
@description('Failed sign-ins (401 / 423 / 429) + other 429 answers in 15 minutes')
param signInFailures int = 25
@description('Error / fatal log lines of api + worker in 15 minutes')
param appErrors int = 5
@description('Failed SharePoint polls of the worker in 15 minutes (polled every 5 minutes, not retried)')
param sharePointPollFailures int = 1

func fill(query string, web string, api string, worker string) string => replace(replace(replace(query, '__WEB__', web), '__API__', api), '__WORKER__', worker)

var api5xxTemplate = replace(loadTextContent('../monitoring/alerts/api-5xx-rate.kql'), '__PERCENT__', string(api5xxPercent))
var api5xxQuery = replace(api5xxTemplate, '__MIN_REQUESTS__', string(api5xxMinRequests))

var rules = [
  {
    name: '${namePrefix}-api-5xx-rate'
    text: 'More than ${api5xxPercent}% of api requests answered 5xx in 15 minutes (at least ${api5xxMinRequests} requests).'
    sev: 1
    threshold: 0
    query: fill(api5xxQuery, webAppName, apiAppName, workerAppName)
  }
  {
    name: '${namePrefix}-readiness-failures'
    text: 'Probe failures or /api/ready not 200 (database not answering), more than ${readinessFailures} in 15 minutes.'
    sev: 1
    threshold: readinessFailures
    query: fill(loadTextContent('../monitoring/alerts/readiness-failures.kql'), webAppName, apiAppName, workerAppName)
  }
  {
    name: '${namePrefix}-sign-in-failures'
    text: 'Spike of failed sign-ins / 429 answers: more than ${signInFailures} in 15 minutes (password guessing?).'
    sev: 2
    threshold: signInFailures
    query: fill(loadTextContent('../monitoring/alerts/sign-in-failures.kql'), webAppName, apiAppName, workerAppName)
  }
  {
    name: '${namePrefix}-permission-denied'
    text: '"permission denied" / row-level security refusal in the api or worker logs (ADR-0019 grants or RLS context).'
    sev: 1
    threshold: 0
    query: fill(loadTextContent('../monitoring/alerts/permission-denied.kql'), webAppName, apiAppName, workerAppName)
  }
  {
    name: '${namePrefix}-app-errors'
    text: 'More than ${appErrors} error / fatal log lines in the api and worker in 15 minutes.'
    sev: 2
    threshold: appErrors
    query: fill(loadTextContent('../monitoring/alerts/app-errors.kql'), webAppName, apiAppName, workerAppName)
  }
  {
    name: '${namePrefix}-sharepoint-poll-failures'
    text: 'The SharePoint poll failed more than ${sharePointPollFailures} times in 15 minutes: no log is synced (secret expired, permission removed or Microsoft Graph unreachable?).'
    sev: 2
    threshold: sharePointPollFailures
    query: fill(loadTextContent('../monitoring/alerts/sharepoint-poll-failures.kql'), webAppName, apiAppName, workerAppName)
  }
]

resource logAlerts 'Microsoft.Insights/scheduledQueryRules@2023-12-01' = [
  for r in rules: {
    name: r.name
    location: location
    tags: tags
    kind: 'LogAlert'
    properties: {
      displayName: r.name
      description: r.text
      severity: r.sev
      enabled: true
      scopes: [workspaceId]
      evaluationFrequency: 'PT5M'
      windowSize: 'PT15M'
      skipQueryValidation: true
      autoMitigate: true
      criteria: {
        allOf: [
          {
            query: r.query
            timeAggregation: 'Count'
            operator: 'GreaterThan'
            threshold: r.threshold
            failingPeriods: { numberOfEvaluationPeriods: 1, minFailingPeriodsToAlert: 1 }
          }
        ]
      }
      actions: { actionGroups: [actionGroupId] }
    }
  }
]

output ruleNames array = [for r in rules: r.name]
