-- BestiePT: "Delete account" in Settings (Apple requires it). Paste into Supabase > SQL Editor > New query, then click Run.
-- Safe to run more than once. Running it deletes nothing: it only lets a signed-in person delete their own account.
-- Everything saved under the account (recipes, meals, plan, weights, friends, reminders) goes with it.
-- Called with really = false first ("is this set up?"), so the app never removes photos and then finds it can't finish.
create or replace function public.delete_my_account(really boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if really then delete from auth.users where id = auth.uid(); end if;
end;
$$;
revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;
