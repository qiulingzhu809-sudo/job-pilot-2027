import { env } from 'cloudflare:workers';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDatabase } from '../../../db/initialize';
import { getChatGPTUser } from '../../chatgpt-auth';
async function uid(){return (await getChatGPTUser())?.userId??'local-preview';}
export async function GET(){
  await ensureDatabase();
  const row=await env.DB.prepare('SELECT payload FROM feed_sync_status WHERE user_id=?').bind(await uid()).first<{payload:string}>();
  return NextResponse.json(row?JSON.parse(row.payload):{status:'pending'}, {headers:{'Cache-Control':'no-store'}});
}
export async function POST(request:NextRequest){
  const input=await request.json();
  if(!input||typeof input!=='object'||Array.isArray(input))return NextResponse.json({error:'无效状态'},{status:400});
  const body=input as Record<string,unknown>;
  if(typeof body.status!=='string'||!['syncing','success','failed'].includes(body.status))return NextResponse.json({error:'无效状态'},{status:400});
  const payload={status:body.status,checkedAt:new Date().toISOString(),fetchedAt:typeof body.fetchedAt==='string'?body.fetchedAt.slice(0,60):null,total:Number.isSafeInteger(body.total)?body.total:null,sha256:typeof body.sha256==='string'&&/^[a-f0-9]{64}$/.test(body.sha256)?body.sha256:null,reason:typeof body.reason==='string'?body.reason.slice(0,200):null};
  await ensureDatabase();
  await env.DB.prepare('INSERT INTO feed_sync_status (user_id,payload) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload').bind(await uid(),JSON.stringify(payload)).run();
  return NextResponse.json({ok:true});
}
