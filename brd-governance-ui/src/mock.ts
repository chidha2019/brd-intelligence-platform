import type {
  Activity,
  AppMode,
  Approval,
  CanonicalizationResult,
  GovernanceRule,
  MappingRow,
  ValidationFinding,
} from './types'

const workflowId = '948624b7-dccb-4c13-8a40-cb03c4a501d3'
const documentId = 'c2c24289-df83-4199-aaac-eff62744d0b6'

const entities = [
  {
    name: 'Customer',
    description: 'Golden retail-banking customer identity and master profile.',
    attributes: [
      ['Customer Identifier', 'STRING', 'Critical', 'Confidential'],
      ['Full Name', 'STRING', 'Critical', 'PII'],
      ['Date of Birth', 'DATE', 'Critical', 'PII'],
      ['Customer Status', 'STRING', 'High', 'Internal'],
      ['Customer Segment', 'STRING', 'High', 'Internal'],
      ['Risk Rating', 'STRING', 'Critical', 'Restricted'],
    ],
  },
  {
    name: 'Contact',
    description: 'Customer communication preferences and consent.',
    attributes: [
      ['Email Address', 'STRING', 'Critical', 'PII'],
      ['Mobile Number', 'STRING', 'Critical', 'PII'],
      ['Preferred Contact Channel', 'STRING', 'Medium', 'Internal'],
      ['Consent Status', 'BOOLEAN', 'Critical', 'Restricted'],
    ],
  },
  {
    name: 'Account',
    description: 'Core banking deposit and current-account relationships.',
    attributes: [
      ['Account Identifier', 'STRING', 'Critical', 'Confidential'],
      ['Account Type', 'STRING', 'High', 'Internal'],
      ['Account Status', 'STRING', 'High', 'Internal'],
      ['Relationship Type', 'STRING', 'Medium', 'Internal'],
    ],
  },
  {
    name: 'Card Account',
    description: 'Credit-card ownership and relationship records.',
    attributes: [
      ['Card Account Identifier', 'STRING', 'Critical', 'Confidential'],
      ['Cardholder Role', 'STRING', 'Medium', 'Internal'],
      ['Card Account Status', 'STRING', 'High', 'Internal'],
    ],
  },
  {
    name: 'Loan Account',
    description: 'Borrower and loan servicing relationships.',
    attributes: [
      ['Loan Account Identifier', 'STRING', 'Critical', 'Confidential'],
      ['Borrower Role', 'STRING', 'High', 'Internal'],
      ['Loan Account Status', 'STRING', 'High', 'Internal'],
    ],
  },
  {
    name: 'Branch',
    description: 'Customer servicing branch and operating region.',
    attributes: [
      ['Branch Identifier', 'STRING', 'High', 'Internal'],
      ['Branch Name', 'STRING', 'Medium', 'Public'],
      ['Servicing Region', 'STRING', 'Medium', 'Internal'],
    ],
  },
  {
    name: 'KYC Record',
    description: 'Customer verification, compliance, and risk evidence.',
    attributes: [
      ['KYC Status', 'STRING', 'Critical', 'Restricted'],
      ['Verification Date', 'DATE', 'Critical', 'Restricted'],
      ['Risk Classification', 'STRING', 'Critical', 'Restricted'],
    ],
  },
  {
    name: 'Digital Profile',
    description: 'Digital banking profile and engagement signals.',
    attributes: [
      ['Digital Channel', 'STRING', 'Medium', 'Internal'],
      ['Profile Status', 'STRING', 'High', 'Internal'],
      ['Last Activity Date', 'TIMESTAMP', 'Medium', 'Internal'],
    ],
  },
].map((entity, entityIndex) => ({
  ...entity,
  entityId: `ENT-${String(entityIndex + 1).padStart(3, '0')}`,
  attributes: entity.attributes.map(([name, dataType, criticality, classification], index) => ({
    attributeId: `ATTR-${entityIndex + 1}-${index + 1}`,
    name,
    entityName: entity.name,
    dataType,
    criticality,
    classification,
  })),
}))

const systemNames = [
  'Core Banking System',
  'Salesforce CRM',
  'Credit Card Platform',
  'Loan Origination System',
  'KYC and Compliance Platform',
  'Mobile Banking Platform',
  'Internet Banking Platform',
]

const datasetNames = [
  'core_customer',
  'core_account',
  'core_branch',
  'salesforce_contact',
  'card_account',
  'cardholder_relationship',
  'loan_account',
  'loan_borrower_relationship',
  'kyc_record',
  'internet_profile_event',
  'mobile_profile_event',
]

