// Submittals platform on Azure (ADR-0018, ADR-0019): VNet, Log Analytics, Container Apps (web, api, worker, jobs migrate
// and db-roles), PostgreSQL Flexible Server 16 (private access), Blob storage, monitoring; optional Key Vault, malware scan.
//   az deployment group create -g <rg> -f infra/azure/main.bicep -p infra/azure/main.bicepparam
// Settings map: infra/azure/README.md. Secrets arrive as @secure() parameters (environment variables of the shell).
targetScope = 'resourceGroup'
import { capacitySettings, monitoringSettings } from 'modules/shared.bicep'

// ----- General ---------------------------------------------------------------------------------------------------------
param location string = resourceGroup().location
@description('Prefix of every resource name. The web app forwards /api to http://<prefix>-api.')
@minLength(3)
@maxLength(20)
param namePrefix string = 'submittals'
param tags object = { app: 'innovo-submittals' }

// ----- Images ----------------------------------------------------------------------------------------------------------
@description('e.g. ghcr.io/<org>/innovo-submittals (images <prefix>-api and <prefix>-web)')
param imagePrefix string
@description('Release tag to run, e.g. v1.0.0. Pass the CURRENTLY deployed tag when re-running this template.')
param imageTag string
param registryServer string = 'ghcr.io'
@description('GitHub user of the read:packages token; empty for public images')
param registryUsername string = ''
@secure()
param registryPassword string = ''

// ----- Web address -----------------------------------------------------------------------------------------------------
param customDomainName string = ''
param bindCustomDomain bool = false
param allowedIpRanges array = []

// ----- PostgreSQL (logins: ADR-0019) -----------------------------------------------------------------------------------
@description('Empty = <prefix>-pg-<unique>. Set to the restored server name after a point-in-time restore (runbook).')
param postgresServerName string = ''
@description('Server admin: only the db-roles job uses it')
param postgresAdminLogin string = 'innovoadmin'
@secure()
@minLength(16)
param postgresAdminPassword string
@secure()
@minLength(16)
@description('innovo_migrator: migrate job and the interactive seed')
param dbMigratorPassword string
@secure()
@minLength(16)
@description('innovo_api: the api app')
param dbApiPassword string
@secure()
@minLength(16)
@description('innovo_worker: the worker app')
param dbWorkerPassword string
param postgresDatabaseName string = 'innovo_submittals'
param postgresSkuName string = 'Standard_B2s'
param postgresSkuTier string = 'Burstable'
param postgresStorageSizeGB int = 32
param postgresBackupRetentionDays int = 30 // point-in-time restore window (D64)
@description('Geo-redundant backup copy in the paired region (UAE North -> UAE Central), D64. Only at server creation.')
param postgresGeoRedundantBackup bool = true
@description('Keep the db-roles job (holds the admin login). Set false after go-live; delete the job (runbook).')
param deployDbRolesJob bool = true

// ----- Storage ---------------------------------------------------------------------------------------------------------
param storageSkuName string = 'Standard_GZRS' // zones of UAE North + copy in UAE Central (D64)
@description('Deny the storage account to everything except the Container Apps subnet (service endpoint)')
param restrictStorageToVnet bool = true
param enableMalwareScanning bool = false
param malwareScanningCapGBPerMonth int = 100
@description('Account key in AZURE_STORAGE_CONNECTION_STRING: 0 = key1, 1 = key2 (rotation, runbook)')
@allowed([0, 1])
param storageKeyIndex int = 0

// ----- Application settings (apps/api/src/platform/config) --------------------------------------------------------------
@secure()
@minLength(48)
param sessionSecret string
param allowedEmailDomain string = 'innovogroup.com'
param businessTimeZone string = 'Asia/Dubai'
param allowLogEdits bool = true
param logLevel string = 'info'
@description('Empty = the Container Apps subnet + loopback: every proxy inside the environment is trusted, so the api sees the real client IP however many hops there are (security review I1)')
param trustProxy string = ''
param sessionIdleMinutes int = 120
param uploadMaxMb int = 50
param capacity capacitySettings = {} // D68 pools + portfolio limits of api / worker (defaults: modules/shared.bicep, README)
param sharepointEnabled bool = false
param sharepointTenantId string = ''
param sharepointClientId string = ''
@secure()
param sharepointClientSecret string = ''
param sharepointSiteUrl string = ''
param sharepointSdFolder string = ''
param sharepointMsFolder string = ''
param sharepointAbFolder string = ''
param sharepointPollMinutes int = 5
@description('Existing RBAC-mode Key Vault in this resource group; empty = secrets stay Container Apps secrets')
param keyVaultName string = ''
param vnetAddressPrefix string = '10.40.0.0/16'
param appsSubnetPrefix string = '10.40.0.0/23'
param postgresSubnetPrefix string = '10.40.2.0/28'
param logRetentionDays int = 30
param monitoring monitoringSettings = {} // alerts, workbook, diagnostics: type in modules/shared.bicep, docs/ops/monitoring.md
var useKeyVault = !empty(keyVaultName)
var storageAccountName = '${take(toLower(replace(namePrefix, '-', '')), 11)}${uniqueString(resourceGroup().id)}'
var identityName = '${namePrefix}-apps-identity'
var identityId = useKeyVault ? resourceId('Microsoft.ManagedIdentity/userAssignedIdentities', identityName) : ''
var keyVaultUri = useKeyVault ? 'https://${keyVaultName}${environment().suffixes.keyvaultDns}/' : ''

