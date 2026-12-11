#!/usr/bin/env node
/**
 * Non-destructive migration of legacy Creative Agent assets into strict
 * per-Brand-Kit Storage paths and `public.creative_agent_brand_assets`.
 *
 * Legacy paths scanned:
 *   1. `creative_agent_brand_kits.logo_url` / `logo_white_url` pointing outside
 *      `{company_id}/creative-agent/brand-kits/{brand_kit_id}/logos/...`
 *   2. `{company_id}/creative-agent/custom-photos/...`
 *   3. `{company_id}/creative-agent/stock-cache/...`
 *   4. `{company_id}/creative-agent/brand-kits/{flat_file}` (unreferenced flat logos)
 *   5. `shared/creative-voice-previews/...`
 *
 * Safety guarantees:
 *   - NEVER deletes any legacy or unassigned file.
 *   - Any file that cannot be unambiguously assigned to a Brand Kit is left
 *     untouched and emitted in `unassigned[]` for manual assignment.
 *   - Idempotent (`upsert: true` on Storage & DB registry).
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-creative-legacy-assets.mjs --dry-run
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-creative-legacy-assets.mjs --apply
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const DRY_RUN = !APPLY;
const reportOutArg = process.argv.slice(2).find((a) => a.startsWith('--report-out='));
const REPORT_OUT = reportOutArg ? reportOutArg.slice('--report-out='.length) : null;

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SERVICE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const STORAGE_BUCKETS = ['marketing_assets', 'avatars'];
const TARGET_BUCKET = 'marketing_assets';

function parseSupabaseStorageUrl(url) {
  const clean = String(url || '').trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    const m = decodeURIComponent(parsed.pathname).match(
      /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/i,
    );
    if (!m) return null;
    return {
      origin: parsed.origin,
      bucket: m[1],
      objectPath: m[2].replace(/^\/+/, ''),
    };
  } catch {
    return null;
  }
}

function guessMimeType(filename) {
  const ext = (String(filename || '').split('.').pop() || '').toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'wav') return 'audio/wav';
  return 'application/octet-stream';
}

function isVideoFile(filename) {
  return /\.(mp4|mov|webm|m4v)$/i.test(String(filename || ''));
}

function isAudioFile(filename) {
  return /\.(mp3|wav|m4a|ogg)$/i.test(String(filename || ''));
}

function cleanDisplayName(filename) {
  return String(filename || '')
    .replace(/^\d+_/, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 80) || 'asset';
}

function replaceStringDeep(value, replacements) {
  if (typeof value === 'string') {
    let next = value;
    for (const [from, to] of replacements) {
      if (from && to && next.includes(from)) {
        next = next.split(from).join(to);
      }
    }
    return next;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceStringDeep(item, replacements));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = replaceStringDeep(v, replacements);
    }
    return out;
  }
  return value;
}

async function listFolderSafe(bucket, prefix) {
  const { data, error } = await supabase.storage.from(bucket).list(prefix, {
    limit: 200,
    sortBy: { column: 'created_at', order: 'desc' },
  });
  if (error || !Array.isArray(data)) return [];
  return data.filter((item) => item && item.name && item.id !== null);
}

async function copyObjectToNewPath(srcBucket, srcPath, dstPath, contentType) {
  const { data: blob, error: dlErr } = await supabase.storage.from(srcBucket).download(srcPath);
  if (dlErr || !blob) {
    throw new Error(`Download failed for ${srcBucket}:${srcPath} — ${dlErr?.message || 'empty body'}`);
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const { error: upErr } = await supabase.storage.from(TARGET_BUCKET).upload(dstPath, bytes, {
    contentType: contentType || blob.type || guessMimeType(dstPath),
    upsert: true,
  });
  if (upErr) {
    throw new Error(`Upload failed for ${TARGET_BUCKET}:${dstPath} — ${upErr.message}`);
  }
  const { data: pub } = supabase.storage.from(TARGET_BUCKET).getPublicUrl(dstPath);
  return {
    publicUrl: pub.publicUrl,
    byteSize: bytes.byteLength,
    mimeType: contentType || blob.type || guessMimeType(dstPath),
  };
}

async function registerBrandAsset({
  companyId,
  brandKitId,
  assetKind,
  storagePath,
  publicUrl,
  fileName,
  mimeType,
}) {
  const normalizedKind = ['photo', 'capture', 'video', 'logo', 'voice_preview'].includes(assetKind)
    ? assetKind
    : 'photo';
  const { error } = await supabase
    .from('creative_agent_brand_assets')
    .upsert(
      {
        company_id: companyId,
        brand_kit_id: brandKitId,
        asset_kind: normalizedKind,
        name: String(fileName || 'Mi archivo').slice(0, 64),
        storage_bucket: TARGET_BUCKET,
        storage_path: storagePath,
        public_url: publicUrl,
        mime_type: mimeType || null,
      },
      { onConflict: 'company_id,brand_kit_id,storage_path' },
    );
  if (error) {
    throw new Error(`DB register failed for ${storagePath} — ${error.message}`);
  }
}

async function main() {
  const report = {
    mode: DRY_RUN ? 'dry_run' : 'apply',
    supabase_url: SUPABASE_URL,
    executed_at: new Date().toISOString(),
    summary: {
      brand_kits_scanned: 0,
      jobs_scanned: 0,
      logos_migrated: 0,
      assets_migrated: 0,
      brand_kits_updated: 0,
      jobs_updated: 0,
      unassigned_preserved: 0,
      errors: 0,
    },
    migrated_logos: [],
    migrated_assets: [],
    updated_brand_kits: [],
    updated_jobs: [],
    unassigned: [],
    errors: [],
  };

  // 1) Load all Brand Kits & Jobs
  const { data: kits, error: kitsErr } = await supabase
    .from('creative_agent_brand_kits')
    .select('id, company_id, name, slug, is_default, logo_url, logo_white_url, voice_locale')
    .order('company_id', { ascending: true });
  if (kitsErr) throw new Error(`Failed to load creative_agent_brand_kits: ${kitsErr.message}`);

  const { data: jobs, error: jobsErr } = await supabase
    .from('creative_agent_jobs')
    .select('id, company_id, brand_kit_id, format, status, title, thumbnail_url, output_urls, brief_payload')
    .order('created_at', { ascending: false });
  if (jobsErr) throw new Error(`Failed to load creative_agent_jobs: ${jobsErr.message}`);

  const allKits = kits || [];
  const allJobs = jobs || [];
  report.summary.brand_kits_scanned = allKits.length;
  report.summary.jobs_scanned = allJobs.length;

  const kitsByCompany = new Map();
  const kitsById = new Map();
  for (const k of allKits) {
    kitsById.set(k.id, k);
    const list = kitsByCompany.get(k.company_id) || [];
    list.push(k);
    kitsByCompany.set(k.company_id, list);
  }

  // Track URL replacements per brand_kit_id so jobs belonging to that kit get rewritten cleanly
  // Map<brandKitId, Map<oldUrl, newUrl>>
  const urlRewritesByKit = new Map();
  const addRewrite = (kitId, oldUrl, newUrl) => {
    if (!kitId || !oldUrl || !newUrl || oldUrl === newUrl) return;
    let m = urlRewritesByKit.get(kitId);
    if (!m) {
      m = new Map();
      urlRewritesByKit.set(kitId, m);
    }
    m.set(oldUrl, newUrl);
  };

  // Track legacy source paths that were successfully referenced/migrated so we know what's truly unassigned
  const handledLegacyPaths = new Set();

  // 2) Migrate Brand Kit logos (logo_url & logo_white_url) into strict `{company_id}/creative-agent/brand-kits/{brand_kit_id}/logos/{file}`
  for (const kit of allKits) {
    const patch = {};
    for (const [field, kind] of [
      ['logo_url', 'logo'],
      ['logo_white_url', 'logo'],
    ]) {
      const currentUrl = kit[field];
      if (!currentUrl) continue;
      const parsed = parseSupabaseStorageUrl(currentUrl);
      if (!parsed || !parsed.origin.toLowerCase().startsWith(SUPABASE_URL.toLowerCase())) {
        continue; // external URL, leave untouched
      }
      const expectedPrefix = `${kit.company_id}/creative-agent/brand-kits/${kit.id}/logos/`;
      if (parsed.bucket === TARGET_BUCKET && parsed.objectPath.startsWith(expectedPrefix)) {
        // Already in the right isolated folder — ensure registered in creative_agent_brand_assets
        if (APPLY) {
          try {
            const fname = parsed.objectPath.split('/').pop() || 'logo.png';
            await registerBrandAsset({
              companyId: kit.company_id,
              brandKitId: kit.id,
              assetKind: kind,
              storagePath: parsed.objectPath,
              publicUrl: currentUrl,
              fileName: cleanDisplayName(fname),
              mimeType: guessMimeType(fname),
            });
          } catch (e) {
            report.errors.push({ step: 'register_existing_logo', kit_id: kit.id, error: String(e.message || e) });
          }
        }
        handledLegacyPaths.add(`${parsed.bucket}:${parsed.objectPath}`);
        continue;
      }

      const origFilename = (parsed.objectPath.split('/').pop() || `${kind}.png`).replace(/[^a-zA-Z0-9._-]/g, '_');
      const dstPath = `${expectedPrefix}${origFilename}`;
      const predictedUrl = `${SUPABASE_URL}/storage/v1/object/public/${TARGET_BUCKET}/${dstPath}`;
      handledLegacyPaths.add(`${parsed.bucket}:${parsed.objectPath}`);

      if (APPLY) {
        try {
          const copied = await copyObjectToNewPath(parsed.bucket, parsed.objectPath, dstPath, guessMimeType(origFilename));
          await registerBrandAsset({
            companyId: kit.company_id,
            brandKitId: kit.id,
            assetKind: kind,
            storagePath: dstPath,
            publicUrl: copied.publicUrl,
            fileName: cleanDisplayName(origFilename),
            mimeType: copied.mimeType,
          });
          patch[field] = copied.publicUrl;
          addRewrite(kit.id, currentUrl, copied.publicUrl);
          report.migrated_logos.push({
            company_id: kit.company_id,
            brand_kit_id: kit.id,
            brand_kit_name: kit.name,
            field,
            from: `${parsed.bucket}:${parsed.objectPath}`,
            to: `${TARGET_BUCKET}:${dstPath}`,
            new_url: copied.publicUrl,
          });
        } catch (e) {
          report.errors.push({
            step: 'migrate_logo',
            company_id: kit.company_id,
            brand_kit_id: kit.id,
            from: `${parsed.bucket}:${parsed.objectPath}`,
            error: String(e.message || e),
          });
        }
      } else {
        patch[field] = predictedUrl;
        addRewrite(kit.id, currentUrl, predictedUrl);
        report.migrated_logos.push({
          company_id: kit.company_id,
          brand_kit_id: kit.id,
          brand_kit_name: kit.name,
          field,
          from: `${parsed.bucket}:${parsed.objectPath}`,
          to: `${TARGET_BUCKET}:${dstPath}`,
          new_url: predictedUrl,
        });
      }
    }

    if (Object.keys(patch).length > 0) {
      if (APPLY) {
        const { error: updErr } = await supabase
          .from('creative_agent_brand_kits')
          .update(patch)
          .eq('id', kit.id)
          .eq('company_id', kit.company_id);
        if (updErr) {
          report.errors.push({ step: 'update_brand_kit_logo', kit_id: kit.id, error: updErr.message });
        } else {
          report.updated_brand_kits.push({ company_id: kit.company_id, brand_kit_id: kit.id, name: kit.name, patch });
        }
      } else {
        report.updated_brand_kits.push({ company_id: kit.company_id, brand_kit_id: kit.id, name: kit.name, patch });
      }
    }
  }

  // Helper: find which brand_kit_id(s) in `companyId` reference a legacy file (by path or URL)
  function findReferencingBrandKits(companyId, bucket, objectPath) {
    const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const matchedKitIds = new Set();
    for (const job of allJobs) {
      if (companyId && job.company_id !== companyId) continue;
      if (!job.brand_kit_id) continue;
      const haystack = JSON.stringify({
        thumbnail_url: job.thumbnail_url,
        output_urls: job.output_urls,
        brief_payload: job.brief_payload,
      });
      if (haystack.includes(publicUrl) || haystack.includes(objectPath) || haystack.includes(encodedPath)) {
        matchedKitIds.add(job.brand_kit_id);
      }
    }
    return [...matchedKitIds].filter((id) => kitsById.has(id));
  }

  // 3) Scan per-company legacy folders: custom-photos/, stock-cache/, and unreferenced flat brand-kits/
  const companyIds = [...new Set([...kitsByCompany.keys(), ...allJobs.map((j) => j.company_id)].filter(Boolean))];
  for (const companyId of companyIds) {
    const companyKits = kitsByCompany.get(companyId) || [];

    for (const bucket of STORAGE_BUCKETS) {
      // 3a) custom-photos/ and stock-cache/
      for (const [legacySubdir, targetSubdir, defaultKind] of [
        ['custom-photos', 'assets', 'photo'],
        ['stock-cache', 'stock-cache', 'photo'],
      ]) {
        const prefix = `${companyId}/creative-agent/${legacySubdir}`;
        const items = await listFolderSafe(bucket, prefix);
        for (const item of items) {
          const srcPath = `${prefix}/${item.name}`;
          const oldUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${srcPath}`;
          let targetKitIds = findReferencingBrandKits(companyId, bucket, srcPath);

          // If not referenced in any job, ONLY auto-assign when the company has exactly 1 Brand Kit
          if (targetKitIds.length === 0 && companyKits.length === 1) {
            targetKitIds = [companyKits[0].id];
          }

          if (targetKitIds.length === 0) {
            report.unassigned.push({
              category: legacySubdir,
              bucket,
              path: srcPath,
              public_url: oldUrl,
              company_id: companyId,
              candidate_brand_kits: companyKits.map((k) => ({ id: k.id, name: k.name })),
              reason:
                companyKits.length > 1
                  ? `Archivo en ${legacySubdir}/ sin referencia en ningún job y la cuenta tiene ${companyKits.length} Brand Kits; no se adivina ni se borra.`
                  : 'La cuenta no tiene Brand Kits registrados; no se borra.',
            });
            continue;
          }

          const assetKind =
            legacySubdir === 'stock-cache'
              ? 'photo'
              : isVideoFile(item.name)
                ? 'video'
                : /(dashboard|pantalla|captura|screen|plataforma|app)/i.test(item.name)
                  ? 'capture'
                  : 'photo';

          for (const kitId of targetKitIds) {
            const kit = kitsById.get(kitId);
            const dstPath = `${companyId}/creative-agent/brand-kits/${kitId}/${targetSubdir}/${item.name}`;
            const predictedUrl = `${SUPABASE_URL}/storage/v1/object/public/${TARGET_BUCKET}/${dstPath}`;
            if (APPLY) {
              try {
                const copied = await copyObjectToNewPath(bucket, srcPath, dstPath, guessMimeType(item.name));
                await registerBrandAsset({
                  companyId,
                  brandKitId: kitId,
                  assetKind,
                  storagePath: dstPath,
                  publicUrl: copied.publicUrl,
                  fileName: cleanDisplayName(item.name),
                  mimeType: copied.mimeType,
                });
                addRewrite(kitId, oldUrl, copied.publicUrl);
                report.migrated_assets.push({
                  category: legacySubdir,
                  company_id: companyId,
                  brand_kit_id: kitId,
                  brand_kit_name: kit?.name || kitId,
                  asset_kind: assetKind,
                  from: `${bucket}:${srcPath}`,
                  to: `${TARGET_BUCKET}:${dstPath}`,
                  new_url: copied.publicUrl,
                });
              } catch (e) {
                report.errors.push({
                  step: `migrate_${legacySubdir}`,
                  company_id: companyId,
                  brand_kit_id: kitId,
                  from: `${bucket}:${srcPath}`,
                  error: String(e.message || e),
                });
              }
            } else {
              addRewrite(kitId, oldUrl, predictedUrl);
              report.migrated_assets.push({
                category: legacySubdir,
                company_id: companyId,
                brand_kit_id: kitId,
                brand_kit_name: kit?.name || kitId,
                asset_kind: assetKind,
                from: `${bucket}:${srcPath}`,
                to: `${TARGET_BUCKET}:${dstPath}`,
                new_url: predictedUrl,
              });
            }
          }
        }
      }

      // 3b) Unreferenced flat files directly under `{company_id}/creative-agent/brand-kits/{file}`
      const flatPrefix = `${companyId}/creative-agent/brand-kits`;
      const flatItems = await listFolderSafe(bucket, flatPrefix);
      for (const item of flatItems) {
        const srcPath = `${flatPrefix}/${item.name}`;
        if (handledLegacyPaths.has(`${bucket}:${srcPath}`)) continue;
        const oldUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${srcPath}`;
        report.unassigned.push({
          category: 'flat_brand_kit_logo',
          bucket,
          path: srcPath,
          public_url: oldUrl,
          company_id: companyId,
          candidate_brand_kits: companyKits.map((k) => ({ id: k.id, name: k.name })),
          reason: 'Archivo plano en brand-kits/ no referenciado por ningún Brand Kit actual; no se borra.',
        });
      }
    }
  }

  // 4) Scan legacy global `shared/creative-voice-previews/`
  for (const bucket of STORAGE_BUCKETS) {
    const sharedVoicePrefix = 'shared/creative-voice-previews';
    const items = await listFolderSafe(bucket, sharedVoicePrefix);
    for (const item of items) {
      const srcPath = `${sharedVoicePrefix}/${item.name}`;
      const oldUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${srcPath}`;
      const targetKitIds = findReferencingBrandKits(null, bucket, srcPath);

      if (targetKitIds.length === 0) {
        report.unassigned.push({
          category: 'shared_voice_preview',
          bucket,
          path: srcPath,
          public_url: oldUrl,
          company_id: null,
          candidate_brand_kits: allKits.map((k) => ({ id: k.id, company_id: k.company_id, name: k.name })),
          reason:
            'Preview de voz en carpeta compartida global (no vinculado a un Brand Kit específico). No se borró; los nuevos previews se generan aislados por Brand Kit.',
        });
        continue;
      }

      for (const kitId of targetKitIds) {
        const kit = kitsById.get(kitId);
        if (!kit) continue;
        const dstPath = `${kit.company_id}/creative-agent/brand-kits/${kitId}/voice-previews/${item.name}`;
        const predictedUrl = `${SUPABASE_URL}/storage/v1/object/public/${TARGET_BUCKET}/${dstPath}`;
        if (APPLY) {
          try {
            const copied = await copyObjectToNewPath(bucket, srcPath, dstPath, guessMimeType(item.name));
            await registerBrandAsset({
              companyId: kit.company_id,
              brandKitId: kitId,
              assetKind: isAudioFile(item.name) ? 'voice_preview' : 'photo',
              storagePath: dstPath,
              publicUrl: copied.publicUrl,
              fileName: cleanDisplayName(item.name),
              mimeType: copied.mimeType,
            });
            addRewrite(kitId, oldUrl, copied.publicUrl);
            report.migrated_assets.push({
              category: 'shared_voice_preview',
              company_id: kit.company_id,
              brand_kit_id: kitId,
              brand_kit_name: kit.name,
              asset_kind: 'voice_preview',
              from: `${bucket}:${srcPath}`,
              to: `${TARGET_BUCKET}:${dstPath}`,
              new_url: copied.publicUrl,
            });
          } catch (e) {
            report.errors.push({
              step: 'migrate_shared_voice_preview',
              brand_kit_id: kitId,
              from: `${bucket}:${srcPath}`,
              error: String(e.message || e),
            });
          }
        } else {
          addRewrite(kitId, oldUrl, predictedUrl);
          report.migrated_assets.push({
            category: 'shared_voice_preview',
            company_id: kit.company_id,
            brand_kit_id: kitId,
            brand_kit_name: kit.name,
            asset_kind: 'voice_preview',
            from: `${bucket}:${srcPath}`,
            to: `${TARGET_BUCKET}:${dstPath}`,
            new_url: predictedUrl,
          });
        }
      }
    }
  }

  // 5) Rewrite migrated URLs inside `creative_agent_jobs` (brief_payload, thumbnail_url, output_urls)
  for (const job of allJobs) {
    if (!job.brand_kit_id) continue;
    const rewriteMap = urlRewritesByKit.get(job.brand_kit_id);
    if (!rewriteMap || rewriteMap.size === 0) continue;
    const pairs = [...rewriteMap.entries()];

    const nextThumb = replaceStringDeep(job.thumbnail_url, pairs);
    const nextOutputs = replaceStringDeep(job.output_urls, pairs);
    const nextBrief = replaceStringDeep(job.brief_payload, pairs);

    const thumbChanged = nextThumb !== job.thumbnail_url;
    const outputsChanged = JSON.stringify(nextOutputs) !== JSON.stringify(job.output_urls);
    const briefChanged = JSON.stringify(nextBrief) !== JSON.stringify(job.brief_payload);

    if (!thumbChanged && !outputsChanged && !briefChanged) continue;

    const patch = {};
    if (thumbChanged) patch.thumbnail_url = nextThumb;
    if (outputsChanged) patch.output_urls = nextOutputs;
    if (briefChanged) patch.brief_payload = nextBrief;

    if (APPLY) {
      const { error: updJobErr } = await supabase
        .from('creative_agent_jobs')
        .update(patch)
        .eq('id', job.id)
        .eq('company_id', job.company_id);
      if (updJobErr) {
        report.errors.push({ step: 'update_job_urls', job_id: job.id, error: updJobErr.message });
      } else {
        report.updated_jobs.push({
          job_id: job.id,
          company_id: job.company_id,
          brand_kit_id: job.brand_kit_id,
          title: job.title,
          fields_updated: Object.keys(patch),
        });
      }
    } else {
      report.updated_jobs.push({
        job_id: job.id,
        company_id: job.company_id,
        brand_kit_id: job.brand_kit_id,
        title: job.title,
        fields_updated: Object.keys(patch),
      });
    }
  }

  report.summary.logos_migrated = report.migrated_logos.length;
  report.summary.assets_migrated = report.migrated_assets.length;
  report.summary.brand_kits_updated = report.updated_brand_kits.length;
  report.summary.jobs_updated = report.updated_jobs.length;
  report.summary.unassigned_preserved = report.unassigned.length;
  report.summary.errors = report.errors.length;

  const outText = JSON.stringify(report, null, 2);
  if (REPORT_OUT) {
    fs.writeFileSync(REPORT_OUT, outText, 'utf8');
  }
  console.log(outText);
  if (report.errors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('FATAL:', err?.message || err);
  process.exit(1);
});
