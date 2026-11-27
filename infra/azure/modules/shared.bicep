// Helpers shared by apps.bicep, jobs.bicep and main.bicep (compile-time import, ADR-0018).

@export()
@description('A Container Apps secret: the value itself, or (Key Vault mode) a reference to the vault secret of the same name')
func appSecret(name string, value string, keyVaultUri string, identityId string) object =>
  empty(keyVaultUri)
    ? { name: name, value: value }
    : { name: name, keyVaultUrl: '${keyVaultUri}secrets/${name}', identity: identityId }

@export()
@description('Managed identity block: the user-assigned identity in Key Vault mode, none otherwise')
func identityOf(identityId string) object =>
  empty(identityId) ? { type: 'None' } : { type: 'UserAssigned', userAssignedIdentities: { '${identityId}': {} } }

@export()
@description('Registry credentials of every app and job; empty user = public images')
func registriesOf(server string, username string) array =>
  empty(username) ? [] : [{ server: server, username: username, passwordSecretRef: 'registry-password' }]

@export()
@description('Monitoring switches of main.bicep (param monitoring); every field is optional (docs/ops/monitoring.md)')
type monitoringSettings = {
  @description('Action group, alert rules, diagnostic settings and the workbook. Default true')
  enabled: bool?
  @description('Alert e-mail recipients, e.g. the owner admin. Default none: alerts then show in the portal only')
  alertEmails: string[]?
  @description('PostgreSQL logs + metrics and Blob write / delete logs + metrics into Log Analytics. Default true')
  diagnostics: bool?
  @description('Application Insights standard test of https://<site>/api/ready (billed per run; public web only). Default false')
  availabilityTest: bool?
}

@export()
@description('D68 database pools and load limits per container (param capacity of main.bicep); every field optional')
type capacitySettings = {
  @description('api: poolMax (DATABASE_POOL_MAX) 20, poolWaitMs 5000, jobsPoolMax (JOBS_POOL_MAX) 3, portfolioMaxConcurrent 2, portfolioMaxQueued 4, portfolioQueueWaitMs 5000, portfolioExportMaxConcurrent 1')
  api: {
    poolMax: int?
    poolWaitMs: int?
    jobsPoolMax: int?
    portfolioMaxConcurrent: int?
    portfolioMaxQueued: int?
    portfolioQueueWaitMs: int?
    portfolioExportMaxConcurrent: int?
  }?
  @description('worker: poolMax (DATABASE_POOL_MAX) 10, jobsPoolMax (JOBS_POOL_MAX) 8')
  worker: {
    poolMax: int?
    jobsPoolMax: int?
  }?
}
