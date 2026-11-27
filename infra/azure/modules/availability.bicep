// Optional outside-in check (D60): a workspace-based Application Insights resource with one standard availability
// test of https://<site>/api/ready from three Azure test locations, plus an alert when two locations fail. It needs no
// SDK in the app. It only works when the web app is reachable from the internet (allowedIpRanges empty): the test
// locations are not company addresses. Billed per test run (docs/ops/monitoring.md; cost estimate in docs/testing/operations/report.md).

param location string
param namePrefix string
param tags object = {}
param workspaceId string
param actionGroupId string
@description('https://<site>/api/ready')
param url string

@allowed([300, 900])
@description('Seconds between runs per location')
param frequencySeconds int = 900

@description('Azure test locations (West Europe, France Central, Southeast Asia); no test location exists in the UAE')
param testLocations array = ['emea-nl-ams-azr', 'emea-fr-pra-edge', 'apac-sg-sin-azr']

var testName = '${namePrefix}-ready'

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: '${namePrefix}-appi'
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: workspaceId
    IngestionMode: 'LogAnalytics'
  }
}

resource webTest 'Microsoft.Insights/webtests@2022-06-15' = {
  name: testName
  location: location
  // The portal links a test to its Application Insights resource through this tag.
  tags: union(tags, { 'hidden-link:${appInsights.id}': 'Resource' })
  kind: 'standard'
  properties: {
    SyntheticMonitorId: testName
    Name: 'GET /api/ready'
    Description: 'Public address -> web proxy -> api -> PostgreSQL + Blob storage'
    Enabled: true
    Frequency: frequencySeconds
    Timeout: 30
    Kind: 'standard'
    RetryEnabled: true
    Locations: [for id in testLocations: { Id: id }]
    Request: { RequestUrl: url, HttpVerb: 'GET', ParseDependentRequests: false, FollowRedirects: false }
    // Also warns 14 days before the managed certificate would expire (renewal is automatic; this catches a failure).
    ValidationRules: { ExpectedHttpStatusCode: 200, SSLCheck: true, SSLCertRemainingLifetimeCheck: 14 }
  }
}

resource availabilityAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = {
  name: '${namePrefix}-availability'
  location: 'global'
  tags: tags
  properties: {
    description: 'https://<site>/api/ready fails from 2 or more test locations.'
    severity: 0
    enabled: true
    scopes: [webTest.id, appInsights.id]
    evaluationFrequency: 'PT1M'
    windowSize: frequencySeconds == 300 ? 'PT5M' : 'PT15M'
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.WebtestLocationAvailabilityCriteria'
      webTestId: webTest.id
      componentId: appInsights.id
      failedLocationCount: 2
    }
    actions: [{ actionGroupId: actionGroupId }]
  }
}
