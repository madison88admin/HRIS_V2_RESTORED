/**
 * cleanup-pe-draft-leaks.mjs  —  dry-run-first cleanup for cross-PE draft leaks
 * ============================================================================
 * Companion to audit-pe-draft-leaks.mjs. Clears ONLY the contaminated
 * `draftSupervisor*` fields on PEs whose supervisor draft duplicates another
 * PE's content AND matches the classic leak pattern (the leaked-into PE's
 * employee is an Evaluator of the source PE — e.g. April's own PE receiving the
 * rating she submitted for Earl).
 *
 * SAFETY RULES:
 *  - DRY-RUN BY DEFAULT. Nothing is written unless `--apply` is passed.
 *  - Only these four fields are ever touched on a flagged PE:
 *      draftSupervisorScores, draftSupervisorComments,
 *      draftSupervisorSections, draftSupervisorSavedAt
 *  - Submitted scores/comments/sections, self-rating drafts, and HR's
 *    by-design adherenceCRR drafts are NEVER modified.
 *  - Findings WITHOUT the classic evaluator relationship are reported for
 *    manual review but NOT auto-cleared (the legit draft may be the one shown).
 *
 * Usage:
 *   node src/scripts/cleanup-pe-draft-leaks.mjs                  # dry run
 *   node src/scripts/cleanup-pe-draft-leaks.mjs "mongodb+srv://..."   # dry run
 *   node src/scripts/cleanup-pe-draft-leaks.mjs "mongodb+srv://..." --apply
 *   node src/scripts/cleanup-pe-draft-leaks.mjs "mongodb://..." --collection=pe_evaluations --apply
 */
import fs from 'fs';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { analyzePEs } from './audit-pe-draft-leaks.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const candidates = [
  path.resolve(__dirname, '../../.env'), // server/.env
  path.resolve(__dirname, '../.env'), // server/src/.env
  path.resolve(process.cwd(), '.env'), // cwd/.env
];
const envPath = candidates.find((p) => fs.existsSync(p));
if (envPath) dotenv.config({ path: envPath });

const DRAFT_FIELDS = [
  'draftSupervisorScores',
  'draftSupervisorComments',
  'draftSupervisorSections',
  'draftSupervisorSavedAt',
];

const norm = (s) => String(s || '').trim().toLowerCase();

/**
 * Decide which PEs are safe to auto-clear, based on the classic leak pattern:
 * the flagged draft's own employee is an Evaluator of the PE whose content it
 * duplicates. Mirrors the dev cleanup (April/Earl, Paul/Mhark) exactly.
 *
 * @returns {Map<string, {pe, reasons: string[]}>} peId -> target
 */
export const selectCleanupTargets = (findings, pes, names) => {
  const byId = new Map(pes.map((p) => [String(p._id), p]));
  const empName = (id) => names.employees.get(String(id)) || String(id) || '?';
  const targets = new Map();
  const mark = (pe, reason) => {
    const key = String(pe._id);
    if (!targets.has(key)) targets.set(key, { pe, reasons: [] });
    targets.get(key).reasons.push(reason);
  };

  const isEvaluatorOf = (candidateName, candidateId, pe) => {
    const evIds = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean).map(String);
    const sameId = Boolean(candidateId) && evIds.includes(String(candidateId));
    const evNames = new Set(evIds.map((id) => norm(names.users.get(id))).filter((n) => n && n !== '?'));
    const sameName = candidateName !== '?' && evNames.has(norm(candidateName));
    return sameId || sameName;
  };

  for (const f of findings) {
    // R2/R4/R6: detail[0] is the DRAFT side, the rest are SUBMITTED sources.
    if (['R2', 'R4', 'R6'].includes(f.rule)) {
      if (!f.classicPattern) continue; // report-only without the classic signal
      const target = byId.get(f.detail[0].peId);
      if (target) mark(target, `${f.rule} — classic leak (duplicates submitted content on another PE)`);
      continue;
    }
    // R1/R3/R5: peer draft groups. A member is the leaked-into PE when its own
    // employee is an Evaluator of another member's PE.
    const members = f.detail.map((d) => byId.get(d.peId)).filter(Boolean);
    for (const m of members) {
      const others = members.filter((o) => o !== m);
      const mEmpId = String(m.employeeId || '');
      const mEmpName = norm(empName(m.employeeId));
      if (others.some((o) => isEvaluatorOf(mEmpName, mEmpId, o))) {
        mark(m, `${f.rule} — classic leak (its employee evaluates a PE with identical draft content)`);
      }
    }
  }
  return targets;
};

