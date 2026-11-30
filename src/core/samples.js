// Fictional sample deviations for the invented product QRX-101, so judges and new users can try the
// app on an empty site. Every product, batch, equipment ID and SOP number here is made up.

const iso = (now, daysAgo) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10);

const S = [
  {
    key: 'punch-1', daysAgo: 160, done: true,
    summary: 'Tablet press TAB-02: punch sticking during compression of QRX-101',
    head: { Classification: 'Minor', Product: 'QRX-101', Batch: 'QRX-B2601', Equipment: 'TAB-02', Area: 'Compression room 3' },
    event: 'During compression of batch QRX-B2601 on tablet press TAB-02 the operator observed picking and sticking on upper punches at station 7, contrary to SOP-PRD-114 which requires a stop at the first visual defect.',
    containment: 'Press stopped, punches cleaned, 2 kg of tablets compressed since the last good in-process check segregated.',
    impact: 'Segregated tablets rejected. Remaining tablets met weight, hardness and appearance checks, so no impact on product quality is expected.',
    scope: 'No other batches affected because TAB-02 compressed only QRX-B2601 that week, confirmed from the equipment log.',
    rootCause: 'Operator error: punches not polished before the campaign.',
    capa: '',
    disposition: 'QA released the batch after review of in-process results.',
  },
  {
    key: 'punch-2', daysAgo: 75, done: true,
    summary: 'Sticking on upper punches of TAB-02, QRX-101 compression',
    head: { Classification: 'Minor', Product: 'QRX-101', Batch: 'QRX-B2614', Equipment: 'TAB-02', Area: 'Compression room 3' },
    event: 'Sticking and picking of granules on the upper punch faces of tablet press TAB-02 during compression of QRX-B2614. Tablet appearance defects found at the 30 minute in-process check.',
    containment: 'Compression paused, punches cleaned and polished, affected tablets from the last interval removed.',
    impact: 'Appearance defects only, removed by 100% visual inspection of the interval; assay and dissolution unaffected according to the batch release tests.',
    scope: 'No other batches affected since TAB-02 was dedicated to QRX-B2614 during the event, verified in the logbook.',
    rootCause: 'Human error: cleaning step skipped by operator.',
    capa: '',
    disposition: 'QA released the batch.',
  },
  {
    key: 'punch-3', daysAgo: 9, done: false,
    summary: 'TAB-02 punch sticking again on QRX-101 batch QRX-B2631',
    head: { Classification: 'Major', Product: 'QRX-101', Batch: 'QRX-B2631', Equipment: 'TAB-02', Area: 'Compression room 3' },
    event: 'Third occurrence of picking and sticking on upper punches of tablet press TAB-02 during compression of QRX-B2631. Granule moisture was at the upper limit of the specification.',
    containment: 'Press stopped and batch placed on hold.',
    impact: '',
    scope: '',
    rootCause: '',
    capa: '',
    disposition: '',
  },
  {
    key: 'fbd-1', daysAgo: 40, done: true,
    summary: 'Fluid bed dryer FBD-01 inlet air temperature above limit',
    head: { Classification: 'Major', Product: 'QRX-101', Batch: 'QRX-B2620', Equipment: 'FBD-01', Area: 'Granulation suite' },
    event: 'During drying of QRX-B2620 granules in fluid bed dryer FBD-01, inlet air temperature reached 72 C for 11 minutes against a limit of 65 C in the batch record step 6.',
    containment: 'Drying stopped by the operator, granules held under controlled conditions pending QA review.',
    impact: 'Heat exposure may degrade the active ingredient. Assay and related substances were tested on the granules and were within specification, so the quality impact is considered low.',
    scope: 'Batches QRX-B2619 and QRX-B2621 dried on FBD-01 the same week were reviewed: temperature trends within limits.',
    rootCause: '5 Whys: the temperature controller PID settings were changed during maintenance on the previous day because the maintenance work order did not require a post-maintenance verification step.',
    capa: 'CAPA: add post-maintenance verification of controller parameters to the maintenance SOP and retrain maintenance staff. Effectiveness check after 3 months.',
    disposition: 'QA released the batch based on the test results and the investigation.',
  },
  {
    key: 'bal-1', daysAgo: 22, done: false,
    summary: 'Dispensing balance BAL-07 used past calibration due date',
    head: { Classification: 'Major', Product: 'QRX-101', Batch: 'QRX-B2627', Equipment: 'BAL-07', Area: 'Dispensing booth 1' },
    event: 'Balance BAL-07 was used to dispense the active ingredient for batch QRX-B2627 two days after its calibration due date. The calibration label was found expired during QA walk-through.',
    containment: 'Balance tagged out of use, calibration performed: as-found results within tolerance.',
    impact: 'As-found calibration was within tolerance, so the weights recorded for QRX-B2627 are considered accurate. No impact on product quality expected.',
    scope: 'Batches QRX-B2626 and QRX-B2627 used BAL-07 after the due date; both reviewed with the as-found data.',
    rootCause: 'Operator error.',
    capa: '',
    disposition: '',
  },
  {
    key: 'em-1', daysAgo: 30, done: true,
    summary: 'Grade C environmental monitoring excursion in granulation suite',
    head: { Classification: 'Minor', Product: 'QRX-101', Batch: 'QRX-B2622', Equipment: 'HVAC-03', Area: 'Granulation suite' },
    event: 'A settle plate in the granulation suite (Grade C) returned 62 CFU against an action limit of 50 CFU during manufacture of QRX-B2622, found when the plates were read on day 5 of incubation.',
    containment: 'Area cleaned and disinfected, additional monitoring performed for 3 days, all results within limits.',
    impact: 'QRX-101 is a non-sterile oral tablet; the organisms identified were typical skin flora. Bioburden of the batch was tested and met the specification.',
    scope: 'No other batches were in the suite during the exposure window, confirmed from the room log.',
    rootCause: 'Ishikawa analysis found the plate was placed next to the door used for material transfer because the sampling map was out of date after a layout change.',
    capa: 'CAPA: sampling map revised and change control procedure updated to trigger sampling map review after layout changes.',
    disposition: 'QA released the batch.',
  },
  {
    key: 'clean-1', daysAgo: 55, done: true,
    summary: 'Cleaning verification swab failure on coating pan COAT-01',
    head: { Classification: 'Major', Product: 'QRX-101', Batch: 'QRX-B2617', Equipment: 'COAT-01', Area: 'Coating room' },
    event: 'Swab from the spray gun of coating pan COAT-01 failed the residue limit after cleaning following batch QRX-B2617, before changeover to the next product.',
    containment: 'Equipment re-cleaned and re-swabbed with passing results before release for use.',
    impact: 'The failure was found before the next product was processed, so there was no cross-contamination of any batch.',
    scope: 'No other batches affected because the equipment was not used between the failed swab and the passing re-clean, verified in the equipment logbook.',
    rootCause: 'Fault tree analysis: spray gun nozzle was not disassembled because SOP-CLN-022 does not show the disassembly step in its pictures.',
    capa: 'CAPA: SOP-CLN-022 revised with disassembly photographs; training completed for coating operators.',
    disposition: 'Not applicable to the batch already processed; QA approved equipment release.',
  },
  {
    key: 'label-1', daysAgo: 12, done: false,
    summary: 'Label roll for wrong strength found at packaging line PKG-02',
    head: { Classification: 'Critical', Product: 'QRX-101', Batch: 'QRX-B2629', Equipment: 'PKG-02', Area: 'Packaging hall' },
    event: 'During line clearance of packaging line PKG-02 for batch QRX-B2629, a roll of labels for a different strength was found on the line, contrary to the line clearance checklist.',
    containment: 'Packaging stopped, all labels reconciled, line cleared again and verified by a second person.',
    impact: 'Label reconciliation balanced and no packs with wrong labels were found in a 100% inspection of packed goods.',
    scope: 'Batches QRX-B2628 and QRX-B2629 packed on PKG-02 in the same shift were inspected.',
    rootCause: 'Investigation ongoing.',
    capa: '',
    disposition: '',
  },
];

function render(sample, now) {
  const head = { Occurred: iso(now, sample.daysAgo), ...sample.head };
  const lines = Object.entries(head).map(([k, v]) => `${k}: ${v}`);
  const sec = (title, body) => (body ? `## ${title}\n${body}` : `## ${title}`);
  return [
    lines.join('\n'),
    sec('Event', sample.event),
    sec('Immediate actions', sample.containment),
    sec('Impact assessment', sample.impact),
    sec('Affected batches', sample.scope),
    sec('Root cause', sample.rootCause),
    sec('CAPA', sample.capa),
    sec('Batch disposition', sample.disposition),
  ].join('\n\n');
}

export function sampleDeviations(now = new Date()) {
  return S.map((s) => ({ id: s.key, summary: s.summary, text: render(s, now), done: s.done }));
}

export const DEVIATION_TEMPLATE = render(
  {
    head: { Classification: 'Major | Minor | Critical', Product: '', Batch: '', Equipment: '', Area: '' },
    daysAgo: 0, event: '', containment: '', impact: '', scope: '', rootCause: '', capa: '', disposition: '',
  },
  new Date(),
).replace(/^Occurred: .*$/m, 'Occurred: YYYY-MM-DD');
