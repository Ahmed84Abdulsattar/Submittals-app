// Manual Container Apps Jobs from the api image (ADR-0018, ADR-0019):
//   <prefix>-migrate   `submittals migrate` as innovo_migrator: prisma migrate deploy, pg-boss migrate, reference lists.
//                      Run by infra/azure/deploy.sh before every rollout.
//   <prefix>-db-roles  `submittals db-roles` as the server admin: creates / updates the four database roles
//                      (docs/ops/db-roles.sql). Run once at go-live and after a role password rotation; optional
//                      (`deployDbRolesJob`), because it is the only place that holds the admin login.
import { appSecret, identityOf, registriesOf } from 'shared.bicep'

param location string
param namePrefix string
param tags object = {}
param environmentId string
param imagePrefix string
param imageTag string
param registryServer string = 'ghcr.io'
param registryUsername string = ''
@secure()
param registryPassword string = ''

@secure()
param migrationDatabaseUrl string

param deployDbRolesJob bool = true
@secure()
param adminDatabaseUrl string
@secure()
param dbMigratorPassword string
@secure()
param dbApiPassword string
@secure()
param dbWorkerPassword string

param keyVaultUri string = ''
param identityId string = ''

var apiImage = '${imagePrefix}-api:${imageTag}'
var registries = registriesOf(registryServer, registryUsername)
var registrySecrets = empty(registryUsername) ? [] : [{ name: 'registry-password', value: registryPassword }]
var manual = {
  triggerType: 'Manual'
  replicaTimeout: 1800
  replicaRetryLimit: 0
  manualTriggerConfig: { parallelism: 1, replicaCompletionCount: 1 }
  registries: registries
}

resource migrate 'Microsoft.App/jobs@2024-03-01' = {
  name: '${namePrefix}-migrate'
  location: location
  tags: tags
  identity: identityOf(identityId)
  properties: {
    environmentId: environmentId
    workloadProfileName: 'Consumption'
    configuration: union(manual, {
      secrets: concat(registrySecrets, [appSecret('migration-database-url', migrationDatabaseUrl, keyVaultUri, identityId)])
    })
    template: {
      containers: [
        {
          name: 'migrate'
          image: apiImage
          args: ['migrate']
          env: [
            { name: 'NODE_ENV', value: 'production' }
            { name: 'DATABASE_URL', secretRef: 'migration-database-url' }
          ]
          resources: { cpu: json('0.5'), memory: '1Gi' }
        }
      ]
    }
  }
}

resource dbRoles 'Microsoft.App/jobs@2024-03-01' = if (deployDbRolesJob) {
  name: '${namePrefix}-db-roles'
  location: location
  tags: tags
  identity: identityOf(identityId)
  properties: {
    environmentId: environmentId
    workloadProfileName: 'Consumption'
    configuration: union(manual, {
      secrets: concat(registrySecrets, [
        appSecret('admin-database-url', adminDatabaseUrl, keyVaultUri, identityId)
        appSecret('db-migrator-password', dbMigratorPassword, keyVaultUri, identityId)
        appSecret('db-api-password', dbApiPassword, keyVaultUri, identityId)
        appSecret('db-worker-password', dbWorkerPassword, keyVaultUri, identityId)
      ])
    })
    template: {
      containers: [
        {
          name: 'db-roles'
          image: apiImage
          args: ['db-roles']
          env: [
            { name: 'ADMIN_DATABASE_URL', secretRef: 'admin-database-url' }
            { name: 'DB_MIGRATOR_PASSWORD', secretRef: 'db-migrator-password' }
            { name: 'DB_API_PASSWORD', secretRef: 'db-api-password' }
            { name: 'DB_WORKER_PASSWORD', secretRef: 'db-worker-password' }
          ]
          resources: { cpu: json('0.25'), memory: '0.5Gi' }
        }
      ]
    }
  }
}

output migrateJobName string = migrate.name
output dbRolesJobName string = deployDbRolesJob ? '${namePrefix}-db-roles' : ''
