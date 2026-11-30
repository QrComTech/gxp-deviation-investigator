# Devpost submission: Codegeist 2026

Paste each section into the matching Devpost field.

**Project name:** GxP Deviation Investigator

**Tagline (short):** Inspection-ready GMP deviation investigations in Jira: completeness checks with cited rules, recurrence detection, a Rovo agent and MCP tools.

**Category:** Apps for Specialized Industries

**Bonus prizes to enter:** Best Agents (Rovo/Assignable agents) · Best app with Atlassian MCP

**Built with:** forge, jira, confluence, rovo, rovo-agent, rovo-mcp, ui-kit, javascript, node.js

**Try it out:** installation link (from the Developer Console, Distribution page; saved in the hub at
`work/261130-earn-100-challenge/codegeist-install-link.txt`) · https://github.com/QrComTech/gxp-deviation-investigator

**Video:** YouTube link (upload `video/gxp-deviation-investigator-demo.mp4`, public, 1 min 51 s)

---

## Inspiration
In pharmaceutical manufacturing, every deviation from a written procedure must be recorded, investigated,
extended to other batches that may be affected, and closed with a root cause and a corrective and
preventive action (CAPA). Weak investigations are among the most common findings in FDA drug-GMP
inspections: 21 CFR 211.192 is regularly one of the two most cited sections. Two patterns keep coming
back: root causes that say "human error" without asking why, and the same problem closed again and again
as a one-off. The evidence that would reveal both sits in the records teams already keep, but nobody looks
across them until an inspector does.

## What it does
- **Issue panel on a deviation:** a completeness score and every gap in order of severity, each citing the
  rule behind it (21 CFR 211.100(b) and 211.192, EU GMP Part I Chapter 1 1.4(xiv), ICH Q10 3.2.2,
  ICH Q9(R1)). It finds earlier similar deviations with their root causes, searches Confluence for related
  SOPs, and posts a summary comment only after the user has seen the exact draft.
- **Project page:** deviations by equipment and by month, equipment clusters, and open investigations from
  least to most complete. One click loads fictional sample data (invented product QRX-101) so anyone can
  try it on an empty site.
- **Rovo agent "GxP Deviation Investigator":** "Is this investigation ready for QA review?" The agent calls
  the app's actions, gives a verdict, names earlier deviations and challenges human-error root causes. It
  never decides batch disposition; that stays with QA.
- **MCP tools (`rovo:mcp`):** the five read-only actions are available to custom Rovo Studio agents and to
  external MCP clients.

## How we built it
Forge app, Node 24 runtime. UI Kit for the issue panel and project page; six `action` modules shared by the
`rovo:agent` and the `rovo:mcp` module; Jira and Confluence REST APIs called with `asUser()` so the app only
sees what the signed-in user can. The core is pure JavaScript with no dependencies: a section parser for
deviation records, a rules engine for the checks, and TF-IDF cosine similarity boosted by shared equipment
and product for recurrence. 32 automated tests cover the rules, the similarity, and the service layer
against a fake Jira API (pagination, ADF, error mapping, permission-safe comments).

## Challenges we ran into
- Getting the regulatory citations exactly right: aging targets come from site procedures, not from 21 CFR
  211.192, and ICH Q9/Q10 are guidelines, not regulations, so the app says so.
- A posted comment is visible to everyone who can see the work item, so it names other deviations only by
  key. Jira then shows their details only to people allowed to see them.
- "Human error" detection: the rule looks for a system-level cause (procedure, training, design, workload),
  not just the word "because".

## Accomplishments that we're proud of
The Rovo agent, using only the app's deterministic actions, correctly identified a third recurrence on the
same tablet press and pointed out that both earlier investigations blamed operator error without a cause.

## What we learned
Grounding an agent in small, deterministic, cited actions gives answers a regulated industry can audit.

## What's next
Configurable rule sets per site procedure, CAPA effectiveness tracking across linked work items, Teamwork
Graph signals for owners and teams, and a Marketplace listing.

---
All sample data is fictional. The app supports, and does not replace, a validated quality system.
