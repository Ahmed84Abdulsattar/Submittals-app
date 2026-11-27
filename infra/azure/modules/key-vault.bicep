// Key Vault mode (optional, ADR-0018): writes the app secrets into an existing RBAC-mode vault and creates the
// user-assigned identity the apps and jobs read them with ("Key Vault Secrets User" on the vault; the deploying
// principal needs Owner or User Access Administrator for that role assignment). Secret names equal the Container Apps
// secret names (shared.bicep appSecret).

param location string
param tags object = {}
param vaultName string
param identityName string

@secure()
@description('Secret name -> value; empty values are skipped')
param secrets object

resource vault 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: vaultName
}

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: identityName
  location: location
  tags: tags
}

resource access 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: vault
  name: guid(vault.id, identity.id, 'kv-secrets-user')
  properties: {
    // Key Vault Secrets User
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource secret 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = [
  for item in filter(items(secrets), entry => !empty(entry.value)): {
    parent: vault
    name: item.key
    properties: { value: item.value }
  }
]

output identityId string = identity.id
