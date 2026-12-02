-- ORBITAL schema. Run once in Supabase > SQL Editor.
create table profiles(id uuid primary key references auth.users on delete cascade,
  username text unique not null check(username ~ '^[a-z0-9_]{3,20}$'),
  display_name text, avatar_url text, status text default 'offline', created_at timestamptz default now());
create table conversations(id uuid primary key default gen_random_uuid(), direct_key text unique,
  created_at timestamptz default now(), updated_at timestamptz default now());
create table conversation_members(conversation_id uuid references conversations on delete cascade,
  user_id uuid references profiles on delete cascade, joined_at timestamptz default now(),
  primary key(conversation_id,user_id));
create index on conversation_members(user_id);
create table messages(id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations on delete cascade,
  sender_id uuid not null references profiles on delete cascade,
  content text not null check(char_length(content) between 1 and 2000),
  background_type text not null default 'none' check(background_type in ('none','solid','gradient','image')),
  background_value text check(char_length(background_value)<=600),
  created_at timestamptz default now(), updated_at timestamptz default now());
create index on messages(conversation_id,created_at desc);
create table message_reactions(id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  emoji text not null check(char_length(emoji)<=16), created_at timestamptz default now(),
  unique(message_id,user_id,emoji));

create function is_member(cid uuid) returns boolean language sql security definer stable set search_path=public as
$$ select exists(select 1 from conversation_members where conversation_id=cid and user_id=auth.uid()) $$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles(id,username,display_name)
  values(new.id,lower(new.raw_user_meta_data->>'username'),new.raw_user_meta_data->>'username'); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function handle_new_user();

-- Opens (or creates) the single direct conversation between caller and another user.
create function open_direct(other uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare k text; cid uuid;
begin
  if other=auth.uid() or not exists(select 1 from profiles where id=other) then raise exception 'invalid user'; end if;
  k:=least(auth.uid()::text,other::text)||':'||greatest(auth.uid()::text,other::text);
  select id into cid from conversations where direct_key=k;
  if cid is null then
    insert into conversations(direct_key) values(k) returning id into cid;
    insert into conversation_members(conversation_id,user_id) values(cid,auth.uid()),(cid,other);
  end if; return cid;
end $$;

create function touch_conv() returns trigger language plpgsql security definer set search_path=public as $$
begin update conversations set updated_at=now() where id=new.conversation_id; return new; end $$;
create trigger msg_touch after insert on messages for each row execute function touch_conv();

alter table profiles enable row level security;
alter table conversations enable row level security;
alter table conversation_members enable row level security;
alter table messages enable row level security;
alter table message_reactions enable row level security;

create policy "profiles read" on profiles for select to authenticated using(true);
create policy "profiles update own" on profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy "conv read" on conversations for select to authenticated using(is_member(id));
create policy "members read" on conversation_members for select to authenticated using(is_member(conversation_id));
create policy "msg read" on messages for select to authenticated using(is_member(conversation_id));
create policy "msg send" on messages for insert to authenticated with check(sender_id=auth.uid() and is_member(conversation_id));
create policy "msg edit own" on messages for update to authenticated using(sender_id=auth.uid()) with check(sender_id=auth.uid());
create policy "msg delete own" on messages for delete to authenticated using(sender_id=auth.uid());
create policy "react read" on message_reactions for select to authenticated
  using(exists(select 1 from messages m where m.id=message_id and is_member(m.conversation_id)));
create policy "react add" on message_reactions for insert to authenticated
  with check(user_id=auth.uid() and exists(select 1 from messages m where m.id=message_id and is_member(m.conversation_id)));
create policy "react delete own" on message_reactions for delete to authenticated using(user_id=auth.uid());

alter publication supabase_realtime add table messages, message_reactions;

-- Storage: 2 MB, images only. Public read (unguessable UUID file names), write only inside own folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('avatars','avatars',true,2097152,'{image/png,image/jpeg,image/webp}'),
 ('message-backgrounds','message-backgrounds',true,2097152,'{image/png,image/jpeg,image/webp}');
create policy "orbital upload own folder" on storage.objects for insert to authenticated
  with check(bucket_id in ('avatars','message-backgrounds') and (storage.foldername(name))[1]=auth.uid()::text);
create policy "orbital delete own folder" on storage.objects for delete to authenticated
  using(bucket_id in ('avatars','message-backgrounds') and (storage.foldername(name))[1]=auth.uid()::text);
