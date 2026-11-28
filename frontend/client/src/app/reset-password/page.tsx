"use client";
import { Suspense, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, LockKeyhole, ShoppingBag } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api/client";

function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password,setPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const [showConfirm,setShowConfirm]=useState(false);
  const [loading,setLoading]=useState(false);
  const [done,setDone]=useState(false);
  const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");
    if(password.length<8){setError("Use at least 8 characters for your password.");return;}
    if(password!==confirmPassword){setError("Your passwords do not match.");return;}
    if(!token||token.length<32){setError("This password reset link is invalid. Request a new one.");return;}
    setLoading(true);
    try{await apiRequest("/auth/reset-password",{method:"POST",body:{token,newPassword:password}});setDone(true);}
    catch(err){setError(err instanceof ApiError?err.message:"We couldn't reset your password. Please request a new link.");}
    finally{setLoading(false);}
  }
  return <section className="customer-auth-card customer-recovery-card">
    <div className="customer-auth-card-heading customer-auth-card-heading--center"><div className="customer-auth-join"><ShoppingBag size={23}/><span>ACCOUNT SECURITY</span></div></div>
    {done?<div className="customer-recovery-success" role="status"><span className="customer-recovery-success__icon"><CheckCircle2 size={34}/></span><h1>Password updated</h1><p>Your password has been changed successfully. You can now sign in using your new password.</p><Link className="customer-auth-submit customer-recovery-link" href="/login">Continue to Sign In</Link></div>:<>
      <h1>Create a new password</h1><p className="customer-auth-intro">Choose a new password with at least 8 characters.</p>
      <form onSubmit={submit} className="customer-auth-form customer-auth-panel-enter customer-recovery-form">
        <label htmlFor="new-password">New password</label><div className="customer-auth-input customer-recovery-password"><LockKeyhole size={18}/><input id="new-password" type={showPassword?"text":"password"} autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={e=>{setPassword(e.target.value);setError("");}} placeholder="Enter a new password"/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
        <label htmlFor="confirm-new-password">Confirm new password</label><div className="customer-auth-input customer-recovery-password"><LockKeyhole size={18}/><input id="confirm-new-password" type={showConfirm?"text":"password"} autoComplete="new-password" maxLength={128} required value={confirmPassword} onChange={e=>{setConfirmPassword(e.target.value);setError("");}} placeholder="Re-enter your new password"/><button type="button" aria-label={showConfirm?"Hide password":"Show password"} onClick={()=>setShowConfirm(v=>!v)}>{showConfirm?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
        {error&&<p className="customer-auth-error" role="alert">{error}</p>}<button className="customer-auth-submit" type="submit" disabled={loading}>{loading?"Updating password…":"Reset Password"}</button>
      </form>
    </>}
    <p className="customer-auth-footnote"><Link href="/login"><ArrowLeft size={13}/> Back to Sign In</Link></p>
  </section>;
}
export default function ResetPasswordPage(){return <div className="customer-auth-page"><Suspense fallback={<section className="customer-auth-card customer-recovery-card"><p>Loading password reset…</p></section>}><ResetPasswordForm/></Suspense></div>;}
