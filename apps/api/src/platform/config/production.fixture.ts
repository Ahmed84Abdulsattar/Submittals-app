/** A complete, valid production environment for config tests (fake values only). */
export const PRODUCTION: Readonly<Record<string, string>> = {
  NODE_ENV: 'production',
  DATABASE_URL:
    'postgresql://submittals:Xk2p9QvR7tLm4Wz8@pg-submittals.postgres.database.azure.com:5432/submittals?sslmode=require',
  SESSION_SECRET: 'q3Vt8ZkP1mXa7RwL0cYb5NfH2sJd9GuE4oTi6KpB/Ml+Qx',
  ALLOWED_ORIGINS: 'https://submittals.innovogroup.com',
  TRUST_PROXY: '10.40.0.0/23,loopback',
  STORAGE_DRIVER: 'azure-blob',
  AZURE_STORAGE_CONNECTION_STRING:
    'DefaultEndpointsProtocol=https;AccountName=stsubmittals;AccountKey=ZmFrZS1rZXktZm9yLXRlc3RzLW9ubHk=;EndpointSuffix=core.windows.net',
  AZURE_STORAGE_CONTAINER: 'submittals',
};
