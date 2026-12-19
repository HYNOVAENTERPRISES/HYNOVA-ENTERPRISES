-- Additive Preview-first product and Kenyan market intelligence model.
-- Web listings are directional market research only. They never enter supplier cost history or quotation totals.
CREATE TABLE IF NOT EXISTS hynova_intelligence_sources (
  source_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  source_url TEXT NOT NULL,
  title TEXT NOT NULL,
  publisher TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN (
    'MANUFACTURER_DOCUMENT','MANUFACTURER_DIRECTORY','KENYAN_RETAIL_LISTING',
    'KENYAN_DISTRIBUTOR','GOVERNMENT','STANDARD','OTHER'
  )),
  verification_status TEXT NOT NULL CHECK (verification_status IN (
    'PRIMARY_SOURCE_CAPTURED','PUBLIC_LISTING_UNVERIFIED','AI_GROUNDED_UNREVIEWED','HUMAN_REVIEWED'
  )),
  published_on TEXT,
  captured_at TEXT NOT NULL,
  content_hash TEXT,
  notes TEXT,
  captured_by TEXT REFERENCES users(user_id),
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  review_notes TEXT,
  UNIQUE (organization_id, source_id),
  UNIQUE (organization_id, source_url)
);

CREATE TABLE IF NOT EXISTS hynova_product_model_mappings (
  mapping_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  hynova_sku TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  manufacturer_model TEXT NOT NULL,
  source_id TEXT NOT NULL,
  mapping_status TEXT NOT NULL DEFAULT 'CANDIDATE'
    CHECK (mapping_status IN ('CANDIDATE','TECHNICALLY_VERIFIED','REJECTED')),
  notes TEXT,
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, mapping_id),
  UNIQUE (organization_id, hynova_sku, manufacturer, manufacturer_model),
  FOREIGN KEY (organization_id, source_id)
    REFERENCES hynova_intelligence_sources(organization_id, source_id)
);

CREATE TABLE IF NOT EXISTS hynova_product_facts (
  fact_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  hynova_sku TEXT,
  manufacturer_model TEXT,
  fact_key TEXT NOT NULL,
  fact_value_json TEXT NOT NULL,
  unit TEXT,
  source_id TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'SOURCE_CLAIM'
    CHECK (verification_status IN ('SOURCE_CLAIM','TECHNICALLY_REVIEWED','HYNOVA_APPROVED','REJECTED')),
  notes TEXT,
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, source_id)
    REFERENCES hynova_intelligence_sources(organization_id, source_id)
);
CREATE INDEX IF NOT EXISTS idx_hynova_product_facts_sku
  ON hynova_product_facts(organization_id, hynova_sku, verification_status);

CREATE TABLE IF NOT EXISTS hynova_market_price_observations (
  observation_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  hynova_sku TEXT,
  external_product_identity TEXT NOT NULL,
  supplier_candidate_id TEXT,
  listed_price_kes INTEGER NOT NULL CHECK (listed_price_kes >= 0),
  vat_basis TEXT NOT NULL CHECK (vat_basis IN ('EX_VAT','INCL_VAT','UNKNOWN')),
  availability_claim TEXT,
  terms_claim TEXT,
  observed_on TEXT NOT NULL,
  source_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'RESEARCH_ESTIMATE'
    CHECK (status IN ('RESEARCH_ESTIMATE','SUPERSEDED')),
  notes TEXT,
  recorded_by TEXT REFERENCES users(user_id),
  recorded_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, source_id)
    REFERENCES hynova_intelligence_sources(organization_id, source_id)
);
CREATE INDEX IF NOT EXISTS idx_hynova_market_prices_sku_date
  ON hynova_market_price_observations(organization_id, hynova_sku, observed_on DESC);

CREATE TABLE IF NOT EXISTS hynova_product_compatibility_rules (
  rule_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  rule_code TEXT NOT NULL,
  hynova_sku TEXT,
  manufacturer_model TEXT,
  rule_kind TEXT NOT NULL CHECK (rule_kind IN ('COMPATIBILITY','CAPACITY','DEPENDENCY','SAFETY')),
  rule_json TEXT NOT NULL,
  source_id TEXT NOT NULL,
  evidence_status TEXT NOT NULL DEFAULT 'SOURCE_BACKED'
    CHECK (evidence_status IN ('SOURCE_BACKED','TECHNICALLY_REVIEWED','HYNOVA_APPROVED')),
  notes TEXT,
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, rule_code),
  FOREIGN KEY (organization_id, source_id)
    REFERENCES hynova_intelligence_sources(organization_id, source_id)
);

