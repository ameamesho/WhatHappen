import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {pathToFileURL} from 'node:url'
import path from 'node:path'

const run=promisify(execFile)
async function direct(url,limit,timeout) {
  const r=await fetch(url,{signal:AbortSignal.timeout(timeout),headers:{'User-Agent':'WhatHappen-Updater'}})
  if(!r.ok||Number(r.headers.get('content-length'))>limit) throw Error('无法获取更新文件，请检查 GitHub 连接')
  let size=0
  const chunks=[]
  for await(const chunk of r.body) {
    if((size+=chunk.length)>limit) throw Error('更新文件过大')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function proxyFor(url) {
  if(process.env.NO_PROXY?.trim()==='*') return
  if(process.env.HTTPS_PROXY) return process.env.HTTPS_PROXY
  if(process.platform!=='win32') return
  const shell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  const {stdout}=await run(shell,['-NoProfile','-NonInteractive','-Command',
    '$uri=[uri]$env:WH_REQUEST_URL; $p=[Net.WebRequest]::GetSystemWebProxy().GetProxy($uri); if ($p -and $p -ne $uri) { $p.AbsoluteUri }'],
    {env:{...process.env,WH_REQUEST_URL:url},windowsHide:true,timeout:5000})
  return stdout.trim()
}

// Isolate the proxy from localhost, OneBot and all other application requests.
export async function download(url,limit,timeout) {
  const proxy=await proxyFor(url).catch(()=>null)
  if(proxy && /^https?:\/\//i.test(proxy)){
    const env={...process.env,HTTPS_PROXY:proxy}
    delete env.NODE_OPTIONS
    delete env.NODE_PATH
    try{
      const {stdout}=await run(process.execPath,['--use-env-proxy',import.meta.filename,url,String(limit),String(timeout)],
        {windowsHide:true,env,timeout:timeout+2000,maxBuffer:limit,encoding:'buffer'})
      return stdout
    }catch{}
  }
  return direct(url,limit,timeout)
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,url,limit,timeout]=process.argv
  if(!['github.com','raw.githubusercontent.com','api.github.com'].includes(new URL(url).hostname)) throw Error('Invalid host')
  process.stdout.write(await direct(url,+limit,+timeout))
}
