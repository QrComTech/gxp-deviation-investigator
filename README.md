# GxP Deviation Investigator

A Forge app for Jira that helps pharmaceutical and life-science QA teams investigate GMP deviations
properly, spot recurring deviations, and close the gaps before QA review. Built by QrComTech for
Codegeist 2026 (Apps for Specialized Industries).

## The problem

Every deviation from a GMP procedure must be recorded, investigated, extended to other batches that may
be affected, and closed with a root cause and a corrective and preventive action (CAPA). Two findings
recur in regulatory inspections: investigations that blame "human error" without asking why, and the
same deviation closed again and again as a one-off. The evidence sits across Jira work items and
Confluence SOPs, so nobody sees the pattern until an inspector does.

## What it does

| Where | What you get |
|---|---|
| Issue panel on a deviation | Completeness score, gaps ordered by severity with the regulation each comes from, similar past deviations with their root causes, related SOPs from Confluence, "post summary as comment" |
| Project page | Deviations by equipment and month, equipment clusters, open investigations from least to most complete, a record template, and one-click fictional sample data |
| Rovo agent "GxP Deviation Investigator" | Ask "Is this investigation ready for QA review?" or "Has this happened before?" in Rovo chat |
| MCP tools (`rovo:mcp`) | The same read-only checks for custom Rovo Studio agents and external MCP clients |

### Checks and where they come from

| Check | Reference |
|---|---|
| Event recorded; occurrence date; immediate action | 21 CFR 211.100(b) |
| Impact on product quality assessed; root cause established; disposition recorded; aging against the closure target | 21 CFR 211.192 |
| Other batches evaluated (or a justified statement that none are affected) | 21 CFR 211.192 |
| Root cause method named; "human error" challenged when no underlying cause is given | EU GMP Part I, Chapter 1, 1.4(xiv) |
| CAPA present for major/critical deviations; recurrence without CAPA flagged as critical | ICH Q10, 3.2.2 |
| Classification present | ICH Q9(R1) |

The checks are deterministic rules, and the recurrence detector is TF-IDF cosine similarity boosted by
shared equipment and product. No data leaves Atlassian, no LLM is called by the app's own code, and every
read runs as the signed-in user, so people only see what Jira and Confluence already let them see. The
app never decides batch disposition, classification or CAPA approval: those stay with QA.

## Screenshots

| Project page: trends | Issue panel | Rovo agent |
|---|---|---|
| ![](docs/screenshots/01-project-page-trends.png) | ![](docs/screenshots/03-issue-panel.png) | ![](docs/screenshots/04-rovo-agent-answer.png) |

## Record convention

Any Jira project works. Label a work item `deviation` and use headed sections in the description:

```
Occurred: 2026-11-21
Classification: Major
Product: QRX-101
Batch: QRX-B2631
Equipment: TAB-02

## Event
## Immediate actions
## Impact assessment
## Affected batches
## Root cause
## CAPA
## Batch disposition
```

Linking a work item whose type or summary starts with "CAPA" also counts as a CAPA.

## Try it

1. Install the app on a Jira site (Confluence is optional, for SOP search).
2. Open any project, go to the **GxP deviations** project page and click **Load sample deviations**. It
   creates eight fictional deviations for the invented product QRX-101, including a tablet press with
   three punch-sticking events.
3. Open the newest TAB-02 deviation and click **GxP investigation check**.
4. In Rovo chat, pick the **GxP Deviation Investigator** agent and ask whether the deviation is ready for
   QA review.

## Develop

```bash
npm install
npm test            # 32 tests: rules, similarity, trends, and the service layer against a fake Jira API
forge lint && forge deploy && forge install
```

Requires Node.js 24.22.1 or later (Forge CLI requirement).

## Layout

| Path | What |
|---|---|
| `src/core/` | Pure logic: ADF conversion, deviation parsing and checks, similarity and trends, sample data |
| `src/atlassian.js` | Jira and Confluence REST calls (as the user), input validation |
| `src/service.js` | Use cases shared by the UI and the Rovo actions |
| `src/index.js` | Resolver and action handlers |
| `src/frontend/index.jsx` | UI Kit issue panel and project page |
| `prompts/agent.md` | Rovo agent instructions |

All sample data is fictional. This app supports, and does not replace, a validated quality system.

[Privacy policy](PRIVACY.md) · [Terms of use](TERMS.md) · Support: contact@qrcomtech.com
