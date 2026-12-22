import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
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

export default function ConnectPilot() {
  const state = usePilot();
  return (
    <section className="max-w-3xl mx-auto px-6 py-12">
      <Link className="underline" to="/members">Members’ Area</Link>
      <h1 className="text-3xl text-primary-700 font-semibold mt-6">Radlett Connect</h1>
      <p className="mt-2 mb-6">One Lodge. One Platform.</p>
      {state === "allowed" ? (
        <div className="bg-white rounded-lg shadow-soft p-6">
          <h2 className="text-xl font-semibold">Administrator pilot</h2>
          <p className="my-4" role="status">Your Lodge administrator login has been verified.</p>
          <p>The private demonstration uses fictional records. It opens separately with its own ChatGPT access check.</p>
          <a className="inline-block my-4 rounded-lg bg-primary-700 text-white px-5 py-3"
            href="https://radlett-connect-preview.paultalbotfastmail-co-uk.chatgpt.site/"
            target="_blank" rel="noopener noreferrer">Open private demonstration</a>
          <p><a className="underline" href="https://radlett-table-plan.netlify.app/"
            target="_blank" rel="noopener noreferrer">Table Plan Generator (separate sign-in)</a></p>
        </div>
      ) : (
        <p role="status">{state === "checking" ? "Checking your administrator access…" :
          state === "unavailable" ? "Access could not be verified. Refresh to retry." :
          "This account does not have access to the administrator pilot."}</p>
      )}
    </section>
  );
}
