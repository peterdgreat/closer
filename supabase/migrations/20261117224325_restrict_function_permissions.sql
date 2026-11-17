-- Restrict direct function calls to the roles used by Closer.
revoke execute on function public.accept_invite(text) from public, anon;
revoke execute on function public.can_edit_moment(uuid) from public, anon;
revoke execute on function public.create_family_with_child(text, text, date) from public, anon;
revoke execute on function public.is_family_member(uuid) from public, anon;
revoke execute on function public.is_family_parent(uuid) from public, anon;
revoke execute on function public.is_moment_creator(uuid) from public, anon;
revoke execute on function public.moment_family_id(uuid) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- Invite previews are intentionally readable before sign-in.
grant execute on function public.preview_invite(text) to anon, authenticated;

alter function public.set_updated_at() set search_path = '';
alter function public.prevent_last_parent_removal() set search_path = '';
alter function public.assert_media_key_matches_family() set search_path = '';
alter function public.assert_child_image_key_matches_family() set search_path = '';
alter function public.assert_profiles_avatar_key_scoped() set search_path = '';
alter function public.assert_moment_occurred_at_valid() set search_path = '';
alter function public.assert_child_dob_not_before_moments() set search_path = '';