CREATE TABLE IF NOT EXISTS hynova_bom_templates (
  template_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  template_code TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','TECHNICAL_REVIEW','APPROVED','RETIRED')),
  assumptions_json TEXT NOT NULL DEFAULT '[]',
  unresolved_items_json TEXT NOT NULL DEFAULT '[]',
  source_id TEXT,
  created_by TEXT REFERENCES users(user_id),
  reviewed_by TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  UNIQUE (organization_id, template_id),
  UNIQUE (organization_id, template_code, version),
  FOREIGN KEY (organization_id, source_id)
    REFERENCES hynova_intelligence_sources(organization_id, source_id)
);
CREATE TABLE IF NOT EXISTS hynova_bom_template_lines (
  line_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  template_id TEXT NOT NULL,
  line_code TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('CATALOGUE_SKU','UNMAPPED_DEPENDENCY')),
  hynova_sku TEXT,
  component_description TEXT NOT NULL,
  quantity REAL,
  quantity_rule TEXT,
  is_required INTEGER NOT NULL CHECK (is_required IN (0,1)),
  unresolved_reason TEXT,
  source_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, line_id),
  UNIQUE (organization_id, template_id, line_code),
  FOREIGN KEY (organization_id, template_id)
    REFERENCES hynova_bom_templates(organization_id, template_id),
  FOREIGN KEY (organization_id, source_id)
    REFERENCES hynova_intelligence_sources(organization_id, source_id)
);

CREATE TABLE IF NOT EXISTS hynova_product_intelligence_events (
  event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('SOURCE','FACT','MARKET_OBSERVATION','COMPATIBILITY_RULE','BOM_TEMPLATE','RESEARCH_SESSION')),
  entity_ref TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(user_id),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hynova_intelligence_events
  ON hynova_product_intelligence_events(organization_id, entity_type, entity_ref, created_at DESC);

