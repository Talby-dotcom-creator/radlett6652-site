import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types/supabase";
import { checkConnect } from "../lib/checkConnect";

const api = {
  async identity() {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data.user?.id;
  },
  async assignment(id: string) {
    const { data, error } = await supabase.from("rc_pilot_access")
      .select("user_id, access_role, enabled").eq("user_id", id)
      .eq("enabled", true).maybeSingle();
    if (error) throw error;
    return data;
  },
};

function usePilot() {
  const { user, profile, loading, needsPasswordReset } = useAuth();
  const id = !loading && !needsPasswordReset && profile?.status === "active" &&
    profile.role === "admin" ? user?.id : undefined;
  const [answer, setAnswer] = useState({ id: "", result: "checking" });
  useEffect(() => {
    let current = 0;
    const refresh = async () => {
      const ticket = ++current;
      if (!id || document.hidden) {
        setAnswer({id: "", result: "checking"});
        return;
      }
      const result = await checkConnect(id, api);
      if (ticket === current) setAnswer({id,result});
    };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current++;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [id]);
  return loading ? "checking" : !id ? "denied" : answer.id === id ? answer.result : "checking";
}

export function PilotLink() {
  const state = usePilot();
  return state === "allowed" ? (
    <Link className="inline-block mb-6 bg-primary-700 text-white rounded-lg px-5 py-3" to="/members/connect">
      Open Radlett Connect
    </Link>
  ) : null;
}


type View = "Dashboard" | "Membership" | "Dining" | "Lodge of Instruction" | "Calendar & reminders" | "Reports" | "Correspondence" | "Candidate tracker" | "Officer succession" | "Member Forms" | "Tools";
type RegisterMember = { id: string; full_name: string; masonic_rank: string | null; lodge_office: string | null; membership_status: string };
type Counts = { total: number; groups: Record<string, number>; complete: boolean };
type EventRow = { id: string; title: string; event_date: string; location: string | null };
type Events = { total: number; rows: EventRow[] };
type Result<T> = { value?: T; error?: boolean };
const panel = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";
const ink = "#14213d";
const headings = ["Dashboard", "Membership", "Dining", "Lodge of Instruction", "Calendar & reminders", "Reports", "Correspondence", "Candidate tracker", "Officer succession", "Member Forms", "Tools"] as const;

function groupRows(values: (string | null)[], total: number): Counts {
  const groups: Record<string, number> = Object.create(null);
  for (const raw of values) {
    const label = (raw || "Other").trim().toLowerCase().replace(/_/g, " ") || "other";
    groups[label] = (groups[label] || 0) + 1;
  }
  return { total, groups, complete: values.length === total };
}

// Pilot-only table: keep the generated website types untouched.
type RegisterDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"],"Tables"> & {
    Tables: Database["public"]["Tables"] & {
      rc_membership_register: { Row: RegisterMember & { source_index: number; source_date: string; imported_at: string }; Insert: never; Update: never; Relationships: [] };
    };
  };
};
const registerClient = supabase as unknown as SupabaseClient<RegisterDatabase>;
async function membershipRegister(): Promise<RegisterMember[]> {
  const { data, count, error } = await registerClient.from("rc_membership_register")
    .select("id,full_name,masonic_rank,lodge_office,membership_status", {count:"exact"})
    .order("source_index").limit(1000);
  if (error || count == null || count !== (data || []).length) throw Error("Register unavailable");
  return data || [];
}
async function accountStats(): Promise<Counts> {
  const { data, count, error } = await supabase.from("member_profiles").select("status", { count: "exact" }).limit(1000);
  if (error || count == null) throw Error("Accounts unavailable");
  return groupRows((data || []).map(row => row.status), count);
}
async function documentStats(): Promise<Counts> {
  const { data, count, error } = await supabase.from("lodge_documents").select("category", { count: "exact" }).limit(1000);
  if (error || count == null) throw Error("Documents unavailable");
  return groupRows((data || []).map(row => row.category), count);
}
async function upcomingEvents(): Promise<Events> {
  const start = new Date();
  const end = new Date(start.getTime() + 90 * 86400000);
  const { data, count, error } = await supabase.from("events")
    .select("id,title,event_date,location", { count: "exact" })
    .gte("event_date", start.toISOString()).lte("event_date", end.toISOString())
    .order("event_date", { ascending: true }).limit(50);
  if (error || count == null) throw Error("Events unavailable");
  return { total: count, rows: data || [] };
}

const dateLabel = (date: string) => new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", year: "numeric",
  timeZone: "Europe/London"
}).format(new Date(date));

