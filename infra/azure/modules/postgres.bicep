// Azure Database for PostgreSQL Flexible Server v16 (ADR-0018): private access only (VNet + private DNS zone),
// TLS required, 30-day automated backups with point-in-time restore, geo-redundant backup copy (D64), no HA standby.

param location string
param namePrefix string
param tags object = {}

@description('Delegated subnet (network module output)')
param subnetId string

@description('VNet to link the private DNS zone to')
param vnetId string

param administratorLogin string

@secure()
param administratorPassword string

param databaseName string = 'innovo_submittals'
param skuName string = 'Standard_B2s'
param skuTier string = 'Burstable'
param storageSizeGB int = 32

@minValue(7)
@maxValue(35)
param backupRetentionDays int = 30

// Fixed at creation: changing it later needs a restore to a new server (runbook). Supported on Burstable (HA is not).
@description('Geo-redundant backup in the paired region (D64: UAE North -> UAE Central)')
param geoRedundantBackup bool = true

@description('Server name; empty = <prefix>-pg-<unique>. After a restore to a new server, set the restored name here.')
param serverNameOverride string = ''

var serverName = empty(serverNameOverride) ? '${namePrefix}-pg-${uniqueString(resourceGroup().id)}' : serverNameOverride

// One zone for the original and any restored server (a restore reuses it), so it is not named after the server.
resource dnsZone 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: '${namePrefix}-pg.private.postgres.database.azure.com'
  location: 'global'
  tags: tags
}

resource dnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
  parent: dnsZone
  name: '${namePrefix}-vnet-link'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: { id: vnetId }
  }
}

resource server 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: serverName
  location: location
  tags: tags
  sku: { name: skuName, tier: skuTier }
  properties: {
    version: '16'
    administratorLogin: administratorLogin
    administratorLoginPassword: administratorPassword
    authConfig: { activeDirectoryAuth: 'Disabled', passwordAuth: 'Enabled' }
    storage: { storageSizeGB: storageSizeGB, autoGrow: 'Enabled' }
    backup: {
      backupRetentionDays: backupRetentionDays
      geoRedundantBackup: geoRedundantBackup ? 'Enabled' : 'Disabled'
    }
    highAvailability: { mode: 'Disabled' }
    network: {
      delegatedSubnetResourceId: subnetId
      privateDnsZoneArmResourceId: dnsZone.id
      publicNetworkAccess: 'Disabled'
    }
  }
  dependsOn: [dnsLink]
}

// Extensions must be allow-listed on Azure before CREATE EXTENSION (the migrations create pg_trgm).
resource extensions 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: server
  name: 'azure.extensions'
  properties: { value: 'PG_TRGM', source: 'user-override' }
}

// TLS is required (Azure default, set explicitly so nobody turns it off by accident). Serialised after the previous
// configuration change: the server accepts one configuration update at a time.
resource secureTransport 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: server
  name: 'require_secure_transport'
  properties: { value: 'ON', source: 'user-override' }
  dependsOn: [extensions]
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: server
  name: databaseName
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
  dependsOn: [secureTransport]
}

output serverName string = server.name
output fqdn string = server.properties.fullyQualifiedDomainName
output databaseName string = database.name
