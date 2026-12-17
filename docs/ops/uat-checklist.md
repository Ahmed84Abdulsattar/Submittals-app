# Go-live user acceptance checklist (Technical Department, D58)

**Instance:** ____________________ (URL) · **Release / image tag:** __________ · **Date:** __________

This runs on **production** before users are invited (there is no staging; see `docs/ops/go-live-checklist.md`). Before
you start: the "Deploy to Azure" run, including its smoke step (`e2e/README.md`, "Production smoke"), passed. Everything
created during UAT (users, imports, corrections, closed months, issues, files) is wiped by section H. Use real
log files saved in their unified templates. Keep the Excel files open next to the app to compare. Tick **Pass** or write
the problem in **Notes** (screenshot + file name). One failed "must" line blocks go-live; the rest can be fixed after.

## A. Accounts and roles (Admin)
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| A1 | Sign in with the first admin account; change the temporary password when asked. | The dashboard opens; the new password works after sign-out / sign-in. | ☐ | |
| A2 | Users → New user: one Technical Manager, one Engineer, one Viewer, named **`uat.` + role** (`uat.tm@`, `uat.engineer@`, `uat.viewer@innovogroup.com`). The clean start (H2) only wipes non-admin accounts that start with `uat.`. Try one outside address too. | A one-time password is shown once for each. The outside address is refused. | ☐ | |
| A3 | Sign in as each new user (private window). | Asked to change the password first. Engineer / Viewer see only their projects; no Users, Projects or Files entries. | ☐ | |
| A4 | Sign in 5 times with a wrong password on a test account, then Users → Reset password. | The account is locked after 5 failures; the reset gives a new one-time password that works. | ☐ | |

## B. Logs per project (Admin) — repeat for every project going live
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| B1 | Import → Upload Excel: the project's **Shop Drawings** log. | Summary names the project from cell C4 (not the file name) and the log; after Import, "Import finished" with added rows and any row warnings. | ☐ | |
| B2 | Same for the **Materials** log and the **As Built** log. | Each one lands on its own log; nothing appears on the other logs. | ☐ | |
| B3 | A new Project Code: give access to the project members on the success card. | Members see the project after sign-in; other non-admins do not. | ☐ | |
| B4 | Projects → project settings: check Rev 0 / resubmission review days (I4 / I5) and the rejection target. | Review days equal the file; target is 10 % unless the project agreed otherwise. | ☐ | |

## C. Figures against the Excel Dashboard sheet (must) — per project and per log
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| C1 | Open the project page, pick the log, compare with the file's Dashboard sheet. | **Total, Approved (A+B), Under review (UR), Revise / Rejected (C+D), Not submitted (NS), Overdue, Late vs plan** equal the Excel counts (latest revisions only). | ☐ | |
| C2 | Approval rate. | Approved ÷ all latest rows including NS and E; same % as Excel (one decimal). | ☐ | |
| C3 | Progress → the 12 months. | Submitted / approved per month equal the Dashboard monthly table (every revision counted); cumulative approval % matches. | ☐ | |
| C4 | Register: search 3 Ref. Nos. that have resubmissions; open a row → Revisions. | Only the latest revision is in the list; every revision is in its history; Overdue Days equals the file, with the file's saved time. | ☐ | |
| C5 | On the project page (or the dashboard with one project chosen), click the Approved figure. | The register opens on that project, filtered to A + B, with the same count. With All projects the figures are not links. | ☐ | |
| C6 | Portfolio dashboard (All projects). | Totals equal the sum of the projects checked in C1. | ☐ | |
| C7 | Register → All projects → Export to Excel; then one project → Export to Excel. | Both files open in Excel; row counts equal the register count; values as in the source logs. | ☐ | |

## D. Technical Manager correction (must)
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| D1 | As TM: open a row → Correct field on an input column (e.g. Date Returned) with a reason (10+ characters). | Saved; the row shows "Corrected in app"; figures use the corrected value; Correction history lists who, when, why. | ☐ | |
| D2 | As Engineer / Viewer: open the same row. | No Correct field action. Submittal Ref. No. / Rev. and calculated columns cannot be corrected by anyone. | ☐ | |
| D3 | Fix the same cell in Excel and re-upload / re-sync. | The correction resolves itself. (If Excel changed it to another value: a conflict for the TM in Correction conflicts.) | ☐ | |

