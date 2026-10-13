CREATE OR REPLACE FUNCTION public.outreach_audit_trg()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN IF TG_OP='UPDATE' THEN INSERT INTO public.activities(entity_type,entity_id,kind,summary,owner_id,workspace_id) VALUES('outreach',NEW.id,'audit',TG_TABLE_NAME||' updated',auth.uid(),NEW.workspace_id); END IF; RETURN NEW; END $function$;