const dqNames = [
  'Customer identifier completeness',
  'Customer identifier uniqueness',
  'Customer name completeness',
  'Email validity',
  'Mobile validity',
  'Birth date plausibility',
  'Relationship referential integrity',
  'KYC status consistency',
  'Consent value validity',
  'Digital timestamp validity',
  'Source dataset availability',
  'Semantic completeness',
]

const businessRuleNames = [
  'One active golden customer record',
  'Customer identifier remains immutable',
  'Contact preference requires consent',
  'Active accounts require a customer',
  'Cardholder relationship must resolve',
  'Loan borrower must be verified',
  'Servicing branch must be active',
  'KYC verification remains current',
  'Digital activity uses UTC timestamps',
  'High-risk customers require review',
]

const makeRules = (names: string[], prefix: string): GovernanceRule[] =>
  names.map((title, index) => ({
    ruleId: `${prefix}-${String(index + 1).padStart(3, '0')}`,
    title,
    description: `${title} must be evaluated before publication to the governed customer view.`,
    severity: index < 4 ? 'CRITICAL' : index < 8 ? 'HIGH' : 'MEDIUM',
    ruleType: prefix === 'DQ' ? ['Completeness', 'Uniqueness', 'Validity', 'Consistency'][index % 4] : 'Business',
    relatedEntity: entities[index % entities.length].name,
  }))

export const emptyCanonical: CanonicalizationResult = {
  status: 'PENDING',
  seal: '',
  durationMillis: 0,
  artifact: {
    artifact: {
      documentId: '',
      workflowId: '',
      artifactType: 'CANONICAL_BRD',
      schemaVersion: '1.0.0',
      artifactVersion: 'NONE',
      status: 'PENDING',
    },
    document: {
      title: 'No document uploaded',
      project: '',
      businessUnit: '',
      version: '',
      filename: '',
      businessOwner: '',
    },
    sections: [],
    businessObjectives: [],
    businessEntities: [],
    businessTermCandidates: [],
    sourceSystems: [],
    sourceDatasets: [],
    businessRequirements: [],
    businessRules: [],
    dataQualityRules: [],
    validation: { valid: false, errors: [], warnings: [] },
  },
}

export function createAppSnapshot(mode: AppMode) {
  if (mode === 'demo') {
    return {
      canonical: demoCanonical,
      findings: initialFindings,
      approvals: initialApprovals,
      activity: initialActivity,
      mappings: initialMappings,
    }
  }

  return {
    canonical: emptyCanonical,
    findings: [] as ValidationFinding[],
    approvals: [] as Approval[],
    activity: [] as Activity[],
    mappings: [] as MappingRow[],
  }
}

export const demoCanonical: CanonicalizationResult = {
  status: 'SEALED',
  seal: '4eaa84f0d88fd1ddcf12e93f8d54370879e3e8c6226b08e32f4bc9514c315f18',
  durationMillis: 1837,
  artifact: {
    artifact: {
      documentId,
      workflowId,
      artifactType: 'CANONICAL_BRD',
      schemaVersion: '1.0.0',
      artifactVersion: 'CANONICAL-1.0',
      status: 'SEALED',
      createdAt: '2026-08-24T14:32:00Z',
    },
    document: {
      title: 'Customer 360 Business Requirements',
      project: 'Customer 360 Data Integration',
      businessUnit: 'Retail Banking',
      version: '1.0',
      filename: 'Customer360_Business_Requirements_Document.docx',
      businessOwner: 'Priya Raman · Chief Data Office',
    },
    sections: [
      'Executive summary',
      'Business objectives',
      'Scope and exclusions',
      'Source systems',
      'Business entities',
      'Business requirements',
      'Business rules',
      'Data quality controls',
      'Security and privacy',
      'Acceptance criteria',
    ].map((title, index) => ({ sectionId: `SEC-${index + 1}`, title })),
    businessObjectives: [
      { objectiveId: 'OBJ-001', description: 'Deliver a trusted, governed Customer 360 golden profile.' },
      { objectiveId: 'OBJ-002', description: 'Automate bronze, silver, and gold ingestion on Databricks.' },
      { objectiveId: 'OBJ-003', description: 'Enforce enterprise data-quality controls before publication.' },
    ],
    businessEntities: entities,
    sourceSystems: systemNames.map((name, index) => ({
      systemId: `SYS-${String(index + 1).padStart(3, '0')}`,
      name,
      description: `Governed enterprise source for ${name.toLowerCase()}.`,
    })),
    sourceDatasets: datasetNames.map((table, index) => ({
      datasetId: `DS-${String(index + 1).padStart(3, '0')}`,
      catalog: 'customer360_demo',
      schema: 'bronze',
      table,
      qualifiedName: `customer360_demo.bronze.${table}`,
      sourceSystem: systemNames[index % systemNames.length],
      businessMeaning: `Physical source dataset supporting ${table.replaceAll('_', ' ')}.`,
    })),
    businessTermCandidates: entities.flatMap((entity, entityIndex) => [
      {
        candidateId: `TERM-E-${entityIndex + 1}`,
        name: entity.name,
        conceptType: 'ENTITY',
        relatedEntity: entity.name,
        glossaryStatus: 'PENDING_VALIDATION',
      },
      ...entity.attributes.map((attribute, attributeIndex) => ({
        candidateId: `TERM-A-${entityIndex + 1}-${attributeIndex + 1}`,
        name: attribute.name,
        conceptType: 'ATTRIBUTE',
        relatedEntity: entity.name,
        glossaryStatus: 'PENDING_VALIDATION',
      })),
    ]),
    businessRequirements: [
      { requirementId: 'BR-001', title: 'Unified customer golden profile' },
      { requirementId: 'BR-002', title: 'Daily governed account relationship refresh' },
      { requirementId: 'BR-003', title: 'Consent-aware customer contact publishing' },
      { requirementId: 'BR-004', title: 'End-to-end requirement-to-pipeline lineage' },
    ],
    businessRules: makeRules(businessRuleNames, 'RULE'),
    dataQualityRules: makeRules(dqNames, 'DQ'),
    validation: { valid: true, errors: [], warnings: [] },
  },
}

