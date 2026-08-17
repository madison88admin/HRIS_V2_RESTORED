/**
 * audit-pe-draft-leaks.mjs  —  READ-ONLY audit
 * ============================================
 * Scans the Performance Evaluation collection for the cross-PE draft leak
 * signature: supervisor draft content (scores / comments / narrative sections)
 * on one PE that duplicates content on ANOTHER PE.
 *
 * Background: a bug in the employee PE page left the shared supervisor form
 * state uncleared when switching PEs, so a draft typed while rating employee Y
 * could be flushed into the *reviewer's own* PE (or any other PE they opened).
 * The signature of that leak is duplicate content — identical draft comments,
 * identical draft scores, or identical draft sections appearing on 2+ PEs, or
 * a draft that exactly mirrors another PE's SUBMITTED rating.
 *
 * This script ONLY reads. It never writes, updates, or deletes anything.
 *
 * Usage:
 *   node src/scripts/audit-pe-draft-leaks.mjs
 *   node src/scripts/audit-pe-draft-leaks.mjs "mongodb+srv://user:pass@prod..."
 *   MONGO_URI="mongodb+srv://..." node src/scripts/audit-pe-draft-leaks.mjs
 *
 * Exit code 0 always (unless the run itself fails) — findings are informational.
 */
import fs from 'fs';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const candidates = [
  path.resolve(__dirname, '../../.env'), // server/.env
  path.resolve(__dirname, '../.env'), // server/src/.env
  path.resolve(process.cwd(), '.env'), // cwd/.env
];
const envPath = candidates.find((p) => fs.existsSync(p));
if (envPath) dotenv.config({ path: envPath });

// ─────────────────────────────────────────────────────────────────────────────
// Pure detection logic (no DB access) — exported for unit testing.
// ─────────────────────────────────────────────────────────────────────────────

const SCORE_FACTOR_KEYS = [
  'kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership', 'qualityOfWork', 'accuracy',
  'customerSatisfaction', 'mvvEmbrace', 'humanRelations', 'attendance', 'adherenceCRR',
];

const SECTION_KEYS = ['strengths', 'progress', 'mistakes', 'corrections', 'overallComment'];

/**
 * Build a stable fingerprint for an object's non-empty entries.
 * @returns {string|null} sorted JSON of [key, value] pairs, or null if empty.
 */
export const fingerprint = (obj) => {
  if (!obj || typeof obj !== 'object') return null;
  const pairs = Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (!pairs.length) return null;
  return JSON.stringify(pairs.map(([k, v]) => [k, typeof v === 'number' ? v : String(v).trim()]));
};

/** Non-empty values of an object, or null. */
const nonEmpty = (obj) => {
  if (!obj || typeof obj !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== null && v !== undefined && String(v).trim() !== '') out[k] = v;
  }
  return Object.keys(out).length ? out : null;
};

/** Submitted supervisor scores from the scores.<factor>.supervisor shape. */
export const submittedSupervisorScores = (pe) => {
  const out = {};
  for (const [k, v] of Object.entries(pe.scores || {})) {
    if (v && v.supervisor !== null && v.supervisor !== undefined && v.supervisor !== '') out[k] = v.supervisor;
  }
  return Object.keys(out).length ? out : null;
};

/**
 * Analyze a set of PEs for duplicate draft content.
 * @param {Array} pes PE-like objects (need: _id, status, employeeId, evaluator1Id,
 *   scores, factorComments, sections, draftSupervisorScores, draftSupervisorComments,
 *   draftSupervisorSections, draftSupervisorSavedAt)
 * @param {Object} names { employees: Map<id->string>, users: Map<id->string> } for display
 * @returns {{ findings: Array, stats: Object }}
 */
