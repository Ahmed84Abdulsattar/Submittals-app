// The three Container Apps (ADR-0018): web (external HTTPS ingress; its /api/* route handler forwards to the api app
// by name, API_PROXY_TARGET), api (internal ingress only), worker (no ingress, one replica). Each runtime container
// gets its own database login (ADR-0019): api -> innovo_api, worker -> innovo_worker. Jobs: jobs.bicep.
import { appSecret, capacitySettings, identityOf, registriesOf } from 'shared.bicep'

param location string
param namePrefix string
param tags object = {}

param environmentId string
param environmentName string
param defaultDomain string

@description('Image name prefix, e.g. ghcr.io/<org>/innovo-submittals (images <prefix>-api and <prefix>-web)')
param imagePrefix string
param imageTag string

param registryServer string = 'ghcr.io'
@description('Empty = public images, no registry credentials')
param registryUsername string = ''
@secure()
param registryPassword string = ''

@description('Public host name, e.g. submittals.innovogroup.com; empty = only the default *.azurecontainerapps.io name')
param customDomainName string = ''
@description('false on the first run with a custom domain (creates the managed certificate), true afterwards')
param bindCustomDomain bool = false
@description('CIDR ranges allowed to reach the web app; empty = everyone')
param allowedIpRanges array = []

@description('Plain (non-secret) settings of the api and the worker: name -> value; empty values are left out')
param settings object

@description('D68 database pools and load limits of the api and the worker (README "Sizing", connection budget)')
param capacity capacitySettings = {}

@secure()
param apiDatabaseUrl string
@secure()
param workerDatabaseUrl string
@secure()
param sessionSecret string
@secure()
param storageConnectionString string
param storageContainer string
@secure()
param sharepointClientSecret string = ''

@description('https://<vault>.vault.azure.net/ to read the app secrets from Key Vault; empty = Container Apps secrets')
param keyVaultUri string = ''
@description('User-assigned identity with "Key Vault Secrets User" on the vault (Key Vault mode only)')
param identityId string = ''

// D66: at most 50 concurrent users; one replica of each carries that load, the second is headroom (README "Sizing").
@minValue(1)
param apiMaxReplicas int = 2
@minValue(1)
param webMaxReplicas int = 2

var apiName = '${namePrefix}-api'
var webName = '${namePrefix}-web'
var certName = '${namePrefix}-web-cert'
var apiImage = '${imagePrefix}-api:${imageTag}'
var webImage = '${imagePrefix}-web:${imageTag}'
var hasCustomDomain = !empty(customDomainName)

// Browser origins allowed on API writes; required in production (the web proxy does not keep the browser's Host).
var publicOrigins = concat(hasCustomDomain ? ['https://${customDomainName}'] : [], ['https://${webName}.${defaultDomain}'])

var identity = identityOf(identityId)
var registries = registriesOf(registryServer, registryUsername)
var registrySecrets = empty(registryUsername) ? [] : [{ name: 'registry-password', value: registryPassword }]

var commonSecrets = concat(
  registrySecrets,
  [
    appSecret('session-secret', sessionSecret, keyVaultUri, identityId)
    appSecret('storage-connection-string', storageConnectionString, keyVaultUri, identityId)
  ],
  empty(sharepointClientSecret) ? [] : [appSecret('sharepoint-client-secret', sharepointClientSecret, keyVaultUri, identityId)]
)

var settingsEnv = [
  for item in filter(items(settings), entry => string(entry.value) != ''): { name: item.key, value: string(item.value) }
]
var commonEnv = concat(
  settingsEnv,
  [
    { name: 'NODE_ENV', value: 'production' }
    { name: 'PORT', value: '4000' }
    { name: 'ALLOWED_ORIGINS', value: join(publicOrigins, ',') }
    { name: 'SESSION_COOKIE_SECURE', value: 'true' }
    { name: 'API_DOCS_ENABLED', value: 'false' }
    { name: 'SESSION_SECRET', secretRef: 'session-secret' }
    { name: 'STORAGE_DRIVER', value: 'azure-blob' }
    { name: 'AZURE_STORAGE_CONNECTION_STRING', secretRef: 'storage-connection-string' }
    { name: 'AZURE_STORAGE_CONTAINER', value: storageContainer }
  ],
  empty(sharepointClientSecret) ? [] : [{ name: 'SHAREPOINT_CLIENT_SECRET', secretRef: 'sharepoint-client-secret' }]
)

// D68 connection budget (docs/ops/db-roles.sql limits), per process Prisma + pg-boss + 1 pg-boss listener:
// api (20 + 3 + 1) x 2 replicas x 2 during a rollout = 96 <= 120; worker (10 + 8 + 1) x 2 overlapping revisions = 38 <= 40.
var apiCapacityEnv = [
  { name: 'DATABASE_POOL_MAX', value: string(capacity.?api.?poolMax ?? 20) }
  { name: 'DATABASE_POOL_WAIT_MS', value: string(capacity.?api.?poolWaitMs ?? 5000) }
  { name: 'JOBS_POOL_MAX', value: string(capacity.?api.?jobsPoolMax ?? 3) }
  { name: 'PORTFOLIO_MAX_CONCURRENT', value: string(capacity.?api.?portfolioMaxConcurrent ?? 2) }
  { name: 'PORTFOLIO_MAX_QUEUED', value: string(capacity.?api.?portfolioMaxQueued ?? 4) }
  { name: 'PORTFOLIO_QUEUE_WAIT_MS', value: string(capacity.?api.?portfolioQueueWaitMs ?? 5000) }
  { name: 'PORTFOLIO_EXPORT_MAX_CONCURRENT', value: string(capacity.?api.?portfolioExportMaxConcurrent ?? 1) }
]
var workerCapacityEnv = [
  { name: 'DATABASE_POOL_MAX', value: string(capacity.?worker.?poolMax ?? 10) }
  { name: 'JOBS_POOL_MAX', value: string(capacity.?worker.?jobsPoolMax ?? 8) }
]