## E. SharePoint sync and in-app notices (the app sends no e-mail, D62)
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| E1 | Import → SharePoint connection. | Sync on, Access "Application (no sign-in)", the three watched folders listed. | ☐ | |
| E2 | Save a small change in one log on SharePoint, then Check now. | Within minutes the file shows "In use" in Recent files and the changed value is in the register. | ☐ | |
| E3 | Save a copy of a log with cell C4 emptied into a watched folder (then delete it); Check now. | The file is refused and the last good data stays live. As admin: Import → Recent files lists it as **Refused** with the reason. | ☐ | |
| E4 | Save a log with most rows deleted (a copy) into its watched folder; Check now. Then refuse it. | Nothing is applied; as admin it waits under Import → **Needs your attention** (Confirm / Refuse); after Refuse the data is unchanged. | ☐ | |
| E5 | Overdue and month-end notices in the app. | Dashboard / project page: the Overdue figure equals C1. Progress: an ended month that is not closed shows the "not been closed yet" notice with Close months (admins). No e-mail is expected. | ☐ | |

## F. Month-end (Admin, must)
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| F1 | Progress → an ended month → Close month. | The month shows "closed, version 1" and is read-only; the current month stays "live". | ☐ | |
| F2 | Re-close the same month (reason required). | Version 2 is added; version 1 is still viewable. Non-admins have no Close button. | ☐ | |

## G. General
| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| G1 | Open the app on a phone (360 px wide) and in Edge / Chrome on a PC. | Every page is readable without sideways scrolling; sign-in works. | ☐ | |
| G2 | Type a wrong address, e.g. `/no-such-page`. | The branded "page not found" page with a link back to the dashboard. | ☐ | |
| G3 | Issues: create an Area of Concern and an Impact Log entry; Lessons learned: as an Engineer add one and submit it, as the admin approve it. | Saved and listed; the lesson is visible to others only after the approval; a Viewer can read but not edit. | ☐ | |

## Sign-off
All "must" sections (C, D, F) pass and no open blocking problem: ☐ **Accepted for go-live** ☐ **Not accepted** (see Notes)

Technical Department: ______________________ Signature: ____________ Date: __________

Project / IT lead: _________________________ Signature: ____________ Date: __________

## H. Clean start (owner / IT, after sign-off, before users are invited)
UAT data must not stay in production. This step is run **by hand** by the owner or IT, never automatically, with the
clean-start script (`scripts/ops/clean-start.sh`; steps in `docs/ops/runbook.md`, "Clean start after UAT"). The script asks
you to **type the site host** to confirm. Nothing can be undone: take the sign-off above first.

| # | Step | Expected result | Pass | Notes |
|---|---|---|---|---|
| H1 | Export anything worth keeping (e.g. lessons learned typed during UAT). After that the database is empty. | Saved outside the app, or nothing to keep. | ☐ | |
| H2 | Stop the worker, then run the clean start inside the api container: Azure `az containerapp exec -g $RG -n submittals-api --command sh`, then `submittals clean-start`; compose `docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm api clean-start`. Give the migrator connection (hidden), check the printed counts, type the site host and the new admin e-mail. Restart the api and the worker afterwards. | The app schema is dropped and migrated again, the blob container is emptied, and the first admin is bootstrapped again with a one-time password printed once. If a non-admin account outside `uat.*` has ever signed in, the script refuses: the data is real, so stop. | ☐ | |
| H3 | Open the URL and sign in as the first admin; change the password. | Dashboard "No data yet"; Users lists only the first admin; Projects, Import → Recent files, Issues, Lessons and Progress are empty, with no closed months. | ☐ | |
| H4 | Real start: create the real users; SharePoint sync (or upload) brings in every project's logs; set review days and targets. | Figures match the Excel Dashboard sheets again (spot check C1 on one project). | ☐ | |
| H5 | After the first real import: create the smoke user, role **Viewer**, member of **one** project only (the smoke project = `SMOKE_PROJECT_CODE`). Update `SMOKE_USER_EMAIL` / `SMOKE_USER_PASSWORD` (environment `production`); re-run the deploy smoke. | Smoke passes (it fails if the smoke user is not a one-project Viewer). Health and ready are green. | ☐ | |

Clean start done by: ______________________ Date / time: __________ Site host typed: ______________
