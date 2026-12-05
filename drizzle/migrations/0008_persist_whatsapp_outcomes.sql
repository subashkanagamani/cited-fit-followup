ALTER POLICY reply_templates_insert ON public.reply_templates WITH CHECK (owner_id = (select auth.uid()));
ALTER POLICY reply_templates_delete ON public.reply_templates USING (owner_id = (select auth.uid()) OR (select public.is_manager((select auth.uid()))));
CREATE TABLE public.whatsapp_conversation_outcomes (
 workspace_id uuid NOT NULL REFERENCES public.saas_workspaces(id),
 address text NOT NULL,
 contact_id uuid NOT NULL REFERENCES public.contacts(id),
 classification text NOT NULL CHECK (classification IN ('interested','not_interested','booked')),
 message_id uuid NOT NULL REFERENCES public.whatsapp_messages(id),
 reviewed_by uuid NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (workspace_id,address)
);
GRANT SELECT ON public.whatsapp_conversation_outcomes TO authenticated;
GRANT ALL ON public.whatsapp_conversation_outcomes TO service_role;
ALTER TABLE public.whatsapp_conversation_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY outcomes_read ON public.whatsapp_conversation_outcomes FOR SELECT TO authenticated USING (workspace_id=(select public.current_workspace_id()) AND public.is_saas_workspace_member(workspace_id));
CREATE INDEX whatsapp_outcomes_contact_idx ON public.whatsapp_conversation_outcomes(contact_id);
CREATE INDEX whatsapp_outcomes_message_idx ON public.whatsapp_conversation_outcomes(message_id);
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR UPDATE OR DELETE ON public.whatsapp_conversation_outcomes FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();
CREATE OR REPLACE FUNCTION public.mark_whatsapp_outcome(_contact uuid,_address text,_message uuid,_outcome text,_revision timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w uuid:=public.current_workspace_id(); m public.whatsapp_messages; old public.whatsapp_conversation_outcomes; p public.lead_pipeline; s text;
BEGIN
 IF auth.uid() IS NULL OR coalesce(public.workspace_role(w),'') NOT IN ('owner','admin','member') THEN RAISE EXCEPTION 'Workspace editing permission required'; END IF;
 IF _outcome NOT IN ('interested','not_interested','booked') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('lead-pipeline:'||_contact::text,0));
 SELECT * INTO m FROM public.whatsapp_messages WHERE workspace_id=w AND address=_address ORDER BY created_at DESC,id DESC LIMIT 1;
 IF m.id IS NULL OR m.id<>_message OR m.contact_id IS DISTINCT FROM _contact OR NOT EXISTS(SELECT 1 FROM public.contacts WHERE id=_contact AND workspace_id=w) THEN RAISE EXCEPTION 'Conversation changed; reload before reviewing'; END IF;
 SELECT * INTO old FROM public.whatsapp_conversation_outcomes WHERE workspace_id=w AND address=_address FOR UPDATE;
 IF old.reviewed_at IS DISTINCT FROM _revision THEN RAISE EXCEPTION 'Outcome changed; reload before reviewing'; END IF;
 INSERT INTO public.whatsapp_conversation_outcomes(workspace_id,address,contact_id,classification,message_id,reviewed_by) VALUES(w,_address,_contact,_outcome,_message,auth.uid()) ON CONFLICT(workspace_id,address) DO UPDATE SET classification=excluded.classification,message_id=excluded.message_id,reviewed_by=excluded.reviewed_by,reviewed_at=now();
 s:=CASE _outcome WHEN 'interested' THEN 'hot' WHEN 'booked' THEN 'demo' ELSE 'lost' END;
 SELECT * INTO p FROM public.lead_pipeline WHERE contact_id=_contact FOR UPDATE;
 INSERT INTO public.lead_pipeline(contact_id,workspace_id,stage,revision) VALUES(_contact,w,s,1) ON CONFLICT(contact_id) DO UPDATE SET stage=excluded.stage,revision=lead_pipeline.revision+1,updated_at=now();
 INSERT INTO public.lead_pipeline_history(contact_id,workspace_id,actor_id,kind,stage,details) VALUES(_contact,w,auth.uid(),'inbox_review',s,jsonb_build_object('previous_stage',coalesce(p.stage,'new'),'channel','whatsapp'));
END $$;
REVOKE ALL ON FUNCTION public.mark_whatsapp_outcome(uuid,text,uuid,text,timestamptz) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.mark_whatsapp_outcome(uuid,text,uuid,text,timestamptz) TO authenticated,service_role;