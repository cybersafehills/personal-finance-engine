-- The three new MTN templates require independent carrier/owner approval.
-- Preserve the existing published directory menu while holding the fixed
-- amount and recipient-bearing templates. This is independent of SMS.
create function public.set_phone_utility_release(p_enabled boolean)
returns void language plpgsql set search_path = '' as $$
declare self_id uuid;
begin
  if p_enabled is null then raise exception 'invalid_release_control'; end if;
  select id into self_id from public.service_codes where slug='mtn-airtime-self';
  if p_enabled then
    update public.service_codes set ussd_template='*182*2*1*1*1*{amount}#',accepts_parameters=true,version=version+1 where id=self_id;
    insert into public.service_code_parameters(service_code_id,key,label_en,kind,required,position,format_regex,format_hint_en)
      values(self_id,'amount','Amount (RWF)','amount',true,0,'^[1-9][0-9]{1,6}$','Whole RWF amount, no decimals') on conflict(service_code_id,key) do nothing;
    delete from public.service_code_steps where service_code_id=self_id;
    insert into public.service_code_steps(service_code_id,position,instruction_en) values
      (self_id,0,'On the phone with your MTN SIM, dial the code with your amount, then press call.'),
      (self_id,1,'Confirm with your MoMo PIN on your phone. OneLedger never asks for it.');
    update public.service_codes set state='published' where slug in ('mtn-airtime-other','mtn-electricity') and state='temporarily_unavailable';
  else
    update public.service_codes set ussd_template='*182*2*1#',accepts_parameters=false,version=version+1 where id=self_id;
    delete from public.service_code_parameters where service_code_id=self_id and key='amount';
    delete from public.service_code_steps where service_code_id=self_id;
    update public.service_codes set state='temporarily_unavailable' where slug in ('mtn-airtime-other','mtn-electricity') and state='published';
  end if;
end $$;
revoke all on function public.set_phone_utility_release(boolean) from public,anon,authenticated;
grant execute on function public.set_phone_utility_release(boolean) to service_role;
select public.set_phone_utility_release(false);
