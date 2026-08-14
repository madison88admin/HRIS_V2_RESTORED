/**
 * audit-pe-submitted-contamination.mjs  —  READ-ONLY audit
 * =========================================================
 * Scans any MongoDB Performance Evaluation collection for the SUBMITTED
 * contamination signature: identical submitted ratings (scores + comments)
 * appearing on two DIFFERENT PEs.
 *
 * Background: the cross-PE draft leak bug was confined to draft fields, but if
 * contaminated state had ever been SUBMITTED it would be recorded as the
 * employee's actual rating (and exported to PDFs). That signature is a
 * submitted supervisor / evaluator-2 / evaluator-3 score+comment set that is
 * byte-for-byte identical across two different employees' PEs.
 *
 * What this script does:
 *   - Supervisor:  scores.<factor>.supervisor + factorComments
 *   - Evaluator 2: evaluator2Scores + evaluator2FactorComments
 *   - Evaluator 3: evaluator3Scores + evaluator3FactorComments
 * It flags identical full sets (HIGH) and identical score-only sets (MEDIUM),
 * and skips Evaluator 2/3 "Agree with scores" copies (a by-design duplicate of
 * that PE's own Evaluator 1 scores).
 *
 * This script ONLY reads. It never writes, updates, or deletes anything.
 *
 * Usage:
 *   node src/scripts/audit-pe-submitted-contamination.mjs
 *   node src/scripts/audit-pe-submitted-contamination.mjs "mongodb+srv://user:pass@prod..."
 *   node src/scripts/audit-pe-submitted-contamination.mjs "mongodb://..." --collection=performanceevaluations
 *   MONGO_URI="mongodb+srv://..." PE_COLLECTION=performanceevaluations node src/scripts/audit-pe-submitted-contamination.mjs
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

const RULES = {
  S1: { severity: 'HIGH', label: 'identical submitted SUPERVISOR scores + comments on 2+ PEs' },
  S2: { severity: 'MEDIUM', label: 'identical submitted SUPERVISOR scores only on 2+ PEs' },
  E2_1: { severity: 'HIGH', label: 'identical submitted EVALUATOR 2 scores + comments on 2+ PEs' },
  E2_2: { severity: 'MEDIUM', label: 'identical submitted EVALUATOR 2 scores only on 2+ PEs' },
  E3_1: { severity: 'HIGH', label: 'identical submitted EVALUATOR 3 scores + comments on 2+ PEs' },
  E3_2: { severity: 'MEDIUM', label: 'identical submitted EVALUATOR 3 scores only on 2+ PEs' },
};

/**
 * Analyze a set of PEs for identical submitted content.
 * @param {Array} pes PE-like objects (need: _id, status, employeeId, evaluator1Id/2Id/3Id,
 *   scores, factorComments, evaluator2Scores, evaluator2FactorComments,
 *   evaluator2AgreedWithEvaluator1, evaluator3Scores, evaluator3FactorComments,
 *   evaluator3AgreedWithEvaluator1)
 * @param {Object} names { employees: Map<id->string>, users: Map<id->string> } for display
 * @returns {{ findings: Array, stats: Object }}
 */
