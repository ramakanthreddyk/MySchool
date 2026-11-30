// Generated released module routing and field guards.
export const setupMeta = {
  "schools": {
    "owner": "tenancy",
    "immutable": [],
    "route": "/tenants/:tenantId/admin/schools",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "name",
      "code",
      "status",
      "board_code",
      "primary_language",
      "calendar_timezone"
    ],
    "statuses": [
      "draft",
      "active",
      "closing",
      "closed"
    ]
  },
  "campuses": {
    "owner": "tenancy",
    "immutable": [
      "school_id"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/campuses",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "school_id",
      "name",
      "code",
      "address",
      "timezone",
      "status"
    ],
    "statuses": [
      "active",
      "closing",
      "closed"
    ]
  },
  "accounting_entities": {
    "owner": "tenancy",
    "immutable": [
      "currency"
    ],
    "route": "/tenants/:tenantId/admin/accounting-entities",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "name",
      "legal_identifier",
      "currency",
      "country_code",
      "status"
    ],
    "statuses": [
      "active",
      "closing",
      "closed"
    ]
  },
  "academic_years": {
    "owner": "academic-structure",
    "immutable": [
      "school_id"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/academic-years",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "school_id",
      "label",
      "starts_on",
      "ends_on",
      "status"
    ],
    "statuses": [
      "draft",
      "active",
      "closed"
    ]
  },
  "terms": {
    "owner": "academic-structure",
    "immutable": [
      "academic_year_id"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/terms",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "academic_year_id",
      "name",
      "sequence",
      "starts_on",
      "ends_on",
      "status"
    ],
    "statuses": [
      "draft",
      "active",
      "closed"
    ]
  },
  "campus_accounting_assignments": {
    "owner": "tenancy",
    "immutable": [
      "campus_id",
      "accounting_entity_id",
      "charge_category"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/campus-accounting-assignments",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "campus_id",
      "accounting_entity_id",
      "charge_category",
      "effective_from",
      "effective_to"
    ],
    "statuses": []
  },
  "students": {
    "owner": "students",
    "immutable": [
      "school_id",
      "local_reference"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/students",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "school_id",
      "local_reference",
      "legal_name",
      "preferred_name",
      "birth_date",
      "gender_code",
      "photo_asset_id",
      "status",
      "merged_into_id"
    ],
    "statuses": [
      "prospect",
      "active",
      "inactive",
      "alumni",
      "merged"
    ]
  },
  "guardians": {
    "owner": "students",
    "immutable": [
      "contact_visibility"
    ],
    "route": "/tenants/:tenantId/admin/guardians",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "legal_name",
      "preferred_language",
      "contact_visibility",
      "status",
      "scope_school_ids"
    ],
    "statuses": [
      "active",
      "ended"
    ]
  },
  "guardian_links": {
    "owner": "students",
    "immutable": [
      "student_id",
      "guardian_id"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/guardian-links",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "student_id",
      "guardian_id",
      "relationship",
      "status",
      "authority_evidence_id",
      "effective_from",
      "effective_to",
      "verified_by_user_id",
      "school_id"
    ],
    "statuses": [
      "pending",
      "verified",
      "active",
      "restricted",
      "rejected",
      "revoked",
      "ended"
    ]
  },
  "enrolments": {
    "owner": "students",
    "immutable": [
      "student_id",
      "school_id",
      "programme_id",
      "academic_year_id",
      "section_id",
      "source_application_id",
      "effective_from"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/enrolments",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "student_id",
      "school_id",
      "programme_id",
      "academic_year_id",
      "section_id",
      "effective_from",
      "effective_to",
      "status",
      "billable",
      "source_application_id"
    ],
    "statuses": [
      "draft",
      "approved",
      "scheduled",
      "active",
      "ended",
      "cancelled"
    ]
  },
  "programmes": {
    "owner": "academic-structure",
    "immutable": [
      "school_id",
      "code",
      "parallel_allowed"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/programmes",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "school_id",
      "code",
      "name",
      "parallel_allowed",
      "status"
    ],
    "statuses": [
      "active",
      "retired"
    ]
  },
  "grades": {
    "owner": "academic-structure",
    "immutable": [
      "school_id",
      "programme_id",
      "code"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/grades",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "school_id",
      "programme_id",
      "code",
      "name",
      "progression_sequence",
      "status"
    ],
    "statuses": [
      "active",
      "retired"
    ]
  },
  "sections": {
    "owner": "academic-structure",
    "immutable": [
      "academic_year_id",
      "grade_id",
      "programme_id",
      "campus_id"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/sections",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "academic_year_id",
      "grade_id",
      "programme_id",
      "campus_id",
      "name",
      "capacity",
      "status",
      "school_id"
    ],
    "statuses": [
      "draft",
      "active",
      "closed"
    ]
  },
  "subjects": {
    "owner": "academic-structure",
    "immutable": [
      "school_id"
    ],
    "route": "/tenants/:tenantId/schools/:schoolId/subjects",
    "readFields": [
      "id",
      "tenant_id",
      "created_at",
      "updated_at",
      "version",
      "school_id",
      "code",
      "name",
      "status"
    ],
    "statuses": [
      "active",
      "retired"
    ]
  }
};