module network 'modules/network.bicep' = {
  name: 'network'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    addressPrefix: vnetAddressPrefix
    appsSubnetPrefix: appsSubnetPrefix
    postgresSubnetPrefix: postgresSubnetPrefix
  }
}

module containerEnv 'modules/environment.bicep' = {
  name: 'environment'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    appsSubnetId: network.outputs.appsSubnetId
    logRetentionDays: logRetentionDays
  }
}

module postgres 'modules/postgres.bicep' = {
  name: 'postgres'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    subnetId: network.outputs.postgresSubnetId
    vnetId: network.outputs.vnetId
    serverNameOverride: postgresServerName
    administratorLogin: postgresAdminLogin
    administratorPassword: postgresAdminPassword
    databaseName: postgresDatabaseName
    skuName: postgresSkuName
    skuTier: postgresSkuTier
    storageSizeGB: postgresStorageSizeGB
    backupRetentionDays: postgresBackupRetentionDays
    geoRedundantBackup: postgresGeoRedundantBackup
  }
}

module storage 'modules/storage.bicep' = {
  name: 'storage'
  params: {
    location: location
    tags: tags
    accountName: storageAccountName
    skuName: storageSkuName
    restrictToSubnetId: restrictStorageToVnet ? network.outputs.appsSubnetId : ''
    enableMalwareScanning: enableMalwareScanning
    malwareScanningCapGBPerMonth: malwareScanningCapGBPerMonth
  }
}

resource storageAccount 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageAccountName
}

var storageConnectionString = 'DefaultEndpointsProtocol=https;AccountName=${storageAccountName};AccountKey=${storageAccount.listKeys().keys[storageKeyIndex].value};EndpointSuffix=${environment().suffixes.storage}'
// TLS required; node-postgres treats sslmode=require as verify-full (certificate + host name checked).
var pgHost = '${postgres.outputs.fqdn}:5432/${postgresDatabaseName}?sslmode=require'
var adminDatabaseUrl = 'postgresql://${postgresAdminLogin}:${uriComponent(postgresAdminPassword)}@${pgHost}'
var migrationDatabaseUrl = 'postgresql://innovo_migrator:${uriComponent(dbMigratorPassword)}@${pgHost}'
var apiDatabaseUrl = 'postgresql://innovo_api:${uriComponent(dbApiPassword)}@${pgHost}'
var workerDatabaseUrl = 'postgresql://innovo_worker:${uriComponent(dbWorkerPassword)}@${pgHost}'

// ----- Key Vault mode: secrets into the vault, read by the apps through a user-assigned identity ----------------------
module keyVault 'modules/key-vault.bicep' = if (useKeyVault) {
  name: 'key-vault'
  params: {
    location: location
    tags: tags
    vaultName: useKeyVault ? keyVaultName : 'unused'
    identityName: identityName
    secrets: {
      'session-secret': sessionSecret
      'storage-connection-string': storageConnectionString
      'sharepoint-client-secret': sharepointClientSecret
      'api-database-url': apiDatabaseUrl
      'worker-database-url': workerDatabaseUrl
      'migration-database-url': migrationDatabaseUrl
      'admin-database-url': deployDbRolesJob ? adminDatabaseUrl : ''
      'db-migrator-password': deployDbRolesJob ? dbMigratorPassword : ''
      'db-api-password': deployDbRolesJob ? dbApiPassword : ''
      'db-worker-password': deployDbRolesJob ? dbWorkerPassword : ''
    }
  }
  dependsOn: [storage]
}

