import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

test("avisos de cadastro: confirmação, fila privada, envio simulado e decisão administrativa", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`
    create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;
    create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
    create table storage.objects(owner_id text,owner uuid);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,public to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;
    create schema net;create schema vault;create schema cron;
    create table vault.decrypted_secrets(name text primary key,decrypted_secret text);
    create table net._http_response(id bigint,status_code integer);
    create table net.http_request_queue(id bigint generated always as identity primary key,url text,headers jsonb,body jsonb);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$
      insert into net.http_request_queue(url,headers,body) values(url,headers,body) returning id $$;
    create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
  `);
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  for (const file of [
    "../supabase/bootstrap_secure.sql",
    "../supabase/migrations/20261222_user_deletion.sql",
  ])
    await db.exec(read(file));
  const a = "00000000-0000-0000-0000-000000000001",
    b = "00000000-0000-0000-0000-000000000002",
    c = "00000000-0000-0000-0000-000000000003";
  await db.exec(
    "insert into private.bootstrap_admin(email) values('admin@example.test')",
  );
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'admin@example.test',now())",
    [a],
  );
  await db.exec(
    read("../supabase/migrations/20261222_user_review_notifications.sql"),
  );
  await db.exec(
    read("../supabase/migrations/20261222_user_review_resend.sql").replace(
      /^create extension if not exists pg_(net|cron);$/gm,
      "",
    ),
  );

  await db.exec(
    read("../supabase/migrations/20261222_user_review_test_email.sql"),
  );

  await db.exec(
    read("../supabase/migrations/20261222_manual_registration_notice.sql"),
  );

  const login = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("set role authenticated");
  };
  await db.query(
    "insert into auth.users(id,email) values($1,'new@example.test')",
    [b],
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from private.registration_notifications",
      )
    ).rows[0].n,
    0,
  );
  await db.query("update auth.users set email_confirmed_at=now() where id=$1", [
    b,
  ]);
  await db.query("update auth.users set email_confirmed_at=now() where id=$1", [
    b,
  ]);
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from private.registration_notifications",
      )
    ).rows[0].n,
    1,
  );
  await db.exec("select private.process_registration_notifications()");
  assert.equal(
    (await db.query("select count(*)::int n from net.http_request_queue"))
      .rows[0].n,
    1,
  );
  await login(b);
  await assert.rejects(
    db.query("select public.registration_email_status()"),
    /Acesso restrito/,
  );
  await assert.rejects(
    db.query("select * from private.registration_notifications"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select private.process_registration_notifications()"),
    /permission denied/,
  );
  await login(a);
  const status = (await db.query("select public.registration_email_status() s"))
    .rows[0].s;
  assert.equal(status.configured, false);
  assert.equal(status.pending, 1);
  await db.exec("reset role");
  const queued = (
    await db.query("select url,body,headers from net.http_request_queue")
  ).rows;
  assert.equal(queued.length, 1);
  assert.match(queued[0].url, /functions\/v1\/registration-notifications$/);
  assert.deepEqual(Object.keys(queued[0].body), ["token"]);
  assert.deepEqual(queued[0].headers, { "Content-Type": "application/json" });
  const token = queued[0].body.token;
  await login(b);
  await assert.rejects(
    db.query("select public.claim_registration_dispatch($1,true)", [token]),
    /permission denied/,
  );
  await db.exec("reset role;set role service_role");
  const noKey = (
    await db.query("select public.claim_registration_dispatch($1,false) r", [
      token,
    ])
  ).rows[0].r;
  assert.equal(noKey.valid, true);
  assert.equal(noKey.items.length, 0);
  assert.equal(
    (
      await db.query("select public.claim_registration_dispatch($1,true) r", [
        token,
      ])
    ).rows[0].r.valid,
    false,
  );
  await db.exec(
    "reset role;update private.registration_email_settings set checked_at=now()-interval '11 minutes';select private.process_registration_notifications()",
  );
  const token2 = (
    await db.query(
      "select body->>'token' token from net.http_request_queue order by id desc limit 1",
    )
  ).rows[0].token;
  await db.exec("set role service_role");
  const claim = (
    await db.query("select public.claim_registration_dispatch($1,true) r", [
      token2,
    ])
  ).rows[0].r;
  assert.deepEqual(claim.items, [
    { profile_id: b, recipient: "admin@example.test" },
  ]);
  assert.equal(
    (
      await db.query("select public.claim_registration_dispatch($1,true) r", [
        token2,
      ])
    ).rows[0].r.valid,
    false,
  );
  await db.query("select public.complete_registration_delivery($1,$2,200)", [
    token2,
    b,
  ]);
  await login(a);
  assert.equal(
    (await db.query("select public.registration_email_status() s")).rows[0].s
      .sent,
    1,
  );
  await db.query("select public.set_user_access($1,'consulta',false)", [b]);
  assert.equal(
    (
      await db.query(
        "select review_status from public.list_user_profiles() where id=$1",
        [b],
      )
    ).rows[0].review_status,
    "rejected",
  );
  await db.exec("reset role");
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'second@example.test',now())",
    [c],
  );
  await login(a);
  await db.query("select public.set_user_access($1,'consulta',true)", [c]);
  await db.exec(
    "reset role;select private.process_registration_notifications()",
  );
  assert.equal(
    (await db.query("select count(*)::int n from net.http_request_queue"))
      .rows[0].n,
    2,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from private.registration_notifications where cancelled_at is not null",
      )
    ).rows[0].n,
    1,
  );
  await login(a);
  await assert.rejects(
    db.query("select private.request_registration_email_test()"),
    /permission denied/,
  );
  await db.exec("reset role; select private.request_registration_email_test()");
  const testToken = (
    await db.query(
      "select body->>'token' token from net.http_request_queue order by id desc limit 1",
    )
  ).rows[0].token;
  await assert.rejects(
    db.query("select private.request_registration_email_test()"),
    /dois minutos/,
  );
  await db.exec("set role service_role");
  const testClaim = (
    await db.query("select public.claim_registration_dispatch($1,true) r", [
      testToken,
    ])
  ).rows[0].r;
  assert.deepEqual(testClaim.items, [
    { profile_id: testToken, recipient: "admin@example.test", is_test: true },
  ]);
  assert.equal(
    (
      await db.query("select public.claim_registration_dispatch($1,true) r", [
        testToken,
      ])
    ).rows[0].r.valid,
    false,
  );
  await db.query("select public.complete_registration_delivery($1,$1,200)", [
    testToken,
  ]);
  await db.exec("reset role");
  assert.equal(
    (
      await db.query(
        "select last_test_status from private.registration_email_settings",
      )
    ).rows[0].last_test_status,
    200,
  );
  assert.equal(
    (await db.query("select count(*)::int n from auth.users")).rows[0].n,
    3,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from private.registration_notifications where sent_at is not null",
      )
    ).rows[0].n,
    1,
  );

  // Manual delivery is independent of the automatic queue, even after automatic
  // provider acceptance, and is available only for confirmed pending accounts.
  const d = "00000000-0000-0000-0000-000000000004";
  await db.query(
    "insert into auth.users(id,email) values($1,'manual@example.test')",
    [d],
  );
  await login(a);
  await assert.rejects(
    db.query("select public.request_manual_registration_notice($1)", [d]),
    /confirmados e pendentes/,
  );
  await db.exec("reset role");
  await db.query("update auth.users set email_confirmed_at=now() where id=$1", [
    d,
  ]);
  const before = (
    await db.query(
      "select * from private.registration_notifications order by profile_id",
    )
  ).rows;
  await login(d);
  await assert.rejects(
    db.query("select public.request_manual_registration_notice($1)", [d]),
    /Acesso restrito/,
  );
  await assert.rejects(
    db.query("select * from private.manual_registration_notices"),
    /permission denied/,
  );
  await login(a);
  const requestId = (
    await db.query("select public.request_manual_registration_notice($1) id", [
      d,
    ])
  ).rows[0].id;
  assert.equal(
    (
      await db.query(
        "select public.manual_registration_notice_status($1) status",
        [requestId],
      )
    ).rows[0].status,
    "queued",
  );
  await assert.rejects(
    db.query("select public.request_manual_registration_notice($1)", [d]),
    /Aguarde dois minutos/,
  );
  await assert.rejects(
    db.query("select public.request_manual_registration_notice($1)", [c]),
    /confirmados e pendentes/,
  );
  await db.exec("reset role");
  const dispatch = (
    await db.query(
      "select url,body from net.http_request_queue order by id desc limit 1",
    )
  ).rows[0];
  assert.match(dispatch.url, /functions\/v1\/manual-registration-notice$/);
  assert.deepEqual(Object.keys(dispatch.body), ["token"]);
  assert.notEqual(dispatch.body.token, requestId);
  await login(d);
  await assert.rejects(
    db.query("select public.manual_registration_notice_status($1)", [
      requestId,
    ]),
    /Acesso restrito/,
  );
  await assert.rejects(
    db.query("select public.claim_manual_registration_notice($1)", [
      dispatch.body.token,
    ]),
    /permission denied/,
  );
  await db.exec("reset role;set role service_role");
  assert.deepEqual(
    (
      await db.query(
        "select public.claim_manual_registration_notice($1) claim",
        [dispatch.body.token],
      )
    ).rows[0].claim,
    { valid: true, request_id: requestId, recipient: "admin@example.test" },
  );
  assert.equal(
    (
      await db.query(
        "select public.claim_manual_registration_notice($1) claim",
        [dispatch.body.token],
      )
    ).rows[0].claim.valid,
    false,
  );
  await db.query("select public.complete_manual_registration_notice($1,200)", [
    dispatch.body.token,
  ]);
  await db.query("select public.complete_manual_registration_notice($1,500)", [
    dispatch.body.token,
  ]);
  await login(a);
  assert.equal(
    (
      await db.query(
        "select public.manual_registration_notice_status($1) status",
        [requestId],
      )
    ).rows[0].status,
    "accepted",
  );
  await db.exec("reset role");
  assert.deepEqual(
    (
      await db.query(
        "select * from private.registration_notifications order by profile_id",
      )
    ).rows,
    before,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.audit_log where action in ('manual_registration_notice_requested','manual_registration_notice_completed')",
      )
    ).rows[0].n,
    2,
  );
});