export const initialFindings: ValidationFinding[] = [
  ...demoCanonical.artifact.businessTermCandidates.map((term, index): ValidationFinding => ({
    id: `F-TERM-${index + 1}`,
    asset: term.name,
    category: term.conceptType === 'ENTITY' ? 'Business entity' : 'Business term',
    platform: 'Collibra',
    status: index === 14 || index === 31 ? 'MISSING' : index === 23 ? 'REVIEW' : 'VALIDATED',
    confidence: index === 14 || index === 31 ? 0 : index === 23 ? 0.78 : index % 7 === 0 ? 0.96 : 1,
    detail:
      index === 14 || index === 31
        ? 'No approved glossary asset found in visible Collibra domains.'
        : index === 23
          ? 'A similar asset exists but requires steward confirmation.'
          : 'Approved governed asset matched in the business glossary.',
    owner: ['Data Steward', 'Retail Governance', 'Privacy Office'][index % 3],
  })),
  ...demoCanonical.artifact.sourceSystems.map((system, index): ValidationFinding => ({
    id: `F-SYS-${index + 1}`,
    asset: system.name,
    category: 'Source system',
    platform: 'Collibra',
    status: 'VALIDATED',
    confidence: 1,
    detail: 'Governed source-system asset matched in the Collibra catalog.',
    owner: 'Enterprise Architecture',
  })),
  ...demoCanonical.artifact.businessRules.map((rule, index): ValidationFinding => ({
    id: `F-RULE-${index + 1}`,
    asset: rule.title,
    category: 'Business rule',
    platform: 'Collibra',
    status: 'VALIDATED',
    confidence: 1,
    detail: 'Approved business rule matched in the governed Collibra domain.',
    owner: 'Retail Governance',
  })),
  ...demoCanonical.artifact.dataQualityRules.map((rule, index): ValidationFinding => ({
    id: `F-DQ-${index + 1}`,
    asset: rule.title,
    category: 'Data quality rule',
    platform: 'Collibra',
    status: index === 8 ? 'UNAPPROVED' : index === 11 ? 'MISSING' : 'VALIDATED',
    confidence: index === 11 ? 0 : 1,
    detail: index === 8 ? 'Matching rule exists but has Draft status.' : index === 11 ? 'Rule is not governed yet.' : 'Approved data quality control located.',
    owner: 'Data Quality Office',
  })),
  ...demoCanonical.artifact.sourceDatasets.map((dataset, index): ValidationFinding => ({
    id: `F-DS-${index + 1}`,
    asset: dataset.qualifiedName,
    category: 'Physical dataset',
    platform: 'Databricks',
    status: 'VALIDATED',
    confidence: 1,
    detail: 'Physical table exists in Unity Catalog and is accessible.',
    owner: 'Data Engineering',
  })),
]

