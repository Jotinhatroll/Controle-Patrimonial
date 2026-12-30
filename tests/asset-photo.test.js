import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import {
  PHOTO_BUCKET,
  photoPath,
  readPhoto,
  savePhoto,
  preparePhoto,
} from "../src/lib/assetPhoto.js";

const id = (n) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
test("Fotos: caminho por UUID, leitura privada, substituição e erros", async () => {
  const asset = id(11);
  assert.equal(photoPath(asset), asset + "/foto.jpg");
  assert.throws(() => photoPath("../foto.jpg"), /inválido/);
  const photo = new Blob(["exemplo"], { type: "image/jpeg" });
  const calls = [];
  let files = [];
  let fail = false;
  const client = {
    storage: {
      from: (bucket) => {
        assert.equal(bucket, PHOTO_BUCKET);
        return {
          list: async (folder) => {
            assert.equal(folder, asset);
            return { data: files };
          },
          download: async (path, opts, req) => {
            assert.equal(path, photoPath(asset));
            assert.equal(req.cache, "no-store");
            return fail ? { error: new Error("negado") } : { data: photo };
          },
          upload: async (path, data, opts) => {
            calls.push({ path, data, opts });
            return fail ? { error: new Error("negado") } : { data: { path } };
          },
        };
      },
    },
  };
  assert.equal(await readPhoto(client, asset), null);
  files = [{ name: "foto.jpg" }];
  assert.equal(await readPhoto(client, asset), photo);
  await savePhoto(client, asset, photo);
  assert.equal(calls[0].opts.upsert, true);
  assert.equal(calls[0].opts.cacheControl, "0");
  assert.equal(calls[0].path, photoPath(asset));
  await assert.rejects(
    savePhoto(client, asset, new Blob(["x"], { type: "image/png" })),
    /inválida/,
  );
  await assert.rejects(
    savePhoto(
      client,
      asset,
      new Blob([new Uint8Array(750001)], { type: "image/jpeg" }),
    ),
    /limite/,
  );
  await assert.rejects(
    preparePhoto(new Blob(["x"], { type: "image/svg+xml" })),
    /Selecione/,
  );
  fail = true;
  await assert.rejects(readPhoto(client, asset), /negado/);
  await assert.rejects(savePhoto(client, asset, photo), /negado/);
});

