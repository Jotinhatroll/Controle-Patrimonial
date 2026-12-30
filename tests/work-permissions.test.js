import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
test("Praça e Marista isoladas; manutenção e transferência mediante aprovação", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
  create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
  create table storage.objects(owner_id text,owner uuid);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth,public to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`);
  for (const file of [
    "bootstrap_secure.sql",
    "migrations/20261222_user_deletion.sql",
    "migrations/20261222_user_review_notifications.sql",
    "migrations/20261222_work_role_enum.sql",
    "migrations/20261222_work_permissions_transfers.sql",
    "migrations/20261230133109_inventory_stock_counts.sql",
  ])
    await db.exec(
      readFileSync(new URL("../supabase/" + file, import.meta.url), "utf8"),
    );
  const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
  const [
    admin,
    praca,
    marista,
    supply,
    reader,
    legacy,
    jp,
    jm,
    ep,
    em,
    blocked,
    grouped,
  ] = [1, 2, 3, 4, 5, 6, 11, 12, 21, 22, 23, 24].map(id);
  const login = async (user) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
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
    legacy,
  ].entries())
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [u, i === 0 ? "admin@example.test" : `user${i}@example.test`],
    );
  await db.query(
    "insert into public.jobs(id,code,name) values($1,'PRACA','PRAÇA'),($2,'MARISTA','MARISTA')",
    [jp, jm],
  );
  await db.query(
    "insert into public.equipment(id,name,current_job_id,status,details) values($1,'Praça A',$5,'em_obra','{}'),($2,'Marista A',$6,'em_obra','{}'),($3,'Manutenção',$5,'em_manutencao','{}'),($4,'Agrupado',$5,'em_obra','{\"quantidade\":4}')",
    [ep, em, blocked, grouped, jp, jm],
  );
  await db.query(
    "insert into public.inventory_stock_counts(job_id,product,total_quantity,counted_quantity) values ($1,'Exemplo A',null,2),($2,'Exemplo B',5,4)",
    [jp, jm],
  );
  await db.exec("set role anon");
  await assert.rejects(
    db.query("select * from public.inventory_stock_counts"),
    /permission denied/,
  );
  await login(admin);
  for (const [u, r] of [
    [praca, "obra_praca"],
    [marista, "obra_marista"],
    [supply, "suprimentos"],
    [reader, "consulta"],
  ])
    await db.query("select public.set_user_access($1,$2,true)", [u, r]);
  await assert.rejects(
    db.query("select public.set_user_access($1,'obra',true)", [legacy]),
    /perfil válido/i,
  );
  await db.exec("reset role");
  await db.query(
    "update public.profiles set active=true,role='obra' where id=$1",
    [legacy],
  );
  for (const [u, allowed] of [
    [praca, [ep, blocked, grouped]],
    [marista, [em]],
    [legacy, []],
    [reader, [ep, em, blocked, grouped]],
    [supply, [ep, em, blocked, grouped]],
    [admin, [ep, em, blocked, grouped]],
  ]) {
    await login(u);
    const jobs = (
      await db.query(
        "select job_id from public.inventory_stock_counts order by job_id",
      )
    ).rows.map((x) => x.job_id);
    assert.deepEqual(
      jobs,
      u === praca ? [jp] : u === marista ? [jm] : u === legacy ? [] : [jp, jm],
    );
    await assert.rejects(
      db.query("update public.inventory_stock_counts set counted_quantity = 0"),
      /permission denied/,
    );

    assert.deepEqual(
      (await db.query("select id from public.equipment order by id")).rows.map(
        (x) => x.id,
      ),
      [...allowed].sort(),
    );
  }
  await login(praca);
  assert.deepEqual(
    (await db.query("select code from public.jobs")).rows.map((x) => x.code),
    ["PRACA"],
  );
  const maintain = (asset, job) =>
    db.query(
      "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description) values($1,$2,$3,'Reparo')",
      [asset, job, praca],
    );
  await maintain(ep, jp);
  await assert.rejects(maintain(em, jm), /row-level security/i);
  await assert.rejects(maintain(ep, jm), /row-level security/i);
  await assert.rejects(
    db.query("select public.start_asset_audit('PRAÇA',null)"),
    /permissão/,
  );
  await assert.rejects(
    db.query(
      "select public.record_equipment_movement($1,$2,'Transferência','em_obra',null)",
      [ep, jm],
    ),
    /Somente Suprimentos/,
  );
  await assert.rejects(
    db.query("select public.request_work_transfer($1,'MARISTA','Mudança')", [
      em,
    ]),
    /sua obra/,
  );
  await assert.rejects(
    db.query("select public.request_work_transfer($1,'PRACA','Mudança')", [ep]),
    /Destino inválido/,
  );
  for (const a of [blocked, grouped])
    await assert.rejects(
      db.query("select public.request_work_transfer($1,'MARISTA','Mudança')", [
        a,
      ]),
      /disponível/,
    );
  const tr = (
    await db.query(
      "select public.request_work_transfer($1,'MARISTA','Necessidade') id",
      [ep],
    )
  ).rows[0].id;
  assert.equal(
    (await db.query("select count(*)::int n from public.transfer_requests"))
      .rows[0].n,
    1,
  );
  await assert.rejects(
    db.query("select public.request_work_transfer($1,'MARISTA','Duplicada')", [
      ep,
    ]),
    /pendente/,
  );
  await assert.rejects(
    db.query("select public.review_work_transfer($1,true)", [tr]),
    /Somente Suprimentos/,
  );
  await assert.rejects(
    db.query(
      "update public.transfer_requests set status='approved' where id=$1",
      [tr],
    ),
    /permission denied/,
  );
  assert.equal(
    (
      await db.query(
        "select current_job_id from public.equipment where id=$1",
        [ep],
      )
    ).rows[0].current_job_id,
    jp,
  );
  await login(marista);
  assert.equal(
    (await db.query("select count(*)::int n from public.transfer_requests"))
      .rows[0].n,
    0,
  );
  await login(supply);
  await db.query("select public.review_work_transfer($1,true)", [tr]);
  await assert.rejects(
    db.query("select public.review_work_transfer($1,true)", [tr]),
    /já decidida/,
  );
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment_movements"))
      .rows[0].n,
    1,
  );
  await login(praca);
  assert.equal(
    (await db.query("select id from public.equipment where id=$1", [ep])).rows
      .length,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select status from public.transfer_requests where id=$1",
        [tr],
      )
    ).rows[0].status,
    "approved",
  );
  await login(marista);
  assert.equal(
    (await db.query("select id from public.equipment where id=$1", [ep])).rows
      .length,
    1,
  );
  const back = (
    await db.query(
      "select public.request_work_transfer($1,'PRACA','Retorno') id",
      [ep],
    )
  ).rows[0].id;
  await login(admin);
  await db.query("select public.review_work_transfer($1,false)", [back]);
  assert.equal(
    (
      await db.query(
        "select current_job_id from public.equipment where id=$1",
        [ep],
      )
    ).rows[0].current_job_id,
    jm,
  );
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment_movements"))
      .rows[0].n,
    1,
  );
  await db.exec("reset role;set role anon");
  await assert.rejects(
    db.query("select * from public.transfer_requests"),
    /permission denied/,
  );
});
