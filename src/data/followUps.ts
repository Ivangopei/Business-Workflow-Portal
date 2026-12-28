export type FollowUpMethod = 'call' | 'email' | 'meeting'
export type FollowUpGroup = 'overdue' | 'today' | 'this-week' | 'later' | 'completed'

// one row from GET /api/followups
export type FollowUp = {
  id: number
  subject: string
  method: FollowUpMethod
  due_at: string
  completed_at: string | null
  contact_id: number
  contact: string
  last_contacted_on: string | null
  company: string
  due_group: FollowUpGroup
}
