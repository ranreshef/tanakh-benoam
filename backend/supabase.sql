-- תנ"ך בנועם – שמירת ההתקדמות בענן (Supabase / Postgres)
--
-- מה נשמר: לכל תלמידה – קוד אישי, שם פרטי, ולכל פרק: האם סיימה וכמה כוכבים.
-- הגישה מהאתר היא רק דרך הפונקציות שבסוף הקובץ. אין גישה ישירה לטבלאות (RLS בלי הרשאות).
-- אפשר להריץ את הקובץ שוב ושוב בלי נזק.

create table if not exists public.tb_students (
  code      text primary key,
  uid       text not null,
  name      text not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists public.tb_progress (
  code       text not null references public.tb_students(code) on delete cascade,
  book       text not null,
  chapter    int  not null,
  done       boolean not null default false,
  stars      int,
  done_at    timestamptz,
  updated_at timestamptz not null default now(),
  primary key (code, book, chapter)
);

create table if not exists public.tb_settings (
  key   text primary key,
  value text not null
);

create table if not exists public.tb_fails (
  at timestamptz not null default now()
);

alter table public.tb_students enable row level security;
alter table public.tb_progress enable row level security;
alter table public.tb_settings enable row level security;
alter table public.tb_fails    enable row level security;

-- ההתקדמות של תלמידה אחת, בצורה שהאתר מבין: { "kings": { "3": {"d":true,"s":2}, ... }, ... }
create or replace function public.tb_state_(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(book, chapters), '{}'::jsonb)
  from (
    select book, jsonb_object_agg(chapter::text, jsonb_build_object('d', done, 's', stars)) as chapters
    from tb_progress where code = p_code group by book
  ) t;
$$;

-- הרשמה ושמירה: האתר שולח את כל מה שידוע לו על התלמידה, השרת מאחד עם מה ששמור ומחזיר את התמונה המלאה.
-- איחוד = פרק שסומן פעם נשאר מסומן, ומספר הכוכבים הוא הגבוה מבין השניים.
create or replace function public.tb_sync(p_code text, p_uid text, p_name text, p_set_name boolean, p_state jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g')), 40);
  s tb_students%rowtype;
  b record; c record;
  v_ch int; v_stars int; v_done boolean;
begin
  if char_length(v_code) < 3 or char_length(v_code) > 30 or v_code ~ '[[:cntrl:]<>"'']'
     or p_uid is null or char_length(p_uid) < 8 or char_length(p_uid) > 64
     or length(coalesce(p_state, '{}'::jsonb)::text) > 30000 then
    return jsonb_build_object('ok', false, 'error', 'bad_request');
  end if;

  select * into s from tb_students where code = v_code;
  if found then
    if s.uid <> p_uid then
      return jsonb_build_object('ok', false, 'conflict', true);
    end if;
    update tb_students
      set last_seen = now(),
          name = case when coalesce(p_set_name, false) and v_name <> '' then v_name else name end
      where code = v_code;
  else
    if v_name = '' then return jsonb_build_object('ok', false, 'error', 'bad_request'); end if;
    if (select count(*) from tb_students) >= 3000 then
      return jsonb_build_object('ok', false, 'error', 'full');
    end if;
    insert into tb_students (code, uid, name) values (v_code, p_uid, v_name);
  end if;

  if jsonb_typeof(p_state) = 'object' then
    for b in select key, value from jsonb_each(p_state) loop
      continue when b.key !~ '^[a-z0-9]{2,12}$' or jsonb_typeof(b.value) <> 'object';
      for c in select key, value from jsonb_each(b.value) loop
        continue when c.key !~ '^[0-9]{1,3}$' or jsonb_typeof(c.value) <> 'object';
        v_ch := c.key::int;
        continue when v_ch < 1 or v_ch > 200;
        v_done := coalesce((c.value ->> 'd') = 'true', false);
        v_stars := case when (c.value ->> 's') ~ '^[0-3]$' then (c.value ->> 's')::int else null end;
        continue when not v_done and v_stars is null;
        insert into tb_progress (code, book, chapter, done, stars, done_at)
          values (v_code, b.key, v_ch, v_done, v_stars, case when v_done then now() end)
        on conflict (code, book, chapter) do update set
          done = tb_progress.done or excluded.done,
          stars = case when tb_progress.stars is null then excluded.stars
                       when excluded.stars is null then tb_progress.stars
                       else greatest(tb_progress.stars, excluded.stars) end,
          done_at = coalesce(tb_progress.done_at, excluded.done_at),
          updated_at = now();
      end loop;
    end loop;
  end if;

  return jsonb_build_object('ok', true,
    'name', (select name from tb_students where code = v_code),
    'books', tb_state_(v_code));
end $$;

-- המשך ממכשיר אחר: מקלידים את הקוד האישי ומקבלים את השם ואת ההתקדמות
-- ניסיונות שגויים של קוד אישי (כדי שאי אפשר יהיה לנחש קודים של תלמידות).
-- נשמר רק טביעה מעורבלת של הכתובת, והשורות נמחקות אחרי יום.
create table if not exists public.tb_code_fails (at timestamptz not null default now(), who text not null default 'all');
alter table public.tb_code_fails enable row level security;
create index if not exists tb_code_fails_at on public.tb_code_fails(at);

-- טעינה לפי קוד אישי. אחרי 30 קודים שגויים בשעה מאותה כתובת (או 300 בסך הכול) – נעילה לשעה.
create or replace function public.tb_load(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  s tb_students%rowtype;
  h json; v_ip text; v_who text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  v_ip := coalesce(nullif(h->>'cf-connecting-ip', ''), nullif(btrim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''));
  v_who := case when v_ip is null then 'all' else md5('tb:' || v_ip) end;
  if (v_ip is not null and (select count(*) from tb_code_fails where at > now() - interval '1 hour' and who = v_who) >= 30)
     or (select count(*) from tb_code_fails where at > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('ok', false, 'locked', true);
  end if;
  select * into s from tb_students where code = v_code;
  if not found then
    delete from tb_code_fails where at < now() - interval '1 day';
    insert into tb_code_fails(who) values (v_who);
    return jsonb_build_object('ok', false);
  end if;
  update tb_students set last_seen = now() where code = v_code;
  return jsonb_build_object('ok', true, 'name', s.name, 'uid', s.uid, 'books', tb_state_(v_code));
end $$;

-- בדיקת קוד המורה (הקוד עצמו שמור רק בטבלה tb_settings, לא בקוד האתר).
-- אחרי 200 ניסיונות שגויים בשעה – נעילה לשעה, כדי שאי אפשר יהיה לנחש אותו.
create or replace function public.tb_teacher_ok_(p_teacher text) returns text
language plpgsql security definer set search_path = public as $$
begin
  delete from tb_fails where at < now() - interval '1 day';
  if (select count(*) from tb_fails where at > now() - interval '1 hour') >= 200 then
    return 'locked';
  end if;
  if p_teacher is not null and p_teacher = (select value from tb_settings where key = 'teacher_code') then
    return 'ok';
  end if;
  insert into tb_fails default values;
  return 'no';
end $$;

-- עמוד המורה: כל התלמידות וההתקדמות שלהן
create or replace function public.tb_teacher(p_teacher text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v text := tb_teacher_ok_(p_teacher);
begin
  if v <> 'ok' then return jsonb_build_object('ok', false, 'locked', v = 'locked'); end if;
  return jsonb_build_object('ok', true, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
      'code', s.code, 'name', s.name, 'joined', s.joined_at, 'seen', s.last_seen,
      'books', tb_state_(s.code)) order by s.name, s.code)
    from tb_students s), '[]'::jsonb));
end $$;

-- עמוד המורה: מחיקת תלמידה (השם וההתקדמות שלה) מהענן
create or replace function public.tb_teacher_remove(p_teacher text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v text := tb_teacher_ok_(p_teacher);
begin
  if v <> 'ok' then return jsonb_build_object('ok', false, 'locked', v = 'locked'); end if;
  delete from tb_students where code = btrim(coalesce(p_code, ''));
  return jsonb_build_object('ok', true, 'removed', found);
end $$;

revoke all on function public.tb_state_(text) from public, anon, authenticated;
revoke all on function public.tb_teacher_ok_(text) from public, anon, authenticated;
revoke all on function public.tb_sync(text, text, text, boolean, jsonb) from public;
revoke all on function public.tb_load(text) from public;
revoke all on function public.tb_teacher(text) from public;
revoke all on function public.tb_teacher_remove(text, text) from public;
grant execute on function public.tb_sync(text, text, text, boolean, jsonb) to anon, authenticated;
grant execute on function public.tb_load(text) to anon, authenticated;
grant execute on function public.tb_teacher(text) to anon, authenticated;
grant execute on function public.tb_teacher_remove(text, text) to anon, authenticated;
