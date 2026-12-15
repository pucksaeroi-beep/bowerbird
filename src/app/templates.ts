// The ready-made scripts in templates/ (the same list the MCP tool list_templates serves).
import t_agent_loop from '../../templates/agent-loop.json';
import t_ci_cd_pipeline from '../../templates/ci-cd-pipeline.json';
import t_erd_booking from '../../templates/erd-booking.json';
import t_incident_timeline from '../../templates/incident-timeline.json';
import t_login_flow from '../../templates/login-flow.json';
import t_microservices_events from '../../templates/microservices-events.json';
import t_payment_webhook from '../../templates/payment-webhook.json';
import t_pr_diff from '../../templates/pr-diff.json';
import t_project_roadmap from '../../templates/project-roadmap.json';
import t_pros_cons from '../../templates/pros-cons.json';
import t_rag_pipeline from '../../templates/rag-pipeline.json';
import t_session_recap from '../../templates/session-recap.json';
import t_tech_stack_mindmap from '../../templates/tech-stack-mindmap.json';
import t_web_3_tier from '../../templates/web-3-tier.json';

export type Template = { name: string; title: string; template: { type: string; about: string }; scenes: any[] };

export const TEMPLATES: Template[] = [
  { name: 'agent-loop', ...(t_agent_loop as any) },
  { name: 'ci-cd-pipeline', ...(t_ci_cd_pipeline as any) },
  { name: 'erd-booking', ...(t_erd_booking as any) },
  { name: 'incident-timeline', ...(t_incident_timeline as any) },
  { name: 'login-flow', ...(t_login_flow as any) },
  { name: 'microservices-events', ...(t_microservices_events as any) },
  { name: 'payment-webhook', ...(t_payment_webhook as any) },
  { name: 'pr-diff', ...(t_pr_diff as any) },
  { name: 'project-roadmap', ...(t_project_roadmap as any) },
  { name: 'pros-cons', ...(t_pros_cons as any) },
  { name: 'rag-pipeline', ...(t_rag_pipeline as any) },
  { name: 'session-recap', ...(t_session_recap as any) },
  { name: 'tech-stack-mindmap', ...(t_tech_stack_mindmap as any) },
  { name: 'web-3-tier', ...(t_web_3_tier as any) },
];

/** A template as a script (without its "template" info). */
export const scriptOf = (t: Template) => { const { template, name, ...s } = t as any; return JSON.parse(JSON.stringify(s)); };
