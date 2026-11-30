// Parse a deviation record (plain text from a Jira issue) and check the investigation for the
// elements GMP inspectors look for. Pure functions: no network, no clock unless passed in.

// Regulations (21 CFR, EU GMP) and guidelines (ICH). Paraphrased unless quoted.
export const REFS = {
  RECORD: '21 CFR 211.100(b): any deviation from the written procedures shall be recorded and justified',
  INVESTIGATE:
    '21 CFR 211.192: unexplained discrepancies shall be thoroughly investigated, with a written record of conclusions and follow-up',
  EXTEND:
    '21 CFR 211.192: the investigation shall extend to other batches of the same drug product and other drug products that may have been associated with the failure',
  RCA: 'EU GMP Part I, Chapter 1, 1.4(xiv): an appropriate level of root cause analysis should be applied during the investigation of deviations',
  HUMAN_ERROR:
    'EU GMP Part I, Chapter 1, 1.4(xiv): "Where human error is suspected or identified as the cause, this should be justified having taken care to ensure that process, procedural or system based errors or problems have not been overlooked"',
  CAPA: 'ICH Q10 (guideline), 3.2.2: corrective and preventive action (CAPA) system',
  CAPA_EFFECTIVENESS:
    'EU GMP Part I, Chapter 1, 1.4(xiv): the effectiveness of corrective and preventive actions should be monitored and assessed',
  RISK: 'ICH Q9(R1) (guideline): quality risk management, effort proportionate to risk',
  PRACTICE: 'Good practice; set by your site deviation procedure',
};

const SECTION_ALIASES = [
  ['event', /^(event|description|what happened|deviation description)\b/],
  ['containment', /^(immediate actions?|containment|correction|immediate correction)\b/],
  ['impact', /^(impact( assessment)?|product impact|risk assessment|quality impact)\b/],
  ['scope', /^(affected batches|other batches|batch scope|extent|extension)\b/],
  ['rootCause', /^(root cause( analysis)?|rca|investigation)\b/],
  ['capa', /^(capa|corrective( and preventive)? actions?|preventive actions?)\b/],
  ['disposition', /^(batch disposition|disposition|qa decision)\b/],
];

const FIELD_KEYS = {
  occurred: /^occurred(\s+on)?$/,
  classification: /^(classification|severity|criticality)$/,
  product: /^product$/,
  batch: /^(batch|lot|batch number)$/,
  equipment: /^(equipment|equipment id|instrument)$/,
  area: /^(area|location|room)$/,
};

export const BATCH_ID = /\b[A-Z]{2,5}-?B?\d{3,}(?:-\d{1,3})?\b/g;
// Identifiers that look like batch numbers but are not: SOPs, CAPAs, change controls, Jira keys of this site.
const NOT_BATCH = /^(SOP|CAPA|CC|DEV|WI|QA|QMS|CHG)-?\d/;
const RCA_METHOD = /\b(5[- ]?whys?|five whys?|ishikawa|fishbone|fault[- ]tree|fmea|is\s*\/\s*is not|kepner|8d)\b/i;
const HUMAN_ERROR = /\b(human|operator|analyst|personnel|user|technician) (error|mistake|oversight)\b|\bdid not follow (the )?(sop|procedure)\b|\b(retrain(ed|ing)?|re-train(ed|ing)?) (the )?(operator|analyst|staff)\b/i;
// A system-level factor named alongside human error shows the investigation asked why the error was possible.
const SYSTEM_FACTOR = /\b(procedure|sop|instruction|checklist|training|design|layout|label(l)?ing|interface|workload|staffing|fatigue|ergonomic|alarm|software|system|batch record|form|template|schedule|supervision)\b/i;
const JUSTIFIED_NONE = /\b(no other|none)\b.*\b(because|since|per|confirmed|verified|reviewed|records?|logbook|log|campaign|dedicated|line clearance)\b/i;

export function parseDeviation(text) {
  const fields = {};
  const sections = {};
  let current = null;
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) {
      if (current) sections[current].push('');
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+?)\s*:?$/);
    if (heading) {
      const name = heading[1].toLowerCase();
      const hit = SECTION_ALIASES.find(([, re]) => re.test(name));
      current = hit ? hit[0] : null;
      if (current && !sections[current]) sections[current] = [];
      continue;
    }
    const kv = line.match(/^([A-Za-z][A-Za-z ]{1,24}):\s*(.+)$/);
    if (kv && !current) {
      const key = kv[1].trim().toLowerCase();
      const field = Object.entries(FIELD_KEYS).find(([, re]) => re.test(key));
      if (field) {
        fields[field[0]] = kv[2].trim();
        continue;
      }
    }
    if (current) sections[current].push(line.replace(/^-\s+/, ''));
  }
  const joined = Object.fromEntries(
    Object.entries(sections).map(([k, v]) => [k, v.join('\n').trim()]),
  );
  return { fields, sections: joined };
}

