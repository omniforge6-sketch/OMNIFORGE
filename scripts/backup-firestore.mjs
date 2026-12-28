#!/usr/bin/env node
/**
 * OMNIFORGE Firestore Backup & Integrity Verification CLI
 *
 * Usage:
 *   node scripts/backup-firestore.mjs export [--out backups/omniforge-YYYY-MM-DD.json]
 *   node scripts/backup-firestore.mjs verify <path-to-backup.json>
 */

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldPath, getFirestore } from "firebase-admin/firestore";

const COLLECTIONS = [
  "site_settings",
  "services",
  "products",
  "projects",
  "leads",
  "feedback",
  "role_assignments",
  "users",
  "deliverables",
  "project_messages",
  "broadcasts",
  "admin_notifications",
  "system_config",
];

function loadLocalEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

function getDb() {
  loadLocalEnv();
  const projectId = (process.env.FIREBASE_PROJECT_ID || "").trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY."
    );
  }
  if (getApps().length === 0) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      projectId,
    });
  }
  return getFirestore();
}

function computeSnapshotHash(snapshot) {
  const canonicalPayload = JSON.stringify({
    schemaVersion: Number(snapshot.schemaVersion ?? 1),
    createdAt: snapshot.createdAt,
    createdBy: snapshot.createdBy,
    collections: snapshot.collections,
  });
  return createHash("sha256").update(canonicalPayload, "utf8").digest("hex");
}

async function runExport(outPath) {
  const db = getDb();
  const collections = {};
  const counts = {};
  let totalDocuments = 0;

  for (const col of COLLECTIONS) {
    const rows = [];
    let lastDoc = null;
    while (true) {
      let q = db.collection(col).orderBy(FieldPath.documentId()).limit(500);
      if (lastDoc) q = q.startAfter(lastDoc);
      const snap = await q.get();
      if (snap.empty) break;
      for (const d of snap.docs) {
        rows.push({ id: d.id, data: d.data() });
      }
      if (snap.docs.length < 500) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }
    collections[col] = rows;
    counts[col] = rows.length;
    totalDocuments += rows.length;
  }

  const now = new Date().toISOString();
  const envelope = {
    schemaVersion: 1,
    createdAt: now,
    createdBy: "cli:backup-firestore",
    totalDocuments,
    counts,
    collections,
  };
  const sha256 = computeSnapshotHash(envelope);
  const fullSnapshot = { ...envelope, sha256 };

  const destination =
    outPath || path.join(process.cwd(), "backups", `omniforge-${now.slice(0, 10)}.json`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, JSON.stringify(fullSnapshot, null, 2), "utf8");

  await db.collection("system_backups").add({
    createdAt: now,
    createdBy: "cli:backup-firestore",
    type: "cli_export",
    totalDocuments,
    counts,
    sha256,
  });

  console.log(
    JSON.stringify(
      { ok: true, file: destination, totalDocuments, sha256 },
      null,
      2
    )
  );
}

function runVerify(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    console.error(`Backup file not found: ${resolved}`);
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, "utf8"));
  const expected = String(raw.sha256 || "").toLowerCase();
  const actual = computeSnapshotHash(raw);
  const valid = Boolean(expected && expected === actual);
  console.log(
    JSON.stringify(
      {
        valid,
        file: resolved,
        totalDocuments: raw.totalDocuments ?? 0,
        expectedSha256: expected,
        computedSha256: actual,
      },
      null,
      2
    )
  );
  if (!valid) process.exit(2);
}

const [cmd, arg1, arg2] = process.argv.slice(2);
if (cmd === "export") {
  const outIdx = arg1 === "--out" ? arg2 : undefined;
  runExport(outIdx).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
} else if (cmd === "verify" && arg1) {
  runVerify(arg1);
} else {
  console.log(
    "Usage:\n  node scripts/backup-firestore.mjs export [--out path.json]\n  node scripts/backup-firestore.mjs verify <path.json>"
  );
  process.exit(1);
}