async function main() {
  const args = process.argv.slice(2);
  const cliUri = args.find((a) => !a.startsWith('--'));
  const collectionArg = args.find((a) => a.startsWith('--collection='));
  const apply = args.includes('--apply');
  const collection = collectionArg ? collectionArg.split('=')[1] : 'performanceevaluations';

  const uri = cliUri || process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) {
    console.error('No MongoDB URI found. Pass it as an argument or set MONGO_URI.');
    process.exit(1);
  }

  console.log(`cleanup-pe-draft-leaks — ${apply ? 'APPLY MODE (writes draftSupervisor* = null on flagged PEs)' : 'DRY RUN (no data is modified)'}`);
  console.log(`Collection: ${collection}`);
  console.log('Connecting…');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;

  const pes = await db.collection(collection)
    .find({}, {
      projection: {
        _id: 1, employeeId: 1, evaluator1Id: 1, evaluator2Id: 1, evaluator3Id: 1,
        status: 1, scores: 1, factorComments: 1, sections: 1,
        draftSupervisorScores: 1, draftSupervisorComments: 1, draftSupervisorSections: 1,
        draftSupervisorSavedAt: 1,
      },
    })
    .toArray();

  // Guard against non-ObjectId ids (string ids) so name resolution never crashes.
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
  const targets = selectCleanupTargets(findings, pes, names);
  const targetList = [...targets.values()];

  const reportOnly = findings.filter((f) => {
    if (['R2', 'R4', 'R6'].includes(f.rule)) return !f.classicPattern;
    const members = f.detail.map((d) => String(d.peId));
    return !targetList.some((t) => members.includes(String(t.pe._id)));
  });

  console.log(`\nScanned ${stats.pesScanned} PEs | ${stats.withSupervisorDrafts} with a supervisor draft | ${stats.hrOnlyAdherenceDrafts} HR-only adherenceCRR drafts (never touched)`);

  if (!targetList.length) {
    console.log('\n✅ No classic-leak cleanup targets found.');
    if (reportOnly.length) {
      console.log(`\n⚠️  ${reportOnly.length} finding(s) WITHOUT the classic evaluator pattern — review manually, not auto-cleared:`);
      for (const f of reportOnly) {
        const [t, ...rest] = f.detail;
        console.log(`   [${f.rule}/${f.severity}] ${t.employee} (${t.peId}, ${t.status}) ${rest.length ? `~ matches ${rest[0].employee}` : ''}`);
      }
    } else {
      console.log('No other findings either — collection is clean.');
    }
    await mongoose.disconnect();
    return;
  }

  console.log(`\n⚠️  ${targetList.length} PE(s) flagged for cleanup (classic leak pattern):\n`);
  for (const t of targetList) {
    const pe = t.pe;
    const hasDraft = DRAFT_FIELDS.some((f) => pe[f] != null);
    console.log(`  • ${names.employees.get(String(pe.employeeId)) || pe.employeeId} | ${pe.status} | ${pe._id}`);
    console.log(`      savedAt: ${pe.draftSupervisorSavedAt || 'n/a'} | hasDraftFields: ${hasDraft}`);
    for (const r of t.reasons) console.log(`      reason: ${r}`);
    console.log(`      clears: ${DRAFT_FIELDS.join(', ')}`);
  }

  if (!apply) {
    console.log('\nDry run complete — nothing was modified. Re-run with --apply to clear the drafts above.');
    await mongoose.disconnect();
    return;
  }

  // ── APPLY ────────────────────────────────────────────────────────────────
  console.log('\nApplying… (only draftSupervisor* fields are set to null; submitted data is never touched)');
  let cleared = 0;
  let skipped = 0;
  for (const t of targetList) {
    const pe = t.pe;
    const hasAny = DRAFT_FIELDS.some((f) => pe[f] != null);
    if (!hasAny) {
      skipped += 1;
      continue;
    }
    const result = await db.collection(collection).updateOne(
      { _id: pe._id, $or: DRAFT_FIELDS.map((f) => ({ [f]: { $ne: null } })) },
      { $set: Object.fromEntries(DRAFT_FIELDS.map((f) => [f, null])) },
    );
    cleared += result.modifiedCount;
    console.log(`  ✓ ${names.employees.get(String(pe.employeeId)) || pe.employeeId} (${pe._id}) — draft cleared`);
  }
  console.log(`\nDone. Cleared drafts on ${cleared} PE(s); ${skipped} already empty (skipped).`);
  console.log('Reminder: verify with `node src/scripts/audit-pe-draft-leaks.mjs` that the findings are gone.');

  await mongoose.disconnect();
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntry) {
  main().catch((err) => {
    console.error('Cleanup failed:', err.message);
    process.exit(1);
  });
}
