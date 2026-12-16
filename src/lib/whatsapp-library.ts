// Ready-made WhatsApp templates (the "Library"): a starting point the team edits, then submits to Meta for review.
// Variables are {{1}}, {{2}} … in order; `samples` are the example values Meta asks for.

export type LibraryTemplate = {
  id: string; name: string; title: string; useCase: 'Sales' | 'Meetings' | 'Events' | 'Service' | 'Payments';
  category: 'MARKETING' | 'UTILITY'; body: string; samples: string[]; footer?: string;
  buttons?: { type: 'URL' | 'QUICK_REPLY' | 'PHONE_NUMBER'; text: string; url?: string; phone?: string }[];
};

export const TEMPLATE_LIBRARY: LibraryTemplate[] = [
  { id: 'intro', name: 'intro_after_enquiry', title: 'Reply to a new enquiry', useCase: 'Sales', category: 'MARKETING',
    body: 'Hi {{1}}, thanks for your interest in {{2}}! I’m {{3}} from the team. Would you like a quick call this week to see if we’re a good fit?',
    samples: ['Priya', 'our growth plans', 'Arjun'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'QUICK_REPLY', text: 'Yes, let’s talk' }, { type: 'QUICK_REPLY', text: 'Not now' }] },
  { id: 'followup', name: 'follow_up_no_reply', title: 'Follow up after no reply', useCase: 'Sales', category: 'MARKETING',
    body: 'Hi {{1}}, just following up on my earlier message about {{2}}. Is this still something you’re looking at? Happy to share a short overview.',
    samples: ['Rahul', 'lead generation for your sales team'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'QUICK_REPLY', text: 'Send the overview' }, { type: 'QUICK_REPLY', text: 'Not interested' }] },
  { id: 'case-study', name: 'case_study_share', title: 'Share a case study', useCase: 'Sales', category: 'MARKETING',
    body: 'Hi {{1}}, we recently helped {{2}} get {{3}}. Thought it might be relevant for you — here’s the full story.',
    samples: ['Neha', 'a Chennai SaaS company', '3x more demo bookings in 60 days'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'URL', text: 'Read the case study', url: 'https://example.com/case-study' }] },
  { id: 'reengage', name: 'reengage_old_lead', title: 'Re-engage an old lead', useCase: 'Sales', category: 'MARKETING',
    body: 'Hi {{1}}, it’s been a while! We’ve added {{2}} since we last spoke. Would a 15-minute catch-up be useful?',
    samples: ['Karthik', 'AI-written follow-ups'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'QUICK_REPLY', text: 'Book a catch-up' }, { type: 'QUICK_REPLY', text: 'Maybe later' }] },
  { id: 'meeting-confirm', name: 'meeting_confirmation', title: 'Confirm a meeting', useCase: 'Meetings', category: 'UTILITY',
    body: 'Hi {{1}}, your meeting with {{2}} is confirmed for {{3}}. Join here: {{4}}',
    samples: ['Ananya', 'Arjun from RevCapturer', '18 Dec, 4:00 pm IST', 'https://meet.google.com/abc-defg-hij'], buttons: [{ type: 'QUICK_REPLY', text: 'Reschedule' }] },
  { id: 'meeting-reminder', name: 'meeting_reminder', title: 'Meeting reminder', useCase: 'Meetings', category: 'UTILITY',
    body: 'Reminder: your call with {{1}} starts at {{2}} today. Reply here if you need to move it.',
    samples: ['Arjun', '4:00 pm IST'], buttons: [{ type: 'QUICK_REPLY', text: 'I’ll be there' }, { type: 'QUICK_REPLY', text: 'Reschedule' }] },
  { id: 'after-demo', name: 'after_demo_next_steps', title: 'Next steps after a demo', useCase: 'Meetings', category: 'MARKETING',
    body: 'Thanks for your time today, {{1}}! As promised, here’s the proposal for {{2}}. Let me know any questions.',
    samples: ['Vikram', 'your team of 10'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'URL', text: 'View proposal', url: 'https://example.com/proposal' }] },
  { id: 'webinar', name: 'webinar_invite', title: 'Webinar or event invite', useCase: 'Events', category: 'MARKETING',
    body: 'Hi {{1}}, join our live session “{{2}}” on {{3}}. Seats are limited — save yours now.',
    samples: ['Meera', 'Outbound that books meetings in 2027', '20 Dec, 11:00 am IST'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'URL', text: 'Register', url: 'https://example.com/register' }] },
  { id: 'event-reminder', name: 'event_reminder', title: 'Event reminder', useCase: 'Events', category: 'UTILITY',
    body: 'Hi {{1}}, “{{2}}” starts in {{3}}. Here’s your joining link: {{4}}',
    samples: ['Meera', 'Outbound that books meetings', '1 hour', 'https://example.com/live'] },
  { id: 'feedback', name: 'feedback_request', title: 'Ask for feedback', useCase: 'Service', category: 'MARKETING',
    body: 'Hi {{1}}, how was your experience with {{2}}? Your feedback takes 30 seconds and helps us improve.',
    samples: ['Sanjay', 'our onboarding'], footer: 'Reply STOP to unsubscribe', buttons: [{ type: 'QUICK_REPLY', text: 'Great' }, { type: 'QUICK_REPLY', text: 'Could be better' }] },
  { id: 'update', name: 'account_update', title: 'Account or order update', useCase: 'Service', category: 'UTILITY',
    body: 'Hi {{1}}, an update on {{2}}: {{3}}. Reply here if you have any questions.',
    samples: ['Divya', 'your campaign setup', 'it goes live tomorrow at 10 am'] },
  { id: 'payment', name: 'payment_reminder', title: 'Payment reminder', useCase: 'Payments', category: 'UTILITY',
    body: 'Hi {{1}}, a reminder that invoice {{2}} for {{3}} is due on {{4}}. You can pay using the link below.',
    samples: ['Ravi', 'INV-1042', '₹29,999', '20 Dec 2026'], buttons: [{ type: 'URL', text: 'Pay now', url: 'https://example.com/pay' }] },
];
