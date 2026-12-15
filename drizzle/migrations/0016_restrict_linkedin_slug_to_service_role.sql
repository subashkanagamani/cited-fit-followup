REVOKE ALL ON FUNCTION public.linkedin_slug(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.linkedin_slug(text) TO service_role;