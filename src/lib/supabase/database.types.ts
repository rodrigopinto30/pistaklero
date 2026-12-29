
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "app_flags": {
                  Row: {
                    "enabled": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "enabled"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"applicant_evaluations": {
                  Row: {
                    "application_id": string,"author_id": string | null,"created_at": string,"criteria": NonNullable<Json>,"id": string,"rating": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"author_id"?: string | null,"created_at"?: string,"criteria"?: NonNullable<Json>,"id"?: string,"rating": number,"updated_at"?: string
                  }
                  Update: {
                    "application_id"?: string,"author_id"?: string | null,"created_at"?: string,"criteria"?: NonNullable<Json>,"id"?: string,"rating"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "applicant_evaluations_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "applicant_evaluations_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"applicant_notes": {
                  Row: {
                    "application_id": string,"author_id": string | null,"body": string,"created_at": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"author_id"?: string | null,"body": string,"created_at"?: string,"id"?: string
                  }
                  Update: {
                    "application_id"?: string,"author_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "applicant_notes_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "applicant_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"application_answers": {
                  Row: {
                    "answer_option": number | null,"answer_text": string | null,"application_id": string,"question_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer_option"?: number | null,"answer_text"?: string | null,"application_id": string,"question_id": string
                  }
                  Update: {
                    "answer_option"?: number | null,"answer_text"?: string | null,"application_id"?: string,"question_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_answers_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "application_answers_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "job_questions"
      referencedColumns: ["id"]
    }
                  ]
                },"application_cvs": {
                  Row: {
                    "application_id": string,"attached_at": string,"file_name": string,"path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"attached_at"?: string,"file_name": string,"path": string
                  }
                  Update: {
                    "application_id"?: string,"attached_at"?: string,"file_name"?: string,"path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_cvs_application_id_fkey"
      columns: ["application_id"]
isOneToOne: true
      referencedRelation: "applications"
      referencedColumns: ["id"]
    }
                  ]
                },"application_events": {
                  Row: {
                    "actor_id": string | null,"actor_type": Database["public"]['Enums']["actor_type"],"application_id": string,"created_at": string,"from_status": Database["public"]['Enums']["application_status"] | null,"id": number,"to_status": Database["public"]['Enums']["application_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_type": Database["public"]['Enums']["actor_type"],"application_id": string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: never,"to_status": Database["public"]['Enums']["application_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_type"?: Database["public"]['Enums']["actor_type"],"application_id"?: string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: never,"to_status"?: Database["public"]['Enums']["application_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_events_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    }
                  ]
                },"applications": {
                  Row: {
                    "candidate_id": string,"candidate_warned_at": string | null,"closed_at": string | null,"created_at": string,"feedback_criteria": (string)[],"feedback_skills": (string)[],"first_response_at": string | null,"id": string,"job_id": string,"recruiter_reminded_at": string | null,"rejection_message": string | null,"rejection_reason": Database["public"]['Enums']["rejection_reason"] | null,"status": Database["public"]['Enums']["application_status"],"status_changed_at": string,"viewed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"candidate_warned_at"?: string | null,"closed_at"?: string | null,"created_at"?: string,"feedback_criteria"?: (string)[],"feedback_skills"?: (string)[],"first_response_at"?: string | null,"id"?: string,"job_id": string,"recruiter_reminded_at"?: string | null,"rejection_message"?: string | null,"rejection_reason"?: Database["public"]['Enums']["rejection_reason"] | null,"status"?: Database["public"]['Enums']["application_status"],"status_changed_at"?: string,"viewed_at"?: string | null
                  }
                  Update: {
                    "candidate_id"?: string,"candidate_warned_at"?: string | null,"closed_at"?: string | null,"created_at"?: string,"feedback_criteria"?: (string)[],"feedback_skills"?: (string)[],"first_response_at"?: string | null,"id"?: string,"job_id"?: string,"recruiter_reminded_at"?: string | null,"rejection_message"?: string | null,"rejection_reason"?: Database["public"]['Enums']["rejection_reason"] | null,"status"?: Database["public"]['Enums']["application_status"],"status_changed_at"?: string,"viewed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "applications_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "applications_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": number,"metadata": NonNullable<Json>,"target_id": string | null,"target_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"metadata"?: NonNullable<Json>,"target_id"?: string | null,"target_type"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"metadata"?: NonNullable<Json>,"target_id"?: string | null,"target_type"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"auth_throttle": {
                  Row: {
                    "failures": number,"key": string,"locked_until": string | null,"updated_at": string,"window_started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "failures"?: number,"key": string,"locked_until"?: string | null,"updated_at"?: string,"window_started_at"?: string
                  }
                  Update: {
                    "failures"?: number,"key"?: string,"locked_until"?: string | null,"updated_at"?: string,"window_started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"calendar_events": {
                  Row: {
                    "all_day": boolean,"created_at": string,"description": string | null,"ends_at": string,"id": string,"kind": Database["public"]['Enums']["calendar_event_kind"],"location": string | null,"meeting_url": string | null,"owner_id": string,"starts_at": string,"timezone": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "all_day"?: boolean,"created_at"?: string,"description"?: string | null,"ends_at": string,"id"?: string,"kind"?: Database["public"]['Enums']["calendar_event_kind"],"location"?: string | null,"meeting_url"?: string | null,"owner_id": string,"starts_at": string,"timezone"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "all_day"?: boolean,"created_at"?: string,"description"?: string | null,"ends_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["calendar_event_kind"],"location"?: string | null,"meeting_url"?: string | null,"owner_id"?: string,"starts_at"?: string,"timezone"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_events_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"candidate_achievements": {
                  Row: {
                    "achieved_on": string | null,"candidate_id": string,"context": Database["public"]['Enums']["achievement_context"],"created_at": string,"description": string,"id": string,"result": string,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "achieved_on"?: string | null,"candidate_id": string,"context": Database["public"]['Enums']["achievement_context"],"created_at"?: string,"description": string,"id"?: string,"result"?: string,"title": string,"url"?: string | null
                  }
                  Update: {
                    "achieved_on"?: string | null,"candidate_id"?: string,"context"?: Database["public"]['Enums']["achievement_context"],"created_at"?: string,"description"?: string,"id"?: string,"result"?: string,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_achievements_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_blocked_companies": {
                  Row: {
                    "candidate_id": string,"company_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"company_id": string,"created_at"?: string
                  }
                  Update: {
                    "candidate_id"?: string,"company_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_blocked_companies_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "candidate_blocked_companies_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"candidate_certifications": {
                  Row: {
                    "candidate_id": string,"created_at": string,"credential_url": string | null,"id": string,"issued_on": string | null,"issuer": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"created_at"?: string,"credential_url"?: string | null,"id"?: string,"issued_on"?: string | null,"issuer"?: string,"name": string
                  }
                  Update: {
                    "candidate_id"?: string,"created_at"?: string,"credential_url"?: string | null,"id"?: string,"issued_on"?: string | null,"issuer"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_certifications_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_cvs": {
                  Row: {
                    "candidate_id": string,"file_name": string,"path": string,"uploaded_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"file_name": string,"path": string,"uploaded_at"?: string
                  }
                  Update: {
                    "candidate_id"?: string,"file_name"?: string,"path"?: string,"uploaded_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_cvs_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: true
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_education": {
                  Row: {
                    "candidate_id": string,"created_at": string,"degree": string,"end_date": string | null,"id": string,"institution": string,"start_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"created_at"?: string,"degree": string,"end_date"?: string | null,"id"?: string,"institution": string,"start_date": string
                  }
                  Update: {
                    "candidate_id"?: string,"created_at"?: string,"degree"?: string,"end_date"?: string | null,"id"?: string,"institution"?: string,"start_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_education_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_experiences": {
                  Row: {
                    "candidate_id": string,"company_name": string,"created_at": string,"description": string,"end_date": string | null,"id": string,"start_date": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"company_name": string,"created_at"?: string,"description"?: string,"end_date"?: string | null,"id"?: string,"start_date": string,"title": string
                  }
                  Update: {
                    "candidate_id"?: string,"company_name"?: string,"created_at"?: string,"description"?: string,"end_date"?: string | null,"id"?: string,"start_date"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_experiences_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_profile_views": {
                  Row: {
                    "candidate_id": string,"created_at": string,"viewed_on": string,"viewer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"created_at"?: string,"viewed_on"?: string,"viewer_id": string
                  }
                  Update: {
                    "candidate_id"?: string,"created_at"?: string,"viewed_on"?: string,"viewer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_profile_views_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_projects": {
                  Row: {
                    "candidate_id": string,"created_at": string,"description": string,"id": string,"preview_path": string | null,"repo_url": string | null,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"created_at"?: string,"description"?: string,"id"?: string,"preview_path"?: string | null,"repo_url"?: string | null,"title": string,"url"?: string | null
                  }
                  Update: {
                    "candidate_id"?: string,"created_at"?: string,"description"?: string,"id"?: string,"preview_path"?: string | null,"repo_url"?: string | null,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_projects_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_salary_expectations": {
                  Row: {
                    "amount": number,"basis": Database["public"]['Enums']["salary_basis"],"candidate_id": string,"currency": Database["public"]['Enums']["currency"],"period": Database["public"]['Enums']["salary_period"],"updated_at": string,"visibility": Database["public"]['Enums']["salary_visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"basis": Database["public"]['Enums']["salary_basis"],"candidate_id": string,"currency": Database["public"]['Enums']["currency"],"period": Database["public"]['Enums']["salary_period"],"updated_at"?: string,"visibility"?: Database["public"]['Enums']["salary_visibility"]
                  }
                  Update: {
                    "amount"?: number,"basis"?: Database["public"]['Enums']["salary_basis"],"candidate_id"?: string,"currency"?: Database["public"]['Enums']["currency"],"period"?: Database["public"]['Enums']["salary_period"],"updated_at"?: string,"visibility"?: Database["public"]['Enums']["salary_visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_salary_expectations_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: true
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidate_skills": {
                  Row: {
                    "candidate_id": string,"level": Database["public"]['Enums']["skill_level"],"skill_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"level"?: Database["public"]['Enums']["skill_level"],"skill_id": string
                  }
                  Update: {
                    "candidate_id"?: string,"level"?: Database["public"]['Enums']["skill_level"],"skill_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_skills_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "candidate_skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "skills"
      referencedColumns: ["id"]
    }
                  ]
                },"candidate_surveys": {
                  Row: {
                    "created_at": string,"junior_max": number,"junior_min": number,"priorities": (string)[],"red_flags": (string)[],"response_time": string,"support": string,"take_home": string,"trainee_max": number,"trainee_min": number,"transparency": (string)[],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"junior_max": number,"junior_min": number,"priorities": (string)[],"red_flags": (string)[],"response_time": string,"support": string,"take_home": string,"trainee_max": number,"trainee_min": number,"transparency": (string)[],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"junior_max"?: number,"junior_min"?: number,"priorities"?: (string)[],"red_flags"?: (string)[],"response_time"?: string,"support"?: string,"take_home"?: string,"trainee_max"?: number,"trainee_min"?: number,"transparency"?: (string)[],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_surveys_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    }
                  ]
                },"candidates": {
                  Row: {
                    "areas": (string)[],"availability": Database["public"]['Enums']["availability"],"bio": string,"city": string | null,"country": string | null,"cover_path": string | null,"created_at": string,"github_url": string | null,"headline": string,"languages": NonNullable<Json>,"linkedin_url": string | null,"setup_completed_at": string | null,"slug": string,"updated_at": string,"user_id": string,"visibility": Database["public"]['Enums']["profile_visibility"],"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "areas"?: (string)[],"availability"?: Database["public"]['Enums']["availability"],"bio"?: string,"city"?: string | null,"country"?: string | null,"cover_path"?: string | null,"created_at"?: string,"github_url"?: string | null,"headline"?: string,"languages"?: NonNullable<Json>,"linkedin_url"?: string | null,"setup_completed_at"?: string | null,"slug": string,"updated_at"?: string,"user_id": string,"visibility"?: Database["public"]['Enums']["profile_visibility"],"website_url"?: string | null
                  }
                  Update: {
                    "areas"?: (string)[],"availability"?: Database["public"]['Enums']["availability"],"bio"?: string,"city"?: string | null,"country"?: string | null,"cover_path"?: string | null,"created_at"?: string,"github_url"?: string | null,"headline"?: string,"languages"?: NonNullable<Json>,"linkedin_url"?: string | null,"setup_completed_at"?: string | null,"slug"?: string,"updated_at"?: string,"user_id"?: string,"visibility"?: Database["public"]['Enums']["profile_visibility"],"website_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidates_person_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "people"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "candidates_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "city": string | null,"country": string | null,"cover_path": string | null,"created_at": string,"created_by": string | null,"description": string,"domain": string | null,"id": string,"industry": string | null,"instagram_url": string | null,"is_confidential": boolean,"is_official": boolean,"likes_count": number,"linkedin_url": string | null,"logo_path": string | null,"name": string,"setup_completed_at": string | null,"size": Database["public"]['Enums']["company_size"] | null,"slug": string,"stage": Database["public"]['Enums']["company_stage"] | null,"status": Database["public"]['Enums']["company_status"],"updated_at": string,"verified_at": string | null,"website_url": string | null,"x_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"country"?: string | null,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"domain"?: string | null,"id"?: string,"industry"?: string | null,"instagram_url"?: string | null,"is_confidential"?: boolean,"is_official"?: boolean,"likes_count"?: number,"linkedin_url"?: string | null,"logo_path"?: string | null,"name": string,"setup_completed_at"?: string | null,"size"?: Database["public"]['Enums']["company_size"] | null,"slug": string,"stage"?: Database["public"]['Enums']["company_stage"] | null,"status"?: Database["public"]['Enums']["company_status"],"updated_at"?: string,"verified_at"?: string | null,"website_url"?: string | null,"x_url"?: string | null
                  }
                  Update: {
                    "city"?: string | null,"country"?: string | null,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"domain"?: string | null,"id"?: string,"industry"?: string | null,"instagram_url"?: string | null,"is_confidential"?: boolean,"is_official"?: boolean,"likes_count"?: number,"linkedin_url"?: string | null,"logo_path"?: string | null,"name"?: string,"setup_completed_at"?: string | null,"size"?: Database["public"]['Enums']["company_size"] | null,"slug"?: string,"stage"?: Database["public"]['Enums']["company_stage"] | null,"status"?: Database["public"]['Enums']["company_status"],"updated_at"?: string,"verified_at"?: string | null,"website_url"?: string | null,"x_url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"company_invitations": {
                  Row: {
                    "accepted_at": string | null,"company_id": string,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"company_id": string,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"company_id"?: string,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_invitations_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"company_likes": {
                  Row: {
                    "company_id": string,"created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_likes_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_members": {
                  Row: {
                    "company_id": string,"created_at": string,"job_title": string | null,"member_role": Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"job_title"?: string | null,"member_role"?: Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"job_title"?: string | null,"member_role"?: Database["public"]['Enums']["member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_members_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_response_stats": {
                  Row: {
                    "badge": Database["public"]['Enums']["response_badge"],"company_id": string,"computed_at": string,"median_first_response_hours": number | null,"responded_within_14d_pct": number | null,"window_applications": number
                  }
                  ComputedFields: never
                  Insert: {
                    "badge"?: Database["public"]['Enums']["response_badge"],"company_id": string,"computed_at"?: string,"median_first_response_hours"?: number | null,"responded_within_14d_pct"?: number | null,"window_applications"?: number
                  }
                  Update: {
                    "badge"?: Database["public"]['Enums']["response_badge"],"company_id"?: string,"computed_at"?: string,"median_first_response_hours"?: number | null,"responded_within_14d_pct"?: number | null,"window_applications"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_response_stats_company_id_fkey"
      columns: ["company_id"]
isOneToOne: true
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"company_skills": {
                  Row: {
                    "company_id": string,"skill_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"skill_id": string
                  }
                  Update: {
                    "company_id"?: string,"skill_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_skills_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "skills"
      referencedColumns: ["id"]
    }
                  ]
                },"company_surveys": {
                  Row: {
                    "answered_by": string | null,"company_id": string,"created_at": string,"feedback": string,"junior_max": number,"junior_min": number,"junior_to_ssr": string,"stages": (string)[],"support": (string)[],"time_to_offer": string,"trainee_max": number,"trainee_min": number,"updated_at": string,"valued": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_by"?: string | null,"company_id": string,"created_at"?: string,"feedback": string,"junior_max": number,"junior_min": number,"junior_to_ssr": string,"stages": (string)[],"support": (string)[],"time_to_offer": string,"trainee_max": number,"trainee_min": number,"updated_at"?: string,"valued": (string)[]
                  }
                  Update: {
                    "answered_by"?: string | null,"company_id"?: string,"created_at"?: string,"feedback"?: string,"junior_max"?: number,"junior_min"?: number,"junior_to_ssr"?: string,"stages"?: (string)[],"support"?: (string)[],"time_to_offer"?: string,"trainee_max"?: number,"trainee_min"?: number,"updated_at"?: string,"valued"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_surveys_answered_by_fkey"
      columns: ["answered_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_surveys_company_id_fkey"
      columns: ["company_id"]
isOneToOne: true
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"conversation_members": {
                  Row: {
                    "conversation_id": string,"last_read_at": string | null,"state": Database["public"]['Enums']["conversation_state"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"last_read_at"?: string | null,"state"?: Database["public"]['Enums']["conversation_state"],"user_id": string
                  }
                  Update: {
                    "conversation_id"?: string,"last_read_at"?: string | null,"state"?: Database["public"]['Enums']["conversation_state"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_members_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "created_at": string,"id": string,"last_message_at": string,"pair_key": string,"started_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_message_at"?: string,"pair_key": string,"started_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_message_at"?: string,"pair_key"?: string,"started_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_started_by_fkey"
      columns: ["started_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"cv_imports": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"email_outbox": {
                  Row: {
                    "attempts": number,"bulk": boolean,"created_at": string,"dedupe_key": string | null,"id": number,"last_error": string | null,"locale": Database["public"]['Enums']["app_locale"],"next_attempt_at": string,"payload": NonNullable<Json>,"sent_at": string | null,"status": Database["public"]['Enums']["email_status"],"template": string,"to_email": string,"to_user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"bulk"?: boolean,"created_at"?: string,"dedupe_key"?: string | null,"id"?: never,"last_error"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["email_status"],"template": string,"to_email": string,"to_user_id"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"bulk"?: boolean,"created_at"?: string,"dedupe_key"?: string | null,"id"?: never,"last_error"?: string | null,"locale"?: Database["public"]['Enums']["app_locale"],"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["email_status"],"template"?: string,"to_email"?: string,"to_user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"external_application_events": {
                  Row: {
                    "candidate_id": string,"created_at": string,"id": string,"job_id": string,"stage": Database["public"]['Enums']["external_stage"]
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"created_at"?: string,"id"?: string,"job_id": string,"stage": Database["public"]['Enums']["external_stage"]
                  }
                  Update: {
                    "candidate_id"?: string,"created_at"?: string,"id"?: string,"job_id"?: string,"stage"?: Database["public"]['Enums']["external_stage"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_application_events_candidate_id_job_id_fkey"
      columns: ["candidate_id","job_id"]
isOneToOne: false
      referencedRelation: "external_applications"
      referencedColumns: ["candidate_id","job_id"]
    }
                  ]
                },"external_applications": {
                  Row: {
                    "candidate_id": string,"created_at": string,"followup_sent_at": string | null,"job_id": string,"stage": Database["public"]['Enums']["external_stage"],"stage_changed_at": string,"stale_sent_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"created_at"?: string,"followup_sent_at"?: string | null,"job_id": string,"stage"?: Database["public"]['Enums']["external_stage"],"stage_changed_at"?: string,"stale_sent_at"?: string | null
                  }
                  Update: {
                    "candidate_id"?: string,"created_at"?: string,"followup_sent_at"?: string | null,"job_id"?: string,"stage"?: Database["public"]['Enums']["external_stage"],"stage_changed_at"?: string,"stale_sent_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_applications_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "external_applications_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"external_apply_clicks": {
                  Row: {
                    "clicked_on": string,"created_at": string,"id": number,"job_id": string,"user_id": string | null,"visitor": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clicked_on"?: string,"created_at"?: string,"id"?: never,"job_id": string,"user_id"?: string | null,"visitor"?: string | null
                  }
                  Update: {
                    "clicked_on"?: string,"created_at"?: string,"id"?: never,"job_id"?: string,"user_id"?: string | null,"visitor"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_apply_clicks_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"import_sources": {
                  Row: {
                    "active": boolean,"board_token": string,"company_id": string,"created_at": string,"created_by": string | null,"id": string,"last_attempt_at": string | null,"last_error": string | null,"last_result": Json | null,"last_synced_at": string | null,"provider": Database["public"]['Enums']["import_provider"]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"board_token": string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_attempt_at"?: string | null,"last_error"?: string | null,"last_result"?: Json | null,"last_synced_at"?: string | null,"provider": Database["public"]['Enums']["import_provider"]
                  }
                  Update: {
                    "active"?: boolean,"board_token"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_attempt_at"?: string | null,"last_error"?: string | null,"last_result"?: Json | null,"last_synced_at"?: string | null,"provider"?: Database["public"]['Enums']["import_provider"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_sources_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"job_imports": {
                  Row: {
                    "company_id": string,"created_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_imports_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"job_questions": {
                  Row: {
                    "id": string,"job_id": string,"options": (string)[] | null,"position": number,"prompt": string,"required": boolean,"type": Database["public"]['Enums']["question_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"job_id": string,"options"?: (string)[] | null,"position": number,"prompt": string,"required"?: boolean,"type": Database["public"]['Enums']["question_type"]
                  }
                  Update: {
                    "id"?: string,"job_id"?: string,"options"?: (string)[] | null,"position"?: number,"prompt"?: string,"required"?: boolean,"type"?: Database["public"]['Enums']["question_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_questions_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_reports": {
                  Row: {
                    "created_at": string,"details": string,"id": string,"job_id": string,"reason": Database["public"]['Enums']["report_reason"],"reporter_id": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["report_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string,"id"?: string,"job_id": string,"reason": Database["public"]['Enums']["report_reason"],"reporter_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"]
                  }
                  Update: {
                    "created_at"?: string,"details"?: string,"id"?: string,"job_id"?: string,"reason"?: Database["public"]['Enums']["report_reason"],"reporter_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_reports_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_requirements": {
                  Row: {
                    "job_id": string,"name": string,"position": number,"years": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "job_id": string,"name": string,"position": number,"years"?: number | null
                  }
                  Update: {
                    "job_id"?: string,"name"?: string,"position"?: number,"years"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_requirements_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_view_days": {
                  Row: {
                    "day": string,"job_id": string,"views": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"job_id": string,"views"?: number
                  }
                  Update: {
                    "day"?: string,"job_id"?: string,"views"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_view_days_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_view_keys": {
                  Row: {
                    "day": string,"job_id": string,"key_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"job_id": string,"key_hash": string
                  }
                  Update: {
                    "day"?: string,"job_id"?: string,"key_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_view_keys_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "area": string | null,"city": string | null,"closed_at": string | null,"company_id": string,"countries": (string)[],"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string,"employer_name": string | null,"employer_website": string | null,"employment_type": Database["public"]['Enums']["employment_type"],"end_reason": Database["public"]['Enums']["search_end_reason"] | null,"ended_at": string | null,"external_employer": boolean,"external_id": string | null,"external_is_post": boolean | null,"external_provider": Database["public"]['Enums']["import_provider"] | null,"external_url": string | null,"flexible_hours": boolean,"id": string,"import_source_id": string | null,"is_global": boolean,"language": Database["public"]['Enums']["app_locale"],"published_at": string | null,"regions": (string)[],"salary_basis": Database["public"]['Enums']["salary_basis"] | null,"salary_currency": Database["public"]['Enums']["currency"] | null,"salary_max": number | null,"salary_min": number | null,"salary_negotiable": boolean,"salary_period": Database["public"]['Enums']["salary_period"] | null,"search_vector": unknown,"seniority": Database["public"]['Enums']["seniority"],"slug": string,"source": Database["public"]['Enums']["job_source"],"status": Database["public"]['Enums']["job_status"],"summary": string,"title": string,"updated_at": string,"valid_through": string,"work_hours_end": string | null,"work_hours_start": string | null,"work_mode": Database["public"]['Enums']["work_mode"],"work_timezone": string | null,"is_job_public": boolean | null
                  }
                  ComputedFields: "is_job_public"
                  Insert: {
                    "area"?: string | null,"city"?: string | null,"closed_at"?: string | null,"company_id": string,"countries"?: (string)[],"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string,"employer_name"?: string | null,"employer_website"?: string | null,"employment_type": Database["public"]['Enums']["employment_type"],"end_reason"?: Database["public"]['Enums']["search_end_reason"] | null,"ended_at"?: string | null,"external_employer"?: boolean,"external_id"?: string | null,"external_is_post"?: never,"external_provider"?: Database["public"]['Enums']["import_provider"] | null,"external_url"?: string | null,"flexible_hours"?: boolean,"id"?: string,"import_source_id"?: string | null,"is_global"?: boolean,"language": Database["public"]['Enums']["app_locale"],"published_at"?: string | null,"regions"?: (string)[],"salary_basis"?: Database["public"]['Enums']["salary_basis"] | null,"salary_currency"?: Database["public"]['Enums']["currency"] | null,"salary_max"?: number | null,"salary_min"?: number | null,"salary_negotiable"?: boolean,"salary_period"?: Database["public"]['Enums']["salary_period"] | null,"search_vector"?: unknown,"seniority": Database["public"]['Enums']["seniority"],"slug"?: string,"source"?: Database["public"]['Enums']["job_source"],"status"?: Database["public"]['Enums']["job_status"],"summary"?: string,"title": string,"updated_at"?: string,"valid_through"?: string,"work_hours_end"?: string | null,"work_hours_start"?: string | null,"work_mode": Database["public"]['Enums']["work_mode"],"work_timezone"?: string | null
                  }
                  Update: {
                    "area"?: string | null,"city"?: string | null,"closed_at"?: string | null,"company_id"?: string,"countries"?: (string)[],"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string,"employer_name"?: string | null,"employer_website"?: string | null,"employment_type"?: Database["public"]['Enums']["employment_type"],"end_reason"?: Database["public"]['Enums']["search_end_reason"] | null,"ended_at"?: string | null,"external_employer"?: boolean,"external_id"?: string | null,"external_is_post"?: never,"external_provider"?: Database["public"]['Enums']["import_provider"] | null,"external_url"?: string | null,"flexible_hours"?: boolean,"id"?: string,"import_source_id"?: string | null,"is_global"?: boolean,"language"?: Database["public"]['Enums']["app_locale"],"published_at"?: string | null,"regions"?: (string)[],"salary_basis"?: Database["public"]['Enums']["salary_basis"] | null,"salary_currency"?: Database["public"]['Enums']["currency"] | null,"salary_max"?: number | null,"salary_min"?: number | null,"salary_negotiable"?: boolean,"salary_period"?: Database["public"]['Enums']["salary_period"] | null,"search_vector"?: unknown,"seniority"?: Database["public"]['Enums']["seniority"],"slug"?: string,"source"?: Database["public"]['Enums']["job_source"],"status"?: Database["public"]['Enums']["job_status"],"summary"?: string,"title"?: string,"updated_at"?: string,"valid_through"?: string,"work_hours_end"?: string | null,"work_hours_start"?: string | null,"work_mode"?: Database["public"]['Enums']["work_mode"],"work_timezone"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "jobs_import_source_id_fkey"
      columns: ["import_source_id"]
isOneToOne: false
      referencedRelation: "import_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"meeting_invitations": {
                  Row: {
                    "application_id": string | null,"changed_notice_at": string | null,"company_name": string,"created_at": string,"event_id": string | null,"id": string,"invitee_id": string,"invitee_name": string,"message": string | null,"organizer_id": string,"organizer_name": string,"responded_at": string | null,"response_message": string | null,"status": Database["public"]['Enums']["meeting_invitation_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id"?: string | null,"changed_notice_at"?: string | null,"company_name": string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"invitee_id": string,"invitee_name": string,"message"?: string | null,"organizer_id": string,"organizer_name": string,"responded_at"?: string | null,"response_message"?: string | null,"status"?: Database["public"]['Enums']["meeting_invitation_status"]
                  }
                  Update: {
                    "application_id"?: string | null,"changed_notice_at"?: string | null,"company_name"?: string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"invitee_id"?: string,"invitee_name"?: string,"message"?: string | null,"organizer_id"?: string,"organizer_name"?: string,"responded_at"?: string | null,"response_message"?: string | null,"status"?: Database["public"]['Enums']["meeting_invitation_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "meeting_invitations_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meeting_invitations_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meeting_invitations_invitee_id_fkey"
      columns: ["invitee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meeting_invitations_organizer_id_fkey"
      columns: ["organizer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_reports": {
                  Row: {
                    "created_at": string,"id": string,"message_id": string,"reason": Database["public"]['Enums']["message_report_reason"],"reporter_id": string,"resolved_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"message_id": string,"reason": Database["public"]['Enums']["message_report_reason"],"reporter_id": string,"resolved_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"message_id"?: string,"reason"?: Database["public"]['Enums']["message_report_reason"],"reporter_id"?: string,"resolved_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_reports_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "body": string,"conversation_id": string,"created_at": string,"id": string,"sender_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"conversation_id": string,"created_at"?: string,"id"?: string,"sender_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"sender_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "count": number,"created_at": string,"data": NonNullable<Json>,"group_key": string | null,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"read_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"created_at"?: string,"data"?: NonNullable<Json>,"group_key"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["notification_kind"],"read_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "count"?: number,"created_at"?: string,"data"?: NonNullable<Json>,"group_key"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["notification_kind"],"read_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"people": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"first_name": string,"full_name": string | null,"last_name": string,"middle_name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"first_name": string,"full_name"?: never,"last_name"?: string,"middle_name"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"first_name"?: string,"full_name"?: never,"last_name"?: string,"middle_name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"post_likes": {
                  Row: {
                    "created_at": string,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_likes_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_reports": {
                  Row: {
                    "created_at": string,"post_id": string,"reason": Database["public"]['Enums']["post_report_reason"],"reporter_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"reason": Database["public"]['Enums']["post_report_reason"],"reporter_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"reason"?: Database["public"]['Enums']["post_report_reason"],"reporter_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_reports_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"excerpt": string | null,"id": string,"language": Database["public"]['Enums']["app_locale"],"likes_count": number,"slug": string,"status": Database["public"]['Enums']["post_status"],"tags": (string)[],"title": string,"title_plain": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"excerpt"?: never,"id"?: string,"language"?: Database["public"]['Enums']["app_locale"],"likes_count"?: number,"slug": string,"status"?: Database["public"]['Enums']["post_status"],"tags"?: (string)[],"title": string,"title_plain"?: never,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"excerpt"?: never,"id"?: string,"language"?: Database["public"]['Enums']["app_locale"],"likes_count"?: number,"slug"?: string,"status"?: Database["public"]['Enums']["post_status"],"tags"?: (string)[],"title"?: string,"title_plain"?: never,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email_notifications": boolean,"id": string,"locale": Database["public"]['Enums']["app_locale"],"message_enter_sends": boolean,"messages_checked_at": string | null,"role": Database["public"]['Enums']["user_role"],"suspended_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email_notifications"?: boolean,"id": string,"locale"?: Database["public"]['Enums']["app_locale"],"message_enter_sends"?: boolean,"messages_checked_at"?: string | null,"role": Database["public"]['Enums']["user_role"],"suspended_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email_notifications"?: boolean,"id"?: string,"locale"?: Database["public"]['Enums']["app_locale"],"message_enter_sends"?: boolean,"messages_checked_at"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"suspended_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"region_countries": {
                  Row: {
                    "country": string,"region": string
                  }
                  ComputedFields: never
                  Insert: {
                    "country": string,"region": string
                  }
                  Update: {
                    "country"?: string,"region"?: string
                  }
                  Relationships: [
                    
                  ]
                },"saved_candidates": {
                  Row: {
                    "candidate_id": string,"company_id": string,"created_at": string,"saved_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_id": string,"company_id": string,"created_at"?: string,"saved_by"?: string | null
                  }
                  Update: {
                    "candidate_id"?: string,"company_id"?: string,"created_at"?: string,"saved_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_candidates_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "saved_candidates_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_candidates_saved_by_fkey"
      columns: ["saved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_companies": {
                  Row: {
                    "company_id": string,"created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_companies_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_companies_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_jobs": {
                  Row: {
                    "created_at": string,"job_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"job_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"job_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_jobs_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_jobs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_posts": {
                  Row: {
                    "created_at": string,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_posts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"skills": {
                  Row: {
                    "category": Database["public"]['Enums']["skill_category"],"id": string,"name_en": string,"name_es": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": Database["public"]['Enums']["skill_category"],"id"?: string,"name_en": string,"name_es": string,"slug": string
                  }
                  Update: {
                    "category"?: Database["public"]['Enums']["skill_category"],"id"?: string,"name_en"?: string,"name_es"?: string,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"storage_cleanup": {
                  Row: {
                    "bucket": string,"id": number,"path": string,"queued_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"id"?: never,"path": string,"queued_at"?: string
                  }
                  Update: {
                    "bucket"?: string,"id"?: never,"path"?: string,"queued_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"survey_prompts": {
                  Row: {
                    "created_at": string,"dismissed_at": string | null,"show_after": string,"snoozes": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dismissed_at"?: string | null,"show_after"?: string,"snoozes"?: number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"dismissed_at"?: string | null,"show_after"?: string,"snoozes"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_prompts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_locale": Database["public"]['Enums']["app_locale"],"p_token": string }; Returns: string
                           },
"account_activity":
{ Args: { "p_user_id": string }; Returns: (string)[]
                           },
"add_applicant_note":
{ Args: { "p_application_id": string,"p_body": string }; Returns: string
                           },
"admin_add_import_source":
{ Args: { "p_board_token": string,"p_company_name": string,"p_provider": Database["public"]['Enums']["import_provider"],"p_website_url": string }; Returns: string
                           },
"admin_delete_job":
{ Args: { "p_job_id": string }; Returns: undefined
                           },
"admin_employer_registered":
{ Args: { "p_website_url": string }; Returns: boolean
                           },
"admin_find_users":
{ Args: { "p_query": string }; Returns: {
              "company_name": string,"email": string,"id": string,"role": Database["public"]['Enums']["user_role"],"suspended_at": string
            }[]
                           },
"admin_grant_admin":
{ Args: { "p_email": string }; Returns: string
                           },
"admin_hidden_jobs":
{ Args: Record<PropertyKey, never>; Returns: {
              "company_name": string,"id": string,"reports": number,"slug": string,"title": string,"updated_at": string
            }[]
                           },
"admin_hide_post":
{ Args: { "p_post_id": string }; Returns: undefined
                           },
"admin_import_sources":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"board_token": string,"company_name": string,"company_slug": string,"id": string,"last_attempt_at": string,"last_error": string,"last_result": Json,"last_synced_at": string,"open_jobs": number,"provider": Database["public"]['Enums']["import_provider"]
            }[]
                           },
"admin_list_admins":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"email": string,"id": string,"suspended_at": string
            }[]
                           },
"admin_message_reports":
{ Args: Record<PropertyKey, never>; Returns: {
              "body": string,"created_at": string,"id": string,"reason": Database["public"]['Enums']["message_report_reason"],"reporter_name": string,"sender_id": string,"sender_name": string,"sender_suspended": boolean
            }[]
                           },
"admin_moderation_log":
{ Args: { "p_before"?: number,"p_limit"?: number,"p_type"?: string }; Returns: {
              "action": string,"actor_email": string,"created_at": string,"id": number,"target_label": string,"target_slug": string,"target_type": string
            }[]
                           },
"admin_open_reports":
{ Args: Record<PropertyKey, never>; Returns: {
              "company_name": string,"details": (string)[],"first_report_id": string,"job_id": string,"job_slug": string,"job_status": Database["public"]['Enums']["job_status"],"job_title": string,"last_reported_at": string,"reasons": (Database["public"]['Enums']["report_reason"])[],"reports": number
            }[]
                           },
"admin_resolve_message_report":
{ Args: { "p_report_id": string }; Returns: undefined
                           },
"admin_restore_post":
{ Args: { "p_post_id": string }; Returns: undefined
                           },
"admin_review_report":
{ Args: { "p_action": string,"p_report_id": string }; Returns: undefined
                           },
"admin_set_company_status":
{ Args: { "p_company_id": string,"p_status": Database["public"]['Enums']["company_status"] }; Returns: undefined
                           },
"admin_set_import_source_active":
{ Args: { "p_active": boolean,"p_source_id": string }; Returns: undefined
                           },
"admin_set_job_hidden":
{ Args: { "p_hidden": boolean,"p_job_id": string }; Returns: undefined
                           },
"admin_set_user_suspended":
{ Args: { "p_suspended": boolean,"p_user_id": string }; Returns: undefined
                           },
"admin_transfer_company":
{ Args: { "p_company_id": string,"p_email": string }; Returns: undefined
                           },
"admin_unclaimed_companies":
{ Args: Record<PropertyKey, never>; Returns: {
              "clicks": number,"domain": string,"id": string,"jobs": number,"name": string,"slug": string
            }[]
                           },
"admin_upsert_unclaimed_company":
{ Args: { "p_name": string,"p_website_url": string }; Returns: string
                           },
"answer_conversation_request":
{ Args: { "p_accept": boolean,"p_conversation_id": string }; Returns: undefined
                           },
"applicant_criteria_valid":
{ Args: { "p_criteria": Json }; Returns: boolean
                           },
"applicant_team_feedback":
{ Args: { "p_application_id": string }; Returns: Json
                           },
"applicant_team_summary":
{ Args: { "p_job_id": string }; Returns: {
              "application_id": string,"level_counts": (number)[],"my_rating": number,"notes_count": number
            }[]
                           },
"applied_to_company":
{ Args: { "p_candidate": string,"p_company": string }; Returns: boolean
                           },
"applied_to_job":
{ Args: { "p_job_id": string }; Returns: boolean
                           },
"apply_to_job":
{ Args: { "p_answers"?: Json,"p_cv_file_name"?: string,"p_cv_path"?: string,"p_job_id": string }; Returns: string
                           },
"auth_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"auth_throttle_fail":
{ Args: { "p_key": string,"p_lock": string,"p_max": number,"p_window": string }; Returns: undefined
                           },
"auth_throttle_reset":
{ Args: { "p_key": string }; Returns: undefined
                           },
"auth_throttle_wait":
{ Args: { "p_keys": (string)[] }; Returns: number
                           },
"block_user":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"bulk_change_application_status":
{ Args: { "p_application_ids": (string)[],"p_job_id": string,"p_to": Database["public"]['Enums']["application_status"] }; Returns: {
              "application_id": string,"result": string
            }[]
                           },
"bulk_check":
{ Args: { "p_application_ids": (string)[],"p_job_id": string }; Returns: (string)[]
                           },
"bulk_message_applicants":
{ Args: { "p_application_ids": (string)[],"p_body": string,"p_job_id": string }; Returns: {
              "application_id": string,"result": string
            }[]
                           },
"bulk_reject_applications":
{ Args: { "p_application_ids": (string)[],"p_criteria": (string)[],"p_job_id": string,"p_message": string,"p_skills": (string)[] }; Returns: {
              "application_id": string,"result": string
            }[]
                           },
"can_download_application_cv":
{ Args: { "p_application_id": string }; Returns: boolean
                           },
"can_edit_job":
{ Args: { "p_job_id": string }; Returns: boolean
                           },
"can_i_message":
{ Args: { "p_recipient": string }; Returns: boolean
                           },
"can_invite_to_meeting":
{ Args: { "p_application": string,"p_invitee": string,"p_organizer": string }; Returns: boolean
                           },
"can_message":
{ Args: { "p_recipient": string,"p_sender": string }; Returns: boolean
                           },
"can_read_cv_object":
{ Args: { "p_name": string }; Returns: boolean
                           },
"can_use_team_notes":
{ Args: { "p_application_id": string }; Returns: boolean
                           },
"can_view_application":
{ Args: { "p_application_id": string }; Returns: boolean
                           },
"can_view_candidate":
{ Args: { "p_candidate_id": string }; Returns: boolean
                           },
"candidate_card_visible":
{ Args: { "p_candidate_id": string }; Returns: boolean
                           },
"candidate_suggestions":
{ Args: { "p_candidate_id": string }; Returns: (string)[]
                           },
"candidate_survey_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"change_application_status":
{ Args: { "p_application_id": string,"p_message"?: string,"p_reason"?: Database["public"]['Enums']["rejection_reason"],"p_to": Database["public"]['Enums']["application_status"] }; Returns: undefined
                           },
"check_can_apply":
{ Args: { "p_answers"?: Json,"p_job_id": string }; Returns: undefined
                           },
"check_messages":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"check_user_password":
{ Args: { "p_password": string,"p_user_id": string }; Returns: string
                           },
"claim_email_batch":
{ Args: { "p_limit": number }; Returns: {
              "attempts": number,
"bulk": boolean,
"created_at": string,
"dedupe_key": string | null,
"id": number,
"last_error": string | null,
"locale": Database["public"]['Enums']["app_locale"],
"next_attempt_at": string,
"payload": NonNullable<Json>,
"sent_at": string | null,
"status": Database["public"]['Enums']["email_status"],
"template": string,
"to_email": string,
"to_user_id": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "email_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"clean_post_tags":
{ Args: { "p_tags": (string)[] }; Returns: (string)[]
                           },
"close_open_applications":
{ Args: { "p_criteria"?: (string)[],"p_job_id": string,"p_message"?: string,"p_reason": Database["public"]['Enums']["search_end_reason"],"p_skills"?: (string)[] }; Returns: number
                           },
"company_cards":
{ Args: { "p_company_id"?: string,"p_limit"?: number,"p_offset"?: number,"p_query"?: string,"p_saved_only"?: boolean }; Returns: {
              "city": string,"country": string,"cover_path": string,"id": string,"industry": string,"liked": boolean,"likes_count": number,"logo_path": string,"name": string,"open_jobs": number,"saved": boolean,"slug": string,"total_count": number,"verified": boolean
            }[]
                           },
"company_job_cards":
{ Args: { "p_company_id": string }; Returns: {
              "city": string,"company_badge": Database["public"]['Enums']["response_badge"],"company_logo_path": string,"company_name": string,"company_slug": string,"company_verified": boolean,"countries": (string)[],"employment_type": Database["public"]['Enums']["employment_type"],"external_apply": boolean,"external_post": boolean,"id": string,"is_global": boolean,"language": Database["public"]['Enums']["app_locale"],"published_at": string,"regions": (string)[],"requirements": Json,"salary_basis": Database["public"]['Enums']["salary_basis"],"salary_currency": Database["public"]['Enums']["currency"],"salary_max": number,"salary_min": number,"salary_negotiable": boolean,"salary_period": Database["public"]['Enums']["salary_period"],"seniority": Database["public"]['Enums']["seniority"],"slug": string,"source": Database["public"]['Enums']["job_source"],"title": string,"total_count": number,"work_mode": Database["public"]['Enums']["work_mode"]
            }[]
                           },
"company_job_daily":
{ Args: { "p_days"?: number,"p_job_id": string }; Returns: {
              "applications": number,"day": string,"views": number
            }[]
                           },
"company_job_stats":
{ Args: { "p_creator"?: string,"p_include_imported"?: boolean,"p_job_id"?: string,"p_limit"?: number,"p_mode"?: Database["public"]['Enums']["work_mode"],"p_offset"?: number,"p_query"?: string,"p_sort"?: string,"p_status"?: string }; Returns: {
              "applications": number,"by_status": Json,"created_at": string,"created_by": string,"creator_name": string,"employer_confidential": boolean,"employer_name": string,"external": boolean,"external_clicks": number,"id": string,"imported": boolean,"published_at": string,"seniority": Database["public"]['Enums']["seniority"],"slug": string,"status": Database["public"]['Enums']["job_status"],"title": string,"total_count": number,"valid_through": string,"views": number,"views_7d": number,"work_mode": Database["public"]['Enums']["work_mode"]
            }[]
                           },
"company_survey_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"complete_candidate_setup":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"complete_company_setup":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"conversation_detail":
{ Args: { "p_conversation_id": string }; Returns: {
              "blocked": boolean,"blocked_by_me": boolean,"id": string,"my_state": Database["public"]['Enums']["conversation_state"],"other_avatar": string,"other_company_slug": string,"other_id": string,"other_name": string,"other_profile_slug": string,"other_subtitle": string,"their_state": Database["public"]['Enums']["conversation_state"]
            }[]
                           },
"conversation_messages":
{ Args: { "p_after"?: string,"p_conversation_id": string,"p_limit"?: number }; Returns: {
              "body": string,"created_at": string,"id": string,"mine": boolean,"sender_id": string
            }[]
                           },
"conversation_other":
{ Args: { "p_conversation_id": string,"p_me": string }; Returns: string
                           },
"conversation_receipts":
{ Args: { "p_conversation_id": string }; Returns: {
              "delivered_at": string,"read_at": string
            }[]
                           },
"conversation_with":
{ Args: { "p_user_id": string }; Returns: string
                           },
"create_company":
{ Args: { "p_company_name": string,"p_locale": Database["public"]['Enums']["app_locale"],"p_website_url": string }; Returns: string
                           },
"create_invitation":
{ Args: { "p_email": string,"p_token_hash": string }; Returns: string
                           },
"create_post":
{ Args: { "p_body": string,"p_language": Database["public"]['Enums']["app_locale"],"p_tags"?: (string)[],"p_title": string }; Returns: string
                           },
"daily_maintenance":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"delete_applicant_evaluation":
{ Args: { "p_application_id": string }; Returns: undefined
                           },
"delete_applicant_note":
{ Args: { "p_note_id": string }; Returns: undefined
                           },
"delete_my_job":
{ Args: { "p_job_id": string }; Returns: undefined
                           },
"delete_post":
{ Args: { "p_post_id": string }; Returns: undefined
                           },
"dismiss_my_survey":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"distinct_options":
{ Args: { "p_values": (string)[] }; Returns: (string)[]
                           },
"domain_from_url":
{ Args: { "p_url": string }; Returns: string
                           },
"email_matches_domain":
{ Args: { "p_domain": string,"p_email": string }; Returns: boolean
                           },
"end_job_search":
{ Args: { "p_job_id": string,"p_reason": Database["public"]['Enums']["search_end_reason"] }; Returns: number
                           },
"enqueue_email":
{ Args: { "p_dedupe_key"?: string,"p_locale": Database["public"]['Enums']["app_locale"],"p_payload": Json,"p_template": string,"p_to_email": string,"p_to_user_id": string }; Returns: undefined
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"external_followups":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"feedback_error":
{ Args: { "p_criteria": (string)[],"p_skills": (string)[] }; Returns: string
                           },
"finish_job_search":
{ Args: { "p_criteria": (string)[],"p_job_id": string,"p_message": string,"p_reason": Database["public"]['Enums']["search_end_reason"],"p_skills": (string)[] }; Returns: number
                           },
"flag_enabled":
{ Args: { "p_name": string }; Returns: boolean
                           },
"has_applied_to_my_company":
{ Args: { "p_candidate_id": string }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_candidate_saved":
{ Args: { "p_candidate_id": string }; Returns: boolean
                           },
"is_company_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_free_email_domain":
{ Args: { "p_domain": string }; Returns: boolean
                           },
"is_job_public":
{ Args: { "p_job": Omit<Database["public"]['Tables']["jobs"]['Row'], Database["public"]['Tables']["jobs"]['ComputedFields']> }; Returns: boolean
                           },
"is_safe_cv_file_name":
{ Args: { "p_name": string }; Returns: boolean
                           },
"is_social_post_url":
{ Args: { "p_url": string }; Returns: boolean
                           },
"is_suspended":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"job_poster":
{ Args: { "p_job_id": string }; Returns: {
              "avatar_path": string,"full_name": string,"job_title": string,"user_id": string
            }[]
                           },
"job_salary_estimate":
{ Args: { "p_job_id": string }; Returns: {
              "basis": Database["public"]['Enums']["salary_basis"],"currency": Database["public"]['Enums']["currency"],"period": Database["public"]['Enums']["salary_period"],"salary_high": number,"salary_low": number,"salary_median": number,"sample": number
            }[]
                           },
"languages_valid":
{ Args: { "p_languages": Json }; Returns: boolean
                           },
"like_needle":
{ Args: { "p_query": string }; Returns: string
                           },
"list_company_members":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"full_name": string,"job_title": string,"joined_at": string,"member_role": Database["public"]['Enums']["member_role"],"user_id": string
            }[]
                           },
"make_admin":
{ Args: { "p_email": string }; Returns: string
                           },
"mark_applications_viewed":
{ Args: { "p_application_ids": (string)[] }; Returns: number
                           },
"mark_conversation_read":
{ Args: { "p_conversation_id": string }; Returns: undefined
                           },
"meeting_kept_statuses":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["application_status"])[]
                           },
"meeting_relation_ok":
{ Args: { "p_application": string,"p_invitee": string,"p_organizer": string,"p_statuses": (Database["public"]['Enums']["application_status"])[] }; Returns: boolean
                           },
"message_card":
{ Args: { "p_user_id": string }; Returns: {
              "avatar_path": string,"full_name": string,"subtitle": string,"user_id": string
            }[]
                           },
"message_contact":
{ Args: { "p_user_id": string }; Returns: {
              "avatar_path": string,"company_slug": string,"full_name": string,"profile_slug": string,"role": Database["public"]['Enums']["user_role"],"subtitle": string,"user_id": string
            }[]
                           },
"my_company_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"my_conversations":
{ Args: { "p_box"?: string }; Returns: {
              "id": string,"last_body": string,"last_message_at": string,"last_sender": string,"other_avatar": string,"other_delivered_at": string,"other_id": string,"other_name": string,"other_read_at": string,"other_subtitle": string,"unread": number,"waiting": boolean
            }[]
                           },
"my_invited_events":
{ Args: { "p_from": string,"p_pending_only"?: boolean,"p_to": string }; Returns: {
              "all_day": boolean,"company_name": string,"ends_at": string,"event_id": string,"invitation_id": string,"location": string,"meeting_url": string,"message": string,"organizer_name": string,"starts_at": string,"status": Database["public"]['Enums']["meeting_invitation_status"],"timezone": string,"title": string
            }[]
                           },
"my_job_application_counts":
{ Args: Record<PropertyKey, never>; Returns: {
              "job_id": string,"status": Database["public"]['Enums']["application_status"],"total": number
            }[]
                           },
"my_survey_status":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"normalize_post_tag":
{ Args: { "p_tag": string }; Returns: string
                           },
"notify":
{ Args: { "p_data": Json,"p_group_key"?: string,"p_kind": Database["public"]['Enums']["notification_kind"],"p_user_id": string }; Returns: undefined
                           },
"notify_job_matches":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"official_company_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"onboard_candidate":
{ Args: { "p_areas"?: (string)[],"p_first_name": string,"p_headline": string,"p_last_name": string,"p_locale": Database["public"]['Enums']["app_locale"],"p_middle_name": string }; Returns: undefined
                           },
"onboard_recruiter":
{ Args: { "p_company_name": string,"p_first_name": string,"p_last_name": string,"p_locale": Database["public"]['Enums']["app_locale"],"p_middle_name": string,"p_website_url": string }; Returns: string
                           },
"plain_inline":
{ Args: { "p_text": string }; Returns: string
                           },
"post_cards":
{ Args: { "p_author_id"?: string,"p_company_id"?: string,"p_limit"?: number,"p_offset"?: number,"p_post_id"?: string,"p_query"?: string,"p_saved_only"?: boolean,"p_tag"?: string }; Returns: {
              "author_avatar": string,"author_company_name": string,"author_company_slug": string,"author_name": string,"author_profile_slug": string,"author_role": Database["public"]['Enums']["user_role"],"created_at": string,"excerpt": string,"id": string,"language": Database["public"]['Enums']["app_locale"],"liked": boolean,"likes_count": number,"saved": boolean,"slug": string,"tags": (string)[],"title": string,"total_count": number
            }[]
                           },
"post_message":
{ Args: { "p_body": string,"p_conversation_id": string }; Returns: string
                           },
"prefix_tsquery":
{ Args: { "p_query": string }; Returns: unknown
                           },
"purge_job_view_keys":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"random_slug":
{ Args: { "p_value": string }; Returns: string
                           },
"record_external_application":
{ Args: { "p_job_id": string }; Returns: undefined
                           },
"record_import_error":
{ Args: { "p_error": string,"p_source_id": string }; Returns: undefined
                           },
"record_job_view":
{ Args: { "p_job_id": string,"p_key_hash": string,"p_viewer"?: string }; Returns: boolean
                           },
"refresh_company_response_stats":
{ Args: { "p_company_id": string }; Returns: undefined
                           },
"refresh_job_search_vector":
{ Args: { "p_job_id": string }; Returns: undefined
                           },
"register_external_click":
{ Args: { "p_job_id": string,"p_user_id"?: string,"p_visitor"?: string }; Returns: string
                           },
"register_profile_view":
{ Args: { "p_slug": string }; Returns: string
                           },
"reject_application":
{ Args: { "p_application_id": string,"p_criteria": (string)[],"p_message": string,"p_skills": (string)[] }; Returns: undefined
                           },
"report_message":
{ Args: { "p_message_id": string,"p_reason": Database["public"]['Enums']["message_report_reason"] }; Returns: undefined
                           },
"report_post":
{ Args: { "p_post_id": string,"p_reason": Database["public"]['Enums']["post_report_reason"] }; Returns: undefined
                           },
"respond_to_invitation":
{ Args: { "p_accept": boolean,"p_invitation": string,"p_message"?: string }; Returns: undefined
                           },
"round_salary":
{ Args: { "p_value": number }; Returns: number
                           },
"salary_reference":
{ Args: { "p_area": string,"p_country"?: string,"p_seniority": Database["public"]['Enums']["seniority"] }; Returns: {
              "basis": Database["public"]['Enums']["salary_basis"],"currency": Database["public"]['Enums']["currency"],"period": Database["public"]['Enums']["salary_period"],"salary_high": number,"salary_low": number,"salary_median": number,"sample": number,"scope": string
            }[]
                           },
"save_applicant_evaluation":
{ Args: { "p_application_id": string,"p_criteria"?: Json,"p_rating": number }; Returns: undefined
                           },
"save_my_candidate_survey":
{ Args: { "p_junior_max": number,"p_junior_min": number,"p_priorities": (string)[],"p_red_flags": (string)[],"p_response_time": string,"p_support": string,"p_take_home": string,"p_trainee_max": number,"p_trainee_min": number,"p_transparency": (string)[] }; Returns: undefined
                           },
"save_my_company_survey":
{ Args: { "p_feedback": string,"p_junior_max": number,"p_junior_min": number,"p_junior_to_ssr": string,"p_stages": (string)[],"p_support": (string)[],"p_time_to_offer": string,"p_trainee_max": number,"p_trainee_min": number,"p_valued": (string)[] }; Returns: undefined
                           },
"save_my_name":
{ Args: { "p_first_name": string,"p_last_name": string,"p_middle_name": string }; Returns: undefined
                           },
"saved_candidate_cards":
{ Args: Record<PropertyKey, never>; Returns: {
              "availability": Database["public"]['Enums']["availability"],"avatar_path": string,"city": string,"country": string,"cover_path": string,"current_company": string,"current_title": string,"full_name": string,"headline": string,"saved_at": string,"saved_by_name": string,"skills": Json,"slug": string,"user_id": string
            }[]
                           },
"saved_job_cards":
{ Args: Record<PropertyKey, never>; Returns: {
              "city": string,"company_badge": Database["public"]['Enums']["response_badge"],"company_logo_path": string,"company_name": string,"company_slug": string,"company_verified": boolean,"countries": (string)[],"employment_type": Database["public"]['Enums']["employment_type"],"external_apply": boolean,"external_post": boolean,"id": string,"is_global": boolean,"language": Database["public"]['Enums']["app_locale"],"published_at": string,"regions": (string)[],"requirements": Json,"salary_basis": Database["public"]['Enums']["salary_basis"],"salary_currency": Database["public"]['Enums']["currency"],"salary_max": number,"salary_min": number,"salary_negotiable": boolean,"salary_period": Database["public"]['Enums']["salary_period"],"seniority": Database["public"]['Enums']["seniority"],"slug": string,"source": Database["public"]['Enums']["job_source"],"title": string,"total_count": number,"work_mode": Database["public"]['Enums']["work_mode"]
            }[]
                           },
"schedule_meeting":
{ Args: { "p_application": string,"p_description": string,"p_ends_at": string,"p_location": string,"p_meeting_url": string,"p_message": string,"p_starts_at": string,"p_timezone": string,"p_title": string }; Returns: string
                           },
"search_jobs":
{ Args: { "p_country"?: string,"p_currency"?: Database["public"]['Enums']["currency"],"p_employment_types"?: (Database["public"]['Enums']["employment_type"])[],"p_language"?: Database["public"]['Enums']["app_locale"],"p_limit"?: number,"p_offset"?: number,"p_query"?: string,"p_salary_visible"?: boolean,"p_seniorities"?: (Database["public"]['Enums']["seniority"])[],"p_work_modes"?: (Database["public"]['Enums']["work_mode"])[] }; Returns: {
              "city": string,"company_badge": Database["public"]['Enums']["response_badge"],"company_logo_path": string,"company_name": string,"company_slug": string,"company_verified": boolean,"countries": (string)[],"employment_type": Database["public"]['Enums']["employment_type"],"external_apply": boolean,"external_post": boolean,"id": string,"is_global": boolean,"language": Database["public"]['Enums']["app_locale"],"published_at": string,"regions": (string)[],"requirements": Json,"salary_basis": Database["public"]['Enums']["salary_basis"],"salary_currency": Database["public"]['Enums']["currency"],"salary_max": number,"salary_min": number,"salary_negotiable": boolean,"salary_period": Database["public"]['Enums']["salary_period"],"seniority": Database["public"]['Enums']["seniority"],"slug": string,"source": Database["public"]['Enums']["job_source"],"title": string,"total_count": number,"work_mode": Database["public"]['Enums']["work_mode"]
            }[]
                           },
"set_company_cover":
{ Args: { "p_path": string }; Returns: undefined
                           },
"set_company_logo":
{ Args: { "p_path": string }; Returns: undefined
                           },
"set_external_stage":
{ Args: { "p_job_id": string,"p_stage": Database["public"]['Enums']["external_stage"] }; Returns: undefined
                           },
"set_my_avatar":
{ Args: { "p_path": string }; Returns: undefined
                           },
"set_my_cover":
{ Args: { "p_path": string }; Returns: undefined
                           },
"set_my_cv":
{ Args: { "p_file_name": string,"p_path": string }; Returns: undefined
                           },
"set_my_job_title":
{ Args: { "p_title": string }; Returns: undefined
                           },
"short_labels":
{ Args: { "p_values": (string)[] }; Returns: boolean
                           },
"slugify":
{ Args: { "p_value": string }; Returns: string
                           },
"snooze_my_survey":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"start_conversation":
{ Args: { "p_body": string,"p_recipient": string }; Returns: string
                           },
"sync_import_source":
{ Args: { "p_jobs": Json,"p_skipped"?: number,"p_source_id": string }; Returns: Json
                           },
"take_cv_import_slot":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"take_job_import_slot":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"talent_cards":
{ Args: { "p_availability"?: Database["public"]['Enums']["availability"],"p_country"?: string,"p_limit"?: number,"p_offset"?: number,"p_query"?: string,"p_skill"?: string }; Returns: {
              "availability": Database["public"]['Enums']["availability"],"avatar_path": string,"city": string,"country": string,"cover_path": string,"current_company": string,"current_title": string,"full_name": string,"headline": string,"saved": boolean,"skills": Json,"slug": string,"total_count": number,"user_id": string
            }[]
                           },
"toggle_company_like":
{ Args: { "p_company_id": string }; Returns: boolean
                           },
"toggle_post_like":
{ Args: { "p_post_id": string }; Returns: boolean
                           },
"toggle_saved_candidate":
{ Args: { "p_candidate_id": string }; Returns: boolean
                           },
"toggle_saved_company":
{ Args: { "p_company_id": string }; Returns: boolean
                           },
"toggle_saved_job":
{ Args: { "p_job_id": string }; Returns: boolean
                           },
"toggle_saved_post":
{ Args: { "p_post_id": string }; Returns: boolean
                           },
"unblock_user":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"unread_messages_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"unread_notifications_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"update_company_website":
{ Args: { "p_website_url": string }; Returns: undefined
                           },
"update_member":
{ Args: { "p_action": string,"p_user_id": string }; Returns: undefined
                           },
"update_post":
{ Args: { "p_body": string,"p_language": Database["public"]['Enums']["app_locale"],"p_post_id": string,"p_tags"?: (string)[],"p_title": string }; Returns: undefined
                           },
"users_blocked":
{ Args: { "p_a": string,"p_b": string }; Returns: boolean
                           },
"users_share_application":
{ Args: { "p_a": string,"p_b": string }; Returns: boolean
                           },
"valid_post_tags":
{ Args: { "p_tags": (string)[] }; Returns: boolean
                           },
"visible_candidate_id":
{ Args: { "p_slug": string }; Returns: string
                           },
"withdraw_application":
{ Args: { "p_application_id": string }; Returns: undefined
                           },
"write_audit_log":
{ Args: { "p_action": string,"p_metadata"?: Json,"p_target_id"?: string,"p_target_type"?: string }; Returns: undefined
                           }
          }
          Enums: {
            "achievement_context": "personal_project"|"school"|"freelance"|"volunteering"|"work"|"hackathon"|"other","actor_type": "candidate"|"recruiter"|"system","app_locale": "es"|"en","application_status": "received"|"viewed"|"in_review"|"shortlisted"|"interview"|"hired"|"rejected"|"no_response"|"withdrawn"|"job_closed","availability": "immediate"|"two_weeks"|"freelance_only"|"not_looking","calendar_event_kind": "meeting"|"reminder"|"birthday"|"other","company_size": "1-10"|"11-50"|"51-200"|"201-1000"|"1000+","company_stage": "pre_seed"|"seed"|"series_a_plus"|"bootstrapped"|"established","company_status": "unclaimed"|"active"|"suspended","conversation_state": "accepted"|"request"|"ignored","currency": "USD"|"ARS"|"EUR"|"BRL"|"MXN"|"CLP"|"COP"|"UYU","email_status": "pending"|"sent"|"failed","employment_type": "full_time"|"part_time"|"contract"|"internship"|"freelance","external_stage": "applied"|"contacted"|"interview"|"offer"|"hired"|"rejected"|"no_response","import_provider": "manual"|"greenhouse"|"lever"|"ashby"|"workable","job_source": "native"|"imported","job_status": "draft"|"published"|"closed"|"hidden"|"ended","meeting_invitation_status": "pending"|"accepted"|"declined"|"cancelled","member_role": "owner"|"member","message_report_reason": "spam"|"scam"|"offensive"|"other","notification_kind": "application_status"|"new_applicant"|"post_liked"|"company_liked"|"job_matches"|"member_joined"|"role_changed"|"job_paused"|"job_removed"|"external_followup"|"external_stale"|"survey_pending"|"complete_profile"|"feature_announcement"|"meeting_invited"|"meeting_response"|"meeting_changed"|"meeting_cancelled","post_report_reason": "spam"|"offensive"|"scam"|"other","post_status": "published"|"hidden","profile_visibility": "companies_only"|"public"|"hidden","question_type": "short_text"|"single_choice","rejection_reason": "experience"|"skills"|"other_profile"|"location"|"salary"|"filled","report_reason": "scam"|"fake"|"discrimination"|"other","report_status": "open"|"dismissed"|"actioned","response_badge": "new"|"fast"|"medium"|"slow","salary_basis": "gross"|"net","salary_period": "hour"|"month"|"year","salary_visibility": "private"|"applied_companies","search_end_reason": "filled"|"cancelled","seniority": "trainee"|"junior"|"semi_senior"|"senior"|"lead","skill_category": "language"|"framework"|"tool"|"data"|"design"|"marketing"|"soft","skill_level": "basic"|"intermediate"|"advanced"|"expert","user_role": "candidate"|"recruiter"|"admin","work_mode": "remote"|"hybrid"|"onsite"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "achievement_context": ["personal_project", "school", "freelance", "volunteering", "work", "hackathon", "other"],"actor_type": ["candidate", "recruiter", "system"],"app_locale": ["es", "en"],"application_status": ["received", "viewed", "in_review", "shortlisted", "interview", "hired", "rejected", "no_response", "withdrawn", "job_closed"],"availability": ["immediate", "two_weeks", "freelance_only", "not_looking"],"calendar_event_kind": ["meeting", "reminder", "birthday", "other"],"company_size": ["1-10", "11-50", "51-200", "201-1000", "1000+"],"company_stage": ["pre_seed", "seed", "series_a_plus", "bootstrapped", "established"],"company_status": ["unclaimed", "active", "suspended"],"conversation_state": ["accepted", "request", "ignored"],"currency": ["USD", "ARS", "EUR", "BRL", "MXN", "CLP", "COP", "UYU"],"email_status": ["pending", "sent", "failed"],"employment_type": ["full_time", "part_time", "contract", "internship", "freelance"],"external_stage": ["applied", "contacted", "interview", "offer", "hired", "rejected", "no_response"],"import_provider": ["manual", "greenhouse", "lever", "ashby", "workable"],"job_source": ["native", "imported"],"job_status": ["draft", "published", "closed", "hidden", "ended"],"meeting_invitation_status": ["pending", "accepted", "declined", "cancelled"],"member_role": ["owner", "member"],"message_report_reason": ["spam", "scam", "offensive", "other"],"notification_kind": ["application_status", "new_applicant", "post_liked", "company_liked", "job_matches", "member_joined", "role_changed", "job_paused", "job_removed", "external_followup", "external_stale", "survey_pending", "complete_profile", "feature_announcement", "meeting_invited", "meeting_response", "meeting_changed", "meeting_cancelled"],"post_report_reason": ["spam", "offensive", "scam", "other"],"post_status": ["published", "hidden"],"profile_visibility": ["companies_only", "public", "hidden"],"question_type": ["short_text", "single_choice"],"rejection_reason": ["experience", "skills", "other_profile", "location", "salary", "filled"],"report_reason": ["scam", "fake", "discrimination", "other"],"report_status": ["open", "dismissed", "actioned"],"response_badge": ["new", "fast", "medium", "slow"],"salary_basis": ["gross", "net"],"salary_period": ["hour", "month", "year"],"salary_visibility": ["private", "applied_companies"],"search_end_reason": ["filled", "cancelled"],"seniority": ["trainee", "junior", "semi_senior", "senior", "lead"],"skill_category": ["language", "framework", "tool", "data", "design", "marketing", "soft"],"skill_level": ["basic", "intermediate", "advanced", "expert"],"user_role": ["candidate", "recruiter", "admin"],"work_mode": ["remote", "hybrid", "onsite"]
          }
        }
} as const
