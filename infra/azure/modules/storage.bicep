// Storage account with one private Blob container `submittals` (STORAGE_DRIVER=azure-blob, ADR-0002 / ADR-0018):
// attachments, project photos and uploaded log files. No anonymous access, TLS 1.2, soft delete for blobs and containers,
// blob versioning; previous versions are deleted after versionRetentionDays (D64).

param location string
param tags object = {}

@description('Globally unique, 3-24 lower-case letters and digits (main.bicep computes it)')
param accountName string

param containerName string = 'submittals'

@minValue(1)
@maxValue(365)
param softDeleteDays int = 30

@minValue(1)
@maxValue(365)
@description('Previous blob versions (overwritten or deleted files) are kept this many days, then removed (D64)')
param versionRetentionDays int = 30

@description('Standard_GZRS (D64: three zones + asynchronous copy in the paired region), Standard_ZRS or Standard_LRS')
param skuName string = 'Standard_GZRS'

@description('Only the Container Apps subnet may reach the account (portal / Storage Explorer access then needs an IP rule)')
param restrictToSubnetId string = ''

resource account 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: accountName
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: skuName }
  properties: {
    accessTier: 'Hot'
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    // The app's azure-blob adapter authenticates with a connection string (account key).
    allowSharedKeyAccess: true
    networkAcls: empty(restrictToSubnetId)
      ? { defaultAction: 'Allow', bypass: 'AzureServices' }
      : {
          defaultAction: 'Deny'
          bypass: 'AzureServices'
          virtualNetworkRules: [{ id: restrictToSubnetId, action: 'Allow' }]
        }
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: account
  name: 'default'
  properties: {
    isVersioningEnabled: true
    deleteRetentionPolicy: { enabled: true, days: softDeleteDays }
    containerDeleteRetentionPolicy: { enabled: true, days: softDeleteDays }
  }
}

// Versioning keeps every previous version; this rule bounds the cost. Base blobs are never touched by the rule.
resource lifecycle 'Microsoft.Storage/storageAccounts/managementPolicies@2023-05-01' = {
  parent: account
  name: 'default'
  properties: {
    policy: {
      rules: [
        {
          name: 'delete-old-versions'
          enabled: true
          type: 'Lifecycle'
          definition: {
            filters: { blobTypes: ['blockBlob'] }
            actions: { version: { delete: { daysAfterCreationGreaterThan: versionRetentionDays } } }
          }
        }
      ]
    }
  }
}

resource container 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: containerName
  properties: { publicAccess: 'None' }
}

output accountName string = account.name
output containerName string = container.name

// The connection string (account key) is built in main.bicep from an `existing` reference and passed only into
// @secure() parameters, so it never appears in deployment outputs or history.

@description('Microsoft Defender for Storage malware scanning on upload (billed per GB scanned; needs Microsoft.Security)')
param enableMalwareScanning bool = false

@description('Upper limit of scanned data per month, in GB (cost cap)')
param malwareScanningCapGBPerMonth int = 100

// Scan results are written as blob index tags and Defender alerts; the app does not read them (README, "Malware scanning").
resource defender 'Microsoft.Security/defenderForStorageSettings@2022-12-01-preview' = if (enableMalwareScanning) {
  name: 'current'
  scope: account
  properties: {
    isEnabled: true
    overrideSubscriptionLevelSettings: true
    malwareScanning: {
      onUpload: { isEnabled: true, capGBPerMonth: malwareScanningCapGBPerMonth }
    }
    sensitiveDataDiscovery: { isEnabled: false }
  }
}
