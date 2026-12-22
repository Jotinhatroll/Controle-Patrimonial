import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

test("exclusão: administrador, confirmação de acesso, revogação e preservação de histórico", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create schema storage;
    create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
    create table auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade);
    create table storage.objects(owner_id text,owner uuid);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,public to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;
  `);
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  await db.exec(read("../supabase/bootstrap_secure.sql"));
  const a = "00000000-0000-0000-0000-000000000001";
  const b = "00000000-0000-0000-0000-000000000002";
  const c = "00000000-0000-0000-0000-000000000003";
  const d = "00000000-0000-0000-0000-000000000004";
  // Seed a real-style database before applying the upgrade.
  await db.exec(
    "insert into private.bootstrap_admin(email) values ('admin@example.test')",
  );
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,'admin@example.test',now(),'{\"full_name\":\"Administrador\"}'),($2,'other@example.test',now(),'{\"full_name\":\"Operador\"}')",
    [a, b],
  );
  const login = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("set role authenticated");
  };
  await login(a);
  await db.query("select public.set_user_access($1,'suprimentos',true)", [b]);
  await db.exec("reset role");
  await db.query(
    "insert into public.equipment(name,created_by,responsible_profile_id) values('Bem de teste',$1,$1);",
    [b],
  );
  await db.query("insert into auth.sessions(user_id) values($1)", [b]);
  await db.exec(read("../supabase/migrations/20261222_user_deletion.sql"));

  await login(b);
  await assert.rejects(
    db.query("select public.delete_user_account($1)", [a]),
    /Acesso restrito/,
  );
  await login(a);
  await assert.rejects(
    db.query("select public.delete_user_account($1)", [a]),
    /própria conta/,
  );
  assert.equal(
    (await db.query("select count(*)::int n from public.list_user_profiles()"))
      .rows[0].n,
    2,
  );

  // Storage ownership blocks the action without any partial account removal.
  await db.exec("reset role");
  await db.query("insert into storage.objects(owner_id) values($1)", [b]);
  await login(a);
  await assert.rejects(
    db.query("select public.delete_user_account($1)", [b]),
    /arquivos vinculados/,
  );
  await db.exec("reset role;delete from storage.objects");
  await login(a);
  await db.query("select public.delete_user_account($1)", [b]);
  assert.equal(
    (await db.query("select count(*)::int n from public.list_user_profiles()"))
      .rows[0].n,
    1,
  );
  await assert.rejects(
    db.query("select public.set_user_access($1,'admin',true)", [b]),
    /excluído/,
  );
  await db.exec("reset role");
  const result = (
    await db.query(
      `select
    (select count(*)::int from auth.users where id=$1) as auth_users,
    (select count(*)::int from auth.sessions where user_id=$1) as sessions,
    (select count(*)::int from public.equipment where created_by=$1 and responsible_profile_id=$1) as equipment,
    (select count(*)::int from public.audit_log where action='profile_deleted' and record_id=$1) as audit,
    (select count(*)::int from public.profiles where id=$1 and auth_user_id is null and deleted_at is not null and email is null and not active) as archived`,
      [b],
    )
  ).rows[0];
  assert.deepEqual(result, {
    auth_users: 0,
    sessions: 0,
    equipment: 1,
    audit: 1,
    archived: 1,
  });

  // Simulate an old, unexpired JWT. RLS blocks all company data.
  await login(b);
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment")).rows[0].n,
    0,
  );
  assert.equal(
    (await db.query("select count(*)::int n from public.profiles")).rows[0].n,
    0,
  );
  await assert.rejects(
    db.query("select public.delete_user_account($1)", [a]),
    /Acesso restrito/,
  );
  await db.exec("reset role;set role anon");
  await assert.rejects(
    db.query("select public.delete_user_account($1)", [a]),
    /permission denied/,
  );

  // Same email can register again, but never inherits the deleted account's access.
  await db.exec("reset role");
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'other@example.test',now())",
    [c],
  );
  await login(c);
  assert.equal(
    (await db.query("select active from public.profiles where id=$1", [c]))
      .rows[0].active,
    false,
  );
  assert.equal(
    (await db.query("select count(*)::int n from public.equipment")).rows[0].n,
    0,
  );

  // Even if another administrator deletes the initial administrator, bootstrap
  // remains consumed: re-registering that email cannot reclaim admin privileges.
  await login(a);
  await db.query("select public.set_user_access($1,'admin',true)", [c]);
  await login(c);
  await db.query("select public.delete_user_account($1)", [a]);
  await db.exec("reset role");
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'admin@example.test',now())",
    [d],
  );
  await login(d);
  assert.deepEqual(
    (await db.query("select role,active from public.profiles where id=$1", [d]))
      .rows[0],
    { role: "consulta", active: false },
  );
});