export const analyzePEs = (pes, names = { employees: new Map(), users: new Map() }) => {
  const empName = (id) => names.employees.get(String(id)) || id || '?';
  const userName = (id) => names.users.get(String(id)) || id || '?';

  const byId = new Map(pes.map((p) => [String(p._id), p]));

  // Per-PE fingerprints. HR-only drafts (only adherenceCRR filled) are exempt from
  // score matching: HR saves the same adherenceCRR value across many PEs by design.
  const rows = [];
  for (const pe of pes) {
    const draftScores = nonEmpty(pe.draftSupervisorScores);
    const isHrOnlyDraft = draftScores && Object.keys(draftScores).every((k) => k === 'adherenceCRR');
    rows.push({
      pe,
      draftComments: nonEmpty(pe.draftSupervisorComments),
      draftScores: isHrOnlyDraft ? null : draftScores,
      draftSections: nonEmpty(pe.draftSupervisorSections),
      submittedScores: submittedSupervisorScores(pe),
      submittedComments: nonEmpty(pe.factorComments),
      submittedSections: nonEmpty(pe.sections),
      fpComments: fingerprint(pe.draftSupervisorComments),
      fpScores: isHrOnlyDraft ? null : fingerprint(draftScores),
      fpSections: fingerprint(pe.draftSupervisorSections),
      fpSubScores: fingerprint(submittedSupervisorScores(pe)),
      fpSubComments: fingerprint(pe.factorComments),
      fpSubSections: fingerprint(pe.sections),
    });
  }

  const findings = [];
  const addFinding = (rule, severity, matchKey, involved) => {
    const detail = involved.map((r) => ({
      peId: String(r.pe._id),
      employee: empName(r.pe.employeeId),
      evaluator1: userName(r.pe.evaluator1Id),
      status: r.pe.status,
      savedAt: r.pe.draftSupervisorSavedAt || null,
    }));
    findings.push({ rule, severity, matchKey, detail });
  };

  // R1 (HIGH): identical non-empty draft comments on 2+ PEs.
  const byFpComments = new Map();
  for (const r of rows) {
    if (!r.fpComments) continue;
    if (!byFpComments.has(r.fpComments)) byFpComments.set(r.fpComments, []);
    byFpComments.get(r.fpComments).push(r);
  }
  for (const [fp, group] of byFpComments) {
    if (group.length > 1) addFinding('R1', 'HIGH', fp, group);
  }

  // R2 (HIGH): a draft's comments exactly mirror another PE's SUBMITTED comments.
  const byFpSubComments = new Map();
  for (const r of rows) {
    if (!r.fpSubComments) continue;
    if (!byFpSubComments.has(r.fpSubComments)) byFpSubComments.set(r.fpSubComments, []);
    byFpSubComments.get(r.fpSubComments).push(r);
  }
  for (const r of rows) {
    if (!r.fpComments) continue;
    const source = (byFpSubComments.get(r.fpComments) || []).filter((s) => String(s.pe._id) !== String(r.pe._id));
    if (source.length) addFinding('R2', 'HIGH', r.fpComments, [r, ...source]);
  }

  // R3 (MEDIUM): identical non-empty draft scores on 2+ PEs (HR-only drafts excluded).
  const byFpScores = new Map();
  for (const r of rows) {
    if (!r.fpScores) continue;
    if (!byFpScores.has(r.fpScores)) byFpScores.set(r.fpScores, []);
    byFpScores.get(r.fpScores).push(r);
  }
  for (const [fp, group] of byFpScores) {
    if (group.length > 1) addFinding('R3', 'MEDIUM', fp, group);
  }

  // R4 (MEDIUM): a draft's scores exactly mirror another PE's SUBMITTED supervisor scores.
  const byFpSubScores = new Map();
  for (const r of rows) {
    if (!r.fpSubScores) continue;
    if (!byFpSubScores.has(r.fpSubScores)) byFpSubScores.set(r.fpSubScores, []);
    byFpSubScores.get(r.fpSubScores).push(r);
  }
  for (const r of rows) {
    if (!r.fpScores) continue;
    const source = (byFpSubScores.get(r.fpScores) || []).filter((s) => String(s.pe._id) !== String(r.pe._id));
    if (source.length) addFinding('R4', 'MEDIUM', r.fpScores, [r, ...source]);
  }

  // R5 (HIGH): identical non-empty draft narrative sections on 2+ PEs.
  const byFpSections = new Map();
  for (const r of rows) {
    if (!r.fpSections) continue;
    if (!byFpSections.has(r.fpSections)) byFpSections.set(r.fpSections, []);
    byFpSections.get(r.fpSections).push(r);
  }
  for (const [fp, group] of byFpSections) {
    if (group.length > 1) addFinding('R5', 'HIGH', fp, group);
  }

  // R6 (HIGH): a draft's sections exactly mirror another PE's SUBMITTED sections.
  const byFpSubSections = new Map();
  for (const r of rows) {
    if (!r.fpSubSections) continue;
    if (!byFpSubSections.has(r.fpSubSections)) byFpSubSections.set(r.fpSubSections, []);
    byFpSubSections.get(r.fpSubSections).push(r);
  }
  for (const r of rows) {
    if (!r.fpSections) continue;
    const source = (byFpSubSections.get(r.fpSections) || []).filter((s) => String(s.pe._id) !== String(r.pe._id));
    if (source.length) addFinding('R6', 'HIGH', r.fpSections, [r, ...source]);
  }

  // Structural refinement: for R2/R4/R6, mark the classic leak pattern — the
  // leaked-into PE's employee is an Evaluator of the source PE (e.g. a reviewer
  // whose own PE received a copy of the rating they submitted for someone else).
  // Compare resolved names (robust across user/employee id schemes); fall back
  // to raw id equality when names could not be resolved.
  const norm = (s) => String(s || '').trim().toLowerCase();
  for (const f of findings) {
    if (!['R2', 'R4', 'R6'].includes(f.rule)) continue;
    const [target, ...sources] = f.detail;
    const tgtEmp = byId.get(target.peId);
    const tgtEmpName = norm(target.employee);
    f.classicPattern = sources.some((s) => {
      const src = byId.get(s.peId);
      if (!src || !tgtEmp) return false;
      const evaluatorIds = [src.evaluator1Id, src.evaluator2Id, src.evaluator3Id].filter(Boolean).map(String);
      const sameId = evaluatorIds.some((eid) => eid === String(tgtEmp.employeeId));
      const srcEvalName = norm(s.evaluator1);
      const sameName = tgtEmpName !== '?' && srcEvalName !== '?' && srcEvalName !== '' && tgtEmpName === srcEvalName;
      return sameId || sameName;
    });
  }

  const withDrafts = rows.filter((r) => r.fpComments || r.fpScores || r.fpSections);
  const hrOnlyDrafts = pes.filter((p) => {
    const ds = nonEmpty(p.draftSupervisorScores);
    return ds && Object.keys(ds).every((k) => k === 'adherenceCRR');
  }).length;

  return {
    findings,
    stats: {
      pesScanned: pes.length,
      withSupervisorDrafts: withDrafts.length,
      hrOnlyAdherenceDrafts: hrOnlyDrafts,
    },
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// CLI entry point
// ─────────────────────────────────────────────────────────────────────────────

const RULE_DESCRIPTIONS = {
  R1: 'identical draft COMMENTS on 2+ PEs',
  R2: 'draft COMMENTS exactly mirror another PE\'s SUBMITTED comments',
  R3: 'identical draft SCORES on 2+ PEs (non-HR drafts)',
  R4: 'draft SCORES exactly mirror another PE\'s SUBMITTED supervisor scores',
  R5: 'identical draft SECTIONS on 2+ PEs',
  R6: 'draft SECTIONS exactly mirror another PE\'s SUBMITTED sections',
};

const truncate = (s, n = 110) => (s && s.length > n ? `${s.slice(0, n)}…` : s || '');

async function main() {
  const cliUri = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const uri = cliUri || process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) {
    console.error('No MongoDB URI found. Pass it as an argument or set MONGO_URI.');
    process.exit(1);
  }

  console.log('audit-pe-draft-leaks — READ-ONLY scan (no data is modified)');
  console.log('Connecting…');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;

  const pes = await db.collection('performanceevaluations')
    .find({}, {
      projection: {
        _id: 1, employeeId: 1, evaluator1Id: 1, evaluator2Id: 1, evaluator3Id: 1,
        status: 1, scores: 1, factorComments: 1, sections: 1,
        draftSupervisorScores: 1, draftSupervisorComments: 1, draftSupervisorSections: 1,
        draftSupervisorSavedAt: 1,
      },
    })
    .toArray();

  // Resolve names for readability. Guard against non-ObjectId ids (string ids).
  const toOid = (id) => { try { return new mongoose.Types.ObjectId(id); } catch { return null; } };
  const empIds = [...new Set(pes.map((p) => String(p.employeeId)).filter((x) => x && x !== 'undefined'))];
  const userIds = [...new Set(pes.flatMap((p) => [p.evaluator1Id, p.evaluator2Id, p.evaluator3Id].filter(Boolean).map(String)))];
  const empOids = empIds.map(toOid).filter(Boolean);
  const userOids = userIds.map(toOid).filter(Boolean);
  const employees = empOids.length
    ? await db.collection('employees').find({ _id: { $in: empOids } }, { projection: { _id: 1, firstName: 1, lastName: 1 } }).toArray()
    : [];
  const users = userOids.length
    ? await db.collection('users').find({ _id: { $in: userOids } }, { projection: { _id: 1, email: 1, personalInfo: 1 } }).toArray()
    : [];

  const names = {
    employees: new Map(employees.map((e) => [String(e._id), `${e.firstName || ''} ${e.lastName || ''}`.trim() || e._id])),
    users: new Map(users.map((u) => [String(u._id), `${u.personalInfo?.firstName || ''} ${u.personalInfo?.lastName || ''}`.trim() || u.email || u._id])),
  };

  const { findings, stats } = analyzePEs(pes, names);

  console.log(`\nScanned ${stats.pesScanned} PEs | ${stats.withSupervisorDrafts} with a supervisor draft | ${stats.hrOnlyAdherenceDrafts} are HR-only adherenceCRR drafts (by design, excluded from score matching)`);

  if (!findings.length) {
    console.log('\n✅ No cross-PE draft leak signatures found — every supervisor draft is unique to its own PE.');
    await mongoose.disconnect();
    return;
  }

  const byRule = {};
  for (const f of findings) {
    (byRule[f.rule] = byRule[f.rule] || []).push(f);
  }

  console.log(`\n⚠️  ${findings.length} finding(s) across ${Object.keys(byRule).length} rule(s):\n`);
  for (const [rule, list] of Object.entries(byRule)) {
    console.log(`── ${rule} [${list[0].severity}] — ${RULE_DESCRIPTIONS[rule]}`);
    for (const f of list) {
      const [target, ...rest] = f.detail;
      console.log(`   Match: ${truncate(f.matchKey)}`);
      console.log(`   └ ${rule === 'R2' || rule === 'R4' || rule === 'R6' ? 'DRAFT on' : 'PE'} ${target.peId} | ${target.employee} | e1 ${target.evaluator1} | ${target.status} | draftSaved ${target.savedAt || 'n/a'}`);
      if (rule === 'R1' || rule === 'R3' || rule === 'R5') {
        for (const d of rest) {
          console.log(`   └ DRAFT on ${d.peId} | ${d.employee} | e1 ${d.evaluator1} | ${d.status} | draftSaved ${d.savedAt || 'n/a'}`);
        }
      } else if (rest.length) {
        for (const d of rest) {
          console.log(`   └ SOURCE (submitted) ${d.peId} | ${d.employee} | e1 ${d.evaluator1} | ${d.status}`);
        }
      }
      if (f.classicPattern) {
        console.log('   → CLASSIC LEAK PATTERN: the leaked-into PE’s employee is an Evaluator of the source PE.');
      }
      console.log('');
    }
  }
  console.log('Review every hit manually before touching data. This script never modifies anything.');

  await mongoose.disconnect();
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntry) {
  main().catch((err) => {
    console.error('Audit failed:', err.message);
    process.exit(1);
  });
}