test("Fotos: RLS mantém Praça e Marista isoladas, somente gestão envia ou substitui", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
    create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text references storage.buckets(id),name text,owner_id text,owner uuid,version text default '1', primary key(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema auth,public,storage to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;
    grant select,insert,update,delete on storage.objects to authenticated,anon;
    -- Pretend an unrelated broad policy exists: restrictive photo policies must still isolate data.
    create policy "legacy broad" on storage.objects for all to authenticated,anon using(true) with check(true);`);
  for (const f of [
    "bootstrap_secure.sql",
    "migrations/20261222_user_deletion.sql",
    "migrations/20261222_user_review_notifications.sql",
    "migrations/20261222_work_role_enum.sql",
    "migrations/20261222_work_permissions_transfers.sql",
    "migrations/20261230133109_inventory_stock_counts.sql",
    "migrations/20261230150000_maintenance_workflow.sql",
    "migrations/20261230153000_equipment_photos.sql",
  ])
    await db.exec(
      readFileSync(new URL("../supabase/" + f, import.meta.url), "utf8"),
    );
  const [admin, praca, marista, supply, reader, unapproved, jp, jm, ep, em] = [
    1, 2, 3, 4, 5, 6, 11, 12, 21, 22,
  ].map(id);
  const login = async (u) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [u]);
    await db.exec("set role authenticated");
  };
  await db.exec(
    "insert into private.bootstrap_admin(email) values('admin@example.test')",
  );
  for (const [i, u] of [
    admin,
    praca,
    marista,
    supply,
    reader,
    unapproved,
  ].entries())
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [u, i === 0 ? "admin@example.test" : `u${i}@example.test`],
    );
  await db.query(
    "insert into public.jobs(id,code,name) values($1,'PRACA','PRAÇA'),($2,'MARISTA','MARISTA')",
    [jp, jm],
  );
  await db.query(
    "insert into public.equipment(id,name,current_job_id,status) values($1,'A',$3,'disponivel'),($2,'B',$4,'disponivel')",
    [ep, em, jp, jm],
  );
  assert.equal(
    (
      await db.query(
        "select public,file_size_limit,allowed_mime_types from storage.buckets where id=$1",
        [PHOTO_BUCKET],
      )
    ).rows[0].public,
    false,
  );
  await login(admin);
  for (const [u, r] of [
    [praca, "obra_praca"],
    [marista, "obra_marista"],
    [supply, "suprimentos"],
    [reader, "consulta"],
  ])
    await db.query("select public.set_user_access($1,$2,true)", [u, r]);
  const upload = (a, v = "1") =>
    db.query(
      "insert into storage.objects(bucket_id,name,version) values($1,$2,$3) on conflict(bucket_id,name) do update set version=excluded.version",
      [PHOTO_BUCKET, photoPath(a), v],
    );
  await upload(ep);
  await upload(em);
  await assert.rejects(upload(id(99)), /row-level security/);
  await login(supply);
  await upload(ep, "2");
  assert.equal(
    (
      await db.query("select version from storage.objects where name=$1", [
        photoPath(ep),
      ])
    ).rows[0].version,
    "2",
  );
  for (const [u, allowed] of [
    [praca, [ep]],
    [marista, [em]],
    [reader, [ep, em]],
    [unapproved, []],
  ]) {
    await login(u);
    const rows = (
      await db.query(
        "select name from storage.objects where bucket_id=$1 order by name",
        [PHOTO_BUCKET],
      )
    ).rows;
    assert.deepEqual(
      rows.map((x) => x.name),
      allowed.map(photoPath),
    );
    await assert.rejects(upload(ep, "3"), /row-level security/);
  }
  await db.exec("reset role; set role anon");
  assert.equal(
    (
      await db.query("select * from storage.objects where bucket_id=$1", [
        PHOTO_BUCKET,
      ])
    ).rows.length,
    0,
  );
  await assert.rejects(upload(ep), /row-level security/);
  await login(admin);
  assert.equal(
    (
      await db.query(
        "delete from storage.objects where bucket_id=$1 returning name",
        [PHOTO_BUCKET],
      )
    ).rows.length,
    0,
  );
  await db.exec("reset role");
  await db.query("update public.equipment set current_job_id=$1 where id=$2", [
    jm,
    ep,
  ]);
  await login(praca);
  assert.equal(
    (
      await db.query("select name from storage.objects where bucket_id=$1", [
        PHOTO_BUCKET,
      ])
    ).rows.length,
    0,
  );
  await login(marista);
  assert.equal(
    (
      await db.query("select name from storage.objects where bucket_id=$1", [
        PHOTO_BUCKET,
      ])
    ).rows.length,
    2,
  );
});

test("Foto: conversão reduz dimensões e grava JPEG sem metadados da câmera", async () => {
  const oldImage = globalThis.Image;
  const oldDocument = globalThis.document;
  const oldCreate = URL.createObjectURL;
  const oldRevoke = URL.revokeObjectURL;
  let revoked = false;
  let canvas;
  let renders = 0;
  try {
    globalThis.Image = class {
      naturalWidth = 4000;
      naturalHeight = 3000;
      async decode() {}
    };
    URL.createObjectURL = () => "blob:fixture";
    URL.revokeObjectURL = (url) => {
      assert.equal(url, "blob:fixture");
      revoked = true;
    };
    globalThis.document = {
      createElement: (tag) => {
        assert.equal(tag, "canvas");
        canvas = {
          getContext: () => ({ fillRect() {}, drawImage() {} }),
          toBlob: (cb, type) => {
            renders++;
            cb(
              new Blob([new Uint8Array(renders === 1 ? 800000 : 200000)], {
                type,
              }),
            );
          },
        };
        return canvas;
      },
    };
    const result = await preparePhoto(
      new Blob(["test"], { type: "image/png" }),
    );
    assert.equal(result.type, "image/jpeg");
    assert.equal(result.size, 200000);
    assert.equal(canvas.width, 1600);
    assert.equal(canvas.height, 1200);
    assert.equal(renders, 2);
    assert.ok(revoked);
  } finally {
    globalThis.Image = oldImage;
    globalThis.document = oldDocument;
    URL.createObjectURL = oldCreate;
    URL.revokeObjectURL = oldRevoke;
  }
});
