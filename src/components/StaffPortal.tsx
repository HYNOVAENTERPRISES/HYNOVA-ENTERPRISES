import React, { useEffect, useState } from 'react';
import { Activity, Bell, BriefcaseBusiness, ChevronLeft, ChevronRight, CircleUserRound, Command, LayoutDashboard, LogOut, Menu, Plus, Search, Settings2, ShieldCheck, Users, X, Moon, Sun, Palette } from 'lucide-react';
import { HynovaLogo } from './HynovaLogo';
import { getCurrentSignInMethods, updateCurrentAccountPassword } from '../services/authService';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';

type Identity = { email: string | null; role: string | null; platformAdmin: boolean; tenantId: string | null };
interface Props { onSignOut: () => void }
const STAFF_ROLES = new Set(['OWNER','SALES','OPERATIONS','FINANCE','DISPATCH','ADMIN','EXECUTIVE']);

const areas: Array<[string,string,string,string]> = [
  ['Customer records','Access customer information required for authorised work.','customers.view','SALES · OPERATIONS'],
  ['Contacts','Manage the unified people and company directory and relationship profiles.','customers.view','SALES · OPERATIONS · ADMIN'],
  ['Pipelines','Move enquiries and technician applications through their operational stages.','enquiries.view','SALES · OPERATIONS · ADMIN'],
  ['Business reporting','Review sales, delivery, CRM activity and authorised financial summaries.','dashboard.company','OWNER · ADMIN · FINANCE · EXECUTIVE'],
  ['Tasks and activity','Coordinate follow-ups, appointments and assigned team work.','projects.view','SALES · OPERATIONS · DISPATCH'],
  ['Conversations inbox','Keep customer and internal conversations together.','enquiries.view','SALES · OPERATIONS'],
  ['Quotations','Prepare and review quotations within your approval authority.','quotes.view','SALES · OPERATIONS · FINANCE · EXECUTIVE'],
  ['Project delivery','Coordinate surveys, procurement and project execution.','projects.view','OPERATIONS · FINANCE · EXECUTIVE'],
  ['Assigned jobs','View assigned work orders and coordinate technician schedules.','jobs.view_assigned','DISPATCH'],
  ['Finance and payments','Review costs, invoices, receipts and reconciliations.','payments.view','FINANCE · OWNER'],
  ['Team access and audit','Manage staff invitations, roles and access activity.','team.invite','OWNER · ADMIN']
];

