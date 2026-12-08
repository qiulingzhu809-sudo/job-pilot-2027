'use client';
import { useEffect, useState } from 'react';
type Status={status:string;fetchedAt?:string;total?:number;reason?:string};
export function FeedFreshness(){
  const [state,setState]=useState<Status|null>(null);
  useEffect(()=>{let active=true;const load=()=>fetch('/api/feed-status',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json() as Promise<Status>;}).then(next=>{if(active)setState(next);}).catch(()=>{if(active)setState({status:'failed',reason:'无法读取同步状态，请确认使用 npm run dev:all 启动。'});});load();const timer=setInterval(load,5000);return()=>{active=false;clearInterval(timer);};},[]);
  return <aside className="note" role="status" aria-label="云端岗位数据状态">{!state||state.status==='pending'?'正在检查 GitHub 最新岗位数据，首次下载导入可能需要几分钟。':state.status==='failed'?`同步未完成：${state.reason||'稍后自动重试。'} 现有数据保留。`:state.status==='syncing'?'正在从 GitHub 同步最新岗位，当前显示的记录可能尚不完整。':`已同步 GitHub 最新成功版本 · ${state.total?.toLocaleString()??''} 条记录`}{state?.fetchedAt&&<span> · 云端获取时间：{new Date(state.fetchedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}（北京时间）</span>}<p>GitHub 每天自动更新；启动时检查、运行期间每 5 分钟检查一次。私有数据源需要本机 gh 登录并具备仓库读取权限。</p></aside>;
}