export const initialApprovals: Approval[] = [
  { id: 'APR-2041', artifact: 'Customer 360 canonical specification', stage: 'Canonical approval', requestedBy: 'Ananya Shah', assignedTo: 'Daniel Brooks', age: '24 min', risk: 'Low', status: 'Approved' },
  { id: 'APR-2042', artifact: 'Customer 360 gap remediation plan', stage: 'Governance review', requestedBy: 'AI Governance Agent', assignedTo: 'Priya Raman', age: '12 min', risk: 'Medium', status: 'Pending' },
  { id: 'APR-2043', artifact: 'Source-to-target mapping v1.0', stage: 'STTM approval', requestedBy: 'Data Engineering', assignedTo: 'Marcus Chen', age: '8 min', risk: 'High', status: 'Pending' },
  { id: 'APR-2044', artifact: 'Lakeflow pipeline design v1.1', stage: 'Pipeline release', requestedBy: 'Pipeline Design Agent', assignedTo: 'Architecture Board', age: 'Just now', risk: 'High', status: 'Pending' },
]

export const demoPipelineGrid: import('./types').PipelineGridResponse = {
  qualifiedTable: 'customer360_demo.gold.active_customer_summary',
  totalRows: 8,
  columns: [
    { field: 'customer_id', headerName: 'Customer ID', type: 'STRING' },
    { field: 'full_name', headerName: 'Full Name', type: 'STRING' },
    { field: 'email', headerName: 'Email', type: 'STRING' },
    { field: 'risk_rating', headerName: 'Risk Rating', type: 'STRING' },
    { field: 'last_activity', headerName: 'Last Activity', type: 'TIMESTAMP' },
    { field: 'account_count', headerName: 'Account Count', type: 'INT' },
  ],
  rows: [
    { customer_id: 'C-10001', full_name: 'Alex Morgan', email: 'alex.morgan@bank.com', risk_rating: 'LOW', last_activity: '2026-08-24T08:12:00Z', account_count: 3 },
    { customer_id: 'C-10002', full_name: 'Priya Raman', email: 'priya.raman@bank.com', risk_rating: 'MEDIUM', last_activity: '2026-08-23T19:44:00Z', account_count: 2 },
    { customer_id: 'C-10003', full_name: 'Marcus Chen', email: 'marcus.chen@bank.com', risk_rating: 'LOW', last_activity: '2026-08-24T06:01:00Z', account_count: 5 },
    { customer_id: 'C-10004', full_name: 'Daniel Brooks', email: 'daniel.brooks@bank.com', risk_rating: 'HIGH', last_activity: '2026-08-22T11:30:00Z', account_count: 1 },
    { customer_id: 'C-10005', full_name: 'Ananya Shah', email: 'ananya.shah@bank.com', risk_rating: 'LOW', last_activity: '2026-08-24T09:55:00Z', account_count: 4 },
    { customer_id: 'C-10006', full_name: 'Jordan Lee', email: 'jordan.lee@bank.com', risk_rating: 'MEDIUM', last_activity: '2026-08-21T14:18:00Z', account_count: 2 },
    { customer_id: 'C-10007', full_name: 'Taylor Kim', email: 'taylor.kim@bank.com', risk_rating: 'LOW', last_activity: '2026-08-24T07:22:00Z', account_count: 6 },
    { customer_id: 'C-10008', full_name: 'Sam Rivera', email: 'sam.rivera@bank.com', risk_rating: 'REVIEW', last_activity: '2026-08-20T16:09:00Z', account_count: 1 },
  ],
}

export const initialMappings: MappingRow[] = [
  { id: 'MAP-001', source: 'bronze.core_customer.cust_id', target: 'silver.customer.customer_id', transformation: 'TRIM · CAST STRING', rule: 'DQ-001 · Not null', status: 'Resolved' },
  { id: 'MAP-002', source: 'bronze.core_customer.full_name', target: 'silver.customer.full_name', transformation: 'TRIM · INITCAP', rule: 'DQ-003 · Completeness', status: 'Resolved' },
  { id: 'MAP-003', source: 'bronze.core_customer.date_of_birth', target: 'silver.customer.date_of_birth', transformation: 'TO_DATE · YYYY-MM-DD', rule: 'DQ-006 · Valid date', status: 'Resolved' },
  { id: 'MAP-004', source: 'bronze.salesforce_contact.email', target: 'silver.customer_contact.email', transformation: 'LOWER · TRIM', rule: 'DQ-004 · Email format', status: 'Resolved' },
  { id: 'MAP-005', source: 'bronze.salesforce_contact.phone', target: 'silver.customer_contact.mobile', transformation: 'REGEXP_REPLACE', rule: 'DQ-005 · Mobile format', status: 'Resolved' },
  { id: 'MAP-006', source: 'bronze.kyc_record.risk_code', target: 'silver.customer.risk_rating', transformation: 'CASE mapping', rule: 'DQ-008 · KYC consistency', status: 'Review' },
  { id: 'MAP-007', source: 'bronze.core_account.account_no', target: 'silver.account.account_id', transformation: 'TRIM · CAST STRING', rule: 'DQ-007 · Referential integrity', status: 'Resolved' },
  { id: 'MAP-008', source: 'bronze.mobile_profile_event.event_ts', target: 'gold.customer_360.last_activity', transformation: 'MAX · TO_UTC_TIMESTAMP', rule: 'DQ-010 · Timestamp validity', status: 'Resolved' },
]

