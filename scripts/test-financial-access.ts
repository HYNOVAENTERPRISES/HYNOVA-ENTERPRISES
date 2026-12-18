import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasPlatformOrganizationRole, platformOrganizationRoleResponse, redactWorkflowFinancials } from '../functions/shared/financial-access';

const platformId = 'hynova-platform';
const financialRoles = ['OWNER', 'ADMIN', 'EXECUTIVE', 'FINANCE'];
assert.equal(hasPlatformOrganizationRole({tenantId:platformId,role:'FINANCE',platformAdmin:false}, platformId, financialRoles), true);
assert.equal(hasPlatformOrganizationRole({tenantId:platformId,role:'DISPATCH',platformAdmin:false}, platformId, financialRoles), false);
assert.equal(hasPlatformOrganizationRole({tenantId:platformId,role:'TECHNICIAN',platformAdmin:false}, platformId, financialRoles), false);
assert.equal(hasPlatformOrganizationRole({tenantId:'other-organization',role:'ADMIN',platformAdmin:false}, platformId, financialRoles), false);
assert.equal(hasPlatformOrganizationRole({tenantId:null,role:null,platformAdmin:true}, platformId, financialRoles), true);


const deniedFinanceRole = platformOrganizationRoleResponse({tenantId:platformId,role:'DISPATCH',platformAdmin:false}, platformId, financialRoles, 'Financial data restricted.');
assert.equal(deniedFinanceRole?.status, 403);
assert.deepEqual(await deniedFinanceRole?.json(), {success:false,error:'Financial data restricted.'});
const deniedOtherOrganization = platformOrganizationRoleResponse({tenantId:'another-tenant',role:'OWNER',platformAdmin:false}, platformId, ['OWNER','ADMIN','SALES','OPERATIONS','DISPATCH','EXECUTIVE','FINANCE'], 'Workflow access restricted.');
assert.equal(deniedOtherOrganization?.status, 403);
assert.deepEqual(await deniedOtherOrganization?.json(), {success:false,error:'Workflow access restricted.'});
assert.equal(platformOrganizationRoleResponse({tenantId:platformId,role:'FINANCE',platformAdmin:false}, platformId, financialRoles, 'denied'), null);

const row = {workflow_id:'wf_synthetic_security_fixture', customer_name:'Synthetic fixture', technician_payout_kes:4500, platform_fee_kes:900, payout_status:'PENDING', grand_total_kes:10000};
const dispatchResponse = redactWorkflowFinancials(row, 'DISPATCH', false);
assert.deepEqual(dispatchResponse, {workflow_id:row.workflow_id,customer_name:row.customer_name,grand_total_kes:row.grand_total_kes});
const financeResponse = redactWorkflowFinancials(row, 'FINANCE', false);
assert.equal(financeResponse.technician_payout_kes, 4500);
assert.equal(financeResponse.platform_fee_kes, 900);

const api = readFileSync(new URL('../functions/api/[[path]].ts', import.meta.url), 'utf8');
assert.ok(api.includes('redactWorkflowFinancials(row, auth.role, auth.platformAdmin)'));
assert.ok(api.includes("return json({ success: true, status: 'COMPLETED' });"));
assert.ok(!api.includes("status: 'COMPLETED', payout:"));
assert.ok(api.includes('hasPlatformOrganizationRole(auth, env.PLATFORM_ORGANIZATION_ID, roles)'));
const migration = readFileSync(new URL('../migrations/0017_canonical_catalogue_and_tenant_scope.sql', import.meta.url), 'utf8');
assert.match(migration, /INSERT OR IGNORE INTO hynova_product_catalogue/);
assert.match(migration, /NULL, NULL, NULL, NULL, is_active/);
assert.doesNotMatch(migration, /DROP\s+TABLE/i);
console.log('Financial authorization, response redaction, cross-organization denial and additive catalogue migration checks passed.');
