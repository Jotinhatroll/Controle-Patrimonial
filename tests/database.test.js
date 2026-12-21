import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const sql = (path) =>
  readFileSync(new URL("../supabase/" + path, import.meta.url), "utf8");
const ids = {
  admin: "00000000-0000-0000-0000-000000000001",
  supply: "00000000-0000-0000-0000-000000000002",
  obra: "00000000-0000-0000-0000-000000000003",
  read: "00000000-0000-0000-0000-000000000004",
  inactive: "00000000-0000-0000-0000-000000000005",
  outsider: "00000000-0000-0000-0000-000000000006",
};
const job = "10000000-0000-0000-0000-000000000001";
const destination = "10000000-0000-0000-0000-000000000002";
const asset = "20000000-0000-0000-0000-000000000001";
const grouped = "20000000-0000-0000-0000-000000000002";
const retired = "20000000-0000-0000-0000-000000000003";
const role = async (db, id) => {
  await db.exec("reset role;");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated;");
};
const count = async (db, table) =>
  (await db.query("select count(*)::integer as n from public." + table)).rows[0]
    .n;

test("migração v6.1: permissões RLS, solicitações, movimentações e conferências no PostgreSQL local", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid$$;
  grant usage on schema auth,public to authenticated,anon;
  grant execute on function auth.uid() to authenticated,anon;
 `);
  await db.exec(sql("schema.sql"));
  for (const f of [
    "20261217_equipment_registration_and_movements.sql",
    "20261221_equipment_details.sql",
    "20261221_asset_audits.sql",
  ])
    await db.exec(sql("migrations/" + f));
  // Reproduce standard client table privileges before tightening them.
  await db.exec(
    "grant select,insert,update,delete on all tables in schema public to authenticated,anon;",
  );
  const migration = sql("migrations/20261221_v6_1_reliability.sql");
  await db.exec(migration);
  await db.exec(migration); // safely repeatable
  for (const id of Object.values(ids))
    await db.query("insert into auth.users values ($1)", [id]);
  for (const [key, appRole] of [
    ["admin", "admin"],
    ["supply", "suprimentos"],
    ["obra", "obra"],
    ["read", "consulta"],
    ["inactive", "obra"],
  ]) {
    await db.query(
      "insert into public.profiles(id,full_name,role,active) values($1,$2,$3,$4)",
      [ids[key], key, appRole, key !== "inactive"],
    );
  }
  await db.query(
    "insert into public.jobs(id,code,name) values($1,'A','Obra A'),($2,'B','Obra B')",
    [job, destination],
  );
  await db.query(
    "insert into public.equipment(id,asset_tag,name,current_job_id,details,status) values($1,'001','Bem',$4,'{}','disponivel'),($2,null,'Agrupado',$4,'{\"quantidade\":4}','disponivel'),($3,'003','Baixado',$4,'{}','baixado')",
    [asset, grouped, retired, job],
  );
  await t.test(
    "sem perfil ou com perfil inativo, não lê patrimônio",
    async () => {
      for (const id of [ids.inactive, ids.outsider]) {
        await role(db, id);
        assert.equal(await count(db, "equipment"), 0);
      }
    },
  );
  await t.test(
    "Suprimentos não pode promover usuário; admin pode",
    async () => {
      await role(db, ids.supply);
      const denied = await db.query(
        "update public.profiles set role='admin' where id=$1 returning id",
        [ids.supply],
      );
      assert.equal(denied.rows.length, 0);
      await role(db, ids.admin);
      assert.equal(
        (
          await db.query(
            "update public.profiles set full_name='Equipe' where id=$1 returning id",
            [ids.supply],
          )
        ).rows.length,
        1,
      );
    },
  );
  let requestId;
  await t.test(
    "obra abre solicitação normal, mas não insere decisão falsa nem aprova",
    async () => {
      await role(db, ids.obra);
      await assert.rejects(
        db.query(
          "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description,status) values($1,$2,$3,'X','aprovada')",
          [asset, job, ids.obra],
        ),
        /row-level security/,
      );
      await assert.rejects(
        db.query(
          "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description) values($1,$2,$3,'X')",
          [grouped, job, ids.obra],
        ),
        /row-level security/,
      );
      requestId = (
        await db.query(
          "insert into public.maintenance_requests(equipment_id,job_id,requested_by,description) values($1,$2,$3,'Revisão') returning id",
          [asset, job, ids.obra],
        )
      ).rows[0].id;
      assert.equal(
        (
          await db.query(
            "update public.maintenance_requests set status='aprovada' where id=$1 returning id",
            [requestId],
          )
        ).rows.length,
        0,
      );
      await role(db, ids.supply);
      assert.equal(
        (
          await db.query(
            "update public.maintenance_requests set status='aprovada' where id=$1 returning status,reviewed_by",
            [requestId],
          )
        ).rows[0].reviewed_by,
        ids.supply,
      );
    },
  );
  let auditId;
  await t.test(
    "conferência atômica e controlada pelo perfil, com fotografia e bloqueio de encerramento",
    async () => {
      await role(db, ids.read);
      await assert.rejects(
        db.query("select public.start_asset_audit('Obra A',null)"),
        /sem permissão/,
      );
      await role(db, ids.obra);
      await assert.rejects(
        db.query("select public.start_asset_audit('Inexistente',null)"),
        /Não há bens/,
      );
      assert.equal(await count(db, "asset_audits"), 0);
      auditId = (
        await db.query(
          "select public.start_asset_audit('Obra A','Teste') as id",
        )
      ).rows[0].id;
      assert.equal(await count(db, "asset_audits"), 1);
      const rows = (
        await db.query(
          "select * from public.asset_audit_items where audit_id=$1",
          [auditId],
        )
      ).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].equipment_id, asset);
      await db.query(
        "update public.asset_audit_items set status='encontrado',notes='ok' where id=$1",
        [rows[0].id],
      );
      assert.equal(
        (
          await db.query(
            "select checked_by from public.asset_audit_items where id=$1",
            [rows[0].id],
          )
        ).rows[0].checked_by,
        ids.obra,
      );
      await db.query(
        "update public.asset_audits set status='concluida' where id=$1",
        [auditId],
      );
      await assert.rejects(
        db.query(
          "update public.asset_audit_items set notes='alterado' where id=$1",
          [rows[0].id],
        ),
        /concluída/,
      );
      await assert.rejects(
        db.query(
          "update public.asset_audits set status='em_andamento' where id=$1",
          [auditId],
        ),
        /concluída/,
      );
      await role(db, ids.read);
      assert.equal(await count(db, "asset_audits"), 0);
      await role(db, ids.supply);
      assert.equal(await count(db, "asset_audits"), 1);
    },
  );
  await t.test(
    "movimentações por RPC somente, registro e situação consistentes",
    async () => {
      await role(db, ids.obra);
      await assert.rejects(
        db.query(
          "select public.record_equipment_movement($1,$2,'Transferência','em_obra',null)",
          [asset, destination],
        ),
        /Somente Suprimentos/,
      );
      await role(db, ids.supply);
      await assert.rejects(
        db.query("update public.equipment set status='baixado' where id=$1", [
          asset,
        ]),
        /permission denied/,
      );
      await assert.rejects(
        db.query(
          "insert into public.equipment_movements(equipment_id) values($1)",
          [asset],
        ),
        /permission denied/,
      );
      await assert.rejects(
        db.query(
          "select public.record_equipment_movement($1,$2,'Transferência','em_obra',null)",
          [grouped, destination],
        ),
        /agrupados/,
      );
      await db.query(
        "select public.record_equipment_movement($1,$2,'Transferência','em_obra','Teste')",
        [asset, destination],
      );
      const result = (
        await db.query(
          "select current_job_id,status from public.equipment where id=$1",
          [asset],
        )
      ).rows[0];
      assert.deepEqual(result, {
        current_job_id: destination,
        status: "em_obra",
      });
      assert.equal(await count(db, "equipment_movements"), 1);
      assert.equal(await count(db, "audit_log"), 1);
      await assert.rejects(
        db.query(
          "select public.record_equipment_movement($1,null,'Baixa','baixado',null)",
          [asset],
        ),
        /motivo/,
      );
      await db.query(
        "select public.record_equipment_movement($1,null,'Baixa','baixado','Descarte autorizado')",
        [asset],
      );
      await assert.rejects(
        db.query(
          "select public.record_equipment_movement($1,$2,'Devolução','disponivel',null)",
          [asset, job],
        ),
        /baixados/,
      );
      assert.equal(await count(db, "equipment_movements"), 2);
    },
  );
});