type Tool = { label: string; description: string; route?: string; url?: string; note?: string };
const tools: Tool[] = [
  { label: "Table plan & dining", description: "Seating plans, guest replies and catering lists.", url: "https://radlett-table-plan.netlify.app/", note: "Separate sign-in" },
  { label: "Website administration", description: "News, events, content and website settings.", route: "/admin" },
  { label: "Member directory", description: "Website directory and published member details.", route: "/members/directory" },
  { label: "Account approvals", description: "Review and manage website access requests.", route: "/admin/approvals" },
  { label: "Documents & summonses", description: "Upload and manage Lodge documents.", route: "/admin/documents" },
  { label: "Meeting minutes", description: "Manage archived meeting minutes.", route: "/admin/minutes" },
  { label: "Lodge calendar", description: "Open the website events calendar.", route: "/events" },
  { label: "My profile", description: "Review your website account details.", route: "/members/profile" },
  { label: "Lodge membership register", description: "Membership history, ranks, offices and status." },
  { label: "Treasurer", description: "Subscriptions, cashbook and financial reports." },
  { label: "Lodge of Instruction", description: "Private attendance summary from your local minutes backup." },
  { label: "Lodge correspondence", description: "Prepare and review Lodge notices, reminders and letters." },
  { label: "Forms", description: "Prepare private member questionnaires and preview the form." },
  { label: "Candidate tracker", description: "Track enquiries and candidate progression." },
  { label: "Officer succession", description: "Manage appointments and handover." },
];
function ToolCard({ item }: { item: Tool }) {
  const body = <><div className="flex items-start justify-between gap-2"><h3 className="font-semibold text-slate-900">{item.label}</h3><span className="text-xs whitespace-nowrap text-slate-500">{item.route ? "Open ↗" : item.url ? "Open ↗" : "Planned"}</span></div><p className="text-sm mt-2 text-slate-600">{item.description}</p>{item.note && <p className="mt-2 text-xs text-amber-800">{item.note}</p>}</>;
  const classes = "block rounded-lg border border-slate-200 p-4 min-h-[112px] " + (item.route || item.url ? "bg-white hover:border-amber-500 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-amber-500" : "bg-slate-50");
  return item.route ? <Link className={classes} to={item.route}>{body}</Link> : item.url ? <a className={classes} href={item.url} target="_blank" rel="noopener noreferrer">{body}</a> : <div className={classes}>{body}</div>;
}
function Metric({label, value, hint}: {label:string; value:number|string; hint:string}) {
  return <div className={panel}><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-2 text-3xl font-semibold text-slate-900">{value}</p><p className="mt-2 text-xs text-slate-500">{hint}</p></div>;
}
const show = <T extends {total:number}>(result:Result<T>) => result.error ? "Unavailable" : result.value?.total ?? "…";
function GroupReport({ title, data }: { title: string; data: Result<Counts> }) {
  return <section className={panel}><h2 className="text-lg font-semibold text-slate-900">{title}</h2>
    {data.error ? <p className="mt-4 text-amber-800">Data could not be loaded.</p> : !data.value ? <p className="mt-4">Loading…</p> : !data.value.complete ? <p className="mt-4">The full dataset exceeds the current report limit. Total: {data.value.total}.</p> : data.value.total === 0 ? <p className="mt-4 text-slate-500">No records available.</p> : <div className="space-y-4 mt-5">
      {Object.entries(data.value.groups).sort((a,b) => b[1] - a[1]).map(([label,n]) => <div key={label}><div className="flex justify-between text-sm capitalize"><span>{label}</span><strong>{n}</strong></div><div className="h-2 mt-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: (100*n/data.value!.total)+"%", background: ink }} /></div></div>)}
    </div>}
  </section>;
}

function saveRegisterCsv(rows: RegisterMember[]) {
  const quote = (value: string | null) => {
    const plain = value || "";
    const safe = /^[\s]*[=+@-]/.test(plain) ? "'" + plain : plain;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const lines = [["Name","Rank","Lodge office","Membership status"], ...rows.map(r => [r.full_name,r.masonic_rank,r.lodge_office,r.membership_status])];
  const url = URL.createObjectURL(new Blob([lines.map(row=>row.map(quote).join(",")).join("\r\n")], {type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url; link.download = "radlett-membership-register.csv"; link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function MembershipRegister({data}: {data: Result<RegisterMember[]>}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Active");
  const rows = data.value || [];
  const filtered = rows.filter(row => (status === "All" || row.membership_status === status) &&
    [row.full_name,row.masonic_rank,row.lodge_office].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {["Active","Inactive","Resigned","Deceased"].map(label=><button key={label} onClick={()=>setStatus(label)} aria-pressed={status===label} className="text-left rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-amber-500 focus-visible:ring-2 focus-visible:ring-amber-500"><p className="text-sm text-slate-600">{label}</p><p className="text-3xl font-semibold mt-2">{data.error?"—":data.value?rows.filter(r=>r.membership_status===label).length:"…"}</p></button>)}
    </div>
    <section className={panel}>
      <div className="flex flex-wrap justify-between gap-3 items-start"><div><h2 className="text-lg font-semibold">Lodge membership register</h2><p className="text-sm text-slate-600 mt-1">Read-only snapshot from the supplied December 2026 register. Historical members are kept separate from active members.</p></div><button disabled={!data.value || !filtered.length} onClick={()=>saveRegisterCsv(filtered)} className="bg-slate-800 disabled:opacity-40 text-white px-4 py-2 rounded-md text-sm">Export filtered CSV</button></div>
      <div className="flex flex-wrap gap-3 mt-5"><label className="flex-1 min-w-[190px] text-sm font-medium">Search members<input className="block w-full border rounded-md px-3 py-2 mt-1" placeholder="Name, rank or office" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label className="text-sm font-medium">Membership status<select className="block border rounded-md px-3 py-2 mt-1 bg-white" value={status} onChange={e=>setStatus(e.target.value)}>{["All","Active","Inactive","Resigned","Deceased"].map(x=><option key={x}>{x}</option>)}</select></label></div>
      {data.error ? <p role="alert" className="mt-5 text-amber-800">The membership register could not be loaded. Refresh to retry.</p> : !data.value ? <p role="status" className="mt-5">Loading register…</p> : <>
        <p role="status" className="mt-4 text-sm text-slate-600">{filtered.length} of {rows.length} records</p>
        <div className="overflow-x-auto mt-3"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{["Member","Rank","Lodge office","Status"].map(x=><th key={x} scope="col" className="px-3 py-3">{x}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filtered.map(row=><tr key={row.id} className="hover:bg-slate-50"><th scope="row" className="px-3 py-3 font-medium text-slate-900 whitespace-nowrap">{row.full_name}</th><td className="px-3 py-3">{row.masonic_rank || "Not recorded"}</td><td className="px-3 py-3">{row.lodge_office || "—"}</td><td className="px-3 py-3"><span className={"inline-block rounded-full px-2 py-1 text-xs font-medium "+(row.membership_status==="Active"?"bg-green-100 text-green-900":"bg-slate-100 text-slate-700")}>{row.membership_status}</span></td></tr>)}</tbody></table></div>
        {!filtered.length && <p className="mt-4 text-sm text-slate-600">No matching members.</p>}
      </>}
      <p className="text-xs text-slate-500 mt-5">Contact details, dates and account linking are deferred for officer review. This register does not change anyone’s website access.</p>
    </section>
  </>;
}

type DiningEvent = {source_event_id:string;event_name:string;event_date:string|null;guest_records:number;seat_assignments:number;configuration_count:number;active_invitations:number;reply_records:number};
type DiningSummary = {as_of:string;events:DiningEvent[];active_member_records:number;guest_records:number;seat_assignments:number};
const plannerUrl = "https://radlett-table-plan.netlify.app/";
const diningEndpoint = "https://mfxuiwhfhsxcbupyeehl.supabase.co/functions/v1/rc-connect-dining";
async function loadDining(signal:AbortSignal):Promise<DiningSummary> {
  const {data,error} = await supabase.auth.getSession();
  if (error || !data.session) throw Error("Sign in required");
  const response=await fetch(diningEndpoint,{headers:{Authorization:"Bearer "+data.session.access_token},signal,cache:"no-store",redirect:"error"});
  if (!response.ok) throw Error("Dining data unavailable");
  const result:DiningSummary=await response.json();
  if (!Array.isArray(result.events) || !result.as_of) throw Error("Dining data unavailable");
  return result;
}
function Dining({refresh}:{refresh:number}) {
  const [summary,setSummary]=useState<Result<DiningSummary>>({});
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("All");
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    setSummary({});
    void loadDining(controller.signal).then(value=>{if(active)setSummary({value});},()=>{if(active)setSummary({error:true});});
    return ()=>{active=false;controller.abort();};
  },[refresh]);
  const data=summary.value;
  const dateParts = new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Europe/London"}).formatToParts(new Date());
  const today=["year","month","day"].map(part=>dateParts.find(p=>p.type===part)?.value).join("-");
  const rows=(data?.events||[]).filter(row=>(filter==="All" || (filter==="With attendees" && row.guest_records>0) || (filter==="Upcoming" && row.event_date!==null && row.event_date>=today) || (filter==="Undated" && row.event_date===null)) && row.event_name.toLowerCase().includes(query.trim().toLowerCase()));
  const num=(value:number|undefined)=>summary.error?"Unavailable":value??"…";
  return <>
    <section className={panel}><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-semibold">Table plan & festive board</h2><p className="mt-1 text-sm text-slate-600">Live read-only overview from the existing Table Plan Generator. The planner remains the source of record.</p></div><a className="rounded-md bg-amber-200 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-amber-300" href={plannerUrl} target="_blank" rel="noopener noreferrer">Open Table Plan Generator ↗</a></div><p className="mt-3 text-xs text-slate-500">Seating, invitations, guest replies, menus and attendance editing remain in the existing planner, which may ask for its own sign-in.</p></section>
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Metric label="Saved events" value={num(data?.events.length)} hint="Includes drafts and trial layouts"/>
      <Metric label="Planner member records" value={num(data?.active_member_records)} hint="Active planner entries, not the Lodge register"/>
      <Metric label="Guest records" value={num(data?.guest_records)} hint="Across saved events; not unique people"/>
      <Metric label="Seat assignments" value={num(data?.seat_assignments)} hint="Saved allocations; not attendance totals"/>
    </div>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Saved events</h2><p role="status" className="text-xs text-slate-500">{data?"Live data checked "+new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/London"}).format(new Date(data.as_of)):summary.error?"Connection unavailable":"Loading planner records…"}</p></div>
      <div className="mt-4 flex flex-wrap gap-3"><label className="flex-1 min-w-[190px] text-sm font-medium">Search events<input className="block w-full border rounded-md px-3 py-2 mt-1" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Event name"/></label><label className="text-sm font-medium">Show<select className="block border rounded-md px-3 py-2 mt-1 bg-white" value={filter} onChange={e=>setFilter(e.target.value)}>{["All","With attendees","Upcoming","Undated"].map(x=><option key={x}>{x}</option>)}</select></label></div>
      {summary.error?<p role="alert" className="mt-5 text-amber-800">The live dining overview could not be loaded. Refresh to retry, or open the existing planner above.</p>:!data?<p className="mt-5">Loading saved events…</p>:<>
        <p className="mt-4 text-sm text-slate-600">{rows.length} of {data.events.length} saved events</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full text-sm text-left"><thead className="bg-slate-100"><tr>{["Event","Date","Guest records","Seats assigned","Replies / invitations","Layout"].map(label=><th scope="col" key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map(row=><tr key={row.source_event_id} className="hover:bg-slate-50"><th scope="row" className="font-medium px-3 py-3">{row.event_name}</th><td className="px-3 py-3 whitespace-nowrap">{row.event_date?dateLabel(row.event_date):"Not dated"}</td><td className="px-3 py-3">{row.guest_records}</td><td className="px-3 py-3">{row.seat_assignments}</td><td className="px-3 py-3">{row.active_invitations?row.reply_records+" / "+row.active_invitations:"—"}</td><td className="px-3 py-3">{row.configuration_count?"Saved":"Not configured"}</td></tr>)}</tbody></table></div>
        {!rows.length&&<p className="mt-4 text-sm text-slate-600">No matching saved events.</p>}
      </>}
      <p className="mt-5 text-xs text-slate-500">Counts are recorded entries, not confirmed attendance or catering numbers. Duplicate or trial events remain separate; no events have been merged or changed.</p>
    </section>
  </>;
}

type LoiMeetingSummary = { date:string; total:number|null; radlett:number|null };
type LoiSnapshot = { createdAt:string; meetings:LoiMeetingSummary[] };
function parseLoiBackup(raw:string):LoiSnapshot {
  const data:unknown = JSON.parse(raw);
  const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v==="object" && !Array.isArray(v);
  const count = (v:unknown):v is number => typeof v==="number" && Number.isSafeInteger(v) && v>=0 && v<=10000;
  const validDate = (v:unknown):v is string => typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
  if (!object(data) || data.app!=="LOI Minutes Generator" || data.backupVersion!==2 ||
      typeof data.createdAt!=="string" || !Number.isFinite(Date.parse(data.createdAt)) ||
      !Array.isArray(data.members) || !Array.isArray(data.meetings) || data.meetings.length>10000) {
    throw Error("Choose a version 2 full JSON backup from the LOI Minutes Generator.");
  }
  const seen = new Set<string>();
  const meetings:LoiMeetingSummary[] = [];
  for (const entry of data.meetings) {
    if (!object(entry) || typeof entry.id!=="string" || !entry.id || seen.has(entry.id) || !validDate(entry.meetingDate)) {
      throw Error("A saved meeting has a missing, invalid or duplicate identifier/date. Check the backup in the original app.");
    }
    seen.add(entry.id);
    const s=entry.attendanceSummary;
    let total:number|null=null, radlett:number|null=null;
    if (entry.attendanceRecordComplete===true && object(s)) {
      const {total:t,Radlett:r,Elstree:e,Aldenham:a,OtherLodges:o}=s;
      if (count(t)&&count(r)&&count(e)&&count(a)&&count(o)&&r+e+a+o===t) { total=t;radlett=r; }
    }
    meetings.push({date:entry.meetingDate,total,radlett});
  }
  return {createdAt:new Date(data.createdAt).toISOString(),meetings:meetings.sort((a,b)=>b.date.localeCompare(a.date))};
}

function LoiOverview() {
  const [snapshot,setSnapshot]=useState<LoiSnapshot|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [year,setYear]=useState("All");
  async function chooseBackup(file:File|undefined) {
    if (!file) return;
    setSnapshot(null);setError("");setBusy(true);setYear("All");
    try {
      if (!/\.json$/i.test(file.name) || file.size>50*1024*1024) throw Error("Choose a JSON backup no larger than 50 MB.");
      setSnapshot(parseLoiBackup(await file.text()));
    } catch (e) {
      setError(e instanceof SyntaxError?"The selected file isn't a readable JSON backup.":e instanceof Error?e.message:"Backup could not be read.");
    } finally {setBusy(false);}
  }
  const years=Array.from(new Set((snapshot?.meetings||[]).map(m=>m.date.slice(0,4)))).sort().reverse();
  const rows=(snapshot?.meetings||[]).filter(m=>year==="All"||m.date.startsWith(year+"-"));
  const complete=rows.filter(m=>m.total!==null && m.radlett!==null);
  const total=complete.reduce((n,m)=>n+(m.total??0),0);
  const radlett=complete.reduce((n,m)=>n+(m.radlett??0),0);
  return <>
    <section className={panel}>
      <h2 className="text-lg font-semibold text-slate-900">Elstree Lodge of Instruction No. 3092</h2>
      <p className="mt-2 text-sm text-slate-700">Joint Elstree, Radlett and Aldenham LOI. The existing Minutes Generator remains the source of record; this summary is separate from Radlett's Lodge register.</p>
      <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-4">
        <h3 className="font-semibold text-slate-900">Read a backup on this device</h3>
        <ol className="mt-2 list-decimal pl-5 text-sm text-slate-700 space-y-1"><li>Open your LOI Minutes Generator desktop shortcut.</li><li>Under Data Safety, select Back Up Now to create a full JSON backup.</li><li>Choose that backup below.</li></ol>
        <p className="mt-3 text-sm text-slate-600">Only meeting dates and verified attendance totals are displayed. Names, minutes, signatures, notes and charity amounts are not displayed or saved. The file is processed in this browser only, not uploaded or retained by Radlett Connect.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3"><label className="text-sm font-medium text-slate-800">Full backup (.json)<input aria-label="Choose LOI full backup" type="file" accept=".json,application/json" disabled={busy} className="mt-1 block max-w-full text-sm" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";void chooseBackup(file);}}/></label>{snapshot&&<button className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800" onClick={()=>{setSnapshot(null);setYear("All");}}>Clear summary</button>}</div>
        {busy&&<p role="status" className="mt-3 text-sm text-slate-600">Reading backup…</p>}
        {error&&<p role="alert" className="mt-3 text-sm text-amber-900">{error}</p>}
        {snapshot&&<p role="status" className="mt-3 text-xs text-slate-600">Backup created {new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/London"}).format(new Date(snapshot.createdAt))}. This is a snapshot, not a live connection.</p>}
      </div>
    </section>
    {snapshot&&<>
      <section className={panel}><label className="text-sm font-medium text-slate-800">Meeting year<select className="ml-3 border rounded-md px-3 py-2 bg-white" value={year} onChange={e=>setYear(e.target.value)}>{["All",...years].map(y=><option key={y}>{y}</option>)}</select></label></section>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric label="Saved meeting records" value={rows.length} hint="Includes saved drafts"/>
        <Metric label="Complete attendance" value={complete.length} hint="Records with consistent complete totals"/>
        <Metric label="Average attendance" value={complete.length?(total/complete.length).toFixed(1):"—"} hint="Complete records only"/>
        <Metric label="Radlett attendances" value={complete.length?radlett:"—"} hint="Visits across complete records, not unique people"/>
      </div>
      <section className={panel}><h2 className="text-lg font-semibold text-slate-900">Meeting attendance</h2>
        <div className="overflow-x-auto mt-3"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{["Meeting date","Total attendance","Radlett attendance","Record status"].map(h=><th key={h} scope="col" className="px-3 py-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map((m,i)=><tr key={m.date+"-"+i}><th scope="row" className="px-3 py-3 font-medium">{dateLabel(m.date)}</th><td className="px-3 py-3">{m.total??"—"}</td><td className="px-3 py-3">{m.radlett??"—"}</td><td className="px-3 py-3">{m.total===null?"Incomplete or inconsistent":"Complete attendance"}</td></tr>)}</tbody></table></div>
        {!rows.length&&<p className="mt-3 text-sm text-slate-600">No saved records for this selection.</p>}
        <p className="mt-4 text-xs text-slate-500">Duplicate dates may represent separate saved records. Attendance completeness does not imply that minutes have been approved. No meeting or backup is modified.</p>
      </section>
    </>}
  </>;
}

type ReminderRow = {id:string;title:string;due_date:string;category:string;completed:boolean;created_at:string;owner_id:string};
const reminderCategories = ["General","Summons","Dining","Birthday","Masonic anniversary","LOI","Meeting"] as const;
type ReminderCategory = typeof reminderCategories[number];
type ReminderDatabase = Omit<Database,"public"> & {public:Omit<Database["public"],"Tables"> & {Tables:Database["public"]["Tables"] & {
  rc_pilot_reminders:{Row:ReminderRow;Insert:{title:string;due_date:string;category:ReminderCategory};Update:{title?:string;due_date?:string;category?:ReminderCategory;completed?:boolean};Relationships:[]};
}}};
const reminderClient=supabase as unknown as SupabaseClient<ReminderDatabase>;
async function loadReminders():Promise<ReminderRow[]> {
  const {data,error,count}=await reminderClient.from("rc_pilot_reminders").select("id,title,due_date,category,completed,created_at,owner_id",{count:"exact"}).order("due_date").order("created_at").limit(1000);
  if(error||count==null||count!==(data||[]).length) throw Error("Reminders unavailable");
  return data||[];
}

type CalendarItem={id:string;date:string;title:string;detail:string;source:"Centre booking"|"Website event"|"Private reminder"};
const centreBookings:CalendarItem[]=[
  {id:"centre-2027-02-13",date:"2027-02-13",title:"Radlett Lodge meeting",detail:"Radlett Masonic Centre · afternoon",source:"Centre booking"},
  {id:"centre-2027-04-03",date:"2027-04-03",title:"Radlett Lodge meeting",detail:"Radlett Masonic Centre · afternoon",source:"Centre booking"},
  {id:"centre-2027-07-10",date:"2027-07-10",title:"Radlett Lodge meeting",detail:"Radlett Masonic Centre · afternoon",source:"Centre booking"}
];
function londonDay(date:Date=new Date()):string {
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-");
}
function plusDays(day:string,offset:number):string {
  const date=new Date(day+"T00:00:00Z");date.setUTCDate(date.getUTCDate()+offset);return date.toISOString().slice(0,10);
}
function calendarItems(events:EventRow[],reminders:ReminderRow[],today:string,all:boolean):CalendarItem[] {
  const end=plusDays(today,90);
  return [...centreBookings,
    ...events.map((r):CalendarItem=>({id:"website-"+r.id,date:londonDay(new Date(r.event_date)),title:r.title,detail:r.location||"",source:"Website event"})),
    ...reminders.filter(r=>!r.completed).map((r):CalendarItem=>({id:"reminder-"+r.id,date:r.due_date,title:r.title,detail:r.category,source:"Private reminder"}))
  ].filter(r=>r.date>=today&&(all||r.date<=end)).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
}
function CalendarTimeline({events,reminders,all=false}:{events:Result<Events>;reminders:Result<ReminderRow[]>;all?:boolean}) {
  const today=londonDay();
  const rows=calendarItems(events.value?.rows||[],reminders.value||[],today,all);
  const overdue=(reminders.value||[]).filter(r=>!r.completed&&r.due_date<today);
  return <>
    {events.error&&<p role="alert" className="mt-3 text-sm text-amber-900">Website calendar unavailable.</p>}
    {reminders.error&&<p role="alert" className="mt-3 text-sm text-amber-900">Private reminders unavailable.</p>}
    {(!events.value&&!events.error||!reminders.value&&!reminders.error)&&<p role="status" className="mt-3 text-sm text-slate-600">Checking website events and reminders…</p>}
    {!!overdue.length&&<p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">{overdue.length} overdue private reminder{overdue.length===1?"":"s"} — see the reminders list.</p>}
    <ul className="mt-3 divide-y divide-slate-100">{rows.map(r=><li key={r.id} className="py-3 flex flex-wrap justify-between gap-2"><div><p className="font-medium text-slate-900">{r.title}</p><p className="text-xs text-slate-600">{r.source}{r.detail?" · "+r.detail:""}</p></div><time dateTime={r.date} className="text-sm text-slate-700">{dateLabel(r.date)}</time></li>)}</ul>
    {!rows.length&&<p className="mt-3 text-sm text-slate-600">No entries found for this period in available sources.</p>}
    {events.value&&events.value.total>events.value.rows.length&&<p className="text-xs mt-3 text-slate-600">Website event list limited to {events.value.rows.length} records.</p>}
  </>;
}
function CalendarOverview({events,reminders,onRefresh}:{events:Result<Events>;reminders:Result<ReminderRow[]>;onRefresh:()=>void}) {
  const [all,setAll]=useState(false);
  const [title,setTitle]=useState("");
  const [due,setDue]=useState(londonDay);
  const [category,setCategory]=useState<ReminderCategory>("General");
  const [filter,setFilter]=useState("Open");
  const [editing,setEditing]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const today=londonDay();
  const rows=(reminders.value||[]).filter(r=>filter==="All"||(filter==="Completed"?r.completed:!r.completed));
  function resetForm(){setEditing(null);setTitle("");setDue(londonDay());setCategory("General");}
  async function save(e:React.FormEvent) {
    e.preventDefault();if(busy)return;setNotice("");setError("");
    if(!title.trim()||title.trim().length>160||!/^\d{4}-\d{2}-\d{2}$/.test(due)||due<"2020-01-01"||due>"2100-12-31"){setError("Enter a title and valid date.");return;}
    setBusy(true);
    try {
      const values={title:title.trim(),due_date:due,category};
      const result=editing?await reminderClient.from("rc_pilot_reminders").update(values).eq("id",editing).select("id").single():await reminderClient.from("rc_pilot_reminders").insert(values).select("id").single();
      if(result.error||!result.data)throw Error("Reminder could not be saved.");
      setNotice(editing?"Reminder updated.":"Reminder added.");resetForm();onRefresh();
    } catch {setError("Unable to save reminder. Check your administrator session and retry.");} finally {setBusy(false);}
  }
  async function toggle(r:ReminderRow) {
    if(busy)return;setError("");setNotice("");setBusy(true);
    try {
      const result=await reminderClient.from("rc_pilot_reminders").update({completed:!r.completed}).eq("id",r.id).select("id").single();
      if(result.error||!result.data)throw Error("Update failed");
      setNotice(r.completed?"Reminder reopened.":"Reminder completed.");onRefresh();
    } catch {setError("Unable to update reminder. Refresh and retry.");} finally {setBusy(false);}
  }
  return <>
    <section className={panel}><div className="flex flex-wrap justify-between items-center gap-3"><h2 className="text-lg font-semibold text-slate-900">Upcoming dates</h2><div className="flex gap-2"><button aria-pressed={!all} className={"rounded-md border px-3 py-2 text-sm "+(!all?"bg-slate-800 text-white":"text-slate-800")} onClick={()=>setAll(false)}>Next 90 days</button><button aria-pressed={all} className={"rounded-md border px-3 py-2 text-sm "+(all?"bg-slate-800 text-white":"text-slate-800")} onClick={()=>setAll(true)}>All known future dates</button></div></div>
      <CalendarTimeline events={events} reminders={reminders} all={all}/>
      <p className="mt-5 text-xs text-slate-500">Centre bookings are from the 2026–27 Master Calendar, Issue 7 (19 October 2026), through July 2027. Exact start times and later bookings need confirmation. Website events cover the next 90 days and remain separate; entries for the same meeting can appear from different sources.</p><Link to="/events" className="mt-2 inline-block text-sm text-slate-800 underline">Open website events calendar</Link>
    </section>
    <section className={panel}><h2 className="text-lg font-semibold text-slate-900">{editing?"Edit reminder":"Add private reminder"}</h2><p className="mt-1 text-sm text-slate-600">Reminders are saved to your pilot account, not shared with other members or published. They appear here and on your dashboard; no emails or push notifications are sent.</p>
      <form className="mt-4 grid gap-3" onSubmit={save}><label className="text-sm font-medium text-slate-800">Reminder<input required maxLength={160} className="block w-full border rounded-md px-3 py-2 mt-1" placeholder="e.g. Prepare February summons" value={title} onChange={e=>setTitle(e.target.value)}/></label><div className="grid sm:grid-cols-2 gap-3"><label className="text-sm font-medium text-slate-800">Due date<input required type="date" min="2020-01-01" max="2100-12-31" className="block w-full border rounded-md px-3 py-2 mt-1" value={due} onChange={e=>setDue(e.target.value)}/></label><label className="text-sm font-medium text-slate-800">Category<select className="block w-full border rounded-md px-3 py-2 mt-1 bg-white" value={category} onChange={e=>setCategory(e.target.value as ReminderCategory)}>{reminderCategories.map(x=><option key={x}>{x}</option>)}</select></label></div><div className="flex gap-3"><button disabled={busy||!reminders.value} className="rounded-md bg-amber-200 text-slate-900 px-4 py-3 font-semibold text-sm disabled:opacity-50" type="submit">{busy?"Saving…":editing?"Save changes":"Add reminder"}</button>{editing&&<button type="button" onClick={resetForm} className="rounded-md border px-4 py-3 text-sm text-slate-800">Cancel edit</button>}</div></form>
      {error&&<p role="alert" className="mt-3 text-sm text-amber-900">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}
    </section>
    <section className={panel}><div className="flex flex-wrap justify-between items-center gap-3"><h2 className="text-lg font-semibold text-slate-900">My reminders</h2><label className="text-sm text-slate-700">Show<select className="ml-2 border px-3 py-2 rounded-md bg-white" value={filter} onChange={e=>setFilter(e.target.value)}>{["Open","Completed","All"].map(s=><option key={s}>{s}</option>)}</select></label></div>
      {reminders.error?<p role="alert" className="mt-4 text-amber-900">Reminders could not be loaded; refresh to retry.</p>:!reminders.value?<p className="mt-4">Loading reminders…</p>:<>
      {!rows.length&&<p className="mt-4 text-sm text-slate-600">No reminders in this view.</p>}
      <ul className="mt-3 divide-y divide-slate-100">{rows.map(r=><li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3"><div><p className="font-medium text-slate-900">{r.title}</p><p className="text-xs text-slate-600">{dateLabel(r.due_date)} · {r.category}{r.completed?" · Completed":r.due_date<today?" · Overdue":""}</p></div><div className="flex gap-2"><button disabled={busy} onClick={()=>{setEditing(r.id);setTitle(r.title);setDue(r.due_date);setCategory(r.category as ReminderCategory);setNotice("");setError("");}} className="rounded-md border px-3 py-2 text-sm text-slate-800">Edit</button><button disabled={busy} onClick={()=>void toggle(r)} className="rounded-md bg-slate-800 text-white px-3 py-2 text-sm disabled:opacity-50">{r.completed?"Reopen":"Mark complete"}</button></div></li>)}</ul></>}
      <p className="mt-4 text-xs text-slate-500">Birthdays and Masonic anniversaries can be added as dated reminders. Verified member dates and annual recurrence will be added separately; nothing is inferred from account join dates.</p>
    </section>
  </>;
}


type ReportField = "full_name" | "masonic_rank" | "lodge_office" | "membership_status";
const reportFields: {key:ReportField;label:string}[] = [
  {key:"full_name",label:"Member"},
  {key:"masonic_rank",label:"Recorded rank"},
  {key:"lodge_office",label:"Lodge office"},
  {key:"membership_status",label:"Membership status"},
];
const missingReportValue = "Not recorded";
const reportValue = (value:string|null) => value?.trim() || missingReportValue;
function reportOffices(row:RegisterMember):string[] {
  return [...new Set((row.lodge_office||"").split(";").map(s=>s.trim()).filter(Boolean))];
}
function reportGroups(values:string[]):[string,number][] {
  const counts=new Map<string,number>();
  for (const value of values) counts.set(value,(counts.get(value)||0)+1);
  return [...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"en-GB"));
}
function filterReportRows(rows:RegisterMember[],status:string,rank:string,office:string,query:string):RegisterMember[] {
  const q=query.trim().toLowerCase();
  return rows.filter(row=>
    (status==="All"||row.membership_status===status)&&
    (rank==="All"||reportValue(row.masonic_rank)===rank)&&
    (office==="All"||(office===missingReportValue?reportOffices(row).length===0:reportOffices(row).includes(office)))&&
    [row.full_name,row.masonic_rank,row.lodge_office,row.membership_status].join(" ").toLowerCase().includes(q)
  ).sort((a,b)=>a.full_name.localeCompare(b.full_name,"en-GB"));
}
function reportCsv(rows:(string|number)[][]):string {
  const quote=(v:string|number)=>{
    const plain=String(v);
    const safe=/^[\s]*[=+@-]/.test(plain)||/^[\t\r\n]/.test(plain)?"'"+plain:plain;
    return '"'+safe.replace(/"/g,'""')+'"';
  };
  return "\uFEFF"+rows.map(row=>row.map(quote).join(",")).join("\r\n");
}
function downloadReport(rows:(string|number)[][],filename:string) {
  const url=URL.createObjectURL(new Blob([reportCsv(rows)],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download=filename;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}


function ReportBars({title,description,groups,total}:{title:string;description:string;groups:[string,number][];total:number}) {
  return <section className={panel}>
    <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
    <p className="mt-1 text-sm text-slate-600">{description}</p>
    {groups.length===0?<p className="mt-4 text-sm text-slate-600">No records in this selection.</p>:<div className="space-y-3 mt-5">
      {groups.map(([label,count])=><div key={label}><div className="flex items-baseline justify-between gap-3 text-sm text-slate-800"><span>{label}</span><strong className="tabular-nums">{count}</strong></div><div className="h-2 mt-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true"><div className="h-full rounded-full" style={{width:(100*count/Math.max(1,total))+"%",background:ink}}/></div></div>)}
    </div>}
  </section>;
}
function ReportsOverview({register,accounts,documents,onNavigate,onSummary,updated}:{register:Result<RegisterMember[]>;accounts:Result<Counts>;documents:Result<Counts>;onNavigate:(view:View)=>void;onSummary:()=>void;updated:string|null}) {
  const [tab,setTab]=useState<"Overview"|"Report builder"|"Attendance & data gaps">("Overview");
  const [status,setStatus]=useState("Active");
  const [rank,setRank]=useState("All");
  const [office,setOffice]=useState("All");
  const [query,setQuery]=useState("");
  const [fields,setFields]=useState<ReportField[]>(reportFields.map(f=>f.key));
  const rows=register.value||[];
  const active=rows.filter(r=>r.membership_status==="Active");
  const statusGroups=reportGroups(rows.map(r=>reportValue(r.membership_status)));
  const ranks=reportGroups(active.map(r=>reportValue(r.masonic_rank)));
  const offices=reportGroups(active.flatMap(r=>reportOffices(r)));
  const noRank=active.filter(r=>!r.masonic_rank?.trim()).length;
  const noOffice=active.filter(r=>!reportOffices(r).length).length;
  const optionsRank=reportGroups(rows.map(r=>reportValue(r.masonic_rank))).map(([v])=>v).sort((a,b)=>a.localeCompare(b,"en-GB"));
  const optionsOffice=reportGroups(rows.flatMap(r=>reportOffices(r).length?reportOffices(r):[missingReportValue])).map(([v])=>v).sort((a,b)=>a.localeCompare(b,"en-GB"));
  const matching=filterReportRows(rows,status,rank,office,query);
  const selected=reportFields.filter(f=>fields.includes(f.key));
  const loaded=!!register.value&&!register.error;
  const count=(v:number)=>register.error?"Unavailable":loaded?v:"…";
  const button="rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
  const control="block w-full border border-slate-300 rounded-md px-3 py-2 mt-1 bg-white text-slate-900";
  const exportGroups=()=>{
    downloadReport([
      ["Report","Category","Count"],
      ...statusGroups.map(([label,n])=>["All register records by status",label,n]),
      ...ranks.map(([label,n])=>["Active members by recorded rank",label,n]),
      ...offices.map(([label,n])=>["Recorded officer assignments",label,n]),
      ["Active data coverage","Rank not recorded",noRank],
      ["Active data coverage","No office recorded",noOffice],
    ],"radlett-membership-statistics.csv");
  };
  return <>
    <section className={panel}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-semibold text-slate-900">Lodge reporting</h3><p className="mt-1 text-sm text-slate-600">December 2026 Lodge register snapshot; website account and document counts are separate live records.</p></div><button className={button} onClick={onSummary} disabled={!updated}>Export dashboard summary</button></div>
    <div className="flex flex-wrap gap-2 mt-4" aria-label="Report sections">{(["Overview","Report builder","Attendance & data gaps"] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)} className={"rounded-md border px-3 py-2 text-sm font-medium "+(tab===t?"bg-slate-800 text-white border-slate-800":"bg-white text-slate-700 border-slate-300 hover:bg-slate-100")}>{t}</button>)}</div></section>
    {register.error&&<p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">The Lodge register is unavailable. Membership reports and export are disabled until it reloads.</p>}
    {tab==="Overview"&&<>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric label="Active Lodge members" value={count(active.length)} hint="Status marked Active"/>
        <Metric label="All register records" value={count(rows.length)} hint="Includes historical records"/>
        <Metric label="Active members with office" value={count(active.length-noOffice)} hint="At least one recorded office"/>
        <Metric label="Active ranks recorded" value={count(active.length-noRank)} hint={loaded?"Of "+active.length+" active members":"Register coverage"}/>
      </div>
      {loaded&&<>
        <div className="flex flex-wrap justify-between items-center gap-2"><h3 className="text-lg font-semibold text-slate-900">Membership profiles</h3><button className={button} onClick={exportGroups}>Export membership statistics</button></div>
        <div className="grid md:grid-cols-2 gap-4"><ReportBars title="Membership status" description="All register records" groups={statusGroups} total={rows.length}/><ReportBars title="Recorded rank profile" description="Active members; rank labels as supplied, not inferred degrees." groups={ranks} total={active.length}/></div>
        <ReportBars title="Officer assignments" description="Active members; members holding multiple offices appear once per recorded office. This is not a vacancy or succession list." groups={offices} total={active.length}/>
      </>}
      <div className="grid md:grid-cols-2 gap-4"><GroupReport title="Website account status" data={accounts}/><GroupReport title="Document categories" data={documents}/></div>
    </>}
    {tab==="Report builder"&&<section className={panel}>
      <div className="flex flex-wrap justify-between items-start gap-3"><div><h3 className="text-lg font-semibold text-slate-900">Build a membership report</h3><p className="mt-1 text-sm text-slate-600">Filter members and select only the columns you need.</p></div><button className={button} disabled={!loaded||!matching.length||!selected.length} onClick={()=>downloadReport([selected.map(f=>f.label),...matching.map(r=>selected.map(f=>reportValue(r[f.key])))],"radlett-membership-report.csv")}>Export filtered CSV</button></div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-5">
        <label className="text-sm font-medium text-slate-800">Membership status<select className={control} value={status} onChange={e=>setStatus(e.target.value)}>{["All","Active",...statusGroups.map(([v])=>v).filter(v=>v!=="Active"&&v!=="All")].map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-800">Recorded rank<select className={control} value={rank} onChange={e=>setRank(e.target.value)}>{["All",...optionsRank].map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-800">Lodge office<select className={control} value={office} onChange={e=>setOffice(e.target.value)}>{["All",...optionsOffice].map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-800">Search<input className={control} value={query} placeholder="Name, rank or office" onChange={e=>setQuery(e.target.value)}/></label>
      </div>
      <fieldset className="mt-5"><legend className="text-sm font-semibold text-slate-900">Columns to include</legend><div className="flex flex-wrap gap-x-5 gap-y-2 mt-2">{reportFields.map(f=><label key={f.key} className="flex items-center gap-2 text-sm text-slate-800"><input type="checkbox" checked={fields.includes(f.key)} onChange={e=>{const checked=e.target.checked;setFields(prev=>checked?[...prev,f.key]:prev.filter(k=>k!==f.key));}}/>{f.label}</label>)}</div></fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-5"><p role="status" className="text-sm text-slate-600">{loaded?matching.length+" matching records out of "+rows.length:register.error?"Register unavailable":"Loading register…"}</p><button className="text-sm text-slate-800 underline" onClick={()=>{setStatus("Active");setRank("All");setOffice("All");setQuery("");setFields(reportFields.map(f=>f.key));}}>Reset filters and columns</button></div>
      {loaded&&(!selected.length?<p className="mt-3 text-sm text-slate-600">Select at least one column to preview or export.</p>:!matching.length?<p className="mt-3 text-sm text-slate-600">No matching records.</p>:<div className="overflow-x-auto mt-3"><table className="w-full text-left text-sm"><thead className="bg-slate-100 text-slate-900"><tr>{selected.map(f=><th scope="col" key={f.key} className="px-3 py-3">{f.label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 text-slate-800">{matching.map(r=><tr key={r.id}>{selected.map(f=><td key={f.key} className="px-3 py-3">{reportValue(r[f.key])}</td>)}</tr>)}</tbody></table></div>)}
      <p className="mt-4 text-xs text-slate-500">Exports are private Lodge records. Download only what is necessary; keep them secure. No member data is updated by building a report.</p>
    </section>}
    {tab==="Attendance & data gaps"&&<>
      <section className={panel}><h3 className="text-lg font-semibold text-slate-900">Attendance and engagement</h3><div className="grid md:grid-cols-2 gap-4 mt-4">
        <div className="rounded-lg border p-4"><h4 className="font-semibold text-slate-900">Lodge of Instruction</h4><p className="mt-2 text-sm text-slate-600">Use a local full backup for verified attendance totals and averages. Incomplete records are excluded.</p><button className={button+" mt-3"} onClick={()=>onNavigate("Lodge of Instruction")}>Open LOI attendance</button></div>
        <div className="rounded-lg border p-4"><h4 className="font-semibold text-slate-900">Festive board & Lodge meetings</h4><p className="mt-2 text-sm text-slate-600">The existing planner provides guest, invitation and seating figures, not verified meeting attendance.</p><button className={button+" mt-3"} onClick={()=>onNavigate("Dining")}>Open dining overview</button></div>
      </div></section>
      <section className={panel}><h3 className="text-lg font-semibold text-slate-900">Data needed for further reports</h3><div className="overflow-x-auto mt-3"><table className="w-full text-sm text-left"><thead className="bg-slate-100 text-slate-900"><tr>{["Report","Required information"].map(v=><th key={v} scope="col" className="px-3 py-3">{v}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 text-slate-800">{[["Age profile and birthdays","Verified birth dates; not present in the Lodge register."],["Masonic anniversaries and degree progression","Verified initiation, passing and raising dates; rank alone is insufficient."],["Membership trends","Verified joining and leaving dates; current status is only a snapshot."],["Officer succession and ritual competence","Dated officer appointments and verified training or ritual records."],["Lodge meeting attendance","Confirmed attendance per member per meeting; dining allocations are not proof of attendance."]].map(([name,reason])=><tr key={name}><th scope="row" className="font-medium px-3 py-3">{name}</th><td className="px-3 py-3">{reason}</td></tr>)}</tbody></table></div><p className="mt-4 text-sm text-slate-600">No missing dates, attendance totals or Masonic degrees have been estimated. The Treasurer's financial reporting remains on hold for officer review.</p></section>
    </>}
  </>;
}


type DraftChannel="Email"|"WhatsApp"|"Letter";
type DraftField={key:string;label:string;placeholder?:string;kind?:"date"|"time"|"textarea";optional?:boolean};
type DraftTemplate={id:string;label:string;fields:DraftField[];subject:string;formal:string;brief:string};
const meetingFields:DraftField[]=[
  {key:"meeting",label:"Meeting or event",placeholder:"e.g. Regular Lodge meeting"},
  {key:"date",label:"Date",kind:"date"},
  {key:"time",label:"Time",kind:"time"},
  {key:"venue",label:"Venue",placeholder:"Enter confirmed venue"},
  {key:"reply",label:"Reply method or contact",placeholder:"How should brethren reply?"},
  {key:"deadline",label:"Reply deadline",kind:"date"},
  {key:"details",label:"Additional details",kind:"textarea",optional:true},
];
const diningFields:DraftField[]=[
  {key:"meeting",label:"Meeting or event",placeholder:"e.g. Festive board"},
  {key:"date",label:"Date",kind:"date"},
  {key:"venue",label:"Venue",placeholder:"Enter confirmed venue"},
  {key:"cost",label:"Dining charge",placeholder:"Confirmed charge per diner (if applicable)"},
  {key:"reply",label:"Reply method or contact",placeholder:"Enter the reply link or instructions"},
  {key:"deadline",label:"Closing date",kind:"date"},
  {key:"details",label:"Menu, dietary or cancellation details",kind:"textarea",optional:true},
];
const correspondenceTemplates:DraftTemplate[]=[
  {id:"meeting",label:"Lodge meeting reminder",fields:meetingFields,
   subject:"Reminder: {meeting} – {date}",
   formal:"Dear Brethren,\n\nA reminder that our {meeting} will take place on {date} at {time}, at {venue}.\n\nPlease confirm whether you will attend (or send your apologies) by {deadline}, using {reply}.\n\n{details}",
   brief:"Brethren, a quick reminder: {meeting}, {date}, {time}, at {venue}.\n\nPlease confirm attendance or apologies via {reply} by {deadline}.\n\n{details}"},
  {id:"dining",label:"Festive board / dining reminder",fields:diningFields,
   subject:"Dining arrangements: {meeting} – {date}",
   formal:"Dear Brethren,\n\nI am writing to confirm the dining arrangements for {meeting} on {date} at {venue}.\n\nDining charge: {cost}.\n\nPlease confirm whether you will attend the meeting and whether you will dine. Include any guests, menu selections where required, and dietary requirements. For guests, please specify who is responsible for payment.\n\nPlease reply using {reply} by {deadline}.\n\n{details}",
   brief:"Brethren, dining reminder for {meeting} on {date} at {venue}.\n\nDining: {cost}. Please confirm attendance and whether you are dining, including guests, menu choices where required, payment responsibility and dietary requirements.\n\nReply via {reply} by {deadline}.\n\n{details}"},
  {id:"loi",label:"Lodge of Instruction notice",fields:meetingFields,
   subject:"LOI: {meeting} – {date}",
   formal:"Dear Brethren,\n\nOur next {meeting} will take place on {date} at {time}, at {venue}.\n\nPlease let me know your availability by {deadline}, using {reply}.\n\n{details}",
   brief:"Brethren, a reminder of {meeting} on {date} at {time}, at {venue}.\n\nPlease confirm availability via {reply} by {deadline}.\n\n{details}"},
  {id:"committee",label:"Committee / GPC notice",fields:meetingFields,
   subject:"Committee notice: {meeting} – {date}",
   formal:"Dear Brethren,\n\nPlease note that {meeting} is scheduled for {date} at {time}, at {venue}.\n\nPlease confirm your availability by {deadline}, using {reply}.\n\n{details}",
   brief:"Brethren, {meeting} is scheduled for {date} at {time}, at {venue}.\n\nPlease confirm availability via {reply} by {deadline}.\n\n{details}"},
  {id:"request",label:"Formal correspondence / request",fields:[
   {key:"greeting",label:"Greeting",placeholder:"e.g. Dear Sir and Brother"},
   {key:"topic",label:"Subject",placeholder:"Enter the matter being raised"},
   {key:"details",label:"Request or message",kind:"textarea"},
   {key:"reply",label:"Requested action / response",kind:"textarea",optional:true}],
   subject:"{topic}",formal:"{greeting},\n\n{details}\n\n{reply}",brief:"{greeting},\n\n{details}\n\n{reply}"},
  {id:"blank",label:"Blank message",fields:[
   {key:"topic",label:"Subject",optional:true},
   {key:"greeting",label:"Greeting",optional:true},
   {key:"details",label:"Message",kind:"textarea"}],
   subject:"{topic}",formal:"{greeting}\n\n{details}",brief:"{greeting}\n\n{details}"}
];
function draftDate(raw:string):string {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return "";
  const d=new Date(raw+"T12:00:00Z");
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==raw)return "";
  return new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Europe/London"}).format(d);
}
function draftTime(raw:string):string {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(raw)?raw:"";
}
function composeDraft(template:DraftTemplate,channel:DraftChannel,values:Record<string,string>,sender:string,office:string):{subject:string;body:string} {
  function substitute(pattern:string):string {
    return pattern.replace(/\{([a-z]+)\}/g,(_,key:string)=>{
      const field=template.fields.find(f=>f.key===key);
      if(!field)return "[Missing information]";
      const raw=(values[key]||"").trim();
      const value=field.kind==="date"?draftDate(raw):field.kind==="time"?draftTime(raw):raw;
      return value||(field.optional?"":"["+field.label+"]");
    }).replace(/\n{3,}/g,"\n\n").trim();
  }
  const subject=channel==="WhatsApp"?"":substitute(template.subject);
  const main=substitute(channel==="WhatsApp"?template.brief:template.formal);
  const signature=[sender.trim()||"[Your name]",office.trim()].filter(Boolean).join("\n");
  const close=channel==="WhatsApp"?"Many thanks":template.id==="request"||channel==="Letter"?"Yours faithfully and fraternally":"Many thanks";
  return {subject,body:main+"\n\n"+close+",\n"+signature};
}
function draftPlaceholders(subject:string,body:string):string[] {
  return [...new Set((subject+"\n"+body).match(/\[[^\[\]\n]+\]/g)||[])];
}


function Correspondence({onNavigate}:{onNavigate:(view:View)=>void}) {
  const [templateId,setTemplateId]=useState("meeting");
  const [channel,setChannel]=useState<DraftChannel>("Email");
  const [values,setValues]=useState<Record<string,string>>({});
  const [sender,setSender]=useState("");
  const [office,setOffice]=useState("");
  const [subject,setSubject]=useState("");
  const [body,setBody]=useState("");
  const [generated,setGenerated]=useState(false);
  const [editedSettings,setEditedSettings]=useState(false);
  const [notice,setNotice]=useState("");
  const [reviewed,setReviewed]=useState(false);
  const template=correspondenceTemplates.find(t=>t.id===templateId)||correspondenceTemplates[0];
  const missing=draftPlaceholders(subject,body);
  const invalidDeadline=!!draftDate(values.date||"")&&!!draftDate(values.deadline||"")&&values.deadline>values.date;
  const canCopy=generated&&reviewed&&!editedSettings&&!!body.trim()&&(channel==="WhatsApp"||!!subject.trim())&&missing.length===0;
  const input="block w-full rounded-md border border-slate-300 bg-white text-slate-900 px-3 py-2 mt-1";
  const button="rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
  function changeSettings(){setEditedSettings(generated);setReviewed(false);setNotice("");}
  function generate(){
    if(invalidDeadline)return;
    const next=composeDraft(template,channel,values,sender,office);
    setSubject(next.subject);setBody(next.body);setGenerated(true);setEditedSettings(false);setReviewed(false);setNotice("");
  }
  function changeDraft(){setReviewed(false);setNotice("");}
  function clear(){setValues({});setSender("");setOffice("");setSubject("");setBody("");setGenerated(false);setEditedSettings(false);setReviewed(false);setNotice("");}
  async function copy(text:string,label:string){
    if(!canCopy)return;
    try{if(!navigator.clipboard?.writeText)throw Error("Clipboard unavailable");await navigator.clipboard.writeText(text);setNotice(label+" copied.");}
    catch{setNotice("Clipboard unavailable. Select the draft text and copy it manually.");}
  }
  function download(){
    if(!canCopy)return;
    const content=(channel!=="WhatsApp"?"Subject: "+subject+"\n\n":"")+body+"\n";
    const url=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="radlett-correspondence-draft.txt";link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    setNotice("Draft downloaded.");
  }
  return <>
    <section className={panel}><div className="flex flex-wrap justify-between gap-3 items-start"><div><h3 className="text-lg font-semibold text-slate-900">Prepare Lodge correspondence</h3><p className="mt-1 text-sm text-slate-600">Draft a message for Radlett Lodge No. 6652 or the Lodge of Instruction. Review it here before copying it to your preferred email or messaging app.</p></div><button className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800" onClick={()=>onNavigate("Reports")}>Open membership reports</button></div>
    <p className="mt-3 text-xs text-slate-500">This tool does not send messages, attach files, access contacts or store drafts. Leaving this page clears the draft. Use your existing recipient list and verify addresses separately.</p></section>
    <div className="grid xl:grid-cols-2 gap-4 items-start">
      <section className={panel}><h3 className="text-lg font-semibold text-slate-900">Message details</h3>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          <label className="text-sm font-medium text-slate-800">Template<select className={input} value={templateId} onChange={e=>{setTemplateId(e.target.value);setValues({});changeSettings();}}>{correspondenceTemplates.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-800">Format<select className={input} value={channel} onChange={e=>{setChannel(e.target.value as DraftChannel);changeSettings();}}>{["Email","WhatsApp","Letter"].map(x=><option key={x}>{x}</option>)}</select></label>
        </div>
        <div className="mt-4 grid gap-3">{template.fields.map(f=><label key={f.key} className="text-sm font-medium text-slate-800">{f.label}{f.optional?" (optional)":" "}{f.kind==="textarea"?<textarea rows={3} className={input} value={values[f.key]||""} placeholder={f.placeholder} onChange={e=>{const value=e.target.value;setValues(prev=>({...prev,[f.key]:value}));changeSettings();}}/>:<input className={input} type={f.kind||"text"} value={values[f.key]||""} placeholder={f.placeholder} onChange={e=>{const value=e.target.value;setValues(prev=>({...prev,[f.key]:value}));changeSettings();}}/>}</label>)}</div>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          <label className="text-sm font-medium text-slate-800">Your name<input className={input} value={sender} placeholder="Name for signature" onChange={e=>{setSender(e.target.value);changeSettings();}}/></label>
          <label className="text-sm font-medium text-slate-800">Office (optional)<input className={input} value={office} placeholder="e.g. Assistant Secretary" onChange={e=>{setOffice(e.target.value);changeSettings();}}/></label>
        </div>
        {invalidDeadline&&<p role="alert" className="mt-3 text-sm text-amber-900">The reply deadline is after the meeting date. Please check the dates.</p>}
        <div className="flex flex-wrap gap-2 mt-5"><button disabled={invalidDeadline} className="rounded-md bg-amber-200 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-amber-300 disabled:opacity-40" onClick={generate}>{generated?"Regenerate draft":"Generate draft"}</button><button className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800" onClick={clear}>Clear draft</button></div>
        {generated&&<p className="text-xs text-slate-500 mt-2">Regenerating replaces your edited draft.</p>}
      </section>
      <section className={panel}><h3 className="text-lg font-semibold text-slate-900">Review and edit</h3>
        {!generated?<p className="mt-4 text-sm text-slate-600">Complete the details and generate your draft to preview it here.</p>:<>
          {editedSettings&&<p role="status" className="mt-3 rounded-md bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">Message details have changed. Regenerate the draft before copying or downloading.</p>}
          {channel!=="WhatsApp"&&<label className="block mt-4 text-sm font-medium text-slate-800">Subject<input className={input} value={subject} onChange={e=>{setSubject(e.target.value);changeDraft();}}/></label>}
          <label className="block mt-4 text-sm font-medium text-slate-800">Message<textarea rows={14} className={input+" resize-y leading-relaxed"} value={body} onChange={e=>{setBody(e.target.value);changeDraft();}}/></label>
          {missing.length>0&&<p role="status" className="mt-3 text-sm text-amber-900">Complete or remove the remaining placeholders: {missing.join(", ")}.</p>}
          <label className="mt-4 flex items-start gap-2 text-sm text-slate-800"><input className="mt-1" type="checkbox" checked={reviewed} disabled={editedSettings} onChange={e=>setReviewed(e.target.checked)}/><span>I have reviewed the dates, facts, reply instructions and signature. I will check the recipients and any attachments before sending.</span></label>
          <div className="mt-4 flex flex-wrap gap-2">{channel!=="WhatsApp"&&<button className={button} disabled={!canCopy} onClick={()=>void copy(subject,"Subject")}>Copy subject</button>}<button className={button} disabled={!canCopy} onClick={()=>void copy(body,"Message")}>Copy message</button><button className={button} disabled={!canCopy} onClick={download}>Download draft</button></div>
          {notice&&<p role="status" className="mt-3 text-sm text-slate-800">{notice}</p>}
          <p className="mt-3 text-xs text-slate-500">No message will be sent from Radlett Connect. Use the copied text or downloaded draft in your usual email or messaging app.</p>
        </>}
      </section>
    </div>
  </>;
}


const candidateTypes=["Initiate","Joining member","Undecided"] as const;
const candidateStages=["Enquiry","Application","Interview","Ballot","Awaiting initiation or joining","Initiated","Passed","Raised","Joined","Closed"] as const;
const candidateDates=[
  ["enquiry_date","Enquiry received"],["application_date","Application received"],
  ["interview_date","Interview held"],["ballot_date","Ballot held"],
  ["initiation_date","Initiation"],["passing_date","Passing"],["raising_date","Raising"],["joining_date","Joined Lodge"]
] as const;
type CandidateDateKey=typeof candidateDates[number][0];
type CandidateType=typeof candidateTypes[number];
type CandidateStage=typeof candidateStages[number];
type CandidateFields={
 full_name:string;candidate_type:CandidateType;stage:CandidateStage;proposer:string|null;seconder:string|null;
 next_action:string|null;next_due:string|null;archived:boolean;
} & Record<CandidateDateKey,string|null>;
type CandidateRow=CandidateFields & {id:string;created_at:string;updated_at:string};
type CandidateDraft=Omit<CandidateFields,"proposer"|"seconder"|"next_action"|"next_due"|CandidateDateKey> &
 Record<"proposer"|"seconder"|"next_action"|"next_due"|CandidateDateKey,string>;
type CandidateDatabase=Omit<Database,"public"> & {public:Omit<Database["public"],"Tables"> & {Tables:Database["public"]["Tables"] & {
 rc_candidate_access:{Row:{user_id:string;office:"assistant_secretary"|"secretary";enabled:boolean;assigned_at:string};Insert:never;Update:never;Relationships:[]};
 rc_pilot_candidates:{Row:CandidateRow;Insert:CandidateFields;Update:Partial<CandidateFields>;Relationships:[]};
}}};
const candidateClient=supabase as unknown as SupabaseClient<CandidateDatabase>;
async function getCandidatePermission():Promise<boolean>{
  const {data,error}=await candidateClient.from("rc_candidate_access").select("office,enabled").eq("enabled",true).maybeSingle();
  if(error)throw Error("Candidate access unavailable");
  return !!data&&(data.office==="assistant_secretary"||data.office==="secretary");
}
async function loadCandidates():Promise<CandidateRow[]>{
 const {data,count,error}=await candidateClient.from("rc_pilot_candidates").select("*",{count:"exact"}).order("full_name").limit(1000);
 if(error||count==null||count!==(data||[]).length)throw Error("Candidate register unavailable");
 return data||[];
}
function emptyCandidate():CandidateDraft{
 return {full_name:"",candidate_type:"Undecided",stage:"Enquiry",proposer:"",seconder:"",next_action:"",next_due:"",archived:false,
 enquiry_date:"",application_date:"",interview_date:"",ballot_date:"",initiation_date:"",passing_date:"",raising_date:"",joining_date:""};
}
function editCandidate(row:CandidateRow):CandidateDraft{
 return {...emptyCandidate(),full_name:row.full_name,candidate_type:row.candidate_type,stage:row.stage,proposer:row.proposer||"",seconder:row.seconder||"",
 next_action:row.next_action||"",next_due:row.next_due||"",archived:row.archived,enquiry_date:row.enquiry_date||"",
 application_date:row.application_date||"",interview_date:row.interview_date||"",ballot_date:row.ballot_date||"",initiation_date:row.initiation_date||"",
 passing_date:row.passing_date||"",raising_date:row.raising_date||"",joining_date:row.joining_date||""};
}
function candidatePayload(draft:CandidateDraft):CandidateFields{
 const d={...draft,full_name:draft.full_name.trim(),proposer:draft.proposer.trim()||null,seconder:draft.seconder.trim()||null,
 next_action:draft.next_action.trim()||null,next_due:draft.next_due||null,
 enquiry_date:draft.enquiry_date||null,application_date:draft.application_date||null,interview_date:draft.interview_date||null,
 ballot_date:draft.ballot_date||null,initiation_date:draft.initiation_date||null,passing_date:draft.passing_date||null,raising_date:draft.raising_date||null,joining_date:draft.joining_date||null};
 if(!d.full_name||d.full_name.length>120)throw Error("Enter a candidate name (up to 120 characters).");
 if(!candidateTypes.includes(d.candidate_type)||!candidateStages.includes(d.stage))throw Error("Choose a valid type and stage.");
 if((d.proposer?.length||0)>120||(d.seconder?.length||0)>120||(d.next_action?.length||0)>200)throw Error("Check the length of the names and next action.");
 const values=[d.next_due,...candidateDates.map(([key])=>d[key])];
 for(const date of values){
   if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw Error("Check all entered dates.");
 }
 if((d.initiation_date&&d.passing_date&&d.passing_date<d.initiation_date)||(d.passing_date&&d.raising_date&&d.raising_date<d.passing_date)||(d.initiation_date&&d.raising_date&&d.raising_date<d.initiation_date))throw Error("Degree dates must be in chronological order.");
 return d;
}
function candidateMatches(r:CandidateRow,query:string,filter:string,stage:string,today:string):boolean{
 return (filter==="All"||(filter==="Archived"?r.archived:!r.archived))&&
 (filter!=="Due"||(r.stage!=="Closed"&&!!r.next_due&&r.next_due<=today))&&
 (stage==="All"||r.stage===stage)&&
 [r.full_name,r.proposer,r.seconder,r.next_action,r.candidate_type].join(" ").toLowerCase().includes(query.trim().toLowerCase());
}


function CandidateTracker({refresh}:{refresh:number}){
 const [data,setData]=useState<Result<CandidateRow[]>>({});
 const [reload,setReload]=useState(0);
 const [filter,setFilter]=useState("Current");
 const [stage,setStage]=useState("All");
 const [query,setQuery]=useState("");
 const [draft,setDraft]=useState<CandidateDraft>(emptyCandidate);
 const [edit,setEdit]=useState<CandidateRow|null>(null);
 const [formOpen,setFormOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{
  let alive=true;setData({});
  void getCandidatePermission().then(allowed=>{if(!allowed)throw Error("Permission unavailable");return loadCandidates();}).then(value=>{if(alive)setData({value});},()=>{if(alive)setData({error:true});});
  return ()=>{alive=false;};
 },[refresh,reload]);
 const today=londonDay(),rows=data.value||[];
 const visible=rows.filter(r=>candidateMatches(r,query,filter,stage,today));
 const current=rows.filter(r=>!r.archived&&r.stage!=="Closed");
 const due=current.filter(r=>r.next_due&&r.next_due<=today);
 const count=(n:number)=>data.error?"Unavailable":data.value?n:"…";
 const control="block w-full border border-slate-300 rounded-md px-3 py-2 mt-1 bg-white text-slate-900";
 const button="rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
 const setField=<K extends keyof CandidateDraft>(k:K,v:CandidateDraft[K])=>setDraft(prev=>({...prev,[k]:v}));
 function start(row:CandidateRow|null){
  setEdit(row);setDraft(row?editCandidate(row):emptyCandidate());setFormOpen(true);setNotice("");setError("");
 }
 function close(){setFormOpen(false);setEdit(null);setDraft(emptyCandidate());setError("");}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy||!data.value)return;
  setNotice("");setError("");
  let payload:CandidateFields;
  try{payload=candidatePayload(draft);}catch(err){setError(err instanceof Error?err.message:"Check the candidate details.");return;}
  setBusy(true);
  try{
   const result=edit?await candidateClient.from("rc_pilot_candidates").update(payload).eq("id",edit.id).eq("updated_at",edit.updated_at).select("id").single():
    await candidateClient.from("rc_pilot_candidates").insert(payload).select("id").single();
   if(result.error||!result.data)throw Error("Save failed");
   close();setNotice(edit?"Candidate updated.":"Candidate added.");setReload(n=>n+1);
  }catch{setError("Could not save. Your access may have changed or another officer may have edited this record. Refresh, review the latest record and retry.");}
  finally{setBusy(false);}
 }
 async function archive(row:CandidateRow){
  if(busy)return;setBusy(true);setError("");setNotice("");
  try{
   const result=await candidateClient.from("rc_pilot_candidates").update({archived:!row.archived}).eq("id",row.id).eq("updated_at",row.updated_at).select("id").single();
   if(result.error||!result.data)throw Error("Update failed");
   if(edit?.id===row.id)close();
   setNotice(row.archived?"Candidate restored to current list.":"Candidate archived.");setReload(n=>n+1);
  }catch{setError("Could not update this record. Refresh and check access before trying again.");}
  finally{setBusy(false);}
 }
 return <>
  <section className={panel}><div className="flex flex-wrap justify-between items-start gap-3"><div><h3 className="text-lg font-semibold text-slate-900">Private candidate register</h3><p className="mt-1 text-sm text-slate-600">Record enquiries, applications, interviews, ballot milestones, joining and degree progression. Access is restricted to separately authorised Lodge secretarial officers.</p></div><button className="rounded-md bg-amber-200 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-amber-300 disabled:opacity-40" disabled={!data.value||busy||formOpen} onClick={()=>start(null)}>Add candidate</button></div><p className="mt-3 text-xs text-slate-500">Record only necessary administrative details. Do not enter ballot votes, reasons for decisions, sensitive personal information or confidential interview notes. This tracker does not make membership decisions or send reminders.</p></section>
  {data.error?<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">Candidate data could not be loaded. Check your access and refresh.</p>:<>
   <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
    <Metric label="Open candidates" value={count(current.length)} hint="Not closed or archived"/>
    <Metric label="Enquiries" value={count(current.filter(r=>r.stage==="Enquiry").length)} hint="Open enquiries"/>
    <Metric label="Actions due" value={count(due.length)} hint="Open records due today or overdue"/>
    <Metric label="Archived records" value={count(rows.filter(r=>r.archived).length)} hint="Retained, not deleted"/>
   </div>
   {formOpen&&<section className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-semibold text-slate-900">{edit?"Edit candidate":"New candidate"}</h3><button disabled={busy} className="text-sm text-slate-800 underline" onClick={close}>Cancel</button></div>
    <form className="mt-4 grid gap-4" onSubmit={save}>
     <fieldset disabled={busy} className="grid gap-4">
      <div className="grid sm:grid-cols-2 gap-3">
       <label className="text-sm font-medium text-slate-800">Candidate name<input required maxLength={120} className={control} value={draft.full_name} onChange={e=>setField("full_name",e.target.value)}/></label>
       <label className="text-sm font-medium text-slate-800">Candidate type<select className={control} value={draft.candidate_type} onChange={e=>setField("candidate_type",e.target.value as CandidateType)}>{candidateTypes.map(v=><option key={v}>{v}</option>)}</select></label>
       <label className="text-sm font-medium text-slate-800">Current stage<select className={control} value={draft.stage} onChange={e=>setField("stage",e.target.value as CandidateStage)}>{candidateStages.map(v=><option key={v}>{v}</option>)}</select></label>
       <label className="text-sm font-medium text-slate-800">Proposer (optional)<input className={control} maxLength={120} value={draft.proposer} onChange={e=>setField("proposer",e.target.value)}/></label>
       <label className="text-sm font-medium text-slate-800">Seconder (optional)<input className={control} maxLength={120} value={draft.seconder} onChange={e=>setField("seconder",e.target.value)}/></label>
      </div>
      <details className="rounded-lg border border-slate-200 p-4"><summary className="cursor-pointer font-semibold text-sm text-slate-900">Milestone dates (optional)</summary><p className="mt-2 text-xs text-slate-500">Enter only confirmed dates. Leave unknown dates empty. Planned work belongs in the next action and due date.</p><div className="mt-3 grid sm:grid-cols-2 xl:grid-cols-4 gap-3">{candidateDates.map(([key,label])=><label key={key} className="text-sm font-medium text-slate-800">{label}<input type="date" className={control} value={draft[key]} onChange={e=>setField(key,e.target.value)}/></label>)}</div></details>
      <div className="grid sm:grid-cols-[2fr_1fr] gap-3"><label className="text-sm font-medium text-slate-800">Next action (optional)<input maxLength={200} className={control} placeholder="e.g. Confirm application received" value={draft.next_action} onChange={e=>setField("next_action",e.target.value)}/></label><label className="text-sm font-medium text-slate-800">Due date (optional)<input type="date" className={control} value={draft.next_due} onChange={e=>setField("next_due",e.target.value)}/></label></div>
     </fieldset>
     <div className="flex flex-wrap gap-2"><button type="submit" className={button} disabled={busy||!data.value}>{busy?"Saving…":edit?"Save changes":"Save candidate"}</button><button type="button" disabled={busy} onClick={close} className="rounded-md border px-4 py-2 text-sm text-slate-800">Cancel</button></div>
    </form>
   </section>}
   {error&&<p role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
   {notice&&<p role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900">{notice}</p>}
   <section className={panel}><h3 className="text-lg font-semibold text-slate-900">Candidates</h3>
    <div className="mt-4 grid sm:grid-cols-3 gap-3">
     <label className="text-sm font-medium text-slate-800">Search<input className={control} placeholder="Name, proposer or action" value={query} onChange={e=>setQuery(e.target.value)}/></label>
     <label className="text-sm font-medium text-slate-800">Show<select className={control} value={filter} onChange={e=>setFilter(e.target.value)}>{["Current","Due","Archived","All"].map(v=><option key={v}>{v}</option>)}</select></label>
     <label className="text-sm font-medium text-slate-800">Stage<select className={control} value={stage} onChange={e=>setStage(e.target.value)}>{["All",...candidateStages].map(v=><option key={v}>{v}</option>)}</select></label>
    </div>
    {!data.value?<p role="status" className="mt-4 text-sm text-slate-600">Loading candidate records…</p>:<>
     <p role="status" className="mt-4 text-sm text-slate-600">{visible.length} of {rows.length} saved records</p>
     {!visible.length?<p className="mt-3 text-sm text-slate-600">{rows.length?"No matching candidate records.":"No candidates added yet. Use Add candidate to begin."}</p>:<div className="overflow-x-auto mt-3"><table className="w-full text-sm text-left"><thead className="bg-slate-100 text-slate-900"><tr>{["Candidate","Stage","Proposer / seconder","Next action","Due","Actions"].map(v=><th key={v} scope="col" className="px-3 py-3">{v}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 text-slate-800">{visible.map(r=><tr key={r.id}><th scope="row" className="px-3 py-3"><span className="font-semibold">{r.full_name}</span><span className="block text-xs font-normal text-slate-500">{r.candidate_type}{r.archived?" · Archived":""}</span></th><td className="px-3 py-3"><span className="inline-block rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800">{r.stage}</span></td><td className="px-3 py-3">{r.proposer||"—"}<br/>{r.seconder||"—"}</td><td className="px-3 py-3">{r.next_action||"—"}</td><td className="px-3 py-3">{r.next_due?dateLabel(r.next_due):"—"}{r.next_due&&r.next_due<today&&!r.archived&&r.stage!=="Closed"&&<span className="block text-xs font-semibold text-amber-900">Overdue</span>}</td><td className="px-3 py-3"><div className="flex flex-wrap gap-2"><button disabled={busy||formOpen} className="rounded-md border px-3 py-2 text-sm text-slate-800 disabled:opacity-40" onClick={()=>start(r)}>Edit</button><button disabled={busy||formOpen} className="rounded-md border px-3 py-2 text-sm text-slate-800 disabled:opacity-40" onClick={()=>void archive(r)}>{r.archived?"Restore":"Archive"}</button></div></td></tr>)}</tbody></table></div>}
     <p className="mt-4 text-xs text-slate-500">Archive removes a record from the current list but does not delete it. Records are kept separately from existing members and website accounts. Candidate administration and retention remain subject to Lodge officer review.</p>
    </>}
   </section>
  </>}
 </>;
}


const installationOffices=["Worshipful Master","Immediate Past Master","Senior Warden","Junior Warden","Treasurer","Secretary","Director of Ceremonies","Almoner","Charity Steward","Mentor","Membership Officer","Chaplain","Senior Deacon","Junior Deacon","Assistant Director of Ceremonies","Assistant Secretary","Assistant Almoner","Organist","Inner Guard","Tyler","Steward"];
type OfficerPlan={installation_year:number;installation_date:string|null;assignments:Record<string,string>;steward_slots:number;created_at:string;updated_at:string};
type OfficerPlanValues=Pick<OfficerPlan,"installation_year"|"installation_date"|"assignments"|"steward_slots">;
type OfficerPlanDatabase=Omit<Database,"public">&{public:Omit<Database["public"],"Tables">&{Tables:Database["public"]["Tables"]&{
 rc_pilot_officer_plans:{Row:OfficerPlan;Insert:OfficerPlanValues;Update:Partial<Omit<OfficerPlanValues,"installation_year">>;Relationships:[]}
}}};
const officerPlanClient=supabase as unknown as SupabaseClient<OfficerPlanDatabase>;
const officeSlot=(office:string,slot:number)=>office+"::"+slot;
type OfficerSlot={office:string;slot:number;key:string;current:RegisterMember|null};
function currentOfficeHolders(rows:RegisterMember[]):Map<string,RegisterMember[]>{
 const groups=new Map<string,RegisterMember[]>();
 for(const r of rows.filter(v=>v.membership_status==="Active")){
  for(const office of reportOffices(r)){const key=office.toLowerCase();groups.set(key,[...(groups.get(key)||[]),r]);}
 }
 for(const list of groups.values())list.sort((a,b)=>a.full_name.localeCompare(b.full_name,"en-GB"));
 return groups;
}
function installationSlots(rows:RegisterMember[],stewardSlots:number,assignments:Record<string,string>):OfficerSlot[]{
 const holders=currentOfficeHolders(rows);
 const offices=[...installationOffices];
 for(const r of rows.filter(r=>r.membership_status==="Active"))for(const name of reportOffices(r))if(!offices.some(v=>v.toLowerCase()===name.toLowerCase()))offices.push(name);
 // Keep saved positions visible even if a later register changes.
 for(const key of Object.keys(assignments)){
  const pos=key.lastIndexOf("::"),name=pos<0?"":key.slice(0,pos);
  if(name&&!offices.includes(name))offices.push(name);
 }
 return offices.flatMap(office=>{
  const current=holders.get(office.toLowerCase())||[];
  const savedSlots=Object.keys(assignments).filter(k=>k.startsWith(office+"::")).map(k=>Number(k.slice(office.length+2))).filter(n=>Number.isInteger(n)&&n>=1&&n<=20);
  const wanted=Math.min(20,Math.max(office==="Steward"?stewardSlots:1,current.length,...savedSlots));
  return Array.from({length:wanted},(_,i)=>({office,slot:i+1,key:officeSlot(office,i+1),current:current[i]||null}));
 });
}
function officerDraftValidation(year:number,date:string,assignments:Record<string,string>,slots:OfficerSlot[],rows:RegisterMember[]):string{
 if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date.slice(0,4)!==String(year)))return "Enter a valid installation date in the selected year.";
 const active=new Set(rows.filter(r=>r.membership_status==="Active").map(r=>r.id));
 const byOffice=new Set<string>();
 for(const slot of slots){
  const member=assignments[slot.key];if(!member)continue;
  if(!active.has(member))return "A proposed officer is not in the active register. Review or clear that assignment.";
  const key=slot.office.toLowerCase()+"::"+member;
  if(byOffice.has(key))return "The same member is selected more than once for "+slot.office+". Please review.";
  byOffice.add(key);
 }
 return "";
}
async function loadOfficerPlan(year:number):Promise<OfficerPlan|null>{
 const {data,error}=await officerPlanClient.from("rc_pilot_officer_plans").select("*").eq("installation_year",year).maybeSingle();
 if(error)throw Error("Plan unavailable");
 if(data&&(!data.assignments||Array.isArray(data.assignments)||typeof data.assignments!=="object"||Object.entries(data.assignments).some(([k,v])=>!/^.{1,150}::(?:[1-9]|1[0-9]|20)$/.test(k)||typeof v!=="string"||!v)))throw Error("Saved plan needs review");
 return data;
}


function OfficerSuccession({register,refresh}:{register:Result<RegisterMember[]>;refresh:number}){
 const currentDay=londonDay();
 const defaultYear=Number(currentDay.slice(0,4))+(currentDay.slice(5,7)==="12"?1:0);
 const [year,setYear]=useState(defaultYear);
 const [saved,setSaved]=useState<OfficerPlan|null>(null);
 const [status,setStatus]=useState<"loading"|"ready"|"error">("loading");
 const [date,setDate]=useState("");
 const [assignments,setAssignments]=useState<Record<string,string>>({});
 const [stewardSlots,setStewardSlots]=useState(6);
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [reload,setReload]=useState(0);
 const rows=register.value||[];
 const active=rows.filter(r=>r.membership_status==="Active").sort((a,b)=>a.full_name.localeCompare(b.full_name,"en-GB"));
 const ready=status==="ready"&&!!register.value&&!register.error;
 const slots=installationSlots(rows,stewardSlots,assignments);
 const assigned=slots.filter(s=>!!assignments[s.key]);
 const multiples=active.filter(r=>assigned.filter(s=>assignments[s.key]===r.id).length>1);
 const validation=officerDraftValidation(year,date,assignments,slots,rows);
 const controls="w-full min-w-[185px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
 const button="rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
 useEffect(()=>{
  let live=true;setStatus("loading");setSaved(null);setDirty(false);setError("");setNotice("");
  void loadOfficerPlan(year).then(p=>{if(!live)return;setSaved(p);setDate(p?.installation_date||"");setAssignments(p?.assignments||{});setStewardSlots(p?.steward_slots??6);setStatus("ready");},()=>{if(live)setStatus("error");});
  return ()=>{live=false;};
 },[year,refresh,reload]);
 function changed(){setDirty(true);setError("");setNotice("");}
 function choose(key:string,id:string){setAssignments(prev=>{const next={...prev};if(id)next[key]=id;else delete next[key];return next;});changed();}
 function copyCurrent(){
  if(!ready||assigned.length)return;
  const copied:Record<string,string>={};
  slots.forEach(s=>{if(s.current)copied[s.key]=s.current.id;});
  setAssignments(copied);changed();
 }
 function discard(){setReload(n=>n+1);}
 async function save(){
  if(!ready||busy||!dirty)return;
  if(validation){setError(validation);return;}
  setBusy(true);setError("");setNotice("");
  const values={installation_date:date||null,assignments,steward_slots:stewardSlots};
  try{
   const result=saved?await officerPlanClient.from("rc_pilot_officer_plans").update(values).eq("installation_year",year).eq("updated_at",saved.updated_at).select("*").single():
    await officerPlanClient.from("rc_pilot_officer_plans").insert({installation_year:year,...values}).select("*").single();
   if(result.error||!result.data)throw Error("Save failed");
   setSaved(result.data);setDirty(false);setNotice("Installation draft saved.");
  }catch{setError("Could not save. Check access; another officer may have saved this year’s plan. Reload the saved plan before making further changes.");}
  finally{setBusy(false);}
 }
 function exportDraft(){
  if(!ready||validation)return;
  downloadReport([["DRAFT – proposed installation plan",String(year),date||"Date not confirmed"],
  ["Office","Slot","Current recorded officer","Proposed officer"],
  ...slots.map(s=>[s.office,s.slot,s.current?.full_name||"Not recorded",rows.find(r=>r.id===assignments[s.key])?.full_name||"Not planned"])],"radlett-installation-draft-"+year+".csv");
 }
 const currentStewards=(currentOfficeHolders(rows).get("steward")||[]).length;
 const minimumStewards=Math.max(currentStewards,...Object.keys(assignments).filter(k=>k.startsWith("Steward::")).map(k=>Number(k.slice(9))).filter(Number.isFinite),0);
 return <>
  <section className={panel}><div className="flex flex-wrap justify-between gap-3 items-start"><div><h3 className="text-lg font-semibold text-slate-900">Annual installation plan</h3><p className="mt-1 text-sm text-slate-600">Compare the officers recorded in the December 2026 Lodge register with the proposed officers for a future installation. All proposals are drafts, not appointments or elections.</p></div><button className={button} disabled={!ready||!!validation} onClick={exportDraft}>Export draft CSV</button></div>
   <div className="mt-4 grid sm:grid-cols-2 gap-3">
    <label className="text-sm font-medium text-slate-800">Installation year<select className={controls+" block mt-1"} value={year} disabled={dirty||busy} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:81},(_,i)=>2020+i).map(y=><option key={y}>{y}</option>)}</select></label>
    <label className="text-sm font-medium text-slate-800">Installation date (optional)<input type="date" min={year+"-01-01"} max={year+"-12-31"} className={controls+" block mt-1"} value={date} disabled={!ready||busy} onChange={e=>{setDate(e.target.value);changed();}}/></label>
   </div>
   <div className="mt-4 flex flex-wrap items-center gap-2"><button className="rounded-md bg-amber-200 text-slate-900 px-4 py-3 text-sm font-semibold hover:bg-amber-300 disabled:opacity-40" disabled={!ready||busy||!dirty||!!validation} onClick={()=>void save()}>{busy?"Saving…":"Save draft"}</button>
    <button className="rounded-md border px-4 py-2 text-sm text-slate-800 disabled:opacity-40" disabled={!dirty||busy} onClick={discard}>Discard unsaved changes</button>
    <button className="rounded-md border px-4 py-2 text-sm text-slate-800 disabled:opacity-40" disabled={!ready||busy||assigned.length>0} onClick={copyCurrent}>Copy current officers as starting point</button>
    <span role="status" className="text-xs text-slate-600">{dirty?"Unsaved changes · save before leaving or changing year":status==="error"?"Saved plan unavailable":status==="loading"?"Loading saved draft…":saved?"Saved draft for "+year:"New draft – not saved"}</span>
   </div>
   {error&&<p role="alert" className="mt-3 text-sm text-amber-900">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}{dirty&&validation&&<p role="alert" className="mt-3 text-sm text-amber-900">{validation}</p>}
  </section>
  {status==="error"||register.error?<p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">The register or saved plan could not be loaded. Refresh to retry.</p>:!ready?<p className={panel}>Loading the officer register…</p>:<>
   <div className="grid sm:grid-cols-3 gap-3">
    <Metric label="Planning positions" value={slots.length} hint="Includes optional offices"/>
    <Metric label="Proposed positions" value={assigned.length} hint="Draft assignments only"/>
    <Metric label="Not yet planned" value={slots.length-assigned.length} hint="Not a vacancy assessment"/>
   </div>
   <section className={panel}><div className="flex flex-wrap justify-between gap-3 items-center"><div><h3 className="text-lg font-semibold text-slate-900">Officer succession</h3><p className="mt-1 text-sm text-slate-600">Select proposed officers from the active register. No names are selected automatically.</p></div><label className="text-sm text-slate-800">Steward planning positions<select value={Math.max(stewardSlots,minimumStewards)} disabled={busy} className="ml-2 border rounded-md px-2 py-2 bg-white text-slate-900" onChange={e=>{setStewardSlots(Number(e.target.value));changed();}}>{Array.from({length:21},(_,i)=>i).filter(n=>n>=minimumStewards).map(n=><option key={n}>{n}</option>)}</select></label></div>
    {multiples.length>0&&<p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Review members proposed for multiple offices: {multiples.map(r=>r.full_name).join(", ")}. Multiple office assignments are not automatically prohibited.</p>}
    <div className="mt-4 overflow-x-auto"><table className="w-full text-sm text-left"><thead className="bg-slate-100 text-slate-900"><tr>{["Office","Current recorded officer","Proposed officer","Plan status"].map(v=><th key={v} scope="col" className="px-3 py-3">{v}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 text-slate-800">{slots.map(s=>{
     const id=assignments[s.key]||"",person=active.find(r=>r.id===id),same=!!id&&id===s.current?.id;
     const label=s.office==="Steward"||slots.filter(v=>v.office===s.office).length>1?s.office+" "+s.slot:s.office;
     return <tr key={s.key}><th scope="row" className="px-3 py-3 font-semibold">{label}</th><td className="px-3 py-3">{s.current?.full_name||"Not recorded"}</td><td className="px-3 py-3"><select aria-label={"Proposed "+label} className={controls} value={id} disabled={busy} onChange={e=>choose(s.key,e.target.value)}><option value="">Not planned</option>{id&&!person&&<option value={id}>Unavailable member – review</option>}{active.map(r=><option key={r.id} value={r.id}>{r.full_name}</option>)}</select></td><td className="px-3 py-3 text-xs">{id&&!person?"Review":!id?"Not planned":same?"Proposed to continue":"Proposed change"}</td></tr>;
    })}</tbody></table></div>
    <p className="mt-4 text-xs text-slate-500">The current register is a historical snapshot, not a definitive officer roll. Optional positions with no recorded holder are not necessarily vacancies. The Steward rows are planning positions, not official precedence. Saving or exporting a draft never changes current office records, the website, or access permissions.</p>
   </section>
  </>}
 </>;
}


const formTemplates=["Member details","Meeting attendance","Officer and ritual availability","General questionnaire"] as const;
type FormTemplate=typeof formTemplates[number];
type MemberQuestionKind="short"|"long"|"choice";
type MemberQuestion={id:string;label:string;kind:MemberQuestionKind;required:boolean;options:string[]};
type MemberFormFields={template:FormTemplate;title:string;instructions:string;due_date:string|null;questions:MemberQuestion[];archived:boolean};
type MemberFormRow=MemberFormFields&{id:string;created_at:string;updated_at:string};
type FormInvite={id:string;draft_id:string;draft_version:string;recipient_id:string;title:string;instructions:string;due_date:string|null;questions:MemberQuestion[];published_at:string;closed:boolean};
type FormResponse={invite_id:string;recipient_id:string;answers:Record<string,string>;submitted_at:string};
type FormRecipient={user_id:string;full_name:string;status:string;needs_password_reset:boolean|null};
type MemberFormDatabase=Omit<Database,"public">&{public:Omit<Database["public"],"Tables">&{Tables:Database["public"]["Tables"]&{
 rc_pilot_form_drafts:{Row:MemberFormRow;Insert:MemberFormFields;Update:Partial<MemberFormFields>;Relationships:[]};
 rc_pilot_form_invites:{Row:FormInvite;Insert:Pick<FormInvite,'draft_id'|'draft_version'|'recipient_id'>;Update:Pick<FormInvite,'closed'>;Relationships:[]};
 rc_pilot_form_responses:{Row:FormResponse;Insert:Pick<FormResponse,'invite_id'|'answers'>;Update:never;Relationships:[]}
}}};
const formClient=supabase as unknown as SupabaseClient<MemberFormDatabase>;
function formQuestion(id:string,label:string,kind:MemberQuestionKind,required:boolean,options:string[]=[]):MemberQuestion{return {id,label,kind,required,options};}
function formFromTemplate(template:FormTemplate):MemberFormFields{
 if(template==="Member details")return {template,title:"Annual member details check",instructions:"Please confirm whether the Lodge needs to update any of your contact details. Any requested changes will be reviewed by the Secretary.",due_date:null,archived:false,questions:[
 formQuestion("q1","Are your details unchanged?","choice",true,["Yes, no changes","No, please update my details"]),
 formQuestion("q2","Preferred contact email (if changed)","short",false),
 formQuestion("q3","Preferred telephone number (if changed)","short",false)
 ]};
 if(template==="Meeting attendance")return {template,title:"Lodge meeting attendance and apologies",instructions:"Please let us know whether you expect to attend the meeting. Dining arrangements are handled separately through the existing Table Plan Generator.",due_date:null,archived:false,questions:[
 formQuestion("q1","Your meeting attendance","choice",true,["Attending","Apologies","Not yet sure"]),
 formQuestion("q2","Any additional information for the Secretary","long",false)
 ]};
 if(template==="Officer and ritual availability")return {template,title:"Officer and ritual availability",instructions:"Please indicate whether you would be willing to undertake an office or a piece of ritual in the coming Masonic year. This is an expression of availability, not an appointment.",due_date:null,archived:false,questions:[
 formQuestion("q1","Would you be willing to take on an office or ritual?","choice",true,["Yes","Not at present","Would like to discuss"]),
 formQuestion("q2","Office or ritual work you would be interested in","long",false),
 formQuestion("q3","Any availability restrictions","short",false)
 ]};
 return {template,title:"Lodge questionnaire",instructions:"Please share your views with the Lodge Secretary.",due_date:null,archived:false,questions:[formQuestion("q1","What would you like us to know?","long",true)]};
}
function validatedForm(form:MemberFormFields):MemberFormFields{
 const title=form.title.trim(),instructions=form.instructions.trim();
 if(!formTemplates.includes(form.template)||!title||title.length>120||instructions.length>1200)throw Error("Enter a form title (up to 120 characters) and check the instructions.");
 if(form.due_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(form.due_date)||!Number.isFinite(Date.parse(form.due_date))||new Date(form.due_date).toISOString().slice(0,10)!==form.due_date))throw Error("Choose a valid closing date.");
 if(!Array.isArray(form.questions)||form.questions.length<1||form.questions.length>12)throw Error("Use between 1 and 12 questions.");
 const ids=new Set<string>();
 const questions=form.questions.map((q,i)=>{
  const label=q.label.trim();
  if(!q.id||ids.has(q.id)||!label||label.length>160||!["short","long","choice"].includes(q.kind)||typeof q.required!=="boolean")throw Error("Check question "+(i+1)+".");
  ids.add(q.id);
  const options=q.kind==="choice"?q.options.map(v=>v.trim()).filter(Boolean):[];
  if(q.kind==="choice"&&(options.length<2||options.length>8||options.some(v=>v.length>100)||new Set(options.map(v=>v.toLowerCase())).size!==options.length))throw Error("Question "+(i+1)+" needs 2 to 8 distinct options (up to 100 characters each).");
  return {id:q.id,label,kind:q.kind,required:q.required,options};
 });
 return {...form,title,instructions,questions};
}
function previewComplete(questions:MemberQuestion[],answers:Record<string,string>):boolean{
 return questions.every(q=>{
  const answer=(answers[q.id]||"").trim();
  return (!q.required||!!answer)&&(q.kind!=="choice"||!answer||q.options.map(v=>v.trim()).includes(answer));
 });
}
async function loadFormDrafts():Promise<MemberFormRow[]>{
 const {data,count,error}=await formClient.from("rc_pilot_form_drafts").select("*",{count:"exact"}).order("updated_at",{ascending:false}).limit(1000);
 if(error||count==null||count!==(data||[]).length)throw Error("Drafts unavailable");
 for(const row of data||[])validatedForm(row);
 return data||[];
}


function MemberFormPreview({form}:{form:MemberFormFields}){
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [complete,setComplete]=useState(false);
 const [notice,setNotice]=useState("");
 const input="block w-full border border-slate-300 rounded-md bg-white text-slate-900 px-3 py-2 mt-1";
 const update=(id:string,value:string)=>{setAnswers(prev=>({...prev,[id]:value}));setComplete(false);setNotice("");};
 function submit(e:React.FormEvent){
  e.preventDefault();if(!previewComplete(form.questions,answers)){setNotice("Please answer all required questions.");return;}
  setComplete(true);setNotice("Preview completed successfully. No response has been sent or saved.");
 }
 return <section className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
  <div style={{background:ink}} className="px-5 py-5 text-white"><p className="text-xs text-amber-200 uppercase tracking-wider">Radlett Lodge No. 6652</p><h3 className="mt-2 text-xl font-semibold text-white">Members' Area · Form preview</h3><p className="mt-1 text-xs text-slate-200">Test mode — use fictional answers only.</p></div>
  <div className="p-5">
   <h4 className="text-xl font-semibold text-slate-900">{form.title.trim()||"Untitled form"}</h4>
   {form.instructions&&<p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap">{form.instructions}</p>}
   {form.due_date&&<p className="mt-3 text-sm font-medium text-slate-700">Reply by {dateLabel(form.due_date)}</p>}
   <form className="mt-5 space-y-5" onSubmit={submit}>
    {form.questions.map((q,i)=><fieldset key={q.id} className="min-w-0"><legend className="text-sm font-semibold text-slate-900">{q.label.trim()||"Question "+(i+1)} {q.required&&<span className="text-amber-800">*</span>}</legend>
     {q.kind==="choice"?<div className="mt-2 space-y-2">{q.options.map(v=>v.trim()).filter(Boolean).map((v,j)=><label className="flex items-start gap-2 rounded-md border border-slate-200 px-3 py-2.5 text-sm text-slate-800" key={j}><input className="mt-0.5" type="radio" name={"preview-"+q.id} value={v} checked={answers[q.id]===v} required={q.required} onChange={()=>update(q.id,v)}/>{v}</label>)}{!q.options.filter(v=>v.trim()).length&&<p className="text-xs text-slate-500">Add answer options in the builder.</p>}</div>:q.kind==="long"?<textarea aria-label={q.label||"Answer"} rows={3} className={input} value={answers[q.id]||""} maxLength={1000} required={q.required} onChange={e=>update(q.id,e.target.value)}/>:<input aria-label={q.label||"Answer"} className={input} value={answers[q.id]||""} maxLength={160} required={q.required} onChange={e=>update(q.id,e.target.value)}/>}
    </fieldset>)}
    <div className="flex flex-wrap gap-2"><button type="submit" className="rounded-md bg-amber-200 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-amber-300">Test submit</button><button type="button" className="rounded-md border px-3 py-2 text-sm text-slate-800" onClick={()=>{setAnswers({});setNotice("");setComplete(false);}}>Clear answers</button></div>
   </form>
   {notice&&<p role="status" className={"mt-4 rounded-md border p-3 text-sm "+(complete?"bg-green-50 border-green-200 text-green-900":"bg-amber-50 border-amber-200 text-amber-900")}>{notice}</p>}
   <p className="mt-4 text-xs text-slate-500">This is a practice preview. Nothing from this preview is published or retained.</p>
  </div>
 </section>;
}

const formAction="rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
const formInput="block w-full rounded-md border border-slate-300 bg-white text-slate-900 px-3 py-2 mt-1";
function inviteStatus(invite:FormInvite,response?:FormResponse){
 return response?"Replied":invite.closed?"Closed":invite.due_date&&invite.due_date<londonDay()?"Deadline passed":"Awaiting reply";
}
async function formInboxData(id?:string){
 let iq=formClient.from("rc_pilot_form_invites").select("*",{count:"exact"}).order("published_at",{ascending:false}).limit(1000);
 let rq=formClient.from("rc_pilot_form_responses").select("*",{count:"exact"}).limit(1000);
 if(id){iq=iq.eq("recipient_id",id);rq=rq.eq("recipient_id",id);}
 const [i,r]=await Promise.all([iq,rq]);
 if(i.error||r.error||i.count!==(i.data||[]).length||r.count!==(r.data||[]).length)throw Error("Forms unavailable");
 return {invites:i.data||[],responses:r.data||[]};
}
function FormReply({invite,response,onSent}:{invite:FormInvite;response?:FormResponse;onSent:()=>void}){
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
 const closed=invite.closed||!!(invite.due_date&&invite.due_date<londonDay());
 const values=response?.answers||answers;
 const update=(id:string,value:string)=>{setAnswers(prev=>({...prev,[id]:value}));setNotice("");};
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy||closed||response)return;
  if(!previewComplete(invite.questions,answers)){setNotice("Please complete every required question.");return;}
  setBusy(true);setNotice("");
  try{
   const cleaned=Object.fromEntries(invite.questions.map(q=>[q.id,(answers[q.id]||"").trim()]));
   const {error}=await formClient.from("rc_pilot_form_responses").insert({invite_id:invite.id,answers:cleaned});
   if(error)throw Error("Submission failed");
   onSent();
  }catch{setNotice("Your reply could not be saved. The form may have closed or already been answered. Refresh before trying again.");}
  finally{setBusy(false);}
 }
 return <article className="rounded-lg border border-slate-200 p-4">
 <div className="flex flex-wrap justify-between gap-2"><h4 className="text-lg font-semibold text-slate-900">{invite.title}</h4><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-900">{inviteStatus(invite,response)}</span></div>
 {invite.instructions&&<p className="mt-2 text-sm whitespace-pre-wrap text-slate-700">{invite.instructions}</p>}
 {invite.due_date&&<p className="mt-2 text-sm text-slate-700">Reply by {dateLabel(invite.due_date)}</p>}
 {response?<div className="mt-4 space-y-2"><p className="text-sm font-semibold text-green-800">Your reply has been received.</p>{invite.questions.map(q=><div key={q.id} className="text-sm text-slate-800"><strong>{q.label}</strong><p className="whitespace-pre-wrap break-words">{values[q.id]||"No answer"}</p></div>)}</div>:closed?<p className="mt-3 text-sm text-slate-700">This form is no longer accepting replies.</p>:<form className="mt-4 space-y-4" onSubmit={submit}>
 {invite.questions.map(q=><fieldset disabled={busy} key={q.id}><legend className="text-sm font-semibold text-slate-900">{q.label}{q.required?" *":""}</legend>
 {q.kind==="choice"?<div className="mt-2 space-y-2">{q.options.map(v=><label key={v} className="flex items-center gap-2 text-sm text-slate-800"><input type="radio" name={invite.id+q.id} required={q.required} checked={values[q.id]===v} onChange={()=>update(q.id,v)}/>{v}</label>)}</div>:q.kind==="long"?<textarea className={formInput} rows={3} aria-label={q.label} maxLength={1000} required={q.required} value={values[q.id]||""} onChange={e=>update(q.id,e.target.value)}/>:<input className={formInput} aria-label={q.label} maxLength={160} required={q.required} value={values[q.id]||""} onChange={e=>update(q.id,e.target.value)}/>}
 </fieldset>)}
 <p className="text-xs text-slate-600">Your named reply will be available to authorised Lodge officers. You can submit once; contact the Secretary if you need to correct it.</p>
 <button disabled={busy} className={formAction} type="submit">{busy?"Submitting…":"Submit reply"}</button>
 {notice&&<p role="alert" className="text-sm text-amber-900">{notice}</p>}
 </form>}
 </article>;
}
export function MemberFormsInbox(){
 const {user,profile,loading,needsPasswordReset}=useAuth();
 const id=!loading&&!needsPasswordReset&&profile?.status==="active"?user?.id:undefined;
 const [data,setData]=useState<Result<{invites:FormInvite[];responses:FormResponse[]}>>({});
 const [reload,setReload]=useState(0);
 const [owner,setOwner]=useState("");
 useEffect(()=>{let live=true;setData({});setOwner("");if(id)void formInboxData(id).then(value=>{if(live){setData({value});setOwner(id);}},()=>{if(live){setData({error:true});setOwner(id);}});return()=>{live=false;};},[id,reload]);
 if(!id||owner!==id||(!data.error&&!data.value?.invites.length))return null;
 const byId=new Map(data.value?.responses.map(r=>[r.invite_id,r]));
 return <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex justify-between items-center gap-3"><h3 className="text-xl font-semibold text-slate-900">Forms for you</h3><button className="rounded-md border px-3 py-2 text-sm text-slate-800" onClick={()=>setReload(v=>v+1)}>Refresh</button></div>
 {data.error?<p role="alert" className="mt-3 text-sm text-amber-900">Your forms could not be loaded. Refresh to retry.</p>:<div className="mt-4 space-y-4">{data.value?.invites.map(invite=><FormReply key={invite.id} invite={invite} response={byId.get(invite.id)} onSent={()=>setReload(v=>v+1)}/>)}</div>}</section>;
}
function FormPublishing({drafts,refresh,dirty}:{drafts:MemberFormRow[];refresh:number;dirty:boolean}){
 const [data,setData]=useState<Result<{invites:FormInvite[];responses:FormResponse[];recipients:FormRecipient[]}>>({});
 const [reload,setReload]=useState(0);const [draftId,setDraftId]=useState("");
 const [selected,setSelected]=useState<string[]>([]);const [confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [error,setError]=useState("");
 const [group,setGroup]=useState("");
 useEffect(()=>{let live=true;setData({});void Promise.all([formInboxData(),formClient.from("member_profiles").select("user_id,full_name,status,needs_password_reset",{count:"exact"}).eq("status","active").order("full_name").limit(1000)]).then(([forms,m])=>{
  if(m.error||m.count!==(m.data||[]).length)throw Error("Recipients unavailable");
  const unique=new Map<string,FormRecipient>();for(const row of m.data||[]){if(row.user_id&&!row.needs_password_reset)unique.set(row.user_id,{...row,user_id:row.user_id,full_name:row.full_name||"Unnamed account"});}
  if(live)setData({value:{...forms,recipients:[...unique.values()]}});
 }).catch(()=>{if(live)setData({error:true});});return()=>{live=false;};},[refresh,reload]);
 const draft=drafts.find(r=>r.id===draftId&&!r.archived);
 useEffect(()=>{setConfirmed(false);setSelected([]);},[draft?.id,draft?.updated_at]);
 const all=data.value;const invites=all?.invites||[];const responses=new Map(all?.responses.map(r=>[r.invite_id,r]));
 const recipients=all?.recipients||[];const names=new Map(recipients.map(r=>[r.user_id,r.full_name]));
 const already=new Set(invites.filter(i=>i.draft_id===draft?.id&&i.draft_version===draft?.updated_at).map(i=>i.recipient_id));
 const eligible=selected.filter(id=>recipients.some(r=>r.user_id===id)&&!already.has(id));
 const groups=new Map<string,FormInvite[]>();for(const i of invites){const key=i.draft_id+"|"+i.draft_version;groups.set(key,[...(groups.get(key)||[]),i]);}
 const shown=groups.get(group)||[];
 async function publish(){
  if(!draft||!confirmed||dirty||!all||busy||!eligible.length)return;
  if(draft.due_date&&draft.due_date<londonDay()){setError("Choose a future or current closing date before publishing.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   validatedForm(draft);
   const {error}=await formClient.from("rc_pilot_form_invites").insert(eligible.map(recipient_id=>({draft_id:draft.id,draft_version:draft.updated_at,recipient_id})));
   if(error)throw Error("Publish failed");
   setNotice("Published to "+eligible.length+" selected account(s). No email was sent.");setSelected([]);setConfirmed(false);setGroup(draft.id+"|"+draft.updated_at);setReload(v=>v+1);
  }catch{setError("Could not publish. Refresh and check the saved draft and selected recipients.");}finally{setBusy(false);}
 }
 async function close(invite:FormInvite){
  if(busy)return;setBusy(true);setNotice("");setError("");
  try{const {error,data}=await formClient.from("rc_pilot_form_invites").update({closed:true}).eq("id",invite.id).eq("closed",false).select("id").single();if(error||!data)throw Error("Close failed");setNotice("Form closed for this recipient.");setReload(v=>v+1);}catch{setError("Could not close the form. Refresh and retry.");}finally{setBusy(false);}
 }
 function exportReplies(){
  if(!shown.length)return;
  downloadReport([["Recipient","Status","Submitted at",...shown[0].questions.map(q=>q.label)],...shown.map(i=>{const r=responses.get(i.id);return [names.get(i.recipient_id)||"Account "+i.recipient_id,inviteStatus(i,r),r?.submitted_at||"",...i.questions.map(q=>r?.answers[q.id]||"")];})],"radlett-form-responses.csv");
 }
 return <section className={panel}><h3 className="text-lg font-semibold text-slate-900">Publish &amp; collect replies</h3>
 <p className="mt-1 text-sm text-slate-700">Choose a saved draft and individual active website accounts. The saved version is copied to each selected member’s private Members’ Area. Editing the draft later will not alter published questions. No emails are sent.</p>
 {data.error?<p role="alert" className="mt-4 text-sm text-amber-900">Publishing and replies unavailable. Refresh to retry.</p>:!all?<p className="mt-4 text-sm text-slate-600">Loading publishing tools…</p>:<>
 <div className="mt-4 grid sm:grid-cols-3 gap-3"><Metric label="Published versions" value={groups.size} hint="Saved snapshots"/><Metric label="Assigned forms" value={invites.length} hint="Individual recipients"/><Metric label="Replies" value={responses.size} hint="Named submissions"/></div>
 <div className="mt-5 grid lg:grid-cols-2 gap-5">
 <div><label className="text-sm font-semibold text-slate-900">Saved draft<select disabled={busy||dirty} className={formInput} value={draftId} onChange={e=>{setDraftId(e.target.value);setSelected([]);setConfirmed(false);}}><option value="">Choose a draft</option>{drafts.filter(d=>!d.archived).map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
 {draft&&<><p className="mt-3 text-sm font-medium text-slate-900">Select recipients ({eligible.length})</p><div className="mt-2 max-h-64 overflow-auto rounded-md border border-slate-200 p-2 space-y-1">{recipients.map(r=><label key={r.user_id} className="flex gap-2 items-center p-2 text-sm text-slate-800"><input type="checkbox" disabled={busy||dirty||already.has(r.user_id)} checked={already.has(r.user_id)||selected.includes(r.user_id)} onChange={e=>{setSelected(prev=>e.target.checked?[...prev,r.user_id]:prev.filter(id=>id!==r.user_id));setConfirmed(false);}}/>{r.full_name}{already.has(r.user_id)&&<span className="text-xs text-slate-500">Already assigned</span>}</label>)}</div>
 <label className="mt-3 flex gap-2 text-sm text-slate-800"><input type="checkbox" disabled={!eligible.length||busy||dirty} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have reviewed this draft and selected recipients and want to publish it to their Members’ Area.</label><button className={formAction+" mt-3"} disabled={!confirmed||!eligible.length||busy||dirty} onClick={()=>void publish()}>Publish to {eligible.length} selected account(s)</button></>}
 {dirty&&<p className="mt-2 text-xs text-amber-900">Save or discard edits before publishing.</p>}
 </div>
 <div><h4 className="font-semibold text-slate-900">Response tracker</h4><select aria-label="Published form" className={formInput} value={group} onChange={e=>setGroup(e.target.value)}><option value="">Choose a published version</option>{Array.from(groups.entries()).map(([key,list])=><option key={key} value={key}>{list[0].title} · {new Date(list[0].published_at).toLocaleString("en-GB",{timeZone:"Europe/London"})}</option>)}</select>
 {shown.length>0&&<><p className="mt-3 text-sm text-slate-700">{shown.filter(i=>responses.has(i.id)).length} of {shown.length} replied.</p><div className="mt-2 space-y-2">{shown[0].questions.filter(q=>q.kind==="choice").map(q=><div key={q.id} className="rounded-md border p-3 text-sm text-slate-800"><strong>{q.label}</strong>{q.options.map(v=><div key={v} className="flex justify-between"><span>{v}</span><span>{shown.filter(i=>responses.get(i.id)?.answers[q.id]===v).length}</span></div>)}</div>)}</div><button className={formAction+" mt-3"} onClick={exportReplies}>Export responses CSV</button><div className="mt-3 space-y-2">{shown.map(i=><details key={i.id} className="rounded-md border p-3 text-sm text-slate-800"><summary className="cursor-pointer font-medium">{names.get(i.recipient_id)||"Account "+i.recipient_id} · {inviteStatus(i,responses.get(i.id))}</summary>{responses.has(i.id)?i.questions.map(q=><div key={q.id} className="mt-2"><strong>{q.label}</strong><p className="whitespace-pre-wrap break-words">{responses.get(i.id)?.answers[q.id]||"No answer"}</p></div>):<p className="mt-2 text-slate-600">No reply recorded.</p>}{!i.closed&&!responses.has(i.id)&&<button disabled={busy} className="mt-3 rounded-md border px-3 py-2 text-sm" onClick={()=>void close(i)}>Close for this recipient</button>}</details>)}</div></>}
 </div></div>
 </>}
 {notice&&<p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}{error&&<p role="alert" className="mt-3 text-sm text-amber-900">{error}</p>}
 <p className="mt-4 text-xs text-slate-600">Responses are for review only. No automatic changes to membership, dining, or accounts.</p>
 </section>;
}

function MemberForms({refresh}:{refresh:number}){
 const [data,setData]=useState<Result<MemberFormRow[]>>({});
 const [reload,setReload]=useState(0);
 const [form,setForm]=useState<MemberFormFields>(()=>formFromTemplate("Meeting attendance"));
 const [template,setTemplate]=useState<FormTemplate>("Meeting attendance");
 const [editing,setEditing]=useState<MemberFormRow|null>(null);
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 const [filter,setFilter]=useState("Current");
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 useEffect(()=>{let live=true;setData({});void loadFormDrafts().then(value=>{if(live)setData({value});},()=>{if(live)setData({error:true});});return ()=>{live=false;};},[refresh,reload]);
 const rows=data.value||[];
 const visible=rows.filter(r=>filter==="All"||(filter==="Archived"?r.archived:!r.archived));
 const input="block w-full rounded-md border border-slate-300 bg-white text-slate-900 px-3 py-2 mt-1";
 const button="rounded-md bg-slate-800 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
 const update=<K extends keyof MemberFormFields>(key:K,value:MemberFormFields[K])=>{setForm(prev=>({...prev,[key]:value}));setDirty(true);setNotice("");setError("");};
 function updateQuestion(index:number,change:Partial<MemberQuestion>){update("questions",form.questions.map((q,i)=>i===index?{...q,...change}:q));}
 function start(){
  setEditing(null);setForm(formFromTemplate(template));setDirty(true);setNotice("");setError("");
 }
 function open(row:MemberFormRow){setEditing(row);setForm(validatedForm(row));setTemplate(row.template);setDirty(false);setNotice("");setError("");}
 async function save(){
  if(busy||!data.value)return;
  let next:MemberFormFields;
  try{const checked=validatedForm(form);next={template:checked.template,title:checked.title,instructions:checked.instructions,due_date:checked.due_date,questions:checked.questions,archived:checked.archived};}catch(e){setError(e instanceof Error?e.message:"Check the form details.");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const result=editing?await formClient.from("rc_pilot_form_drafts").update(next).eq("id",editing.id).eq("updated_at",editing.updated_at).select("*").single():
    await formClient.from("rc_pilot_form_drafts").insert(next).select("*").single();
   if(result.error||!result.data)throw Error("Save failed");
   setEditing(result.data);setForm(next);setDirty(false);setNotice("Private draft saved. It has not been published.");setReload(v=>v+1);
  }catch{setError("Could not save. Your access may have changed or another officer may have edited the draft. Refresh and review the latest version.");}
  finally{setBusy(false);}
 }
 async function archive(row:MemberFormRow){
  if(busy||dirty)return;setBusy(true);setError("");setNotice("");
  try{
   const result=await formClient.from("rc_pilot_form_drafts").update({archived:!row.archived}).eq("id",row.id).eq("updated_at",row.updated_at).select("*").single();
   if(result.error||!result.data)throw Error("Update failed");
   if(editing?.id===row.id){setEditing(result.data);setForm(validatedForm(result.data));}
   setNotice(row.archived?"Draft restored.":"Draft archived.");setReload(v=>v+1);
  }catch{setError("Could not update the draft. Refresh and retry.");}
  finally{setBusy(false);}
 }
 return <>
  <section className={panel}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-semibold text-slate-900">Member Forms</h3><p className="mt-1 text-sm text-slate-600">Prepare questionnaires, attendance requests and member detail checks. Prepare private drafts, publish to selected Members’ Area accounts and track replies.</p></div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Private pilot</span></div>
    <div className="mt-4 grid sm:grid-cols-3 gap-3"><Metric label="Current drafts" value={data.error?"Unavailable":data.value?rows.filter(r=>!r.archived).length:"…"} hint="Private forms ready for review"/><Metric label="Publishing" value="Selected accounts" hint="Nothing publishes automatically"/><Metric label="Practice replies" value="Not retained" hint="Preview answers are never stored"/></div>
  </section>
  <section className={panel}><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium text-slate-800 flex-1 min-w-[200px]">Choose a template<select className={input} value={template} disabled={busy} onChange={e=>setTemplate(e.target.value as FormTemplate)}>{formTemplates.map(t=><option key={t}>{t}</option>)}</select></label><button className={button} disabled={busy||dirty} onClick={start}>Start new draft</button></div><p className="mt-2 text-xs text-slate-500">{dirty?"Save or discard unsaved changes before opening another draft.":"Select a template to start a new form. You can change every question."}</p></section>
  {data.error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Saved drafts could not be loaded. You can preview the template, but saving is unavailable until you refresh.</p>}
  <div className="grid xl:grid-cols-2 gap-4 items-start">
   <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-semibold text-slate-900">{editing?"Edit saved draft":"Form builder"}</h3><span className="text-xs text-slate-500">{dirty?"Unsaved changes":editing?"Saved draft":"Template preview"}</span></div>
    <fieldset className="mt-4 space-y-4" disabled={busy}>
     <label className="block text-sm font-medium text-slate-800">Form title<input className={input} maxLength={120} value={form.title} onChange={e=>update("title",e.target.value)}/></label>
     <label className="block text-sm font-medium text-slate-800">Instructions<textarea className={input} maxLength={1200} rows={3} value={form.instructions} onChange={e=>update("instructions",e.target.value)}/></label>
     <label className="block text-sm font-medium text-slate-800">Reply deadline (optional)<input type="date" className={input} value={form.due_date||""} onChange={e=>update("due_date",e.target.value||null)}/></label>
     <div className="space-y-3">{form.questions.map((q,i)=><div key={q.id} className="rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap justify-between items-center gap-2"><h4 className="text-sm font-semibold text-slate-900">Question {i+1}</h4><button className="text-sm text-slate-700 underline disabled:opacity-40" disabled={form.questions.length===1} onClick={()=>update("questions",form.questions.filter((_,j)=>j!==i))}>Remove</button></div>
      <label className="block mt-2 text-sm font-medium text-slate-800">Question text<input className={input} maxLength={160} value={q.label} onChange={e=>updateQuestion(i,{label:e.target.value})}/></label>
      <div className="mt-3 flex flex-wrap gap-3 items-end"><label className="flex-1 min-w-[150px] text-sm font-medium text-slate-800">Answer type<select className={input} value={q.kind} onChange={e=>{const kind=e.target.value as MemberQuestionKind;updateQuestion(i,{kind,options:kind==="choice"?(q.options.length?q.options:["Yes","No"]):[]});}}><option value="short">Short text</option><option value="long">Long text</option><option value="choice">Single choice</option></select></label><label className="flex items-center gap-2 text-sm text-slate-800 py-2"><input type="checkbox" checked={q.required} onChange={e=>updateQuestion(i,{required:e.target.checked})}/>Required</label></div>
      {q.kind==="choice"&&<label className="block mt-3 text-sm font-medium text-slate-800">Choices (one per line)<textarea className={input} rows={3} value={q.options.join("\n")} onChange={e=>updateQuestion(i,{options:e.target.value.split("\n")})}/></label>}
     </div>)}</div>
     <button className="rounded-md border px-3 py-2 text-sm font-semibold text-slate-800 disabled:opacity-40" disabled={form.questions.length>=12} onClick={()=>update("questions",[...form.questions,formQuestion(crypto.randomUUID(),"","short",false)])}>Add question</button>
    </fieldset>
    <div className="flex flex-wrap gap-2 mt-5"><button className="rounded-md bg-amber-200 text-slate-900 px-4 py-3 text-sm font-semibold hover:bg-amber-300 disabled:opacity-40" disabled={busy||!data.value||(!dirty&&!!editing)} onClick={()=>void save()}>{busy?"Saving…":"Save private draft"}</button><button className="rounded-md border px-3 py-2 text-sm text-slate-800 disabled:opacity-40" disabled={!dirty||busy} onClick={()=>{if(editing)open(editing);else{setForm(formFromTemplate(template));setDirty(false);setError("");setNotice("");}}}>Discard unsaved changes</button></div>
    {error&&<p role="alert" className="mt-3 text-sm text-amber-900">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}
   </section>
   <MemberFormPreview key={JSON.stringify([form.title,form.instructions,form.due_date,form.questions])} form={form}/>
  </div>
  <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-semibold text-slate-900">Saved drafts</h3><label className="text-sm text-slate-800">Show<select className="ml-2 border rounded-md bg-white px-3 py-2" value={filter} onChange={e=>setFilter(e.target.value)}>{["Current","Archived","All"].map(x=><option key={x}>{x}</option>)}</select></label></div>
    {data.error?<p className="mt-4 text-sm text-amber-900">Drafts unavailable.</p>:!data.value?<p className="mt-4 text-sm text-slate-600">Loading drafts…</p>:!visible.length?<p className="mt-4 text-sm text-slate-600">No saved drafts in this view.</p>:<div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-100 text-slate-900"><tr>{["Form","Template","Reply deadline","Questions","Status","Actions"].map(x=><th key={x} scope="col" className="px-3 py-3">{x}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 text-slate-800">{visible.map(row=><tr key={row.id}><th scope="row" className="px-3 py-3 font-semibold">{row.title}</th><td className="px-3 py-3">{row.template}</td><td className="px-3 py-3">{row.due_date?dateLabel(row.due_date):"Not set"}</td><td className="px-3 py-3">{row.questions.length}</td><td className="px-3 py-3">{row.archived?"Archived":"Private draft"}</td><td className="px-3 py-3"><div className="flex flex-wrap gap-2"><button disabled={dirty||busy} className="rounded-md border px-3 py-2 text-sm disabled:opacity-40" onClick={()=>open(row)}>Open</button><button disabled={dirty||busy} className="rounded-md border px-3 py-2 text-sm disabled:opacity-40" onClick={()=>void archive(row)}>{row.archived?"Restore":"Archive"}</button></div></td></tr>)}</tbody></table></div>}
    <p className="mt-4 text-xs text-slate-500">Drafts remain private until you explicitly publish a saved version to selected accounts below.</p>
  </section>
  <FormPublishing drafts={rows} refresh={refresh+reload} dirty={dirty}/>
 </>;
}

function Dashboard() {
  const [view,setView] = useState<View>("Dashboard");
  const [candidateAllowed,setCandidateAllowed]=useState(false);
  const [register,setRegister] = useState<Result<RegisterMember[]>>({});
  const [accounts,setAccounts] = useState<Result<Counts>>({});
  const [documents,setDocuments] = useState<Result<Counts>>({});
  const [events,setEvents] = useState<Result<Events>>({});
  const [reminders,setReminders] = useState<Result<ReminderRow[]>>({});
  const [refresh,setRefresh] = useState(0);
  const [search,setSearch] = useState("");
  const [updated,setUpdated] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setRegister({}); setAccounts({}); setDocuments({}); setEvents({}); setReminders({}); setUpdated(null);
    setCandidateAllowed(false);
    const load = async () => {
      await Promise.all([
        membershipRegister().then(value => { if(active) setRegister({value}); }, () => { if(active) setRegister({error:true}); }),
        accountStats().then(value => { if(active) setAccounts({value}); }, () => { if(active) setAccounts({error:true}); }),
        documentStats().then(value => { if(active) setDocuments({value}); }, () => { if(active) setDocuments({error:true}); }),
        upcomingEvents().then(value => { if(active) setEvents({value}); }, () => { if(active) setEvents({error:true}); }),
        loadReminders().then(value => {if(active) setReminders({value});}, () => {if(active) setReminders({error:true});}),
        getCandidatePermission().then(value=>{if(active)setCandidateAllowed(value);},()=>{if(active)setCandidateAllowed(false);}),
      ]);
      if (active) setUpdated(new Intl.DateTimeFormat("en-GB", { hour:"2-digit",minute:"2-digit",timeZone:"Europe/London" }).format(new Date()));
    };
    void load();
    const checkCandidate=()=>{void getCandidatePermission().then(value=>{if(active)setCandidateAllowed(value);},()=>{if(active)setCandidateAllowed(false);});};
    const candidateTimer=window.setInterval(checkCandidate,45000);
    return () => { active = false; window.clearInterval(candidateTimer); };
  }, [refresh]);
  const selectedTools = tools.filter(t => (t.label!=="Candidate tracker"||candidateAllowed)&&(t.label+" "+t.description).toLowerCase().includes(search.trim().toLowerCase()));
  const hasError = register.error || accounts.error || documents.error || events.error;
  const activeRows = register.value?.filter(r=>r.membership_status==="Active");
  function downloadSummary() {
    const rows = [["Report","Count"],["Active Lodge members",activeRows?.length ?? "Unavailable"],["All register records",register.value?.length ?? "Unavailable"],["Website accounts",accounts.value?.total ?? "Unavailable"],["Lodge documents",documents.value?.total ?? "Unavailable"],["Events in next 90 days",events.value?.total ?? "Unavailable"]];
    const blob = new Blob([rows.map(row => row.join(",")).join("\r\n")], {type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href=url; link.download="radlett-connect-summary.csv"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  return <section className="min-h-screen bg-slate-50 pt-32 pb-12 px-4 lg:px-7">
    <div className="max-w-[1440px] mx-auto">
      <header className="rounded-xl text-white px-6 py-6 lg:px-8 flex flex-wrap justify-between gap-4 items-center" style={{background:ink}}>
        <div><p className="text-xs uppercase tracking-widest text-amber-300">Radlett Lodge No. 6652</p><h1 className="text-3xl lg:text-4xl font-semibold mt-1">Radlett Connect</h1><p className="text-slate-200 mt-1">One Lodge. One Platform.</p></div>
        <div className="flex items-center flex-wrap gap-3"><span className="text-sm text-amber-200">Administrator · Pilot</span><Link className="rounded-md border border-slate-500 px-4 py-2 text-sm hover:bg-slate-700" to="/members">Members’ Area</Link></div>
      </header>
      <div className="mt-5 grid lg:grid-cols-[210px_minmax(0,1fr)] gap-5 items-start">
        <aside className={panel + " !p-3"}>
          <nav aria-label="Radlett Connect navigation" className="flex lg:flex-col flex-wrap gap-1">{headings.filter(name=>name!=="Candidate tracker"||candidateAllowed).map(name => <button key={name} aria-current={view===name?"page":undefined} onClick={()=>setView(name)} className={"rounded-md text-left px-4 py-3 text-sm font-medium "+(view===name?"text-white bg-slate-800":"text-slate-700 hover:bg-slate-100")}>{name}</button>)}
            <Link className="rounded-md px-4 py-3 text-sm hover:bg-slate-100" to="/members/directory">Member directory</Link>
            <Link className="rounded-md px-4 py-3 text-sm hover:bg-slate-100" to="/events">Events</Link>
            <Link className="rounded-md px-4 py-3 text-sm hover:bg-slate-100" to="/members">Documents</Link>
          </nav>
        </aside>
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-semibold text-slate-900">{view}</h2><div className="flex items-center gap-3"><span className="text-xs text-slate-500" role="status">{updated ? "Updated "+updated : "Loading website data…"}</span><button className="rounded-md border bg-white px-3 py-2 text-sm" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div></div>
          {hasError && <p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">Some website data could not be loaded. Refresh to retry.</p>}
          {view==="Dashboard" && <>
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Metric label="Active Lodge members" value={register.error?"Unavailable":activeRows?.length ?? "…"} hint="Imported Lodge register, awaiting review"/>
              <Metric label="Website accounts" value={show(accounts)} hint="Account records, including pending and inactive"/>
              <Metric label="Lodge documents" value={show(documents)} hint="Records in the existing website"/>
              <Metric label="Website events" value={show(events)} hint="Next 90 days · Centre bookings below"/>
            </div>
            <div className="grid xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5">
              <section className={panel}><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold text-slate-900">Next 90 days</h2><button onClick={()=>setView("Calendar & reminders")} className="text-sm text-slate-800 underline">Calendar &amp; reminders</button></div><CalendarTimeline events={events} reminders={reminders}/><p className="mt-4 text-xs text-slate-500">Centre bookings, website events and your open reminders.</p></section>
              <section className={panel}><h2 className="text-lg font-semibold">Quick actions</h2><div className="mt-4 grid gap-2"><button className="rounded-md border px-4 py-3 text-left font-semibold" onClick={()=>setView("Membership")}>Open membership register</button><button className="rounded-md bg-amber-200 px-4 py-3 text-left font-semibold text-slate-900 hover:bg-amber-300" onClick={()=>setView("Dining")}>Table plan & dining overview</button><Link className="rounded-md bg-slate-800 px-4 py-3 text-white" to="/admin/documents">Manage documents</Link><Link className="rounded-md bg-slate-800 px-4 py-3 text-white" to="/admin/approvals">Review account approvals</Link><button className="rounded-md border px-4 py-3 text-left" onClick={()=>setView("Reports")}>View reports</button></div></section>
            </div>
            <section className={panel}><div className="flex items-center justify-between gap-2 mb-4"><h2 className="text-lg font-semibold">Lodge tools</h2><button onClick={()=>setView("Tools")} className="underline text-sm">All tools</button></div><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{tools.slice(0,6).map(item=>item.label==="Table plan & dining"?<button key={item.label} onClick={()=>setView("Dining")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold">Table plan & dining</h3><p className="text-sm mt-2 text-slate-600">Live event and seating overview; open the existing planner.</p></button>:<ToolCard key={item.label} item={item}/>)}</div></section>
          </>}
          {view==="Membership" && <MembershipRegister data={register}/>}
          {view==="Dining" && <Dining refresh={refresh}/>}
          {view==="Lodge of Instruction" && <LoiOverview/>}
          {view==="Calendar & reminders" && <CalendarOverview events={events} reminders={reminders} onRefresh={()=>setRefresh(n=>n+1)}/>}
          {view==="Reports" && <ReportsOverview register={register} accounts={accounts} documents={documents} onNavigate={setView} onSummary={downloadSummary} updated={updated}/>}
          {view==="Correspondence" && <Correspondence onNavigate={setView}/>}
          {view==="Member Forms" && <MemberForms refresh={refresh}/>}
          {view==="Officer succession" && <OfficerSuccession register={register} refresh={refresh}/>}
          {view==="Candidate tracker" && (candidateAllowed?<CandidateTracker refresh={refresh}/>:<p role="status" className={panel}>Candidate access could not be verified. Refresh or return to the dashboard.</p>)}
          {view==="Tools" && <section className={panel}><label className="block text-sm font-medium mb-2" htmlFor="tool-search">Find a tool</label><input id="tool-search" className="w-full border rounded-md px-3 py-2 mb-5" placeholder="Search tools…" value={search} onChange={e=>setSearch(e.target.value)}/><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{selectedTools.map(item=>item.label==="Table plan & dining"?<button key={item.label} onClick={()=>setView("Dining")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold">Table plan & dining</h3><p className="text-sm mt-2 text-slate-600">Live event and seating overview.</p></button>:item.label==="Lodge of Instruction"?<button key={item.label} onClick={()=>setView("Lodge of Instruction")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold text-slate-900">Lodge of Instruction</h3><p className="text-sm mt-2 text-slate-600">Private local backup summary.</p></button>:item.label==="Forms"?<button key={item.label} onClick={()=>setView("Member Forms")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold text-slate-900">Member Forms</h3><p className="text-sm mt-2 text-slate-600">Prepare and preview questionnaires and member forms.</p></button>:item.label==="Officer succession"?<button key={item.label} onClick={()=>setView("Officer succession")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold text-slate-900">Officer succession</h3><p className="text-sm mt-2 text-slate-600">Prepare and save annual installation draft plans.</p></button>:item.label==="Candidate tracker"?<button key={item.label} onClick={()=>setView("Candidate tracker")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold text-slate-900">Candidate tracker</h3><p className="text-sm mt-2 text-slate-600">Private candidate register and follow-up actions.</p></button>:item.label==="Lodge correspondence"?<button key={item.label} onClick={()=>setView("Correspondence")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold text-slate-900">Lodge correspondence</h3><p className="text-sm mt-2 text-slate-600">Prepare and review notices, reminders and letters.</p></button>:item.label==="Lodge membership register"?<button key={item.label} onClick={()=>setView("Membership")} className="text-left rounded-lg border border-slate-200 p-4 bg-white hover:border-amber-500 min-h-[112px]"><h3 className="font-semibold text-slate-900">Lodge membership register</h3><p className="text-sm mt-2 text-slate-600">Search members, ranks, offices and membership status.</p></button>:<ToolCard key={item.label} item={item}/>)}</div>{!selectedTools.length && <p>No matching tools.</p>}</section>}
          <p className="text-xs text-slate-500">Test deployment. Website records are read-only on this dashboard. The dining overview is live and read-only. Existing tools retain their own access controls. <a href="https://radlett-connect-preview.paultalbotfastmail-co-uk.chatgpt.site/" target="_blank" rel="noopener noreferrer" className="underline">Original design preview</a></p>
        </div>
      </div>
    </div>
  </section>;
}

export default function ConnectPilot() {
  const state = usePilot();
  if (state === "allowed") return <Dashboard/>;
  return <section className="max-w-3xl mx-auto px-6 pt-36 pb-12">
    <Link className="underline" to="/members">Members’ Area</Link>
    <h1 className="text-3xl font-semibold mt-6">Radlett Connect</h1>
    <p className="mt-4" role="status">{state === "checking" ? "Checking your administrator access…" : state === "unavailable" ? "Access could not be verified. Refresh to retry." : "This account does not have access to the administrator pilot."}</p>
  </section>;
}
