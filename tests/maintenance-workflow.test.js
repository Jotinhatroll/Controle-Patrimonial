import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { localMaintenanceTransition } from "../src/lib/maintenance.js";
const id = (n) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
test("Manutenção: escopo, aprovação, envio, retorno e custo em transação", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
 create table storage.objects(owner_id text,owner uuid);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`);
  for (const f of [
    "bootstrap_secure.sql",
    "migrations/20261222_user_deletion.sql",
    "migrations/20261222_user_review_notifications.sql",
    "migrations/20261222_work_role_enum.sql",
    "migrations/20261222_work_permissions_transfers.sql",
    "migrations/20261230133109_inventory_stock_counts.sql",
  ])
    await db.exec(
      readFileSync(new URL("../supabase/" + f, import.meta.url), "utf8"),
    );
  const [admin, praca, marista, supply, reader, jp, jm, ep, em, old] = [
    1, 2, 3, 4, 5, 11, 12, 21, 22, 23,
  ].map(id);
  const login = async (u) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [u]);
    await db.exec("set role authenticated");
  };
  await db.exec(
    "insert into private.bootstrap_admin(email) values('admin@example.test')",
  );
  for (const [i, u] of [admin, praca, marista, supply, reader].entries())
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [u, i === 0 ? "admin@example.test" : `u${i}@example.test`],
    );
  await db.query(
    "insert into public.jobs(id,code,name) values($1,'PRACA','PRAÇA'),($2,'MARISTA','MARISTA')",
    [jp, jm],
  );
  await db.query(
    "insert into public.equipment(id,name,current_job_id,status) values($1,'Exemplo A',$4,'em_obra'),($2,'Exemplo B',$5,'disponivel'),($3,'Histórico',$4,'disponivel')",
    [ep, em, old, jp, jm],
  );
  const legacy = (
    await db.query(
      "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description,status,completed_at) values($1,$2,$3,'Histórico','concluida',now()) returning id",
      [old, jp, admin],
    )
  ).rows[0].id;
  await db.query(
    "insert into public.maintenance_records(equipment_id,request_id,description,cost) values($1,$2,'Histórico',10)",
    [old, legacy],
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/20261230150000_maintenance_workflow.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await login(admin);
  for (const [u, r] of [
    [praca, "obra_praca"],
    [marista, "obra_marista"],
    [supply, "suprimentos"],
    [reader, "consulta"],
  ])
    await db.query("select public.set_user_access($1,$2,true)", [u, r]);
  const request = (a, j, u) =>
    db.query(
      "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description) values($1,$2,$3,'Reparo') returning id",
      [a, j, u],
    );
  const advance = (
    r,
    action,
    supplier = null,
    cost = null,
    date = null,
    note = null,
  ) =>
    db.query("select public.advance_maintenance($1,$2,$3,$4,$5,$6)", [
      r,
      action,
      supplier,
      cost,
      date,
      note,
    ]);
  const state = async (r) =>
    (
      await db.query(
        "select status,actual_cost,cost_record_id,start_movement_id,return_movement_id from public.maintenance_requests where id=$1",
        [r],
      )
    ).rows[0];
  await login(praca);
  await assert.rejects(request(em, jm, praca), /obra autorizada/);
  await assert.rejects(
    db.query(
      "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description,supplier) values($1,$2,$3,'Reparo','falso')",
      [ep, jp, praca],
    ),
    /aguardando/,
  );
  const r = (await request(ep, jp, praca)).rows[0].id;
  await assert.rejects(request(ep, jp, praca), /pendente/);
  await assert.rejects(advance(r, "approve"), /Somente Suprimentos/);
  await login(marista);
  assert.equal(
    (
      await db.query("select id from public.maintenance_requests where id=$1", [
        r,
      ])
    ).rows.length,
    0,
  );
  await login(reader);
  await assert.rejects(request(em, jm, reader), /obra autorizada/);
  await login(supply);
  await assert.rejects(
    db.query(
      "update public.maintenance_requests set status='aprovada' where id=$1",
      [r],
    ),
    /permission denied/,
  );
  await assert.rejects(
    advance(r, "start", "Fornecedor", 30, "2099-01-01"),
    /aprovada/,
  );
  await assert.rejects(
    db.query(
      "select public.record_equipment_movement($1,$2,'Transferência','em_obra',null)",
      [ep, jp],
    ),
    /destino diferente/,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.equipment_movements where equipment_id=$1",
        [ep],
      )
    ).rows[0].n,
    0,
  );
  await advance(r, "approve", null, null, null, "Autorizado");
  await assert.rejects(advance(r, "approve"), /analisada/);
  await assert.rejects(
    advance(r, "start", "Fornecedor", -1, "2099-01-01"),
    /custo previsto/,
  );
  assert.equal((await state(r)).status, "aprovada");
  await advance(r, "start", "Fornecedor fictício", 30, "2099-01-01", "Envio");
  assert.equal((await state(r)).status, "em_execucao");
  assert.equal(
    (await db.query("select status from public.equipment where id=$1", [ep]))
      .rows[0].status,
    "em_manutencao",
  );
  await assert.rejects(
    db.query(
      "select public.record_equipment_movement($1,$2,'Transferência','em_obra',null)",
      [ep, jm],
    ),
    /conclua o fluxo/,
  );
  await assert.rejects(
    advance(r, "start", "Fornecedor", 30, "2099-01-01"),
    /aprovada/,
  );
  await assert.rejects(advance(r, "complete", null, 42, null, ""), /descrição/);
  // Simulate inactive destination: return and all financial/state writes must roll back.
  await db.exec("reset role");
  await db.query("update public.jobs set active=false where id=$1", [jp]);
  await login(supply);
  await assert.rejects(
    advance(r, "complete", null, 42, null, "Serviço realizado"),
    /destino inválida/i,
  );
  assert.equal((await state(r)).status, "em_execucao");
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.maintenance_records where request_id=$1",
        [r],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.equipment_movements where equipment_id=$1",
        [ep],
      )
    ).rows[0].n,
    1,
  );
  await db.exec("reset role");
  await db.query("update public.jobs set active=true where id=$1", [jp]);
  await login(supply);
  await advance(r, "complete", null, 42, null, "Serviço realizado");
  const finished = await state(r);
  assert.equal(finished.status, "concluida");
  assert.ok(finished.return_movement_id);
  assert.ok(finished.cost_record_id);
  assert.equal(Number(finished.actual_cost), 42);
  assert.deepEqual(
    (
      await db.query(
        "select status,current_job_id from public.equipment where id=$1",
        [ep],
      )
    ).rows,
    [{ status: "disponivel", current_job_id: jp }],
  );
  assert.deepEqual(
    (
      await db.query(
        "select cost::int as cost from public.maintenance_records where request_id=$1",
        [r],
      )
    ).rows,
    [{ cost: 42 }],
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.equipment_movements where equipment_id=$1",
        [ep],
      )
    ).rows[0].n,
    2,
  );
  await assert.rejects(
    advance(r, "complete", null, 42, null, "Repetido"),
    /já concluída/,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.maintenance_records where request_id=$1",
        [r],
      )
    ).rows[0].n,
    1,
  );
  await assert.rejects(
    db.query(
      "insert into public.maintenance_records(equipment_id,request_id,description,cost) values($1,$2,'Duplicado',42)",
      [ep, r],
    ),
    /row-level security/,
  );
  assert.equal(
    (
      await db.query(
        "update public.maintenance_records set cost=99 where request_id=$1 returning id",
        [r],
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query(
        "delete from public.maintenance_records where request_id=$1 returning id",
        [r],
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.maintenance_records where request_id=$1",
        [legacy],
      )
    ).rows[0].n,
    1,
  );
  const r2 = (await request(em, jm, supply)).rows[0].id;
  await advance(r2, "reject", null, null, null, "Não necessário");
  await assert.rejects(
    advance(r2, "start", "Fornecedor", 0, "2099-01-01"),
    /aprovada/,
  );
  const r3 = (await request(em, jm, supply)).rows[0].id;
  await advance(r3, "approve");
  await advance(r3, "start", "Fornecedor", 0, "2099-01-01");
  await advance(r3, "complete", null, 0, null, "Reparo");
  assert.equal(
    (await db.query("select status from public.equipment where id=$1", [em]))
      .rows[0].status,
    "disponivel",
  );
  await db.exec("reset role");
  await db.exec("set role anon");
  await assert.rejects(advance(r, "approve"), /permission denied/);
});
test("Demo: fluxo inteiro e deduplicação de custo", () => {
  let s = {
    requests: [{ id: "r", equipmentId: "a", status: "Aguardando suprimentos" }],
    items: [
      {
        id: "a",
        nome: "Exemplo",
        obra: "Local fictício",
        status: "Disponível",
      },
    ],
    movements: [],
    records: [],
  };
  const change = (action, data = {}) =>
    (s = localMaintenanceTransition(s, "r", action, data));
  assert.throws(() =>
    change("start", { supplier: "A", cost: 3, expectedReturn: "2099-01-01" }),
  );
  change("approve");
  change("start", { supplier: "A", cost: 3, expectedReturn: "2099-01-01" });
  assert.equal(s.items[0].status, "Em manutenção");
  change("complete", { cost: 5, notes: "Reparo" });
  assert.equal(s.items[0].status, "Disponível");
  assert.equal(s.records[0].cost, 5);
  assert.equal(s.movements.length, 2);
  assert.throws(() => change("complete", { cost: 5, notes: "Reparo" }));
  assert.equal(s.records.length, 1);
});

test("consulta de manutenções identifica a obra de origem explicitamente", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /jobs:jobs!maintenance_requests_job_id_fkey\(name\)/);
  assert.doesNotMatch(
    app,
    /equipment\(name, asset_tag, serial_number\), jobs\(name\)/,
  );
});
