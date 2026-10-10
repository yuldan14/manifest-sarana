import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
export const normalizeSid=(s:string)=>s.trim().toUpperCase();
export const validSid=(s:string)=>/^[A-Z0-9-]{3,32}$/.test(s);
export const requestIp=(r:Request)=>(r.headers.get("x-real-ip")||r.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown").slice(0,100);
export async function allowAttempt(scope:string,identity:string,limit:number,seconds:number){
 const key=createHash("sha256").update(`${scope}:${identity}`).digest("hex");
 const {data,error}=await db.rpc("consume_auth_attempt",{p_key:key,p_limit:limit,p_window_seconds:seconds});
 if(error){console.error("Rate limiter unavailable",error.message);return false;}
 return data===true;
}