export function parseDate(value) {
  if (!value) return null;
  const m = String(value).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

const words = (s) => (s ? s.split(/\s+/).filter(Boolean).length : 0);
const DAY = 86_400_000;

/**
 * @param {object} input
 * @param {string} input.text plain-text description of the deviation
 * @param {string} [input.created] ISO timestamp the Jira issue was created
 * @param {boolean} [input.resolved] whether the issue is resolved
 * @param {string[]} [input.linkedCapaKeys] keys of linked CAPA issues
 * @param {number} [input.recurrenceCount] similar deviations found in the look-back window
 * @param {number} [input.targetDays] investigation closure target in days (default 30)
 * @param {string} [input.projectKey] Jira project key, so work item keys are not mistaken for batch numbers
 * @param {Date} [input.now]
 */
export function checkInvestigation(input) {
  const {
    text, created, resolved = false, linkedCapaKeys = [], recurrenceCount = 0,
    targetDays = 30, now = new Date(),
  } = input;
  const { fields, sections } = parseDeviation(text);
  const findings = [];
  const add = (id, severity, title, detail, ref) => findings.push({ id, severity, title, detail, ref });

  if (words(sections.event) < 15) {
    add('event', 'major', 'Event not described', 'Describe what happened, where, when and against which procedure (15+ words).', REFS.RECORD);
  }
  const occurred = parseDate(fields.occurred);
  if (!occurred) {
    add('occurred', 'minor', 'Occurrence date missing', 'Add "Occurred: YYYY-MM-DD" so aging and trends use the event date, not the record date.', REFS.RECORD);
  }
  const cls = (fields.classification || '').toLowerCase();
  const classification = ['critical', 'major', 'minor'].find((c) => cls.includes(c)) ?? null;
  if (!classification) {
    add('classification', 'minor', 'Not classified', 'Classify as Critical, Major or Minor so the investigation depth matches the risk.', REFS.RISK);
  }
  if (!sections.containment) {
    add('containment', 'major', 'No immediate action recorded', 'Record the containment or correction taken when the deviation was found.', REFS.PRACTICE);
  }
  if (words(sections.impact) < 10) {
    add('impact', 'major', 'Impact on product quality not assessed', 'State the impact on product quality, patient safety and data integrity, with the reasoning.', REFS.INVESTIGATE);
  }
  const scope = sections.scope ?? '';
  const ownBatch = (fields.batch || '').toUpperCase();
  const scopeBatches = (scope.match(BATCH_ID) ?? [])
    .filter((b) => !NOT_BATCH.test(b) && b !== ownBatch && !(input.projectKey && b.startsWith(`${input.projectKey}-`)));
  if (!scopeBatches.length && !JUSTIFIED_NONE.test(scope)) {
    add('other-batches', 'critical', 'Other batches not evaluated', 'List the other batches or products that may be affected, or state why none are, with the evidence.', REFS.EXTEND);
  }
  const rc = sections.rootCause ?? '';
  if (words(rc) < 8) {
    add('root-cause', 'critical', 'Root cause not established', 'Document the root cause and the evidence for it, or the most probable cause if it cannot be confirmed.', REFS.INVESTIGATE);
  } else {
    if (HUMAN_ERROR.test(rc) && !SYSTEM_FACTOR.test(rc.replace(new RegExp(HUMAN_ERROR.source, 'gi'), ' '))) {
      add('human-error', 'major', '"Human error" given as the root cause', 'Show why the error was possible: procedure, training, design, workload or system. Human error without an underlying cause is challenged in inspections.', REFS.HUMAN_ERROR);
    }
    if (!RCA_METHOD.test(rc)) {
      add('rca-method', 'minor', 'No root cause method named', 'Name the method used (5 Whys, Ishikawa, fault tree, FMEA) so reviewers can follow the logic.', REFS.PRACTICE);
    }
  }
  const hasCapa = Boolean(sections.capa && words(sections.capa) >= 4) || linkedCapaKeys.length > 0;
  if (recurrenceCount >= 2 && !hasCapa) {
    add('capa-recurrence', 'critical', `Recurring deviation without CAPA (${recurrenceCount} similar)`, 'Similar deviations recur: raise a CAPA and check the effectiveness of earlier actions.', REFS.CAPA);
  } else if (!hasCapa && (classification === 'critical' || classification === 'major')) {
    add('capa', 'major', 'No CAPA for a major or critical deviation', 'Link a CAPA, or justify in the CAPA section why none is needed.', REFS.CAPA);
  } else if (recurrenceCount >= 2) {
    add('capa-effectiveness', 'minor', `Recurring deviation (${recurrenceCount} similar)`, 'A CAPA exists, but similar events recur. Review whether earlier CAPAs were effective.', REFS.CAPA_EFFECTIVENESS);
  }
  if (!sections.disposition) {
    add('disposition', resolved ? 'major' : 'minor', 'Batch disposition not recorded', 'Record the QA disposition decision for the affected batch. This app never makes that decision.', REFS.INVESTIGATE);
  }

  const start = occurred ?? (created ? new Date(created) : null);
  let ageDays = null;
  if (start && !Number.isNaN(start.getTime())) {
    ageDays = Math.floor((now.getTime() - start.getTime()) / DAY);
    if (!resolved && ageDays > targetDays) {
      add('overdue', 'major', `Open ${ageDays} days (target ${targetDays})`, 'Escalate or record an approved extension with the reason.', REFS.PRACTICE);
    } else if (!resolved && ageDays > targetDays - 7) {
      add('due-soon', 'minor', `Due in ${targetDays - ageDays} days`, 'Investigation target date is close.', REFS.PRACTICE);
    }
  }

  const penalty = { critical: 25, major: 10, minor: 3 };
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + penalty[f.severity], 0));
  const blocking = findings.filter((f) => f.severity !== 'minor').length;
  return {
    score,
    status: blocking === 0 ? 'Ready for QA review' : `${blocking} gap${blocking === 1 ? '' : 's'} before QA review`,
    classification,
    ageDays,
    fields,
    findings: findings.sort((a, b) => rank(a.severity) - rank(b.severity)),
  };
}

const rank = (s) => ({ critical: 0, major: 1, minor: 2 })[s];
