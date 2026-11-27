// Log Analytics workspace + Container Apps environment (workload profiles, Consumption), integrated into the VNet so
// the apps reach PostgreSQL over private access. The environment itself is public (internal: false) because the web
// app has external ingress; the api app is internal-only (apps.bicep). Zone redundant (no extra charge; needs the VNet
// subnet, /27 or larger for workload profiles, ours is /23, and a region with zones): only settable at creation.

param location string
param namePrefix string
param tags object = {}

@description('Delegated Container Apps subnet (network module output)')
param appsSubnetId string

@minValue(30)
@maxValue(730)
param logRetentionDays int = 30

@description('Spread replicas over availability zones. Fixed when the environment is created')
param zoneRedundant bool = true

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${namePrefix}-logs'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: logRetentionDays
  }
}

resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${namePrefix}-env'
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
    vnetConfiguration: {
      infrastructureSubnetId: appsSubnetId
      internal: false
    }
    workloadProfiles: [{ name: 'Consumption', workloadProfileType: 'Consumption' }]
    zoneRedundant: zoneRedundant
  }
}

output environmentId string = env.id
output environmentName string = env.name
output defaultDomain string = env.properties.defaultDomain
output staticIp string = env.properties.staticIp
@description('Value of the TXT record asuid.<custom domain> that proves domain ownership')
output customDomainVerificationId string = env.properties.customDomainConfiguration.customDomainVerificationId
output logAnalyticsWorkspaceId string = logs.id
