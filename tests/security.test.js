import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
test("bootstrap seguro: confirmação, administrador exclusivo, aprovação e bloqueio", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`,
  );
  await db.exec(
    readFileSync(
      new URL("../supabase/bootstrap_secure.sql", import.meta.url),
      "utf8",
    ),
  );
  const a = "00000000-0000-0000-0000-000000000001",
    b = "00000000-0000-0000-0000-000000000002";
  const login = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("set role authenticated");
  };
  await db.exec(
    "insert into private.bootstrap_admin(email) values ('admin@example.test'); insert into public.equipment(name) values ('Bem de teste');",
  );
  await db.query(
    "insert into auth.users(id,email,raw_user_meta_data) values($1,'admin@example.test','{\"role\":\"admin\"}'),($2,'other@example.test','{\"role\":\"admin\"}')",
    [a, b],
  );
  assert.equal(
    (await db.query("select count(*)::int n from public.profiles where active"))
      .rows[0].n,
    0,
  );
  await db.query(
    "update auth.users set email_confirmed_at=now() where id=$1 or id=$2",
    [a, b],
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.profiles where active and role='admin'",
      )
    ).rows[0].n,
    1,
  );
  await login(b);
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment")).rows[0].n,
    0,
  );
  await assert.rejects(
    db.query("select * from public.list_user_profiles()"),
    /Acesso restrito/,
  );
  await assert.rejects(
    db.query("update public.profiles set role='admin',active=true"),
    /permission denied/,
  );
  await login(a);
  assert.equal(
    (await db.query("select count(*)::int n from public.list_user_profiles()"))
      .rows[0].n,
    2,
  );
  await assert.rejects(
    db.query("select public.set_user_access($1,'consulta',false)", [a]),
    /próprio acesso/,
  );
  await db.query("select public.set_user_access($1,'obra',true)", [b]);
  await login(b);
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment")).rows[0].n,
    1,
  );
  await assert.rejects(
    db.query("select public.set_user_access($1,'admin',true)", [b]),
    /Acesso restrito/,
  );
  await login(a);
  await db.query("select public.set_user_access($1,'obra',false)", [b]);
  await login(b);
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment")).rows[0].n,
    0,
  );
  await db.exec("reset role;set role anon");
  await assert.rejects(
    db.query("select * from public.equipment"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select * from private.bootstrap_admin"),
    /permission denied/,
  );
});
