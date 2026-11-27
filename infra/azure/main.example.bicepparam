// Example parameters for infra/azure/main.bicep (ADR-0018). Copy to main.bicepparam and fill in the <...> values.
// This file holds NO secret: every secret is read from an environment variable of the shell that runs
// `az deployment group create` (see infra/azure/README.md, "Deploy the infrastructure"), so it can be kept in git.
using './main.bicep'

param location = 'uaenorth'
param namePrefix = 'submittals'

// Images from the GitHub release pipeline (.github/workflows/release.yml).
param imagePrefix = 'ghcr.io/<org>/innovo-submittals'
param imageTag = 'v1.0.0'
param registryServer = 'ghcr.io'
param registryUsername = '<github-user-of-the-read-packages-token>'
param registryPassword = readEnvironmentVariable('GHCR_READ_TOKEN')

// Web address. Run 1: leave customDomainName empty. Run 2: set it (DNS records in place), bindCustomDomain = false.
// Run 3 onwards: bindCustomDomain = true.
param customDomainName = ''
param bindCustomDomain = false
param allowedIpRanges = []

// PostgreSQL Flexible Server 16, Burstable B2s, 30-day point-in-time restore, geo-redundant backup to UAE Central (D64,
// main.bicep default postgresGeoRedundantBackup = true; fixed when the server is created). Four logins (ADR-0019): the admin (db-roles job only),
// innovo_migrator (migrate job, interactive seed), innovo_api (api), innovo_worker (worker).
param postgresGeoRedundantBackup = true
param postgresAdminLogin = 'innovoadmin'
param postgresAdminPassword = readEnvironmentVariable('POSTGRES_ADMIN_PASSWORD')
param dbMigratorPassword = readEnvironmentVariable('DB_MIGRATOR_PASSWORD')
param dbApiPassword = readEnvironmentVariable('DB_API_PASSWORD')
param dbWorkerPassword = readEnvironmentVariable('DB_WORKER_PASSWORD')
// true until the roles exist (go-live) and after a role password rotation; false otherwise (runbook).
param deployDbRolesJob = true

// Storage: only the Container Apps subnet may reach it; optional Defender malware scanning on upload.
param restrictStorageToVnet = true
// Geo-zone-redundant (D64): three zones of UAE North + an asynchronous copy in UAE Central.
param storageSkuName = 'Standard_GZRS'
param enableMalwareScanning = false

// Application.
param sessionSecret = readEnvironmentVariable('SESSION_SECRET')
param allowedEmailDomain = 'innovogroup.com'
param businessTimeZone = 'Asia/Dubai'
param allowLogEdits = true
// Empty = trust the Container Apps subnet + loopback (real client IP whatever the number of hops; security review I1).
param trustProxy = ''

// SharePoint sync, app mode (ADR-0008). Keep everything empty and false until IT sends the app registration (manual
// upload works meanwhile): the API validates these values even when the sync is off. Then fill in, for example:
//   tenant / client: GUIDs, site: https://<tenant>.sharepoint.com/sites/<site>, folders: paths inside the site's library.
param sharepointEnabled = false
param sharepointTenantId = ''
param sharepointClientId = ''
param sharepointClientSecret = readEnvironmentVariable('SHAREPOINT_CLIENT_SECRET', '')
param sharepointSiteUrl = ''
param sharepointSdFolder = ''
param sharepointMsFolder = ''
param sharepointAbFolder = ''

// Optional: an existing RBAC-mode Key Vault in the same resource group for the app secrets.
param keyVaultName = ''

// Monitoring (docs/ops/monitoring.md): alert rules, action group, diagnostic settings and the "<prefix> operations"
// workbook are on by default. Azure Monitor e-mails the alerts itself; the app sends no e-mail (D62).
// availabilityTest: outside-in check of https://<site>/api/ready from 3 Azure locations (billed per run; only when the
// web app is public, allowedIpRanges empty).
param monitoring = {
  alertEmails: ['<owner-admin>@innovogroup.com']
  diagnostics: true
  availabilityTest: false
}

// Largest accepted request body in MB (API default 50; per-route limits are lower).
param uploadMaxMb = 50
