# Test and review reports

Results and findings of the test plan (November 2026). Every report states for each test type whether it applies
(Yes / No / Partly), what was done, the evidence (file, test, command, numbers), the result, and what still has to run
on Azure. Numbers measured on a developer laptop are labelled as such: they are early checks for code bottlenecks, not
production capacity. How to run each suite: the [root README](../../README.md#testing).

| Report | Covers |
|---|---|
| [performance/report.md](performance/report.md) | performance, load, stress, scalability and soak tests (50-user load model); harness in `scripts/perf/` |
| [security/report.md](security/report.md) | security testing, automated penetration test, vulnerability assessment, OWASP Top 10, identity |
| [database/report.md](database/report.md) | data integrity, transaction consistency, query performance, backup / restore and disaster-recovery drills |
| [quality/report.md](quality/report.md) | API and contract testing, browser compatibility, accessibility (WCAG 2.1 AA), production readiness |
| [operations/report.md](operations/report.md) | Azure infrastructure review and cost estimate, CI/CD, disaster recovery and backup, monitoring and logging validation |
| [design/](design/) | design reviews: [HLD](design/hld.md), [LLD](design/lld.md), [API](design/api-review.md), [database](design/database-review.md), [authentication](design/auth-review.md), [SCM](design/scm.md), [coding standards](design/coding-standards.md), [governance](design/governance.md), [migration and deployment](design/migration-deployment.md), [risk register](design/risk-register.md) |

The architecture these reports review is described in [docs/architecture/](../architecture/overview.md).
