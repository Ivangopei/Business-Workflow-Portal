import type { Text } from '../i18n'
import type { Program } from './projects'

// pages worth going back to. unlike the news, these don't have a date.
export type GuideTopic = 'steps' | 'wages' | 'caps' | 'compliance' | 'housing' | 'status' | 'more'

type Guide = {
  title: string
  source: string
  url: string
  about: string
  programs: Program[]
  topic: GuideTopic
}

export const guideTopics: { value: GuideTopic; label: Text }[] = [
  { value: 'steps', label: 'How each program works' },
  { value: 'status', label: 'Case status and processing times' },
  { value: 'wages', label: 'Wages' },
  { value: 'caps', label: 'Visa limits and cutoff dates' },
  { value: 'housing', label: 'Housing and transportation' },
  { value: 'compliance', label: 'Inspections and record keeping' },
  { value: 'more', label: 'More places to read' },
]

const compass = 'https://h2acompass.com'
const labor = 'https://www.dol.gov/agencies/eta/foreign-labor'
const uscis = 'https://www.uscis.gov/working-in-the-united-states'

export const guides: Guide[] = [
  { title: 'H2A Compass', source: 'H2A Compass', url: `${compass}/`, about: 'Plain-language guide to the whole H-2A program, for employers and workers.', programs: ['h2a'], topic: 'steps' },
  { title: 'Employer requirements and tools', source: 'H2A Compass', url: `${compass}/employer-tools`, about: 'What an H-2A employer has to do, with a filing timeline and checklists.', programs: ['h2a'], topic: 'steps' },
  { title: 'H-2A regulations explained', source: 'H2A Compass', url: `${compass}/regulations`, about: 'The federal H-2A rules (20 CFR 655 and 29 CFR 501).', programs: ['h2a'], topic: 'steps' },
  { title: 'State rules', source: 'H2A Compass', url: `${compass}/state-rules`, about: 'Rules that change from state to state.', programs: ['h2a'], topic: 'steps' },
  { title: 'H-2A for farmers', source: 'USDA', url: 'https://www.farmers.gov/h2a', about: 'Application steps, costs and obligations for farms.', programs: ['h2a'], topic: 'steps' },
  { title: 'H-2A labor certification', source: 'Department of Labor', url: `${labor}/programs/h-2a`, about: 'The official program page, with forms and questions.', programs: ['h2a'], topic: 'steps' },
  { title: 'H-2A petitions', source: 'USCIS', url: `${uscis}/temporary-workers/h-2a-temporary-agricultural-workers`, about: 'Who qualifies, how to file the petition and how long workers can stay.', programs: ['h2a'], topic: 'steps' },
  { title: 'H-2B petitions', source: 'USCIS', url: `${uscis}/temporary-workers/h-2b-non-agricultural-workers`, about: 'Who qualifies, how to file the petition and how long workers can stay.', programs: ['h2b'], topic: 'steps' },
  { title: 'Permanent labor certification (PERM)', source: 'Department of Labor', url: `${labor}/programs/permanent`, about: 'The first step for most EB-3 cases.', programs: ['eb3'], topic: 'steps' },
  { title: 'EB-3 green cards', source: 'USCIS', url: `${uscis}/permanent-workers/employment-based-immigration-third-preference-eb-3`, about: 'Skilled workers, professionals and other workers.', programs: ['eb3'], topic: 'steps' },
  { title: 'Foreign labor forms', source: 'Department of Labor', url: `${labor}/forms`, about: 'Every labor certification form, with instructions.', programs: ['h2a', 'h2b', 'eb3'], topic: 'steps' },

  { title: 'Labor certification processing times', source: 'Department of Labor', url: 'https://flag.dol.gov/processingtimes', about: 'How far the Department of Labor is with applications and prevailing wages.', programs: ['h2a', 'h2b', 'eb3'], topic: 'status' },
  { title: 'USCIS processing times', source: 'USCIS', url: 'https://egov.uscis.gov/processing-times/', about: 'Current waiting times by form and office.', programs: ['h2a', 'h2b', 'eb3'], topic: 'status' },

  { title: 'H-2A wage rates (AEWR)', source: 'Department of Labor', url: `${labor}/wages/agriculture`, about: 'The official minimum H-2A wage in each state.', programs: ['h2a'], topic: 'wages' },
  { title: 'AEWR explained', source: 'H2A Compass', url: `${compass}/topics/aewr-explained`, about: 'What the adverse effect wage rate is and how it is worked out.', programs: ['h2a'], topic: 'wages' },
  { title: 'H-2A pay calculator', source: 'H2A Compass', url: `${compass}/pay-calculator`, about: 'Works out pay from hours and rates.', programs: ['h2a'], topic: 'wages' },
  { title: 'Three-fourths guarantee', source: 'H2A Compass', url: `${compass}/topics/three-fourths-guarantee`, about: 'The hours an employer has to offer over a contract.', programs: ['h2a'], topic: 'wages' },
  { title: 'Pay deductions', source: 'H2A Compass', url: `${compass}/topics/deductions`, about: 'What can and cannot be taken out of pay.', programs: ['h2a'], topic: 'wages' },
  { title: 'Prevailing wage search', source: 'Department of Labor', url: 'https://flag.dol.gov/wage-data/wage-search', about: 'Wages by job and area, for H-2B and PERM.', programs: ['h2b', 'eb3'], topic: 'wages' },

  { title: 'H-2B cap count', source: 'USCIS', url: `${uscis}/temporary-workers/h-2b-non-agricultural-workers/cap-count-for-h-2b-nonimmigrants`, about: 'How many H-2B visas are left this half of the year.', programs: ['h2b'], topic: 'caps' },
  { title: 'Visa Bulletin', source: 'State Department', url: 'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html', about: 'Monthly green card cutoff dates, including EB-3.', programs: ['eb3'], topic: 'caps' },
  { title: 'Farm labor and immigration news', source: 'The Packer', url: 'https://www.thepacker.com/topics/immigration', about: 'Produce industry news. This site can only be read on its own page.', programs: ['h2a'], topic: 'more' },
  { title: 'H-2A issue tracker', source: 'Penn State', url: 'https://aglaw.psu.edu/research-by-topic/issue-tracker/h-2a-program', about: 'Court cases and rule changes about H-2A, in order.', programs: ['h2a'], topic: 'more' },

  { title: 'Housing requirements', source: 'H2A Compass', url: `${compass}/topics/housing-requirements`, about: 'What worker housing needs to pass inspection.', programs: ['h2a'], topic: 'housing' },
  { title: 'Transportation rules', source: 'H2A Compass', url: `${compass}/topics/transportation-rules`, about: 'Travel costs, vehicles and daily transport to work.', programs: ['h2a'], topic: 'housing' },

  { title: 'H-2A compliance checklist', source: 'H2A Compass', url: `${compass}/blog/h2a-employer-compliance-checklist-2026`, about: 'A checklist for employers for 2026.', programs: ['h2a'], topic: 'compliance' },
  { title: 'Audit readiness', source: 'H2A Compass', url: `${compass}/audit-readiness`, about: 'How to be ready for a Department of Labor inspection.', programs: ['h2a'], topic: 'compliance' },
  { title: 'Record keeping', source: 'H2A Compass', url: `${compass}/topics/recordkeeping`, about: 'Which records to keep and for how long.', programs: ['h2a'], topic: 'compliance' },
  { title: 'H-2A employer guide', source: 'Department of Labor', url: 'https://www.dol.gov/agencies/whd/agriculture/h2a/final-rule/employer-guide', about: 'The Wage and Hour Division’s own guide to the H-2A rules.', programs: ['h2a'], topic: 'compliance' },
  { title: 'Banned employers list', source: 'Department of Labor', url: `${labor}/program-debarments`, about: 'Employers and agents who are barred from the programs right now.', programs: ['h2a', 'h2b', 'eb3'], topic: 'compliance' },
]