resource api 'Microsoft.App/containerApps@2024-03-01' = {
  name: apiName
  location: location
  tags: tags
  identity: identity
  properties: {
    environmentId: environmentId
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      // Internal only: reachable inside the environment (the web app) as http://<prefix>-api, never from outside.
      ingress: { external: false, targetPort: 4000, transport: 'http', allowInsecure: true }
      registries: registries
      secrets: concat(commonSecrets, [appSecret('api-database-url', apiDatabaseUrl, keyVaultUri, identityId)])
    }
    template: {
      containers: [
        {
          name: 'api'
          image: apiImage
          args: ['api']
          env: concat(commonEnv, apiCapacityEnv, [{ name: 'DATABASE_URL', secretRef: 'api-database-url' }])
          resources: { cpu: json('1.0'), memory: '2Gi' }
          probes: [
            { type: 'Startup', tcpSocket: { port: 4000 }, initialDelaySeconds: 5, periodSeconds: 5, failureThreshold: 24 }
            // /api/health = liveness (no dependencies); /api/ready = DB, 503 while draining on SIGTERM;
            // a storage that does not answer only shows there as `degraded` (and as an error line).
            { type: 'Liveness', httpGet: { path: '/api/health', port: 4000 }, periodSeconds: 30, failureThreshold: 3 }
            { type: 'Readiness', httpGet: { path: '/api/ready', port: 4000 }, periodSeconds: 10, failureThreshold: 3 }
          ]
        }
      ]
      scale: {
        minReplicas: 1
        maxReplicas: apiMaxReplicas
        rules: [{ name: 'http', http: { metadata: { concurrentRequests: '50' } } }]
      }
    }
  }
}

resource worker 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${namePrefix}-worker'
  location: location
  tags: tags
  identity: identity
  properties: {
    environmentId: environmentId
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      registries: registries
      secrets: concat(commonSecrets, [appSecret('worker-database-url', workerDatabaseUrl, keyVaultUri, identityId)])
    }
    template: {
      containers: [
        {
          name: 'worker'
          image: apiImage
          args: ['worker']
          env: concat(commonEnv, workerCapacityEnv, [{ name: 'DATABASE_URL', secretRef: 'worker-database-url' }])
          resources: { cpu: json('1.0'), memory: '2Gi' }
        }
      ]
      // Always one: it runs the schedules (SharePoint poll, reminders). More workers = raise both numbers (ADR-0014).
      scale: { minReplicas: 1, maxReplicas: 1 }
    }
  }
}

resource web 'Microsoft.App/containerApps@2024-03-01' = {
  name: webName
  location: location
  tags: tags
  properties: {
    environmentId: environmentId
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 3000
        transport: 'auto'
        // HTTP is redirected to HTTPS; TLS 1.2+ is the Container Apps minimum.
        allowInsecure: false
        customDomains: hasCustomDomain
          ? [
              {
                name: customDomainName
                bindingType: bindCustomDomain ? 'SniEnabled' : 'Disabled'
                certificateId: bindCustomDomain
                  ? resourceId('Microsoft.App/managedEnvironments/managedCertificates', environmentName, certName)
                  : null
              }
            ]
          : []
        ipSecurityRestrictions: [
          for (cidr, i) in allowedIpRanges: { name: 'allow-${i}', ipAddressRange: cidr, action: 'Allow' }
        ]
      }
      registries: registries
      secrets: registrySecrets
    }
    template: {
      containers: [
        {
          name: 'web'
          image: webImage
          env: [
            { name: 'API_PROXY_TARGET', value: 'http://${apiName}' }
            { name: 'WEB_ENFORCE_HTTPS', value: 'true' }
          ]
          resources: { cpu: json('0.5'), memory: '1Gi' }
          probes: [
            { type: 'Startup', tcpSocket: { port: 3000 }, initialDelaySeconds: 3, periodSeconds: 5, failureThreshold: 24 }
            { type: 'Liveness', httpGet: { path: '/healthz', port: 3000 }, periodSeconds: 30, failureThreshold: 3 }
            { type: 'Readiness', httpGet: { path: '/healthz', port: 3000 }, periodSeconds: 10, failureThreshold: 3 }
          ]
        }
      ]
      scale: {
        minReplicas: 1
        maxReplicas: webMaxReplicas
        rules: [{ name: 'http', http: { metadata: { concurrentRequests: '100' } } }]
      }
    }
  }
  dependsOn: [api]
}

resource managedEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' existing = {
  name: environmentName
}

// Free managed certificate for the custom domain. Needs the DNS records first (README "Custom domain"): CNAME to the
// web app's default name and TXT asuid.<domain> = customDomainVerificationId.
resource certificate 'Microsoft.App/managedEnvironments/managedCertificates@2024-03-01' = if (hasCustomDomain) {
  parent: managedEnvironment
  name: certName
  location: location
  tags: tags
  properties: { subjectName: customDomainName, domainControlValidation: 'CNAME' }
  dependsOn: [web]
}

output webFqdn string = web.properties.configuration.ingress.fqdn
output apiInternalFqdn string = api.properties.configuration.ingress.fqdn
output apiAppName string = api.name
output webAppName string = web.name
output workerAppName string = worker.name
