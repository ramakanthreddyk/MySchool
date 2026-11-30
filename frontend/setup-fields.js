// Generated setup fields from canonical OpenAPI.
export const setupFields = {
  "schools": [
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "code",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "board_code",
      "type": "string",
      "maxLength": 64,
      "required": false,
      "nullable": true
    },
    {
      "name": "primary_language",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "calendar_timezone",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    }
  ],
  "campuses": [
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "code",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "address",
      "type": "string",
      "maxLength": 4000,
      "required": true,
      "nullable": false
    },
    {
      "name": "timezone",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    }
  ],
  "accounting_entities": [
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "legal_identifier",
      "type": "string",
      "maxLength": 64,
      "required": false,
      "nullable": true
    },
    {
      "name": "currency",
      "type": "string",
      "maxLength": 3,
      "required": true,
      "nullable": false
    },
    {
      "name": "country_code",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    }
  ],
  "academic_years": [
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "label",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "starts_on",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    },
    {
      "name": "ends_on",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    }
  ],
  "terms": [
    {
      "name": "academic_year_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "sequence",
      "type": "integer",
      "minimum": 1,
      "required": true,
      "nullable": false
    },
    {
      "name": "starts_on",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    },
    {
      "name": "ends_on",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    }
  ],
  "campus_accounting_assignments": [
    {
      "name": "campus_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "accounting_entity_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "charge_category",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "effective_from",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    },
    {
      "name": "effective_to",
      "type": "string",
      "format": "date",
      "required": false,
      "nullable": true
    }
  ],
  "students": [
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "local_reference",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "legal_name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "preferred_name",
      "type": "string",
      "maxLength": 200,
      "required": false,
      "nullable": true
    },
    {
      "name": "birth_date",
      "type": "string",
      "format": "date",
      "required": false,
      "nullable": true
    },
    {
      "name": "gender_code",
      "type": "string",
      "maxLength": 64,
      "required": false,
      "nullable": true
    },
    {
      "name": "photo_asset_id",
      "type": "string",
      "format": "uuid",
      "required": false,
      "nullable": true
    }
  ],
  "guardians": [
    {
      "name": "legal_name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "preferred_language",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "contact_visibility",
      "type": "string",
      "enum": [
        "normal",
        "restricted"
      ],
      "required": true,
      "nullable": false
    }
  ],
  "guardian_links": [
    {
      "name": "student_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "guardian_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "relationship",
      "type": "string",
      "maxLength": 64,
      "enum": [
        "parent",
        "guardian",
        "carer"
      ],
      "required": true,
      "nullable": false
    },
    {
      "name": "authority_evidence_id",
      "type": "string",
      "format": "uuid",
      "required": false,
      "nullable": true
    },
    {
      "name": "effective_from",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    },
    {
      "name": "effective_to",
      "type": "string",
      "format": "date",
      "required": false,
      "nullable": true
    }
  ],
  "enrolments": [
    {
      "name": "student_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "programme_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "academic_year_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "section_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "effective_from",
      "type": "string",
      "format": "date",
      "required": true,
      "nullable": false
    },
    {
      "name": "effective_to",
      "type": "string",
      "format": "date",
      "required": false,
      "nullable": true
    },
    {
      "name": "billable",
      "type": "boolean",
      "required": true,
      "nullable": false
    },
    {
      "name": "source_application_id",
      "type": "string",
      "format": "uuid",
      "required": false,
      "nullable": true
    }
  ],
  "programmes": [
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "code",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "parallel_allowed",
      "type": "boolean",
      "required": true,
      "nullable": false
    }
  ],
  "grades": [
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "programme_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "code",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "progression_sequence",
      "type": "integer",
      "minimum": 1,
      "maximum": 1000,
      "required": false,
      "nullable": true
    }
  ],
  "sections": [
    {
      "name": "academic_year_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "grade_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "programme_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "campus_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "capacity",
      "type": "integer",
      "minimum": 1,
      "maximum": 1000,
      "required": true,
      "nullable": false
    },
    {
      "name": "status",
      "type": "string",
      "enum": [
        "draft",
        "active"
      ],
      "editOnly": true
    }
  ],
  "subjects": [
    {
      "name": "school_id",
      "type": "string",
      "format": "uuid",
      "required": true,
      "nullable": false
    },
    {
      "name": "code",
      "type": "string",
      "maxLength": 64,
      "required": true,
      "nullable": false
    },
    {
      "name": "name",
      "type": "string",
      "maxLength": 200,
      "required": true,
      "nullable": false
    },
    {
      "name": "status",
      "type": "string",
      "enum": [
        "active",
        "retired"
      ],
      "editOnly": true
    }
  ]
};