export const initialActivity: Activity[] = [
  { id: 'ACT-01', action: 'Canonical artifact sealed', description: 'CANONICAL-1.0 · SHA-256 verified', actor: 'Extraction Agent', time: '2 min ago', tone: 'success' },
  { id: 'ACT-02', action: 'Collibra catalog synchronized', description: '4 domains · 64 governed assets', actor: 'Governance Agent', time: '4 min ago', tone: 'info' },
  { id: 'ACT-03', action: 'Steward review requested', description: '3 glossary gaps require classification', actor: 'Gap Analysis Agent', time: '8 min ago', tone: 'warning' },
  { id: 'ACT-04', action: 'Unity Catalog metadata verified', description: '11 physical datasets · 100% coverage', actor: 'Metadata Agent', time: '12 min ago', tone: 'success' },
  { id: 'ACT-05', action: 'BRD uploaded and fingerprinted', description: 'Customer360_Business_Requirements_Document.docx', actor: 'Ananya Shah', time: '15 min ago', tone: 'purple' },
]

export const liveWorkflowStages = [
  { key: 'BRD_INTAKE', label: 'BRD intake', owner: 'Specification agent', progress: 0 },
  { key: 'CANONICAL_EXTRACTION', label: 'Canonical', owner: 'Deterministic parser', progress: 0 },
  { key: 'GOVERNANCE_VALIDATION', label: 'Governance', owner: 'Collibra agent', progress: 0 },
  { key: 'METADATA_VALIDATION', label: 'Metadata', owner: 'Databricks agent', progress: 0 },
  { key: 'GAP_ANALYSIS', label: 'Gap analysis', owner: 'Review agent', progress: 0 },
  { key: 'STTM_GENERATION', label: 'STTM', owner: 'Mapping agent', progress: 0 },
  { key: 'APPROVAL', label: 'Approval', owner: 'Human steward', progress: 0 },
  { key: 'PIPELINE_DESIGN', label: 'Pipeline', owner: 'Lakeflow agent', progress: 0 },
]

export const workflowStages = [
  { key: 'BRD_INTAKE', label: 'BRD intake', owner: 'Specification agent', progress: 100 },
  { key: 'CANONICAL_EXTRACTION', label: 'Canonical', owner: 'Deterministic parser', progress: 100 },
  { key: 'GOVERNANCE_VALIDATION', label: 'Governance', owner: 'Collibra agent', progress: 92 },
  { key: 'METADATA_VALIDATION', label: 'Metadata', owner: 'Databricks agent', progress: 100 },
  { key: 'GAP_ANALYSIS', label: 'Gap analysis', owner: 'Review agent', progress: 78 },
  { key: 'STTM_GENERATION', label: 'STTM', owner: 'Mapping agent', progress: 88 },
  { key: 'APPROVAL', label: 'Approval', owner: 'Human steward', progress: 50 },
  { key: 'PIPELINE_DESIGN', label: 'Pipeline', owner: 'Lakeflow agent', progress: 36 },
]

export const chartSeries = [
  { day: 'Mon', governed: 28, technical: 19, gaps: 11 },
  { day: 'Tue', governed: 35, technical: 28, gaps: 9 },
  { day: 'Wed', governed: 42, technical: 35, gaps: 8 },
  { day: 'Thu', governed: 48, technical: 42, gaps: 7 },
  { day: 'Fri', governed: 56, technical: 48, gaps: 5 },
  { day: 'Sat', governed: 61, technical: 54, gaps: 4 },
  { day: 'Sun', governed: 68, technical: 61, gaps: 3 },
]