// ----- Apps and jobs -----------------------------------------------------------------------------------------------------
module apps 'modules/apps.bicep' = {
  name: 'apps'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    environmentId: containerEnv.outputs.environmentId
    environmentName: containerEnv.outputs.environmentName
    defaultDomain: containerEnv.outputs.defaultDomain
    imagePrefix: imagePrefix
    imageTag: imageTag
    registryServer: registryServer
    registryUsername: registryUsername
    registryPassword: registryPassword
    customDomainName: customDomainName
    bindCustomDomain: bindCustomDomain
    allowedIpRanges: allowedIpRanges
    apiDatabaseUrl: apiDatabaseUrl
    workerDatabaseUrl: workerDatabaseUrl
    sessionSecret: sessionSecret
    storageConnectionString: storageConnectionString
    storageContainer: storage.outputs.containerName
    sharepointClientSecret: sharepointClientSecret
    keyVaultUri: keyVaultUri
    identityId: identityId
    capacity: capacity
    settings: {
      LOG_LEVEL: logLevel
      TRUST_PROXY: empty(trustProxy) ? '${appsSubnetPrefix},loopback' : trustProxy
      BUSINESS_TIME_ZONE: businessTimeZone
      ALLOWED_EMAIL_DOMAIN: allowedEmailDomain
      ALLOW_LOG_EDITS: allowLogEdits
      SESSION_IDLE_MINUTES: sessionIdleMinutes
      UPLOAD_MAX_MB: uploadMaxMb
      SHAREPOINT_ENABLED: sharepointEnabled
      SHAREPOINT_AUTH: 'app'
      SHAREPOINT_TENANT_ID: sharepointTenantId
      SHAREPOINT_CLIENT_ID: sharepointClientId
      SHAREPOINT_SITE_URL: sharepointSiteUrl
      SHAREPOINT_SD_FOLDER: sharepointSdFolder
      SHAREPOINT_MS_FOLDER: sharepointMsFolder
      SHAREPOINT_AB_FOLDER: sharepointAbFolder
      SHAREPOINT_POLL_MINUTES: sharepointPollMinutes
    }
  }
  dependsOn: [storage, keyVault]
}

module jobs 'modules/jobs.bicep' = {
  name: 'jobs'
  params: {
    location: location
    namePrefix: namePrefix
    tags: tags
    environmentId: containerEnv.outputs.environmentId
    imagePrefix: imagePrefix
    imageTag: imageTag
    registryServer: registryServer
    registryUsername: registryUsername
    registryPassword: registryPassword
    migrationDatabaseUrl: migrationDatabaseUrl
    deployDbRolesJob: deployDbRolesJob
    adminDatabaseUrl: adminDatabaseUrl
    dbMigratorPassword: dbMigratorPassword
    dbApiPassword: dbApiPassword
    dbWorkerPassword: dbWorkerPassword
    keyVaultUri: keyVaultUri
    identityId: identityId
  }
  dependsOn: [keyVault]
}

var webUrl = 'https://${empty(customDomainName) ? apps.outputs.webFqdn : customDomainName}'
module monitor 'modules/monitoring.bicep' = if (monitoring.?enabled ?? true) {
  name: 'monitoring'
  params: {
    namePrefix: namePrefix
    tags: tags
    settings: monitoring
    workspaceId: containerEnv.outputs.logAnalyticsWorkspaceId
    appNames: { web: apps.outputs.webAppName, api: apps.outputs.apiAppName, worker: apps.outputs.workerAppName }
    postgresServerName: postgres.outputs.serverName
    postgresBurstable: postgresSkuTier == 'Burstable'
    storageAccountName: storage.outputs.accountName
    publicUrl: webUrl
  }
}
output webUrl string = webUrl
output webDefaultFqdn string = apps.outputs.webFqdn
@description('TXT record asuid.<customDomainName> must have this value (custom domain validation)')
output customDomainVerificationId string = containerEnv.outputs.customDomainVerificationId
output apiInternalFqdn string = apps.outputs.apiInternalFqdn
output webAppName string = apps.outputs.webAppName
output apiAppName string = apps.outputs.apiAppName
output workerAppName string = apps.outputs.workerAppName
output migrateJobName string = jobs.outputs.migrateJobName
output dbRolesJobName string = jobs.outputs.dbRolesJobName
output postgresServerName string = postgres.outputs.serverName
output postgresFqdn string = postgres.outputs.fqdn
output storageAccountName string = storage.outputs.accountName
