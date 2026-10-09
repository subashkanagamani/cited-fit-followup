alter table public.automations add column action_type text not null default 'create_task', add column action_value text not null default '';
alter table public.segments add column rule_field text not null default 'lifecycle_stage', add column rule_op text not null default 'equals', add column rule_value text not null default '';

grant insert, update, delete on public.user_roles to authenticated;
create policy "owner manages roles" on public.user_roles for all to authenticated
  using (public.has_role(auth.uid(),'owner')) with check (public.has_role(auth.uid(),'owner'));

create or replace function public.run_automations(_trigger text, _contact_id uuid, _deal_id uuid, _owner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  for a in select * from public.automations where is_active and trigger_type = _trigger loop
    if a.action_type = 'create_task' then
      insert into public.tasks(title, contact_id, deal_id, owner_id, assignee_id, due_at)
      values (coalesce(nullif(a.action_value,''), a.name), _contact_id, _deal_id, coalesce(_owner, a.owner_id), coalesce(_owner, a.owner_id), now() + interval '1 day');
    elsif a.action_type = 'add_tag' and _contact_id is not null and a.action_value <> '' then
      update public.contacts set tags = array(select distinct unnest(tags || array[a.action_value])) where id = _contact_id;
    elsif a.action_type = 'set_lifecycle' and _contact_id is not null and a.action_value <> '' then
      update public.contacts set lifecycle_stage = a.action_value where id = _contact_id;
    end if;
    update public.automations set run_count = run_count + 1, last_run_at = now() where id = a.id;
    insert into public.activities(entity_type, entity_id, kind, summary, owner_id)
    values (case when _deal_id is not null then 'deal' else 'contact' end, coalesce(_deal_id,_contact_id), 'automation', 'Automation ran: ' || a.name, a.owner_id);
  end loop;
end $$;
revoke execute on function public.run_automations(text,uuid,uuid,uuid) from public, anon, authenticated;

create or replace function public.contacts_automation_trg() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.run_automations('contact_created', new.id, null, new.owner_id); return null; end $$;
create trigger contacts_automation after insert on public.contacts for each row execute function public.contacts_automation_trg();

create or replace function public.deals_automation_trg() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform public.run_automations('deal_created', new.contact_id, new.id, new.owner_id);
  elsif new.status = 'won' and old.status is distinct from 'won' then perform public.run_automations('deal_won', new.contact_id, new.id, new.owner_id);
  elsif new.stage is distinct from old.stage then perform public.run_automations('deal_stage_changed', new.contact_id, new.id, new.owner_id);
  end if;
  return null;
end $$;
create trigger deals_automation after insert or update on public.deals for each row execute function public.deals_automation_trg();