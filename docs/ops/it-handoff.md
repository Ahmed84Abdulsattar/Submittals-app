# What we will need from IT at deployment

Send this to IT a few weeks before go-live. They choose **Option A (on-premise)** or **Option B (Azure)**.
Everything else (code, build, tests, database migrations) is handled by the project team.

## Option A — On-premise server
| # | Item | Recommended |
|---|---|---|
| 1 | 1 virtual machine | **Ubuntu Server 22.04/24.04 LTS** (Linux strongly preferred), 4 vCPU, 8–16 GB RAM, 100 GB system disk |
| 2 | Storage for drawings/PDFs | 200–500 GB data disk (grows with uploads), included in backups |
| 3 | Software | Docker Engine + Docker Compose plugin (or permission for us to install them) |
| 4 | Database | Either let us run PostgreSQL 16 in a container on the VM, **or** provide a PostgreSQL 16 database + user |
| 5 | Access for the team | SSH (or VPN + SSH) with a user in the `docker` group; a folder to upload release bundles |
| 6 | Internal web address | DNS name, e.g. `submittals.company.local` / `submittals.company.ae` |
| 7 | HTTPS | Company SSL certificate for that name (or allow Let's Encrypt if public) |
| 8 | Ports | 443 open from the company network (and VPN if needed for site staff) |
| 9 | Backups | Nightly VM/disk backup + we add a nightly `pg_dump` to the data disk; 30-day retention |
| 10 | SharePoint sync | See "Needed in both options" below, plus **outbound HTTPS (443) from the server to `graph.microsoft.com` and `login.microsoftonline.com`** |

## Option B — Azure (chosen for production, D58 / ADR-0018)
The team creates everything below with the Bicep templates in `infra/azure/` once it has access (item 1).
| # | Item | Recommended |
|---|---|---|
| 1 | Resource group + **Contributor** for the project team, resource providers registered (`Microsoft.App`, `Microsoft.OperationalInsights`, `Microsoft.DBforPostgreSQL`, `Microsoft.Storage`, `Microsoft.Network`, `Microsoft.ManagedIdentity`, `Microsoft.Insights` for monitoring) | UAE North region |
| 2 | Permission to create one user-assigned managed identity with a **federated credential for GitHub Actions** (no secret), Contributor on that resource group | used by the approved "Deploy to Azure" workflow |
| 3 | Azure Container Apps environment in a VNet (created by the template) | zone redundant; 3 apps: web (public HTTPS), api (internal only), worker; 1 migration job |
| 4 | Azure Database for PostgreSQL – Flexible Server (created by the template) | v16, Burstable B2s, private access only, point-in-time restore 30 days, **geo-redundant backup** to the paired region UAE Central (D64), no HA standby |
| 5 | Storage account, private Blob container `submittals` (created by the template) | Standard **GZRS** (zones of UAE North + copy in UAE Central, D64), soft delete 30 days, versioning (previous versions kept 30 days), reachable only from the app network — attachments, project photos, uploaded Excel files. Optional: Microsoft Defender for Storage malware scanning on upload (billed per GB; needs Security Admin once) |
| 6 | Container images | pulled from the company's private **GitHub Container Registry** (no Azure Container Registry needed) |
| 7 | Key Vault | **optional**; secrets are Container Apps secrets by default. If IT wants Key Vault: an RBAC-mode vault in the resource group + Owner / User Access Administrator for one role assignment |
| 8 | Custom domain | Any name IT chooses: a subdomain (e.g. `submittals.innovogroup.com`: one CNAME + one TXT record) or a root domain (one A record + one TXT record); the team sends the values. The certificate is a free Azure managed certificate, renewed automatically |
| 9 | SharePoint sync | See "Needed in both options" below |
| 10 | Monitoring (created by the template) | Log Analytics workspace, Azure Monitor alert rules and an action group that **e-mails the alerts to the owner admin** (Azure sends them; the app sends no e-mail, D62), an operations workbook. More recipients (e.g. an IT mailbox) go into the template parameter `monitoring.alertEmails` (changes made by hand in the portal are overwritten on the next run) |
| 11 | Disaster recovery region (D64) | **Access to UAE Central** for the subscription (an access-restricted Azure region: IT requests it from Microsoft once). Only used for a geo-restore if UAE North is down for a long time; nothing runs there normally |

## Needed in both options — SharePoint sync of the submittal logs (ADR-0008)
The app reads the unified Shop Drawing, Material and As Built logs from SharePoint (read only, never writes back).

- **Entra ID app registration for the Submittals app with Microsoft Graph Sites.Selected (read) on the submittal logs
  SharePoint site; send tenant ID, client ID and client secret.**
  (Sites.Selected needs admin consent, then a site-level grant of `read` for this app on that one site only.)
- The site URL and the three folder paths (Shop Drawings folder, Materials folder, As Built folder).
- Until this arrives, development and demos use the developer's own login (`SHAREPOINT_AUTH=delegated`); production uses
  `SHAREPOINT_AUTH=app` with the values above. Manual upload of the Excel files keeps working without any of this.

## What we hand over to IT
- Release bundle / image tags + `docker-compose.prod.yml`, or the Azure templates `infra/azure/` and the deploy workflow
- `.env.example` listing every setting
- Runbook (`docs/ops/runbook.md`): install, upgrade, rollback, backup/restore test, health-check URL (`/api/health`), and the go-live checklist (`docs/ops/go-live-checklist.md`)

## Not needed
- **No Microsoft 365 / Entra ID login (SSO)**: users are local accounts created by the app's admin with their @innovogroup.com e-mail (ADR-0013). The only Entra ID item is the SharePoint read permission above.

_The short version for stakeholders (2-page PDF checklist) was generated on 25 Nov 2026 from this list._