export const StaffPortal: React.FC<Props> = ({ onSignOut }) => {
  const [identity,setIdentity] = useState<Identity|null>(null);
  const [workspaceRole,setWorkspaceRole] = useState('');
  const [permissions,setPermissions] = useState<string[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [accountOpen,setAccountOpen] = useState(false);
  const [currentPassword,setCurrentPassword] = useState('');
  const [newPassword,setNewPassword] = useState('');
  const [accountMessage,setAccountMessage] = useState('');
  const [accountBusy,setAccountBusy] = useState(false);
  const [inviteEmail,setInviteEmail] = useState('');
  const [inviteRole,setInviteRole] = useState('OPERATIONS');
  const [inviteBusy,setInviteBusy] = useState(false);
  const [inviteMessage,setInviteMessage] = useState('');
  const [inviteLink,setInviteLink] = useState('');
  const [activeArea,setActiveArea] = useState<string>('');
  const [workspaceSearch,setWorkspaceSearch] = useState('');
  const [liveSummary,setLiveSummary] = useState<Record<string, any> | null>(null);
  const [liveEnquiries,setLiveEnquiries] = useState<Array<Record<string, any>>>([]);
  const [selectedEnquiry,setSelectedEnquiry] = useState<Record<string,any>|null>(null);
  const [enquiryProfile,setEnquiryProfile] = useState<Record<string,any>|null>(null);
  const [profileLoading,setProfileLoading] = useState(false);
  const [profileError,setProfileError] = useState('');
  const [profileNote,setProfileNote] = useState('');
  const [noteSaving,setNoteSaving] = useState(false);
  const [enquiryView,setEnquiryView] = useState<'board'|'list'>('board');
  const [draggingLead,setDraggingLead] = useState('');

  const [enquiryError,setEnquiryError] = useState('');
  const [enquiryBusy,setEnquiryBusy] = useState(false);
  const [workspaceData,setWorkspaceData] = useState<Record<string, any[]> | null>(null);
  const [workspaceDataError,setWorkspaceDataError] = useState('');
  const [workspaceDataLoading,setWorkspaceDataLoading] = useState(false);
  const [customerDraft,setCustomerDraft] = useState({purchaserName:'',purchaserPhone:'',purchaserEmail:'',installationLocation:''});
  const [customerSaving,setCustomerSaving] = useState(false);
  const [customerMessage,setCustomerMessage] = useState('');
  const [customerView,setCustomerView] = useState<'board'|'list'>('board');
  const [quoteView,setQuoteView] = useState<'board'|'list'>('board');
  const [workspaceViews,setWorkspaceViews] = useState<Record<string,'board'|'list'>>({delivery:'board',assigned:'board',finance:'board',technicians:'board'});
  const [selectedCustomer,setSelectedCustomer] = useState<Record<string,any>|null>(null);
  const [customerProfileTab,setCustomerProfileTab] = useState('Overview');
  const [customerNote,setCustomerNote] = useState('');
  const [customerNoteSaving,setCustomerNoteSaving] = useState(false);
  const [customerProfileError,setCustomerProfileError] = useState('');
  const [financeRecords,setFinanceRecords] = useState<{invoices:any[];payments:any[]}>({invoices:[],payments:[]});
  const [crmTasks,setCrmTasks] = useState<Array<Record<string,any>>>([]);
  const [notionSyncHealth,setNotionSyncHealth] = useState<Record<string,any>|null>(null);
  const [notionSyncLoading,setNotionSyncLoading] = useState(false);
  const [notionSyncAction,setNotionSyncAction] = useState('');
  const [notionSyncError,setNotionSyncError] = useState('');
  const [notionStaffMappings,setNotionStaffMappings] = useState<Array<Record<string,any>>>([]);
  const [notionMappingUserId,setNotionMappingUserId] = useState('');
  const [notionMappingId,setNotionMappingId] = useState('');
  const [notionMappingBusy,setNotionMappingBusy] = useState(false);
  const [lifecycleJobs,setLifecycleJobs] = useState<Array<Record<string,any>>>([]);
  const [lifecycleJobId,setLifecycleJobId] = useState('');
  const [lifecycleData,setLifecycleData] = useState<Record<string,any>|null>(null);
  const [lifecycleLoading,setLifecycleLoading] = useState(false);
  const [lifecycleBusy,setLifecycleBusy] = useState(false);
  const [lifecycleError,setLifecycleError] = useState('');
  const [handoverEvidence,setHandoverEvidence] = useState('');
  const [handoverNotes,setHandoverNotes] = useState('');
  const [handoverCustomerAcknowledged,setHandoverCustomerAcknowledged] = useState(false);
  const [warrantyProvider,setWarrantyProvider] = useState('');
  const [warrantyReference,setWarrantyReference] = useState('');
  const [warrantyCoverage,setWarrantyCoverage] = useState('');
  const [warrantyMonths,setWarrantyMonths] = useState('12');
  const [nextMaintenanceDate,setNextMaintenanceDate] = useState('');
  const [maintenanceNotes,setMaintenanceNotes] = useState('');
  const [maintenanceServiceType,setMaintenanceServiceType] = useState('Preventive maintenance');


  const [crmConversations,setCrmConversations] = useState<Array<Record<string,any>>>([]);
  const [crmTaskTitle,setCrmTaskTitle] = useState('');
  const [crmTaskDescription,setCrmTaskDescription] = useState('');
  const [crmTaskDue,setCrmTaskDue] = useState('');
  const [crmTaskPriority,setCrmTaskPriority] = useState('Normal');
  const [crmTaskAssignee,setCrmTaskAssignee] = useState('');
  const [crmTaskCustomer,setCrmTaskCustomer] = useState('');
  const [crmMembers,setCrmMembers] = useState<Array<Record<string,any>>>([]);
  const [crmTaskBusy,setCrmTaskBusy] = useState(false);
  const [crmTaskError,setCrmTaskError] = useState('');
  const [crmInboxError,setCrmInboxError] = useState('');
  const [crmNewConversation,setCrmNewConversation] = useState('');
  const [crmNewConversationChannel,setCrmNewConversationChannel] = useState('internal');
  const [crmMessageChannel,setCrmMessageChannel] = useState('internal');
  const [selectedConversation,setSelectedConversation] = useState<Record<string,any>|null>(null);
  const [crmMessages,setCrmMessages] = useState<Array<Record<string,any>>>([]);
  const [crmMessageDraft,setCrmMessageDraft] = useState('');
  const [crmMessageBusy,setCrmMessageBusy] = useState(false);
  const [pipelineData,setPipelineData] = useState<{pipelines:Array<Record<string,any>>;items:Record<string,Array<Record<string,any>>>}>({pipelines:[],items:{}});
  const [pipelineLoading,setPipelineLoading] = useState(false);
  const [pipelineError,setPipelineError] = useState('');
  const [pipelineBusyItem,setPipelineBusyItem] = useState('');
  const [activePipelineTab,setActivePipelineTab] = useState('Enquiries');
  const [activeDeliveryTab,setActiveDeliveryTab] = useState('Jobs');
  const [contactDirectoryTab,setContactDirectoryTab] = useState('People');
  const [contactSearch,setContactSearch] = useState('');
  const [showAddContact,setShowAddContact] = useState(false);
  const [showAddCompany,setShowAddCompany] = useState(false);
  const [technicianApplications,setTechnicianApplications] = useState<Array<Record<string,any>>>([]);
  const [technicianApplicationsLoading,setTechnicianApplicationsLoading] = useState(false);
  const [technicianApplicationsError,setTechnicianApplicationsError] = useState('');
  const [technicianApplicationType,setTechnicianApplicationType] = useState<'ALL'|'INDIVIDUAL'|'COMPANY'>('ALL');
  const [selectedTechnicianApplication,setSelectedTechnicianApplication] = useState<Record<string,any>|null>(null);
  const [selectedPipelineRecord,setSelectedPipelineRecord] = useState<Record<string,any>|null>(null);

  const [sidebarCollapsed,setSidebarCollapsed] = useState(false);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const [crmNotifications,setCrmNotifications] = useState<Array<Record<string,any>>>([]);
  const [customerConversations,setCustomerConversations] = useState<Array<Record<string,any>>>([]);
  const [customerConversationTitle,setCustomerConversationTitle] = useState('');
  const [customerConversationChannel,setCustomerConversationChannel] = useState('internal');
  const [customerConversationError,setCustomerConversationError] = useState('');
  const [customerCrmActivities,setCustomerCrmActivities] = useState<Array<Record<string,any>>>([]);
  const [crmContacts,setCrmContacts] = useState<Array<Record<string,any>>>([]);
  const [selectedCrmContact,setSelectedCrmContact] = useState<Record<string,any>|null>(null);
  const [crmContactProfileTab,setCrmContactProfileTab] = useState('Overview');
  const [crmContactProfileLoading,setCrmContactProfileLoading] = useState(false);
  const [crmContactProfileError,setCrmContactProfileError] = useState('');
  const [crmCompanies,setCrmCompanies] = useState<Array<Record<string,any>>>([]);
  const [crmTags,setCrmTags] = useState<Array<Record<string,any>>>([]);
  const [crmReport,setCrmReport] = useState<Record<string,any>|null>(null);
  const [crmDashboardTasks,setCrmDashboardTasks] = useState<Array<Record<string,any>>>([]);
  const [crmReportError,setCrmReportError] = useState('');
  const [contactDraft,setContactDraft] = useState({firstName:'',lastName:'',email:'',phone:'',companyId:'',source:'Staff entry'});
  const [companyDraft,setCompanyDraft] = useState({name:'',email:'',phone:'',website:'',industry:''});
  const [tagDraft,setTagDraft] = useState('');
  const [customFieldDraft,setCustomFieldDraft] = useState({label:'',entityType:'contact',fieldType:'text'});
  const [crmCustomFields,setCrmCustomFields] = useState<Array<Record<string,any>>>([]);
  const [contactMessage,setContactMessage] = useState('');
  const [contactBusy,setContactBusy] = useState(false);
  const [contactComposerType,setContactComposerType] = useState<'contact'|'company'|null>(null);
  const [directoryToolsOpen,setDirectoryToolsOpen] = useState(false);
  const [profileOpen,setProfileOpen] = useState(false);
  const [mobileNavOpen,setMobileNavOpen] = useState(false);
  const [mobileExpandedMenu,setMobileExpandedMenu] = useState('CRM');
  const [workspaceTheme,setWorkspaceTheme] = useState<'light'|'dark'|'brand'>(()=>{try{return (localStorage.getItem('hynova-workspace-theme') as 'light'|'dark'|'brand')||'brand';}catch{return 'brand';}});
  useEffect(()=>{try{localStorage.setItem('hynova-workspace-theme',workspaceTheme);}catch{}},[workspaceTheme]);
  const [expandedMenu,setExpandedMenu] = useState('CRM');
  const refreshNotionSyncHealth = async () => {
    setNotionSyncLoading(true); setNotionSyncError('');
    try {
      const response=await fetch(getApiUrl('/api/staff/crm/notion-sync/health'),{credentials:'include',headers:await getAuthHeaders()});
      const data=await response.json() as Record<string,any>;
      if(!response.ok||!data.success) throw new Error(String(data.error||'Could not load Notion delivery health.'));
      setNotionSyncHealth(data);
    } catch(error) { setNotionSyncError(error instanceof Error?error.message:'Notion delivery health is unavailable.'); }
    finally { setNotionSyncLoading(false); }
  };
  const refreshNotionStaffMappings = async () => {
    if (!['OWNER','ADMIN'].includes(String(identity?.role||'').toUpperCase())) return;
    const response=await fetch(getApiUrl('/api/staff/crm/notion-sync/user-mappings'),{credentials:'include',headers:await getAuthHeaders()});
    const data=await response.json() as {success?:boolean;members?:Array<Record<string,any>>;error?:string};
    if(!response.ok||!data.success) throw new Error(String(data.error||'Could not load staff identity mappings.'));
    setNotionStaffMappings(data.members||[]);
  };
  const saveNotionStaffMapping = async (event:React.FormEvent) => {
    event.preventDefault();
    if(!notionMappingUserId||!notionMappingId.trim()) return;
    setNotionMappingBusy(true);setNotionSyncError('');
    try {
      const response=await fetch(getApiUrl('/api/staff/crm/notion-sync/user-mappings'),{method:'POST',credentials:'include',headers:{...(await getAuthHeaders()),'Content-Type':'application/json'},body:JSON.stringify({userId:notionMappingUserId,notionUserId:notionMappingId.trim()})});
      const data=await response.json() as {success?:boolean;error?:string};
      if(!response.ok||!data.success) throw new Error(String(data.error||'Could not save staff identity mapping.'));
      setNotionMappingId('');await refreshNotionStaffMappings();
    } catch(error) { setNotionSyncError(error instanceof Error?error.message:'Could not save staff identity mapping.'); }
    finally { setNotionMappingBusy(false); }
  };
  const removeNotionStaffMapping = async (userId:string) => {
    setNotionMappingBusy(true);setNotionSyncError('');
    try {
      const response=await fetch(getApiUrl('/api/staff/crm/notion-sync/user-mappings'),{method:'DELETE',credentials:'include',headers:{...(await getAuthHeaders()),'Content-Type':'application/json'},body:JSON.stringify({userId})});
      const data=await response.json() as {success?:boolean;error?:string};
      if(!response.ok||!data.success) throw new Error(String(data.error||'Could not remove staff identity mapping.'));
      await refreshNotionStaffMappings();
    } catch(error) { setNotionSyncError(error instanceof Error?error.message:'Could not remove staff identity mapping.'); }
    finally { setNotionMappingBusy(false); }
  };
  const refreshProjectLifecycleJobs = async () => {
    const response=await fetch(getApiUrl('/api/staff/crm/projects'),{credentials:'include',headers:await getAuthHeaders()});
    const data=await response.json() as {success?:boolean;jobs?:Array<Record<string,any>>;error?:string};
    if(!response.ok||!data.success)throw new Error(String(data.error||'Project delivery records could not be loaded.'));
    const jobs=data.jobs||[];setLifecycleJobs(jobs);if(!lifecycleJobId&&jobs.length)setLifecycleJobId(String(jobs[0].job_id));return jobs;
  };
  const refreshProjectLifecycle = async (jobId:string) => {
    if(!jobId){setLifecycleData(null);return;}setLifecycleLoading(true);setLifecycleError('');
    try{const response=await fetch(getApiUrl('/api/staff/crm/projects/'+encodeURIComponent(jobId)+'/lifecycle'),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as Record<string,any>;if(!response.ok||!data.success)throw new Error(String(data.error||'Project lifecycle could not be loaded.'));setLifecycleData(data);}
    catch(error){setLifecycleError(error instanceof Error?error.message:'Project lifecycle could not be loaded.');}finally{setLifecycleLoading(false);}
  };
  const runProjectLifecycleAction = async (action:'ready'|'sign'|'complete'|'maintenance') => {
    if(!lifecycleJobId)return;setLifecycleBusy(true);setLifecycleError('');
    try{
      const endpoint=action==='maintenance'?'/api/staff/crm/projects/'+encodeURIComponent(lifecycleJobId)+'/maintenance':action==='complete'?'/api/staff/crm/projects/'+encodeURIComponent(lifecycleJobId)+'/complete':'/api/staff/crm/projects/'+encodeURIComponent(lifecycleJobId)+'/handover';
      const payload=action==='ready'?{status:'Ready',notes:handoverNotes,evidenceUrl:handoverEvidence}:action==='sign'?{status:'Signed',notes:handoverNotes,evidenceUrl:handoverEvidence,customerAcknowledged:handoverCustomerAcknowledged}:action==='complete'?{warrantyProvider,warrantyReference,coverageSummary:warrantyCoverage,warrantyMonths:Number(warrantyMonths),nextMaintenanceDate:nextMaintenanceDate?new Date(nextMaintenanceDate+'T09:00:00').toISOString():undefined,maintenanceNotes}:{scheduledFor:nextMaintenanceDate?new Date(nextMaintenanceDate+'T09:00:00').toISOString():'',serviceType:maintenanceServiceType,notes:maintenanceNotes};
      const response=await fetch(getApiUrl(endpoint),{method:'POST',credentials:'include',headers:{...(await getAuthHeaders()),'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(String(data.error||'Project lifecycle action could not be saved.'));
      await refreshProjectLifecycle(lifecycleJobId);await refreshProjectLifecycleJobs();
    }catch(error){setLifecycleError(error instanceof Error?error.message:'Project lifecycle action could not be saved.');}finally{setLifecycleBusy(false);}
  };
  const updateProjectMaintenance = async (maintenanceId:string) => {
    setLifecycleBusy(true);setLifecycleError('');
    try{const response=await fetch(getApiUrl('/api/staff/crm/maintenance/'+encodeURIComponent(maintenanceId)),{method:'PATCH',credentials:'include',headers:{...(await getAuthHeaders()),'Content-Type':'application/json'},body:JSON.stringify({status:'Completed'})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(String(data.error||'Maintenance record could not be updated.'));await refreshProjectLifecycle(lifecycleJobId);}
    catch(error){setLifecycleError(error instanceof Error?error.message:'Maintenance record could not be updated.');}finally{setLifecycleBusy(false);}
  };
  useEffect(()=>{if(activeArea==='Project delivery'&&identity)void refreshProjectLifecycleJobs().catch(error=>setLifecycleError(error instanceof Error?error.message:'Project delivery records are unavailable.'));},[activeArea,identity]);
  useEffect(()=>{if(activeArea==='Project delivery'&&lifecycleJobId)void refreshProjectLifecycle(lifecycleJobId);},[activeArea,lifecycleJobId]);
  const runNotionSyncAction = async (action:'process'|'import') => {
    setNotionSyncAction(action); setNotionSyncError('');
    try {
      const response=await fetch(getApiUrl('/api/staff/crm/notion-sync/'+action),{method:'POST',credentials:'include',headers:{...(await getAuthHeaders()),'Content-Type':'application/json'},body:JSON.stringify({limit:25})});
      const data=await response.json() as Record<string,any>;
      if(!response.ok||!data.success) throw new Error(String(data.error||'Notion synchronisation action failed.'));
      await refreshNotionSyncHealth();
    } catch(error) { setNotionSyncError(error instanceof Error?error.message:'Notion synchronisation failed.'); }
    finally { setNotionSyncAction(''); }
  };
  useEffect(()=>{ if(activeArea==='Project delivery'){void refreshNotionSyncHealth();if(['OWNER','ADMIN'].includes(String(identity?.role||'').toUpperCase()))void refreshNotionStaffMappings().catch(error=>setNotionSyncError(error instanceof Error?error.message:'Staff mappings are unavailable.'));} },[activeArea,identity?.role]);
  const signInMethods = getCurrentSignInMethods();
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(getApiUrl('/api/auth/me'), { credentials:'include', headers:await getAuthHeaders() });
        const data = await response.json() as {success?:boolean;authenticated?:boolean;email?:string|null;role?:string|null;tenantId?:string|null;platformAdmin?:boolean;error?:string};
        if (!response.ok || !data.success || !data.authenticated) throw new Error(data.error || 'Your staff session could not be verified. Sign in again.');
        const role = String(data.role || '').toUpperCase();
        if (!data.platformAdmin && !STAFF_ROLES.has(role)) throw new Error('This account does not have an authorized HYNOVA staff role.');
        const permissionResponse = await fetch(getApiUrl('/api/staff/permissions'), { credentials:'include', headers:await getAuthHeaders() });
        const permissionData = await permissionResponse.json() as {success?:boolean;role?:string;permissions?:string[]};
        if (!permissionResponse.ok || !permissionData.success) throw new Error('Your workspace permissions could not be verified.');
        if (active) {
          setIdentity({email:data.email || null,role:data.platformAdmin?'PLATFORM ADMIN':role,platformAdmin:Boolean(data.platformAdmin),tenantId:data.tenantId || null});
          setWorkspaceRole(permissionData.role || role);
          setPermissions(Array.isArray(permissionData.permissions) ? permissionData.permissions : []);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Staff access could not be verified.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  },[]);
  useEffect(() => {
    if (!identity) return;
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const summaryResponse = await fetch(getApiUrl('/api/staff/workspace/summary'), { credentials:'include', headers });
        const summaryData = await summaryResponse.json() as {success?:boolean;summary?:Record<string,any>;error?:string};
        if (!summaryResponse.ok || !summaryData.success) throw new Error(summaryData.error || 'Live counts could not be loaded.');
        if (active) setLiveSummary(summaryData.summary || {});
        if (['OWNER','ADMIN','SALES','OPERATIONS','EXECUTIVE'].includes(identity.role || '')) {
          const listResponse = await fetch(getApiUrl('/api/staff/enquiries'), { credentials:'include', headers });
          const listData = await listResponse.json() as {success?:boolean;enquiries?:Array<Record<string,any>>;error?:string};
          if (!listResponse.ok || !listData.success) throw new Error(listData.error || 'Enquiries could not be loaded.');
          if (active) setLiveEnquiries(listData.enquiries || []);
        }
      } catch (e) { if (active) setEnquiryError(e instanceof Error ? e.message : 'Workspace data could not be loaded.'); }
    })();
    return () => { active = false; };
  }, [identity]);
  useEffect(()=>{
    if(!identity||!selectedCustomer||customerProfileTab!=='Activity')return;let active=true;
    (async()=>{try{const customerId=String(selectedCustomer.customerId||selectedCustomer.id||'');const response=await fetch(getApiUrl('/api/staff/crm/activities?entityType=contact&entityId='+encodeURIComponent(customerId)),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;activities?:Array<Record<string,any>>};if(response.ok&&data.success&&active)setCustomerCrmActivities(data.activities||[]);}catch{/* activity timeline is non-blocking */}})();
    return()=>{active=false;};
  },[identity,selectedCustomer,customerProfileTab]);
  useEffect(()=>{
    if(!identity||!selectedCustomer||customerProfileTab!=='Conversations')return;
    let active=true;
    (async()=>{try{const response=await fetch(getApiUrl('/api/staff/crm/conversations'),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;conversations?:Array<Record<string,any>>};if(response.ok&&data.success&&active){const customerId=String(selectedCustomer.customerId||selectedCustomer.id||'');setCustomerConversations((data.conversations||[]).filter(item=>String(item.customer_record_id||'')===customerId));}}catch(e){if(active)setCustomerConversationError(e instanceof Error?e.message:'Customer conversations could not be loaded.');}})();
    return()=>{active=false;};
  },[identity,selectedCustomer,customerProfileTab]);
  const createCustomerConversation=async(event:React.FormEvent)=>{
    event.preventDefault();if(!selectedCustomer||!customerConversationTitle.trim())return;setCustomerConversationError('');
    try{const response=await fetch(getApiUrl('/api/staff/crm/conversations'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({channel:customerConversationChannel,subject:customerConversationTitle,customerRecordId:String(selectedCustomer.customerId||selectedCustomer.id||'')})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Conversation could not be created.');setCustomerConversationTitle('');const refresh=await fetch(getApiUrl('/api/staff/crm/conversations'),{credentials:'include',headers:await getAuthHeaders()});const result=await refresh.json() as {conversations?:Array<Record<string,any>>};setCustomerConversations((result.conversations||[]).filter(item=>String(item.customer_record_id||'')===String(selectedCustomer.customerId||selectedCustomer.id||'')));}catch(e){setCustomerConversationError(e instanceof Error?e.message:'Conversation could not be created.');}
  };
  useEffect(()=>{
    if(!identity)return;let active=true;
    (async()=>{try{const response=await fetch(getApiUrl('/api/staff/crm/notifications'),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;notifications?:Array<Record<string,any>>};if(response.ok&&data.success&&active)setCrmNotifications(data.notifications||[]);}catch{/* notifications are non-blocking */}})();
    return()=>{active=false;};
  },[identity]);
  const markCrmNotificationRead=async(notificationId:string)=>{
    try{const response=await fetch(getApiUrl('/api/staff/crm/notifications/'+encodeURIComponent(notificationId)+'/read'),{method:'POST',credentials:'include',headers:await getAuthHeaders()});if(response.ok)setCrmNotifications(items=>items.map(item=>item.notification_id===notificationId?{...item,read_at:new Date().toISOString()}:item));}catch{/* keep notification unread if update fails */}
  };
  useEffect(()=>{
    if(!identity||(activeArea!==''&&activeArea!=='Business reporting'))return;let active=true;
    (async()=>{
      try{
        const response=await fetch(getApiUrl('/api/staff/crm/reports'),{credentials:'include',headers:await getAuthHeaders()});
        const data=await response.json() as {success?:boolean;report?:Record<string,any>;error?:string};
        if(!response.ok||!data.success)throw new Error(data.error||'Reports could not be loaded.');
        if(active)setCrmReport(data.report||{});
      }catch(e){if(active)setCrmReportError(e instanceof Error?e.message:'Reports could not be loaded.');}
      if(permissions.includes('projects.view')||permissions.includes('jobs.view_assigned')){
        try{
          const taskResponse=await fetch(getApiUrl('/api/staff/crm/tasks'),{credentials:'include',headers:await getAuthHeaders()});
          const taskData=await taskResponse.json() as {success?:boolean;tasks?:Array<Record<string,any>>};
          if(active&&taskResponse.ok&&taskData.success)setCrmDashboardTasks(taskData.tasks||[]);
        }catch{/* Task feed is supplementary; keep dashboard usable if unavailable. */}
      } else if(active) setCrmDashboardTasks([]);
    })();
    return()=>{active=false;};
  },[identity,activeArea,permissions.join('|')]);
  useEffect(() => {
    if (!identity || !activeArea) { setWorkspaceData(null); setWorkspaceDataError(''); return; }
    let active = true;
    setWorkspaceDataLoading(true); setWorkspaceDataError('');
    (async () => {
      try {
        const response = await fetch(getApiUrl('/api/sheets/worksheets'), { credentials:'include', headers:await getAuthHeaders() });
        const data = await response.json() as {success?:boolean;data?:Record<string,any[]>;error?:string};
        if (!response.ok || !data.success) throw new Error(data.error || 'Workspace records could not be loaded.');
        if (active) setWorkspaceData(data.data || {});
        if (activeArea === 'Finance and payments') {
          const financeResponse = await fetch(getApiUrl('/api/staff/workspace/finance'), { credentials:'include', headers:await getAuthHeaders() });
          const financeData = await financeResponse.json() as {success?:boolean;invoices?:any[];payments?:any[];error?:string};
          if (!financeResponse.ok || !financeData.success) throw new Error(financeData.error || 'Finance records could not be loaded.');
          if (active) setFinanceRecords({invoices:financeData.invoices || [],payments:financeData.payments || []});
        }
      } catch (e) {
        if (active) setWorkspaceDataError(e instanceof Error ? e.message : 'Workspace records could not be loaded.');
      } finally { if (active) setWorkspaceDataLoading(false); }
    })();
    return () => { active = false; };
  }, [identity,activeArea]);
  const createCustomer = async (event:React.FormEvent) => {
    event.preventDefault(); setCustomerSaving(true); setCustomerMessage('');
    try {
      const response = await fetch(getApiUrl('/api/sheets/customer/register'), {
        method:'POST', credentials:'include', headers:await getAuthHeaders(),
        body:JSON.stringify(customerDraft)
      });
      const data = await response.json() as {success?:boolean;customer?:Record<string,any>;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer record could not be created.');
      setCustomerDraft({purchaserName:'',purchaserPhone:'',purchaserEmail:'',installationLocation:''});
      setCustomerMessage('Customer record created successfully.');
      const refresh = await fetch(getApiUrl('/api/sheets/worksheets'),{credentials:'include',headers:await getAuthHeaders()});
      const refreshed = await refresh.json() as {success?:boolean;data?:Record<string,any[]>};
      if (refresh.ok && refreshed.success) setWorkspaceData(refreshed.data || {});
      const summary = await fetch(getApiUrl('/api/staff/workspace/summary'),{credentials:'include',headers:await getAuthHeaders()});
      const summaryData = await summary.json() as {summary?:Record<string,any>};
      if (summary.ok) setLiveSummary(summaryData.summary || {});
    } catch(e) { setCustomerMessage(e instanceof Error ? e.message : 'Customer record could not be created.'); }
    finally { setCustomerSaving(false); }
  };
  const moveQuote = async (quoteRef:string,status:string) => {
    if (!permissions.includes('quotes.prepare')) return;
    try {
      const response = await fetch(getApiUrl('/api/customer/quotes/' + encodeURIComponent(quoteRef) + '/status'), {
        method:'PATCH',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({status})
      });
      const data = await response.json() as {success?:boolean;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Quotation status could not be updated.');
      setWorkspaceData(current=>current?{...current,quotes:(current.quotes || []).map((item:any)=>String(item.quoteRef || item.quote_ref || item.id)===quoteRef?{...item,status}:item)}:current);
    } catch(e) { setWorkspaceDataError(e instanceof Error ? e.message : 'Quotation status could not be updated.'); }
  };
  const matchesCustomer = (record:any, customer:any) => {
    if (!customer || typeof customer !== 'object') return false;
    const email=String(customer.purchaserEmail||'').trim().toLowerCase(), phone=String(customer.purchaserPhone||'').replace(/\\D/g,''), name=String(customer.purchaserName||customer.customerName||'').trim().toLowerCase();
    const recordEmail=String(record.purchaserEmail||record.customer_email||record.customerEmail||'').trim().toLowerCase(), recordPhone=String(record.purchaserPhone||record.customer_phone||record.customerPhone||'').replace(/\\D/g,''), recordName=String(record.purchaserName||record.customer_name||record.customerName||'').trim().toLowerCase();
    return Boolean((email&&recordEmail===email)||(phone&&recordPhone===phone)||(name&&recordName===name));
  };
  const relatedEnquiries=liveEnquiries.filter(item=>matchesCustomer(item,selectedCustomer));
  const relatedQuotes=(workspaceData?.quotes||[]).filter(item=>matchesCustomer(item,selectedCustomer));
  const relatedProjects=(workspaceData?.projects||workspaceData?.jobs||[]).filter(item=>matchesCustomer(item,selectedCustomer));
  const moveCustomer = async (customerId:string,status:string) => {
    if (!permissions.includes('customers.manage')) return;
    try {
      const response = await fetch(getApiUrl('/api/sheets/customer/' + encodeURIComponent(customerId) + '/status'), {
        method:'PATCH',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({status})
      });
      const data = await response.json() as {success?:boolean;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer status could not be updated.');
      setWorkspaceData(current=>current?{...current,customers:(current.customers || []).map((item:any)=>String(item.customerId || item.id)===customerId?{...item,lifecycleStatus:status}:item)}:current);
      setSelectedCustomer(current=>current && String(current.customerId || current.id)===customerId?{...current,lifecycleStatus:status}:current);
    } catch(e) { setCustomerProfileError(e instanceof Error ? e.message : 'Customer status could not be updated.'); }
  };
  const saveCustomerNote = async (event:React.FormEvent) => {
    event.preventDefault();
    if (!selectedCustomer || !customerNote.trim()) return;
    setCustomerNoteSaving(true); setCustomerProfileError('');
    try {
      const customerId = String(selectedCustomer.customerId || selectedCustomer.id || '');
      const response = await fetch(getApiUrl('/api/sheets/customer/' + encodeURIComponent(customerId) + '/notes'), {
        method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({note:customerNote.trim()})
      });
      const data = await response.json() as {success?:boolean;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer note could not be saved.');
      setSelectedCustomer((current:any)=>current?{...current,internalNotes:[{note:customerNote.trim(),actorEmail:identity?.email,createdAt:new Date().toISOString()},...(current.internalNotes || [])]}:current);
      setCustomerNote('');
      const refresh = await fetch(getApiUrl('/api/sheets/worksheets'),{credentials:'include',headers:await getAuthHeaders()});
      const refreshed = await refresh.json() as {success?:boolean;data?:Record<string,any[]>};
      if (refresh.ok && refreshed.success) setWorkspaceData(refreshed.data || {});
    } catch(e) { setCustomerProfileError(e instanceof Error ? e.message : 'Customer note could not be saved.'); }
    finally { setCustomerNoteSaving(false); }
  };
  const updateEnquiry = async (leadRef:string, status:string) => {
    setEnquiryBusy(true); setEnquiryError('');
    try {
      const response = await fetch(getApiUrl('/api/staff/enquiries/' + encodeURIComponent(leadRef)), { method:'PATCH', credentials:'include', headers:await getAuthHeaders(), body:JSON.stringify({status}) });
      const data = await response.json() as {success?:boolean;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Enquiry update failed.');
      setLiveEnquiries(items => items.map(item => item.lead_ref === leadRef ? {...item,follow_up_status:status} : item));
    } catch(e) { setEnquiryError(e instanceof Error ? e.message : 'Enquiry update failed.'); }
    finally { setEnquiryBusy(false); }
  };
  const openEnquiryProfile = async (item:Record<string,any>) => {
    setSelectedEnquiry(item); setEnquiryProfile(null); setProfileError(''); setProfileNote(''); setProfileLoading(true);
    try {
      const response = await fetch(getApiUrl('/api/staff/enquiries/' + encodeURIComponent(String(item.lead_ref)) + '/detail'), {credentials:'include',headers:await getAuthHeaders()});
      const data = await response.json() as {success?:boolean;enquiry?:Record<string,any>;activity?:any[];customer?:Record<string,any>|null;customerId?:string|null;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer profile could not be loaded.');
      setEnquiryProfile({enquiry:data.enquiry || item,activity:data.activity || [],customer:data.customer || null,customerId:data.customerId || null});
    } catch(e) { setProfileError(e instanceof Error ? e.message : 'Customer profile could not be loaded.'); }
    finally { setProfileLoading(false); }
  };
  const saveEnquiryNote = async (event:React.FormEvent) => {
    event.preventDefault();
    if (!selectedEnquiry || !profileNote.trim()) return;
    setNoteSaving(true); setProfileError('');
    try {
      const response = await fetch(getApiUrl('/api/staff/enquiries/' + encodeURIComponent(String(selectedEnquiry.lead_ref)) + '/notes'), {method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({note:profileNote.trim()})});
      const data = await response.json() as {success?:boolean;error?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Internal note could not be saved.');
      setProfileNote('');
      await openEnquiryProfile(selectedEnquiry);
    } catch(e) { setProfileError(e instanceof Error ? e.message : 'Internal note could not be saved.'); }
    finally { setNoteSaving(false); }
  };
  const enquiryStatuses = ['New','Contacted','Survey Requested','Survey Booked','Survey Completed','Quote Prepared','Converted','Closed'];
  const moveEnquiry = async (leadRef:string,status:string) => {
    const current = liveEnquiries.find(item=>item.lead_ref===leadRef);
    if (!current || current.follow_up_status===status || current.follow_up_status==='Converted') return;
    await updateEnquiry(leadRef,status);
  };
  const convertEnquiry = async (leadRef:string) => {
    setEnquiryBusy(true); setEnquiryError('');
    try {
      const response = await fetch(getApiUrl('/api/staff/enquiries/' + encodeURIComponent(leadRef) + '/convert'), { method:'POST', credentials:'include', headers:await getAuthHeaders(), body:JSON.stringify({}) });
      const data = await response.json() as {success?:boolean;error?:string;customerId?:string};
      if (!response.ok || !data.success) throw new Error(data.error || 'Customer conversion failed.');
      setLiveEnquiries(items => items.map(item => item.lead_ref === leadRef ? {...item,follow_up_status:'Converted',converted_customer_id:data.customerId} : item));
      const headers = await getAuthHeaders();
      const [summaryResponse,listResponse] = await Promise.all([fetch(getApiUrl('/api/staff/workspace/summary'),{credentials:'include',headers}),fetch(getApiUrl('/api/staff/enquiries'),{credentials:'include',headers})]);
      const summaryData = await summaryResponse.json() as {summary?:Record<string,any>};
      const listData = await listResponse.json() as {enquiries?:Array<Record<string,any>>};
      if (summaryResponse.ok) setLiveSummary(summaryData.summary || {});
      if (listResponse.ok) setLiveEnquiries(listData.enquiries || []);
    } catch(e) { setEnquiryError(e instanceof Error ? e.message : 'Customer conversion failed.'); }
    finally { setEnquiryBusy(false); }
  };
  const sendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!identity?.tenantId || !['ADMIN','OWNER'].includes(identity.role || '') && !identity.platformAdmin) {
      setInviteMessage('Only an organization administrator can invite staff.');
      return;
    }
    setInviteBusy(true); setInviteMessage(''); setInviteLink('');
    try {
      const response = await fetch(getApiUrl('/api/organizations/' + encodeURIComponent(identity.tenantId) + '/invites'), {
        method:'POST', credentials:'include',
        headers: await getAuthHeaders(),
        body: JSON.stringify({email:inviteEmail.trim().toLowerCase(),role:inviteRole})
      });
      const data = await response.json() as {success?:boolean;error?:string;emailSent?:boolean;expiresAt?:number};
      if (!response.ok || !data.success || !data.emailSent) throw new Error(data.error || 'Invitation could not be emailed.');
      setInviteLink('sent');
      setInviteMessage('Invitation emailed successfully to ' + inviteEmail.trim().toLowerCase() + '. It expires in 24 hours.');
      setInviteEmail('');
    } catch (e) { setInviteMessage(e instanceof Error ? e.message : 'Invitation could not be created.'); }
    finally { setInviteBusy(false); }
  };
  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setAccountBusy(true);
    setAccountMessage('');
    try {
      await updateCurrentAccountPassword(currentPassword, newPassword);
      setAccountMessage(signInMethods.includes('password')
        ? 'Password updated successfully.'
        : 'Email and password sign-in has been added to this account.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (e) {
      setAccountMessage(e instanceof Error ? e.message : 'Account sign-in settings could not be updated.');
    } finally { setAccountBusy(false); }
  };
  const roleLabel = workspaceRole || identity?.role || 'Staff';
  const roleIntro:Record<string,string> = { OWNER:'Your company overview, key decisions and business-wide activity.', ADMIN:'Manage access, coordinate teams and keep the organisation moving.', SALES:'Manage enquiries, customer relationships and the quotation pipeline.', OPERATIONS:'Coordinate projects, technical delivery and contractor activity.', DISPATCH:'Plan assignments, track field work and keep jobs moving.', FINANCE:'Monitor invoices, payments and the financial health of projects.', EXECUTIVE:'Track performance, priorities and cross-team delivery.' };
  const visibleAreas = areas.filter(([, , permission]) => permissions.includes(permission)).filter(([title])=>!['Website enquiries','Customer records','Work & Checklists','Tasks and activity','Conversations inbox','Quotations','Finance and payments','Technician network','Assigned jobs'].includes(title));
  const availablePipelineTabs = [
    ...(permissions.includes('enquiries.view') ? ['Sales & enquiries'] : []),
    ...(permissions.includes('technicians.view') ? ['Technician network'] : []),
    ...(permissions.includes('projects.view') ? ['Project delivery'] : []),
    ...(permissions.includes('technicians.manage') ? ['Supplier & partners'] : [])
  ];
  const contactProfileTabs = ([
    ['Overview','customers.view'],['Enquiries','enquiries.view'],['Applications','technicians.view'],
    ['Conversations','enquiries.view'],['Tasks','projects.view'],['Projects','projects.view'],
    ['Quotations','quotes.view'],['Tags','customers.view'],['Activity','customers.view'],['Documents','customers.view']
  ] as Array<[string,string]>).filter(([,permission])=>permissions.includes(permission)).map(([tab])=>tab);
  const dashboardRole = String(workspaceRole || identity?.role || '').toUpperCase();
  const roleDashboardConfig: Record<string, Array<[string, any, string]>> = {
    FOUNDER: [['Website enquiries',crmReport?.enquiries?.total,'enquiries.view'],['Active projects',crmReport?.jobs?.active,'projects.view'],['Overdue tasks',crmReport?.tasks?.overdue,'projects.view']],
    OWNER: [['Contacts',crmReport?.contacts?.total,'customers.view'],['Website enquiries',crmReport?.enquiries?.total,'enquiries.view'],['Active projects',crmReport?.jobs?.active,'projects.view'],['Accepted quotations',crmReport?.quotes?.accepted,'quotes.view'],['Outstanding balance',crmReport?.finance?.outstanding_kes,'payments.view']],
    ADMIN: [['Available workspaces',visibleAreas.length,'roles.assign'],['New enquiries',crmReport?.enquiries?.new_count,'enquiries.view'],['Contacts',crmReport?.contacts?.total,'customers.view'],['Open conversations',crmReport?.conversations?.open,'enquiries.view'],['Overdue tasks',crmReport?.tasks?.overdue,'projects.view']],
    EXECUTIVE: [['Total enquiries',crmReport?.enquiries?.total,'enquiries.view'],['Converted enquiries',crmReport?.enquiries?.converted,'enquiries.view'],['Active projects',crmReport?.jobs?.active,'projects.view'],['Accepted quotations',crmReport?.quotes?.accepted,'quotes.view'],['Invoices',crmReport?.finance?.invoices,'invoices.view'],['Outstanding balance',crmReport?.finance?.outstanding_kes,'payments.view']],
    SALES: [['New enquiries',crmReport?.enquiries?.new_count,'enquiries.view'],['Open conversations',crmReport?.conversations?.open,'enquiries.view'],['Converted enquiries',crmReport?.enquiries?.converted,'enquiries.view'],['Accepted quotations',crmReport?.quotes?.accepted,'quotes.view'],['Contacts',crmReport?.contacts?.total,'customers.view']],
    OPERATIONS: [['Active projects',crmReport?.jobs?.active,'projects.view'],['New enquiries',crmReport?.enquiries?.new_count,'enquiries.view'],['Open tasks',crmReport?.tasks?.open,'projects.view'],['Overdue tasks',crmReport?.tasks?.overdue,'projects.view'],['Accepted quotations',crmReport?.quotes?.accepted,'quotes.view']],
    DISPATCH: [['Assigned tasks',crmReport?.tasks?.total,'projects.view'],['Open tasks',crmReport?.tasks?.open,'projects.view'],['Overdue tasks',crmReport?.tasks?.overdue,'projects.view'],['Completed tasks',crmReport?.tasks?.completed,'projects.view']],
    FINANCE: [['Invoices',crmReport?.finance?.invoices,'invoices.view'],['Payments received',crmReport?.finance?.paid_kes,'payments.view'],['Outstanding balance',crmReport?.finance?.outstanding_kes,'payments.view'],['Accepted quotations',crmReport?.quotes?.accepted,'quotes.view'],['Active projects',crmReport?.jobs?.active,'projects.view']]
  };
  const dashboardMetrics = (roleDashboardConfig[dashboardRole] || []).filter(([, , permission])=>permissions.includes(permission)).filter(([, value])=>value!==undefined);
  const dashboardHeading: Record<string,string> = {OWNER:'Company performance',ADMIN:'Operations & access overview',EXECUTIVE:'Leadership overview',SALES:'Sales pipeline overview',OPERATIONS:'Project delivery overview',DISPATCH:'Dispatch & field workload',FINANCE:'Finance & payments overview',FOUNDER:'Founder overview'};
  const dashboardSubheading: Record<string,string> = {OWNER:'Company-wide performance, decisions and delivery health.',ADMIN:'Staff access, operational workload and service coordination.',EXECUTIVE:'Commercial performance, project progress and decisions requiring attention.',SALES:'Enquiries, customer follow-up, conversion and quotations.',OPERATIONS:'Active delivery, technician onboarding and tasks requiring action.',DISPATCH:'Assigned field jobs, open work and overdue actions.',FINANCE:'Invoices, collections, outstanding balances and commercial handoffs.',FOUNDER:'A focused overview of incoming business and active delivery.'};
  useEffect(()=>{
    if(activeArea && !visibleAreas.some(([title])=>title===activeArea)) setActiveArea('');
    setAccountOpen(false); setProfileOpen(false); setNotificationsOpen(false);
  },[activeArea,permissions.join('|')]);
  useEffect(()=>{
    if(availablePipelineTabs.length && !availablePipelineTabs.includes(activePipelineTab)) setActivePipelineTab(availablePipelineTabs[0]);
  },[availablePipelineTabs.join('|'),activePipelineTab]);
  const initials = (identity?.email || 'HYNOVA').split('@')[0].split(/[._ -]/).filter(Boolean).slice(0,2).map(x=>x[0]?.toUpperCase()).join('') || 'HY';
  const areaIcon = (title:string) => title.includes('enquir') ? <Users size={17}/> : title.includes('Customer') ? <CircleUserRound size={17}/> : title.includes('Quotation') ? <BriefcaseBusiness size={17}/> : title.includes('Project') || title.includes('job') ? <Command size={17}/> : title.includes('Finance') ? <Activity size={17}/> : title.includes('Team') ? <ShieldCheck size={17}/> : <Settings2 size={17}/>;
  const renderStatusBoard = (viewKey:string, title:string, records:any[], statusKeys:string[], titleKeys:string[], detailKeys:string[], options:{moneyKey?:string;defaultStages?:string[]}={}) => {
    const getValue=(item:any,keys:string[])=>{for(const key of keys){const value=item?.[key];if(value!==undefined&&value!==null&&String(value).trim()!=='')return value;}return ''};
    const processStages:Record<string,string[]> = {
      'delivery-jobs':['Queued for Dispatch','Assigned','In Progress','Completed','On Hold','Cancelled'],
      'delivery-siteSurveys':['Requested','Booked','In Progress','Completed','Report Submitted','Cancelled'],
      'delivery-maintenance':['Requested','Scheduled','In Progress','Completed','On Hold','Cancelled'],
      'delivery-warranties':['Active','Claim Received','Under Review','Resolved','Expired'],
      'delivery-signoffs':['Pending','Submitted','Approved','Rejected'],
      'assigned':['Queued for Dispatch','Assigned','In Progress','Completed','On Hold','Cancelled'],
      'technicians':['Invited','Pending Vetting','Vetted','Active','Suspended','Inactive'],
      'finance-invoices':['Draft','Issued','Partially paid','Paid','Overdue','Cancelled'],
      'finance-payments':['Pending','Successful','Failed','Refunded']
    };
    const stageDefaults=options.defaultStages||processStages[viewKey]||[];
    const statuses=Array.from(new Set([...stageDefaults,...records.map(item=>String(getValue(item,statusKeys)||'Unassigned'))]));
    return <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="font-extrabold text-[#2D2D2D]">{title}</h4><p className="text-xs text-[#888]">{records.length} records · each column is a workflow stage</p></div><span className="rounded-full bg-[#F7E7E8] px-3 py-1.5 text-xs font-bold text-[#9B0B12]">{statuses.length} stages</span></div>
      <div className="overflow-x-auto pb-3"><div className="flex w-max min-w-full items-start gap-3">{statuses.map(status=>{const cards=records.filter(item=>String(getValue(item,statusKeys)||'Unassigned')===status);return <section key={status} aria-label={status} className="w-[280px] rounded-2xl border border-[#E7E1E1] bg-[#F3F1F1] p-3">
        <header className="mb-3 flex items-center justify-between gap-2 border-b border-[#E5DEDE] pb-3"><div><h5 className="text-sm font-extrabold text-[#2D2D2D]">{status}</h5><p className="text-[10px] uppercase tracking-wide text-[#999]">Stage</p></div><span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#777]">{cards.length}</span></header>
        <div onDragOver={(event)=>event.preventDefault()} onDrop={async(event)=>{event.preventDefault();const raw=event.dataTransfer.getData('application/hynova-record');if(!raw)return;try{const payload=JSON.parse(raw) as {recordId:string;collection:string;from:string};if(payload.from===status)return;const response=await fetch(getApiUrl('/api/staff/crm/records/'+encodeURIComponent(payload.collection)+'/'+encodeURIComponent(payload.recordId)+'/stage'),{method:'PATCH',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({stage:status})});const result=await response.json() as {success?:boolean;error?:string};if(!response.ok||!result.success)throw new Error(result.error||'The record could not be moved.');const refresh=await fetch(getApiUrl('/api/sheets/worksheets'),{credentials:'include',headers:await getAuthHeaders()});const data=await refresh.json() as {success?:boolean;data?:Record<string,any[]>};if(refresh.ok&&data.success)setWorkspaceData(data.data||{});}catch(error){setWorkspaceDataError(error instanceof Error?error.message:'The record could not be moved.');}}} className="min-h-[120px] space-y-2 rounded-lg">
        {cards.map((item:any,index:number)=>{const recordId=String(item.record_id||item.recordId||item.id||item.jobId||item.surveyId||item.reference||'');const collection=String(viewKey.replace(/^delivery-/,'').replace(/^finance-/,'')==='siteSurveys'?'siteSurveys':viewKey.replace(/^delivery-/,'').replace(/^finance-/,'')==='jobs'?'jobs':viewKey.replace(/^delivery-/,'').replace(/^finance-/,'') );const canMove=Boolean(recordId)&&['jobs','siteSurveys','maintenance','warranties','signoffs'].includes(collection);return <article key={recordId||index} draggable={canMove} onDragStart={(event)=>{if(canMove)event.dataTransfer.setData('application/hynova-record',JSON.stringify({recordId,collection,from:status}));}} className="cursor-grab rounded-xl border border-[#E5DEDE] bg-white p-3 shadow-sm active:cursor-grabbing">
          <p className="text-sm font-bold text-[#2D2D2D]">{getValue(item,titleKeys)||title}</p>
          {detailKeys.map(key=>item?.[key]?<p key={key} className="mt-1 text-xs text-[#6D6666]">{String(item[key])}</p>:null)}
          {options.moneyKey&&item[options.moneyKey]!=null&&<p className="mt-2 text-sm font-extrabold text-[#BB0D15]">KES {Number(item[options.moneyKey]).toLocaleString('en-KE')}</p>}
        </article>})}
        {cards.length===0&&<p className="rounded-lg border border-dashed border-[#D5D5D5] px-3 py-5 text-center text-xs text-[#999]">Drop a record here</p>}</div>
      </section>})}</div></div>
    </div>;
  };
  useEffect(()=>{if(!identity||activeArea!=='Pipelines')return;let active=true;setPipelineLoading(true);setPipelineError('');(async()=>{try{const response=await fetch(getApiUrl('/api/staff/crm/pipelines'),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;pipelines?:Array<Record<string,any>>;items?:Record<string,Array<Record<string,any>>>;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Pipelines could not be loaded.');if(active)setPipelineData({pipelines:data.pipelines||[],items:data.items||{}});}catch(e){if(active)setPipelineError(e instanceof Error?e.message:'Pipelines could not be loaded.');}finally{if(active)setPipelineLoading(false);}})();return()=>{active=false;};},[identity,activeArea]);
  const movePipelineItem=async(entityType:string,entityId:string,stage:string)=>{const key=entityType+':'+entityId;setPipelineBusyItem(key);setPipelineError('');try{const response=await fetch(getApiUrl('/api/staff/crm/pipeline-items/'+encodeURIComponent(entityType)+'/'+encodeURIComponent(entityId)+'/stage'),{method:'PATCH',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({stage})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Pipeline stage could not be updated.');const refresh=await fetch(getApiUrl('/api/staff/crm/pipelines'),{credentials:'include',headers:await getAuthHeaders()});const refreshed=await refresh.json() as {success?:boolean;pipelines?:Array<Record<string,any>>;items?:Record<string,Array<Record<string,any>>>;error?:string};if(!refresh.ok||!refreshed.success)throw new Error(refreshed.error||'Pipeline updated but refresh failed.');setPipelineData({pipelines:refreshed.pipelines||[],items:refreshed.items||{}});}catch(e){setPipelineError(e instanceof Error?e.message:'Pipeline stage could not be updated.');}finally{setPipelineBusyItem('');}};
  useEffect(()=>{if(!identity||activeArea!=='Technician applications')return;let active=true;setTechnicianApplicationsLoading(true);setTechnicianApplicationsError('');(async()=>{try{const response=await fetch(getApiUrl('/api/staff/technician-applications'),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;applications?:Array<Record<string,any>>;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Technician applications could not be loaded.');if(active)setTechnicianApplications(data.applications||[]);}catch(e){if(active)setTechnicianApplicationsError(e instanceof Error?e.message:'Technician applications could not be loaded.');}finally{if(active)setTechnicianApplicationsLoading(false);}})();return()=>{active=false;};},[identity,activeArea]);
  useEffect(()=>{
    if(!identity||activeArea!=='Contacts')return;let active=true;
    (async()=>{try{const headers=await getAuthHeaders();const [c,co,t,cf]=await Promise.all([fetch(getApiUrl('/api/staff/crm/contacts'),{credentials:'include',headers}),fetch(getApiUrl('/api/staff/crm/companies'),{credentials:'include',headers}),fetch(getApiUrl('/api/staff/crm/tags'),{credentials:'include',headers}),fetch(getApiUrl('/api/staff/crm/custom-fields'),{credentials:'include',headers})]);const [cd,cod,td,cfd]=await Promise.all([c.json(),co.json(),t.json(),cf.json()]) as [{success?:boolean;contacts?:Array<Record<string,any>>;error?:string},{success?:boolean;companies?:Array<Record<string,any>>;error?:string},{success?:boolean;tags?:Array<Record<string,any>>},{success?:boolean;fields?:Array<Record<string,any>>}];if(!c.ok||!cd.success)throw new Error(cd.error||'Contacts could not be loaded.');if(active){setCrmContacts(cd.contacts||[]);setCrmCompanies(cod.companies||[]);setCrmTags(td.tags||[]);setCrmCustomFields(cfd.fields||[]);}}catch(e){if(active)setContactMessage(e instanceof Error?e.message:'CRM directory could not be loaded.');}})();
    return()=>{active=false;};
  },[identity,activeArea]);
  const openCrmContact=async(item:Record<string,any>)=>{setSelectedCrmContact({...item,profile:null});setCrmContactProfileTab('Overview');setCrmContactProfileLoading(true);setCrmContactProfileError('');try{const response=await fetch(getApiUrl('/api/staff/crm/contacts/'+encodeURIComponent(String(item.crmContactId||item.contactId))),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;contact?:Record<string,any>;error?:string;enquiries?:any[];applications?:any[];conversations?:any[];tasks?:any[];activities?:any[];projects?:any[];quotations?:any[]};if(!response.ok||!data.success)throw new Error(data.error||'Contact profile could not be loaded.');setSelectedCrmContact({...item,profile:data});}catch(e){setCrmContactProfileError(e instanceof Error?e.message:'Contact profile could not be loaded.');}finally{setCrmContactProfileLoading(false);}};
  const saveCrmContact=async(event:React.FormEvent)=>{
    event.preventDefault();setContactBusy(true);setContactMessage('');
    try{const response=await fetch(getApiUrl('/api/staff/crm/contacts'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify(contactDraft)});const data=await response.json() as {success?:boolean;error?:string;duplicate?:Record<string,any>};if(!response.ok||!data.success)throw new Error(data.error||(data.duplicate?'Possible duplicate contact detected.':'Contact could not be saved.'));setContactDraft({firstName:'',lastName:'',email:'',phone:'',companyId:'',source:'Staff entry'});const refresh=await fetch(getApiUrl('/api/staff/crm/contacts'),{credentials:'include',headers:await getAuthHeaders()});const result=await refresh.json() as {contacts?:Array<Record<string,any>>};setCrmContacts(result.contacts||[]);setContactMessage('Contact saved successfully.');setShowAddContact(false);}catch(e){setContactMessage(e instanceof Error?e.message:'Contact could not be saved.');}finally{setContactBusy(false);}
  };
  const saveCrmCompany=async(event:React.FormEvent)=>{
    event.preventDefault();setContactBusy(true);setContactMessage('');
    try{const response=await fetch(getApiUrl('/api/staff/crm/companies'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify(companyDraft)});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Company could not be saved.');setCompanyDraft({name:'',email:'',phone:'',website:'',industry:''});const refresh=await fetch(getApiUrl('/api/staff/crm/companies'),{credentials:'include',headers:await getAuthHeaders()});const result=await refresh.json() as {companies?:Array<Record<string,any>>};setCrmCompanies(result.companies||[]);setContactMessage('Company saved successfully.');setShowAddCompany(false);}catch(e){setContactMessage(e instanceof Error?e.message:'Company could not be saved.');}finally{setContactBusy(false);}
  };
  const saveCrmCustomField=async(event:React.FormEvent)=>{
    event.preventDefault();if(!customFieldDraft.label.trim())return;
    try{const response=await fetch(getApiUrl('/api/staff/crm/custom-fields'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify(customFieldDraft)});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Custom field could not be saved.');setCustomFieldDraft({label:'',entityType:'contact',fieldType:'text'});const refresh=await fetch(getApiUrl('/api/staff/crm/custom-fields'),{credentials:'include',headers:await getAuthHeaders()});const result=await refresh.json() as {fields?:Array<Record<string,any>>};setCrmCustomFields(result.fields||[]);setContactMessage('Custom field created.');}catch(e){setContactMessage(e instanceof Error?e.message:'Custom field could not be saved.');}
  };
  const assignCrmTag=async(contactId:string,tagId:string)=>{
    if(!tagId)return;
    try{const response=await fetch(getApiUrl('/api/staff/crm/contacts/'+encodeURIComponent(contactId)+'/tags'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({tagId})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Tag could not be assigned.');setContactMessage('Tag assigned to contact.');}catch(e){setContactMessage(e instanceof Error?e.message:'Tag could not be assigned.');}
  };
  const saveCrmTag=async(event:React.FormEvent)=>{
    event.preventDefault();if(!tagDraft.trim())return;
    try{const response=await fetch(getApiUrl('/api/staff/crm/tags'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({name:tagDraft,colour:'#BB0D15'})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Tag could not be saved.');setTagDraft('');const refresh=await fetch(getApiUrl('/api/staff/crm/tags'),{credentials:'include',headers:await getAuthHeaders()});const result=await refresh.json() as {tags?:Array<Record<string,any>>};setCrmTags(result.tags||[]);setContactMessage('Tag created.');}catch(e){setContactMessage(e instanceof Error?e.message:'Tag could not be saved.');}
  };
  useEffect(() => {
    if (!identity || !['Tasks and activity','Conversations inbox'].includes(activeArea)) return;
    let active=true;
    (async()=>{
      try {
        const headers=await getAuthHeaders();
        if(activeArea==='Tasks and activity'){
          const [response,membersResponse]=await Promise.all([fetch(getApiUrl('/api/staff/crm/tasks'),{credentials:'include',headers}),fetch(getApiUrl('/api/staff/crm/members'),{credentials:'include',headers})]);
          const data=await response.json() as {success?:boolean;tasks?:Array<Record<string,any>>;error?:string};
          const membersData=await membersResponse.json() as {success?:boolean;members?:Array<Record<string,any>>};
          if(!response.ok||!data.success)throw new Error(data.error||'Tasks could not be loaded.');
          if(active){setCrmTasks(data.tasks||[]);if(membersResponse.ok&&membersData.success)setCrmMembers(membersData.members||[]);}
        } else {
          const response=await fetch(getApiUrl('/api/staff/crm/conversations'),{credentials:'include',headers});
          const data=await response.json() as {success?:boolean;conversations?:Array<Record<string,any>>;error?:string};
          if(!response.ok||!data.success)throw new Error(data.error||'Conversations could not be loaded.');
          if(active)setCrmConversations(data.conversations||[]);
        }
      } catch(e){if(active){const message=e instanceof Error?e.message:'CRM data could not be loaded.';if(activeArea==='Tasks and activity')setCrmTaskError(message);else setCrmInboxError(message);}}
    })();
    return()=>{active=false;};
  },[identity,activeArea]);
  const createCrmTask=async(event:React.FormEvent)=>{
    event.preventDefault();if(!crmTaskTitle.trim())return;setCrmTaskBusy(true);setCrmTaskError('');
    try{const response=await fetch(getApiUrl('/api/staff/crm/tasks'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({title:crmTaskTitle,description:crmTaskDescription,dueAt:crmTaskDue?new Date(crmTaskDue).toISOString():null,priority:crmTaskPriority,assignedToUserId:crmTaskAssignee,relatedCustomerId:crmTaskCustomer})});const data=await response.json() as {success?:boolean;task?:Record<string,any>;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Task could not be saved.');setCrmTasks(items=>[data.task||{},...items]);setCrmTaskTitle('');setCrmTaskDescription('');setCrmTaskDue('');setCrmTaskPriority('Normal');setCrmTaskAssignee('');setCrmTaskCustomer('');}catch(e){setCrmTaskError(e instanceof Error?e.message:'Task could not be saved.');}finally{setCrmTaskBusy(false);}
  };
  const updateCrmTask=async(taskId:string,status:string)=>{
    try{const response=await fetch(getApiUrl('/api/staff/crm/tasks/'+encodeURIComponent(taskId)),{method:'PATCH',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({status})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Task status could not be updated.');setCrmTasks(items=>items.map(task=>task.task_id===taskId?{...task,status}:task));}catch(e){setCrmTaskError(e instanceof Error?e.message:'Task status could not be updated.');}
  };
  const openCrmConversation=async(conversation:Record<string,any>)=>{
    setSelectedConversation(conversation);setCrmMessages([]);
    try{const response=await fetch(getApiUrl('/api/staff/crm/conversations/'+encodeURIComponent(String(conversation.conversation_id))+'/messages'),{credentials:'include',headers:await getAuthHeaders()});const data=await response.json() as {success?:boolean;messages?:Array<Record<string,any>>;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Messages could not be loaded.');setCrmMessages(data.messages||[]);}catch(e){setCrmInboxError(e instanceof Error?e.message:'Messages could not be loaded.');}
  };
  const sendCrmInternalMessage=async(event:React.FormEvent)=>{
    event.preventDefault();if(!selectedConversation||!crmMessageDraft.trim())return;setCrmMessageBusy(true);
    try{const response=await fetch(getApiUrl('/api/staff/crm/conversations/'+encodeURIComponent(String(selectedConversation.conversation_id))+'/messages'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({message:crmMessageDraft,channel:crmMessageChannel})});const data=await response.json() as {success?:boolean;messageId?:string;createdAt?:string;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Message could not be sent.');setCrmMessages(items=>[...items,{message_id:data.messageId,body:crmMessageDraft,direction:'internal',created_at:data.createdAt}]);setCrmMessageDraft('');setCrmMessageChannel('internal');}catch(e){setCrmInboxError(e instanceof Error?e.message:'Message could not be sent.');}finally{setCrmMessageBusy(false);}
  };
  const createInternalConversation=async(event:React.FormEvent)=>{
    event.preventDefault();if(!crmNewConversation.trim())return;
    try{const response=await fetch(getApiUrl('/api/staff/crm/conversations'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({channel:crmNewConversationChannel,subject:crmNewConversation})});const data=await response.json() as {success?:boolean;error?:string};if(!response.ok||!data.success)throw new Error(data.error||'Conversation could not be created.');setCrmNewConversation('');const refresh=await fetch(getApiUrl('/api/staff/crm/conversations'),{credentials:'include',headers:await getAuthHeaders()});const result=await refresh.json() as {conversations?:Array<Record<string,any>>};setCrmConversations(result.conversations||[]);}catch(e){setCrmInboxError(e instanceof Error?e.message:'Conversation could not be created.');}
  };
  useEffect(() => {
    if (!identity || !activeArea) { setWorkspaceData(null); setWorkspaceDataError(''); return; }
    let active = true;
    setWorkspaceDataLoading(true); setWorkspaceDataError('');
    (async () => {
      try {
        const response = await fetch(getApiUrl('/api/sheets/worksheets'), { credentials:'include', headers:await getAuthHeaders() });
        const data = await response.json() as {success?:boolean;data?:Record<string,any[]>;error?:string};
        if (!response.ok || !data.success) throw new Error(data.error || 'Workspace records could not be loaded.');
        if (active) setWorkspaceData(data.data || {});
        if (activeArea === 'Finance and payments') {
          const financeResponse = await fetch(getApiUrl('/api/staff/workspace/finance'), { credentials:'include', headers:await getAuthHeaders() });
          const financeData = await financeResponse.json() as {success?:boolean;invoices?:any[];payments?:any[];error?:string};
          if (!financeResponse.ok || !financeData.success) throw new Error(financeData.error || 'Finance records could not be loaded.');
          if (active) setFinanceRecords({invoices:financeData.invoices || [],payments:financeData.payments || []});
        }
      } catch (e) {
        if (active) setWorkspaceDataError(e instanceof Error ? e.message : 'Workspace records could not be loaded.');
      } finally { if (active) setWorkspaceDataLoading(false); }
    })();
    return () => { active = false; };
  }, [identity, activeArea]);
  return (
    <main data-theme={workspaceTheme} className={`staff-workspace-root min-h-screen ${workspaceTheme==="dark"?"hynova-theme-dark":workspaceTheme==="brand"?"hynova-theme-brand":"hynova-theme-light"}`}><div className="flex min-h-screen">
    <aside className={`staff-sidebar sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[#E9E5E5] bg-white transition-all duration-200 lg:flex ${sidebarCollapsed?'w-[84px]':'w-[270px]'}`}>
      <div className="flex h-[76px] items-center gap-3 border-b border-[#F0ECEC] px-5"><div className="grid h-10 w-10 shrink-0 place-items-center"><HynovaLogo variant="mark" size="md" markClassName="h-9 w-10"/></div>{!sidebarCollapsed&&<div><p className="font-black tracking-wide">HYNOVA</p><p className="text-[10px] font-bold tracking-[.18em] text-[#8C8C8C]">LIMITLESS ACCESS</p></div>}<button onClick={()=>setSidebarCollapsed(v=>!v)} className="ml-auto rounded-lg p-2 text-[#777] hover:bg-[#F7F4F4]" aria-label={sidebarCollapsed?'Expand navigation':'Collapse navigation'}>{sidebarCollapsed?<ChevronRight size={17}/>:<ChevronLeft size={17}/>}</button></div>
      <div className="px-3 py-5">{!sidebarCollapsed&&<p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#A19A9A]">Workspace</p>}<button onClick={()=>setActiveArea('')} className={`mb-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold ${!activeArea?'bg-[#F9EDEE] text-[#A80B12]':'text-[#625B5B] hover:bg-[#F7F5F5]'}`}><LayoutDashboard size={18}/>{!sidebarCollapsed&&'My dashboard'}</button>
      {!sidebarCollapsed&&<p className="px-3 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[.16em] text-[#A19A9A]">My work areas</p>}
      {[
        {name:'CRM',items:['Contacts','Pipelines']},
        {name:'Delivery',items:['Project delivery']},
        {name:'Administration',items:['Team access and audit']}
      ].map(group=>{const items=visibleAreas.filter(([title])=>group.items.includes(title));if(!items.length)return null;return <div key={group.name} className="mb-1">
        {!sidebarCollapsed&&<button onClick={()=>setExpandedMenu(v=>v===group.name?'':group.name)} className="flex min-h-9 w-full items-center justify-between rounded-lg px-3 text-[10px] font-extrabold uppercase tracking-[.14em] text-[#9A9292] hover:bg-[#F8F5F5]">{group.name}<span>{expandedMenu===group.name?'−':'+'}</span></button>}
        {(sidebarCollapsed || expandedMenu===group.name) && items.map(([title])=><button key={title} title={sidebarCollapsed?title:undefined} onClick={()=>{setAccountOpen(false);setActiveArea(title)}} className={`mb-1 flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold ${activeArea===title?'bg-[#F9EDEE] text-[#A80B12]':'text-[#625B5B] hover:bg-[#F7F5F5]'}`}>{areaIcon(title)}{!sidebarCollapsed&&<span className="truncate">{title}</span>}</button>)}
      </div>})}</div>
      <div className="mt-auto border-t border-[#F0ECEC] p-3"><button onClick={()=>setAccountOpen(v=>!v)} className="flex min-h-12 w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-[#F7F5F5]"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#2D2D2D] text-xs font-black text-white">{initials}</span>{!sidebarCollapsed&&<span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{identity?.email}</span><span className="block text-[10px] text-[#8C8C8C]">{roleLabel}</span></span>}</button><button onClick={onSignOut} className="mt-1 flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-[#776D6D] hover:bg-[#F9EDEE] hover:text-[#BB0D15]"><LogOut size={17}/>{!sidebarCollapsed&&'Sign out'}</button></div>
    </aside>
    <div className="min-w-0 flex-1"><header className="crm-topbar sticky top-0 z-30 flex h-[60px] items-center justify-between gap-3 border-b border-[#E9E5E5] bg-white/95 px-4 backdrop-blur sm:px-7"><div className="flex min-w-0 items-center gap-3"><button onClick={()=>setMobileNavOpen(v=>!v)} aria-label="Toggle navigation" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#BB0D15] font-black text-white lg:hidden">{mobileNavOpen?<X size={18}/>:<Menu size={18}/>}</button><div className="min-w-0"><p className="truncate text-xs font-bold uppercase tracking-[.13em] text-[#A80B12]">HYNOVA · {roleLabel}</p><p className="truncate text-sm font-semibold text-[#5C5555]">{activeArea||'My dashboard'}</p></div></div><div className="flex items-center gap-2"><div className="flex shrink-0 items-center rounded-lg border border-[#E9E5E5] p-0.5" aria-label="Workspace appearance"><button type="button" onClick={()=>setWorkspaceTheme("light")} title="Light mode" aria-label="Light mode" className={`grid h-8 w-8 place-items-center rounded-md ${workspaceTheme==="light"?"bg-[#F9EDEE] text-[#BB0D15]":"text-[#777]"}`}><Sun size={15}/></button><button type="button" onClick={()=>setWorkspaceTheme("dark")} title="Dark mode" aria-label="Dark mode" className={`grid h-8 w-8 place-items-center rounded-md ${workspaceTheme==="dark"?"bg-[#2D2D2D] text-white":"text-[#777]"}`}><Moon size={15}/></button><button type="button" onClick={()=>setWorkspaceTheme("brand")} title="HYNOVA brand mode" aria-label="HYNOVA brand mode" className={`grid h-8 w-8 place-items-center rounded-md ${workspaceTheme==="brand"?"bg-[#F9EDEE] text-[#BB0D15]":"text-[#777]"}`}><Palette size={15}/></button></div><label className="hidden min-w-[190px] items-center gap-2 rounded-xl border border-[#E9E5E5] bg-[#FAF9F9] px-3 md:flex"><Search size={16} className="text-[#9A9292]"/><input value={workspaceSearch} onChange={e=>setWorkspaceSearch(e.target.value)} placeholder="Search workspaces…" className="h-10 min-w-0 bg-transparent text-sm outline-none"/></label><div className="relative"><button onClick={()=>setNotificationsOpen(v=>!v)} aria-label="Open notifications" className="relative grid h-10 w-10 place-items-center rounded-xl border border-[#E9E5E5] text-[#625B5B] hover:bg-[#F8F5F5]"><Bell size={18}/></button>{notificationsOpen&&<div className="absolute right-0 top-12 z-50 w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-[#E9E5E5] bg-white p-4 shadow-xl"><div className="flex items-center justify-between"><p className="font-extrabold">Notifications</p><button onClick={()=>setNotificationsOpen(false)} aria-label="Close notifications"><X size={16}/></button></div><div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">{crmNotifications.map(item=><button key={item.notification_id} onClick={()=>markCrmNotificationRead(String(item.notification_id))} className={`w-full rounded-xl p-3 text-left ${item.read_at?'bg-[#F8F6F6]':'bg-[#F9EDEE]'}`}><p className="text-sm font-bold">{item.title}</p><p className="mt-1 text-xs leading-5 text-[#666]">{item.body}</p><p className="mt-1 text-[10px] text-[#999]">{item.created_at?new Date(item.created_at).toLocaleString():''}{!item.read_at?' · Unread':''}</p></button>)}{crmNotifications.length===0&&<p className="rounded-xl bg-[#F8F6F6] p-4 text-sm text-[#777]">No notifications yet. New task assignments and CRM updates will appear here.</p>}</div></div>}</div><button onClick={()=>setProfileOpen(v=>!v)} className="flex h-10 items-center gap-2 rounded-xl border border-[#E9E5E5] px-2 hover:bg-[#F8F5F5]"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#2D2D2D] text-[10px] font-black text-white">{initials}</span><span className="hidden max-w-[130px] truncate text-xs font-bold sm:block">{identity?.email?.split('@')[0]}</span></button></div></header>
    {mobileNavOpen&&<nav className="border-b border-[#E9E5E5] bg-white p-3 shadow-sm lg:hidden">
      <button onClick={()=>{setActiveArea('');setMobileNavOpen(false)}} className={`mb-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold ${!activeArea?'bg-[#F9EDEE] text-[#A80B12]':'text-[#625B5B]'}`}><LayoutDashboard size={17}/>My dashboard</button>
      {[
        {name:'CRM',items:['Contacts','Pipelines']},
        {name:'Delivery',items:['Project delivery']},
        {name:'Administration',items:['Team access and audit']}
      ].map(group=>{const items=visibleAreas.filter(([title])=>group.items.includes(title));if(!items.length)return null;return <div key={group.name} className="mb-1 border-t border-[#F0ECEC] pt-1"><button onClick={()=>setMobileExpandedMenu(v=>v===group.name?'':group.name)} className="flex min-h-10 w-full items-center justify-between px-3 text-[10px] font-extrabold uppercase tracking-[.14em] text-[#9A9292]">{group.name}<span>{mobileExpandedMenu===group.name?'−':'+'}</span></button>{mobileExpandedMenu===group.name&&items.map(([title])=><button key={title} onClick={()=>{setAccountOpen(false);setProfileOpen(false);setNotificationsOpen(false);setActiveArea(title);setMobileNavOpen(false)}} className={`mb-1 flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold ${activeArea===title?'bg-[#F9EDEE] text-[#A80B12]':'text-[#625B5B]'}`}>{areaIcon(title)}{title}</button>)}</div>})}
    </nav>}{profileOpen&&<div className="border-b border-[#E9E5E5] bg-white px-5 py-4"><div className="mx-auto flex max-w-[1500px] items-center justify-between gap-3"><div><p className="text-sm font-bold">{identity?.email}</p><p className="text-xs text-[#777]">{roleLabel} · Verified staff account</p></div><button onClick={()=>{setAccountOpen(v=>!v);setProfileOpen(false)}} className="rounded-lg border px-3 py-2 text-xs font-bold">Profile & security settings</button></div></div>}
    <div className="crm-content-shell mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 lg:p-5">
      {loading ? <section className="rounded-2xl border bg-white p-6 text-sm">Verifying staff session…</section> : error ? <section className="rounded-2xl border border-red-200 bg-white p-6"><h2 className="font-extrabold text-red-800">Staff access not confirmed</h2><p className="mt-2 text-sm text-[#5C4D50]">{error}</p><button onClick={onSignOut} className="mt-4 rounded-xl bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white">Return to sign in</button></section> : identity ? <>
        {accountOpen && <section className="fixed bottom-24 left-3 z-[80] max-h-[75vh] w-[min(420px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-[#E7E1E1] bg-white p-5 shadow-2xl space-y-3 sm:left-5"><div><h2 className="font-extrabold text-[#2D2D2D]">Account sign-in settings</h2><p className="mt-1 text-sm text-[#5C4D50]">Manage how you sign in. Your account role and access cannot be changed here.</p></div><p className="text-sm">Linked sign-in methods: <strong>{signInMethods.map((method) => method === 'password' ? 'Email and password' : method === 'google.com' ? 'Google' : method).join(', ') || 'Not available'}</strong></p><form onSubmit={savePassword} className="max-w-xl space-y-3"><label className="block text-sm font-semibold">Current password <span className="font-normal text-[#777]">(required only when changing an existing password)</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border p-3 text-base" /></label><label className="block text-sm font-semibold">New password<input required minLength={12} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 12 characters" className="mt-1 w-full rounded-xl border p-3" /></label><button disabled={accountBusy || newPassword.length < 12} className="rounded-xl bg-[#BB0D15] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{accountBusy ? 'Updating…' : signInMethods.includes('password') ? 'Update password' : 'Add email and password sign-in'}</button></form>{accountMessage && <p role="status" className="text-sm text-[#5C4D50]">{accountMessage}</p>}</section>}
        {!activeArea && <section className="space-y-6">
          <div className="overflow-hidden rounded-3xl bg-[#2D2D2D] p-6 text-white shadow-sm sm:p-8"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#E6A4A7]">Your HYNOVA workspace</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">{dashboardHeading[dashboardRole] || 'Your HYNOVA overview'}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">{dashboardSubheading[dashboardRole] || roleIntro[workspaceRole] || roleIntro[identity?.role || ''] || 'Your role-based workspace and shared team activity.'}</p><div className="mt-5 flex flex-wrap gap-2"><span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">{roleLabel}</span><span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">{visibleAreas.length} authorised work areas</span></div></div>
          <section className="space-y-3"><div><h2 className="text-lg font-extrabold">{dashboardHeading[dashboardRole] || 'Role dashboard'}</h2><p className="text-sm text-[#777]">Live indicators and authorised work for your role.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{dashboardMetrics.map(([label,value])=><article key={label} className="rounded-2xl border border-[#E7E1E1] bg-white p-4 shadow-sm"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#777]">{label}</p><span className="h-2 w-2 rounded-full bg-[#BB0D15]"/></div><p className="mt-2 text-2xl font-black text-[#BB0D15]">{label.toLowerCase().includes('balance')||label.toLowerCase().includes('payments received')?'KES '+Number(value||0).toLocaleString('en-KE'):value??0}</p></article>)}</div><div className="grid gap-3 xl:grid-cols-2"><article className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><div className="flex items-center justify-between gap-3"><div><h3 className="font-extrabold">{dashboardRole==='SALES'?'Lead conversion':dashboardRole==='FINANCE'?'Collections overview':dashboardRole==='DISPATCH'?'Assigned work queue':'Task progress'}</h3><p className="mt-1 text-xs text-[#777]">{dashboardRole==='SALES'?'New and converted customer enquiries':dashboardRole==='FINANCE'?'Paid and outstanding invoice values':dashboardRole==='DISPATCH'?'Tasks assigned to your account':'Open, completed and overdue team tasks'}</p></div><span className="rounded-full bg-[#F9EDEE] px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#BB0D15]">{dashboardRole}</span></div>{dashboardRole==='FINANCE'&&crmReport?.finance?<div className="mt-5 space-y-3"><div className="flex justify-between text-sm"><span className="text-[#777]">Paid</span><strong>KES {Number(crmReport.finance.paid_kes||0).toLocaleString('en-KE')}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#F1EEEE]"><div className="h-full rounded-full bg-[#BB0D15]" style={{width:(Number(crmReport.finance.paid_kes||0)/Math.max(1,Number(crmReport.finance.paid_kes||0)+Number(crmReport.finance.outstanding_kes||0))*100)+'%'}}/></div><div className="flex justify-between text-sm"><span className="text-[#777]">Outstanding</span><strong>KES {Number(crmReport.finance.outstanding_kes||0).toLocaleString('en-KE')}</strong></div></div>:dashboardRole==='SALES'?<div className="mt-5 space-y-3"><div className="flex justify-between text-sm"><span className="text-[#777]">Converted enquiries</span><strong>{crmReport?.enquiries?.converted??0}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#F1EEEE]"><div className="h-full rounded-full bg-[#BB0D15]" style={{width:(Number(crmReport?.enquiries?.converted||0)/Math.max(1,Number(crmReport?.enquiries?.total||0))*100)+'%'}}/></div><div className="flex justify-between text-sm"><span className="text-[#777]">New enquiries awaiting contact</span><strong>{crmReport?.enquiries?.new_count??0}</strong></div></div>:<div className="mt-5 space-y-3"><div className="flex justify-between text-sm"><span className="text-[#777]">Open</span><strong>{crmReport?.tasks?.open??0}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#F1EEEE]"><div className="h-full rounded-full bg-[#BB0D15]" style={{width:(Number(crmReport?.tasks?.completed||0)/Math.max(1,Number(crmReport?.tasks?.total||0))*100)+'%'}}/></div><div className="flex justify-between text-sm"><span className="text-[#777]">Overdue</span><strong>{crmReport?.tasks?.overdue??0}</strong></div></div>}</article><article className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><div className="flex items-center justify-between gap-2"><div><h3 className="font-extrabold">Upcoming tasks</h3><p className="mt-1 text-xs text-[#777]">Work visible and assigned according to your role.</p></div><span className="rounded-full bg-[#F9EDEE] px-2.5 py-1 text-[10px] font-bold text-[#BB0D15]">{crmDashboardTasks.length} tasks</span></div>{crmDashboardTasks.length>0?<div className="mt-4 space-y-2">{crmDashboardTasks.slice(0,5).map((task,index)=><div key={String(task.task_id||index)} className="rounded-xl border border-[#E7E1E1] p-3"><p className="text-sm font-semibold">{task.title||'Assigned task'}</p><div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#777]"><span>{task.status||'Open'}</span><span>·</span><span>{task.priority||'Normal'}</span>{task.due_at&&<><span>·</span><span>Due {new Date(task.due_at).toLocaleDateString()}</span></>}</div></div>)}</div>:<p className="mt-4 rounded-xl border border-dashed border-[#E7E1E1] p-5 text-center text-sm text-[#777]">No assigned work is currently available.</p>}</article></div></section>
          {permissions.length===0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No workspace permissions were returned. Contact an administrator.</p>}
          {permissions.length>0 && areas.filter(([, , permission]) => permissions.includes(permission)).filter(([title,description]) => (title+' '+description).toLowerCase().includes(workspaceSearch.toLowerCase())).length===0 && <p className="rounded-xl border border-[#E7E1E1] bg-white p-5 text-sm text-[#5C4D50]">No workspaces match that search. Try another term.</p>}
          {activeArea && permissions.includes(areas.find(a=>a[0]===activeArea)?.[2] || '') && <section aria-live="polite" className="overflow-hidden rounded-2xl border border-[#E7E1E1] bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEE] bg-[#FBF8F8] p-5"><div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Workspace opened</p><h3 className="mt-1 text-lg font-extrabold text-[#2D2D2D]">{activeArea}</h3></div><button type="button" onClick={()=>setActiveArea('')} className="rounded-lg border border-[#D5D5D5] px-3 py-2 text-sm font-bold text-[#2D2D2D] hover:bg-white">Close workspace</button></div><div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center"><div><p className="text-sm leading-6 text-[#5C4D50]">{areas.find(a=>a[0]===activeArea)?.[1]}</p><p className="mt-2 text-xs text-[#777]">Your workspace is connected to the shared HYNOVA database. Records and available actions below are limited by your verified role permissions.</p></div></div></section>}
        </section>}
        {activeArea==='Business reporting' && <section className="space-y-4">
          <div className="rounded-2xl bg-[#2D2D2D] p-5 text-white"><p className="text-xs font-bold uppercase tracking-wider text-[#E6A4A7]">HYNOVA · Management insight</p><h2 className="mt-1 text-xl font-extrabold">Business reporting</h2><p className="mt-1 text-sm text-white/70">Live counts and operational indicators. Financial values appear only where your verified role has finance permissions.</p></div>
          {crmReportError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{crmReportError}</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[['Contacts',crmReport?.contacts?.total],['Website enquiries',crmReport?.enquiries?.total],['New enquiries',crmReport?.enquiries?.new_count],['Converted enquiries',crmReport?.enquiries?.converted],['Tasks',crmReport?.tasks?.total],['Open tasks',crmReport?.tasks?.open],['Overdue tasks',crmReport?.tasks?.overdue],['Open conversations',crmReport?.conversations?.open],['Active jobs',crmReport?.jobs?.active],['Accepted quotations',crmReport?.quotes?.accepted]].map(([label,value]:any)=><article key={label} className="rounded-xl border border-[#E7E1E1] bg-white p-4"><p className="text-xs font-semibold text-[#777]">{label}</p><p className="mt-1 text-2xl font-black text-[#BB0D15]">{value??'—'}</p></article>)}</div>
          {crmReport?.finance&&<div className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><h3 className="font-extrabold">Finance summary · authorised access</h3><div className="mt-3 grid gap-3 sm:grid-cols-3"><div><p className="text-xs text-[#777]">Invoices</p><p className="text-xl font-black">{crmReport.finance.invoices??0}</p></div><div><p className="text-xs text-[#777]">Paid</p><p className="text-xl font-black text-[#BB0D15]">KES {Number(crmReport.finance.paid_kes||0).toLocaleString('en-KE')}</p></div><div><p className="text-xs text-[#777]">Outstanding</p><p className="text-xl font-black">KES {Number(crmReport.finance.outstanding_kes||0).toLocaleString('en-KE')}</p></div></div></div>}
          <p className="text-xs text-[#888]">Generated {crmReport?.generatedAt?new Date(crmReport.generatedAt).toLocaleString():'—'}. This report does not expose individual customer contact details or restricted cost/margin information.</p>
        </section>}
        {activeArea==='Pipelines' && <section className="space-y-4">
          <div className="rounded-2xl bg-[#2D2D2D] p-5 text-white"><p className="text-xs font-bold uppercase tracking-wider text-[#E6A4A7]">HYNOVA · Connected workflows</p><h2 className="mt-1 text-xl font-extrabold">Pipelines</h2><p className="mt-1 text-sm text-white/70">Drag linked records between stages. Every move updates the source record and records the stage history.</p></div>
          <nav className="flex gap-2 overflow-x-auto rounded-xl border border-[#E7E1E1] bg-white p-3" aria-label="Pipeline types">{availablePipelineTabs.map(tab=><button key={tab} type="button" onClick={()=>setActivePipelineTab(tab)} className={activePipelineTab===tab?'shrink-0 rounded-lg bg-[#BB0D15] px-3 py-2 text-xs font-bold text-white':'shrink-0 rounded-lg border px-3 py-2 text-xs font-bold text-[#5D5555]'}>{tab}</button>)}</nav>
          {activePipelineTab==='Sales & enquiries'&&<p className="rounded-lg border border-[#E7E1E1] bg-[#FBF8F8] p-3 text-xs text-[#625B5B]">One continuous customer journey: enquiries progress through qualification, survey and costing, then quotation approval, issue and follow-up. Won records are ready for authorised Project Delivery handoff; Lost records remain closed.</p>}
          {pipelineError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{pipelineError}</p>}
          {pipelineLoading&&<p className="rounded-xl border bg-white p-5 text-sm text-[#777]">Loading live pipeline records…</p>}
          {!pipelineLoading&&activePipelineTab!=='Supplier & partners'&&pipelineData.pipelines.filter(pipeline=>({'Sales & enquiries':'sales-enquiries','Technician network':'technician-onboarding','Project delivery':'project-delivery'} as Record<string,string>)[activePipelineTab]===String(pipeline.id)).map(pipeline=>{
            const items=pipelineData.items[String(pipeline.entityType)]||[];
            return <section key={String(pipeline.id)} className="rounded-2xl border border-[#E7E1E1] bg-white p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-extrabold">{activePipelineTab}</h3><p className="text-xs text-[#777]">{items.length} live records · click a linked card to open its contact profile</p></div><span className="rounded-full bg-[#F9EDEE] px-3 py-1 text-xs font-bold text-[#A80B12]">{items.length} records</span></div>
              <div className="w-full max-w-full overflow-x-auto overscroll-x-contain pb-4"><div className="flex w-max min-w-full items-start gap-3">{(pipeline.stages as string[]).map(stage=>{
                const cards=items.filter(item=>String(item.stage)===stage);
                return <section key={stage} aria-label={stage} onDragOver={e=>e.preventDefault()} onDrop={async e=>{e.preventDefault();const raw=e.dataTransfer.getData('application/hynova-pipeline');if(!raw)return;try{const payload=JSON.parse(raw);if(payload.from!==stage)await movePipelineItem(String(pipeline.entityType),String(payload.id),stage);}catch{setPipelineError('The dragged record could not be moved.');}}} className="w-[300px] min-w-[300px] shrink-0 rounded-xl border border-[#E7E1E1] bg-[#F6F4F4] p-3">
                  <header className="mb-3 flex items-center justify-between border-b border-[#E5DEDE] pb-3"><h4 className="text-xs font-extrabold uppercase">{stage}</h4><span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold">{cards.length}</span></header>
                  <div className="min-h-[150px] space-y-2">{cards.map(item=><article key={String(item.id)} role="button" tabIndex={0} aria-label={`Open ${item.title||item.id} record details`} draggable={Boolean(pipeline.canMove)} onDragStart={e=>{if(pipeline.canMove)e.dataTransfer.setData('application/hynova-pipeline',JSON.stringify({id:item.id,from:stage}));}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(pipeline.entityType==='lead')openEnquiryProfile({lead_ref:item.id,customer_name:item.title,customer_email:item.email,customer_phone:item.phone,requested_service:item.subtitle,county:item.county,town:item.town,follow_up_status:item.stage});else if(pipeline.entityType==='technician_application')setSelectedTechnicianApplication({applicationRef:item.id,status:item.stage,...item});else setSelectedPipelineRecord({entityType:pipeline.entityType,...item});}}} onClick={()=>{if(pipeline.entityType==='lead')openEnquiryProfile({lead_ref:item.id,customer_name:item.title,customer_email:item.email,customer_phone:item.phone,requested_service:item.subtitle,county:item.county,town:item.town,follow_up_status:item.stage});else if(pipeline.entityType==='technician_application')setSelectedTechnicianApplication({applicationRef:item.id,status:item.stage,...item});else setSelectedPipelineRecord({entityType:pipeline.entityType,...item});}} className="cursor-pointer rounded-lg border border-[#E7E1E1] bg-white p-3 shadow-sm transition hover:border-[#BB0D15] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#BB0D15] active:cursor-grabbing"><div className="flex items-start justify-between gap-2"><p className="text-sm font-bold">{item.title||item.id}</p><span className="text-[10px] font-bold text-[#BB0D15]">Open details →</span></div><p className="mt-1 text-[11px] text-[#777]">{item.subtitle||[item.town,item.county].filter(Boolean).join(', ')||item.id}</p>{item.applicantType&&<p className="mt-1 text-[10px] font-semibold text-[#A80B12]">{item.applicantType==='COMPANY'?'Registered company':'Individual applicant'}</p>}{item.email&&<p className="mt-1 text-[10px] text-[#777]">{item.email}</p>}{pipeline.canMove&&<p className="mt-2 text-[10px] text-[#999]">Drag to another stage</p>}</article>)}{cards.length===0&&<p className="rounded-lg border border-dashed border-[#D5D5D5] p-4 text-center text-[11px] text-[#999]">Drop records here</p>}</div>
                </section>;
              })}</div></div>
            </section>;
          })}
          {!pipelineLoading&&activePipelineTab==='Supplier & partners'&&<section className="rounded-xl border border-[#E7E1E1] bg-white p-4"><div className="mb-3"><h3 className="font-extrabold">Supplier & partner pipeline</h3><p className="text-xs text-[#777]">The stage layout is ready. Supplier records will appear after the supplier register is connected.</p></div><div className="overflow-x-auto pb-3"><div className="flex min-w-max gap-3">{['Identified','Contacted','Documents pending','Verification','Approved','Active','Suspended'].map(stage=><section key={stage} className="w-[250px] rounded-xl border border-[#E7E1E1] bg-[#F6F4F4] p-3"><header className="mb-3 flex items-center justify-between"><h4 className="text-xs font-extrabold uppercase">{stage}</h4><span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold">0</span></header><p className="rounded-lg border border-dashed border-[#D5D5D5] p-4 text-center text-[11px] text-[#999]">Supplier register not connected</p></section>)}</div></div></section>}
        </section>}
        {activeArea==='Contacts' && <section className="space-y-4">
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 flex-1 items-center gap-3"><h2 className="text-lg font-extrabold">Contacts</h2><input value={contactSearch} onChange={e=>setContactSearch(e.target.value)} placeholder="Search people or companies…" className="min-h-9 w-full max-w-md rounded-lg border border-[#D5D5D5] bg-white px-3 py-2 text-sm"/></div><span className="rounded-full bg-[#F9EDEE] px-3 py-1 text-xs font-bold text-[#A80B12]">{crmContacts.length} contacts · {crmCompanies.length} companies</span></div>
            {contactMessage&&<p role="status" className="mt-3 rounded-lg bg-[#F9EDEE] p-3 text-sm text-[#8E0A10]">{contactMessage}</p>}
            <div className="overflow-x-auto rounded-2xl border border-[#E7E1E1] bg-white"><div className="flex gap-2 border-b p-3"><button type="button" onClick={()=>setContactDirectoryTab("People")} className={contactDirectoryTab==="People"?"rounded-lg bg-[#BB0D15] px-3 py-2 text-xs font-bold text-white":"rounded-lg border px-3 py-2 text-xs font-bold"}>People ({crmContacts.length})</button><button type="button" onClick={()=>setContactDirectoryTab("Companies")} className={contactDirectoryTab==="Companies"?"rounded-lg bg-[#BB0D15] px-3 py-2 text-xs font-bold text-white":"rounded-lg border px-3 py-2 text-xs font-bold"}>Companies ({crmCompanies.length})</button></div>{contactDirectoryTab==="People"&&<table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-[#F8F5F5] text-xs uppercase text-[#777]"><tr><th className="p-3">Name</th><th className="p-3">Email ID</th><th className="p-3">Phone</th><th className="p-3">Contact source</th></tr></thead><tbody>{crmContacts.filter(item=>[item.firstName,item.lastName,item.email,item.phone,item.source].some(v=>String(v||'').toLowerCase().includes(contactSearch.toLowerCase()))).map(item=><tr key={item.contactId} onClick={()=>openCrmContact(item)} className="cursor-pointer border-t hover:bg-[#FAF7F7]"><td className="p-3 font-bold">{item.firstName} {item.lastName}</td><td className="p-3">{item.email||'—'}</td><td className="p-3">{item.phone||'—'}</td><td className="p-3">{item.source||'—'}</td></tr>)}{crmContacts.length===0&&<tr><td colSpan={4} className="p-6 text-center text-sm text-[#888]">No contacts yet.</td></tr>}</tbody></table>}{contactDirectoryTab==="Companies"&&<div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">{crmCompanies.filter(company=>[company.name,company.industry,company.website,company.email].some(v=>String(v||'').toLowerCase().includes(contactSearch.toLowerCase()))).map(company=><article key={company.company_id} className="rounded-xl border p-3"><p className="font-bold">{company.name}</p><p className="mt-1 text-xs text-[#777]">{company.industry||company.website||company.email||"Company profile"}</p></article>)}{crmCompanies.length===0&&<p className="p-3 text-sm text-[#888]">No companies added yet.</p>}</div>}</div></div>
        </section>}
        {selectedCrmContact&&activeArea==='Contacts'&&<div className="fixed inset-0 z-[80] flex justify-end bg-[#1D1D1D]/55 backdrop-blur-[2px]" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedCrmContact(null);}}>
          <section className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-[#F7F6F6] shadow-2xl"><header className="flex items-center justify-between border-b bg-white px-5 py-4"><div><p className="text-[10px] font-extrabold uppercase tracking-wider text-[#BB0D15]">HYNOVA · Contact 360°</p><h2 className="mt-1 text-xl font-extrabold">{selectedCrmContact.profile?.contact?.first_name||selectedCrmContact.firstName} {selectedCrmContact.profile?.contact?.last_name||selectedCrmContact.lastName}</h2><p className="text-xs text-[#777]">{selectedCrmContact.profile?.contact?.company_name||selectedCrmContact.source||'Contact profile'}</p></div><button onClick={()=>setSelectedCrmContact(null)} aria-label="Close contact profile" className="rounded-lg border p-2"><X size={18}/></button></header>
            <nav className="flex gap-1 overflow-x-auto border-b bg-white px-4 py-3">{contactProfileTabs.map(tab=><button key={tab} onClick={()=>setCrmContactProfileTab(tab)} className={crmContactProfileTab===tab?'shrink-0 rounded-lg bg-[#BB0D15] px-3 py-2 text-xs font-bold text-white':'shrink-0 rounded-lg border bg-white px-3 py-2 text-xs font-bold text-[#5D5555]'}>{tab}</button>)}</nav>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">{crmContactProfileLoading&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">Loading linked records…</p>}{crmContactProfileError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{crmContactProfileError}</p>}
              {crmContactProfileTab==='Overview'&&<div className="grid gap-3 md:grid-cols-2"><article className="rounded-xl border bg-white p-4"><h3 className="font-extrabold">Person details</h3><p className="mt-3 text-sm">{selectedCrmContact.profile?.contact?.email||selectedCrmContact.email||'No email'}</p><p className="mt-1 text-sm">{selectedCrmContact.profile?.contact?.phone||selectedCrmContact.phone||'No phone'}</p><p className="mt-2 text-xs text-[#777]">Lifecycle: {selectedCrmContact.profile?.contact?.lifecycle_stage||selectedCrmContact.lifecycleStage||'Lead'}</p><p className="mt-1 text-xs text-[#777]">Source: {selectedCrmContact.profile?.contact?.source||selectedCrmContact.source||'Unknown'}</p></article><article className="rounded-xl border bg-white p-4"><h3 className="font-extrabold">Relationship summary</h3><div className="mt-3 grid grid-cols-2 gap-2">{[['Enquiries',selectedCrmContact.profile?.enquiries?.length||0],['Applications',selectedCrmContact.profile?.applications?.length||0],['Conversations',selectedCrmContact.profile?.conversations?.length||0],['Tasks',selectedCrmContact.profile?.tasks?.length||0]].map(([k,v]:any)=><div key={k} className="rounded-lg bg-[#F8F5F5] p-3"><p className="text-xs text-[#777]">{k}</p><p className="text-xl font-extrabold text-[#BB0D15]">{v}</p></div>)}</div></article></div>}
              {crmContactProfileTab==='Tags'&&<section className="space-y-3 rounded-xl border bg-white p-4"><h3 className="font-extrabold">Contact tags</h3>{permissions.includes('customers.manage')&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const tag=(form.elements.namedItem('profileTag') as HTMLSelectElement).value;if(tag)assignCrmTag(String(selectedCrmContact.contactId),tag);(form.elements.namedItem('profileTag') as HTMLSelectElement).value='';}} className="flex gap-2"><select name="profileTag" defaultValue="" className="min-h-10 flex-1 rounded-lg border bg-white p-2 text-sm"><option value="">Select a tag</option>{crmTags.map(tag=><option key={tag.tag_id} value={tag.tag_id}>{tag.name}</option>)}</select><button className="rounded-lg bg-[#BB0D15] px-3 text-xs font-bold text-white">Add tag</button></form>}<div className="flex flex-wrap gap-2">{(selectedCrmContact.profile?.contact?.tags||selectedCrmContact.tags||[]).map((tag:any)=><span key={tag.tag_id||tag.name} className="rounded-full bg-[#F9EDEE] px-3 py-1 text-xs font-semibold text-[#9B0B12]">{tag.name||tag}</span>)}</div>{permissions.includes('customers.manage')&&<form onSubmit={saveCrmTag} className="flex gap-2 border-t pt-3"><input value={tagDraft} onChange={e=>setTagDraft(e.target.value)} placeholder="Create a new tag" className="min-h-10 min-w-0 flex-1 rounded-lg border p-2 text-sm"/><button className="rounded-lg border px-3 text-xs font-bold">Create tag</button></form>}</section>}
               {crmContactProfileTab==='Enquiries'&&<div className="space-y-3">{(selectedCrmContact.profile?.enquiries||[]).map((x:any)=><article key={x.lead_ref} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{x.requested_service||'Website enquiry'}</p><p className="mt-1 text-xs text-[#777]">{x.lead_ref} · {[x.town,x.county].filter(Boolean).join(', ')}</p></div><span className="inline-flex rounded-full bg-[#F9EDEE] px-2 py-1 text-xs font-bold text-[#A80B12]">{x.follow_up_status}</span></div><div className="mt-3 grid gap-1 text-xs text-[#666] sm:grid-cols-2"><p>Submitted by: {x.customer_name||'—'}</p><p>Email: {x.customer_email||'—'}</p><p>Phone: {x.customer_phone||'—'}</p><p>Source: {x.source||'Website'}</p></div><div className="mt-3 rounded-lg bg-[#F7F6F6] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#888]">Original request</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#444]">{x.customer_request||'No additional request details were submitted.'}</p></div></article>)}{!selectedCrmContact.profile?.enquiries?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No linked enquiries found for this contact.</p>}</div>}
              {crmContactProfileTab==='Applications'&&<div className="space-y-3">{(selectedCrmContact.profile?.applications||[]).map((x:any)=><article key={x.application_ref} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{x.applicant_type==='COMPANY'?'Registered company application':'Individual technician application'}</p><p className="mt-1 text-xs text-[#777]">{x.application_ref} · {x.created_at}</p></div><span className="inline-flex rounded-full bg-[#F9EDEE] px-2 py-1 text-xs font-bold text-[#A80B12]">{x.status}</span></div><div className="mt-3 grid gap-1 text-xs text-[#666] sm:grid-cols-2"><p>Applicant: {x.full_name||'—'}</p><p>Email: {x.email||'—'}</p><p>Phone: {x.phone||'—'}</p><p>Location: {[x.town,x.county].filter(Boolean).join(', ')||'—'}</p></div><p className="mt-3 text-sm text-[#555]">Specialties: {(()=>{try{return (JSON.parse(x.specialties_json||'[]') as string[]).join(', ')||'Not supplied';}catch{return 'Not supplied';}})()}</p></article>)}{!selectedCrmContact.profile?.applications?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No linked technician applications found for this applicant.</p>}</div>}
              {crmContactProfileTab==='Conversations'&&<div className="space-y-2">{(selectedCrmContact.profile?.conversations||[]).map((x:any)=><article key={x.conversation_id} className="rounded-xl border bg-white p-4"><p className="font-bold">{x.subject||'Conversation'}</p><p className="mt-1 text-xs text-[#777]">{x.channel} · {x.status} · {x.updated_at}</p></article>)}{!selectedCrmContact.profile?.conversations?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No linked conversations.</p>}</div>}
              {crmContactProfileTab==='Tasks'&&<div className="space-y-2">{(selectedCrmContact.profile?.tasks||[]).map((x:any)=><article key={x.task_id} className="rounded-xl border bg-white p-4"><p className="font-bold">{x.title}</p><p className="mt-1 text-xs text-[#777]">{x.priority} · {x.status} · {x.due_at||'No due date'}</p></article>)}{!selectedCrmContact.profile?.tasks?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No linked tasks.</p>}</div>}
              {crmContactProfileTab==='Projects'&&<div className="space-y-2">{(selectedCrmContact.profile?.projects||[]).map((x:any)=><article key={x.workflow_id} className="rounded-xl border bg-white p-4"><p className="font-bold">{x.requested_service||'Project delivery'}</p><p className="mt-1 text-xs text-[#777]">{x.workflow_id} · {x.status} · {x.created_at}</p></article>)}{!selectedCrmContact.profile?.projects?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No linked project workflows.</p>}</div>}
              {crmContactProfileTab==='Quotations'&&<div className="space-y-2">{(selectedCrmContact.profile?.quotations||[]).map((x:any)=><article key={x.quote_ref} className="rounded-xl border bg-white p-4"><div className="flex justify-between gap-2"><p className="font-bold">{x.quote_ref}</p><span className="text-xs font-bold text-[#BB0D15]">KES {Number(x.grand_total_kes||0).toLocaleString('en-KE')}</span></div><p className="mt-1 text-xs text-[#777]">{x.project_scope} · {x.status}</p></article>)}{!selectedCrmContact.profile?.quotations?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No linked quotations.</p>}</div>}
              {crmContactProfileTab==='Documents'&&<p className="rounded-xl border bg-white p-4 text-sm text-[#777]">Documents are not yet connected to the unified contact profile. Existing application and project files remain in their current records.</p>}
              {crmContactProfileTab==='Activity'&&<div className="space-y-2">{(selectedCrmContact.profile?.activities||[]).map((x:any)=><article key={x.activity_id} className="rounded-xl border bg-white p-4"><p className="font-bold">{x.summary}</p><p className="mt-1 text-xs text-[#777]">{x.actor_user_id} · {x.created_at}</p></article>)}{!selectedCrmContact.profile?.activities?.length&&<p className="rounded-xl bg-white p-4 text-sm text-[#777]">No activity recorded.</p>}</div>}
            </div>
          </section></div>}
        {activeArea==='Tasks and activity' && <section className="space-y-4">
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-extrabold">Tasks and activity</h2><p className="text-sm text-[#777]">A shared follow-up queue for customer work and team assignments.</p></div><span className="rounded-full bg-[#F9EDEE] px-3 py-1.5 text-xs font-bold text-[#A80B12]">{crmTasks.length} tasks</span></div>
            <form onSubmit={createCrmTask} className="mt-4 grid gap-3 md:grid-cols-2"><label className="text-xs font-bold">Task title<input required value={crmTaskTitle} onChange={e=>setCrmTaskTitle(e.target.value)} placeholder="Call customer to confirm survey" className="mt-1 min-h-11 w-full rounded-lg border p-3 text-sm font-normal"/></label><label className="text-xs font-bold">Due date<input type="datetime-local" value={crmTaskDue} onChange={e=>setCrmTaskDue(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border p-3 text-sm font-normal"/></label><label className="text-xs font-bold">Description<textarea value={crmTaskDescription} onChange={e=>setCrmTaskDescription(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border p-3 text-sm font-normal"/></label><div className="flex items-end gap-2"><select value={crmTaskPriority} onChange={e=>setCrmTaskPriority(e.target.value)} className="min-h-11 flex-1 rounded-lg border bg-white p-2 text-sm"><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option></select><select value={crmTaskAssignee} onChange={e=>setCrmTaskAssignee(e.target.value)} className="min-h-11 flex-1 rounded-lg border bg-white p-2 text-sm"><option value="">Unassigned</option>{crmMembers.map(member=><option key={member.user_id} value={member.user_id}>{member.display_name||member.email||member.role}</option>)}</select><select value={crmTaskCustomer} onChange={e=>setCrmTaskCustomer(e.target.value)} className="min-h-11 flex-1 rounded-lg border bg-white p-2 text-sm"><option value="">No linked customer</option>{(workspaceData?.customers||[]).map((customer:any)=><option key={customer.customerId||customer.id} value={customer.customerId||customer.id}>{customer.purchaserName||customer.customerName||'Customer'}</option>)}</select><button disabled={crmTaskBusy||!crmTaskTitle.trim()} className="min-h-11 rounded-lg bg-[#BB0D15] px-4 text-sm font-bold text-white disabled:opacity-50">{crmTaskBusy?'Saving…':'Create task'}</button></div></form>
          </div>
          {crmTaskError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{crmTaskError}</p>}
          <div className="grid gap-3 lg:grid-cols-4">{['Open','In Progress','Waiting','Completed','Cancelled'].map(stage=>{const items=crmTasks.filter(task=>task.status===stage);return <section key={stage} className="rounded-2xl border border-[#E7E1E1] bg-[#F3F1F1] p-3"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-extrabold">{stage}</h3><span className="rounded-full bg-white px-2 py-1 text-xs font-bold">{items.length}</span></div><div className="space-y-2">{items.map(task=><article key={task.task_id} className="rounded-xl border border-[#E7E1E1] bg-white p-3"><p className="text-sm font-bold">{task.title}</p><p className="mt-1 text-xs text-[#777]">{task.description||'No description'}</p>{(task.customer_name||task.assignee_name)&&<p className="mt-2 text-[10px] text-[#777]">{task.customer_name?'Customer: '+task.customer_name:''}{task.assignee_name?' · Assigned: '+task.assignee_name:''}</p>}<div className="mt-2 flex items-center justify-between gap-2"><span className="text-[10px] font-bold text-[#BB0D15]">{task.priority}</span><select aria-label="Update task status" value={task.status} onChange={e=>updateCrmTask(String(task.task_id),e.target.value)} className="max-w-[130px] rounded-lg border bg-white p-1 text-[10px]">{['Open','In Progress','Waiting','Completed','Cancelled'].map(x=><option key={x}>{x}</option>)}</select></div>{task.due_at&&<p className="mt-2 text-[10px] text-[#777]">Due {new Date(task.due_at).toLocaleString()}</p>}</article>)}{items.length===0&&<p className="rounded-lg border border-dashed border-[#D5D5D5] p-4 text-center text-xs text-[#999]">No tasks here</p>}</div></section>})}</div>
        </section>}
        {activeArea==='Conversations inbox' && <section className="space-y-4">
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><h2 className="text-lg font-extrabold">Conversations inbox</h2><p className="mt-1 text-sm text-[#777]">Internal team conversations are live. Email and WhatsApp channels require provider credentials and sender verification before customer messages can be sent.</p><form onSubmit={createInternalConversation} className="mt-4 flex flex-col gap-2 sm:flex-row"><input required value={crmNewConversation} onChange={e=>setCrmNewConversation(e.target.value)} placeholder="Conversation subject or team discussion" className="min-h-11 flex-1 rounded-lg border p-3 text-sm"/><select value={crmNewConversationChannel} onChange={e=>setCrmNewConversationChannel(e.target.value)} className="min-h-11 rounded-lg border bg-white p-2 text-sm"><option value="internal">Internal</option><option value="email">Email</option><option value="whatsapp">WhatsApp (setup required)</option></select><button className="rounded-lg bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white">Create conversation</button></form></div>
          {crmInboxError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{crmInboxError}</p>}
          <div className="grid gap-4 lg:grid-cols-[minmax(260px,360px)_1fr]"><div className="space-y-2">{crmConversations.map(item=><button type="button" key={item.conversation_id} onClick={()=>openCrmConversation(item)} className={`w-full rounded-xl border bg-white p-4 text-left ${selectedConversation?.conversation_id===item.conversation_id?'border-[#BB0D15] ring-1 ring-[#BB0D15]':'border-[#E7E1E1]'}`}><div className="flex items-center justify-between gap-2"><p className="font-bold">{item.subject||item.contact_name||'Customer conversation'}</p><span className="rounded-full bg-[#F9EDEE] px-2 py-1 text-[10px] font-bold text-[#A80B12]">{item.channel} · {item.status}</span></div><p className="mt-1 text-xs text-[#777]">Updated {item.updated_at?new Date(item.updated_at).toLocaleString():'—'}</p></button>)}{crmConversations.length===0&&<p className="rounded-xl border border-dashed bg-white p-6 text-sm text-[#777]">No conversations yet. Start an internal conversation above.</p>}</div><section className="flex min-h-[360px] flex-col rounded-xl border border-[#E7E1E1] bg-white p-4"><h3 className="font-extrabold">{selectedConversation?.subject||'Select a conversation'}</h3><div className="my-3 flex-1 space-y-2 overflow-y-auto rounded-lg bg-[#F8F6F6] p-3">{crmMessages.map(message=><article key={message.message_id} className="max-w-[85%] rounded-xl bg-white p-3 shadow-sm"><p className="whitespace-pre-wrap text-sm">{message.body}</p><p className="mt-1 text-[10px] text-[#888]">Internal team message · {message.created_at?new Date(message.created_at).toLocaleString():''}</p></article>)}{selectedConversation&&crmMessages.length===0&&<p className="text-sm text-[#888]">No messages in this conversation yet.</p>}{!selectedConversation&&<p className="text-sm text-[#888]">Choose a conversation to view its messages.</p>}</div>{selectedConversation&&<form onSubmit={sendCrmInternalMessage} className="flex flex-col gap-2 sm:flex-row"><select value={crmMessageChannel} onChange={e=>setCrmMessageChannel(e.target.value)} className="min-h-11 rounded-lg border bg-white p-2 text-xs"><option value="internal">Internal note</option><option value="email">Send email</option><option value="whatsapp">WhatsApp</option></select><input value={crmMessageDraft} onChange={e=>setCrmMessageDraft(e.target.value)} placeholder={crmMessageChannel==='internal'?'Write an internal message…':'Write customer message…'} className="min-h-11 min-w-0 flex-1 rounded-lg border p-3 text-sm"/><button disabled={crmMessageBusy||!crmMessageDraft.trim()} className="rounded-lg bg-[#BB0D15] px-4 text-sm font-bold text-white disabled:opacity-50">{crmMessageBusy?'Sending…':crmMessageChannel==='internal'?'Send internally':'Send'}</button></form>}</section></div>
        </section>}
        {activeArea==='Team access and audit' && (['ADMIN','OWNER'].includes(identity.role || '') || identity.platformAdmin) && <section className="space-y-4">
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5 space-y-4">
            <div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">Administration · Team access</p><h2 className="mt-1 text-xl font-extrabold text-[#2D2D2D]">Invite a staff member</h2><p className="mt-1 text-sm text-[#5C4D50]">Create a single-use invitation for an authorised HYNOVA role. Invitations expire after 24 hours.</p></div>
            <form onSubmit={sendInvite} className="grid gap-3 sm:grid-cols-[1fr_190px_auto] sm:items-end">
              <label className="block text-sm font-semibold">Work email<input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="colleague@hynovaenterprises.com" className="mt-2 min-h-12 w-full rounded-xl border border-[#D5D5D5] p-3 text-base font-normal"/></label>
              <label className="block text-sm font-semibold">Access role<select value={inviteRole} onChange={e=>setInviteRole(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[#D5D5D5] bg-white p-3 text-base"><option value="OPERATIONS">Operations</option><option value="DISPATCH">Dispatch</option><option value="FINANCE">Finance</option><option value="EXECUTIVE">Executive</option><option value="SALES">Sales</option><option value="ADMIN">Administrator</option></select></label>
              <button disabled={inviteBusy || !inviteEmail.trim()} className="rounded-xl bg-[#BB0D15] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{inviteBusy?'Creating…':'Create invitation'}</button>
            </form>
            {inviteMessage && <p role="status" className="text-sm text-[#5C4D50]">{inviteMessage}</p>}
            {inviteLink === 'sent' && <div className="rounded-xl border border-[#B7DCC3] bg-[#EAF5EE] p-3 text-sm font-semibold text-[#23633B]">Invitation email sent. The staff member can use the Accept invitation button in the email to activate access.</div>}
          </div>
          <div className="rounded-2xl border border-[#E7E1E1] bg-white p-5"><p className="text-xs font-bold uppercase tracking-wider text-[#777]">Verified staff session</p><p className="mt-2 font-bold text-[#2D2D2D]">{identity.email || 'Authorized staff member'}</p><p className="mt-1 text-sm text-[#5C4D50]">Access role: <strong>{identity.role}</strong></p><span className="mt-3 inline-block rounded-full bg-[#EAF5EE] px-3 py-1 text-xs font-bold text-[#23633B]">Server verified</span></div>
        </section>}
        {activeArea==='Customer records' && permissions.includes('customers.view') && <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E1E1] bg-white p-5">
            <div><h3 className="font-extrabold text-[#2D2D2D]">Customer records</h3><p className="text-sm text-[#777]">A shared customer workspace for active relationships and service history.</p></div>
            <div className="flex items-center gap-2"><span className="rounded-full bg-[#F7E7E8] px-3 py-1.5 text-sm font-bold">{(workspaceData?.customers || []).length} customers</span><div className="flex rounded-xl border border-[#E7E1E1] p-1"><button onClick={()=>setCustomerView('board')} className={`rounded-lg px-3 py-2 text-xs font-bold ${customerView==='board'?'bg-[#BB0D15] text-white':'text-[#625B5B]'}`}>Board</button><button onClick={()=>setCustomerView('list')} className={`rounded-lg px-3 py-2 text-xs font-bold ${customerView==='list'?'bg-[#BB0D15] text-white':'text-[#625B5B]'}`}>List</button></div></div>
          </div>
          {permissions.includes('customers.manage') && <details className="rounded-2xl border border-[#E7E1E1] bg-white p-4"><summary className="cursor-pointer font-bold text-[#BB0D15]">Add a customer</summary><form onSubmit={createCustomer} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold">Customer name<input required value={customerDraft.purchaserName} onChange={e=>setCustomerDraft(v=>({...v,purchaserName:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <label className="text-xs font-semibold">Phone number<input required value={customerDraft.purchaserPhone} onChange={e=>setCustomerDraft(v=>({...v,purchaserPhone:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <label className="text-xs font-semibold">Email<input type="email" value={customerDraft.purchaserEmail} onChange={e=>setCustomerDraft(v=>({...v,purchaserEmail:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <label className="text-xs font-semibold">Installation location<input value={customerDraft.installationLocation} onChange={e=>setCustomerDraft(v=>({...v,installationLocation:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3 text-sm"/></label>
            <button disabled={customerSaving} className="min-h-11 rounded-lg bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{customerSaving?'Saving…':'Create customer record'}</button>
            {customerMessage && <p role="status" className="text-sm text-[#5C4D50] sm:col-span-2">{customerMessage}</p>}
          </form></details>}
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading customer records…</p>}
          {workspaceDataError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{workspaceDataError}</p>}
          {(workspaceData?.customers || []).length===0 && !workspaceDataLoading && <p className="rounded-xl border border-dashed bg-white p-6 text-sm text-[#777]">No customer records are currently linked to this workspace. Convert an enquiry or add a customer record.</p>}
          {customerView==='board' && <div className="overflow-x-auto pb-3"><div className="flex min-w-max items-start gap-3">
            {['New','Active','Completed'].map(stage=>{const customers=(workspaceData?.customers || []).filter((item:any)=>(String(item.lifecycleStatus || item.status || 'New').toLowerCase().includes('prospect')?'new':String(item.lifecycleStatus || item.status || 'New').toLowerCase())===stage.toLowerCase());return <div key={stage} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain');if(id)moveCustomer(id,stage)}} className="w-[280px] rounded-2xl border border-[#E7E1E1] bg-[#F3F1F1] p-3"><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-extrabold">{stage}</h4><span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#777]">{customers.length}</span></div><div className="space-y-2">{customers.map((item:any)=><article key={item.customerId || item.id} draggable={permissions.includes('customers.manage')} onDragStart={e=>e.dataTransfer.setData('text/plain',String(item.customerId || item.id))} className={`rounded-xl border border-[#E5DEDE] bg-white p-3 shadow-sm ${permissions.includes('customers.manage')?'cursor-grab active:cursor-grabbing':''}`}><button onClick={()=>{setSelectedCustomer(item);setCustomerProfileTab('Overview');setCustomerNote('');setCustomerProfileError('')}} className="w-full text-left"><p className="font-bold text-[#2D2D2D]">{item.purchaserName || item.customerName || 'Customer'}</p><p className="mt-1 text-xs text-[#666]">{item.purchaserPhone || item.purchaserEmail || 'Contact details not supplied'}</p><p className="mt-2 text-xs text-[#777]">{item.installationLocation || item.town || item.county || 'Location not supplied'}</p><span className="mt-3 inline-flex text-xs font-bold text-[#BB0D15]">Open customer profile →</span></button></article>)}{customers.length===0&&<p className="rounded-xl border border-dashed border-[#D5D5D5] px-3 py-6 text-center text-xs text-[#999]">Drop customers here</p>}</div></div>})}
          </div></div>}
          {customerView==='list' && <div className="overflow-x-auto rounded-2xl border border-[#E7E1E1] bg-white"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-[#F8F5F5] text-xs uppercase text-[#777]"><tr><th className="p-3">Customer</th><th className="p-3">Contact</th><th className="p-3">Location</th><th className="p-3">Reference</th><th className="p-3">Profile</th></tr></thead><tbody>{(workspaceData?.customers || []).map((item:any)=><tr key={item.customerId || item.id} className="border-t border-[#EEE]"><td className="p-3 font-bold">{item.purchaserName || item.customerName}</td><td className="p-3">{item.purchaserPhone || ''}<br/>{item.purchaserEmail || ''}</td><td className="p-3">{item.installationLocation || item.county || '—'}</td><td className="p-3">{item.customerId || item.id}</td><td className="p-3"><button onClick={()=>{setSelectedCustomer(item);setCustomerProfileTab('Overview');setCustomerNote('');setCustomerProfileError('')}} className="font-bold text-[#BB0D15]">Open profile →</button></td></tr>)}</tbody></table></div>}
        </section>}
             {selectedCustomer && activeArea==='Customer records' && <div className="fixed inset-0 z-[75] flex justify-end bg-[#1D1D1D]/55 backdrop-blur-[2px]" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedCustomer(null)}}>
          <section className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-[#F7F6F6] shadow-2xl">
            <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E9E3E3] bg-white px-5 py-4 sm:px-7">
              <div><p className="text-[10px] font-extrabold uppercase tracking-[.17em] text-[#BB0D15]">HYNOVA · Customer workspace</p><h3 className="mt-1 text-xl font-extrabold text-[#2D2D2D]">{selectedCustomer.purchaserName || selectedCustomer.customerName || 'Customer profile'}</h3></div>
              <button onClick={()=>setSelectedCustomer(null)} className="rounded-xl border border-[#E5DEDE] p-2.5 text-[#555] hover:bg-[#F8F5F5]" aria-label="Close customer profile"><X size={19}/></button>
            </header>
            <div className="flex-1 overflow-y-auto">
              <div className="space-y-5 p-4 sm:p-7">
                <div className="rounded-2xl bg-[#2D2D2D] p-5 text-white shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10"><CircleUserRound size={25}/></div><div><h4 className="text-lg font-extrabold">{selectedCustomer.purchaserName || selectedCustomer.customerName || 'Customer'}</h4><p className="mt-0.5 text-sm text-white/65">{selectedCustomer.customerType || 'Customer'} · {[selectedCustomer.town,selectedCustomer.county,selectedCustomer.installationLocation].filter(Boolean).join(', ') || 'Location not supplied'}</p><span className="mt-1 inline-flex rounded-full bg-[#BB0D15] px-2.5 py-1 text-[11px] font-bold">{selectedCustomer.lifecycleStatus || selectedCustomer.status || 'New'}</span></div></div>
                    <div className="text-left sm:text-right"><p className="text-[10px] uppercase tracking-wider text-white/50">Customer reference</p><p className="mt-1 text-sm font-bold">{selectedCustomer.customerId || selectedCustomer.id || '—'}</p>{permissions.includes('customers.manage')&&<label className="mt-3 block text-left text-[10px] font-semibold text-white/60 sm:text-right">Lifecycle stage<select value={selectedCustomer.lifecycleStatus || selectedCustomer.status || 'New'} onChange={e=>moveCustomer(String(selectedCustomer.customerId || selectedCustomer.id),e.target.value)} className="mt-1 block rounded-lg border border-white/20 bg-[#414141] px-3 py-2 text-xs text-white"><option>New</option><option>Active</option><option>Completed</option></select></label>}</div>
                  </div>
                  <div className="mt-5 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2"><div><p className="text-[11px] text-white/55">Phone</p><p className="mt-1 text-sm font-semibold">{selectedCustomer.purchaserPhone || 'Not supplied'}</p></div><div><p className="text-[11px] text-white/55">Email</p><p className="mt-1 break-all text-sm font-semibold">{selectedCustomer.purchaserEmail || 'Not supplied'}</p></div><div><p className="text-[11px] text-white/55">Assigned to</p><p className="mt-1 text-sm font-semibold">{selectedCustomer.assignedTo || selectedCustomer.assigned_to || 'Unassigned'}</p></div><div><p className="text-[11px] text-white/55">Source</p><p className="mt-1 text-sm font-semibold">{selectedCustomer.source || 'Customer records'}</p></div></div>
                </div>
                <nav className="sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto border-b border-[#E8E2E2] bg-[#F7F6F6] px-4 pb-3 sm:-mx-7 sm:px-7">{['Overview','Enquiries','Projects','Quotations','Notes','Activity','Conversations','Documents'].map(tab=><button key={tab} onClick={()=>setCustomerProfileTab(tab)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition ${customerProfileTab===tab?'bg-[#BB0D15] text-white shadow-sm':'border border-[#E8E2E2] bg-white text-[#5D5555] hover:border-[#D36267]'}`}>{tab}</button>)}</nav>
                {customerProfileTab==='Overview'&&<div className="grid gap-4 lg:grid-cols-2">
                  <section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Customer details</h4><div className="mt-4 grid gap-4 sm:grid-cols-2">{[['Installation location',selectedCustomer.installationLocation],['Property type',selectedCustomer.propertyType],['Installation recipient',selectedCustomer.installationRecipient],['Created',selectedCustomer.createdDate || selectedCustomer.createdAt],['Town',selectedCustomer.town],['County',selectedCustomer.county]].map(([label,value]:any)=><div key={label}><p className="text-[11px] text-[#999]">{label}</p><p className="mt-1 break-words text-sm font-semibold text-[#302B2B]">{value || 'Not supplied'}</p></div>)}</div></section>
                  <section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">At a glance</h4><div className="mt-4 grid grid-cols-2 gap-3">{[['Enquiries',relatedEnquiries.length],['Projects',relatedProjects.length],['Quotations',relatedQuotes.length],['Internal notes',(selectedCustomer.internalNotes||[]).length]].map(([label,value]:any)=><div key={label} className="rounded-xl bg-[#F8F5F5] p-3"><p className="text-xs text-[#777]">{label}</p><p className="mt-1 text-2xl font-extrabold text-[#BB0D15]">{value}</p></div>)}</div></section>
                </div>}
                {customerProfileTab==='Enquiries'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Enquiry history</h4>{relatedEnquiries.length?<div className="mt-3 space-y-2">{relatedEnquiries.map((item:any)=><article key={item.lead_ref} className="rounded-xl border border-[#EEE] p-3"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">{item.requested_service || 'Website enquiry'}</strong><span className="rounded-full bg-[#F9EDEE] px-2 py-1 text-[10px] font-bold text-[#A80B12]">{item.follow_up_status}</span></div><p className="mt-1 text-xs text-[#777]">{item.lead_ref} · {item.created_at?new Date(item.created_at).toLocaleDateString():'Date unavailable'}</p></article>)}</div>:<p className="mt-3 text-sm text-[#888]">No matching website enquiries are linked to this customer yet.</p>}</section>}
                {customerProfileTab==='Projects'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Projects and delivery</h4>{relatedProjects.length?<div className="mt-3 space-y-2">{relatedProjects.map((item:any,index:number)=><article key={item.projectRef || item.project_ref || item.id || index} className="rounded-xl border p-3"><strong className="text-sm">{item.projectName || item.project_name || item.projectRef || item.project_ref || 'Project'}</strong><p className="mt-1 text-xs text-[#777]">{item.status || item.projectStatus || 'Status not set'}</p></article>)}</div>:<p className="mt-3 text-sm text-[#888]">No projects are currently linked to this customer.</p>}</section>}
                {customerProfileTab==='Quotations'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Quotation history</h4>{relatedQuotes.length?<div className="mt-3 space-y-2">{relatedQuotes.map((item:any,index:number)=><article key={item.quoteRef || item.quote_ref || item.id || index} className="flex flex-wrap justify-between gap-2 rounded-xl border p-3"><div><strong className="text-sm">{item.quoteRef || item.quote_ref || 'Quotation'}</strong><p className="mt-1 text-xs text-[#777]">{item.projectScope || item.project_scope || 'Scope not supplied'}</p></div><div className="text-right"><p className="text-sm font-bold text-[#BB0D15]">{Number.isFinite(Number(item.grandTotalKES))?'KES '+Number(item.grandTotalKES).toLocaleString('en-KE'):'Amount unavailable'}</p><p className="text-xs text-[#777]">{item.status || 'Status not set'}</p></div></article>)}</div>:<p className="mt-3 text-sm text-[#888]">No quotations are currently linked to this customer.</p>}</section>}
                {customerProfileTab==='Notes'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><div className="flex items-center justify-between gap-2"><div><h4 className="font-extrabold">Internal notes</h4><p className="mt-1 text-xs text-[#777]">Visible only to authorised HYNOVA staff.</p></div><span className="rounded-full bg-[#F9EDEE] px-2.5 py-1 text-[10px] font-bold text-[#A80B12]">Staff only</span></div>
                  {permissions.includes('customers.manage')?<form onSubmit={saveCustomerNote} className="mt-4 space-y-2"><textarea rows={3} maxLength={3000} value={customerNote} onChange={e=>setCustomerNote(e.target.value)} placeholder="Add context, follow-up instructions or important observations…" className="w-full rounded-xl border border-[#D5D5D5] p-3 text-sm outline-none focus:border-[#BB0D15]"/><div className="flex justify-end"><button disabled={customerNoteSaving||!customerNote.trim()} className="rounded-xl bg-[#BB0D15] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{customerNoteSaving?'Saving…':'Add internal note'}</button></div></form>:<p className="mt-3 text-sm text-[#777]">Your role has view-only access to internal notes.</p>}
                  {customerProfileError&&<p role="alert" className="mt-2 text-sm text-red-700">{customerProfileError}</p>}<div className="mt-4 space-y-2">{(selectedCustomer.internalNotes||[]).map((note:any,index:number)=><article key={note.noteId||index} className="rounded-xl bg-[#F8F6F6] p-3"><p className="whitespace-pre-wrap text-sm">{note.note}</p><p className="mt-2 text-[10px] text-[#888]">{note.actorEmail||note.actorUserId||'Staff'} · {note.createdAt?new Date(note.createdAt).toLocaleString():'Time unavailable'}</p></article>)}{!(selectedCustomer.internalNotes||[]).length&&<p className="text-sm text-[#888]">No internal notes yet.</p>}</div>
                </section>}
                {customerProfileTab==='Activity'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Recent activity</h4><div className="mt-3 space-y-3"><article className="border-l-2 border-[#BB0D15] pl-3"><p className="text-sm font-semibold">Customer record created</p><p className="text-xs text-[#888]">{selectedCustomer.createdDate||selectedCustomer.createdAt||'Creation date unavailable'}</p></article>{customerCrmActivities.map((item:any)=><article key={item.activity_id} className="border-l-2 border-[#D5D5D5] pl-3"><p className="text-sm font-semibold">{item.summary}</p>{item.details&&<p className="mt-1 text-xs text-[#666]">{item.details}</p>}<p className="text-xs text-[#888]">{item.actor_user_id} · {item.created_at?new Date(item.created_at).toLocaleString():''}</p></article>)}{(selectedCustomer.internalNotes||[]).map((note:any,index:number)=><article key={note.noteId||index} className="border-l-2 border-[#D5D5D5] pl-3"><p className="text-sm font-semibold">Internal note added</p><p className="text-xs text-[#888]">{note.actorEmail||note.actorUserId||'Staff'} · {note.createdAt||''}</p></article>)}</div></section>}
                {customerProfileTab==='Conversations'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Customer conversations</h4><p className="mt-1 text-xs text-[#777]">Internal team discussion linked to this customer. These notes are not sent to the customer.</p><form onSubmit={createCustomerConversation} className="mt-3 flex flex-col gap-2 sm:flex-row"><input required value={customerConversationTitle} onChange={e=>setCustomerConversationTitle(e.target.value)} placeholder="Start a discussion about this customer…" className="min-h-11 flex-1 rounded-lg border p-3 text-sm"/><select value={customerConversationChannel} onChange={e=>setCustomerConversationChannel(e.target.value)} className="min-h-11 rounded-lg border bg-white p-2 text-xs"><option value="internal">Internal</option><option value="email">Email</option><option value="whatsapp">WhatsApp (setup required)</option></select><button className="rounded-lg bg-[#BB0D15] px-4 py-2 text-xs font-bold text-white">Start discussion</button></form>{customerConversationError&&<p role="alert" className="mt-2 text-sm text-red-700">{customerConversationError}</p>}<div className="mt-4 space-y-2">{customerConversations.map(item=><article key={item.conversation_id} className="rounded-xl border p-3"><p className="text-sm font-bold">{item.subject||'Customer discussion'}</p><p className="mt-1 text-xs text-[#777]">{item.status} · {item.updated_at?new Date(item.updated_at).toLocaleString():''}</p></article>)}{customerConversations.length===0&&<p className="text-sm text-[#888]">No internal conversations linked to this customer yet.</p>}</div></section>}
                {customerProfileTab==='Documents'&&<section className="rounded-2xl border border-[#E8E2E2] bg-white p-5"><h4 className="font-extrabold">Customer documents</h4><p className="mt-2 text-sm text-[#777]">No customer document library is connected yet.</p></section>}
                {customerProfileTab!=='Notes'&&customerProfileTab!=='Overview'&&customerProfileTab!=='Enquiries'&&customerProfileTab!=='Projects'&&customerProfileTab!=='Quotations'&&customerProfileTab!=='Activity'&&customerProfileTab!=='Conversations'&&customerProfileTab!=='Documents'&&null}
              </div>
            </div>
          </section>
        </div>}
        {activeArea==='Technician applications' && permissions.includes('technicians.view') && <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E1E1] bg-white p-5">
            <div><h3 className="font-extrabold">Technician network applications</h3><p className="text-sm text-[#777]">Individual technicians and registered companies, retrieved from the actual application register.</p></div>
            <div className="flex items-center gap-2"><span className="rounded-full bg-[#F7E7E8] px-3 py-1.5 text-sm font-bold">{technicianApplications.length} applications</span><select value={technicianApplicationType} onChange={e=>setTechnicianApplicationType(e.target.value as 'ALL'|'INDIVIDUAL'|'COMPANY')} className="rounded-lg border border-[#E7E1E1] bg-white px-3 py-2 text-sm"><option value="ALL">All applicants</option><option value="INDIVIDUAL">Individuals</option><option value="COMPANY">Companies</option></select></div>
          </div>
          {technicianApplicationsError&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{technicianApplicationsError}</p>}
          {technicianApplicationsLoading&&<p className="rounded-xl bg-white p-5 text-sm text-[#777]">Loading applications…</p>}
          {!technicianApplicationsLoading&&!technicianApplicationsError&&technicianApplications.length===0&&<p className="rounded-xl border border-dashed bg-white p-6 text-sm text-[#777]">No technician applications have been submitted.</p>}
          {(['PENDING REVIEW','UNDER VERIFICATION','ON HOLD','APPROVED','REJECTED'] as string[]).map(stage=>{const items=technicianApplications.filter(a=>(technicianApplicationType==='ALL'||a.applicantType===technicianApplicationType)&&a.status===stage);return <div key={stage} className="rounded-xl border border-[#E7E1E1] bg-white p-4"><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-extrabold">{stage}</h4><span className="rounded-full bg-[#F7E7E8] px-2.5 py-1 text-xs font-bold">{items.length}</span></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(app=><button key={app.applicationRef} onClick={()=>setSelectedTechnicianApplication(app)} className="rounded-xl border border-[#E7E1E1] p-4 text-left transition hover:border-[#BB0D15] hover:shadow-sm"><div className="flex items-start justify-between gap-2"><div><p className="font-bold">{app.applicantType==='COMPANY'?(app.companyName||'Registered company'):app.applicantName}</p><p className="mt-1 text-xs text-[#BB0D15]">{app.applicantType==='COMPANY'?'Company application':'Individual application'}</p></div><span className="rounded-full bg-[#F5F3F3] px-2 py-1 text-[10px] font-bold">{app.applicationRef}</span></div><p className="mt-3 text-xs text-[#777]">{[app.town,app.county].filter(Boolean).join(', ')||'Location not supplied'}</p><p className="mt-2 line-clamp-2 text-xs text-[#555]">{(app.specialties||[]).join(' · ')||'Specialties not listed'}</p><p className="mt-3 text-[10px] text-[#999]">Submitted {app.createdAt?new Date(app.createdAt).toLocaleDateString():'—'} · View application →</p></button>)}</div></div>})}
        </section>}
        {selectedTechnicianApplication && (activeArea==='Technician applications' || activeArea==='Pipelines') && <div className="fixed inset-0 z-[75] flex justify-end bg-[#1D1D1D]/50" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedTechnicianApplication(null);}}><section className="h-full w-full max-w-2xl overflow-y-auto bg-white p-5 shadow-2xl"><div className="flex items-start justify-between border-b pb-4"><div><p className="text-xs font-bold uppercase tracking-wider text-[#BB0D15]">{selectedTechnicianApplication.applicationRef}</p><h3 className="mt-1 text-xl font-extrabold">{selectedTechnicianApplication.applicantType==='COMPANY'?selectedTechnicianApplication.companyName:selectedTechnicianApplication.applicantName}</h3><p className="text-sm text-[#777]">{selectedTechnicianApplication.applicantType==='COMPANY'?'Registered company':'Individual technician'} · {selectedTechnicianApplication.status}</p></div><button onClick={()=>setSelectedTechnicianApplication(null)} className="rounded-lg border p-2" aria-label="Close application"><X size={18}/></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2">{[['Applicant / representative',selectedTechnicianApplication.applicantName],['Email',selectedTechnicianApplication.email],['Phone',selectedTechnicianApplication.phone],['Location',[selectedTechnicianApplication.town,selectedTechnicianApplication.county].filter(Boolean).join(', ')],['Company registration',selectedTechnicianApplication.companyRegistrationNumber],['Experience (years)',selectedTechnicianApplication.experienceYears]].filter(x=>x[1]!=null&&String(x[1])!=='').map(([label,value])=><div key={String(label)} className="rounded-xl border p-3"><p className="text-xs text-[#888]">{label}</p><p className="mt-1 break-words text-sm font-semibold">{String(value)}</p></div>)}</div><div className="mt-4 rounded-xl border p-4"><h4 className="font-extrabold">Trade specialties</h4><div className="mt-2 flex flex-wrap gap-2">{(selectedTechnicianApplication.specialties||[]).map((s:string)=><span key={s} className="rounded-full bg-[#F9EDEE] px-3 py-1 text-xs font-semibold text-[#A80B12]">{s}</span>)}</div></div><div className="mt-4 rounded-xl border p-4"><h4 className="font-extrabold">Project experience</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#555]">{(selectedTechnicianApplication.projectExperience||[]).map((s:string)=><li key={s}>{s}</li>)}</ul><p className="mt-3 whitespace-pre-wrap text-sm text-[#555]">{selectedTechnicianApplication.experienceSummary||'No additional experience summary provided.'}</p></div><p className="mt-4 text-xs text-[#888]">This view is read-only in this release. Review decisions and vetting status changes will be added with the onboarding workflow, with an auditable approval trail.</p></section></div>}
        {selectedPipelineRecord && activeArea==='Pipelines' && <div className="fixed inset-0 z-[76] flex justify-end bg-[#101014]/70 backdrop-blur-sm" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedPipelineRecord(null);}}><section className="h-full w-full max-w-2xl overflow-y-auto border-l border-white/10 bg-[#202024] p-5 text-white shadow-2xl"><div className="flex items-start justify-between border-b border-white/10 pb-4"><div><p className="text-xs font-bold uppercase tracking-wider text-[#E6A4A7]">HYNOVA · Project delivery record</p><h3 className="mt-1 text-xl font-extrabold">{selectedPipelineRecord.title||selectedPipelineRecord.id}</h3><p className="mt-1 text-sm text-white/60">{selectedPipelineRecord.stage||'Unstaged'} · {selectedPipelineRecord.id}</p></div><button onClick={()=>setSelectedPipelineRecord(null)} className="rounded-lg border border-white/15 p-2 text-white/80" aria-label="Close project details"><X size={18}/></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2">{[['Site / location',selectedPipelineRecord.title],['Current stage',selectedPipelineRecord.stage],['Technician',selectedPipelineRecord.technician_id],['Created',selectedPipelineRecord.created_at?new Date(selectedPipelineRecord.created_at).toLocaleString():''],['Linked contact',selectedPipelineRecord.contactId],['Record type','Job / project']].filter(x=>x[1]!=null&&String(x[1])!=='').map(([label,value])=><div key={String(label)} className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-xs text-white/45">{label}</p><p className="mt-1 break-words text-sm font-semibold">{String(value)}</p></div>)}</div><p className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-sm leading-6 text-white/70">This delivery record is linked to the live jobs register. Use the stage selector on the board to move it; each authorised move is written to the source record and stage history.</p>{selectedPipelineRecord.contactId&&<button onClick={()=>{const record=selectedPipelineRecord;setSelectedPipelineRecord(null);openCrmContact({contactId:record.contactId,firstName:record.title||'Customer',lastName:'',source:'Project delivery'});}} className="mt-4 rounded-lg bg-[#BB0D15] px-4 py-2 text-sm font-bold text-white">Open linked contact profile</button>}</section></div>}
        {activeArea==='Quotations' && permissions.includes('quotes.view') && <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E1E1] bg-white p-5"><div><h3 className="font-extrabold">Quotations</h3><p className="text-sm text-[#777]">Track each quotation through its current sales and delivery stage.</p></div><div className="flex rounded-xl border border-[#E7E1E1] p-1"><button onClick={()=>setQuoteView('board')} className={`rounded-lg px-3 py-2 text-xs font-bold ${quoteView==='board'?'bg-[#BB0D15] text-white':'text-[#625B5B]'}`}>Board</button><button onClick={()=>setQuoteView('list')} className={`rounded-lg px-3 py-2 text-xs font-bold ${quoteView==='list'?'bg-[#BB0D15] text-white':'text-[#625B5B]'}`}>List</button></div></div>
          {workspaceDataLoading && <p className="text-sm text-[#777]">Loading quotations…</p>}
          {(workspaceData?.quotes || []).length===0 && !workspaceDataLoading && <p className="rounded-xl border border-dashed bg-white p-6 text-sm text-[#777]">No quotations have been created yet.</p>}
          {quoteView==='board' && <div className="overflow-x-auto pb-3"><div className="flex min-w-max items-start gap-3">{['Active Quote','Expired','Converted to Order','In Progress','Completed'].map(stage=>{const quotes=(workspaceData?.quotes || []).filter((item:any)=>(item.status || 'Active Quote')===stage);return <div key={stage} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const ref=e.dataTransfer.getData('text/plain');if(ref)moveQuote(ref,stage)}} className="w-[280px] rounded-2xl border border-[#E7E1E1] bg-[#F3F1F1] p-3"><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-extrabold">{stage}</h4><span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#777]">{quotes.length}</span></div><div className="space-y-2">{quotes.map((item:any)=><article key={item.quoteRef || item.quote_ref || item.id} draggable={permissions.includes('quotes.prepare')} onDragStart={e=>e.dataTransfer.setData('text/plain',String(item.quoteRef || item.quote_ref || item.id))} className={`rounded-xl border border-[#E5DEDE] bg-white p-3 shadow-sm ${permissions.includes('quotes.prepare')?'cursor-grab active:cursor-grabbing':''}`}><p className="font-bold">{item.quoteRef || item.quote_ref || 'Quotation'}</p><p className="mt-1 text-sm">{item.purchaserName || item.customerName || ''}</p><p className="mt-1 text-xs text-[#666]">{item.projectScope || item.project_scope || ''}</p>{Number.isFinite(Number(item.grandTotalKES)) && <p className="mt-2 font-bold text-[#BB0D15]">KES {Number(item.grandTotalKES).toLocaleString('en-KE')}</p>}</article>)}{quotes.length===0&&<p className="rounded-xl border border-dashed border-[#D5D5D5] px-3 py-6 text-center text-xs text-[#999]">Drop quotations here</p>}</div></div>})}</div></div>}
          {quoteView==='list' && <div className="overflow-x-auto rounded-2xl border border-[#E7E1E1] bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#F8F5F5] text-xs uppercase text-[#777]"><tr><th className="p-3">Reference</th><th className="p-3">Customer</th><th className="p-3">Scope</th><th className="p-3">Status</th><th className="p-3">Amount</th></tr></thead><tbody>{(workspaceData?.quotes || []).map((item:any)=><tr key={item.quoteRef || item.quote_ref || item.id} className="border-t"><td className="p-3 font-bold">{item.quoteRef || item.quote_ref}</td><td className="p-3">{item.purchaserName || item.customerName}</td><td className="p-3">{item.projectScope || item.project_scope}</td><td className="p-3">{item.status || 'Active Quote'}</td><td className="p-3">{Number.isFinite(Number(item.grandTotalKES))? 'KES '+Number(item.grandTotalKES).toLocaleString('en-KE'):'—'}</td></tr>)}</tbody></table></div>}
        </section>}
        {activeArea==='Project delivery' && permissions.includes('projects.view') && <section className="mb-4 rounded-2xl border border-[#E7E1E1] bg-white p-4 sm:p-5">
           <div className="flex flex-wrap items-start justify-between gap-3">
             <div><p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Integration health</p><h3 className="mt-1 text-lg font-extrabold text-[#2D2D2D]">Notion task synchronisation</h3><p className="mt-1 text-sm text-[#777]">Portal D1 remains authoritative. Notion receives task updates and returns edits only for linked tasks.</p></div>
             <button type="button" onClick={()=>void refreshNotionSyncHealth()} disabled={notionSyncLoading} className="rounded-lg border border-[#D5D5D5] px-3 py-2 text-xs font-bold disabled:opacity-50">{notionSyncLoading?'Refreshing…':'Refresh health'}</button>
           </div>
           {notionSyncError&&<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{notionSyncError}</p>}
           <div className="mt-4 grid gap-3 sm:grid-cols-3">
             <div className="rounded-xl bg-[#F7F5F5] p-3"><p className="text-xs text-[#777]">Notion credential</p><p className="mt-1 font-extrabold">{notionSyncHealth?.configured?'Configured':'Not configured'}</p></div>
             <div className="rounded-xl bg-[#F7F5F5] p-3"><p className="text-xs text-[#777]">Queued / processing</p><p className="mt-1 text-xl font-extrabold tabular-nums">{notionSyncHealth?.pending??'—'}</p></div>
             <div className="rounded-xl bg-[#F7F5F5] p-3"><p className="text-xs text-[#777]">Failed deliveries</p><p className="mt-1 text-xl font-extrabold tabular-nums">{(notionSyncHealth?.queue||[]).filter((x:any)=>x.status==='failed').reduce((n:number,x:any)=>n+Number(x.count||0),0)}</p></div>
           </div>
           <div className="mt-3 flex flex-wrap gap-2">
             <button type="button" onClick={()=>void runNotionSyncAction('process')} disabled={!notionSyncHealth?.configured||Boolean(notionSyncAction)} className="rounded-lg bg-[#BB0D15] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{notionSyncAction==='process'?'Processing…':'Process queued tasks'}</button>
             <button type="button" onClick={()=>void runNotionSyncAction('import')} disabled={!notionSyncHealth?.configured||Boolean(notionSyncAction)} className="rounded-lg border border-[#D5D5D5] px-4 py-2 text-xs font-bold text-[#2D2D2D] disabled:opacity-40">{notionSyncAction==='import'?'Importing…':'Import Notion updates'}</button>
           </div>
           {['OWNER','ADMIN'].includes(String(identity?.role||'').toUpperCase())&&<div className="mt-5 border-t border-[#E7E1E1] pt-4">
             <div><h4 className="text-sm font-extrabold text-[#2D2D2D]">Staff identity mapping</h4><p className="mt-1 text-xs text-[#777]">Connect each HYNOVA staff account to its exact Notion user ID. Unmapped staff are never assigned by name or guesswork.</p></div>
             <form onSubmit={saveNotionStaffMapping} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
               <select value={notionMappingUserId} onChange={e=>setNotionMappingUserId(e.target.value)} required className="min-w-0 rounded-lg border border-[#D5D5D5] bg-white px-3 py-2 text-sm text-[#2D2D2D]"><option value="">Select HYNOVA staff member</option>{notionStaffMappings.map(member=><option key={member.user_id} value={member.user_id}>{member.display_name||member.email||member.user_id} · {member.role}</option>)}</select>
               <input value={notionMappingId} onChange={e=>setNotionMappingId(e.target.value)} placeholder="Notion user UUID" required className="min-w-0 rounded-lg border border-[#D5D5D5] px-3 py-2 text-sm"/>
               <button type="submit" disabled={notionMappingBusy||!notionSyncHealth?.configured} className="rounded-lg bg-[#2D2D2D] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{notionMappingBusy?'Saving…':'Save mapping'}</button>
             </form>
             <div className="mt-3 space-y-2">{notionStaffMappings.filter(member=>member.notion_user_id).map(member=><div key={member.user_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E1E1] px-3 py-2"><div><p className="text-sm font-semibold text-[#2D2D2D]">{member.display_name||member.email||member.user_id}</p><p className="text-xs text-[#777]">{member.role} · {member.notion_user_id}</p></div><button type="button" disabled={notionMappingBusy} onClick={()=>void removeNotionStaffMapping(String(member.user_id))} className="rounded-md border border-[#D5D5D5] px-3 py-1.5 text-xs font-semibold text-[#7B151A] disabled:opacity-40">Remove</button></div>)}</div>
           </div>}
           {(notionSyncHealth?.failed||[]).length>0&&<div className="mt-4"><h4 className="text-sm font-extrabold">Recent failed synchronisations</h4><div className="mt-2 space-y-2">{(notionSyncHealth?.failed||[]).slice(0,8).map((item:any)=><div key={item.sync_event_id} className="rounded-lg border border-red-100 bg-red-50/60 p-3"><p className="text-xs font-bold">{item.operation} · {item.portal_task_id}</p><p className="mt-1 break-words text-xs text-red-800">{item.last_error||'No error details recorded'}</p><p className="mt-1 text-[10px] text-[#777]">Attempts: {item.attempts} · Retry: {item.next_attempt_at?new Date(item.next_attempt_at).toLocaleString():'Pending'}</p></div>)}</div></div>}
         </section>}
         {activeArea==='Project delivery' && permissions.includes('projects.view') && <section className="min-w-0 space-y-4 rounded-2xl border border-[#E7E1E1] bg-white p-3 sm:p-5">
          <div className="mb-5 rounded-xl border border-[#E7E1E1] bg-[#FCFBFB] p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-extrabold uppercase tracking-wider text-[#BB0D15]">Commercial to delivery</p><h3 className="mt-1 font-extrabold">Project lifecycle controls</h3><p className="text-xs text-[#777]">Verified deposit → procurement → signed handover → completion.</p></div><button type="button" onClick={()=>void refreshProjectLifecycleJobs()} className="rounded-lg border px-3 py-2 text-xs font-bold">Refresh projects</button></div>
  {lifecycleError&&<p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{lifecycleError}</p>}
  <div className="mt-3 grid gap-2 md:grid-cols-[1fr_auto]"><select value={lifecycleJobId} onChange={e=>setLifecycleJobId(e.target.value)} className="min-w-0 rounded-lg border bg-white px-3 py-2 text-sm"><option value="">Select a project</option>{lifecycleJobs.map(job=><option key={job.job_id} value={job.job_id}>{job.site_location||job.purchaser_name||job.job_id} · {job.job_id} · {job.status}</option>)}</select><button type="button" onClick={()=>void refreshProjectLifecycle(lifecycleJobId)} disabled={!lifecycleJobId||lifecycleLoading} className="rounded-lg bg-[#2D2D2D] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{lifecycleLoading?'Loading…':'Load lifecycle'}</button></div>
  {lifecycleData&&<div className="mt-3 space-y-3">
    <div className="grid gap-2 sm:grid-cols-4"><div className="rounded-lg bg-white p-3"><p className="text-[10px] text-[#777]">Stage</p><p className="text-sm font-bold">{lifecycleData.job?.status}</p></div><div className="rounded-lg bg-white p-3"><p className="text-[10px] text-[#777]">Verified paid</p><p className="text-sm font-bold">{permissions.includes('payments.view')?'KES '+Number(lifecycleData.job?.paid_kes||0).toLocaleString('en-KE'):(lifecycleData.job?.deposit_verified?'Verified':'Pending')}</p></div><div className="rounded-lg bg-white p-3"><p className="text-[10px] text-[#777]">Deposit required</p><p className="text-sm font-bold">{permissions.includes('payments.view')?'KES '+Number(lifecycleData.job?.deposit_amount_kes||lifecycleData.job?.deposit_required_kes||0).toLocaleString('en-KE'):(lifecycleData.job?.deposit_verified?'Verified':'Pending')}</p></div><div className="rounded-lg bg-white p-3"><p className="text-[10px] text-[#777]">Sign-off</p><p className="text-sm font-bold">{lifecycleData.signoff?.status||'Not started'}</p></div></div>
    <div className="rounded-lg border bg-white p-3"><p className="text-sm font-bold">Handover evidence and sign-off</p><div className="mt-2 grid gap-2 md:grid-cols-2"><input value={handoverEvidence} onChange={e=>setHandoverEvidence(e.target.value)} placeholder="Evidence URL (optional)" className="min-w-0 rounded-lg border px-3 py-2 text-xs"/><input value={handoverNotes} onChange={e=>setHandoverNotes(e.target.value)} placeholder="Handover notes" className="min-w-0 rounded-lg border px-3 py-2 text-xs"/></div><div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={lifecycleBusy||!permissions.includes('projects.manage')||lifecycleData.job?.status!=='Handover'||lifecycleData.signoff?.status==='Signed'} onClick={()=>void runProjectLifecycleAction('ready')} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-40">Mark ready</button><button type="button" disabled={lifecycleBusy||!permissions.includes('projects.manage')||lifecycleData.signoff?.status!=='Ready'} <label className="flex items-center gap-2 text-xs text-[#555]"><input type="checkbox" checked={handoverCustomerAcknowledged} onChange={e=>setHandoverCustomerAcknowledged(e.target.checked)}/> Customer has acknowledged the handover</label><button type="button" disabled={lifecycleBusy||!permissions.includes('projects.manage')||lifecycleData.signoff?.status!=='Ready'||!handoverCustomerAcknowledged} onClick={()=>void runProjectLifecycleAction('sign')} className="rounded-lg bg-[#2D2D2D] px-3 py-2 text-xs font-bold text-white disabled:opacity-40">Record signed handover</button></div></div>
    <div className="rounded-lg border bg-white p-3"><p className="text-sm font-bold">Complete project and record third-party warranty</p><p className="mt-1 text-[11px] text-[#777]">Warranty details are recorded only when a contractor or supplier has actually provided them.</p><div className="mt-2 grid gap-2 md:grid-cols-2"><input value={warrantyProvider} onChange={e=>setWarrantyProvider(e.target.value)} placeholder="Warranty provider" className="rounded-lg border px-3 py-2 text-xs"/><input value={warrantyReference} onChange={e=>setWarrantyReference(e.target.value)} placeholder="Warranty reference" className="rounded-lg border px-3 py-2 text-xs"/><input value={warrantyCoverage} onChange={e=>setWarrantyCoverage(e.target.value)} placeholder="Coverage summary (required with provider)" className="rounded-lg border px-3 py-2 text-xs"/><input type="number" min="1" max="60" value={warrantyMonths} onChange={e=>setWarrantyMonths(e.target.value)} className="rounded-lg border px-3 py-2 text-xs"/></div><button type="button" disabled={lifecycleBusy||!permissions.includes('projects.manage')||lifecycleData.signoff?.status!=='Signed'||lifecycleData.job?.status==='Completed'} onClick={()=>void runProjectLifecycleAction('complete')} className="mt-2 rounded-lg bg-[#BB0D15] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Complete signed-off project</button>{lifecycleData.warranty&&<p className="mt-2 text-xs text-[#47734B]">Warranty provider: {lifecycleData.warranty.warranty_provider} · expires {new Date(lifecycleData.warranty.ends_at).toLocaleDateString()}</p>}</div>
    <div className="rounded-lg border bg-white p-3"><p className="text-sm font-bold">Maintenance schedule</p><div className="mt-2 grid gap-2 md:grid-cols-[1fr_1fr_auto]"><input type="date" value={nextMaintenanceDate} onChange={e=>setNextMaintenanceDate(e.target.value)} className="rounded-lg border px-3 py-2 text-xs"/><input value={maintenanceServiceType} onChange={e=>setMaintenanceServiceType(e.target.value)} className="rounded-lg border px-3 py-2 text-xs"/><button type="button" disabled={lifecycleBusy||!permissions.includes('projects.manage')||!nextMaintenanceDate||!['Handover','Completed'].includes(String(lifecycleData.job?.status))} onClick={()=>void runProjectLifecycleAction('maintenance')} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-40">Schedule visit</button></div><div className="mt-2 space-y-2">{(lifecycleData.maintenance||[]).map((item:any)=><div key={item.maintenance_id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F5F5] p-2"><div><p className="text-xs font-bold">{item.service_type}</p><p className="text-[10px] text-[#777]">{new Date(item.scheduled_for).toLocaleDateString()} · {item.status}</p></div>{item.status==='Scheduled'&&<button type="button" disabled={lifecycleBusy||!permissions.includes('projects.manage')} onClick={()=>void updateProjectMaintenance(item.maintenance_id)} className="rounded-md border px-2 py-1 text-[10px] font-bold">Mark complete</button>}</div>)}</div></div>
  </div>}
</div>
<div><h3 className="font-extrabold">Project delivery</h3><p className="text-sm text-[#777]">Jobs, surveys, maintenance, warranties and sign-offs linked to live delivery records.</p></div>

          {workspaceDataLoading&&<p className="text-sm text-[#777]">Loading project records…</p>}
          <nav className="flex gap-2 overflow-x-auto border-b pb-3">{['Jobs','Site Surveys','Maintenance','Warranties','Sign-offs'].map(tab=><button key={tab} type="button" onClick={()=>setActiveDeliveryTab(tab)} className={activeDeliveryTab===tab?'shrink-0 rounded-lg bg-[#BB0D15] px-4 py-2 text-xs font-bold text-white':'shrink-0 rounded-lg border px-4 py-2 text-xs font-bold text-[#5D5555]'}>{tab}</button>)}</nav>{(()=>{const key=({'Jobs':'jobs','Site Surveys':'siteSurveys','Maintenance':'maintenance','Warranties':'warranties','Sign-offs':'signoffs'} as Record<string,string>)[activeDeliveryTab];return <div className="pt-2">{renderStatusBoard('delivery-'+key,activeDeliveryTab,workspaceData?.[key]||[],['status','surveyStatus','lifecycleStatus','stage'],['title','projectName','customerName','jobTitle','jobId','surveyId','id'],['siteLocation','address','county','assignedTo'])}</div>})()}
        </section>}
        {activeArea==='Assigned jobs' && permissions.includes('jobs.view_assigned') && <section className="space-y-4 rounded-2xl border border-[#E7E1E1] bg-white p-5">
          <div><h3 className="font-extrabold">Assigned jobs</h3><p className="text-sm text-[#777]">Only jobs assigned to your verified staff identity are returned. Use the status columns to review your workload.</p></div>
          {workspaceDataLoading&&<p className="text-sm text-[#777]">Loading assigned jobs…</p>}
          {(workspaceData?.jobs||[]).length===0&&!workspaceDataLoading&&<p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No jobs are currently assigned to you.</p>}
          {renderStatusBoard('assigned','My assigned jobs',workspaceData?.jobs||[],['status','jobStatus','lifecycleStatus'],['title','jobTitle','jobId','id'],['siteLocation','location','customerName'])}
        </section>}
        {activeArea==='Finance and payments' && permissions.includes('payments.view') && <section className="space-y-5 rounded-2xl border border-[#E7E1E1] bg-white p-5">
          <div><h3 className="font-extrabold">Finance and payments</h3><p className="text-sm text-[#777]">Invoices and payment records are grouped separately by their actual financial status. Sensitive costs remain restricted by role.</p></div>
          {workspaceDataLoading&&<p className="text-sm text-[#777]">Loading finance records…</p>}
          {renderStatusBoard('finance-invoices','Invoices',financeRecords.invoices||[],['status','payment_status'],['invoice_number','reference','invoice_id'],['customer_name','quote_ref','created_at'],{moneyKey:'amount_kes',defaultStages:['Draft','Issued','Partially paid','Paid','Overdue','Cancelled']})}
          {renderStatusBoard('finance-payments','Payments',financeRecords.payments||[],['status','payment_status'],['reference','payment_id','invoice_number'],['payment_type','quote_ref','created_at'],{moneyKey:'amount_kes',defaultStages:['Pending','Successful','Failed','Refunded']})}
        </section>}
        {activeArea==='Technician network' && permissions.includes('technicians.view') && <section className="space-y-4 rounded-2xl border border-[#E7E1E1] bg-white p-5">
          <div><h3 className="font-extrabold">Vetted technician network</h3><p className="text-sm text-[#777]">Contractor profiles grouped by their recorded vetting or availability status.</p></div>
          {workspaceDataLoading&&<p className="text-sm text-[#777]">Loading technician records…</p>}
          {(workspaceData?.technicians||[]).length===0&&!workspaceDataLoading&&<p className="rounded-xl bg-[#F7F7F7] p-4 text-sm text-[#777]">No vetted contractor profiles are currently recorded in this workspace.</p>}
          {renderStatusBoard('technicians','Contractor status',workspaceData?.technicians||[],['status','vettingStatus','availabilityStatus'],['name','fullName','companyName','technicianId','id'],['specialty','county','location'])}
        </section>}
        {activeArea==='Website enquiries' && <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E1E1] bg-white p-5">
            <div><h3 className="font-extrabold text-[#2D2D2D]">Website enquiries</h3><p className="text-sm text-[#777]">Move real customer requests through the HYNOVA follow-up pipeline.</p></div>
            <div className="flex items-center gap-2"><span className="rounded-full bg-[#F7E7E8] px-3 py-1.5 text-sm font-bold">{liveEnquiries.length} records</span><div className="flex rounded-xl border border-[#E7E1E1] p-1"><button onClick={()=>setEnquiryView('board')} className={`rounded-lg px-3 py-2 text-xs font-bold ${enquiryView==='board'?'bg-[#BB0D15] text-white':'text-[#625B5B]'}`}>Board</button><button onClick={()=>setEnquiryView('list')} className={`rounded-lg px-3 py-2 text-xs font-bold ${enquiryView==='list'?'bg-[#BB0D15] text-white':'text-[#625B5B]'}`}>List</button></div></div>
          </div>
          {enquiryError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{enquiryError}</p>}
          {liveEnquiries.length===0 && <p className="rounded-xl bg-white p-5 text-sm text-[#777]">No enquiries are currently available.</p>}
          {enquiryView==='board' && <div className="overflow-x-auto pb-3"><div className="flex min-w-max items-start gap-3">
            {enquiryStatuses.map(status=>{
              const cards=liveEnquiries.filter(item=>item.follow_up_status===status);
              return <div key={status} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const ref=e.dataTransfer.getData('text/plain');setDraggingLead('');if(ref)moveEnquiry(ref,status);}} className="w-[280px] rounded-2xl border border-[#E7E1E1] bg-[#F3F1F1] p-3">
                <div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-extrabold text-[#2D2D2D]">{status}</h4><span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#777]">{cards.length}</span></div>
                <div className="space-y-2">
                  {cards.map(item=><article key={item.lead_ref} draggable={item.follow_up_status!=='Converted' && permissions.includes('enquiries.manage')} onDragStart={e=>{e.dataTransfer.setData('text/plain',String(item.lead_ref));setDraggingLead(String(item.lead_ref));}} onDragEnd={()=>setDraggingLead('')} className={`rounded-xl border border-[#E5DEDE] bg-white p-3 shadow-sm ${draggingLead===item.lead_ref?'opacity-40':''} ${permissions.includes('enquiries.manage') && item.follow_up_status!=='Converted'?'cursor-grab active:cursor-grabbing':''}`}>
                    <button onClick={()=>openEnquiryProfile(item)} className="w-full text-left"><p className="font-bold text-[#2D2D2D]">{item.customer_name || 'Website customer'}</p><p className="mt-1 text-xs text-[#BB0D15]">{item.requested_service || 'Service enquiry'}</p><p className="mt-2 line-clamp-2 text-xs text-[#666]">{item.customer_request || 'No request description'}</p><p className="mt-2 text-[11px] text-[#8C8C8C]">{[item.town,item.county].filter(Boolean).join(', ')}</p><span className="mt-3 inline-flex text-xs font-bold text-[#BB0D15]">Open customer profile →</span></button>
                    {permissions.includes('customers.manage') && item.follow_up_status!=='Converted' && <button onClick={()=>convertEnquiry(item.lead_ref)} disabled={enquiryBusy} className="mt-2 w-full rounded-lg bg-[#BB0D15] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Convert to customer</button>}
                  </article>)}
                  {cards.length===0 && <div className="rounded-xl border border-dashed border-[#D5D5D5] px-3 py-6 text-center text-xs text-[#9A9292]">Drop enquiries here</div>}
                </div>
              </div>;
            })}
          </div></div>}
          {enquiryView==='list' && <div className="overflow-x-auto rounded-2xl border border-[#E7E1E1] bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#F8F5F5] text-xs uppercase text-[#777]"><tr><th className="p-3">Customer</th><th className="p-3">Service</th><th className="p-3">Location</th><th className="p-3">Status</th><th className="p-3">Profile</th></tr></thead><tbody>{liveEnquiries.map(item=><tr key={item.lead_ref} className="border-t border-[#EEE]"><td className="p-3 font-bold">{item.customer_name}</td><td className="p-3">{item.requested_service}</td><td className="p-3">{[item.town,item.county].filter(Boolean).join(', ')}</td><td className="p-3">{permissions.includes('enquiries.manage')?<select disabled={enquiryBusy || item.follow_up_status==='Converted'} value={item.follow_up_status} onChange={e=>updateEnquiry(item.lead_ref,e.target.value)} className="rounded-lg border bg-white p-2">{enquiryStatuses.filter(x=>x!=='Converted').map(x=><option key={x}>{x}</option>)}</select>:item.follow_up_status}</td><td className="p-3"><button onClick={()=>openEnquiryProfile(item)} className="font-bold text-[#BB0D15]">Open profile →</button></td></tr>)}</tbody></table></div>}
        </section>}
        {selectedEnquiry && (activeArea==='Website enquiries' || activeArea==='Pipelines') && <div className="fixed inset-0 z-[70] flex justify-end bg-[#1D1D1D]/50" onMouseDown={e=>{if(e.target===e.currentTarget){setSelectedEnquiry(null);setEnquiryProfile(null);}}}>
          <section className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E9E5E5] bg-white px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#BB0D15]">HYNOVA customer workspace</p><h3 className="text-lg font-extrabold">{enquiryProfile?.enquiry?.customer_name || selectedEnquiry.customer_name || 'Customer profile'}</h3></div><button onClick={()=>{setSelectedEnquiry(null);setEnquiryProfile(null);}} className="rounded-lg border p-2 text-[#555]" aria-label="Close customer profile"><X size={18}/></button></div>
            <div className="space-y-5 p-5">
              {profileLoading && <p className="text-sm text-[#777]">Loading customer profile…</p>}
              {profileError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{profileError}</p>}
              {enquiryProfile && <>
                <div className="rounded-2xl bg-[#2D2D2D] p-5 text-white"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-white/60">Customer / enquiry reference</p><p className="mt-1 font-bold">{enquiryProfile.enquiry.lead_ref}</p></div><span className="rounded-full bg-[#BB0D15] px-3 py-1 text-xs font-bold">{enquiryProfile.enquiry.follow_up_status}</span></div><p className="mt-3 text-sm text-white/75">{enquiryProfile.enquiry.requested_service || 'Service enquiry'}</p></div>
                <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border p-3"><p className="text-xs text-[#888]">Phone</p><p className="mt-1 font-semibold">{enquiryProfile.enquiry.customer_phone || 'Restricted / not supplied'}</p></div><div className="rounded-xl border p-3"><p className="text-xs text-[#888]">Email</p><p className="mt-1 break-all font-semibold">{enquiryProfile.enquiry.customer_email || 'Restricted / not supplied'}</p></div><div className="rounded-xl border p-3"><p className="text-xs text-[#888]">Location</p><p className="mt-1 font-semibold">{[enquiryProfile.enquiry.town,enquiryProfile.enquiry.county].filter(Boolean).join(', ') || 'Not supplied'}</p></div><div className="rounded-xl border p-3"><p className="text-xs text-[#888]">Source / created</p><p className="mt-1 font-semibold">{enquiryProfile.enquiry.source || 'Website'} · {enquiryProfile.enquiry.created_at ? new Date(enquiryProfile.enquiry.created_at).toLocaleDateString() : '—'}</p></div></div>
                <div className="rounded-xl border border-[#E7E1E1] p-4"><h4 className="font-extrabold">Customer request</h4><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#555]">{enquiryProfile.enquiry.customer_request || 'No additional request details.'}</p></div>
                {enquiryProfile.customer && <div className="rounded-xl border border-[#E7E1E1] p-4"><h4 className="font-extrabold">Linked customer record</h4><p className="mt-1 text-sm text-[#555]">{enquiryProfile.customer.customerId || enquiryProfile.customerId} · {enquiryProfile.customer.lifecycleStatus || 'Customer'}</p><p className="text-sm text-[#555]">{enquiryProfile.customer.installationLocation || ''}</p></div>}
                <div className="rounded-xl border border-[#E7E1E1] p-4"><div className="flex items-center justify-between"><h4 className="font-extrabold">Internal notes</h4><span className="rounded-full bg-[#F9EDEE] px-2 py-1 text-[10px] font-bold text-[#A80B12]">Staff only</span></div>
                  {permissions.includes('enquiries.manage') ? <form onSubmit={saveEnquiryNote} className="mt-3 space-y-2"><textarea value={profileNote} onChange={e=>setProfileNote(e.target.value)} maxLength={3000} rows={3} placeholder="Add a follow-up note or customer context…" className="w-full rounded-xl border border-[#D5D5D5] p-3 text-sm outline-none focus:border-[#BB0D15]"/><div className="flex justify-end"><button disabled={noteSaving || !profileNote.trim()} className="rounded-lg bg-[#BB0D15] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{noteSaving?'Saving…':'Add internal note'}</button></div></form> : <p className="mt-2 text-xs text-[#777]">Your role has view-only access to internal notes.</p>}
                  <div className="mt-4 space-y-3">{(enquiryProfile.activity || []).filter((a:any)=>a.action==='NOTE_ADDED').map((a:any)=><article key={a.activity_id} className="rounded-lg bg-[#F8F6F6] p-3"><p className="whitespace-pre-wrap text-sm text-[#444]">{a.note}</p><p className="mt-2 text-[10px] text-[#888]">{a.actor_user_id} · {new Date(a.created_at).toLocaleString()}</p></article>)}{!(enquiryProfile.activity || []).some((a:any)=>a.action==='NOTE_ADDED') && <p className="mt-3 text-xs text-[#888]">No internal notes yet.</p>}</div>
                </div>
                <div className="rounded-xl border border-[#E7E1E1] p-4"><h4 className="font-extrabold">Activity history</h4><div className="mt-3 space-y-3">{(enquiryProfile.activity || []).map((a:any)=><div key={a.activity_id} className="border-l-2 border-[#BB0D15] pl-3"><p className="text-sm font-semibold">{a.action==='STATUS_CHANGED'?'Status changed':a.action==='CUSTOMER_CREATED'?'Customer created':'Internal note added'}{a.new_status?' · '+a.new_status:''}</p><p className="text-xs text-[#777]">{a.actor_user_id} · {new Date(a.created_at).toLocaleString()}</p>{a.action==='STATUS_CHANGED' && <p className="text-xs text-[#555]">{a.previous_status} → {a.new_status}</p>}</div>)}</div></div>
              </>}
            </div>
          </section>
        </div>}
        {!activeArea && <div className="grid gap-3 sm:grid-cols-3">{['enquiries','customers','quotes'].map(key=><div key={key} className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-[#777]">{key}</p><p className="mt-1 text-2xl font-black">{liveSummary?.[key]?.total ?? '—'}</p><p className="text-xs text-[#777]">Live database records</p></div>)}</div>}
      </> : null}
    </div>
  </div>
  </div>
  </main>
  );
};
