import {it,expect} from 'vitest';
import {deliverySettingsSchema,deliveryHtml} from '@/lib/report-delivery';
const config={enabled:true,recipients:['owner@example.com'],frequency:'weekly',hour:9,weekday:1,timezone:'Asia/Kolkata',digest:true};
it('requires explicit recipients for enabled delivery and limits to ten',()=>{
 expect(deliverySettingsSchema.safeParse({...config,recipients:[]}).success).toBe(false);
 expect(deliverySettingsSchema.safeParse({...config,recipients:Array.from({length:11},(_,i)=>`owner${i}@example.com`)}).success).toBe(false);
 expect(deliverySettingsSchema.safeParse(config).success).toBe(true);
});
it('rejects unknown timezones and invalid schedule hours',()=>{
 expect(deliverySettingsSchema.safeParse({...config,timezone:'Not/A_Timezone'}).success).toBe(false);
 expect(deliverySettingsSchema.safeParse({...config,hour:24}).success).toBe(false);
});
it('escapes untrusted snapshot fields and preserves estimate units',()=>{
 const html=deliveryHtml({client_name:'<script>bad</script>',sequence_sent:3,estimated_micros:1500000});
 expect(html).not.toContain('<script>');expect(html).toContain('1.50');
});