CREATE TABLE IF NOT EXISTS hynova_product_research_sessions (
  session_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  requested_by TEXT REFERENCES users(user_id),
  stakeholder_type TEXT NOT NULL CHECK (stakeholder_type IN ('CUSTOMER','TECHNICIAN','SUPPLIER','MANAGEMENT')),
  query_text TEXT NOT NULL,
  hynova_sku TEXT,
  model_name TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  citations_json TEXT NOT NULL DEFAULT '[]',
  research_status TEXT NOT NULL DEFAULT 'UNREVIEWED'
    CHECK (research_status IN ('UNREVIEWED','REVIEWED','REJECTED')),
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  review_notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hynova_research_sessions
  ON hynova_product_research_sessions(organization_id, research_status, created_at DESC);

-- Initial authoritative manufacturer evidence for the exact catalogue model in SKU 0005.
INSERT OR IGNORE INTO hynova_intelligence_sources
(source_id,organization_id,source_url,title,publisher,source_type,verification_status,published_on,captured_at,notes)
VALUES
('src_hikvision_ds7104_datasheet','hynova-platform',
 'https://www.hikvision.com/content/dam/hikvision/products/S000000001/S000000002/S000000007/S000000032/OFR000061/M000000616/Data_Sheet/Datasheet-of-DS-7104NI-Q1_4P_M_Value-7-Series-NVR_V4.73.200_20230404.pdf',
 'DS-7104NI-Q1/4P/M Value 7 Series NVR Datasheet','Hikvision','MANUFACTURER_DOCUMENT','PRIMARY_SOURCE_CAPTURED','2023-04-04','2026-12-19T00:00:00Z',
 'Manufacturer source. Facts below are manufacturer-stated; HYNOVA technical approval is still pending.'),
('src_hikvision_africa_distributors','hynova-platform',
 'https://pro-av.hikvision.com/africa/Partners/channel-partners/find-a-distributor/',
 'Find a Distributor — Africa Channel Partners','Hikvision Africa','MANUFACTURER_DIRECTORY','PRIMARY_SOURCE_CAPTURED',NULL,'2026-12-19T00:00:00Z',
 'Hikvision directory is primary evidence for public listing only; independently confirm current authorization before onboarding.'),
('src_novatech_ds7104','hynova-platform','https://novatechtechnologies.co.ke/product/hikvision-4-ch-mini-1u-4-poe-nvr-ds-7104ni-q1-4p-m/',
 'Hikvision DS-7104NI-Q1/4P/M listing','Novatech Technologies','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 10,200 exclusive of VAT and claimed in-stock. Price, availability, warranty, supplier terms and relationship are unverified.'),
('src_urbanlink_ds7104','hynova-platform','https://urbanlinkcomputers.co.ke/product/hikvision-ds-7104ni-q1-4p-m-4ch-poe-nvr-kenya/',
 'Hikvision DS-7104NI-Q1/4P/M listing','Urbanlink Computers','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 11,500 and claimed in-stock. VAT basis, price, availability, warranty, supplier terms and relationship are unverified.'),
('src_incountry_ds7104','hynova-platform','https://incountrydistribution.co.ke/product/hikvision-ds-7104ni-q1-4p-m-nvr/',
 'Hikvision DS-7104NI-Q1/4P/M listing','Incountry Distribution','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 9,750 and claimed in-stock. VAT basis, price, availability, warranty, delivery claims and supplier relationship are unverified.'),
('src_qyvea_ds7104','hynova-platform','https://qyvea.co.ke/products/hikvision-ds-7104ni-q1-4p-m-4-ch-mini-1u-4-poe-nvr-1649',
 'Hikvision DS-7104NI-Q1/4P/M listing','Qyvea','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 15,550 and claimed ready-to-ship. VAT basis, price, availability, warranty, delivery/return terms and supplier relationship are unverified.'),
('src_encom_ds7104','hynova-platform','https://shop.encom.africa/p/hikvision-ds-7104ni-q1-4p-m/',
 'Hikvision DS-7104NI-Q1/4P/M listing','Encom Digital','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 12,950 ex VAT and KES 15,022 including 16% VAT; seller says to confirm price and availability. Not a supplier quote or approved cost.'),
('src_aiconic_ds7104','hynova-platform','https://aiconiccomputers.co.ke/product/hikvision-ds-7104ni-q1-4p-m-4-channel-nvr/',
 'Hikvision DS-7104NI-Q1/4P/M listing','Aiconic Computers','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 9,850 and claimed fast delivery. VAT basis, stock, warranty, delivery terms and supplier relationship are unverified.'),
('src_dialadeal_ds7104','hynova-platform','https://dialadeal.co.ke/p/hikvision-ds-7104ni-q1-4p-m-4-channel-poe-nvr/',
 'Hikvision DS-7104NI-Q1/4P/M listing','Dial a Deal','KENYAN_RETAIL_LISTING','PUBLIC_LISTING_UNVERIFIED',NULL,'2026-12-19T00:00:00Z',
 'Public listing displayed KES 7,500 and claimed warranty/delivery. VAT basis, stock, warranty scope, delivery terms and supplier relationship are unverified.');

-- Publicly discovered candidates remain DISCOVERED; this does not create supplier approval or a HYNOVA relationship.
INSERT OR IGNORE INTO hynova_supplier_candidates
(candidate_id,organization_id,supplier_name,source_type,evidence_reference,notes,status,discovered_by,created_at,updated_at)
VALUES
('cand_hikvision_hawkvision','hynova-platform','Hawkvision Technologies Ltd','RESEARCH','https://pro-av.hikvision.com/africa/Partners/channel-partners/find-a-distributor/','Listed by Hikvision Africa as a Kenya national distributor. Public directory claim; confirm current authorization and terms. Candidate only; no HYNOVA relationship or approval.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_hikvision_iken','hynova-platform','I KEN COMPUTERS LIMITED','RESEARCH','https://pro-av.hikvision.com/africa/Partners/channel-partners/find-a-distributor/','Listed by Hikvision Africa as a Kenya national distributor. Public directory claim; confirm current authorization and terms. Candidate only; no HYNOVA relationship or approval.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_hikvision_sapphire','hynova-platform','Sapphire Trading and Marketing Limited','RESEARCH','https://pro-av.hikvision.com/africa/Partners/channel-partners/find-a-distributor/','Listed by Hikvision Africa as a Kenya national distributor. Public directory claim; confirm current authorization and terms. Candidate only; no HYNOVA relationship or approval.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_hikvision_sdl','hynova-platform','Secure Digital Limited','RESEARCH','https://pro-av.hikvision.com/africa/Partners/channel-partners/find-a-distributor/','Listed by Hikvision Africa as a Kenya national distributor. Public directory claim; confirm current authorization and terms. Candidate only; no HYNOVA relationship or approval.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_novatech_ds7104','hynova-platform','Novatech Technologies','RESEARCH','https://novatechtechnologies.co.ke/product/hikvision-4-ch-mini-1u-4-poe-nvr-ds-7104ni-q1-4p-m/','Kenyan public product listing observed 2026-12-19. Price and stock are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_urbanlink_ds7104','hynova-platform','Urbanlink Computers','RESEARCH','https://urbanlinkcomputers.co.ke/product/hikvision-ds-7104ni-q1-4p-m-4ch-poe-nvr-kenya/','Kenyan public product listing observed 2026-12-19. Price and stock are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_incountry_ds7104','hynova-platform','Incountry Distribution','RESEARCH','https://incountrydistribution.co.ke/product/hikvision-ds-7104ni-q1-4p-m-nvr/','Kenyan public product listing observed 2026-12-19. Price and stock are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_qyvea_ds7104','hynova-platform','Qyvea','RESEARCH','https://qyvea.co.ke/products/hikvision-ds-7104ni-q1-4p-m-4-ch-mini-1u-4-poe-nvr-1649','Kenyan public product listing observed 2026-12-19. Price and availability are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_encom_ds7104','hynova-platform','Encom Digital','RESEARCH','https://shop.encom.africa/p/hikvision-ds-7104ni-q1-4p-m/','Kenyan public product listing observed 2026-12-19. Price and availability are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_aiconic_ds7104','hynova-platform','Aiconic Computers','RESEARCH','https://aiconiccomputers.co.ke/product/hikvision-ds-7104ni-q1-4p-m-4-channel-nvr/','Kenyan public product listing observed 2026-12-19. Price and availability are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z'),
('cand_dialadeal_ds7104','hynova-platform','Dial a Deal','RESEARCH','https://dialadeal.co.ke/p/hikvision-ds-7104ni-q1-4p-m-4-channel-poe-nvr/','Kenyan public product listing observed 2026-12-19. Price and availability are unverified. Candidate only; not an approved supplier or HYNOVA relationship.','DISCOVERED',NULL,'2026-12-19T00:00:00Z','2026-12-19T00:00:00Z');

-- Each web listing price is a dated market estimate, never an acquisition cost.
INSERT OR IGNORE INTO hynova_market_price_observations
(observation_id,organization_id,hynova_sku,external_product_identity,supplier_candidate_id,listed_price_kes,vat_basis,availability_claim,terms_claim,observed_on,source_id,status,notes,recorded_by,recorded_at)
VALUES
('mkt_ds7104_novatech_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_novatech_ds7104',10200,'EX_VAT','Listing says in stock','Listing says exclusive 16% VAT; seller terms unverified','2026-12-19','src_novatech_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z'),
('mkt_ds7104_urbanlink_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_urbanlink_ds7104',11500,'UNKNOWN','Listing says in stock',NULL,'2026-12-19','src_urbanlink_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z'),
('mkt_ds7104_incountry_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_incountry_ds7104',9750,'UNKNOWN','Listing says in stock','Listing claims Kenya-wide delivery; unverified','2026-12-19','src_incountry_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z'),
('mkt_ds7104_qyvea_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_qyvea_ds7104',15550,'UNKNOWN','Listing says ready to ship','Listing claims Nairobi/countrywide delivery and returns; unverified','2026-12-19','src_qyvea_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z'),
('mkt_ds7104_encom_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_encom_ds7104',12950,'EX_VAT','Seller says confirm availability','Listing states KES 15,022 including 16% VAT; seller says confirm current price and stock','2026-12-19','src_encom_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z'),
('mkt_ds7104_aiconic_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_aiconic_ds7104',9850,'UNKNOWN','Listing claims fast delivery','Listing advertises a 1-year warranty; scope unverified','2026-12-19','src_aiconic_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z'),
('mkt_ds7104_dialadeal_20261219','hynova-platform','HYN-SKU-0005','Hikvision DS-7104NI-Q1/4P/M','cand_dialadeal_ds7104',7500,'UNKNOWN','Listing claims delivery across Kenya','Listing claims manufacturer warranty; scope unverified','2026-12-19','src_dialadeal_ds7104','RESEARCH_ESTIMATE','Public listing; not a supplier quote, invoice or approved acquisition cost.',NULL,'2026-12-19T00:00:00Z');

-- Model identity is only a candidate until HYNOVA technical staff verify the internal SKU/model match.
INSERT OR IGNORE INTO hynova_product_model_mappings
(mapping_id,organization_id,hynova_sku,manufacturer,manufacturer_model,source_id,mapping_status,notes,created_at)
VALUES
('map_hyn_sku_0005_ds7104','hynova-platform','HYN-SKU-0005','Hikvision','DS-7104NI-Q1/4P/M','src_hikvision_ds7104_datasheet','CANDIDATE','Catalogue description contains this exact model string; confirm original workbook row and variant before technical approval.','2026-12-19T00:00:00Z');

-- Manufacturer-stated constraints are evidence-backed but not HYNOVA technical approval.
INSERT OR IGNORE INTO hynova_product_facts
(fact_id,organization_id,hynova_sku,manufacturer_model,fact_key,fact_value_json,unit,source_id,verification_status,notes,created_at)
VALUES
('fact_ds7104_ip_channels','hynova-platform','HYN-SKU-0005','DS-7104NI-Q1/4P/M','ip_camera_input_channels','4','channels','src_hikvision_ds7104_datasheet','SOURCE_CLAIM','Manufacturer datasheet fact; check the internal SKU/model mapping before use.','2026-12-19T00:00:00Z'),
('fact_ds7104_poe_ports','hynova-platform','HYN-SKU-0005','DS-7104NI-Q1/4P/M','poe_ports','4','ports','src_hikvision_ds7104_datasheet','SOURCE_CLAIM','Manufacturer datasheet fact; shared PoE power budget also applies.','2026-12-19T00:00:00Z'),
('fact_ds7104_poe_budget','hynova-platform','HYN-SKU-0005','DS-7104NI-Q1/4P/M','poe_power_budget','36','W','src_hikvision_ds7104_datasheet','SOURCE_CLAIM','Do not assume four cameras fit under total power budget without checking each camera draw.','2026-12-19T00:00:00Z'),
('fact_ds7104_bandwidth','hynova-platform','HYN-SKU-0005','DS-7104NI-Q1/4P/M','incoming_bandwidth','40','Mbps','src_hikvision_ds7104_datasheet','SOURCE_CLAIM','Combined camera bitrate must be verified against the manufacturer limit.','2026-12-19T00:00:00Z'),
('fact_ds7104_sata','hynova-platform','HYN-SKU-0005','DS-7104NI-Q1/4P/M','sata_interfaces','1','interface','src_hikvision_ds7104_datasheet','SOURCE_CLAIM','Manufacturer datasheet states up to 6TB per disk; retention requirement still determines storage selection.','2026-12-19T00:00:00Z'),
('fact_ds7104_max_ip_resolution','hynova-platform','HYN-SKU-0005','DS-7104NI-Q1/4P/M','max_ip_input_resolution','6','MP','src_hikvision_ds7104_datasheet','SOURCE_CLAIM','Input resolution is not equal to full-channel decode capability; use the detailed channel/decode limits.','2026-12-19T00:00:00Z');

-- Draft BOM template deliberately records missing dependencies rather than presenting guessed parts as validated.
INSERT OR IGNORE INTO hynova_bom_templates
(template_id,organization_id,template_code,version,title,status,assumptions_json,unresolved_items_json,source_id,created_at)
VALUES
('bom_draft_4ch_ip_cctv_v1','hynova-platform','IP-CCTV-4CH-INITIAL',1,'Four-channel IP CCTV — initial technical draft','DRAFT',
 '[{"assumption":"A recording system is in scope; survey and customer retention requirement are not yet supplied."}]',
 '["Confirm HYN-SKU-0005 maps to the exact model variant.","Select specific camera models and verify codec, resolution, bandwidth, PoE draw and compatibility.","Size HDD from retention, frame rate, motion/continuous recording and legal requirements.","Measure cable routes and confirm mounting/junction requirements at survey.","Confirm monitor, router/Internet and UPS scope."]',
 'src_hikvision_ds7104_datasheet','2026-12-19T00:00:00Z');

INSERT OR IGNORE INTO hynova_bom_template_lines
(line_id,organization_id,template_id,line_code,item_type,hynova_sku,component_description,quantity,quantity_rule,is_required,unresolved_reason,source_id,created_at)
VALUES
('bom_line_4ch_nvr','hynova-platform','bom_draft_4ch_ip_cctv_v1','NVR','CATALOGUE_SKU','HYN-SKU-0005','Hikvision 4-channel PoE NVR candidate',1,'One recorder for the four-camera input capacity stated in the cited datasheet.',1,'Confirm internal catalogue model mapping with HYNOVA technical staff.','src_hikvision_ds7104_datasheet','2026-12-19T00:00:00Z'),
('bom_line_4ch_camera','hynova-platform','bom_draft_4ch_ip_cctv_v1','CAMERA','UNMAPPED_DEPENDENCY',NULL,'Compatible IP camera models',4,'One per required view; confirm exact view count during survey.',1,'No exact camera SKU selected. Check model compatibility, codec, resolution, combined bitrate and power draw.','src_hikvision_ds7104_datasheet','2026-12-19T00:00:00Z'),
('bom_line_4ch_hdd','hynova-platform','bom_draft_4ch_ip_cctv_v1','STORAGE','UNMAPPED_DEPENDENCY',NULL,'Surveillance storage drive',NULL,'Capacity must be calculated from retention, camera bitrate, frame rate and recording mode.',1,'No drive SKU or capacity can be chosen until retention needs are confirmed.','src_hikvision_ds7104_datasheet','2026-12-19T00:00:00Z'),
('bom_line_4ch_cabling','hynova-platform','bom_draft_4ch_ip_cctv_v1','CABLING','UNMAPPED_DEPENDENCY',NULL,'Network cable and termination materials',NULL,'Measure cable routes on site; derive connectors and accessories from the approved routing plan.',1,'Cable length, connector count and installation route require a survey.','src_hikvision_ds7104_datasheet','2026-12-19T00:00:00Z'),
('bom_line_4ch_mounting','hynova-platform','bom_draft_4ch_ip_cctv_v1','MOUNTING','UNMAPPED_DEPENDENCY',NULL,'Mounting and weather protection accessories',NULL,'Select per camera location, substrate, exposure and manufacturer installation guidance.',1,'Exact junction boxes, mounts and weather protection depend on site and selected camera model.',NULL,'2026-12-19T00:00:00Z');

-- Capacity/dependency facts are not approved pairwise compatibility claims.
INSERT OR IGNORE INTO hynova_product_compatibility_rules
(rule_id,organization_id,rule_code,hynova_sku,manufacturer_model,rule_kind,rule_json,source_id,evidence_status,notes,created_at)
VALUES
('rule_ds7104_channel_capacity','hynova-platform','DS7104_IP_CHANNEL_CAPACITY','HYN-SKU-0005','DS-7104NI-Q1/4P/M','CAPACITY',
 '{"maxIpCameraChannels":4,"maxIncomingBandwidthMbps":40,"sharedPoePowerBudgetW":36,"maxIpInputResolutionMp":6,"hddInterfaces":1,"maxHddCapacityTb":6,"completeCameraCompatibility":"UNDETERMINED_WITHOUT_CAMERA_MODEL_AND_PER_CAMERA_CODEC_BITRATE_AND_POWER_DRAW"}',
 'src_hikvision_ds7104_datasheet','SOURCE_BACKED',
 'Source-backed capability limits only. Does not certify any particular camera pairing; HYNOVA technical review and exact SKU/model mapping are still required.','2026-12-19T00:00:00Z');