export const analyzeSubmitted = (pes, names = { employees: new Map(), users: new Map() }) => {
  const empName = (id) => names.employees.get(String(id)) || id || '?';
  const userName = (id) => names.users.get(String(id)) || id || '?';
  const byId = new Map(pes.map((p) => [String(p._id), p]));

  const rows = pes.map((pe) => {
    const supScores = submittedSupervisorScores(pe);
    const supComments = nonEmpty(pe.factorComments);
    const e2Scores = nonEmpty(pe.evaluator2Scores);
    const e2Comments = nonEmpty(pe.evaluator2FactorComments);
    const e3Scores = nonEmpty(pe.evaluator3Scores);
    const e3Comments = nonEmpty(pe.evaluator3FactorComments);

    // Full-set fingerprints require at least one non-empty comment: the HIGH
    // signal is identical long-form text. Identical score-only sets (with no
    // comments at all) stay MEDIUM — same evaluator can legitimately rate two
    // employees the same. (Never nest objects inside fingerprint() — nested
    // objects stringify to "[object Object]" and collapse every row into one.)
    const join = (scoresFp, commentsFp) =>
      scoresFp && commentsFp ? `${scoresFp}||${commentsFp}` : null;

    return {
      pe,
      supFpFull: join(fingerprint(supScores), fingerprint(supComments)),
      supFpScores: fingerprint(supScores),
      e2FpFull: join(fingerprint(e2Scores), fingerprint(e2Comments)),
      e2FpScores: fingerprint(e2Scores),
      e3FpFull: join(fingerprint(e3Scores), fingerprint(e3Comments)),
      e3FpScores: fingerprint(e3Scores),
      // By-design copies: the evaluator "agreed" with Evaluator 1, so their
      // stored scores duplicate THIS PE's own e1 scores. Excluded from matching.
      e2AgreedCopy: Boolean(pe.evaluator2AgreedWithEvaluator1) && supScores != null && e2Scores != null &&
        fingerprint(supScores) === fingerprint(e2Scores),
      e3AgreedCopy: Boolean(pe.evaluator3AgreedWithEvaluator1) && supScores != null && e3Scores != null &&
        fingerprint(supScores) === fingerprint(e3Scores),
    };
  });

  const findings = [];
  const addFinding = (rule, matchKey, involved) => {
    const detail = involved.map((r) => ({
      peId: String(r.pe._id),
      employee: empName(r.pe.employeeId),
      evaluator1: userName(r.pe.evaluator1Id),
      evaluator2: userName(r.pe.evaluator2Id),
      evaluator3: userName(r.pe.evaluator3Id),
      status: r.pe.status,
      agreed: Boolean(r.pe.evaluator2AgreedWithEvaluator1) || Boolean(r.pe.evaluator3AgreedWithEvaluator1),
    }));
    findings.push({ rule, ...RULES[rule], matchKey, detail });
  };

  const groupBy = (rows, keyFn, excludeFn) => {
    const map = new Map();
    for (const r of rows) {
      if (excludeFn && excludeFn(r)) continue;
      const k = keyFn(r);
      if (!k) continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return map;
  };

  // Supervisor: identical full (scores+comments) sets → HIGH; scores-only → MEDIUM.
  for (const [fp, group] of groupBy(rows, (r) => r.supFpFull)) {
    if (group.length > 1) addFinding('S1', fp, group);
  }
  for (const [fp, group] of groupBy(rows, (r) => r.supFpScores)) {
    if (group.length > 1) addFinding('S2', fp, group);
  }

  // Evaluator 2 / 3: skip agree-copies (by-design duplicates of own e1).
  for (const [fp, group] of groupBy(rows, (r) => r.e2FpFull, (r) => r.e2AgreedCopy)) {
    if (group.length > 1) addFinding('E2_1', fp, group);
  }
  for (const [fp, group] of groupBy(rows, (r) => r.e2FpScores, (r) => r.e2AgreedCopy)) {
    if (group.length > 1) addFinding('E2_2', fp, group);
  }
  for (const [fp, group] of groupBy(rows, (r) => r.e3FpFull, (r) => r.e3AgreedCopy)) {
    if (group.length > 1) addFinding('E3_1', fp, group);
  }
  for (const [fp, group] of groupBy(rows, (r) => r.e3FpScores, (r) => r.e3AgreedCopy)) {
    if (group.length > 1) addFinding('E3_2', fp, group);
  }

  // Structural refinement: the classic leak pattern — the leaked-into PE's
  // employee is an Evaluator of the other (source) PE. Compare resolved names,
  // fall back to raw id equality when names are unresolved.
  const norm = (s) => String(s || '').trim().toLowerCase();
  for (const f of findings) {
    const involved = f.detail.map((d) => byId.get(d.peId)).filter(Boolean);
    const isLeak = (tgt, src) => {
      const srcEvaluatorIds = [src.evaluator1Id, src.evaluator2Id, src.evaluator3Id]
        .filter(Boolean).map(String);
      const sameId = srcEvaluatorIds.includes(String(tgt.employeeId));
      const srcNames = [userName(src.evaluator1Id), userName(src.evaluator2Id), userName(src.evaluator3Id)]
        .map(norm).filter((n) => n && n !== '?');
      const sameName = srcNames.length > 0 && srcNames.includes(norm(empName(tgt.employeeId)));
      return sameId || sameName;
    };
    // Check BOTH directions of each pair: the leak can flow either way.
    f.classicPattern = involved.some((a, i) =>
      involved.slice(i + 1).some((b) => isLeak(a, b) || isLeak(b, a))
    );
  }

  const withSubmitted = rows.filter((r) => r.supFpScores || r.e2FpScores || r.e3FpScores);

  return {
    findings,
    stats: {
      pesScanned: pes.length,
      withSubmittedRatings: withSubmitted.length,
      e2AgreeCopies: rows.filter((r) => r.e2AgreedCopy).length,
      e3AgreeCopies: rows.filter((r) => r.e3AgreedCopy).length,
    },
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// CLI entry point
// ─────────────────────────────────────────────────────────────────────────────

const truncate = (s, n = 110) => (s && s.length > n ? `${s.slice(0, n)}…` : s || '');

async function main() {
  const args = process.argv.slice(2);
  const cliUri = args.find((a) => !a.startsWith('--'));
  const collectionArg = args.find((a) => a.startsWith('--collection='))?.split('=')[1];
  const uri = cliUri || process.env.MONGO_URI || process.env.MONGODB_URI;
  const collection = collectionArg || process.env.PE_COLLECTION || 'performanceevaluations';
  if (!uri) {
    console.error('No MongoDB URI found. Pass it as an argument or set MONGO_URI.');
    process.exit(1);
  }

  console.log('audit-pe-submitted-contamination — READ-ONLY scan (no data is modified)');
  console.log(`Collection: "${collection}"`);
  console.log('Connecting…');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;

  const pes = await db.collection(collection)
    .find({}, {
      projection: {
        _id: 1, employeeId: 1, evaluator1Id: 1, evaluator2Id: 1, evaluator3Id: 1,
        status: 1, scores: 1, factorComments: 1,
        evaluator2Scores: 1, evaluator2FactorComments: 1, evaluator2AgreedWithEvaluator1: 1,
        evaluator3Scores: 1, evaluator3FactorComments: 1, evaluator3AgreedWithEvaluator1: 1,
      },
    })
    .toArray();

  // Resolve names for readability.
  const empIds = [...new Set(pes.map((p) => String(p.employeeId)).filter((x) => x && x !== 'undefined'))];
  const userIds = [...new Set(pes.flatMap((p) => [p.evaluator1Id, p.evaluator2Id, p.evaluator3Id].filter(Boolean).map(String)))];
  const employees = await db.collection('employees')
    .find({ _id: { $in: empIds.map((id) => new mongoose.Types.ObjectId(id)) } },
      { projection: { _id: 1, firstName: 1, lastName: 1 } }).toArray();
  const users = await db.collection('users')
    .find({ _id: { $in: userIds.map((id) => new mongoose.Types.ObjectId(id)) } },
      { projection: { _id: 1, email: 1, personalInfo: 1 } }).toArray();

  const names = {
    employees: new Map(employees.map((e) => [String(e._id), `${e.firstName || ''} ${e.lastName || ''}`.trim() || e._id])),
    users: new Map(users.map((u) => [String(u._id), `${u.personalInfo?.firstName || ''} ${u.personalInfo?.lastName || ''}`.trim() || u.email || u._id])),
  };

  const { findings, stats } = analyzeSubmitted(pes, names);

  console.log(`\nScanned ${stats.pesScanned} PEs | ${stats.withSubmittedRatings} with submitted ratings | ${stats.e2AgreeCopies} e2 agree-copies + ${stats.e3AgreeCopies} e3 agree-copies excluded (by design)`);

  if (!findings.length) {
    console.log('\n✅ No submitted-contamination signatures found — every submitted rating set is unique to its own PE.');
    await mongoose.disconnect();
    return;
  }

  const byRule = {};
  for (const f of findings) (byRule[f.rule] = byRule[f.rule] || []).push(f);

  console.log(`\n⚠️  ${findings.length} finding(s) across ${Object.keys(byRule).length} rule(s):\n`);
  for (const [rule, list] of Object.entries(byRule)) {
    console.log(`── ${rule} [${list[0].severity}] — ${RULES[rule].label}`);
    for (const f of list) {
      console.log(`   Match: ${truncate(f.matchKey)}`);
      for (const d of f.detail) {
        console.log(`   └ ${d.peId} | ${d.employee} | e1 ${d.evaluator1} | e2 ${d.evaluator2} | e3 ${d.evaluator3} | ${d.status}${d.agreed ? ' | agreed' : ''}`);
      }
      if (f.classicPattern) {
        console.log('   → CLASSIC LEAK PATTERN: the leaked-into PE’s employee is an Evaluator of another PE in this group.');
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
