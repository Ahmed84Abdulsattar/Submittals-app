// Virtual network for private access (ADR-0018): the Container Apps environment and PostgreSQL Flexible Server
// (VNet-integrated, no public endpoint) live in two delegated subnets of one VNet.

@description('Azure region')
param location string

@description('Name prefix of every resource')
param namePrefix string

@description('Address space of the VNet; the two subnets are carved from its first /22')
param addressPrefix string = '10.40.0.0/16'

@description('Subnet of the Container Apps environment (workload profiles: /27 or larger, /23 recommended)')
param appsSubnetPrefix string = '10.40.0.0/23'

@description('Subnet of PostgreSQL Flexible Server (delegated, /28 or larger)')
param postgresSubnetPrefix string = '10.40.2.0/28'

param tags object = {}

resource vnet 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: '${namePrefix}-vnet'
  location: location
  tags: tags
  properties: {
    addressSpace: { addressPrefixes: [addressPrefix] }
    subnets: [
      {
        name: 'apps'
        properties: {
          addressPrefix: appsSubnetPrefix
          delegations: [
            { name: 'container-apps', properties: { serviceName: 'Microsoft.App/environments' } }
          ]
          // Lets the apps reach the storage account over the Azure backbone (used when storage is VNet-restricted).
          serviceEndpoints: [{ service: 'Microsoft.Storage' }]
        }
      }
      {
        name: 'postgres'
        properties: {
          addressPrefix: postgresSubnetPrefix
          delegations: [
            { name: 'postgres-flexible', properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' } }
          ]
        }
      }
    ]
  }
}

output vnetId string = vnet.id
output appsSubnetId string = resourceId('Microsoft.Network/virtualNetworks/subnets', vnet.name, 'apps')
output postgresSubnetId string = resourceId('Microsoft.Network/virtualNetworks/subnets', vnet.name, 'postgres')
