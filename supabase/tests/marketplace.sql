begin;
do $$
declare
  hotel uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  day date := (now() at time zone 'Asia/Kolkata')::date+12;
  result jsonb;
begin
  if has_function_privilege('anon','public.atithi_marketplace(text,date,date,text,text[])','execute') or
    has_function_privilege('authenticated','public.atithi_marketplace(text,date,date,text,text[])','execute') then
    raise exception 'Direct search RPC exposed'; end if;
  insert into atithi_private.properties(id,slug,name,locality,state,status,registration)
    values(hotel,'sample-lodge','Sample Lodge','Pine Lane','Assam','published',
      '{"city":"Sample Town","district":"Example","kind":"Lodge","phone":"9999999999","facilities":["Parking"]}'),
      (gen_random_uuid(),'sample-draft','Sample Draft','Pine Lane','Assam','draft','{}'),
      (gen_random_uuid(),'sample-paused','Sample Paused','Pine Lane','Assam','paused','{}');
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category,hotel,'Double',true,20);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,category,'101','Double',2,1500),(hotel,category,'102','Triple',3,2000);
  result := public.atithi_marketplace('sample',null,null,null,array['sample-lodge','sample-paused']);
  if jsonb_array_length(result->'recent')<>1 or result::text like '%Draft%' or result::text like '%Paused%'
    or not (result->'suggestions' @> '[{"label":"Sample Town, Example, Assam"}]') then raise exception 'Directory leak %',result; end if;
  result := public.atithi_marketplace('Sample Town, Example, Assam',day,day+2);
  if jsonb_array_length(result)<>1 or jsonb_array_length(result->0->'candidates')<>2 or result::text like '%9999999999%'
    or not (result->0->'candidates' @> '[{"total":"3000.00"},{"total":"4000.00"}]') then raise exception 'Invalid marketplace candidates %',result; end if;
  if jsonb_array_length(public.atithi_marketplace('PINE lane',day,day+2))<>1 or
    jsonb_array_length(public.atithi_marketplace('sample lodge',day,day+2))<>1 or
    public.atithi_marketplace('Sample',day,day+2,'sample-paused')<>'[]' then
    -- Ranking can differ between names and locations.
    raise exception 'Wrong destination scope'; end if;
  begin
    perform public.atithi_marketplace('Sample',day,day);
    raise exception 'Invalid dates accepted';
  exception when sqlstate 'PT400' then null; end;
end;
$$;
rollback;
